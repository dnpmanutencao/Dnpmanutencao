function criarDocumentoComLetterhead_(nomeTemp, empresa) {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado. Execute importarTemplateProposta() primeiro.');

  var copiaMeta = Drive.Files.copy({ name: nomeTemp }, templateId);
  // Abre assim que a cópia estiver pronta, em vez de esperar sempre 2 segundos.
  var doc = null;
  for (var t = 0; !doc; t++) {
    try { doc = DocumentApp.openById(copiaMeta.id); }
    catch (e) { if (t >= 5) throw e; Utilities.sleep(500); }
  }
  var body = doc.getBody();
  body.clear();
  preencherPlaceholders_(doc.getFooter(), [empresa.nomeFantasia || '', empresa.site || '']);
  return doc;
}

function tituloDocumento_(body, texto) {
  var p = body.appendParagraph(texto);
  p.editAsText().setBold(true).setFontSize(15).setForegroundColor('#0B1A2E');
  p.setSpacingAfter(4);
  return p;
}

function subtituloDocumento_(body, texto) {
  var p = body.appendParagraph(texto);
  p.editAsText().setFontSize(10).setForegroundColor('#6B6B6B');
  p.setSpacingAfter(14);
  return p;
}

function formatarDataBr_(isoData) {
  if (!isoData) return '—';
  var partes = String(isoData).split('-');
  if (partes.length !== 3) return isoData;
  return partes[2] + '/' + partes[1] + '/' + partes[0];
}

// ---------- Cronograma ----------

function exportarCronogramaPdf(token, projetoId) {
  var usuario = exigirPermissao_(token, 'projetos', 'ver');
  var projeto = obterProjeto(token, projetoId);
  var cronograma = obterCronograma(token, projetoId);
  if (!cronograma.itens || cronograma.itens.length === 0) {
    throw new Error('Não há etapas no cronograma para exportar.');
  }
  var empresa = obterConfigEmpresa(token);

  var pastaProjeto = obterPastaProjeto_(projetoId);
  if (!pastaProjeto) throw new Error('Pasta do projeto não encontrada no Drive.');
  var pastaDestino = obterOuCriarPasta_('Cronogramas', pastaProjeto);

  var doc = criarDocumentoComLetterhead_('tmp-cronograma-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'CRONOGRAMA FÍSICO-FINANCEIRO');
  subtituloDocumento_(body, projeto.titulo + '  —  Cliente: ' + projeto.nomeCliente +
    '  —  Emitido em ' + Utilities.formatDate(new Date(), 'GMT-3', 'dd/MM/yyyy'));

  var linhasTabela = [['Etapa', 'Início Prev.', 'Fim Prev.', 'Início Real', 'Fim Real', '% Concl.']];
  cronograma.itens.forEach(function (it) {
    linhasTabela.push([
      it.numero + ' - ' + it.nome,
      formatarDataBr_(it.dataInicioPrevista), formatarDataBr_(it.dataFimPrevista),
      formatarDataBr_(it.dataInicioReal), formatarDataBr_(it.dataFimReal),
      it.percentualConcluido + '%'
    ]);
  });
  var tabela = body.appendTable(linhasTabela);
  tabela.setColumnWidth(0, 200);
  for (var c = 1; c <= 4; c++) tabela.setColumnWidth(c, 62);
  tabela.setColumnWidth(5, 55);
  compactarTabela_(tabela);
  formatarCabecalhoTabela_(tabela);
  alinharColunas_(tabela, [
    null, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER,
    DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER
  ]);

  if (cronograma.temDatas) {
    var espaco = body.appendParagraph('');
    espaco.setSpacingBefore(16);
    var tituloGantt = body.appendParagraph('LINHA DO TEMPO');
    tituloGantt.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');
    tituloGantt.setSpacingBefore(4).setSpacingAfter(8);
    inserirGanttImagem_(body, cronograma.itens);
  }

  doc.saveAndClose();
  var pdf = exportarComoPdf_(doc.getId(), projeto.titulo + ' - CRONOGRAMA', pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);

  registrarLog_(usuario.id, usuario.email, 'EXPORTAR_CRONOGRAMA', projeto.titulo);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

function inserirGanttImagem_(body, itens) {
  var linhas = [];
  itens.forEach(function (it) {
    if (it.dataInicioPrevista && it.dataFimPrevista) {
      linhas.push({ label: it.numero + ' - ' + it.nome + ' (Prev.)', inicio: it.dataInicioPrevista, fim: it.dataFimPrevista, tipo: 'previsto' });
    }
    if (it.dataInicioReal) {
      var fimReal = it.dataFimReal || Utilities.formatDate(new Date(), 'GMT-3', 'yyyy-MM-dd');
      linhas.push({ label: it.numero + ' - ' + it.nome + ' (Real)', inicio: it.dataInicioReal, fim: fimReal, tipo: 'real' });
    }
  });
  if (linhas.length === 0) return;

  var todasDatas = [];
  linhas.forEach(function (l) {
    todasDatas.push(new Date(l.inicio + 'T00:00:00').getTime());
    todasDatas.push(new Date(l.fim + 'T00:00:00').getTime());
  });
  var inicioGeral = new Date(Math.min.apply(null, todasDatas));

  var dataTable = Charts.newDataTable()
    .addColumn(Charts.ColumnType.STRING, 'Etapa')
    .addColumn(Charts.ColumnType.NUMBER, 'Offset')
    .addColumn(Charts.ColumnType.NUMBER, 'Planejado')
    .addColumn(Charts.ColumnType.NUMBER, 'Real');

  var ordemInvertida = linhas.slice().reverse();
  ordemInvertida.forEach(function (l) {
    var ini = new Date(l.inicio + 'T00:00:00');
    var fim = new Date(l.fim + 'T00:00:00');
    var offsetDias = Math.round((ini - inicioGeral) / 86400000);
    var duracaoDias = Math.max(1, Math.round((fim - ini) / 86400000));
    if (l.tipo === 'previsto') {
      dataTable.addRow([l.label, offsetDias, duracaoDias, 0]);
    } else {
      dataTable.addRow([l.label, offsetDias, 0, duracaoDias]);
    }
  });

  var altura = 60 + linhas.length * 22;
  var chart = Charts.newBarChart()
    .setDataTable(dataTable.build())
    .setStacked()
    .setColors(['#ffffff', '#c9ccd1', '#e8622c'])
    .setDimensions(560, altura)
    .setOption('legend', { position: 'top' })
    .setOption('hAxis', { title: 'Dias desde o início do projeto', minValue: 0 })
    .setOption('chartArea', { left: 190, top: 30, width: '58%', height: '75%' })
    .build();

  var blob = chart.getAs('image/png');
  var img = body.appendImage(blob);
  var larguraOriginal = img.getWidth();
  var alturaOriginal = img.getHeight();
  var novaLargura = Math.min(500, larguraOriginal);
  img.setWidth(novaLargura);
  img.setHeight(Math.round(alturaOriginal * (novaLargura / larguraOriginal)));
}

// ---------- Diário de Obra ----------

function descreverHorarioTrabalhado_(m) {
  if (!m.entrada1 || !m.saida1) return '—';
  var texto = m.entrada1 + '-' + m.saida1;
  if (m.entrada2 && m.saida2) texto += ' / ' + m.entrada2 + '-' + m.saida2;
  return texto;
}

function descreverDetalhamentoHoras_(m) {
  var partes = [];
  if (m.horasNormais > 0) partes.push(m.horasNormais + 'h normal');
  if (m.horasExtra50 > 0) partes.push(m.horasExtra50 + 'h extra 50%');
  if (m.horasExtra100 > 0) partes.push(m.horasExtra100 + 'h extra 100%');
  var texto = partes.join(' + ') || (m.horas + 'h normal');
  if (m.horasNoturnas > 0) texto += ' (inclui ' + m.horasNoturnas + 'h noturno +35%)';
  return texto;
}

// Baixa em paralelo as fotos já reduzidas pelo Drive (até 1000 px) e devolve { idDaFoto: blob }.
// Foto sem miniatura fica de fora do mapa e o PDF usa o arquivo original.
function carregarFotosReduzidas_(ids) {
  var mapa = {}, vistos = {};
  ids = ids.filter(function (id) { if (!id || vistos[id]) return false; vistos[id] = true; return true; });
  var cab = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  for (var i = 0; i < ids.length; i += 25) {
    try {
      var lote = ids.slice(i, i + 25), comLink = [];
      UrlFetchApp.fetchAll(lote.map(function (id) {
        return { url: 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?fields=thumbnailLink&supportsAllDrives=true', headers: cab, muteHttpExceptions: true };
      })).forEach(function (resp, k) {
        if (resp.getResponseCode() !== 200) return;
        var link = JSON.parse(resp.getContentText()).thumbnailLink;
        if (link) comLink.push({ id: lote[k], url: link.replace(/=s\d+$/, '=s1000') });
      });
      if (!comLink.length) continue;
      UrlFetchApp.fetchAll(comLink.map(function (f) { return { url: f.url, headers: cab, muteHttpExceptions: true }; })).forEach(function (resp, k) {
        if (resp.getResponseCode() !== 200) return;
        var blob = resp.getBlob();
        if (/^image\//.test(blob.getContentType() || '')) mapa[comLink[k].id] = blob;
      });
    } catch (e) { /* lote com falha: essas fotos usam o arquivo original */ }
  }
  return mapa;
}

function fotosDoPdf_(diario, soMedicao) {
  return (diario.fotos || []).filter(function (f) { return f.id && (!soMedicao || f.medicao !== false); });
}

// soMedicao = true: no PDF da medição entram só as fotos marcadas para a medição (foto.medicao !== false).
// fotosProntas (opcional): mapa de carregarFotosReduzidas_, para baixar as fotos de todos os RDOs de uma vez.
function preencherCorpoDiarioObra_(body, diario, soMedicao, fotosProntas) {
  var tabelaInfo = body.appendTable([
    ['Data', diario.data],
    ['Clima', diario.clima || '—'],
    ['Efetivo', diario.efetivo || '—']
  ]);
  tabelaInfo.setColumnWidth(0, 100);
  tabelaInfo.setColumnWidth(1, 360);
  compactarTabela_(tabelaInfo);
  for (var r = 0; r < tabelaInfo.getNumRows(); r++) {
    tabelaInfo.getRow(r).getCell(0).setBackgroundColor('#f4f6f8').editAsText().setBold(true);
  }

  if (diario.maoDeObra && diario.maoDeObra.length > 0) {
    var pMdo = body.appendParagraph('Mão de Obra Apontada');
    pMdo.setSpacingBefore(16).setSpacingAfter(4);
    pMdo.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');

    // Sem custo: este PDF vai para o cliente assinar em campo — valores internos não aparecem aqui.
    var linhasMdo = [['Funcionário', 'Horário', 'Detalhamento']];
    diario.maoDeObra.forEach(function (m) {
      linhasMdo.push([m.nomeFuncionario, descreverHorarioTrabalhado_(m), descreverDetalhamentoHoras_(m)]);
    });
    var tabelaMdo = body.appendTable(linhasMdo);
    tabelaMdo.setColumnWidth(0, 150);
    tabelaMdo.setColumnWidth(1, 85);
    tabelaMdo.setColumnWidth(2, 265);
    compactarTabela_(tabelaMdo);
    formatarCabecalhoTabela_(tabelaMdo);
  }

  var itensExecutados = [];
  (diario.etapas || []).forEach(function (ea) {
    (ea.itens || []).forEach(function (item) { itensExecutados.push(item); });
  });
  if (itensExecutados.length > 0) {
    var pItens = body.appendParagraph('Execução por Item');
    pItens.setSpacingBefore(16).setSpacingAfter(4);
    pItens.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');

    var linhasItens = [['Item', 'Unidade', 'Executado (dia)', 'Vendido']];
    itensExecutados.forEach(function (item) {
      linhasItens.push([item.descricao, item.unidade || '—', String(item.quantidade), String(item.quantidadeVendida)]);
    });
    var tabelaItens = body.appendTable(linhasItens);
    tabelaItens.setColumnWidth(0, 240);
    tabelaItens.setColumnWidth(1, 70);
    tabelaItens.setColumnWidth(2, 95);
    tabelaItens.setColumnWidth(3, 95);
    compactarTabela_(tabelaItens);
    formatarCabecalhoTabela_(tabelaItens);
    alinharColunas_(tabelaItens, [
      null, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER
    ]);
  }

  var pAtiv = body.appendParagraph('Atividades Realizadas');
  pAtiv.setSpacingBefore(16).setSpacingAfter(4);
  pAtiv.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');
  body.appendParagraph(diario.atividades || '—');

  if (diario.ocorrencias) {
    var pOcor = body.appendParagraph('Ocorrências');
    pOcor.setSpacingBefore(14).setSpacingAfter(4);
    pOcor.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');
    body.appendParagraph(diario.ocorrencias);
  }

  var fotosPdf = fotosDoPdf_(diario, soMedicao);
  if (fotosPdf.length > 0) {
    var pFotos = body.appendParagraph('Registro Fotográfico');
    pFotos.setSpacingBefore(16).setSpacingAfter(6);
    pFotos.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');

    var prontas = fotosProntas || carregarFotosReduzidas_(fotosPdf.map(function (f) { return f.id; }));
    fotosPdf.forEach(function (foto) {
      try {
        var img = null;
        if (prontas[foto.id]) { try { img = body.appendImage(prontas[foto.id]); } catch (e) { img = null; } }
        if (!img) img = body.appendImage(DriveApp.getFileById(foto.id).getBlob());
        var larguraOriginal = img.getWidth();
        var alturaOriginal = img.getHeight();
        var novaLargura = Math.min(400, larguraOriginal);
        img.setWidth(novaLargura);
        img.setHeight(Math.round(alturaOriginal * (novaLargura / larguraOriginal)));
        var pEspaco = body.appendParagraph('');
        pEspaco.setSpacingAfter(8);
      } catch (e) { /* foto indisponível, ignora */ }
    });
  }

  var pEspacoAssinatura = body.appendParagraph('');
  pEspacoAssinatura.setSpacingBefore(40);
  var tabelaAssinatura = body.appendTable([
    ['_________________________________', '_________________________________'],
    ['Responsável Técnico (Contratada)', 'Responsável do Cliente (Contratante)']
  ]);
  tabelaAssinatura.setBorderWidth(0);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);
}

function exportarDiarioObraPdf(token, projetoId, diarioId) {
  var usuario = exigirPermissao_(token, 'projetos', 'ver');
  var projeto = obterProjeto(token, projetoId);
  var diario = obterDiarioObra_(projetoId, diarioId);
  if (!diario) throw new Error('RDO não encontrado.');
  var empresa = obterConfigEmpresa(token);

  var pastaProjeto = obterPastaProjeto_(projetoId);
  if (!pastaProjeto) throw new Error('Pasta do projeto não encontrada no Drive.');
  var pastaDiario = obterOuCriarPasta_('Diario de Obra', pastaProjeto);

  var doc = criarDocumentoComLetterhead_('tmp-rdo-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'RELATÓRIO DIÁRIO DE OBRA Nº ' + diario.numero);
  subtituloDocumento_(body, projeto.titulo + '  —  Cliente: ' + projeto.nomeCliente);
  preencherCorpoDiarioObra_(body, diario);

  doc.saveAndClose();
  var pdf = exportarComoPdf_(doc.getId(), projeto.titulo + ' - RDO ' + diario.numero, pastaDiario);
  DriveApp.getFileById(doc.getId()).setTrashed(true);

  registrarLog_(usuario.id, usuario.email, 'EXPORTAR_RDO', projeto.titulo + ' - RDO ' + diario.numero);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

// ---------- Medições ----------

function calcularDetalhamentoDiarioMedicao_(itens, projetoId) {
  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var mapaDiarioEtapaParaDiario = {};
  for (var i = 1; i < dadosEtapas.length; i++) {
    mapaDiarioEtapaParaDiario[String(dadosEtapas[i][0])] = String(dadosEtapas[i][1]);
  }

  var totaisPorDiario = {};
  itens.forEach(function (item) {
    var diarioId = mapaDiarioEtapaParaDiario[String(item.diarioEtapaId)];
    if (!diarioId) return;
    totaisPorDiario[diarioId] = (totaisPorDiario[diarioId] || 0) + (item.valorMedido || 0);
  });

  var linhas = [];
  Object.keys(totaisPorDiario).forEach(function (diarioId) {
    var diario = obterDiarioObra_(projetoId, diarioId);
    if (diario) linhas.push({ numero: diario.numero, valor: totaisPorDiario[diarioId] });
  });
  linhas.sort(function (a, b) { return Number(a.numero) - Number(b.numero); });
  return linhas;
}

// ---- PDF da Medição: dados das tabelas "Medição Total" e "Medição Dia a Dia" ----
// Cada linha é um item de orçamento (ex: MECANICO, em horas) com a quantidade realmente
// apontada no RDO e o valor do item (preço unitário de venda = venda total / quantidade
// vendida). Linhas sem quantidade apontada (apontamento manual em %) entram como "% executado".
function rotuloItemMedicaoPdf_(l) {
  return String(l.descricao || '').replace(/\s*\(\s*\d+\s*-\s*M[ÃA]O DE OBRA\s*\)\s*$/i, '').trim();
}
function valorItemMedicaoPdf_(l) {
  return l.valorUnitario === null ? '—' : formatarMoedaServidor_(l.valorUnitario);
}
function quantidadeMedicaoPdf_(l) {
  if (l.quantidade === null) return formatarPercentualServidor_(l.percentual) + '%';
  return formatarQuantidadeMedicaoServidor_(l.quantidade, l.unidade);
}

function montarDadosMedicaoPdf_(medicao, projeto) {
  var mapaItensOrc = {};
  (projeto.etapas || []).forEach(function (e) {
    (e.itens || []).forEach(function (it) {
      mapaItensOrc[String(it.id)] = { valorUnitario: it.quantidade > 0 ? (it.vendaTotal || 0) / it.quantidade : 0 };
    });
  });

  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var mapaDiarioEtapaParaDiario = {};
  for (var i = 1; i < dadosEtapas.length; i++) {
    mapaDiarioEtapaParaDiario[String(dadosEtapas[i][0])] = String(dadosEtapas[i][1]);
  }
  var dadosDiarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var mapaDiarios = {};
  for (var d = 1; d < dadosDiarios.length; d++) {
    if (String(dadosDiarios[d][1]) !== String(medicao.projetoId)) continue;
    var dt = new Date(dadosDiarios[d][3]);
    mapaDiarios[String(dadosDiarios[d][0])] = {
      numero: Number(dadosDiarios[d][2]) || 0, dataMs: dt.getTime() || 0,
      data: dadosDiarios[d][3] ? Utilities.formatDate(dt, 'GMT', 'dd/MM/yyyy') : ''
    };
  }

  var porDia = {};
  var porItem = {};
  medicao.itens.forEach(function (item) {
    var partes = String(item.descricao || '').split(' — ');
    var etapaNome = partes[0];
    var diarioId = mapaDiarioEtapaParaDiario[String(item.diarioEtapaId)];
    var diario = mapaDiarios[diarioId] || { numero: 0, dataMs: 0, data: '' };
    var chaveDia = diarioId || ('sem-' + item.diarioEtapaId);
    if (!porDia[chaveDia]) porDia[chaveDia] = { numero: diario.numero, dataMs: diario.dataMs, data: diario.data, linhas: [], valor: 0 };

    var linhasItem = [];
    var somaCalculada = 0;
    (item.itensQuantidade || []).forEach(function (iq) {
      var info = mapaItensOrc[String(iq.orcamentoItemId)];
      var vu = info ? info.valorUnitario : 0;
      var valor = (iq.quantidade || 0) * vu;
      somaCalculada += valor;
      linhasItem.push({
        chave: 'q|' + iq.orcamentoItemId, etapa: etapaNome, descricao: iq.descricao, unidade: iq.unidade,
        valorUnitario: vu, quantidade: iq.quantidade || 0, percentual: null, valor: valor
      });
    });
    if (linhasItem.length === 0 || (somaCalculada === 0 && (item.valorMedido || 0) > 0)) {
      var descricaoPct = partes.slice(1).join(' — ').replace(/\s*\(RDO[^)]*\)\s*$/, '') || etapaNome;
      linhasItem = [{
        chave: 'p|' + etapaNome + '|' + descricaoPct, etapa: etapaNome, descricao: descricaoPct, unidade: '',
        valorUnitario: null, quantidade: null,
        percentual: Math.max(0, (item.percentualAtual || 0) - (item.percentualAnterior || 0)),
        valor: item.valorMedido || 0
      }];
    }

    linhasItem.forEach(function (l) {
      porDia[chaveDia].linhas.push(l);
      porDia[chaveDia].valor += l.valor;
      if (!porItem[l.chave]) {
        porItem[l.chave] = {
          chave: l.chave, etapa: l.etapa, descricao: l.descricao, unidade: l.unidade, valorUnitario: l.valorUnitario,
          quantidade: l.quantidade === null ? null : 0, percentual: l.percentual === null ? null : 0, valor: 0
        };
      }
      var acc = porItem[l.chave];
      acc.valor += l.valor;
      if (l.quantidade !== null) acc.quantidade = (acc.quantidade || 0) + l.quantidade;
      if (l.percentual !== null) acc.percentual = (acc.percentual || 0) + l.percentual;
    });
  });

  function porEtapaEDescricao(a, b) {
    if (a.etapa !== b.etapa) return a.etapa < b.etapa ? -1 : 1;
    return a.descricao < b.descricao ? -1 : (a.descricao > b.descricao ? 1 : 0);
  }
  var total = Object.keys(porItem).map(function (k) { return porItem[k]; }).sort(porEtapaEDescricao);
  var dias = Object.keys(porDia).map(function (k) { return porDia[k]; }).sort(function (a, b) {
    if (a.dataMs !== b.dataMs) return a.dataMs - b.dataMs;
    return a.numero - b.numero;
  });
  dias.forEach(function (dia) { dia.linhas.sort(porEtapaEDescricao); });
  return { total: total, dias: dias };
}

function exportarMedicaoPdf(token, medicaoId, incluirDiarios, incluirDetalhamentoDiario) {
  var usuario = exigirPermissao_(token, 'projetos', 'ver');
  var medicao = obterMedicao(token, medicaoId);
  var projeto = obterProjeto(token, medicao.projetoId);
  var empresa = obterConfigEmpresa(token);

  var pastaProjeto = obterPastaProjeto_(medicao.projetoId);
  if (!pastaProjeto) throw new Error('Pasta do projeto não encontrada no Drive.');
  var pastaMedicoes = obterOuCriarPasta_('Medicoes', pastaProjeto);

  var doc = criarDocumentoComLetterhead_('tmp-medicao-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'MEDIÇÃO Nº ' + medicao.numero);
  // Período = do primeiro ao último RDO realmente incluído na medição (as datas gravadas em
  // periodoInicio/periodoFim são só a data em que a medição foi criada).
  var dadosPdf = montarDadosMedicaoPdf_(medicao, projeto);
  var datasRdo = dadosPdf.dias.map(function (dia) { return dia.dataMs; }).filter(function (ms) { return ms > 0; });
  var periodoTexto = datasRdo.length > 0
    ? Utilities.formatDate(new Date(Math.min.apply(null, datasRdo)), 'GMT', 'dd/MM/yyyy') + ' a ' + Utilities.formatDate(new Date(Math.max.apply(null, datasRdo)), 'GMT', 'dd/MM/yyyy')
    : formatarDataBr_(medicao.periodoInicio) + ' a ' + formatarDataBr_(medicao.periodoFim);
  subtituloDocumento_(body, projeto.titulo + '  —  Cliente: ' + projeto.nomeCliente +
    '  —  Período: ' + periodoTexto);

  // (dadosPdf já montado acima)

  adicionarTotaisPorFuncionarioMedicao_(body, medicao, dadosPdf);

  // ---- Total da medição (valor a faturar) ----
  var linhasTot = [];
  if (medicao.desconto || medicao.acrescimo) {
    linhasTot.push(['Subtotal', formatarMoedaServidor_(medicao.valorTotal)]);
    if (medicao.desconto) linhasTot.push(['Desconto' + (medicao.descricaoDesconto ? ' – ' + medicao.descricaoDesconto : ''), '-' + formatarMoedaServidor_(medicao.desconto)]);
    if (medicao.acrescimo) linhasTot.push(['Acréscimo' + (medicao.descricaoAcrescimo ? ' – ' + medicao.descricaoAcrescimo : ''), '+' + formatarMoedaServidor_(medicao.acrescimo)]);
  }
  linhasTot.push(['TOTAL DA MEDIÇÃO', formatarMoedaServidor_(medicao.valorFinal)]);
  var tabTot = body.appendTable(linhasTot);
  tabTot.setColumnWidth(0, 355); tabTot.setColumnWidth(1, 120);
  compactarTabela_(tabTot);
  tabTot.editAsText().setItalic(false);
  alinharColunas_(tabTot, [null, DocumentApp.HorizontalAlignment.RIGHT]);
  var linhaTotal = tabTot.getRow(tabTot.getNumRows() - 1);
  for (var i = 0; i < linhaTotal.getNumCells(); i++) {
    linhaTotal.getCell(i).setBackgroundColor('#0B1A2E').editAsText().setBold(true).setFontSize(11).setForegroundColor('#ffffff');
  }

  var pStatus = body.appendParagraph('Status: ' + medicao.status);
  pStatus.setSpacingBefore(6);
  pStatus.editAsText().setFontSize(9).setItalic(false).setForegroundColor('#6B6B6B');

  var pEspaco = body.appendParagraph('');
  pEspaco.setSpacingBefore(36);
  var tabelaAssinatura = body.appendTable([
    ['_________________________________', '_________________________________'],
    ['Contratada', 'Contratante']
  ]);
  tabelaAssinatura.setBorderWidth(0);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);

  // Página 2: detalhamento diário  |  Página 3: espelho por funcionário
  adicionarEspelhoHorariosMedicao_(body, medicao);

  if (incluirDiarios) {
    var diariosVinculados = obterDiariosVinculadosMedicao_(medicaoId, medicao.projetoId);
    var idsFotos = [];
    diariosVinculados.forEach(function (diario) { fotosDoPdf_(diario, true).forEach(function (f) { idsFotos.push(f.id); }); });
    var fotosProntas = carregarFotosReduzidas_(idsFotos);
    diariosVinculados.forEach(function (diario) {
      body.appendPageBreak();
      tituloDocumento_(body, 'RELATÓRIO DIÁRIO DE OBRA Nº ' + diario.numero);
      subtituloDocumento_(body, projeto.titulo + '  —  Cliente: ' + projeto.nomeCliente);
      preencherCorpoDiarioObra_(body, diario, true, fotosProntas);
    });
  }

  doc.saveAndClose();
  var pdf = exportarComoPdf_(doc.getId(), projeto.titulo + ' - MEDICAO ' + medicao.numero, pastaMedicoes);
  DriveApp.getFileById(doc.getId()).setTrashed(true);

  registrarLog_(usuario.id, usuario.email, 'EXPORTAR_MEDICAO', projeto.titulo + ' - Medição ' + medicao.numero);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

// ---------- Contracheque (RH) ----------

// Bruto vem sempre recalculado de calcularValoresFolhaMes_ (mesma fonte da prévia/lançamento
// da folha), não do lançamento já criado — assim o contracheque pode ser emitido antes ou
// depois de "Lançar Folha do Mês" e sempre bate com o que a tela de Folha mostra. Os
// descontos são todo adiantamento avulso com aquele MesReferencia, independente de já ter
// sido baixado na folha ou não — é o histórico de quando o dinheiro saiu, com data.
function exportarContrachequePdf(token, funcionarioId, mesAno) {
  var usuario = exigirPermissao_(token, 'rh', 'ver');
  if (!mesAno) throw new Error('Informe o mês de referência.');

  var funcionario = obterFuncionario(token, funcionarioId);
  var itensFolha = calcularValoresFolhaMes_(mesAno);
  var itemFolha = null;
  for (var i = 0; i < itensFolha.length; i++) {
    if (String(itensFolha[i].id) === String(funcionarioId)) { itemFolha = itensFolha[i]; break; }
  }
  var valorBase = itemFolha ? itemFolha.valorBase : 0;
  var adicionalHorasExtras = itemFolha ? itemFolha.adicionalHorasExtras : 0;
  var bruto = arredondarMoeda_(valorBase + adicionalHorasExtras);

  var adiantamentos = listarAdiantamentosFuncionario(token, funcionarioId).filter(function (a) { return a.mesReferencia === mesAno; });
  var totalDescontos = arredondarMoeda_(adiantamentos.reduce(function (soma, a) { return soma + a.valor; }, 0));
  var liquido = arredondarMoeda_(bruto - totalDescontos);

  var empresa = obterConfigEmpresa(token);
  var pastaFuncionario = obterPastaFuncionario_(funcionarioId);
  if (!pastaFuncionario) throw new Error('Pasta do funcionário não encontrada no Drive.');
  var pastaDestino = obterOuCriarPasta_('Contracheques', pastaFuncionario);

  var doc = criarDocumentoComLetterhead_('tmp-contracheque-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'CONTRACHEQUE — ' + mesAno);
  subtituloDocumento_(body, funcionario.nome + '  —  ' +
    (ehVinculoSimplificado_(funcionario.tipoVinculo) ? funcionario.funcaoDescricao : 'CLT') +
    '  —  Emitido em ' + Utilities.formatDate(new Date(), 'GMT-3', 'dd/MM/yyyy'));

  var linhasProventos = [['Provento', 'Valor']];
  linhasProventos.push([
    ehVinculoSimplificado_(funcionario.tipoVinculo) ? 'Valor apontado no mês (RDO)' : 'Salário base',
    formatarMoedaServidor_(valorBase)
  ]);
  if (adicionalHorasExtras > 0) linhasProventos.push(['Adicional horas extras/noturno', formatarMoedaServidor_(adicionalHorasExtras)]);
  linhasProventos.push(['TOTAL BRUTO', formatarMoedaServidor_(bruto)]);

  var tabelaProv = body.appendTable(linhasProventos);
  tabelaProv.setColumnWidth(0, 300);
  tabelaProv.setColumnWidth(1, 120);
  compactarTabela_(tabelaProv);
  formatarCabecalhoTabela_(tabelaProv);
  alinharColunas_(tabelaProv, [null, DocumentApp.HorizontalAlignment.RIGHT]);
  var linhaTotalProv = tabelaProv.getRow(tabelaProv.getNumRows() - 1);
  for (var p = 0; p < linhaTotalProv.getNumCells(); p++) linhaTotalProv.getCell(p).editAsText().setBold(true);

  var pDesc = body.appendParagraph('Descontos — Adiantamentos');
  pDesc.setSpacingBefore(16).setSpacingAfter(4);
  pDesc.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');

  if (adiantamentos.length > 0) {
    var linhasDesc = [['Data', 'Observação', 'Valor']];
    adiantamentos.forEach(function (a) {
      linhasDesc.push([formatarDataBr_(a.data), a.observacao || '—', formatarMoedaServidor_(a.valor)]);
    });
    linhasDesc.push(['TOTAL DESCONTOS', '', formatarMoedaServidor_(totalDescontos)]);

    var tabelaDesc = body.appendTable(linhasDesc);
    tabelaDesc.setColumnWidth(0, 80);
    tabelaDesc.setColumnWidth(1, 260);
    tabelaDesc.setColumnWidth(2, 100);
    compactarTabela_(tabelaDesc);
    formatarCabecalhoTabela_(tabelaDesc);
    alinharColunas_(tabelaDesc, [DocumentApp.HorizontalAlignment.CENTER, null, DocumentApp.HorizontalAlignment.RIGHT]);
    var linhaTotalDesc = tabelaDesc.getRow(tabelaDesc.getNumRows() - 1);
    for (var d = 0; d < linhaTotalDesc.getNumCells(); d++) linhaTotalDesc.getCell(d).editAsText().setBold(true);
  } else {
    var pSemDesconto = body.appendParagraph('Nenhum adiantamento avulso registrado neste mês.');
    pSemDesconto.editAsText().setFontSize(10).setForegroundColor('#6B6B6B');
  }

  var pLiquido = body.appendParagraph('LÍQUIDO A RECEBER: ' + formatarMoedaServidor_(liquido));
  pLiquido.setSpacingBefore(16);
  pLiquido.editAsText().setBold(true).setFontSize(13).setForegroundColor('#0B1A2E');

  var pEspaco = body.appendParagraph('');
  pEspaco.setSpacingBefore(40);
  var tabelaAssinatura = body.appendTable([
    ['_________________________________', '_________________________________'],
    ['Responsável RH', funcionario.nome]
  ]);
  tabelaAssinatura.setBorderWidth(0);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);

  doc.saveAndClose();
  var pdf = exportarComoPdf_(doc.getId(), funcionario.nome + ' - CONTRACHEQUE ' + mesAno, pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);

  registrarLog_(usuario.id, usuario.email, 'EXPORTAR_CONTRACHEQUE', funcionario.nome + ' - ' + mesAno);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

// Espelho de horários por funcionário: todos os apontamentos de mão de obra dos RDOs da medição.
function adicionarEspelhoHorariosMedicao_(body, medicao) {
  var diarioPorEtapa = {}, de = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  for (var i = 1; i < de.length; i++) diarioPorEtapa[String(de[i][0])] = String(de[i][1]);
  var rdos = {};
  (medicao.itens || []).forEach(function (it) { var id = diarioPorEtapa[String(it.diarioEtapaId)]; if (id) rdos[id] = true; });
  if (!Object.keys(rdos).length) return;
  var info = {}, di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  for (var d = 1; d < di.length; d++) {
    if (!rdos[String(di[d][0])]) continue;
    var dt = new Date(di[d][3]);
    info[String(di[d][0])] = { numero: di[d][2], ms: dt.getTime() || 0, data: di[d][3] ? Utilities.formatDate(dt, 'GMT', 'dd/MM/yyyy') : '' };
  }
  var nomes = obterMapaNomesFuncionarios_(), porFunc = {};
  var mdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  for (var m = 1; m < mdo.length; m++) {
    var r = info[String(mdo[m][1])];
    if (!r) continue;
    var fid = String(mdo[m][2]);
    var hor = [[mdo[m][6], mdo[m][7]], [mdo[m][12], mdo[m][13]]].map(function (p) {
      var e = formatarHora_(p[0]), s = formatarHora_(p[1]); return e && s ? e + '–' + s : '';
    }).filter(Boolean).join(' / ');
    (porFunc[fid] || (porFunc[fid] = [])).push({ ms: r.ms, data: r.data, rdo: r.numero, horario: hor,
      hs: [mdo[m][6], mdo[m][7], mdo[m][12], mdo[m][13]].map(function (h) { return formatarHora_(h) || '—'; }),
      hn: Number(mdo[m][8]) || 0, h50: Number(mdo[m][9]) || 0, h100: Number(mdo[m][10]) || 0, tot: Number(mdo[m][3]) || 0 });
  }
  var ids = Object.keys(porFunc);
  if (!ids.length) return;
  var hh = function (h) { if (!h) return '—'; var t = Math.round(h * 60); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); };
  // usa o parágrafo vazio que o Docs deixa após a última tabela (evita página em branco)
  var ult = body.getChild(body.getNumChildren() - 1);
  if (ult.getType() === DocumentApp.ElementType.PARAGRAPH && !ult.asParagraph().getText()) {
    var at = {}; at[DocumentApp.Attribute.FONT_SIZE] = 1; at[DocumentApp.Attribute.SPACING_BEFORE] = 0; at[DocumentApp.Attribute.SPACING_AFTER] = 0; at[DocumentApp.Attribute.LINE_SPACING] = 0.5;
    ult.asParagraph().setAttributes(at).appendPageBreak();
  }
  else body.appendPageBreak();
  var p = body.appendParagraph('Espelho de Horários por Funcionário');
  p.setSpacingBefore(16).setSpacingAfter(4);
  p.editAsText().setBold(true).setFontSize(11).setForegroundColor('#0B1A2E');
  var C = DocumentApp.HorizontalAlignment.CENTER, g = [0, 0, 0, 0], W = [60, 40, 42, 42, 42, 42, 52, 52, 58, 45], primeiro = true;
  function fmt(tab, cor, texto) { var row = tab.getRow(tab.getNumRows() - 1); for (var c = 0; c < row.getNumCells(); c++) { var cl = row.getCell(c); cl.setBackgroundColor(cor); cl.editAsText().setBold(true).setForegroundColor(texto); } }
  ids.sort(function (a, b) { return String(nomes[a] || '').localeCompare(String(nomes[b] || '')); }).forEach(function (fid) {
    if (!primeiro) body.appendPageBreak();
    primeiro = false;
    var pn = body.appendParagraph(nomes[fid] || '(funcionário removido)');
    pn.setSpacingBefore(10).setSpacingAfter(3);
    pn.editAsText().setBold(true).setFontSize(10).setForegroundColor('#0B1A2E');
    var linhas = [['Data', 'RDO', 'Ent. 1', 'Saí. 1', 'Ent. 2', 'Saí. 2', 'Normais', 'HE 50%', 'HE 100%', 'Total']], t = [0, 0, 0, 0];
    porFunc[fid].sort(function (a, b) { return a.ms - b.ms || a.rdo - b.rdo; }).forEach(function (x) {
      linhas.push([x.data, String(x.rdo), x.hs[0], x.hs[1], x.hs[2], x.hs[3], hh(x.hn), hh(x.h50), hh(x.h100), hh(x.tot)]);
      t[0] += x.hn; t[1] += x.h50; t[2] += x.h100; t[3] += x.tot;
    });
    linhas.push(['Subtotal', '', porFunc[fid].length + ' dias', '', '', '', hh(t[0]), hh(t[1]), hh(t[2]), hh(t[3])]);
    for (var k = 0; k < 4; k++) g[k] += t[k];
    var tab = body.appendTable(linhas);
    W.forEach(function (w, c) { tab.setColumnWidth(c, w); });
    compactarTabela_(tab); formatarCabecalhoTabela_(tab);
    alinharColunas_(tab, [C, C, C, C, C, C, C, C, C, C]);
    fmt(tab, '#E3E9F1', '#0B1A2E');
  });
  var pg = body.appendParagraph('Total Geral'); pg.setSpacingBefore(12).setSpacingAfter(3);
  pg.editAsText().setBold(true).setFontSize(10).setForegroundColor('#0B1A2E');
  var tt = body.appendTable([['Funcion.', '', '', '', '', '', 'Normais', 'HE 50%', 'HE 100%', 'Total'], [String(ids.length), '', '', '', '', '', hh(g[0]), hh(g[1]), hh(g[2]), hh(g[3])]]);
  W.forEach(function (w, c) { tt.setColumnWidth(c, w); });
  compactarTabela_(tt); formatarCabecalhoTabela_(tt);
  alinharColunas_(tt, [C, C, C, C, C, C, C, C, C, C]);
  fmt(tt, '#0B1A2E', '#ffffff');
}

// Página 1: horas por funcionário, separando diurna/noturna em normal, HE 50% e HE 100%
// (mesma regra de calcularCustoMaoDeObraDetalhado_, minuto a minuto).
function medHorasDetalhadas_(e1, s1, e2, s2, dataIso, ehFeriado, cfg) {
  var min = function (h) { var p = String(h).split(':'); return Number(p[0]) * 60 + Number(p[1]); };
  var segs = [];
  [[e1, s1], [e2, s2]].forEach(function (p) { if (p[0] && p[1]) { var a = min(p[0]), b = min(p[1]); if (b <= a) b += 1440; segs.push([a, b]); } });
  var dia = new Date(dataIso + 'T00:00:00').getDay(), dom = !!ehFeriado || dia === 0, sab = dia === 6;
  var lim = cfg.jornada * 60, ini = cfg.ini, fim = cfg.fim, acc = 0;
  var r = { n: 0, e50: 0, e100: 0, nn: 0, ne50: 0, ne100: 0 };
  segs.forEach(function (s) {
    for (var m = s[0]; m < s[1]; m++) {
      var tipo = dom ? 'e100' : (sab ? 'e50' : (acc < lim ? 'n' : 'e50'));
      var rel = m % 1440, not = ini > fim ? (rel >= ini || rel < fim) : (rel >= ini && rel < fim);
      r[not ? (tipo === 'n' ? 'nn' : 'n' + tipo) : tipo]++;
      acc++;
    }
  });
  return r;
}

function adicionarTotaisPorFuncionarioMedicao_(body, medicao, dadosPdf) {
  var diarioPorEtapa = {}, de = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  for (var i = 1; i < de.length; i++) diarioPorEtapa[String(de[i][0])] = String(de[i][1]);
  var rdos = {};
  (medicao.itens || []).forEach(function (it) { var id = diarioPorEtapa[String(it.diarioEtapaId)]; if (id) rdos[id] = true; });
  var info = {}, di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  for (var d = 1; d < di.length; d++) {
    if (!rdos[String(di[d][0])]) continue;
    info[String(di[d][0])] = { iso: Utilities.formatDate(new Date(di[d][3]), 'GMT', 'yyyy-MM-dd'), fer: di[d][11] === true || di[d][11] === 'TRUE' };
  }
  var c = obterConfigHorasExtras_(), hm = function (v) { var t = formatarHora_(v); var p = t.split(':'); return Number(p[0]) * 60 + Number(p[1]); };
  var cfg = { jornada: c.jornadaNormalHoras, ini: hm(c.horaInicioNoturno), fim: hm(c.horaFimNoturno) };
  // itens da medição (nome e valor/hora) e tarifas por função: normal = item base; HE = item "<BASE> HORA EXTRA ..."
  var itens = {};
  (dadosPdf.total || []).forEach(function (l) { if (String(l.chave).indexOf('q|') === 0) itens[String(l.chave).slice(2)] = { nome: rotuloItemMedicaoPdf_(l), vu: Number(l.valorUnitario) || 0 }; });
  var nomesItens = Object.keys(itens).map(function (k) { return itens[k]; });
  var tarifa = function (base) {
    var b = base.nome.toUpperCase(), irm = nomesItens.filter(function (x) { var n = x.nome.toUpperCase(); return n !== b && n.indexOf(b) === 0 && /EXTRA/.test(n); });
    var t100 = irm.filter(function (x) { return /DOMINGO|FERIADO|100/.test(x.nome.toUpperCase()); })[0], t50 = irm.filter(function (x) { return !/DOMINGO|FERIADO|100/.test(x.nome.toUpperCase()); })[0];
    return { n: base.vu, e50: t50 ? t50.vu : base.vu, e100: t100 ? t100.vu : base.vu };
  };
  var funcItem = {}, cf = obterDadosAba_(CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS);
  for (var k = 1; k < cf.length; k++) { var it = itens[String(cf[k][2])]; if (it && !/EXTRA/i.test(it.nome)) funcItem[String(cf[k][3])] = it; }
  var fu = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), mf = obterMapaFuncoes_(), cad = {}, nomes = {};
  for (var f = 1; f < fu.length; f++) { nomes[String(fu[f][0])] = fu[f][1]; cad[String(fu[f][0])] = (mf[fu[f][3]] && mf[fu[f][3]].nome) || fu[f][9] || ''; }
  var TAR = { n: 'n', e50: 'e50', e100: 'e100', nn: 'n', ne50: 'e50', ne100: 'e100' }, cacheTar = {};
  var por = {}, porV = {}, mdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  for (var m = 1; m < mdo.length; m++) {
    var r = info[String(mdo[m][1])]; if (!r) continue;
    var h = medHorasDetalhadas_(formatarHora_(mdo[m][6]), formatarHora_(mdo[m][7]), formatarHora_(mdo[m][12]), formatarHora_(mdo[m][13]), r.iso, r.fer, cfg);
    var fid = String(mdo[m][2]), a = por[fid] || (por[fid] = { n: 0, e50: 0, e100: 0, nn: 0, ne50: 0, ne100: 0 });
    var itf = funcItem[fid], tf = itf ? (cacheTar[itf.nome] || (cacheTar[itf.nome] = tarifa(itf))) : null;
    var av = porV[fid] || (porV[fid] = { n: 0, e50: 0, e100: 0, nn: 0, ne50: 0, ne100: 0 });
    Object.keys(h).forEach(function (x) {
      a[x] += h[x];
      // mesmo arredondamento da medição: horas com 2 casas por RDO
      if (tf && h[x]) av[x] += Math.round(Math.round(h[x] / 60 * 100) / 100 * tf[TAR[x]] * 100) / 100;
    });
  }
  var ids = Object.keys(por);
  if (!ids.length) return;
  var hh = function (min) { if (!min) return '—'; return Math.floor(min / 60) + ':' + ('0' + (min % 60)).slice(-2); };
  var rs = function (v) { return v ? formatarMoedaServidor_(v).replace('R$ ', '') : '—'; };
  var K = ['n', 'e50', 'e100', 'nn', 'ne50', 'ne100'];
  var gH = { n: 0, e50: 0, e100: 0, nn: 0, ne50: 0, ne100: 0 }, gV = { n: 0, e50: 0, e100: 0, nn: 0, ne50: 0, ne100: 0 };
  var C = DocumentApp.HorizontalAlignment.CENTER, R = DocumentApp.HorizontalAlignment.RIGHT;
  var titulo = function (txt) { var p = body.appendParagraph(txt); p.setSpacingBefore(10).setSpacingAfter(4); p.editAsText().setBold(true).setItalic(false).setFontSize(11).setForegroundColor('#0B1A2E'); };

  // 1) valor da hora por função
  var funcoes = {}, ordemF = [];
  ids.forEach(function (fid) { var it = funcItem[fid]; if (it && !funcoes[it.nome]) { funcoes[it.nome] = tarifa(it); ordemF.push(it.nome); } });
  if (ordemF.length) {
    titulo('Valor da Hora por Função');
    var lt = [['Função', 'Normal', 'HE 50%', 'HE 100%']];
    ordemF.sort().forEach(function (n) { var t = funcoes[n]; lt.push([n, formatarMoedaServidor_(t.n), formatarMoedaServidor_(t.e50), formatarMoedaServidor_(t.e100)]); });
    var tt = body.appendTable(lt);
    [175, 100, 100, 100].forEach(function (w, i) { tt.setColumnWidth(i, w); });
    compactarTabela_(tt); formatarCabecalhoTabela_(tt);
    alinharColunas_(tt, [null, C, C, C]);
    tt.editAsText().setFontSize(9).setItalic(false);
    var n1 = body.appendParagraph('Hora noturna: mesmo valor do tipo (normal, HE 50% ou HE 100%).');
    n1.setSpacingBefore(2); n1.editAsText().setFontSize(8).setItalic(true).setBold(false).setForegroundColor('#6B6B6B');
  }

  // 2) horas e valores por funcionário (em cada célula: horas / valor em R$)
  titulo('Totais por Funcionário');
  var linhas = [['Funcionário', 'Função', 'Normal', 'HE 50%', 'HE 100%', 'Noturna', 'Not. HE 50%', 'Not. HE 100%', 'Total']];
  ids.sort(function (x, y) { return String(nomes[x] || '').localeCompare(String(nomes[y] || '')); }).forEach(function (fid) {
    var a = por[fid], it = funcItem[fid], t = it ? funcoes[it.nome] : null, totH = 0, totV = 0, cel = [];
    K.forEach(function (x) {
      var v = Math.round((porV[fid][x] || 0) * 100) / 100;
      gH[x] += a[x]; gV[x] += v; totH += a[x]; totV += v;
      cel.push(a[x] ? hh(a[x]) + '\n' + rs(v) : '—');
    });
    linhas.push([nomes[fid] || '(removido)', it ? it.nome : (cad[fid] || '—')].concat(cel).concat([hh(totH) + '\n' + rs(totV)]));
  });
  var gtH = 0, gtV = 0; K.forEach(function (x) { gtH += gH[x]; gtV += gV[x]; });
  linhas.push(['TOTAL', ids.length + ' func.'].concat(K.map(function (x) { return gH[x] ? hh(gH[x]) + '\n' + rs(gV[x]) : '—'; })).concat([hh(gtH) + '\n' + rs(gtV)]));
  var t2 = body.appendTable(linhas);
  [96, 60, 45, 45, 45, 45, 45, 45, 49].forEach(function (w, i) { t2.setColumnWidth(i, w); });
  compactarTabela_(t2); formatarCabecalhoTabela_(t2);
  alinharColunas_(t2, [null, C, C, C, C, C, C, C, C]);
  t2.editAsText().setFontSize(8).setItalic(false);
  var ul = t2.getRow(t2.getNumRows() - 1);
  for (var i2 = 0; i2 < ul.getNumCells(); i2++) ul.getCell(i2).setBackgroundColor('#0B1A2E').editAsText().setBold(true).setForegroundColor('#ffffff');
  var nota = body.appendParagraph('Em cada célula: horas e valor (R$). Noturno: ' + formatarHora_(c.horaInicioNoturno) + ' às ' + formatarHora_(c.horaFimNoturno) + ' (horas de relógio). HE 50%: sábado e acima de ' + c.jornadaNormalHoras + 'h/dia; HE 100%: domingo e feriado.');
  nota.setSpacingBefore(4).setSpacingAfter(12); nota.editAsText().setFontSize(8).setItalic(true).setBold(false).setForegroundColor('#6B6B6B');
}
