function listarItensMaoDeObra(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  return listarItensGenerico_(CONFIG.ABAS.ITENS_MAO_DE_OBRA);
}

function criarItemMaoDeObra(token, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  return criarItemGenerico_(CONFIG.ABAS.ITENS_MAO_DE_OBRA, dados, 'MO');
}

function editarItemMaoDeObra(token, itemId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  return editarItemGenerico_(CONFIG.ABAS.ITENS_MAO_DE_OBRA, itemId, dados);
}

function alternarStatusItemMaoDeObra(token, itemId, ativo) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  return alternarStatusItem_(CONFIG.ABAS.ITENS_MAO_DE_OBRA, itemId, ativo);
}

function excluirItemMaoDeObra(token, itemId) {
  exigirPermissao_(token, 'orcamentos', 'excluir');
  return excluirItemGenerico_(CONFIG.ABAS.ITENS_MAO_DE_OBRA, itemId, 'mao_de_obra');
}

function listarItensMaterial(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  return listarItensGenerico_(CONFIG.ABAS.ITENS_MATERIAL);
}

function criarItemMaterial(token, dados) {
  exigirPermissao_(token, 'orcamentos', 'criar');
  return criarItemGenerico_(CONFIG.ABAS.ITENS_MATERIAL, dados, 'MAT');
}

function editarItemMaterial(token, itemId, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  return editarItemGenerico_(CONFIG.ABAS.ITENS_MATERIAL, itemId, dados);
}

function alternarStatusItemMaterial(token, itemId, ativo) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  return alternarStatusItem_(CONFIG.ABAS.ITENS_MATERIAL, itemId, ativo);
}

function excluirItemMaterial(token, itemId) {
  exigirPermissao_(token, 'orcamentos', 'excluir');
  return excluirItemGenerico_(CONFIG.ABAS.ITENS_MATERIAL, itemId, 'material');
}

function listarItensGenerico_(nomeAba) {
  var dados = obterDadosAba_(nomeAba);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: dados[i][0], codigo: dados[i][1], nome: dados[i][2], unidade: dados[i][3],
      custoUnitario: Number(dados[i][4]) || 0, ativo: dados[i][5]
    });
  }
  return lista;
}

function criarItemGenerico_(nomeAba, dados, prefixo) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome do item.');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var novoId = Utilities.getUuid();
  var codigo = gerarProximoCodigo_(aba, prefixo);
  var nome = dados.nome.trim();
  var unidade = (dados.unidade || 'un').trim();
  var custo = Number(dados.custoUnitario) || 0;
  aba.appendRow([novoId, codigo, nome, unidade, custo, true, new Date()]);
  delete _ITENS_CACHE_[nomeAba];
  invalidarCacheAba_(nomeAba);
  return { sucesso: true, id: novoId, codigo: codigo, nome: nome, unidade: unidade, custoUnitario: custo };
}

function editarItemGenerico_(nomeAba, itemId, dados) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome do item.');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemId)) {
      aba.getRange(i + 1, 3, 1, 3).setValues([[
        dados.nome.trim(), (dados.unidade || 'un').trim(), Number(dados.custoUnitario) || 0
      ]]);
      delete _ITENS_CACHE_[nomeAba];
      invalidarCacheAba_(nomeAba);
      return { sucesso: true };
    }
  }
  throw new Error('Item não encontrado.');
}

function alternarStatusItem_(nomeAba, itemId, ativo) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemId)) {
      aba.getRange(i + 1, 6).setValue(!!ativo);
      delete _ITENS_CACHE_[nomeAba];
      invalidarCacheAba_(nomeAba);
      return { sucesso: true };
    }
  }
  throw new Error('Item não encontrado.');
}

// Só permite excluir de vez um item que nunca foi usado em nenhum orçamento nem
// composição — caso contrário a exclusão quebraria o histórico. Para esses casos, o
// usuário deve desativar o item (ele some das listas de seleção, mas o que já existe
// continua íntegro).
function itemEstaEmUso_(tipoItem, itemId) {
  var dadosOrcItens = obterDadosAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  for (var i = 1; i < dadosOrcItens.length; i++) {
    if (dadosOrcItens[i][2] === tipoItem && String(dadosOrcItens[i][3]) === String(itemId)) return true;
  }
  var dadosCompItens = obterDadosAba_(CONFIG.ABAS.COMPOSICAO_ITENS);
  for (var j = 1; j < dadosCompItens.length; j++) {
    if (dadosCompItens[j][2] === tipoItem && String(dadosCompItens[j][3]) === String(itemId)) return true;
  }
  return false;
}

function excluirItemGenerico_(nomeAba, itemId, tipoItem) {
  if (itemEstaEmUso_(tipoItem, itemId)) {
    throw new Error('Este item já foi usado em um orçamento ou composição e não pode ser excluído. Desative-o em vez disso.');
  }
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(itemId)) {
      aba.deleteRow(i + 1);
      delete _ITENS_CACHE_[nomeAba];
      invalidarCacheAba_(nomeAba);
      return { sucesso: true };
    }
  }
  throw new Error('Item não encontrado.');
}

var _ITENS_CACHE_ = {};

function obterItemPorId_(nomeAba, itemId) {
  if (!_ITENS_CACHE_[nomeAba]) {
    var planilha = obterPlanilha_();
    var aba = planilha.getSheetByName(nomeAba);
    var dados = aba.getDataRange().getValues();
    var mapa = {};
    for (var i = 1; i < dados.length; i++) {
      mapa[dados[i][0]] = {
        id: dados[i][0], codigo: dados[i][1], nome: dados[i][2], unidade: dados[i][3],
        custoUnitario: Number(dados[i][4]) || 0, ativo: dados[i][5]
      };
    }
    _ITENS_CACHE_[nomeAba] = mapa;
  }
  return _ITENS_CACHE_[nomeAba][itemId] || null;
}

function gerarProximoCodigo_(aba, prefixo) {
  var dados = aba.getDataRange().getValues();
  var maior = 0;
  for (var i = 1; i < dados.length; i++) {
    var codigo = String(dados[i][1] || '');
    var partes = codigo.split('-');
    var numero = parseInt(partes[partes.length - 1], 10);
    if (!isNaN(numero) && numero > maior) maior = numero;
  }
  var proximo = maior + 1;
  return prefixo + '-' + ('0000' + proximo).slice(-4);
}
