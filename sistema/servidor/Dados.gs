var _PLANILHA_CACHE_ = null;

function obterPlanilha_() {
  if (_PLANILHA_CACHE_) return _PLANILHA_CACHE_;
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
  if (!id) throw new Error('Sistema não inicializado. Execute inicializarSistema() primeiro.');
  _PLANILHA_CACHE_ = SpreadsheetApp.openById(id);
  return _PLANILHA_CACHE_;
}

var _ABA_DADOS_CACHE_ = {};
var _ABA_CACHE_TTL_SEGUNDOS_ = 120;
var _ISO_DATA_REGEX_ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// getDataRange().getValues() devolve objetos Date pra célula do tipo Data — JSON.stringify os
// converte pra string ISO automaticamente, mas JSON.parse não converte de volta sozinho. Esse
// reviver reconstrói o Date a partir do formato ISO exato que Date#toJSON produz, pra o dado
// que volta do cache ter exatamente o mesmo formato de quem lê a planilha direto.
function _reviverDadosAba_(chave, valor) {
  return (typeof valor === 'string' && _ISO_DATA_REGEX_.test(valor)) ? new Date(valor) : valor;
}

// Cache em duas camadas: memória do processo (válida só durante esta execução) e
// CacheService (compartilhado entre execuções/usuários, TTL curto) — evita reler a planilha
// inteira do zero a cada google.script.run. invalidarCacheAba_ limpa as duas depois de
// qualquer escrita, então a janela de dado desatualizado pra outros usuários é o TTL no pior
// caso, e imediata pra quem acabou de escrever.
function obterDadosAba_(nomeAba) {
  if (_ABA_DADOS_CACHE_[nomeAba]) return _ABA_DADOS_CACHE_[nomeAba];

  var chaveCache = 'aba_' + nomeAba;
  var cache = CacheService.getScriptCache();
  var textoCacheado = cache.get(chaveCache);
  if (textoCacheado) {
    var dadosCacheados = JSON.parse(textoCacheado, _reviverDadosAba_);
    _ABA_DADOS_CACHE_[nomeAba] = dadosCacheados;
    return dadosCacheados;
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var dados = aba.getDataRange().getValues();
  _ABA_DADOS_CACHE_[nomeAba] = dados;

  try {
    cache.put(chaveCache, JSON.stringify(dados), _ABA_CACHE_TTL_SEGUNDOS_);
  } catch (e) {
    // Aba grande demais pro limite de 100KB por chave do CacheService — segue funcionando
    // normal, só sem cache entre requisições pra essa aba específica.
  }

  return dados;
}

function invalidarCacheAba_(nomeAba) {
  delete _ABA_DADOS_CACHE_[nomeAba];
  try { CacheService.getScriptCache().remove('aba_' + nomeAba); } catch (e) { /* ignora */ }
}

function obterPastaPorChave_(chave) {
  var id = PropertiesService.getScriptProperties().getProperty(chave);
  if (!id) throw new Error('Pasta "' + chave + '" não encontrada. Execute inicializarSistema() primeiro.');
  return DriveApp.getFolderById(id);
}

function calcularHash_(senha, salt) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + senha);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function obterUsuarioPorId_(id) {
  var dados = obterDadosAba_(CONFIG.ABAS.USUARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(id)) {
      return {
        id: dados[i][0], nome: dados[i][1], email: dados[i][2],
        perfilId: dados[i][5], ativo: dados[i][6]
      };
    }
  }
  return null;
}

function obterPermissoesPerfil_(perfilId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PERFIS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(perfilId)) {
      try { return JSON.parse(dados[i][2]); } catch (e) { return {}; }
    }
  }
  return {};
}

function registrarLog_(usuarioId, email, acao, detalhes) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LOG_ACESSOS);
  aba.appendRow([new Date(), usuarioId, email, acao, detalhes || '']);
}

function temPermissao_(permissoes, modulo, acao) {
  return !!(permissoes && permissoes[modulo] && permissoes[modulo][acao]);
}

function exigirPermissao_(token, modulo, acao) {
  var sessao = validarSessao(token);
  if (!sessao.valido) throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  if (!temPermissao_(sessao.usuario.permissoes, modulo, acao)) {
    throw new Error('Você não tem permissão para executar esta ação.');
  }
  return sessao.usuario;
}
