function listarUsuarios(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.USUARIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: dados[i][0], nome: dados[i][1], email: dados[i][2],
      perfilId: dados[i][5], ativo: dados[i][6]
    });
  }
  return lista;
}

function listarPerfis(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.PERFIS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nome: dados[i][1] });
  }
  return lista;
}

function criarUsuario(token, novo) {
  exigirPermissao_(token, 'usuarios', 'criar');
  if (!novo || !novo.nome || !novo.email || !novo.senha || !novo.perfilId) {
    throw new Error('Preencha nome, email, senha e perfil.');
  }
  if (String(novo.senha).length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  var dados = aba.getDataRange().getValues();
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][2]).toLowerCase() === String(novo.email).toLowerCase()) {
      throw new Error('Já existe um usuário com este email.');
    }
  }

  var novoId = Utilities.getUuid();
  var salt = Utilities.getUuid();
  var hash = calcularHash_(novo.senha, salt);
  aba.appendRow([novoId, novo.nome, novo.email, hash, salt, novo.perfilId, true, new Date()]);
  invalidarCacheAba_(CONFIG.ABAS.USUARIOS);

  var solicitante = validarSessao(token).usuario;
  registrarLog_(solicitante.id, solicitante.email, 'CRIAR_USUARIO', novo.email);

  return { sucesso: true, id: novoId };
}

function alterarStatusUsuario(token, usuarioId, ativo) {
  exigirPermissao_(token, 'usuarios', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(usuarioId)) {
      aba.getRange(i + 1, 7).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.USUARIOS);
      var solicitante = validarSessao(token).usuario;
      registrarLog_(solicitante.id, solicitante.email, ativo ? 'ATIVAR_USUARIO' : 'DESATIVAR_USUARIO', dados[i][2]);
      return { sucesso: true };
    }
  }
  throw new Error('Usuário não encontrado.');
}

function excluirUsuario(token, usuarioId) {
  var solicitante = exigirPermissao_(token, 'usuarios', 'excluir');
  if (String(solicitante.id) === String(usuarioId)) {
    throw new Error('Você não pode excluir o próprio usuário.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(usuarioId)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.USUARIOS);
      registrarLog_(solicitante.id, solicitante.email, 'EXCLUIR_USUARIO', dados[i][2]);
      return { sucesso: true };
    }
  }
  throw new Error('Usuário não encontrado.');
}

function redefinirSenha(token, usuarioId, novaSenha) {
  exigirPermissao_(token, 'usuarios', 'editar');
  if (String(novaSenha).length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(usuarioId)) {
      var salt = Utilities.getUuid();
      var hash = calcularHash_(novaSenha, salt);
      aba.getRange(i + 1, 4, 1, 2).setValues([[hash, salt]]);
      invalidarCacheAba_(CONFIG.ABAS.USUARIOS);
      var solicitante = validarSessao(token).usuario;
      registrarLog_(solicitante.id, solicitante.email, 'REDEFINIR_SENHA', dados[i][2]);
      return { sucesso: true };
    }
  }
  throw new Error('Usuário não encontrado.');
}
