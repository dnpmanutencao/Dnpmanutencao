function listarContatos(token, clienteId) {
  exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.CONTATOS);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(clienteId)) {
      lista.push({
        id: dados[i][0], clienteId: dados[i][1], nome: dados[i][2],
        profissao: dados[i][3], telefone: dados[i][4], email: dados[i][5],
        principal: dados[i][6]
      });
    }
  }
  return lista;
}

function criarContato(token, clienteId, dados) {
  exigirPermissao_(token, 'crm', 'criar');
  if (!dados || !String(dados.nome || '').trim()) {
    throw new Error('Informe o nome do contato.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONTATOS);

  if (dados.principal) desmarcarPrincipais_(aba, clienteId);

  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, clienteId, dados.nome.trim(), (dados.profissao || '').trim(),
    (dados.telefone || '').trim(), (dados.email || '').trim(), !!dados.principal, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.CONTATOS);

  return { sucesso: true, id: novoId };
}

function editarContato(token, contatoId, dados) {
  exigirPermissao_(token, 'crm', 'editar');
  if (!dados || !String(dados.nome || '').trim()) {
    throw new Error('Informe o nome do contato.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONTATOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(contatoId)) {
      if (dados.principal) desmarcarPrincipais_(aba, valores[i][1]);
      aba.getRange(i + 1, 3, 1, 5).setValues([[
        dados.nome.trim(), (dados.profissao || '').trim(),
        (dados.telefone || '').trim(), (dados.email || '').trim(), !!dados.principal
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.CONTATOS);
      return { sucesso: true };
    }
  }
  throw new Error('Contato não encontrado.');
}

function excluirContato(token, contatoId) {
  exigirPermissao_(token, 'crm', 'excluir');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONTATOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(contatoId)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.CONTATOS);
      return { sucesso: true };
    }
  }
  throw new Error('Contato não encontrado.');
}

function obterContatoPrincipal_(clienteId) {
  var dados = obterDadosAba_(CONFIG.ABAS.CONTATOS);
  var primeiroQualquer = null;

  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(clienteId)) {
      var contato = {
        id: dados[i][0], nome: dados[i][2], profissao: dados[i][3],
        telefone: dados[i][4], email: dados[i][5], principal: dados[i][6]
      };
      if (contato.principal) return contato;
      if (!primeiroQualquer) primeiroQualquer = contato;
    }
  }
  return primeiroQualquer;
}

function desmarcarPrincipais_(aba, clienteId) {
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][1]) === String(clienteId) && valores[i][6] === true) {
      aba.getRange(i + 1, 7).setValue(false);
    }
  }
}
