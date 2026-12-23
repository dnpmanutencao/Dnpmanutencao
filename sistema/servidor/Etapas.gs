function listarEtapas(token, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.ETAPAS);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(orcamentoId)) {
      lista.push({ id: dados[i][0], numero: dados[i][2], nome: dados[i][3], ordem: Number(dados[i][4]) || 0,
        faturamentoDireto: ehFaturamentoDireto_(dados[i][6]) });
    }
  }
  lista.sort(function (a, b) { return a.ordem - b.ordem; });
  return lista;
}

// Faturamento direto: a etapa vira uma relação de materiais que o cliente compra direto do
// fornecedor (nota no nome do cliente). Os itens dela saem a custo (sem BDI), com valor
// ESTIMATIVO, e ficam fora do valor da proposta, do custo/venda do orçamento e do contratado.
// Fica na coluna G (FaturamentoDireto) da aba Etapas; o cabeçalho é criado na primeira marcação.
function ehFaturamentoDireto_(v) {
  return v === true || String(v).toUpperCase() === 'TRUE' || String(v) === '1' || String(v).toUpperCase() === 'SIM';
}

function mapaEtapasFaturamentoDireto_() {
  var dados = obterDadosAba_(CONFIG.ABAS.ETAPAS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (ehFaturamentoDireto_(dados[i][6])) mapa[String(dados[i][0])] = true;
  }
  return mapa;
}

function definirFaturamentoDiretoEtapa(token, etapaId, ativo) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  if (String(aba.getRange(1, 7).getValue()) !== 'FaturamentoDireto') aba.getRange(1, 7).setValue('FaturamentoDireto');
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(etapaId)) {
      aba.getRange(i + 1, 7).setValue(ativo ? 'TRUE' : '');
      invalidarCacheAba_(CONFIG.ABAS.ETAPAS);
      return { sucesso: true };
    }
  }
  throw new Error('Etapa não encontrada.');
}

function criarEtapa(token, orcamentoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da etapa.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  var existentes = aba.getDataRange().getValues();
  var maiorOrdem = 0;
  for (var i = 1; i < existentes.length; i++) {
    if (String(existentes[i][1]) === String(orcamentoId)) {
      var ordem = Number(existentes[i][4]) || 0;
      if (ordem > maiorOrdem) maiorOrdem = ordem;
    }
  }

  var novoId = Utilities.getUuid();
  var numero = String(dados.numero || (maiorOrdem + 1)).trim();
  aba.appendRow([novoId, orcamentoId, numero, dados.nome.trim(), maiorOrdem + 1, new Date()]);
  invalidarCacheAba_(CONFIG.ABAS.ETAPAS);
  return { sucesso: true, id: novoId };
}

function editarEtapa(token, etapaId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da etapa.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(etapaId)) {
      aba.getRange(i + 1, 3, 1, 2).setValues([[String(dados.numero || valores[i][2]).trim(), dados.nome.trim()]]);
      invalidarCacheAba_(CONFIG.ABAS.ETAPAS);
      return { sucesso: true };
    }
  }
  throw new Error('Etapa não encontrada.');
}

// Uma etapa já pode estar referenciada pelo cronograma de um Projeto (ProjetoEtapas) se o
// orçamento foi convertido em projeto antes de alguém voltar a editar o escopo. Excluir a
// etapa nesse caso deixaria o cronograma e o Diário de Obra apontando para uma etapa
// inexistente. Bloqueamos aqui, no mesmo padrão de outras exclusões do sistema.
function etapaEstaEmUsoNoCronograma_(etapaId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][2]) === String(etapaId)) return true;
  }
  return false;
}

function removerEtapa(token, etapaId) {
  exigirPermissao_(token, 'orcamentos', 'excluir');
  if (etapaEstaEmUsoNoCronograma_(etapaId)) {
    throw new Error('Esta etapa já faz parte do cronograma de um projeto e não pode ser removida do orçamento.');
  }
  var planilha = obterPlanilha_();
  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  var linhaEtapa = -1;
  for (var i = 1; i < valoresEtapas.length; i++) {
    if (String(valoresEtapas[i][0]) === String(etapaId)) { linhaEtapa = i + 1; break; }
  }
  if (linhaEtapa === -1) throw new Error('Etapa não encontrada.');

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valoresItens = abaItens.getDataRange().getValues();
  var colEtapaId = valoresItens[0].indexOf('EtapaID');
  for (var j = valoresItens.length - 1; j >= 1; j--) {
    if (String(valoresItens[j][colEtapaId]) === String(etapaId)) {
      abaItens.deleteRow(j + 1);
    }
  }

  abaEtapas.deleteRow(linhaEtapa);
  invalidarCacheAba_(CONFIG.ABAS.ETAPAS);
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  return { sucesso: true };
}
