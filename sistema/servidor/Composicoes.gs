function listarComposicoes(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.COMPOSICOES);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var comp = {
      id: dados[i][0], codigo: dados[i][1], nome: dados[i][2], descricao: dados[i][3],
      unidade: dados[i][4], ativo: dados[i][5]
    };
    comp.custoUnitario = calcularCustoComposicao_(comp.id);
    lista.push(comp);
  }
  return lista;
}

function obterComposicao(token, composicaoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.COMPOSICOES);

  var composicao = null;
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(composicaoId)) {
      composicao = {
        id: dados[i][0], codigo: dados[i][1], nome: dados[i][2], descricao: dados[i][3],
        unidade: dados[i][4], ativo: dados[i][5]
      };
      break;
    }
  }
  if (!composicao) throw new Error('Composição não encontrada.');

  composicao.subitens = listarSubitensComposicao_(composicaoId);
  composicao.custoUnitario = composicao.subitens.reduce(function (soma, s) { return soma + s.custoTotal; }, 0);
  return composicao;
}

var _COMPOSICAO_ITENS_POR_COMPOSICAO_ = null;

// Agrupa COMPOSICAO_ITENS por composição numa só varredura da aba (memoizado) — antes,
// listarSubitensComposicao_ rescaneava a aba inteira a cada composição, o que em
// listarComposicoes virava O(nº composições × nº linhas de COMPOSICAO_ITENS).
function obterMapaSubitensPorComposicao_() {
  if (_COMPOSICAO_ITENS_POR_COMPOSICAO_) return _COMPOSICAO_ITENS_POR_COMPOSICAO_;

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.COMPOSICAO_ITENS);
  var dados = aba.getDataRange().getValues();

  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var composicaoId = String(dados[i][1]);
    if (!mapa[composicaoId]) mapa[composicaoId] = [];
    var tipoItem = dados[i][2];
    var itemId = dados[i][3];
    var quantidade = Number(dados[i][4]) || 0;
    var nomeAba = tipoItem === 'material' ? CONFIG.ABAS.ITENS_MATERIAL : CONFIG.ABAS.ITENS_MAO_DE_OBRA;
    var item = obterItemPorId_(nomeAba, itemId);

    mapa[composicaoId].push({
      id: dados[i][0], composicaoId: dados[i][1], tipoItem: tipoItem, itemId: itemId,
      nomeItem: item ? item.nome : '(item removido)',
      unidade: item ? item.unidade : '',
      custoUnitario: item ? item.custoUnitario : 0,
      quantidade: quantidade,
      custoTotal: (item ? item.custoUnitario : 0) * quantidade
    });
  }
  _COMPOSICAO_ITENS_POR_COMPOSICAO_ = mapa;
  return mapa;
}

function listarSubitensComposicao_(composicaoId) {
  return obterMapaSubitensPorComposicao_()[String(composicaoId)] || [];
}

function calcularCustoComposicao_(composicaoId) {
  var subitens = listarSubitensComposicao_(composicaoId);
  return subitens.reduce(function (soma, s) { return soma + s.custoTotal; }, 0);
}

function criarComposicao(token, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da composição.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.COMPOSICOES);
  var novoId = Utilities.getUuid();
  var codigo = gerarProximoCodigo_(aba, 'COMP');
  aba.appendRow([
    novoId, codigo, dados.nome.trim(), (dados.descricao || '').trim(), (dados.unidade || 'un').trim(), true, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.COMPOSICOES);
  return { sucesso: true, id: novoId, codigo: codigo };
}

function editarComposicao(token, composicaoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da composição.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.COMPOSICOES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(composicaoId)) {
      aba.getRange(i + 1, 3, 1, 3).setValues([[
        dados.nome.trim(), (dados.descricao || '').trim(), (dados.unidade || 'un').trim()
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.COMPOSICOES);
      return { sucesso: true };
    }
  }
  throw new Error('Composição não encontrada.');
}

function adicionarSubitemComposicao(token, composicaoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  if (!dados || !dados.tipoItem || !dados.itemId || !dados.quantidade) {
    throw new Error('Selecione o item e informe a quantidade.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.COMPOSICAO_ITENS);
  var novoId = Utilities.getUuid();
  aba.appendRow([novoId, composicaoId, dados.tipoItem, dados.itemId, Number(dados.quantidade)]);
  _COMPOSICAO_ITENS_POR_COMPOSICAO_ = null;
  return { sucesso: true, id: novoId };
}

function removerSubitemComposicao(token, subitemId) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.COMPOSICAO_ITENS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(subitemId)) {
      aba.deleteRow(i + 1);
      _COMPOSICAO_ITENS_POR_COMPOSICAO_ = null;
      return { sucesso: true };
    }
  }
  throw new Error('Item da composição não encontrado.');
}


// ===== Edição completa de composição: cadastro e direto na etapa do orçamento =====
// Edita nome/descrição/unidade e os subitens (quantidade, troca de item, inclusão e exclusão) de uma vez,
// duplica composições e, dentro do orçamento, permite alterar a original ou só a usada naquele item (cópia).
function listarUsosComposicao_(composicaoId, excetoOrcamentoId) {
  var itens = obterDadosAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  var ids = {};
  for (var i = 1; i < itens.length; i++) {
    if (itens[i][2] === 'composicao' && String(itens[i][3]) === String(composicaoId)) ids[String(itens[i][1])] = true;
  }
  if (excetoOrcamentoId) delete ids[String(excetoOrcamentoId)];
  var orcs = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS), usos = [];
  for (var j = 1; j < orcs.length; j++) {
    if (ids[String(orcs[j][0])]) usos.push({ orcamentoId: orcs[j][0], titulo: orcs[j][2], status: orcs[j][3], numeroProposta: Number(orcs[j][11]) || 0 });
  }
  return usos;
}

function obterComposicaoParaEdicao(token, composicaoId, orcamentoId) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var c = obterComposicao(token, composicaoId);
  c.usos = listarUsosComposicao_(composicaoId, orcamentoId || '');
  return c;
}

// dados: { nome, descricao, unidade, subitens: [{ id (vazio se novo), tipoItem, itemId, quantidade }] }
function salvarComposicaoCompleta(token, composicaoId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da composição.');
  var subitens = (dados.subitens || []).filter(function (s) { return s && s.itemId && Number(s.quantidade) > 0; });
  subitens.forEach(function (s) { s.tipoItem = s.tipoItem === 'material' ? 'material' : 'mao_de_obra'; });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    editarComposicao(token, composicaoId, dados);
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.COMPOSICAO_ITENS);
    var valores = aba.getDataRange().getValues();
    var manter = {};
    subitens.forEach(function (s) { if (s.id) manter[String(s.id)] = s; });
    var apagar = [];
    for (var i = 1; i < valores.length; i++) {
      if (String(valores[i][1]) !== String(composicaoId)) continue;
      var s = manter[String(valores[i][0])];
      if (!s) { apagar.push(i + 1); continue; }
      if (valores[i][2] !== s.tipoItem || String(valores[i][3]) !== String(s.itemId) || Number(valores[i][4]) !== Number(s.quantidade)) {
        aba.getRange(i + 1, 3, 1, 3).setValues([[s.tipoItem, s.itemId, Number(s.quantidade)]]);
      }
      s._gravado = true;
    }
    apagar.sort(function (a, b) { return b - a; }).forEach(function (linha) { aba.deleteRow(linha); });
    var novos = subitens.filter(function (s) { return !s._gravado; }).map(function (s) {
      return [Utilities.getUuid(), composicaoId, s.tipoItem, s.itemId, Number(s.quantidade)];
    });
    if (novos.length) aba.getRange(aba.getLastRow() + 1, 1, novos.length, 5).setValues(novos);
    _COMPOSICAO_ITENS_POR_COMPOSICAO_ = null;
    try { invalidarCacheAba_(CONFIG.ABAS.COMPOSICAO_ITENS); } catch (e) { /* aba lida sem cache */ }
  } finally { lock.releaseLock(); }
  return { sucesso: true, id: composicaoId, custoUnitario: calcularCustoComposicao_(composicaoId) };
}

function duplicarComposicao(token, composicaoId, novoNome) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  var c = obterComposicao(token, composicaoId);
  var nome = String(novoNome || '').trim() || (c.nome + ' (cópia)');
  var r = criarComposicao(token, { nome: nome, descricao: c.descricao || '', unidade: c.unidade || 'un' });
  var linhas = (c.subitens || []).map(function (s) { return [Utilities.getUuid(), r.id, s.tipoItem, s.itemId, Number(s.quantidade) || 0]; });
  if (linhas.length) {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.COMPOSICAO_ITENS);
    aba.getRange(aba.getLastRow() + 1, 1, linhas.length, 5).setValues(linhas);
    _COMPOSICAO_ITENS_POR_COMPOSICAO_ = null;
  }
  return { sucesso: true, id: r.id, codigo: r.codigo, nome: nome };
}

// Direto na etapa. modo 'original' = altera a composição do cadastro (vale para todos os orçamentos que a usam);
// modo 'copia' = cria uma cópia já com as alterações e troca só este item do orçamento para ela.
function salvarComposicaoNoOrcamento(token, orcamentoId, itemOrcamentoId, dados, modo) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var valores = aba.getDataRange().getValues(), linha = -1;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemOrcamentoId) && String(valores[i][1]) === String(orcamentoId)) { linha = i; break; }
  }
  if (linha < 0) throw new Error('Item do orçamento não encontrado.');
  if (valores[linha][2] !== 'composicao') throw new Error('Este item não é uma composição.');
  var compOriginal = String(valores[linha][3]), alvo = compOriginal;
  if (modo === 'copia') {
    alvo = duplicarComposicao(token, compOriginal, dados && dados.nome).id;
    aba.getRange(linha + 1, 4).setValue(alvo);
  }
  salvarComposicaoCompleta(token, alvo, dados);
  // nome novo nos itens deste orçamento que usam a composição alterada
  var nome = String(dados.nome || '').trim(), etapas = {};
  valores = aba.getDataRange().getValues();
  for (var j = 1; j < valores.length; j++) {
    if (String(valores[j][1]) !== String(orcamentoId) || valores[j][2] !== 'composicao') continue;
    var ref = String(valores[j][3]);
    if (ref === String(alvo) || ref === compOriginal) etapas[String(valores[j][11] || '')] = true;
    if (ref === String(alvo) && nome && valores[j][4] !== nome) aba.getRange(j + 1, 5).setValue(nome);
  }
  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  return {
    sucesso: true, composicaoId: alvo,
    respostas: Object.keys(etapas).filter(function (e) { return e; }).map(function (e) { return montarRespostaEdicaoItem_(token, orcamentoId, e); })
  };
}
