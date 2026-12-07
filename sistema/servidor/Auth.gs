function login(email, senha) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (String(linha[2]).toLowerCase() === String(email).toLowerCase()) {
      if (!linha[6]) return { sucesso: false, mensagem: 'Usuário inativo. Fale com o administrador.' };

      var hash = calcularHash_(senha, linha[4]);
      if (hash !== linha[3]) return { sucesso: false, mensagem: 'Senha incorreta.' };

      var usuarioId = linha[0];
      var token = criarSessao_(usuarioId);
      registrarLog_(usuarioId, linha[2], 'LOGIN', '');

      return {
        sucesso: true,
        token: token,
        usuario: {
          id: usuarioId, nome: linha[1], email: linha[2],
          perfilId: linha[5], permissoes: obterPermissoesPerfil_(linha[5])
        }
      };
    }
  }
  return { sucesso: false, mensagem: 'Usuário não encontrado.' };
}

function criarSessao_(usuarioId) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SESSOES);
  var token = Utilities.getUuid();
  var agora = new Date();
  var expira = new Date(agora.getTime() + CONFIG.SESSAO_DURACAO_HORAS * 60 * 60 * 1000);
  aba.appendRow([token, usuarioId, agora, expira]);
  return token;
}

var _SESSAO_CACHE_ = {};

function validarSessao(token) {
  if (!token) return { valido: false };
  if (_SESSAO_CACHE_.hasOwnProperty(token)) return _SESSAO_CACHE_[token];

  var cache = CacheService.getScriptCache(), chave = 'sess_' + token, txt = cache.get(chave);
  if (txt) { var c = JSON.parse(txt); _SESSAO_CACHE_[token] = c; return c; }
  var resultado = validarSessaoSemCache_(token);
  _SESSAO_CACHE_[token] = resultado;
  if (resultado.valido) { try { cache.put(chave, JSON.stringify(resultado), 300); } catch (e) {} }
  return resultado;
}

function validarSessaoSemCache_(token) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SESSOES);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] === token) {
      var expira = new Date(dados[i][3]);
      if (expira.getTime() < Date.now()) return { valido: false, motivo: 'expirada' };

      var usuario = obterUsuarioPorId_(dados[i][1]);
      if (!usuario || !usuario.ativo) return { valido: false };

      return {
        valido: true,
        usuario: {
          id: usuario.id, nome: usuario.nome, email: usuario.email,
          perfilId: usuario.perfilId, permissoes: obterPermissoesPerfil_(usuario.perfilId)
        }
      };
    }
  }
  return { valido: false };
}

function logout(token) {
  try { CacheService.getScriptCache().remove('sess_' + token); } catch (e) {}
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SESSOES);
  var dados = aba.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] === token) {
      aba.deleteRow(i + 1);
      break;
    }
  }
  return { sucesso: true };
}
