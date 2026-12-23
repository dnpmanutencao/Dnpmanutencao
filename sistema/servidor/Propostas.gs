function gerarPropostas(token, orcamentoId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  var orcamento = obterOrcamento(token, orcamentoId);

  if (!orcamento.numeroProposta) {
    orcamento.numeroProposta = atribuirNumeroProposta_(orcamentoId);
  }

  var cliente = obterCliente(token, orcamento.clienteId);
  var contatoPrincipal = obterContatoPrincipal_(orcamento.clienteId) || { nome: '', email: '', telefone: '' };
  var empresa = obterConfigEmpresa(token);

  var pastaCliente = obterPastaClientePorId_(orcamento.clienteId);
  if (!pastaCliente) throw new Error('Pasta do cliente não encontrada no Drive. Verifique o cadastro do cliente.');
  var pastaPropostas = obterOuCriarPasta_('Propostas', pastaCliente);

  var dados = {
    titulo: orcamento.titulo,
    orcamento: orcamento,
    cliente: cliente,
    contatoPrincipal: contatoPrincipal,
    empresa: empresa
  };

  var revisao = obterProximaRevisaoProposta_(orcamentoId);
  var sufixoRevisao = revisao > 1 ? ' - Rev.' + revisao : '';

  var ano = new Date().getFullYear();
  var nomeBase = orcamento.numeroProposta + '-' + ano;

  var idComercial = construirDocumentoProposta_(dados, true);
  var arquivoComercial = exportarComoPdf_(idComercial, nomeBase + ' - PROPOSTA COMERCIAL ' + orcamento.titulo + sufixoRevisao, pastaPropostas);
  DriveApp.getFileById(idComercial).setTrashed(true);

  var idTecnica = construirDocumentoProposta_(dados, false);
  var arquivoTecnica = exportarComoPdf_(idTecnica, nomeBase + ' - PROPOSTA TECNICA ' + orcamento.titulo + sufixoRevisao, pastaPropostas);
  DriveApp.getFileById(idTecnica).setTrashed(true);

  registrarPropostaGerada_(orcamentoId, revisao, arquivoComercial, arquivoTecnica, usuario);
  registrarLog_(usuario.id, usuario.email, 'GERAR_PROPOSTA', orcamento.titulo + ' (Rev. ' + revisao + ')');

  return {
    sucesso: true,
    revisao: revisao,
    comercialUrl: arquivoComercial.getUrl(),
    tecnicaUrl: arquivoTecnica.getUrl(),
    comercialNome: arquivoComercial.getName(),
    tecnicaNome: arquivoTecnica.getName(),
    pastaUrl: pastaPropostas.getUrl()
  };
}

function obterProximaRevisaoProposta_(orcamentoId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PROPOSTAS_GERADAS);
  var maiorRevisao = 0;
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(orcamentoId)) {
      var r = Number(dados[i][2]) || 0;
      if (r > maiorRevisao) maiorRevisao = r;
    }
  }
  return maiorRevisao + 1;
}

function registrarPropostaGerada_(orcamentoId, revisao, arquivoComercial, arquivoTecnica, usuario) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROPOSTAS_GERADAS);
  aba.appendRow([
    Utilities.getUuid(), orcamentoId, revisao,
    arquivoComercial.getId(), arquivoComercial.getName(),
    arquivoTecnica.getId(), arquivoTecnica.getName(),
    usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.PROPOSTAS_GERADAS);
}

function listarPropostasGeradas(token, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.PROPOSTAS_GERADAS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== String(orcamentoId)) continue;
    lista.push({
      id: dados[i][0], revisao: Number(dados[i][2]) || 0,
      comercialUrl: obterUrlArquivoDrive_(dados[i][3]), comercialNome: dados[i][4],
      tecnicaUrl: obterUrlArquivoDrive_(dados[i][5]), tecnicaNome: dados[i][6],
      criadoEm: dados[i][8] ? Utilities.formatDate(new Date(dados[i][8]), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') : ''
    });
  }
  lista.sort(function (a, b) { return b.revisao - a.revisao; });
  return lista;
}

function obterUrlArquivoDrive_(arquivoId) {
  if (!arquivoId) return '';
  try { return DriveApp.getFileById(arquivoId).getUrl(); } catch (e) { return ''; }
}

function atribuirNumeroProposta_(orcamentoId) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valores = aba.getDataRange().getValues();
  var cabecalhos = valores[0];
  var colNumero = cabecalhos.indexOf('NumeroProposta');

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(orcamentoId)) {
      var novoNumero = obterProximoNumeroProposta_();
      aba.getRange(i + 1, colNumero + 1).setValue(novoNumero);
      return novoNumero;
    }
  }
  throw new Error('Orçamento não encontrado.');
}

function exportarComoPdf_(docId, nomeArquivo, pastaDestino) {
  Utilities.sleep(1500);
  var blob = DriveApp.getFileById(docId).getAs('application/pdf');
  blob.setName(nomeArquivo + '.pdf');
  var arquivo = pastaDestino.createFile(blob);
  // Link público (view), sem exigir login Google — cliente recebe o link e abre direto.
  try { arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* ignora */ }
  return arquivo;
}

function formatarMoedaServidor_(valor) {
  var num = Number(valor) || 0;
  var partes = num.toFixed(2).split('.');
  var inteiro = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return 'R$ ' + inteiro + ',' + partes[1];
}

// Percentual da etapa não trava mais em número inteiro (ver calcularPercentualPorQuantidade_)
// — mostrar cru daria "42.452380952..." pro usuário. Arredonda só pra exibição, mantendo até
// 2 casas e sem zeros à direita; a conta de valorMedido em si usa sempre o número cru.
function formatarPercentualServidor_(valor) {
  var num = Number(valor) || 0;
  var arred = Math.round(num * 100) / 100;
  return Number.isInteger(arred) ? String(arred) : String(arred.toFixed(2));
}

// Quantidade em horas decimais (ex: 8.42) vira "8h25min" — mais fácil de conferir contra o
// relógio batido do que a fração de hora. Só se aplica quando a unidade do item é "H"; outras
// unidades (un, m, kg...) continuam mostradas como número puro.
function formatarQuantidadeMedicaoServidor_(valor, unidade) {
  var num = Number(valor) || 0;
  if (!/^(H|HH|HR|HRS|HORA|HORAS|HH\.?)$/i.test(String(unidade || '').trim())) return String(num);
  var totalMinutos = Math.round(num * 60);
  var horas = Math.floor(totalMinutos / 60);
  var minutos = totalMinutos % 60;
  return horas + 'h' + (minutos < 10 ? '0' : '') + minutos + 'min';
}

function formatarCnpjExibicao(cnpj) {
  if (!cnpj) return '';
  var limpo = String(cnpj).replace(/\D/g, '');
  if (limpo.length !== 14) return cnpj;
  return limpo.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
}

function construirDocumentoProposta_(dados, incluirComercial) {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado. Execute importarTemplateProposta() primeiro.');

  var copiaMeta = Drive.Files.copy({ name: 'tmp-proposta-' + Utilities.getUuid() }, templateId);
  Utilities.sleep(2000);
  var doc = DocumentApp.openById(copiaMeta.id);
  var body = doc.getBody();

  var emp = dados.empresa;
  var cli = dados.cliente;
  var orc = dados.orcamento;
  var contato = dados.contatoPrincipal;

  var hoje = new Date();
  var meses = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
  var cnpjEmpresaFmt = formatarCnpj_(String(emp.cnpj || '').replace(/\D/g, '')) || emp.cnpj || '';
  var cnpjClienteFmt = formatarCnpjExibicao(cli.cnpj) || '';

  var valores = [
    dados.titulo,
    (emp.cidade || '').toUpperCase(),
    (emp.estado || '').toUpperCase(),
    ('0' + hoje.getDate()).slice(-2),
    meses[hoje.getMonth()],
    String(hoje.getFullYear()),
    emp.razaoSocial || '',
    cnpjEmpresaFmt,
    emp.email || '',
    emp.telefone || '',
    (emp.cidade || '') + ' - (' + (emp.estado || '') + ')',
    cli.nomeEmpresa || '',
    cnpjClienteFmt,
    contato.email || '',
    contato.telefone || '',
    contato.nome || '',
    dados.titulo,
    emp.responsavelNome || '',
    emp.responsavelCargo || '',
    emp.responsavelTelefone || '',
    emp.responsavelEmail || '',
    emp.nomeFantasia || '',
    emp.nomeFantasia || '',
    emp.nomeFantasia || '',
    emp.nomeFantasia || '',
    emp.razaoSocial || '',
    emp.nomeFantasia || '',
    cnpjEmpresaFmt,
    emp.crea || '',
    emp.im || '',
    emp.endereco || '',
    emp.email || '',
    emp.site || '',
    dados.titulo,
    emp.nomeFantasia || '',
    emp.horarioSegQuiInicio || '',
    emp.horarioSegQuiFim || '',
    emp.horarioSexInicio || '',
    emp.horarioSexFim || '',
    emp.nomeFantasia || '',
    emp.nomeFantasia || '',
    orc.prazoExecucao || '',
    formatarMoedaServidor_(orc.vendaTotal).replace('R$ ', ''),
    orc.formaPagamento || '',
    (orc.validadeProposta || '') + ''
  ];

  preencherPlaceholders_(body, valores);
  preencherPlaceholders_(doc.getFooter(), [emp.nomeFantasia || '', emp.site || '']);

  if (!incluirComercial) {
    body.getParagraphs()[0].editAsText().replaceText('Comercial', 'Técnica');
  }

  preencherEscopo_(body, orc);
  preencherExclusoes_(body, orc);
  processarSecaoComercial_(body, orc, incluirComercial);

  doc.saveAndClose();
  return doc.getId();
}

function preencherPlaceholders_(escopo, valores) {
  if (!escopo) return;
  var encontrados = [];
  var resultado = escopo.findText('X{2,}');
  while (resultado !== null) {
    encontrados.push(resultado);
    resultado = escopo.findText('X{2,}', resultado);
  }
  if (encontrados.length !== valores.length) {
    throw new Error('Template de proposta desalinhado: esperados ' + valores.length + ' campos, encontrados ' + encontrados.length + '.');
  }
  for (var i = encontrados.length - 1; i >= 0; i--) {
    var elemento = encontrados[i].getElement().asText();
    var inicio = encontrados[i].getStartOffset();
    var fim = encontrados[i].getEndOffsetInclusive();
    elemento.deleteText(inicio, fim);
    elemento.insertText(inicio, String(valores[i] || ''));
  }
}

function preencherEscopo_(body, orc) {
  var match = body.findText('\\(Descrever escopo, quantidades e valores\\)');
  if (!match) return;
  var paragrafoInstrucao = match.getElement().getParent().asParagraph();
  var indice = body.getChildIndex(paragrafoInstrucao);

  for (var r = 0; r < 10; r++) {
    body.removeChild(body.getChild(indice));
  }

  var pos = indice;
  if (orc.escopoTipo === 'manual') {
    var linhas = String(orc.escopoTexto || '').split('\n');
    linhas.forEach(function (linha) {
      var comMarcador = /^•\s+/.test(linha);
      var texto = comMarcador ? linha.replace(/^•\s+/, '') : linha;
      if (comMarcador) {
        body.insertListItem(pos, texto).setGlyphType(DocumentApp.GlyphType.BULLET);
      } else {
        body.insertParagraph(pos, texto);
      }
      pos++;
    });
  } else {
    orc.etapas.forEach(function (etapa) {
      clonarParagrafoEstilo_(body, '6\\.1 Inclusões', 'Etapa ' + etapa.numero + ' — ' + etapa.nome +
        (etapa.faturamentoDireto ? ' (faturamento direto — fornecimento pelo cliente)' : ''), pos);
      pos++;

      var linhasTabela = [['Descrição', 'Quantidade', 'Unidade']];
      etapa.itens.forEach(function (item) {
        linhasTabela.push([item.descricao, String(item.quantidade), item.unidade || '']);
      });
      var tabela = body.insertTable(pos, linhasTabela);
      tabela.setColumnWidth(0, 300);
      tabela.setColumnWidth(1, 90);
      tabela.setColumnWidth(2, 78);
      compactarTabela_(tabela);
      formatarCabecalhoTabela_(tabela);
      alinharColunas_(tabela, [null, DocumentApp.HorizontalAlignment.RIGHT, DocumentApp.HorizontalAlignment.CENTER]);
      pos++;

      var pEspaco = body.insertParagraph(pos, '');
      pEspaco.setSpacingAfter(4);
      pos++;
    });
    if (orc.escopoTexto) {
      body.insertParagraph(pos, 'Observações: ' + orc.escopoTexto);
      pos++;
    }
  }
}

function preencherExclusoes_(body, orc) {
  var match = body.findText('6\\.2 Exclusões');
  if (!match) return;
  var paragrafoHeading = match.getElement().getParent().asParagraph();
  var indiceConteudo = body.getChildIndex(paragrafoHeading) + 1;

  var paragrafoModelo = null;
  if (body.getNumChildren() > indiceConteudo) {
    var candidato = body.getChild(indiceConteudo);
    if (candidato.getType() === DocumentApp.ElementType.PARAGRAPH) paragrafoModelo = candidato.asParagraph().copy();
  }
  if (body.getNumChildren() > indiceConteudo) body.removeChild(body.getChild(indiceConteudo));

  var linhas = String(orc.exclusoes || '').split('\n')
    .map(function (l) { return l.trim(); })
    .filter(function (l) { return l !== ''; });
  if (linhas.length === 0) linhas = ['Não há exclusões além do escopo descrito.'];

  var pos = indiceConteudo;
  linhas.forEach(function (linha) {
    var paragrafo = paragrafoModelo ? body.insertParagraph(pos, paragrafoModelo.copy()) : body.insertParagraph(pos, '');
    var texto = paragrafo.editAsText();
    var comprimento = texto.getText().length;
    if (comprimento > 0) texto.deleteText(0, comprimento - 1);
    texto.insertText(0, linha);
    pos++;
  });
}

function clonarParagrafoEstilo_(body, textoReferencia, textoNovo, indiceInsercao) {
  var referencia = body.findText(textoReferencia);
  var paragrafoFinal;

  if (referencia) {
    var paragrafoRef = referencia.getElement().getParent().asParagraph();
    var clone = paragrafoRef.copy();
    paragrafoFinal = (indiceInsercao === undefined)
      ? body.appendParagraph(clone)
      : body.insertParagraph(indiceInsercao, clone);

    var textoEl = paragrafoFinal.editAsText();
    var comprimento = textoEl.getText().length;
    if (comprimento > 0) textoEl.deleteText(0, comprimento - 1);
    textoEl.insertText(0, textoNovo);
  } else {
    paragrafoFinal = (indiceInsercao === undefined)
      ? body.appendParagraph(textoNovo)
      : body.insertParagraph(indiceInsercao, textoNovo);
  }
  return paragrafoFinal;
}

function compactarTabela_(tabela) {
  tabela.setBorderColor('#D8DCE3');
  tabela.setBorderWidth(0.75);
  for (var r = 0; r < tabela.getNumRows(); r++) {
    var linha = tabela.getRow(r);
    for (var c = 0; c < linha.getNumCells(); c++) {
      var celula = linha.getCell(c);
      celula.setPaddingTop(4).setPaddingBottom(4).setPaddingLeft(6).setPaddingRight(6);
      celula.editAsText().setFontSize(10);
      var paragrafo = celula.getChild(0).asParagraph();
      paragrafo.setSpacingBefore(0).setSpacingAfter(0);
    }
  }
}

function alinharColunas_(tabela, alinhamentos) {
  for (var r = 0; r < tabela.getNumRows(); r++) {
    var linha = tabela.getRow(r);
    for (var c = 0; c < linha.getNumCells() && c < alinhamentos.length; c++) {
      if (alinhamentos[c]) {
        linha.getCell(c).getChild(0).asParagraph().setAlignment(alinhamentos[c]);
      }
    }
  }
}

function processarSecaoComercial_(body, orc, incluirComercial) {
  var match = body.findText('CONDIÇÕES COMERCIAIS');
  if (!match) return;
  var paragrafoCondicoes = match.getElement().getParent().asParagraph();
  var indiceCondicoes = body.getChildIndex(paragrafoCondicoes);
  var indiceQuebra = indiceCondicoes - 1;

  if (!incluirComercial) {
    var total = body.getNumChildren();
    for (var i = total - 1; i >= indiceQuebra; i--) {
      var filho = body.getChild(i);
      try {
        body.removeChild(filho);
      } catch (e) {
        filho.asParagraph().clear();
      }
    }
    return;
  }

  body.appendPageBreak();
  clonarParagrafoEstilo_(body, '12\\. TEMPO DE EXECUÇÃO', 'DETALHAMENTO DE VALORES');

  var linhasFinal = [['Descrição', 'Quantidade', 'Unitário', 'Valor Total']];
  var etapasDnp = orc.etapas.filter(function (e) { return !e.faturamentoDireto; });
  var etapasFD = orc.etapas.filter(function (e) { return e.faturamentoDireto; });
  etapasDnp.forEach(function (etapa, idx) {
    linhasFinal.push([(idx + 1) + ' ' + etapa.nome.toUpperCase(), '', '', '']);
    etapa.itens.forEach(function (item) {
      linhasFinal.push([
        item.descricao,
        item.quantidade + ' ' + (item.unidade || ''),
        formatarMoedaServidor_(item.vendaUnitario),
        formatarMoedaServidor_(item.vendaTotal)
      ]);
    });
    linhasFinal.push(['SUBTOTAL', '', '', formatarMoedaServidor_(etapa.subtotalVenda)]);
  });
  linhasFinal.push(['VALOR TOTAL DA PROPOSTA', '', '', formatarMoedaServidor_(orc.vendaTotal)]);

  var tabelaFinal = body.appendTable(linhasFinal);
  tabelaFinal.setColumnWidth(0, 240);
  tabelaFinal.setColumnWidth(1, 90);
  tabelaFinal.setColumnWidth(2, 70);
  tabelaFinal.setColumnWidth(3, 70);
  compactarTabela_(tabelaFinal);
  formatarTabelaFinal_(tabelaFinal, etapasDnp);
  alinharColunas_(tabelaFinal, [
    null,
    DocumentApp.HorizontalAlignment.CENTER,
    DocumentApp.HorizontalAlignment.RIGHT,
    DocumentApp.HorizontalAlignment.RIGHT
  ]);

  var extenso = body.appendParagraph('Valor por extenso: ' + numeroPorExtenso_(orc.vendaTotal) + '.');
  extenso.setSpacingBefore(8);
  extenso.editAsText().setItalic(true).setFontSize(9).setForegroundColor('#6B6B6B');

  adicionarDescritivoImpostos_(body, orc);
  adicionarFaturamentoDireto_(body, etapasFD);
}

// Relação de materiais por faturamento direto: o cliente compra e paga o fornecedor.
// Valores estimativos, a custo, FORA do valor total da proposta.
var AVISO_FATURAMENTO_DIRETO_ = [
  'Os materiais abaixo serão adquiridos pelo CONTRATANTE por faturamento direto, com nota fiscal emitida pelo fornecedor em nome do contratante, e NÃO fazem parte do valor desta proposta.',
  'Os valores informados são ESTIMATIVOS, baseados em cotações preliminares e tabelas de referência (SINAPI e varejo), e servem apenas para planejamento do contratante.',
  'A DNP não se responsabiliza por preços, cotações, prazos de entrega, disponibilidade, frete ou variações de mercado dos materiais. Quantidades de projeto básico, sujeitas a ajuste no projeto executivo; perdas, sobras e reposições por conta do contratante.',
  'A DNP pode indicar fornecedores, conferir especificações e acompanhar o recebimento em obra, sem responsabilidade solidária pela compra.'
];

function adicionarFaturamentoDireto_(body, etapasFD) {
  if (!etapasFD || !etapasFD.length) return;
  body.appendPageBreak();
  clonarParagrafoEstilo_(body, 'DETALHAMENTO DE VALORES', 'MATERIAIS POR FATURAMENTO DIRETO (VALORES ESTIMATIVOS)');
  AVISO_FATURAMENTO_DIRETO_.forEach(function (t) {
    var p = body.appendParagraph(t);
    p.setSpacingAfter(4);
    p.editAsText().setFontSize(9).setForegroundColor('#4A4A4A');
  });

  var linhas = [['Descrição', 'Quantidade', 'Unitário estimado', 'Total estimado']];
  var total = 0;
  etapasFD.forEach(function (etapa, idx) {
    linhas.push([(idx + 1) + ' ' + etapa.nome.toUpperCase(), '', '', '']);
    var sub = 0;
    etapa.itens.forEach(function (item) {
      sub += Number(item.custoTotal) || 0;
      linhas.push([
        item.descricao,
        item.quantidade + ' ' + (item.unidade || ''),
        formatarMoedaServidor_(item.custoUnitario),
        formatarMoedaServidor_(item.custoTotal)
      ]);
    });
    total += sub;
    linhas.push(['SUBTOTAL ESTIMADO', '', '', formatarMoedaServidor_(sub)]);
  });
  linhas.push(['TOTAL ESTIMADO DOS MATERIAIS (não incluso no valor da proposta)', '', '', formatarMoedaServidor_(total)]);

  var tabela = body.appendTable(linhas);
  tabela.setColumnWidth(0, 240);
  tabela.setColumnWidth(1, 90);
  tabela.setColumnWidth(2, 70);
  tabela.setColumnWidth(3, 70);
  compactarTabela_(tabela);
  formatarTabelaFinal_(tabela, etapasFD);
  alinharColunas_(tabela, [
    null,
    DocumentApp.HorizontalAlignment.CENTER,
    DocumentApp.HorizontalAlignment.RIGHT,
    DocumentApp.HorizontalAlignment.RIGHT
  ]);
}

// Descritivo de impostos (Simples Nacional - Anexo III): líquido, impostos por tributo e total.
var DISTRIBUICAO_DAS_ = [
  ['CPP (INSS patronal)', 43.40], ['ISS', 33.50], ['COFINS', 12.82],
  ['PIS', 2.78], ['IRPJ', 4.00], ['CSLL', 3.50]
];

function adicionarDescritivoImpostos_(body, orc) {
  var R = function (x) { return Math.round((Number(x) || 0) * 100) / 100; };
  var pct = function (x) { return x.toFixed(2).replace('.', ',') + '%'; };
  var impostos = 0;
  (orc.etapas || []).forEach(function (etapa) {
    if (etapa.faturamentoDireto) return;
    (etapa.itens || []).forEach(function (item) {
      impostos += (Number(item.vendaTotal) || 0) * (Number(item.imposto) || 0) / 100;
    });
  });
  impostos = R(impostos);
  var total = R(orc.vendaTotal);
  if (!(impostos > 0) || !(total > 0)) return;
  var liquido = R(total - impostos);
  var aliquota = impostos / total * 100;

  var titulo = body.appendParagraph('DESCRITIVO DE IMPOSTOS');
  titulo.setSpacingBefore(14);
  titulo.editAsText().setItalic(false).setBold(true).setFontSize(10).setForegroundColor('#0B1A2E');

  var linhas = [['Descrição', '%', 'Valor']];
  linhas.push(['VALOR LÍQUIDO DOS SERVIÇOS', '', formatarMoedaServidor_(liquido)]);
  linhas.push(['IMPOSTOS - SIMPLES NACIONAL (DAS)', pct(aliquota), formatarMoedaServidor_(impostos)]);
  var soma = 0;
  DISTRIBUICAO_DAS_.forEach(function (d, k) {
    var valor = k < DISTRIBUICAO_DAS_.length - 1 ? R(impostos * d[1] / 100) : R(impostos - soma);
    soma = R(soma + valor);
    linhas.push(['     ' + d[0] + ' (' + pct(d[1]) + ' do DAS)', pct(aliquota * d[1] / 100), formatarMoedaServidor_(valor)]);
  });
  linhas.push(['VALOR TOTAL DA PROPOSTA', '', formatarMoedaServidor_(total)]);

  var tabela = body.appendTable(linhas);
  tabela.setColumnWidth(0, 300);
  tabela.setColumnWidth(1, 70);
  tabela.setColumnWidth(2, 100);
  compactarTabela_(tabela);
  formatarCabecalhoTabela_(tabela);
  [1, 2, linhas.length - 1].forEach(function (r) {
    var linha = tabela.getRow(r);
    for (var c = 0; c < linha.getNumCells(); c++) {
      linha.getCell(c).editAsText().setBold(true);
      if (r === linhas.length - 1) linha.getCell(c).setBackgroundColor('#dde3ea');
    }
  });
  for (var r2 = 3; r2 < linhas.length - 1; r2++) {
    var lin = tabela.getRow(r2);
    for (var c2 = 0; c2 < lin.getNumCells(); c2++) lin.getCell(c2).editAsText().setFontSize(8).setForegroundColor('#4A4A4A');
  }
  alinharColunas_(tabela, [null, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.RIGHT]);

  var nota = body.appendParagraph('Empresa optante pelo Simples Nacional (Anexo III). Os tributos são recolhidos em guia única (DAS) e já estão incluídos no valor total; não há retenção destacada na nota fiscal. Valores aproximados (Lei 12.741/2012).');
  nota.setSpacingBefore(6);
  nota.editAsText().setBold(false).setItalic(true).setFontSize(8).setForegroundColor('#6B6B6B');
}

function formatarCabecalhoTabela_(tabela) {
  var linhaCabecalho = tabela.getRow(0);
  for (var i = 0; i < linhaCabecalho.getNumCells(); i++) {
    var celula = linhaCabecalho.getCell(i);
    celula.setBackgroundColor('#0B1A2E');
    celula.editAsText().setBold(true).setForegroundColor('#ffffff');
  }
}

function formatarTabelaFinal_(tabela, etapas) {
  formatarCabecalhoTabela_(tabela);

  var linhaAtual = 1;
  etapas.forEach(function (etapa) {
    var linhaEtapa = tabela.getRow(linhaAtual);
    for (var i = 0; i < linhaEtapa.getNumCells(); i++) {
      linhaEtapa.getCell(i).setBackgroundColor('#dde3ea').editAsText().setBold(true);
    }
    linhaAtual += 1 + etapa.itens.length;

    var linhaSubtotal = tabela.getRow(linhaAtual);
    for (var j = 0; j < linhaSubtotal.getNumCells(); j++) {
      linhaSubtotal.getCell(j).setBackgroundColor('#f4f6f8').editAsText().setBold(true);
    }
    linhaAtual += 1;
  });

  var linhaTotal = tabela.getRow(tabela.getNumRows() - 1);
  for (var k = 0; k < linhaTotal.getNumCells(); k++) {
    linhaTotal.getCell(k).setBackgroundColor('#0B1A2E').editAsText().setBold(true).setForegroundColor('#ffffff');
  }
}

/* ---------- Tabela de HH por função (dentro do orçamento) ---------- */
// As "funções" são os itens por hora do catálogo de Mão de Obra (aba ItensMaoDeObra). Os preços de
// extra e noturno são calculados com as mesmas regras do sistema (extra 50% = x1,5, extra 100% = x2,
// noturno = + adicional noturno) e depois recebem o BDI. Custo, BDI e nome exibido podem ser
// ajustados por orçamento (aba OrcamentoHH); vazio = volta ao valor padrão.

var HH_ABA_ = 'OrcamentoHH';
var HH_ABA_ITENS_MO_ = 'ItensMaoDeObra';
var HH_CABECALHO_ = ['ID', 'OrcamentoID', 'ItemMOID', 'Incluir', 'CustoHora', 'BDIPercentual', 'AtualizadoEm', 'NomeExibicao'];

function obterAbaHh_() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(HH_ABA_);
  if (!aba) {
    aba = planilha.insertSheet(HH_ABA_);
    aba.setFrozenRows(1);
  }
  if (String(aba.getRange(1, HH_CABECALHO_.length).getValue()) !== HH_CABECALHO_[HH_CABECALHO_.length - 1]) {
    aba.getRange(1, 1, 1, HH_CABECALHO_.length).setValues([HH_CABECALHO_]);
  }
  return aba;
}

function numeroOuNuloHh_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
}

function nomeHhExibicao_(nome) {
  var mapa = { 'MECANICO': 'Mecânico', 'ELETROMECANICO': 'Eletromecânico', 'TECNICO': 'Técnico', 'LIDER': 'Líder' };
  var minusculas = ['de', 'da', 'do', 'e'];
  return String(nome || '').trim().split(/\s+/).map(function (p, i) {
    var maiuscula = p.toUpperCase();
    if (mapa[maiuscula]) return mapa[maiuscula];
    var baixa = p.toLowerCase();
    if (i > 0 && minusculas.indexOf(baixa) >= 0) return baixa;
    return baixa.split('-').map(function (s) { return s.charAt(0).toUpperCase() + s.slice(1); }).join('-');
  }).join(' ');
}

// Função-base por hora: unidade de hora e que não seja uma variante já cadastrada (noturno / hora extra).
function ehItemHoraBaseHh_(unidade, nome) {
  var u = String(unidade || '').trim().toLowerCase();
  if (['h', 'hr', 'hh', 'hora', 'horas'].indexOf(u) < 0) return false;
  return !/NOTUR|HORA EXTRA|\bEXTRA\b/i.test(String(nome));
}

function formatarHoraHh_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  if (typeof v === 'number') {
    var min = Math.round(v * 24 * 60);
    return ('0' + (Math.floor(min / 60) % 24)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2);
  }
  return String(v);
}

function montarTabelaHh_(orcamentoId) {
  var cfgBdi = obterConfigBDI_();
  var bdiPadrao = arredondarMoeda_(calcularBDI_(cfgBdi.imposto, cfgBdi.taxaAdministrativa, cfgBdi.taxaEngenharia, cfgBdi.lucroEsperado) * 100);
  var cfgHe = obterConfigHorasExtras_();

  var salvos = {};
  var dadosHh = obterAbaHh_().getDataRange().getValues();
  for (var i = 1; i < dadosHh.length; i++) {
    if (String(dadosHh[i][1]) === String(orcamentoId)) salvos[String(dadosHh[i][2])] = dadosHh[i];
  }

  var itens = obterPlanilha_().getSheetByName(HH_ABA_ITENS_MO_).getDataRange().getValues();
  var linhas = [];
  for (var f = 1; f < itens.length; f++) {
    var item = itens[f];
    if (!item[0] || item[5] === false || String(item[5]).toUpperCase() === 'FALSE') continue;
    if (!ehItemHoraBaseHh_(item[3], item[2])) continue;

    var salvo = salvos[String(item[0])];
    var incluir = salvo ? !(salvo[3] === false || String(salvo[3]).toUpperCase() === 'FALSE') : true;
    var custoOv = salvo ? numeroOuNuloHh_(salvo[4]) : null;
    var bdiOv = salvo ? numeroOuNuloHh_(salvo[5]) : null;
    var nomeOv = salvo && salvo[7] ? String(salvo[7]) : '';
    var custoCad = Number(item[4]) || 0;
    var custo = custoOv !== null ? custoOv : custoCad;
    var bdi = bdiOv !== null ? bdiOv : bdiPadrao;
    var fator = 1 + bdi / 100;
    var nomePadrao = nomeHhExibicao_(item[2]);

    linhas.push({
      itemId: item[0], codigo: item[1], nomeCatalogo: String(item[2]), nomePadrao: nomePadrao,
      nomeOverride: nomeOv, nome: nomeOv || nomePadrao, incluir: incluir,
      custoCadastrado: arredondarMoeda_(custoCad), custoOverride: custoOv, custo: arredondarMoeda_(custo),
      bdiOverride: bdiOv, bdi: bdi,
      normal: arredondarMoeda_(custo * fator),
      extra50: arredondarMoeda_(custo * (1 + cfgHe.percentualExtra50 / 100) * fator),
      extra100: arredondarMoeda_(custo * (1 + cfgHe.percentualExtra100 / 100) * fator),
      noturno: arredondarMoeda_(custo * (1 + cfgHe.percentualNoturno / 100) * fator)
    });
  }
  linhas.sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome)); });

  return {
    orcamentoId: orcamentoId, bdiPadrao: bdiPadrao,
    percentualExtra50: cfgHe.percentualExtra50, percentualExtra100: cfgHe.percentualExtra100,
    percentualNoturno: cfgHe.percentualNoturno, jornadaNormalHoras: cfgHe.jornadaNormalHoras,
    horaInicioNoturno: formatarHoraHh_(cfgHe.horaInicioNoturno), horaFimNoturno: formatarHoraHh_(cfgHe.horaFimNoturno),
    linhas: linhas
  };
}

function obterTabelaHhOrcamento(token, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  return montarTabelaHh_(orcamentoId);
}

// campos: { incluir: bool, custo: número|null, bdi: número|null, nome: texto|null } — null/vazio volta ao padrão.
function salvarLinhaHhOrcamento(token, orcamentoId, itemId, campos) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  campos = campos || {};
  var aba = obterAbaHh_();
  var valores = aba.getDataRange().getValues();
  var idx = -1;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][1]) === String(orcamentoId) && String(valores[i][2]) === String(itemId)) { idx = i; break; }
  }
  var atual = idx > 0 ? valores[idx].slice(0, 8) : [Utilities.getUuid(), orcamentoId, itemId, true, '', '', '', ''];
  while (atual.length < 8) atual.push('');

  if (campos.incluir !== undefined) atual[3] = !!campos.incluir;
  if (campos.custo !== undefined) {
    var c = numeroOuNuloHh_(campos.custo);
    if (c !== null && c < 0) throw new Error('O custo por hora não pode ser negativo.');
    atual[4] = c === null ? '' : c;
  }
  if (campos.bdi !== undefined) {
    var b = numeroOuNuloHh_(campos.bdi);
    if (b !== null && (b < 0 || b > 1000)) throw new Error('Informe um BDI entre 0% e 1000%.');
    atual[5] = b === null ? '' : b;
  }
  if (campos.nome !== undefined) {
    atual[7] = (campos.nome === null || String(campos.nome).trim() === '') ? '' : String(campos.nome).trim().slice(0, 120);
  }
  atual[6] = new Date();

  if (idx > 0) aba.getRange(idx + 1, 1, 1, 8).setValues([atual]); else aba.appendRow(atual);
  return montarTabelaHh_(orcamentoId);
}

function gerarTabelaHhPdf(token, orcamentoId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  var dadosOrc = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);
  var orc = null;
  for (var i = 1; i < dadosOrc.length; i++) {
    if (String(dadosOrc[i][0]) === String(orcamentoId)) { orc = dadosOrc[i]; break; }
  }
  if (!orc) throw new Error('Orçamento não encontrado.');

  var tabela = montarTabelaHh_(orcamentoId);
  var linhas = tabela.linhas.filter(function (l) { return l.incluir; });
  if (!linhas.length) throw new Error('Marque ao menos uma função para entrar na tabela de HH.');

  var numero = Number(orc[11]) || atribuirNumeroProposta_(orcamentoId);
  var ano = orc[5] ? new Date(orc[5]).getFullYear() : new Date().getFullYear();
  var nomeCliente = obterMapaNomesClientes_()[orc[1]] || '(cliente removido)';
  var empresa = obterConfigEmpresa(token);
  var pastaCliente = obterPastaClientePorId_(orc[1]);
  if (!pastaCliente) throw new Error('Pasta do cliente não encontrada no Drive. Verifique o cadastro do cliente.');
  var pastaPropostas = obterOuCriarPasta_('Propostas', pastaCliente);
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy');

  var doc = criarDocumentoComLetterhead_('tmp-tabela-hh-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'TABELA DE VALORES DE HORA-HOMEM (HH)').editAsText().setFontSize(14);
  subtituloDocumento_(body, 'Proposta ' + numero + '-' + ano + '  |  ' + orc[2]).setSpacingAfter(6);

  var tabInfo = body.appendTable([
    ['Cliente', nomeCliente, 'Data', hoje],
    ['Proposta', numero + '-' + ano, 'Validade', orc[10] ? (/^\d+$/.test(String(orc[10]).trim()) ? String(orc[10]).trim() + ' dias' : String(orc[10])) : '—']
  ]);
  formatarTabelaOsEpi_(tabInfo, [70, 200, 55, 115], 9, false);
  for (var rI = 0; rI < 2; rI++) {
    [0, 2].forEach(function (col) {
      tabInfo.getRow(rI).getCell(col).editAsText().setBold(true);
      tabInfo.getRow(rI).getCell(col).setBackgroundColor('#EEF1F5');
    });
  }

  paragrafoOsEpi_(body, 'Apresentamos os valores da hora-homem (HH) por função, em reais (R$), para a prestação de serviços de manutenção e instalação industrial.').setSpacingBefore(8);

  secaoOsEpi_(body, 'VALORES POR FUNÇÃO (R$ / HH)');
  var matriz = [['Função', 'HH Normal', 'HH Extra ' + tabela.percentualExtra50 + '%', 'HH Extra ' + tabela.percentualExtra100 + '%', 'HH Noturno']];
  linhas.forEach(function (l) {
    matriz.push([l.nome, formatarMoedaServidor_(l.normal), formatarMoedaServidor_(l.extra50), formatarMoedaServidor_(l.extra100), formatarMoedaServidor_(l.noturno)]);
  });
  var tab = body.appendTable(matriz);
  formatarTabelaOsEpi_(tab, [158, 70, 70, 70, 72], 9, true);
  var CENTRO = DocumentApp.HorizontalAlignment.CENTER;
  alinharColunas_(tab, [DocumentApp.HorizontalAlignment.LEFT, CENTRO, CENTRO, CENTRO, CENTRO]);

  secaoOsEpi_(body, 'CONDIÇÕES DE APLICAÇÃO');
  listaOsEpi_(body, [
    'Valores expressos em reais (R$) por hora-homem (HH) trabalhada.',
    'HH Normal: horas trabalhadas dentro da jornada normal de ' + tabela.jornadaNormalHoras + ' horas por dia.',
    'HH Extra ' + tabela.percentualExtra50 + '%: horas que excederem a jornada normal e horas trabalhadas aos sábados.',
    'HH Extra ' + tabela.percentualExtra100 + '%: horas trabalhadas aos domingos e feriados.',
    'HH Noturno: horas trabalhadas entre ' + tabela.horaInicioNoturno + ' e ' + tabela.horaFimNoturno + ', com adicional noturno de ' + tabela.percentualNoturno + '% sobre o HH normal.'
  ]);
  if (orc[8]) {
    secaoOsEpi_(body, 'FORMA DE PAGAMENTO');
    paragrafoOsEpi_(body, String(orc[8]));
  }

  doc.saveAndClose();

  var base = numero + '-' + ano + ' - TABELA DE HH ' + String(orc[2]).slice(0, 60).trim();
  var existentes = 0;
  var it = pastaPropostas.getFiles();
  while (it.hasNext()) { if (it.next().getName().indexOf(base) === 0) existentes++; }
  var nomeArquivo = existentes > 0 ? base + ' - Rev.' + (existentes + 1) : base;

  var pdf = exportarComoPdf_(doc.getId(), nomeArquivo, pastaPropostas);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  registrarLog_(usuario.id, usuario.email, 'GERAR_TABELA_HH', orc[2]);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName(), pastaUrl: pastaPropostas.getUrl() };
}



/* ---------- Tabela HH: composição de custo de hora-homem + HH do orçamento ---------- */

var THH_ABA_PREMISSAS_ = 'PremissasHH';
var THH_ABA_FUNCOES_ = 'TabelaHH';
var THH_ABA_ITENS_ = 'OrcamentoHHLinhas';
var THH_CAB_PREMISSAS_ = ['Chave', 'Grupo', 'Descricao', 'Valor', 'Tipo', 'Observacao'];
var THH_CAB_FUNCOES_ = ['ID', 'Funcao', 'SalarioHora', 'RefeicaoDia', 'EstadiaDia', 'FerramentasAno', 'EPIAno',
  'EncargosHora', 'RefeicaoHora', 'EstadiaHora', 'FerramentasHora', 'EPIHora', 'CustoTotalHora', 'PrecoVendaHora', 'DiariaVenda',
  'Ativo', 'Exemplo', 'CriadoEm'];
var THH_CAB_ITENS_ = ['ID', 'OrcamentoID', 'FuncaoID', 'Funcao', 'Quantidade', 'HorasPorProfissional', 'TotalHH',
  'CustoHora', 'PrecoHora', 'CustoTotal', 'PrecoTotal', 'AtualizadoEm'];

// Linhas fixas da aba PremissasHH (a posição de cada chave é a linha i + 2). Não mover linhas na planilha.
var THH_PREMISSAS_PADRAO_ = [
  ['HORAS_DIA', 'Parâmetros', 'Horas trabalhadas por dia', 8, 'Entrada', 'Jornada diária. Divide a refeição e a estadia (valores por dia) para chegar ao valor por hora.'],
  ['DIAS_MES', 'Parâmetros', 'Dias trabalhados por mês', 22, 'Entrada', 'Dias de trabalho em um mês.'],
  ['HORAS_MES', 'Parâmetros', 'Horas por mês', '=D2*D3', 'Calculado', 'Horas por dia × dias por mês (automático).'],
  ['HORAS_ANO', 'Parâmetros', 'Horas por ano', '=D4*12', 'Calculado', 'Horas por mês × 12 (automático). Divide ferramentas e EPI anuais.'],
  ['DESP_ADM', 'Parâmetros', 'Despesas administrativas (sobre o custo)', 0.10, 'Entrada', 'Percentual somado em cima do custo/h: custo × (1 + despesas administrativas).'],
  ['IMPOSTOS', 'Parâmetros', 'Impostos (sobre o preço)', 0.12, 'Entrada', 'Percentual do preço de venda destinado a impostos.'],
  ['LUCRO', 'Parâmetros', 'Lucro (sobre o preço)', 0.15, 'Entrada', 'Percentual do preço de venda destinado ao lucro.'],
  ['ENC_A_INSS', 'Grupo A', 'INSS patronal', 0.20, 'Entrada', 'Simples Nacional Anexo III: zerar.'],
  ['ENC_A_RAT', 'Grupo A', 'RAT/SAT', 0.03, 'Entrada', 'Simples Nacional Anexo III: zerar.'],
  ['ENC_A_TERC', 'Grupo A', 'Terceiros (Sistema S, salário-educação)', 0.058, 'Entrada', 'Simples Nacional Anexo III: zerar.'],
  ['ENC_A_FGTS', 'Grupo A', 'FGTS', 0.08, 'Entrada', ''],
  ['ENC_B_13', 'Grupo B', '13º salário', 0.0833, 'Entrada', ''],
  ['ENC_B_FERIAS', 'Grupo B', 'Férias + 1/3', 0.1111, 'Entrada', ''],
  ['ENC_B_FALTAS', 'Grupo B', 'Faltas e licenças', 0.02, 'Entrada', ''],
  ['ENC_C_AVISO', 'Grupo C', 'Aviso prévio indenizado', 0.015, 'Entrada', ''],
  ['ENC_C_MULTA', 'Grupo C', 'Multa rescisória do FGTS', 0.032, 'Entrada', ''],
  ['ENC_D', 'Grupo D', 'Incidência do Grupo A sobre o Grupo B', '=SUM(D9:D12)*SUM(D13:D15)', 'Calculado', 'Soma do Grupo A × soma do Grupo B (automático).'],
  ['ENC_TOTAL', 'Total', 'TOTAL DE ENCARGOS', '=SUM(D9:D18)', 'Calculado', 'Soma de todos os encargos (aprox. 71%). É multiplicado pelo salário/h.']
];

var THH_EXEMPLOS_ = [
  ['Soldador', 14.77, 35, 0, 6000, 1500],
  ['Caldeireiro', 15.65, 35, 0, 6000, 1500],
  ['Ajudante', 9.50, 35, 0, 1200, 900]
];

function thhNumero_(v) {
  if (v === '' || v === null || v === undefined) return 0;
  var n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

function thhPercentual_(v) {
  var n = thhNumero_(v);
  return n > 1 ? n / 100 : n;
}

function thhAtivo_(v) {
  return !(v === false || String(v).toUpperCase() === 'FALSE');
}

function thhFormulasLinha_(r) {
  var P = THH_ABA_PREMISSAS_ + '!';
  var vazio = '$B' + r + '=""';
  return [[
    '=IF(' + vazio + ',"",C' + r + '*' + P + '$D$19)',
    '=IF(' + vazio + ',"",D' + r + '/' + P + '$D$2)',
    '=IF(' + vazio + ',"",E' + r + '/' + P + '$D$2)',
    '=IF(' + vazio + ',"",F' + r + '/' + P + '$D$5)',
    '=IF(' + vazio + ',"",G' + r + '/' + P + '$D$5)',
    '=IF(' + vazio + ',"",C' + r + '+H' + r + '+I' + r + '+J' + r + '+K' + r + '+L' + r + ')',
    '=IF(' + vazio + ',"",M' + r + '*(1+' + P + '$D$6)/(1-' + P + '$D$7-' + P + '$D$8))',
    '=IF(' + vazio + ',"",N' + r + '*' + P + '$D$2)'
  ]];
}

function garantirAbasTabelaHh_() {
  var planilha = obterPlanilha_();
  var moeda = '"R$" #,##0.00';
  var amarelo = '#FFF2CC';
  var cinza = '#E7E6E6';

  var abaP = planilha.getSheetByName(THH_ABA_PREMISSAS_);
  if (!abaP) {
    abaP = planilha.insertSheet(THH_ABA_PREMISSAS_);
    abaP.getRange(1, 1, 1, THH_CAB_PREMISSAS_.length).setValues([THH_CAB_PREMISSAS_]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    abaP.setFrozenRows(1);
    var n = THH_PREMISSAS_PADRAO_.length;
    abaP.getRange(2, 1, n, 6).setValues(THH_PREMISSAS_PADRAO_);
    abaP.getRange(2, 4, 4, 1).setNumberFormat('#,##0');
    abaP.getRange(6, 4, n - 4, 1).setNumberFormat('0.00%');
    for (var i = 0; i < n; i++) {
      var cel = abaP.getRange(i + 2, 4);
      cel.setBackground(THH_PREMISSAS_PADRAO_[i][4] === 'Entrada' ? amarelo : cinza);
      if (THH_PREMISSAS_PADRAO_[i][5]) cel.setNote(THH_PREMISSAS_PADRAO_[i][5]);
    }
    abaP.getRange(n + 1, 1, 1, 6).setFontWeight('bold');
    abaP.getRange(n + 3, 1).setValue('ATENÇÃO: empresas do Simples Nacional (Anexo III) devem zerar INSS patronal, RAT/SAT e Terceiros (Grupo A). Células amarelas = você preenche; cinzas = calculadas. Não mova nem apague linhas desta aba.')
      .setFontWeight('bold').setFontColor('#C00000');
    abaP.setColumnWidth(1, 120); abaP.setColumnWidth(2, 100); abaP.setColumnWidth(3, 330); abaP.setColumnWidth(4, 110); abaP.setColumnWidth(5, 90); abaP.setColumnWidth(6, 420);
  }

  var abaF = planilha.getSheetByName(THH_ABA_FUNCOES_);
  if (!abaF) {
    abaF = planilha.insertSheet(THH_ABA_FUNCOES_);
    abaF.getRange(1, 1, 1, THH_CAB_FUNCOES_.length).setValues([THH_CAB_FUNCOES_]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    abaF.setFrozenRows(1);
    var linhas = THH_EXEMPLOS_.map(function (e) {
      return [Utilities.getUuid(), e[0], e[1], e[2], e[3], e[4], e[5], '', '', '', '', '', '', '', '', true, true, new Date()];
    });
    abaF.getRange(2, 1, linhas.length, THH_CAB_FUNCOES_.length).setValues(linhas);
    abaF.getRange(2, 3, 300, 13).setNumberFormat(moeda);
    abaF.getRange(2, 3, 300, 5).setBackground(amarelo);
    abaF.getRange(2, 8, 300, 8).setBackground(cinza);
    var notas = {
      2: 'Nome da função.',
      3: 'Você preenche: salário por hora (R$) = salário mensal ÷ 220.',
      4: 'Você preenche: valor da refeição por dia (R$).',
      5: 'Você preenche: valor da estadia por dia (R$).',
      6: 'Você preenche: valor anual de ferramentas (R$).',
      7: 'Você preenche: valor anual de EPI (R$).',
      8: 'Calculado: salário/h × total de encargos (aba PremissasHH).',
      9: 'Calculado: refeição diária ÷ horas por dia.',
      10: 'Calculado: estadia diária ÷ horas por dia.',
      11: 'Calculado: ferramentas anual ÷ horas por ano.',
      12: 'Calculado: EPI anual ÷ horas por ano.',
      13: 'Calculado: salário/h + encargos/h + refeição/h + estadia/h + ferramentas/h + EPI/h.',
      14: 'Calculado: custo/h × (1 + despesas administrativas) ÷ (1 − impostos − lucro).',
      15: 'Calculado: preço/h × horas por dia.',
      16: 'Marque FALSE para a função deixar de aparecer nos orçamentos.',
      17: 'TRUE = linha de exemplo (substitua pelos seus valores).'
    };
    Object.keys(notas).forEach(function (k) { abaF.getRange(1, Number(k)).setNote(notas[k]); });
    abaF.getRange(2, 16, 300, 1).setNumberFormat('General');
    abaF.getRange(2, 17, 300, 1).setNumberFormat('General');
    abaF.getRange(2, 18, 300, 1).setNumberFormat('dd/MM/yyyy HH:mm');
    abaF.setColumnWidth(2, 200);
    abaF.getRange(2, 8, linhas.length, 8).setFormulas(linhas.map(function (_, idx) { return thhFormulasLinha_(idx + 2)[0]; }));
  }

  var abaI = planilha.getSheetByName(THH_ABA_ITENS_);
  if (!abaI) {
    abaI = planilha.insertSheet(THH_ABA_ITENS_);
    abaI.getRange(1, 1, 1, THH_CAB_ITENS_.length).setValues([THH_CAB_ITENS_]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    abaI.setFrozenRows(1);
    abaI.getRange(2, 8, 1000, 4).setNumberFormat(moeda);
    abaI.getRange(1, 8).setNote('Custo/h e preço/h gravados no momento em que a linha foi salva. Não mudam quando a Tabela HH é atualizada.');
  }
}

function obterPremissasHh_() {
  var aba = obterPlanilha_().getSheetByName(THH_ABA_PREMISSAS_);
  var dados = aba.getRange(2, 1, THH_PREMISSAS_PADRAO_.length, 6).getValues();
  var v = {};
  var encargos = [];
  dados.forEach(function (l) { v[l[0]] = l[3]; });
  var horasDia = thhNumero_(v.HORAS_DIA) || 8;
  var diasMes = thhNumero_(v.DIAS_MES) || 22;
  var horasMes = horasDia * diasMes;
  var horasAno = horasMes * 12;
  var somaA = 0, somaB = 0, somaC = 0;
  dados.forEach(function (l) {
    var chave = String(l[0]);
    if (chave.indexOf('ENC_A_') === 0) somaA += thhPercentual_(l[3]);
    if (chave.indexOf('ENC_B_') === 0) somaB += thhPercentual_(l[3]);
    if (chave.indexOf('ENC_C_') === 0) somaC += thhPercentual_(l[3]);
  });
  var grupoD = somaA * somaB;
  var totalEncargos = somaA + somaB + somaC + grupoD;
  dados.forEach(function (l) {
    var chave = String(l[0]);
    if (chave.indexOf('ENC_') !== 0 || chave === 'ENC_TOTAL') return;
    encargos.push({
      chave: chave, grupo: l[1], descricao: l[2],
      valor: chave === 'ENC_D' ? grupoD : thhPercentual_(l[3]),
      calculado: chave === 'ENC_D'
    });
  });
  return {
    horasDia: horasDia, diasMes: diasMes, horasMes: horasMes, horasAno: horasAno,
    despAdm: thhPercentual_(v.DESP_ADM), impostos: thhPercentual_(v.IMPOSTOS), lucro: thhPercentual_(v.LUCRO),
    encargos: encargos, somaA: somaA, somaB: somaB, somaC: somaC, grupoD: grupoD, totalEncargos: totalEncargos
  };
}

function calcularLinhaHh_(f, p) {
  var divisorPreco = 1 - p.impostos - p.lucro;
  if (divisorPreco <= 0) throw new Error('Impostos + lucro precisam somar menos de 100%.');
  var encargosHora = f.salarioHora * p.totalEncargos;
  var refeicaoHora = f.refeicaoDia / p.horasDia;
  var estadiaHora = f.estadiaDia / p.horasDia;
  var ferramentasHora = f.ferramentasAno / p.horasAno;
  var epiHora = f.epiAno / p.horasAno;
  var custo = f.salarioHora + encargosHora + refeicaoHora + estadiaHora + ferramentasHora + epiHora;
  var preco = custo * (1 + p.despAdm) / divisorPreco;
  return {
    encargosHora: arredondarMoeda_(encargosHora), refeicaoHora: arredondarMoeda_(refeicaoHora),
    estadiaHora: arredondarMoeda_(estadiaHora), ferramentasHora: arredondarMoeda_(ferramentasHora),
    epiHora: arredondarMoeda_(epiHora), custoTotalHora: arredondarMoeda_(custo),
    precoVendaHora: arredondarMoeda_(preco), diariaVenda: arredondarMoeda_(preco * p.horasDia)
  };
}

function lerFuncoesTabelaHh_(p) {
  var aba = obterPlanilha_().getSheetByName(THH_ABA_FUNCOES_);
  var ultima = aba.getLastRow();
  var lista = [];
  if (ultima < 2) return lista;
  var dados = aba.getRange(2, 1, ultima - 1, THH_CAB_FUNCOES_.length).getValues();
  for (var i = 0; i < dados.length; i++) {
    var l = dados[i];
    if (!String(l[1]).trim()) continue;
    var f = {
      id: String(l[0]), funcao: String(l[1]).trim(), salarioHora: thhNumero_(l[2]), refeicaoDia: thhNumero_(l[3]),
      estadiaDia: thhNumero_(l[4]), ferramentasAno: thhNumero_(l[5]), epiAno: thhNumero_(l[6]),
      ativo: thhAtivo_(l[15]), exemplo: l[16] === true || String(l[16]).toUpperCase() === 'TRUE', linha: i + 2
    };
    f.custo = calcularLinhaHh_(f, p);
    lista.push(f);
  }
  lista.sort(function (a, b) { return a.funcao.localeCompare(b.funcao); });
  return lista;
}

// Mantém as fórmulas da planilha preenchidas para todas as linhas que já têm função (inclusive as digitadas direto na aba).
function atualizarFormulasTabelaHh_() {
  var aba = obterPlanilha_().getSheetByName(THH_ABA_FUNCOES_);
  var ultima = aba.getLastRow();
  if (ultima < 2) return;
  var formulas = [];
  for (var r = 2; r <= ultima; r++) formulas.push(thhFormulasLinha_(r)[0]);
  aba.getRange(2, 8, formulas.length, 8).setFormulas(formulas);
}

function montarRespostaTabelaHh_() {
  var p = obterPremissasHh_();
  return { premissas: p, funcoes: lerFuncoesTabelaHh_(p) };
}

function listarTabelaHh(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  garantirAbasTabelaHh_();
  atualizarFormulasTabelaHh_();
  return montarRespostaTabelaHh_();
}

// valores: { HORAS_DIA: 8, DIAS_MES: 22, DESP_ADM: 10, ... } — percentuais enviados em % (10 = 10%).
function salvarPremissasHh(token, valores) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  garantirAbasTabelaHh_();
  valores = valores || {};
  var aba = obterPlanilha_().getSheetByName(THH_ABA_PREMISSAS_);
  var novos = {};
  THH_PREMISSAS_PADRAO_.forEach(function (l, idx) {
    var chave = l[0];
    if (l[4] !== 'Entrada' || valores[chave] === undefined) return;
    var n = thhNumero_(valores[chave]);
    if (chave === 'HORAS_DIA') {
      if (n <= 0 || n > 24) throw new Error('Horas por dia deve ficar entre 1 e 24.');
    } else if (chave === 'DIAS_MES') {
      if (n <= 0 || n > 31) throw new Error('Dias por mês deve ficar entre 1 e 31.');
    } else {
      if (n < 0 || n > 100) throw new Error('"' + l[2] + '": informe um percentual entre 0 e 100.');
      n = n / 100;
    }
    novos[chave] = { linha: idx + 2, valor: n };
  });
  var atual = obterPremissasHh_();
  var imp = novos.IMPOSTOS ? novos.IMPOSTOS.valor : atual.impostos;
  var luc = novos.LUCRO ? novos.LUCRO.valor : atual.lucro;
  if (imp + luc >= 1) throw new Error('Impostos + lucro precisam somar menos de 100%.');
  Object.keys(novos).forEach(function (k) { aba.getRange(novos[k].linha, 4).setValue(novos[k].valor); });
  registrarLog_(usuario.id, usuario.email, 'SALVAR_PREMISSAS_HH', 'PremissasHH');
  return montarRespostaTabelaHh_();
}

// dados: { id?, funcao, salarioHora, refeicaoDia, estadiaDia, ferramentasAno, epiAno, ativo }
function salvarFuncaoTabelaHh(token, dados) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  garantirAbasTabelaHh_();
  dados = dados || {};
  var nome = String(dados.funcao || '').trim();
  if (!nome) throw new Error('Informe o nome da função.');
  var campos = [['salarioHora', 'Salário por hora'], ['refeicaoDia', 'Refeição diária'], ['estadiaDia', 'Estadia diária'],
    ['ferramentasAno', 'Ferramentas anual'], ['epiAno', 'EPI anual']];
  var n = {};
  campos.forEach(function (c) {
    n[c[0]] = thhNumero_(dados[c[0]]);
    if (n[c[0]] < 0) throw new Error('"' + c[1] + '" não pode ser negativo.');
  });
  var aba = obterPlanilha_().getSheetByName(THH_ABA_FUNCOES_);
  var ultima = aba.getLastRow();
  var existentes = ultima >= 2 ? aba.getRange(2, 1, ultima - 1, 2).getValues() : [];
  var linhaAlvo = -1;
  var primeiraVazia = -1;
  for (var i = 0; i < existentes.length; i++) {
    var idLinha = String(existentes[i][0]);
    var nomeLinha = String(existentes[i][1]).trim();
    if (!nomeLinha) { if (primeiraVazia < 0) primeiraVazia = i + 2; continue; }
    if (dados.id && idLinha === String(dados.id)) linhaAlvo = i + 2;
    else if (nomeLinha.toLowerCase() === nome.toLowerCase()) throw new Error('Já existe uma função chamada "' + nomeLinha + '".');
  }
  var ativo = dados.ativo === undefined ? true : !!dados.ativo;
  if (dados.id && linhaAlvo < 0) throw new Error('Função não encontrada.');
  if (linhaAlvo > 0) {
    aba.getRange(linhaAlvo, 2, 1, 6).setValues([[nome, n.salarioHora, n.refeicaoDia, n.estadiaDia, n.ferramentasAno, n.epiAno]]);
    aba.getRange(linhaAlvo, 16, 1, 2).setValues([[ativo, false]]);
  } else {
    var linhaNova = primeiraVazia > 0 ? primeiraVazia : ultima + 1;
    if (linhaNova < 2) linhaNova = 2;
    aba.getRange(linhaNova, 1, 1, THH_CAB_FUNCOES_.length).setValues([[Utilities.getUuid(), nome, n.salarioHora, n.refeicaoDia, n.estadiaDia,
      n.ferramentasAno, n.epiAno, '', '', '', '', '', '', '', '', ativo, false, new Date()]]);
  }
  atualizarFormulasTabelaHh_();
  registrarLog_(usuario.id, usuario.email, 'SALVAR_FUNCAO_TABELA_HH', nome);
  return montarRespostaTabelaHh_();
}

/* ----- HH dentro do orçamento (custo/h e preço/h gravados no momento em que a linha é salva) ----- */

function thhOrcamentoExiste_(orcamentoId) {
  var dados = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);
  for (var i = 1; i < dados.length; i++) if (String(dados[i][0]) === String(orcamentoId)) return true;
  return false;
}

function montarItensHhOrcamento_(orcamentoId) {
  var p = obterPremissasHh_();
  var funcoes = lerFuncoesTabelaHh_(p);
  var mapa = {};
  funcoes.forEach(function (f) { mapa[f.id] = f; });

  var aba = obterPlanilha_().getSheetByName(THH_ABA_ITENS_);
  var ultima = aba.getLastRow();
  var itens = [];
  var totais = { totalHH: 0, custoTotal: 0, valor: 0, margemBruta: 0, margemPercentual: 0 };
  if (ultima >= 2) {
    var dados = aba.getRange(2, 1, ultima - 1, THH_CAB_ITENS_.length).getValues();
    dados.forEach(function (l) {
      if (String(l[1]) !== String(orcamentoId)) return;
      var atual = mapa[String(l[2])];
      var custoHora = thhNumero_(l[7]);
      var precoHora = thhNumero_(l[8]);
      var desatualizado = !!(atual && (Math.abs(atual.custo.custoTotalHora - custoHora) > 0.004 || Math.abs(atual.custo.precoVendaHora - precoHora) > 0.004));
      var item = {
        id: String(l[0]), funcaoId: String(l[2]), funcao: String(l[3]), quantidade: thhNumero_(l[4]), horas: thhNumero_(l[5]),
        totalHH: thhNumero_(l[6]), custoHora: custoHora, precoHora: precoHora,
        custoTotal: thhNumero_(l[9]), precoTotal: thhNumero_(l[10]),
        funcaoRemovida: !atual, desatualizado: desatualizado,
        custoHoraAtual: atual ? atual.custo.custoTotalHora : null, precoHoraAtual: atual ? atual.custo.precoVendaHora : null
      };
      itens.push(item);
      totais.totalHH += item.totalHH;
      totais.custoTotal += item.custoTotal;
      totais.valor += item.precoTotal;
    });
  }
  totais.totalHH = Math.round(totais.totalHH * 100) / 100;
  totais.custoTotal = arredondarMoeda_(totais.custoTotal);
  totais.valor = arredondarMoeda_(totais.valor);
  totais.margemBruta = arredondarMoeda_(totais.valor - totais.custoTotal);
  totais.margemPercentual = totais.valor > 0 ? Math.round(totais.margemBruta / totais.valor * 10000) / 100 : 0;

  var disponiveis = funcoes.filter(function (f) { return f.ativo; }).map(function (f) {
    return { id: f.id, funcao: f.funcao, custoHora: f.custo.custoTotalHora, precoHora: f.custo.precoVendaHora };
  });
  return { orcamentoId: orcamentoId, itens: itens, totais: totais, funcoesDisponiveis: disponiveis };
}

function obterItensHhOrcamento(token, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  garantirAbasTabelaHh_();
  return montarItensHhOrcamento_(orcamentoId);
}

// dados: { id?, funcaoId, quantidade, horas }
function salvarItemHhOrcamento(token, orcamentoId, dados) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  garantirAbasTabelaHh_();
  dados = dados || {};
  if (!thhOrcamentoExiste_(orcamentoId)) throw new Error('Orçamento não encontrado.');
  var qtd = thhNumero_(dados.quantidade);
  var horas = thhNumero_(dados.horas);
  if (qtd <= 0) throw new Error('Informe a quantidade de profissionais (maior que zero).');
  if (horas <= 0) throw new Error('Informe as horas por profissional (maior que zero).');

  var p = obterPremissasHh_();
  var funcoes = lerFuncoesTabelaHh_(p);
  var funcao = null;
  funcoes.forEach(function (f) { if (f.id === String(dados.funcaoId)) funcao = f; });
  if (!funcao) throw new Error('Função não encontrada na Tabela HH.');

  var aba = obterPlanilha_().getSheetByName(THH_ABA_ITENS_);
  var ultima = aba.getLastRow();
  var linhaAlvo = -1;
  var linhaAtual = null;
  if (dados.id && ultima >= 2) {
    var dadosAba = aba.getRange(2, 1, ultima - 1, THH_CAB_ITENS_.length).getValues();
    for (var i = 0; i < dadosAba.length; i++) {
      if (String(dadosAba[i][0]) === String(dados.id) && String(dadosAba[i][1]) === String(orcamentoId)) { linhaAlvo = i + 2; linhaAtual = dadosAba[i]; break; }
    }
    if (linhaAlvo < 0) throw new Error('Linha de HH não encontrada.');
  }

  // Mantém o custo/h e o preço/h já gravados quando a função não muda; grava os valores atuais em linha nova ou ao trocar de função.
  var mantemSnapshot = linhaAtual && String(linhaAtual[2]) === String(funcao.id);
  var custoHora = mantemSnapshot ? thhNumero_(linhaAtual[7]) : funcao.custo.custoTotalHora;
  var precoHora = mantemSnapshot ? thhNumero_(linhaAtual[8]) : funcao.custo.precoVendaHora;
  var totalHH = Math.round(qtd * horas * 100) / 100;
  var linha = [linhaAtual ? linhaAtual[0] : Utilities.getUuid(), orcamentoId, funcao.id, funcao.funcao, qtd, horas, totalHH,
    custoHora, precoHora, arredondarMoeda_(totalHH * custoHora), arredondarMoeda_(totalHH * precoHora), new Date()];
  if (linhaAlvo > 0) aba.getRange(linhaAlvo, 1, 1, THH_CAB_ITENS_.length).setValues([linha]);
  else aba.getRange(Math.max(ultima + 1, 2), 1, 1, THH_CAB_ITENS_.length).setValues([linha]);
  registrarLog_(usuario.id, usuario.email, 'SALVAR_ITEM_HH_ORCAMENTO', orcamentoId + ' | ' + funcao.funcao);
  return montarItensHhOrcamento_(orcamentoId);
}

function removerItemHhOrcamento(token, orcamentoId, itemId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  var aba = obterPlanilha_().getSheetByName(THH_ABA_ITENS_);
  var ultima = aba ? aba.getLastRow() : 0;
  if (ultima < 2) throw new Error('Linha de HH não encontrada.');
  var dados = aba.getRange(2, 1, ultima - 1, 2).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (String(dados[i][0]) === String(itemId) && String(dados[i][1]) === String(orcamentoId)) {
      aba.deleteRow(i + 2);
      registrarLog_(usuario.id, usuario.email, 'REMOVER_ITEM_HH_ORCAMENTO', orcamentoId);
      return montarItensHhOrcamento_(orcamentoId);
    }
  }
  throw new Error('Linha de HH não encontrada.');
}

// Regrava o custo/h e o preço/h com os valores atuais da Tabela HH. itemId vazio = todas as linhas do orçamento.
function atualizarItensHhOrcamento(token, orcamentoId, itemId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  garantirAbasTabelaHh_();
  var p = obterPremissasHh_();
  var mapa = {};
  lerFuncoesTabelaHh_(p).forEach(function (f) { mapa[f.id] = f; });
  var aba = obterPlanilha_().getSheetByName(THH_ABA_ITENS_);
  var ultima = aba.getLastRow();
  if (ultima >= 2) {
    var dados = aba.getRange(2, 1, ultima - 1, THH_CAB_ITENS_.length).getValues();
    for (var i = 0; i < dados.length; i++) {
      var l = dados[i];
      if (String(l[1]) !== String(orcamentoId)) continue;
      if (itemId && String(l[0]) !== String(itemId)) continue;
      var f = mapa[String(l[2])];
      if (!f) continue;
      var totalHH = thhNumero_(l[6]);
      aba.getRange(i + 2, 4, 1, 9).setValues([[f.funcao, l[4], l[5], totalHH, f.custo.custoTotalHora, f.custo.precoVendaHora,
        arredondarMoeda_(totalHH * f.custo.custoTotalHora), arredondarMoeda_(totalHH * f.custo.precoVendaHora), new Date()]]);
    }
  }
  registrarLog_(usuario.id, usuario.email, 'ATUALIZAR_ITENS_HH_ORCAMENTO', orcamentoId);
  return montarItensHhOrcamento_(orcamentoId);
}
