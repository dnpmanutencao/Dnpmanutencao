function registrarDiagnosticoCliente_(msg) {
  PropertiesService.getScriptProperties().setProperty('DEBUG_CLIENTE_ORCAMENTOS', String(msg));
  }
  
  function listarOrcamentos(token) {
  try {
  return listarOrcamentos_interno_(token);
  } catch (e) {
  Logger.log('Erro em listarOrcamentos: ' + e.message + ' | ' + (e.stack || ''));
  PropertiesService.getScriptProperties().setProperty('DEBUG_ERRO_ORCAMENTOS', String(e && e.message) + ' || ' + String(e && e.stack || ''));
  return [];
  }
  }
  
  function listarOrcamentos_interno_(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
  var dados = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);
  PropertiesService.getScriptProperties().setProperty('DEBUG_ORCAMENTOS_LEN', 'len=' + dados.length + ' aba=' + CONFIG.ABAS.ORCAMENTOS);
  var mapaClientes = obterMapaNomesClientes_();
  var padrao = obterConfigBDI_();
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var id = dados[i][0];
    var itens = listarItensOrcamento_(id, padrao);
    var totais = somarResumoBDI_(itens);
    lista.push({
      id: id, clienteId: dados[i][1],
      nomeCliente: mapaClientes[dados[i][1]] || '(cliente removido)',
      titulo: dados[i][2], status: dados[i][3],
      numeroProposta: Number(dados[i][11]) || 0,
      anoProposta: dados[i][5] ? new Date(dados[i][5]).getFullYear() : new Date().getFullYear(),
      dataCriacao: (dados[i][5] ? new Date(dados[i][5]).toISOString() : null),
      vendaTotal: totais.vendaTotal
    });
  }
PropertiesService.getScriptProperties().setProperty('DEBUG_ORCAMENTOS_LISTA', JSON.stringify(lista.map(function(o){return {t:o.titulo,s:o.status};})).substring(0,2000));
  return JSON.parse(JSON.stringify(lista.reverse()));
}

var _MAPA_CLIENTES_CACHE_ = null;

function obterMapaNomesClientes_() {
  if (_MAPA_CLIENTES_CACHE_) return _MAPA_CLIENTES_CACHE_;
  var dados = obterDadosAba_(CONFIG.ABAS.CLIENTES);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) mapa[dados[i][0]] = dados[i][2];
  _MAPA_CLIENTES_CACHE_ = mapa;
  return mapa;
}

function criarOrcamento(token, dados) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'criar');
  if (!dados || !dados.clienteId || !String(dados.titulo || '').trim()) {
    throw new Error('Selecione o cliente e informe um título para o orçamento.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var novoId = Utilities.getUuid();
  var numeroProposta = obterProximoNumeroProposta_();
  aba.appendRow([novoId, dados.clienteId, dados.titulo.trim(), 'Rascunho', usuario.id, new Date(), 'tabela', '', '', '', '', numeroProposta]);
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
  return { sucesso: true, id: novoId };
}

function obterProximoNumeroProposta_() {
  var dados = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);
  var cabecalhos = dados[0];
  var col = cabecalhos.indexOf('NumeroProposta');
  var maior = 0;
  for (var i = 1; i < dados.length; i++) {
    var n = col === -1 ? 0 : (Number(dados[i][col]) || 0);
    if (n > maior) maior = n;
  }
  return maior + 1;
}

function atualizarStatusOrcamento(token, orcamentoId, status) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var statusValidos = ['Rascunho', 'Enviado', 'Aprovado', 'Reprovado', 'Arquivado'];
  if (statusValidos.indexOf(status) === -1) throw new Error('Status inválido.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(orcamentoId)) {
      // Ao sair de Rascunho, "congela" o BDI padrão da empresa em todo item do orçamento que
      // ainda não tem um valor individual próprio — assim, se o BDI padrão mudar depois, só
      // rascunhos são afetados (que ainda usam o padrão ao vivo); orçamentos já enviados,
      // aprovados etc. mantêm o preço de quando saíram de rascunho.
      if (status !== 'Rascunho') congelarBDIOrcamento_(orcamentoId);
      aba.getRange(i + 1, 4).setValue(status);
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
      return { sucesso: true };
    }
  }
  throw new Error('Orçamento não encontrado.');
}

// Grava o BDI padrão atual como valor individual fixo em todo item do orçamento que ainda não
// tem um (definirBDIItemOrcamento nunca foi usado nele) — idempotente: item que já tem BDI
// próprio (seja de um congelamento anterior ou de personalização manual) não é tocado.
function congelarBDIOrcamento_(orcamentoId) {
  var padrao = obterConfigBDI_();
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][1]) !== String(orcamentoId)) continue;
    var temOverride = valores[i][6] !== '' && valores[i][6] !== null;
    if (temOverride) continue;
    aba.getRange(i + 1, 7, 1, 4).setValues([[
      padrao.imposto, padrao.taxaAdministrativa, padrao.taxaEngenharia, padrao.lucroEsperado
    ]]);
  }
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
}

// Só permite excluir de vez um orçamento que nunca foi convertido em projeto — caso
// contrário a exclusão apagaria a origem de um projeto real. Nesses casos, o usuário deve
// marcar o orçamento como Arquivado em vez de excluir.
function excluirOrcamento(token, orcamentoId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'excluir');
  var dadosProj = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  for (var p = 1; p < dadosProj.length; p++) {
    if (String(dadosProj[p][1]) === String(orcamentoId)) {
      throw new Error('Este orçamento já foi convertido em projeto e não pode ser excluído. Marque-o como Arquivado em vez disso.');
    }
  }

  var planilha = obterPlanilha_();

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valoresItens = abaItens.getDataRange().getValues();
  for (var j = valoresItens.length - 1; j >= 1; j--) {
    if (String(valoresItens[j][1]) === String(orcamentoId)) abaItens.deleteRow(j + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);

  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  for (var e = valoresEtapas.length - 1; e >= 1; e--) {
    if (String(valoresEtapas[e][1]) === String(orcamentoId)) abaEtapas.deleteRow(e + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.ETAPAS);

  var abaPropostas = planilha.getSheetByName(CONFIG.ABAS.PROPOSTAS_GERADAS);
  var valoresPropostas = abaPropostas.getDataRange().getValues();
  for (var g = valoresPropostas.length - 1; g >= 1; g--) {
    if (String(valoresPropostas[g][1]) === String(orcamentoId)) {
      var comercialId = valoresPropostas[g][3];
      var tecnicaId = valoresPropostas[g][5];
      if (comercialId) { try { DriveApp.getFileById(comercialId).setTrashed(true); } catch (err) { /* já removido */ } }
      if (tecnicaId) { try { DriveApp.getFileById(tecnicaId).setTrashed(true); } catch (err) { /* já removido */ } }
      abaPropostas.deleteRow(g + 1);
    }
  }
  invalidarCacheAba_(CONFIG.ABAS.PROPOSTAS_GERADAS);

  var abaOrcamentos = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valoresOrcamentos = abaOrcamentos.getDataRange().getValues();
  for (var i2 = 1; i2 < valoresOrcamentos.length; i2++) {
    if (String(valoresOrcamentos[i2][0]) === String(orcamentoId)) {
      abaOrcamentos.deleteRow(i2 + 1);
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_ORCAMENTO', valoresOrcamentos[i2][2]);
      return { sucesso: true };
    }
  }
  throw new Error('Orçamento não encontrado.');
}

function atualizarCondicoesOrcamento(token, orcamentoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var escoposValidos = ['tabela', 'manual'];
  if (!dados || escoposValidos.indexOf(dados.escopoTipo) === -1) {
    throw new Error('Tipo de escopo inválido.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(orcamentoId)) {
      aba.getRange(i + 1, 7, 1, 5).setValues([[
        dados.escopoTipo, dados.escopoTexto || '', dados.formaPagamento || '',
        dados.prazoExecucao || '', dados.validadeProposta || ''
      ]]);
      aba.getRange(i + 1, 13).setValue(dados.exclusoes || '');
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
      return { sucesso: true };
    }
  }
  throw new Error('Orçamento não encontrado.');
}

function editarDadosOrcamento(token, orcamentoId, dados) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'editar');
  if (!dados || !dados.clienteId || !String(dados.titulo || '').trim()) {
    throw new Error('Selecione o cliente e informe um título para o orçamento.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(orcamentoId)) {
      var tituloAntigo = String(valores[i][2] || '');
      aba.getRange(i + 1, 2, 1, 2).setValues([[dados.clienteId, dados.titulo.trim()]]);
      sincronizarProjetoComOrcamento_(orcamentoId, dados.clienteId, tituloAntigo, dados.titulo.trim());
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_DADOS_ORCAMENTO', dados.titulo.trim());
      return { sucesso: true };
    }
  }
  throw new Error('Orçamento não encontrado.');
}

function duplicarOrcamento(token, orcamentoId) {
  var usuario = exigirPermissao_(token, 'orcamentos', 'criar');

  var planilha = obterPlanilha_();

  var abaOrc = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var valoresOrc = abaOrc.getDataRange().getValues();
  var linhaOriginal = null;
  for (var i = 1; i < valoresOrc.length; i++) {
    if (String(valoresOrc[i][0]) === String(orcamentoId)) { linhaOriginal = valoresOrc[i]; break; }
  }
  if (!linhaOriginal) throw new Error('Orçamento não encontrado.');

  var novoId = Utilities.getUuid();
  var novoNumero = obterProximoNumeroProposta_();
  // Colunas do ORCAMENTOS: 0=ID,1=ClienteID,2=Titulo,3=Status,4=CriadoPor,5=CriadoEm,6=EscopoTipo,
  // 7=EscopoTexto,8=FormaPagamento,9=PrazoExecucao,10=ValidadeProposta,11=NumeroProposta,12=Exclusoes.
  // A cópia leva tudo igual ao original, só muda ID, Status (volta pra Rascunho) e o Número.
  abaOrc.appendRow([
    novoId, linhaOriginal[1], linhaOriginal[2], 'Rascunho', usuario.id, new Date(),
    linhaOriginal[6], linhaOriginal[7], linhaOriginal[8], linhaOriginal[9], linhaOriginal[10],
    novoNumero, linhaOriginal[12]
  ]);
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTOS);

  // Duplica as etapas do orçamento original, guardando um mapa ID antigo -> ID novo pra
  // remapear o EtapaID dos itens copiados logo abaixo.
  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  var mapaEtapas = {};
  for (var e = 1; e < valoresEtapas.length; e++) {
    if (String(valoresEtapas[e][1]) !== String(orcamentoId)) continue;
    var etapaOriginal = valoresEtapas[e];
    var novaEtapaId = Utilities.getUuid();
    mapaEtapas[etapaOriginal[0]] = novaEtapaId;
    abaEtapas.appendRow([novaEtapaId, novoId, etapaOriginal[2], etapaOriginal[3], etapaOriginal[4], new Date(), etapaOriginal[6] || '']);
  }
  invalidarCacheAba_(CONFIG.ABAS.ETAPAS);

  // Duplica os itens do orçamento, remapeando o EtapaID (coluna 11) pro ID da etapa copiada.
  var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valoresItens = abaItens.getDataRange().getValues();
  for (var it = 1; it < valoresItens.length; it++) {
    if (String(valoresItens[it][1]) !== String(orcamentoId)) continue;
    var itemOriginal = valoresItens[it];
    var novaEtapaIdItem = mapaEtapas[itemOriginal[11]] || itemOriginal[11];
    abaItens.appendRow([
      Utilities.getUuid(), novoId, itemOriginal[2], itemOriginal[3], itemOriginal[4], itemOriginal[5],
      itemOriginal[6], itemOriginal[7], itemOriginal[8], itemOriginal[9], new Date(), novaEtapaIdItem, itemOriginal[12]
    ]);
  }
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);

  registrarLog_(usuario.id, usuario.email, 'DUPLICAR_ORCAMENTO', linhaOriginal[2] + ' -> Nº ' + novoNumero);

  return { sucesso: true, id: novoId };
}

function obterOrcamento(token, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);

  var orcamento = null;
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(orcamentoId)) {
      orcamento = {
        id: dados[i][0], clienteId: dados[i][1], titulo: dados[i][2], status: dados[i][3],
        escopoTipo: dados[i][6] || 'tabela', escopoTexto: dados[i][7] || '',
        formaPagamento: dados[i][8] || '', prazoExecucao: dados[i][9] || '', validadeProposta: dados[i][10] || '',
        numeroProposta: Number(dados[i][11]) || 0, exclusoes: dados[i][12] || '',
        anoProposta: dados[i][5] ? new Date(dados[i][5]).getFullYear() : new Date().getFullYear()
      };
      break;
    }
  }
  if (!orcamento) throw new Error('Orçamento não encontrado.');

  orcamento.nomeCliente = obterMapaNomesClientes_()[orcamento.clienteId] || '(cliente removido)';

  var padrao = obterConfigBDI(token);
  var todosItens = listarItensOrcamento_(orcamentoId, padrao);
  var etapas = listarEtapas(token, orcamentoId);

  var itensPorEtapa = {};
  todosItens.forEach(function (item) {
    var chave = item.etapaId || '_sem_etapa';
    if (!itensPorEtapa[chave]) itensPorEtapa[chave] = [];
    itensPorEtapa[chave].push(item);
  });

  orcamento.etapas = etapas.map(function (etapa) {
    var itensEtapa = itensPorEtapa[etapa.id] || [];
    var subtotal = itensEtapa.reduce(function (acc, item) {
      acc.custoTotal += item.custoTotal;
      acc.vendaTotal += item.vendaTotal;
      return acc;
    }, { custoTotal: 0, vendaTotal: 0 });
    return {
      id: etapa.id, numero: etapa.numero, nome: etapa.nome, itens: itensEtapa,
      subtotalCusto: subtotal.custoTotal, subtotalVenda: subtotal.vendaTotal,
      faturamentoDireto: !!etapa.faturamentoDireto
    };
  });

  var totaisGerais = somarResumoBDI_(todosItens);
  orcamento.custoTotal = totaisGerais.custoTotal;
  orcamento.vendaTotal = totaisGerais.vendaTotal;
  orcamento.valorImposto = totaisGerais.valorImposto;
  orcamento.valorTaxaAdm = totaisGerais.valorTaxaAdm;
  orcamento.valorTaxaEng = totaisGerais.valorTaxaEng;
  orcamento.valorLucro = totaisGerais.valorLucro;
  orcamento.faturamentoDiretoTotal = totaisGerais.faturamentoDiretoTotal;

  return orcamento;
}

var _ORCAMENTO_ITENS_AGRUPADOS_ = null;
var _ORCAMENTO_ITENS_AGRUPADOS_FONTE_ = null;

// Agrupa ORCAMENTO_ITENS por orçamento uma única vez por leitura da aba (a checagem de
// identidade do array detecta sozinha quando obterDadosAba_ releu do zero, ex. depois de um
// invalidarCacheAba_, sem precisar espalhar mais um cache manual pelos pontos de escrita).
// Sem isso, listarItensOrcamento_ rescaneava a aba inteira a cada orçamento — pesado em telas
// como o comparativo financeiro, que chama isso duas vezes por projeto.
function obterLinhasOrcamentoItensPorOrcamento_() {
  var dados = obterDadosAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  if (_ORCAMENTO_ITENS_AGRUPADOS_FONTE_ === dados) return _ORCAMENTO_ITENS_AGRUPADOS_;

  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var orcamentoId = String(dados[i][1]);
    if (!mapa[orcamentoId]) mapa[orcamentoId] = [];
    mapa[orcamentoId].push(dados[i]);
  }
  _ORCAMENTO_ITENS_AGRUPADOS_ = mapa;
  _ORCAMENTO_ITENS_AGRUPADOS_FONTE_ = dados;
  return mapa;
}

function listarItensOrcamento_(orcamentoId, padrao) {
  var linhas = obterLinhasOrcamentoItensPorOrcamento_()[String(orcamentoId)] || [];
  var lista = [];
  var etapasFD = mapaEtapasFaturamentoDireto_();

  for (var idx = 0; idx < linhas.length; idx++) {
    var linha = linhas[idx];
    var tipoItem = linha[2];
    var referenciaId = linha[3];
    var descricao = linha[4];
    var quantidade = Number(linha[5]) || 0;

    var custoUnitario = 0;
    var unidade = '';
    if (tipoItem === 'composicao') {
      custoUnitario = calcularCustoComposicao_(referenciaId);
    } else {
      var nomeAba = tipoItem === 'material' ? CONFIG.ABAS.ITENS_MATERIAL : CONFIG.ABAS.ITENS_MAO_DE_OBRA;
      var item = obterItemPorId_(nomeAba, referenciaId);
      custoUnitario = item ? item.custoUnitario : 0;
      unidade = item ? item.unidade : '';
    }

    var temOverride = linha[6] !== '' && linha[6] !== null;
    var imposto = temOverride ? Number(linha[6]) : padrao.imposto;
    var taxaAdm = temOverride ? Number(linha[7]) : padrao.taxaAdministrativa;
    var taxaEng = temOverride ? Number(linha[8]) : padrao.taxaEngenharia;
    var lucro = temOverride ? Number(linha[9]) : padrao.lucroEsperado;

    var custoOverride = linha[12];
    var temCustoPersonalizado = custoOverride !== '' && custoOverride !== null && custoOverride !== undefined;
    if (temCustoPersonalizado) custoUnitario = Number(custoOverride);

    // Item de etapa em faturamento direto: o cliente paga o fornecedor; sai a custo, sem BDI.
    var faturamentoDireto = !!etapasFD[String(linha[11] || '')];
    if (faturamentoDireto) { imposto = 0; taxaAdm = 0; taxaEng = 0; lucro = 0; }

    var bdi = calcularBDI_(imposto, taxaAdm, taxaEng, lucro);
    var custoTotal = custoUnitario * quantidade;
    var vendaUnitario = custoUnitario * (1 + bdi);
    var vendaTotal = vendaUnitario * quantidade;

    lista.push({
      id: linha[0], tipoItem: tipoItem, referenciaId: referenciaId, descricao: descricao,
      unidade: unidade, quantidade: quantidade, custoUnitario: custoUnitario, custoTotal: custoTotal,
      custoPersonalizado: temCustoPersonalizado,
      bdi: bdi, imposto: imposto, taxaAdministrativa: taxaAdm, taxaEngenharia: taxaEng, lucroEsperado: lucro,
      personalizado: temOverride, vendaUnitario: vendaUnitario, vendaTotal: vendaTotal,
      etapaId: linha[11] || '', faturamentoDireto: faturamentoDireto
    });
  }
  return lista;
}

// Itens em faturamento direto ficam fora dos totais da DNP (custo, venda, impostos e lucro).
function somarResumoBDI_(itens) {
  return itens.reduce(function (acc, item) {
    if (item.faturamentoDireto) { acc.faturamentoDiretoTotal += item.custoTotal; return acc; }
    acc.custoTotal += item.custoTotal;
    acc.vendaTotal += item.vendaTotal;
    acc.valorImposto += item.vendaTotal * item.imposto / 100;
    acc.valorTaxaAdm += item.vendaTotal * item.taxaAdministrativa / 100;
    acc.valorTaxaEng += item.vendaTotal * item.taxaEngenharia / 100;
    acc.valorLucro += item.vendaTotal * item.lucroEsperado / 100;
    return acc;
  }, { custoTotal: 0, vendaTotal: 0, valorImposto: 0, valorTaxaAdm: 0, valorTaxaEng: 0, valorLucro: 0, faturamentoDiretoTotal: 0 });
}

function montarRespostaEdicaoItem_(token, orcamentoId, etapaId) {
  var padrao = obterConfigBDI(token);
  var todosItens = listarItensOrcamento_(orcamentoId, padrao);
  var itensEtapa = todosItens.filter(function (it) { return String(it.etapaId) === String(etapaId); });

  var etapas = listarEtapas(token, orcamentoId);
  var etapaInfo = etapas.filter(function (e) { return e.id === etapaId; })[0];

  var subtotal = itensEtapa.reduce(function (acc, it) {
    acc.custoTotal += it.custoTotal; acc.vendaTotal += it.vendaTotal; return acc;
  }, { custoTotal: 0, vendaTotal: 0 });

  var resumoBDI = somarResumoBDI_(todosItens);

  return {
    sucesso: true,
    etapa: {
      id: etapaId, numero: etapaInfo ? etapaInfo.numero : '', nome: etapaInfo ? etapaInfo.nome : '',
      itens: itensEtapa, subtotalCusto: subtotal.custoTotal, subtotalVenda: subtotal.vendaTotal,
      faturamentoDireto: etapaInfo ? !!etapaInfo.faturamentoDireto : false
    },
    orcamentoVendaTotal: resumoBDI.vendaTotal,
    resumoBDI: resumoBDI
  };
}

function adicionarItemOrcamento(token, orcamentoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  if (!dados || !dados.etapaId || !dados.tipoItem || !dados.referenciaId || !dados.quantidade) {
    throw new Error('Selecione a etapa, o item e informe a quantidade.');
  }

  var descricao = obterDescricaoItem_(dados.tipoItem, dados.referenciaId);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, orcamentoId, dados.tipoItem, dados.referenciaId, descricao, Number(dados.quantidade),
    '', '', '', '', new Date(), dados.etapaId, ''
  ]);
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);

  var resposta = montarRespostaEdicaoItem_(token, orcamentoId, dados.etapaId);
  resposta.id = novoId;
  return resposta;
}

function obterDescricaoItem_(tipoItem, referenciaId) {
  if (tipoItem === 'composicao') {
    var dados = obterDadosAba_(CONFIG.ABAS.COMPOSICOES);
    for (var i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(referenciaId)) return dados[i][2];
    }
    return '(composição removida)';
  }
  var nomeAba = tipoItem === 'material' ? CONFIG.ABAS.ITENS_MATERIAL : CONFIG.ABAS.ITENS_MAO_DE_OBRA;
  var item = obterItemPorId_(nomeAba, referenciaId);
  return item ? item.nome : '(item removido)';
}

function editarQuantidadeItemOrcamento(token, itemOrcamentoId, quantidade) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemOrcamentoId)) {
      aba.getRange(i + 1, 6).setValue(Number(quantidade) || 0);
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
      return montarRespostaEdicaoItem_(token, valores[i][1], valores[i][11]);
    }
  }
  throw new Error('Item do orçamento não encontrado.');
}

function definirCustoOverrideItemOrcamento(token, itemOrcamentoId, custoOverride) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemOrcamentoId)) {
      var valor = (custoOverride === null || custoOverride === '' || custoOverride === undefined) ? '' : Number(custoOverride);
      if (valor !== '' && valor < 0) throw new Error('O custo não pode ser negativo.');
      aba.getRange(i + 1, 13).setValue(valor);
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
      return montarRespostaEdicaoItem_(token, valores[i][1], valores[i][11]);
    }
  }
  throw new Error('Item do orçamento não encontrado.');
}

function definirBDIItemOrcamento(token, itemOrcamentoId, bdiPersonalizado) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemOrcamentoId)) {
      if (bdiPersonalizado) {
        validarParametrosBDI_(bdiPersonalizado);
        aba.getRange(i + 1, 7, 1, 4).setValues([[
          Number(bdiPersonalizado.imposto) || 0, Number(bdiPersonalizado.taxaAdministrativa) || 0,
          Number(bdiPersonalizado.taxaEngenharia) || 0, Number(bdiPersonalizado.lucroEsperado) || 0
        ]]);
      } else {
        aba.getRange(i + 1, 7, 1, 4).setValues([['', '', '', '']]);
      }
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
      return montarRespostaEdicaoItem_(token, valores[i][1], valores[i][11]);
    }
  }
  throw new Error('Item do orçamento não encontrado.');
}

function removerItemOrcamento(token, itemOrcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemOrcamentoId)) {
      var orcamentoId = valores[i][1];
      var etapaId = valores[i][11];
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
      return montarRespostaEdicaoItem_(token, orcamentoId, etapaId);
    }
  }
  throw new Error('Item do orçamento não encontrado.');
}

// Mantém a obra (Projetos) alinhada ao orçamento de origem quando o título ou o cliente muda.
// Se o título da obra contém o título antigo (ex.: "Cliente - <título> (datas)"), troca só essa parte;
// senão, a obra passa a ter o título novo. A pasta da obra no Drive é renomeada quando tinha o nome antigo.
function sincronizarProjetoComOrcamento_(orcamentoId, clienteId, tituloAntigo, tituloNovo) {
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.PROJETOS);
  if (!aba) return 0;
  var valores = aba.getDataRange().getValues();
  var alterados = 0;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][1]) !== String(orcamentoId)) continue;
    var atual = String(valores[i][3] || '');
    var novo = (tituloAntigo && atual.indexOf(tituloAntigo) >= 0) ? atual.split(tituloAntigo).join(tituloNovo) : tituloNovo;
    aba.getRange(i + 1, 3, 1, 2).setValues([[clienteId || valores[i][2], novo]]);
    alterados++;
    var pastaId = String(valores[i][10] || '');
    if (pastaId) {
      try {
        var pasta = DriveApp.getFolderById(pastaId);
        if (pasta.getName() === tituloAntigo || pasta.getName() === atual) pasta.setName(tituloNovo);
      } catch (e) { /* sem acesso à pasta: mantém o nome */ }
    }
  }
  if (alterados) invalidarCacheAba_(CONFIG.ABAS.PROJETOS);
  return alterados;
}
