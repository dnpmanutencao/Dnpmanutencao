// ================== APP DE CAMPO (ponto pelo celular + RDO offline) ==================
// API JSON consumida pelo app (PWA) hospedado fora do Google. O app guarda tudo no celular
// e envia aqui quando tem sinal (acao 'sincronizar'). Cada item enviado tem um UID gerado
// no celular: reenvios do mesmo item nunca duplicam (aba AppEnvios).

var APP_ABAS = {
  ACESSOS: 'AppAcessos',     // FuncionarioID | PinHash | Salt | PodeRDO | Gestor | Ativo | AtualizadoEm
  SESSOES: 'AppSessoes',     // Token | FuncionarioID | CriadoEm | ExpiraEm | Dispositivo
  BATIDAS: 'PontoBatidas',   // UID | FuncionarioID | ProjetoID | Tipo | DataHora | Lat | Lng | PrecisaoM | DistanciaM | DentroCerca | FotoID | Justificativa | RecebidoEm | Dispositivo
  OBRAS: 'ObrasLocal',       // ProjetoID | Lat | Lng | RaioM | AtualizadoPor | AtualizadoEm
  ENVIOS: 'AppEnvios'        // UID | Tipo | FuncionarioID | RecebidoEm | Resultado
};
var APP_TIPOS_BATIDA = { ENTRADA: 'Entrada', SAIDA_INTERVALO: 'Saída intervalo', VOLTA_INTERVALO: 'Volta intervalo', SAIDA: 'Saída' };
var APP_STATUS_OBRA_ATIVA = ['Planejamento', 'Em Andamento', 'Pausado'];
var APP_SESSAO_DIAS = 90;
var APP_RAIO_PADRAO = 300;
var APP_ESPELHO_PEND = {}; // 'fid|yyyy-MM' a regerar ao fim da sincronização

function appMarcarEspelho_(fid, dataIso) {
  if (!fid || !dataIso) return;
  APP_ESPELHO_PEND[fid + '|' + dataIso.slice(0, 7)] = true;
  if (dataIso.slice(8, 10) === '01') { // jornada noturna pode ter começado no mês anterior
    var d = new Date(dataIso + 'T12:00:00Z'); d.setUTCDate(0);
    APP_ESPELHO_PEND[fid + '|' + Utilities.formatDate(d, 'GMT', 'yyyy-MM')] = true;
  }
}

// Regera o espelho de ponto de quem teve ponto/RDO enviado (fora do lock da sincronização).
function appAtualizarEspelhos_() {
  var chaves = Object.keys(APP_ESPELHO_PEND);
  APP_ESPELHO_PEND = {};
  if (!chaves.length) return;
  exigirPermissao_ = function () { return { id: 'app', email: 'app de campo (automático)' }; };
  chaves.forEach(function (k) {
    var p = k.split('|');
    try { gerarEspelhoPonto('', p[1], p[0]); } catch (e) { console.error('espelho ' + k + ': ' + e.message); }
  });
}

var APP_ESPELHO_INICIO = '2026-11'; // trava: espelho/ajustes no app só a partir deste mês

function appEspelho_(s, mes) {
  mes = /^\d{4}-\d{2}$/.test(String(mes || '')) ? mes : Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM');
  if (mes < APP_ESPELHO_INICIO) throw new Error('O espelho só pode ser consultado a partir de 11/2026.');
  exigirPermissao_ = function () { return { id: 'app:' + s.fid, email: s.nome + ' (app)' }; };
  var e = obterEspelhoPonto('', mes, s.fid);
  var h = function (x) { return Number(x) || 0; };
  return { mes: mes, nome: s.nome, totais: e.totais, geradoEm: Date.now(), dias: e.dias.map(function (d) {
    var r = d.registro || {};
    return { data: d.data, dia: d.diaSemana, situacao: r.situacao || '', origem: r.origem || '', obras: d.obras || '',
      p: [r.entrada1, r.saida1, r.entrada2, r.saida2, r.entrada3, r.saida3].map(function (x) { return x || ''; }),
      ht: h(r.horasTrabalhadas), hn: h(r.horasNormais), h50: h(r.horasExtra50), h100: h(r.horasExtra100), hnot: h(r.horasNoturnas) };
  }) };
}

// Rodar UMA vez pelo editor.
function migrarAppCampo() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, APP_ABAS.ACESSOS, ['FuncionarioID', 'PinHash', 'Salt', 'PodeRDO', 'Gestor', 'Ativo', 'AtualizadoEm']);
  criarAba_(planilha, APP_ABAS.SESSOES, ['Token', 'FuncionarioID', 'CriadoEm', 'ExpiraEm', 'Dispositivo']);
  criarAba_(planilha, APP_ABAS.BATIDAS, ['UID', 'FuncionarioID', 'ProjetoID', 'Tipo', 'DataHora', 'Lat', 'Lng', 'PrecisaoM', 'DistanciaM', 'DentroCerca', 'FotoID', 'Justificativa', 'RecebidoEm', 'Dispositivo']);
  criarAba_(planilha, APP_ABAS.OBRAS, ['ProjetoID', 'Lat', 'Lng', 'RaioM', 'AtualizadoPor', 'AtualizadoEm']);
  criarAba_(planilha, APP_ABAS.ENVIOS, ['UID', 'Tipo', 'FuncionarioID', 'RecebidoEm', 'Resultado']);
  appPastaFotos_();
  Logger.log('App de campo pronto.');
}

// ---------- entrada HTTP ----------

function doPost(e) {
  var resp;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    resp = { ok: true, dados: appRotear_(req) };
  } catch (err) {
    resp = { ok: false, erro: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(resp)).setMimeType(ContentService.MimeType.JSON);
}

function appRotear_(req) {
  if (!APP_EXIGIR_ORIG) APP_EXIGIR_ORIG = exigirPermissao_;
  switch (req.acao) {
    case 'ping': return { agora: Date.now() };
    case 'login': return appLogin_(req.cpf, req.pin, req.dispositivo);
    case 'baixar': return appBaixar_(appSessao_(req.token));
    case 'sincronizar': return appSincronizar_(appSessao_(req.token), req.itens || []);
    case 'sair': return appSair_(req.token);
    case 'espelho': return appEspelho_(appSessao_(req.token), req.mes);
    case 'rdoMeus': return appRdoMeus_(appSessao_(req.token));
    case 'rdoFotoRemover': return appRdoFotoRemover_(appSessao_(req.token), req);
    case 'sistema': return appChamarSistema_(appSessao_(req.token), req.fn, req.args || []);
    case 'inspecao': return appInspecao_(appSessao_(req.token), req);
    case 'gLogin': return gLogin_(req.email, req.senha);
    case 'gCodigo': { var cc = CacheService.getScriptCache(), vv = cc.get('appcod_' + req.codigo); if (!vv) throw new Error('Link expirado. Clique de novo no botão do sistema.'); cc.remove('appcod_' + req.codigo); return JSON.parse(vv); }
    case 'gMeta': { var sm = appSessao_(req.token); if (!sm.tokenSistema) throw new Error('Só para o app DNP Gestão.'); return gMeta_(); }
    case 'sistemaLink': return appLinkSistema_(appSessao_(req.token));
    case 'inspFoto': { var sf = appSessao_(req.token); if (!appUsuarioSistema_(sf)) throw new Error('Seu acesso não está vinculado a um usuário do sistema.'); if (!/^data:image\//.test(String(req.foto || ''))) throw new Error('Foto inválida.'); return appSalvarFoto_(req.foto, String(req.nome || 'inspecao.jpg').slice(0, 90)); }
    default: throw new Error('Ação inválida.');
  }
}

// ---------- autenticação ----------

function appSoDigitos_(v) { return String(v || '').replace(/\D/g, ''); }

function appAcesso_(fid) {
  var d = obterDadosAba_(APP_ABAS.ACESSOS);
  for (var i = 1; i < d.length; i++) {
    if (String(d[i][0]) === String(fid)) {
      return { linha: i + 1, hash: d[i][1], salt: d[i][2], podeRdo: d[i][3] === true || d[i][3] === 'TRUE',
        gestor: d[i][4] === true || d[i][4] === 'TRUE', ativo: d[i][5] === true || d[i][5] === 'TRUE', usuarioId: String(d[i][7] || '') };
    }
  }
  return null;
}

function appFuncionario_(fid) {
  var f = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < f.length; i++) if (String(f[i][0]) === String(fid)) return { id: String(f[i][0]), nome: String(f[i][1]), cpf: f[i][2], ativo: f[i][5] === true || f[i][5] === 'TRUE' };
  return null;
}

function appLogin_(cpf, pin, dispositivo) {
  cpf = rhCpf_(cpf); pin = appSoDigitos_(pin);
  if (cpf.length !== 11 || pin.length < 4) throw new Error('Informe CPF e PIN.');
  var cache = CacheService.getScriptCache(), chave = 'applog_' + cpf, falhas = Number(cache.get(chave) || 0);
  if (falhas >= 5) throw new Error('Muitas tentativas. Aguarde 15 minutos.');
  var f = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), func = null;
  for (var i = 1; i < f.length; i++) {
    if (rhCpf_(f[i][2]) === cpf && (f[i][5] === true || f[i][5] === 'TRUE')) { func = { id: String(f[i][0]), nome: String(f[i][1]) }; break; }
  }
  var acesso = func ? appAcesso_(func.id) : null;
  if (!acesso || !acesso.ativo || !acesso.hash || calcularHash_(pin, acesso.salt) !== acesso.hash) {
    cache.put(chave, String(falhas + 1), 900);
    throw new Error('CPF ou PIN incorreto, ou acesso ao app não liberado.');
  }
  cache.remove(chave);
  var token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  var agora = new Date();
  obterPlanilha_().getSheetByName(APP_ABAS.SESSOES).appendRow([token, func.id, agora, new Date(agora.getTime() + APP_SESSAO_DIAS * 864e5), String(dispositivo || '').slice(0, 120)]);
  invalidarCacheAba_(APP_ABAS.SESSOES);
  return { token: token, funcionario: func, podeRdo: acesso.podeRdo, gestor: acesso.gestor };
}

function appSessao_(token) {
  if (!token) throw new Error('SESSAO: faça login novamente.');
  var cache = CacheService.getScriptCache(), fid = cache.get('appsess_' + token);
  if (!fid) {
    var s = obterDadosAba_(APP_ABAS.SESSOES);
    for (var i = 1; i < s.length; i++) {
      if (String(s[i][0]) === String(token) && new Date(s[i][3]) > new Date()) { fid = String(s[i][1]); break; }
    }
    if (!fid) { var gs = gSessaoSistema_(token); if (gs) return gs; if (!fid) throw new Error('SESSAO: sessão expirada, faça login novamente.'); }
    cache.put('appsess_' + token, fid, 1800);
  }
  var acesso = appAcesso_(fid), func = appFuncionario_(fid);
  if (!acesso || !acesso.ativo || !func || !func.ativo) throw new Error('SESSAO: acesso ao app bloqueado.');
  return { fid: fid, nome: func.nome, podeRdo: acesso.podeRdo, gestor: acesso.gestor, token: token };
}

function appSair_(token) {
  CacheService.getScriptCache().remove('appsess_' + token);
  var aba = obterPlanilha_().getSheetByName(APP_ABAS.SESSOES), v = aba.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (String(v[i][0]) === String(token)) aba.deleteRow(i + 1);
  invalidarCacheAba_(APP_ABAS.SESSOES);
  return { sucesso: true };
}

// ---------- dados para o celular ----------

function appLocaisObras_() {
  var d = obterDadosAba_(APP_ABAS.OBRAS), m = {};
  for (var i = 1; i < d.length; i++) {
    var lat = Number(d[i][1]), lng = Number(d[i][2]);
    if (lat || lng) m[String(d[i][0])] = { lat: lat, lng: lng, raio: Number(d[i][3]) || APP_RAIO_PADRAO };
  }
  return m;
}

function appObrasAtivas_() {
  var cli = obterDadosAba_(CONFIG.ABAS.CLIENTES), nomeCli = {};
  for (var c = 1; c < cli.length; c++) {
    nomeCli[String(cli[c][0])] = String(cli[c][2] || '').replace(/\s+(LTDA|LTDA\.?\s*-?\s*ME|EIRELI|S\/?A|ME)\.?$/i, '').trim() + (cli[c][8] ? ' (' + cli[c][8] + ')' : '');
  }
  var locais = appLocaisObras_(), proj = obterDadosAba_(CONFIG.ABAS.PROJETOS), lista = [];
  for (var p = 1; p < proj.length; p++) {
    if (APP_STATUS_OBRA_ATIVA.indexOf(String(proj[p][4])) < 0) continue;
    var id = String(proj[p][0]), loc = locais[id] || null;
    lista.push({ id: id, titulo: String(proj[p][3]), cliente: nomeCli[String(proj[p][2])] || '', lat: loc ? loc.lat : null, lng: loc ? loc.lng : null, raio: loc ? loc.raio : APP_RAIO_PADRAO });
  }
  return lista;
}

function appBaixar_(s) {
  if (s.tokenSistema) return { funcionario: { id: '', nome: s.nome }, podeRdo: false, gestor: true, obras: appObrasAtivas_(), climas: [], tiposBatida: APP_TIPOS_BATIDA, agora: Date.now(), batidas: [], batidasEquipe: [], ajustes: [], sistema: appInfoSistema_(s) };
  var out = { funcionario: { id: s.fid, nome: s.nome }, podeRdo: s.podeRdo, gestor: s.gestor, obras: appObrasAtivas_(),
    climas: ['Bom', 'Nublado', 'Chuva', 'Chuva forte (impraticável)'], tiposBatida: APP_TIPOS_BATIDA, agora: Date.now(), batidas: [], ajustes: appMeusAjustes_(s.fid) };
  try { out.sistema = appInfoSistema_(s); } catch (e) { out.sistema = { vinculado: false }; }
  var b = obterDadosAba_(APP_ABAS.BATIDAS), limite = Date.now() - 7 * 864e5;
  for (var i = 1; i < b.length; i++) {
    if (String(b[i][1]) !== s.fid) continue;
    var t = new Date(b[i][4]).getTime();
    if (t >= limite) out.batidas.push({ uid: String(b[i][0]), projetoId: String(b[i][2]), tipo: String(b[i][3]), ms: t, dentro: b[i][9] === true || b[i][9] === 'TRUE' });
  }
  if (s.podeRdo) {
    var f = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), funcs = [];
    for (var j = 1; j < f.length; j++) if (f[j][5] === true || f[j][5] === 'TRUE') funcs.push({ id: String(f[j][0]), nome: String(f[j][1]) });
    out.funcionarios = funcs.sort(function (a, c) { return a.nome.localeCompare(c.nome); });
    // batidas dos últimos 7 dias de todos (para preencher os horários do RDO)
    out.batidasEquipe = [];
    for (var k = 1; k < b.length; k++) {
      var tk = new Date(b[k][4]).getTime();
      if (tk >= limite) out.batidasEquipe.push({ funcionarioId: String(b[k][1]), projetoId: String(b[k][2]), tipo: String(b[k][3]), ms: tk });
    }
  }
  return out;
}

// ---------- sincronização ----------

function appSincronizar_(s, itens) {
  var lock = LockService.getScriptLock(), resultados = [];
  lock.waitLock(30000);
  try {
    var env = obterDadosAba_(APP_ABAS.ENVIOS), feitos = {};
    for (var i = 1; i < env.length; i++) feitos[String(env[i][0])] = String(env[i][4] || 'ok');
    var abaEnv = obterPlanilha_().getSheetByName(APP_ABAS.ENVIOS);
    var errosAnt = appErrosEnvioMapa_();
    resultados = itens.slice(0, 30).map(function (it) {
      var uid = String(it.uid || '');
      if (!uid) return { uid: uid, ok: false, erro: 'Item sem identificador.' };
      if (feitos[uid]) return { uid: uid, ok: true, repetido: true, msg: feitos[uid] };
      try {
        var msg;
        if (it.tipo === 'batida') msg = appGravarBatida_(s, it);
        else if (it.tipo === 'rdo') msg = appGravarRdo_(s, it);
        else if (it.tipo === 'rdoEditar') msg = appEditarRdo_(s, it);
        else if (it.tipo === 'localObra') msg = appGravarLocalObra_(s, it);
        else if (it.tipo === 'ajuste') msg = appGravarAjuste_(s, it);
        else if (it.tipo === 'sistema') msg = appResumoSistema_(it.fn, it.args, appChamarSistema_(s, it.fn, it.args));
        else if (it.tipo === 'orcamentoNovo') msg = appCriarOrcamentoCompleto_(s, it.orc);
        else if (it.tipo === 'composicaoNova') msg = appCriarComposicao_(s, it.comp);
        else if (it.tipo === 'inspecao') msg = appGravarInspecao_(s, it);
        else throw new Error('Tipo de item desconhecido.');
        abaEnv.appendRow([uid, it.tipo, s.fid, new Date(), msg]);
        feitos[uid] = msg;
        if (errosAnt[uid]) { try { appErroEnvioResolvido_(errosAnt[uid]); } catch (e2) { } }
        return { uid: uid, ok: true, msg: msg };
      } catch (err) {
        try { appRegistrarErroEnvio_(s, it, String(err && err.message || err), errosAnt); } catch (e3) { }
        return { uid: uid, ok: false, erro: String(err && err.message || err) };
      }
    });
    invalidarCacheAba_(APP_ABAS.ENVIOS);
  } finally {
    lock.releaseLock();
  }
  appAtualizarEspelhos_();
  return { resultados: resultados, agora: Date.now() };
}

function appDistanciaM_(lat1, lng1, lat2, lng2) {
  var R = 6371000, r = Math.PI / 180;
  var dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

function appPastaFotos_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PASTA_APP_CAMPO');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recria */ } }
  var pasta = DriveApp.createFolder('DNP - App de Campo (fotos do ponto)');
  props.setProperty('PASTA_APP_CAMPO', pasta.getId());
  return pasta;
}

function appSalvarFoto_(base64, nome) {
  if (!base64) return '';
  var limpo = String(base64).replace(/^data:[^,]+,/, '');
  var mes = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM');
  var raiz = appPastaFotos_(), it = raiz.getFoldersByName(mes);
  var pasta = it.hasNext() ? it.next() : raiz.createFolder(mes);
  return pasta.createFile(Utilities.newBlob(Utilities.base64Decode(limpo), 'image/jpeg', nome)).getId();
}

function appGravarBatida_(s, it) {
  if (!APP_TIPOS_BATIDA[it.tipoBatida]) throw new Error('Tipo de batida inválido.');
  var ms = Number(it.ms);
  if (!ms || ms > Date.now() + 10 * 60000 || ms < Date.now() - 45 * 864e5) throw new Error('Data/hora da batida inválida.');
  var obra = null;
  appObrasAtivas_().forEach(function (o) { if (o.id === String(it.projetoId)) obra = o; });
  if (!obra) throw new Error('Obra inválida ou encerrada.');
  var lat = Number(it.lat), lng = Number(it.lng), prec = Math.round(Number(it.precisao) || 0);
  var dist = '', dentro = '';
  if (obra.lat !== null && (lat || lng)) {
    dist = appDistanciaM_(lat, lng, obra.lat, obra.lng);
    dentro = dist - Math.min(prec, 100) <= obra.raio;
  }
  if (!it.foto) throw new Error('Batida sem foto.');
  var quando = new Date(ms);
  var nomeFoto = s.nome + '_' + Utilities.formatDate(quando, 'America/Sao_Paulo', 'yyyy-MM-dd_HH-mm') + '_' + it.tipoBatida + '.jpg';
  var fotoId = appSalvarFoto_(it.foto, nomeFoto);
  obterPlanilha_().getSheetByName(APP_ABAS.BATIDAS).appendRow([
    String(it.uid), s.fid, String(it.projetoId), it.tipoBatida, quando, lat || '', lng || '', prec || '', dist, dentro,
    fotoId, String(it.justificativa || '').slice(0, 300), new Date(), String(it.dispositivo || '').slice(0, 120)
  ]);
  invalidarCacheAba_(APP_ABAS.BATIDAS);
  appMarcarEspelho_(s.fid, Utilities.formatDate(quando, 'America/Sao_Paulo', 'yyyy-MM-dd'));
  return APP_TIPOS_BATIDA[it.tipoBatida] + ' ' + Utilities.formatDate(quando, 'America/Sao_Paulo', 'dd/MM HH:mm') + (dentro === false ? ' (fora da cerca)' : '');
}

function appGravarRdo_(s, it) {
  if (!s.podeRdo) throw new Error('Você não tem permissão para lançar RDO.');
  var d = it.rdo || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.data || ''))) throw new Error('Data do RDO inválida.');
  var pid = String(d.projetoId || '');
  var ok = appObrasAtivas_().some(function (o) { return o.id === pid; });
  if (!ok) throw new Error('Obra inválida ou encerrada.');
  // As funções do sistema exigem um usuário logado: aqui o "usuário" é o funcionário do app
  // (vale só para esta execução).
  exigirPermissao_ = function () { return { id: 'app:' + s.fid, email: s.nome + ' (app)' }; };
  var fotos = (d.fotos || []).slice(0, 10).map(function (f, k) { return { nome: 'app_' + d.data + '_' + s.nome.split(' ')[0] + '_' + (k + 1) + '.jpg', mimeType: 'image/jpeg', data: String(f).replace(/^data:[^,]+,/, '') }; });
  var mdoNova = (d.maoDeObra || []).map(function (m) { return { funcionarioId: String(m.funcionarioId), entrada1: m.entrada1 || '', saida1: m.saida1 || '', entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; });
  mdoNova.forEach(function (m) { appMarcarEspelho_(m.funcionarioId, d.data); });

  var di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), existente = null;
  for (var i = 1; i < di.length; i++) {
    if (String(di[i][1]) === pid && Utilities.formatDate(new Date(di[i][3]), 'GMT', 'yyyy-MM-dd') === d.data) { existente = di[i]; break; }
  }
  if (!existente) {
    var r = criarDiarioObra('', pid, {
      data: d.data, clima: d.clima || '', efetivo: d.efetivo || '', atividades: d.atividades ? '[' + s.nome + '] ' + d.atividades : '', ocorrencias: d.ocorrencias ? '[' + s.nome + '] ' + d.ocorrencias : '',
      ehFeriado: !!d.ehFeriado, etapas: [], fotos: fotos, maoDeObra: mdoNova
    });
    return 'RDO nº ' + r.numero + ' criado';
  }

  // Já existe RDO dessa obra nesse dia (outro responsável): junta no mesmo RDO.
  var did = String(existente[0]);
  if (diarioObraTemEtapaMedida_(did)) throw new Error('O RDO nº ' + existente[2] + ' desse dia já entrou em medição e não pode receber mais lançamentos. Fale com o escritório.');
  var atual = obterDiarioObra_(pid, did);
  var nomes = obterMapaNomesFuncionarios_();
  var mdo = (atual.maoDeObra || []).map(function (m) { return { funcionarioId: String(m.funcionarioId), entrada1: m.entrada1, saida1: m.saida1, entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; });
  var faixa = function (m) { return m.entrada1 + '–' + m.saida1 + (m.entrada2 ? ' / ' + m.entrada2 + '–' + m.saida2 : ''); };
  var divergencias = [], novos = 0;
  mdoNova.forEach(function (m) {
    var ja = mdo.filter(function (x) { return x.funcionarioId === m.funcionarioId; })[0];
    if (!ja) { mdo.push(m); novos++; return; }
    if (faixa(ja) !== faixa(m)) divergencias.push((nomes[m.funcionarioId] || m.funcionarioId) + ': ' + s.nome + ' lançou ' + faixa(m) + ' (mantido ' + faixa(ja) + ')');
  });
  var junta = function (base, extra) { extra = String(extra || '').trim(); if (!extra) return base || ''; return (base ? base + '\n\n' : '') + '[' + s.nome + '] ' + extra; };
  var ocor = junta(atual.ocorrencias, d.ocorrencias);
  if (divergencias.length) ocor = (ocor ? ocor + '\n\n' : '') + '⚠ Horários divergentes (conferir): ' + divergencias.join('; ');
  // etapas lançadas à mão no RDO existente são preservadas (as automáticas por horas são recalculadas)
  var autos = {};
  listarProjetoEtapasBrutas_(pid).forEach(function (ce) { if (ce.apontarPorHoras) autos[String(ce.id)] = true; });
  var de = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS), setDe = {}, etapas = [];
  for (var e = 1; e < de.length; e++) {
    if (String(de[e][1]) !== did || autos[String(de[e][2])]) continue;
    setDe[String(de[e][0])] = true;
    etapas.push({ deId: String(de[e][0]), projetoEtapaId: String(de[e][2]), descricao: de[e][3], percentualAcumulado: Number(de[e][4]) || 0, itens: [] });
  }
  var itens = obterItensPorDiarioEtapa_(setDe);
  etapas.forEach(function (ea) { ea.itens = (itens[ea.deId] || []).map(function (x) { return { orcamentoItemId: x.orcamentoItemId, quantidade: x.quantidade }; }); });
  editarDiarioObra('', pid, did, {
    data: d.data, clima: atual.clima || d.clima || '', efetivo: mdo.length + ' funcionário(s)',
    atividades: junta(atual.atividades, d.atividades), ocorrencias: ocor,
    ehFeriado: existente[11] === true || existente[11] === 'TRUE' || !!d.ehFeriado, etapas: etapas, fotos: fotos, maoDeObra: mdo
  });
  return 'Juntado ao RDO nº ' + existente[2] + ' (' + novos + ' funcionário(s) novo(s)' + (fotos.length ? ', ' + fotos.length + ' foto(s)' : '') + (divergencias.length ? ', ' + divergencias.length + ' horário(s) divergente(s) para conferir' : '') + ')';
}
function appGravarLocalObra_(s, it) {
  if (!s.gestor) throw new Error('Só gestores podem definir o local da obra.');
  var lat = Number(it.lat), lng = Number(it.lng), raio = Math.max(50, Math.min(5000, Number(it.raio) || APP_RAIO_PADRAO));
  if (!lat || !lng) throw new Error('Localização inválida.');
  appSalvarLocalObra_(String(it.projetoId), lat, lng, raio, s.nome + ' (app)');
  return 'Local da obra salvo (raio ' + raio + ' m)';
}

function appSalvarLocalObra_(pid, lat, lng, raio, quem) {
  var aba = obterPlanilha_().getSheetByName(APP_ABAS.OBRAS), v = aba.getDataRange().getValues(), linha = [pid, lat, lng, raio, quem, new Date()];
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]) === pid) { aba.getRange(i + 1, 1, 1, 6).setValues([linha]); invalidarCacheAba_(APP_ABAS.OBRAS); return; }
  }
  aba.appendRow(linha);
  invalidarCacheAba_(APP_ABAS.OBRAS);
}

// ---------- integração com o espelho de ponto ----------

// Monta as jornadas a partir das batidas do mês e SOBREPÕE o que veio dos RDOs no mesmo dia
// (ponto batido vale mais que o horário digitado no RDO). Jornada noturna que passa da
// meia-noite fica no dia da entrada.
function appSobreporBatidas_(apont, mesAno) {
  var b;
  try { b = obterDadosAba_(APP_ABAS.BATIDAS); } catch (e) { return; }
  var porFunc = {};
  for (var i = 1; i < b.length; i++) {
    var t = new Date(b[i][4]);
    if (isNaN(t)) continue;
    (porFunc[String(b[i][1])] = porFunc[String(b[i][1])] || []).push({ t: t, tipo: String(b[i][3]) });
  }
  Object.keys(porFunc).forEach(function (fid) {
    var lista = porFunc[fid].sort(function (a, c) { return a.t - c.t; }), jornadas = [], atual = null;
    lista.forEach(function (x) {
      if (x.tipo === 'ENTRADA' || !atual || (x.t - atual.ini) > 20 * 3600000) {
        atual = { ini: x.t, marcas: [] };
        jornadas.push(atual);
      }
      atual.marcas.push(x);
      if (x.tipo === 'SAIDA') atual = null;
    });
    jornadas.forEach(function (j) {
      var dia = Utilities.formatDate(j.ini, 'America/Sao_Paulo', 'yyyy-MM-dd');
      if (dia.slice(0, 7) !== mesAno) return;
      var base = new Date(dia + 'T00:00:00-03:00').getTime(), segs = [], aberta = null;
      for (var k = 0; k < j.marcas.length; k += 2) {
        var ini = Math.floor((j.marcas[k].t - base) / 60000);
        if (k + 1 < j.marcas.length) {
          var fim = Math.floor((j.marcas[k + 1].t - base) / 60000);
          if (fim > ini) segs.push([ini, fim]);
        } else aberta = ini; // entrada sem saída ainda: aparece no espelho com saída em branco
      }
      if (!segs.length && aberta == null) return;
      if (!apont[fid]) apont[fid] = {};
      var ant = apont[fid][dia];
      // várias jornadas no mesmo dia: junta os períodos em vez de sobrescrever
      if (!ant || ant.origem !== 'App') ant = { segs: [], feriado: ant ? ant.feriado : false, rdoIds: ant ? (ant.rdoIds || []) : [], origem: 'App' };
      ant.segs = ant.segs.concat(segs).sort(function (x, y) { return x[0] - y[0]; });
      if (aberta != null) ant.aberta = aberta;
      apont[fid][dia] = ant;
    });
  });
}

// ---------- administração (tela do sistema) ----------

function appAdminListar(token) {
  exigirPermissao_(token, 'frequencia', 'ver');
  var f = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), acessos = {}, a = obterDadosAba_(APP_ABAS.ACESSOS);
  for (var i = 1; i < a.length; i++) acessos[String(a[i][0])] = { temPin: !!a[i][1], podeRdo: a[i][3] === true || a[i][3] === 'TRUE', gestor: a[i][4] === true || a[i][4] === 'TRUE', ativo: a[i][5] === true || a[i][5] === 'TRUE', usuarioId: String(a[i][7] || '') };
  var funcs = [];
  for (var j = 1; j < f.length; j++) {
    if (!(f[j][5] === true || f[j][5] === 'TRUE')) continue;
    var ac = acessos[String(f[j][0])] || { temPin: false, podeRdo: false, gestor: false, ativo: false };
    funcs.push({ id: String(f[j][0]), nome: String(f[j][1]), cpf: rhCpf_(f[j][2]), temPin: ac.temPin, podeRdo: ac.podeRdo, gestor: ac.gestor, ativo: ac.ativo, usuarioId: ac.usuarioId || '' });
  }
  funcs.sort(function (x, y) { return x.nome.localeCompare(y.nome); });
  var nomes = {};
  funcs.forEach(function (x) { nomes[x.id] = x.nome; });
  var obras = appObrasAtivas_(), titulos = {};
  obras.forEach(function (o) { titulos[o.id] = (o.cliente ? o.cliente + ' – ' : '') + o.titulo; });
  var b = obterDadosAba_(APP_ABAS.BATIDAS), batidas = [];
  for (var k = b.length - 1; k >= 1 && batidas.length < 150; k--) {
    batidas.push({ nome: nomes[String(b[k][1])] || String(b[k][1]), obra: titulos[String(b[k][2])] || '', tipo: APP_TIPOS_BATIDA[b[k][3]] || b[k][3],
      quando: Utilities.formatDate(new Date(b[k][4]), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'), dist: b[k][8], dentro: b[k][9], lat: b[k][5], lng: b[k][6], prec: b[k][7], fotoId: String(b[k][10] || ''), just: String(b[k][11] || '') });
  }
  var us = obterDadosAba_(CONFIG.ABAS.USUARIOS), usuarios = [];
  for (var k = 1; k < us.length; k++) if (us[k][6] === true || us[k][6] === 'TRUE') usuarios.push({ id: String(us[k][0]), nome: String(us[k][1]), email: String(us[k][2]) });
  return { funcionarios: funcs, obras: obras, batidas: batidas, usuarios: usuarios };
}

function appAdminSalvarAcesso(token, fid, dados) {
  var u = exigirPermissao_(token, 'frequencia', 'editar');
  if (!appFuncionario_(fid)) throw new Error('Funcionário não encontrado.');
  var aba = obterPlanilha_().getSheetByName(APP_ABAS.ACESSOS), ac = appAcesso_(fid), pinGerado = '';
  var hash = ac ? ac.hash : '', salt = ac ? ac.salt : '';
  if (dados.gerarPin || !hash) {
    pinGerado = String(Math.floor(100000 + Math.random() * 900000));
    salt = Utilities.getUuid();
    hash = calcularHash_(pinGerado, salt);
  }
  var linha = [fid, hash, salt, !!dados.podeRdo, !!dados.gestor, dados.ativo !== false, new Date(), dados.usuarioId !== undefined ? String(dados.usuarioId || '') : (ac ? ac.usuarioId : '')];
  if (String(aba.getRange(1, 8).getValue()) !== 'UsuarioID') aba.getRange(1, 8).setValue('UsuarioID');
  if (ac) aba.getRange(ac.linha, 1, 1, 8).setValues([linha]); else aba.appendRow(linha);
  invalidarCacheAba_(APP_ABAS.ACESSOS);
  registrarLog_(u.id, u.email, 'APP_ACESSO', fid + (pinGerado ? ' (novo PIN)' : ''));
  return { sucesso: true, pin: pinGerado };
}

function appAdminSalvarLocalObra(token, pid, lat, lng, raio) {
  var u = exigirPermissao_(token, 'frequencia', 'editar');
  lat = Number(String(lat).replace(',', '.')); lng = Number(String(lng).replace(',', '.'));
  if (!lat || !lng || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('Latitude/longitude inválidas.');
  appSalvarLocalObra_(String(pid), lat, lng, Math.max(50, Math.min(5000, Number(raio) || APP_RAIO_PADRAO)), u.email);
  return { sucesso: true };
}

// ---------- envios recusados pelo servidor (para o escritório ver) ----------
var APP_ERROS_ABA = 'AppErrosEnvio';
var APP_ERROS_COLS = ['UID', 'Tipo', 'FuncionarioID', 'Nome', 'PrimeiraTentativa', 'UltimaTentativa', 'Tentativas', 'Erro', 'Resumo', 'Resolvido'];

function appAbaErros_() {
  var planilha = obterPlanilha_();
  return planilha.getSheetByName(APP_ERROS_ABA) || criarAba_(planilha, APP_ERROS_ABA, APP_ERROS_COLS);
}

function appErrosEnvioMapa_() {
  var aba = obterPlanilha_().getSheetByName(APP_ERROS_ABA), mapa = {};
  if (!aba) return mapa;
  var v = aba.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0]) mapa[String(v[i][0])] = { linha: i + 1, tentativas: Number(v[i][6]) || 1 };
  return mapa;
}

function appResumoEnvio_(it) {
  try {
    if (it.tipo === 'ajuste') {
      var a = it.ajuste || {};
      return 'Ajuste ' + String(a.data || '').split('-').reverse().join('/') + ' · ' + (a.tipo || '') + ' · horários: ' +
        (a.p || []).map(function (x) { return x || '—'; }).join(' ') + ' · motivo: ' + String(a.motivo || '').slice(0, 200);
    }
    if (it.tipo === 'batida') return 'Batida ' + (APP_TIPOS_BATIDA[it.batida && it.batida.tipo || it.tipoBatida] || '') + ' ' + JSON.stringify(it).slice(0, 150);
    return it.tipo + ' ' + JSON.stringify(it).slice(0, 200);
  } catch (e) { return String(it.tipo || ''); }
}

function appRegistrarErroEnvio_(s, it, erro, mapa) {
  var aba = appAbaErros_(), uid = String(it.uid || ''), agora = new Date();
  if (mapa[uid]) {
    var t = mapa[uid].tentativas + 1; mapa[uid].tentativas = t;
    aba.getRange(mapa[uid].linha, 6, 1, 3).setValues([[agora, t, erro]]);
    aba.getRange(mapa[uid].linha, 10).setValue('');
  } else {
    aba.appendRow([uid, String(it.tipo || ''), s.fid, s.nome || '', agora, agora, 1, erro, appResumoEnvio_(it), '']);
    mapa[uid] = { linha: aba.getLastRow(), tentativas: 1 };
  }
}

function appErroEnvioResolvido_(info) {
  appAbaErros_().getRange(info.linha, 10).setValue('Sim (enviado depois)');
}

function appAdminErrosEnvio(token) {
  exigirPermissao_(token, 'frequencia', 'ver');
  var aba = obterPlanilha_().getSheetByName(APP_ERROS_ABA);
  if (!aba) return [];
  var v = aba.getDataRange().getValues(), lista = [], lim = Date.now() - 60 * 86400000;
  for (var i = 1; i < v.length; i++) {
    var ult = v[i][5] ? new Date(v[i][5]).getTime() : 0;
    if (ult < lim) continue;
    lista.push({ uid: String(v[i][0]), tipo: String(v[i][1]), nome: String(v[i][3]), primeira: v[i][4] ? new Date(v[i][4]).getTime() : 0,
      ultima: ult, tentativas: Number(v[i][6]) || 1, erro: String(v[i][7]), resumo: String(v[i][8]), resolvido: String(v[i][9] || '') });
  }
  return lista.sort(function (a, b) { return (a.resolvido ? 1 : 0) - (b.resolvido ? 1 : 0) || b.ultima - a.ultima; });
}

// ---------- solicitações de ajuste de ponto ----------
// Aba AjustesPonto: o funcionário pede pelo app; o escritório aprova/recusa em Frequência → App de Campo.
// Aprovado = grava o dia no espelho como 'Manual' (não é sobrescrito pela geração automática).

var APP_AJUSTES_ABA = 'AjustesPonto';
var APP_AJUSTE_COLS = ['ID', 'FuncionarioID', 'Data', 'Tipo', 'Situacao', 'Entrada1', 'Saida1', 'Entrada2', 'Saida2', 'Entrada3', 'Saida3',
  'Motivo', 'FotoID', 'Status', 'CriadoEm', 'DecididoPor', 'DecididoEm', 'Resposta'];
var APP_AJUSTE_TIPOS = ['Corrigir horário', 'Esqueci de bater o ponto', 'Falta justificada / atestado', 'Outro'];

function appAbaAjustes_() {
  var planilha = obterPlanilha_();
  return planilha.getSheetByName(APP_AJUSTES_ABA) || criarAba_(planilha, APP_AJUSTES_ABA, APP_AJUSTE_COLS);
}

function appAjusteObj_(r) {
  var t = function (v) { return freqHora_(v); };
  return { id: String(r[0]), funcionarioId: String(r[1]), data: freqDataIso_(r[2]), tipo: String(r[3]), situacao: String(r[4] || ''),
    p: [t(r[5]), t(r[6]), t(r[7]), t(r[8]), t(r[9]), t(r[10])], motivo: String(r[11] || ''), fotoId: String(r[12] || ''),
    status: String(r[13] || 'Pendente'), criadoEm: r[14] ? new Date(r[14]).getTime() : 0, decididoPor: String(r[15] || ''),
    decididoEm: r[16] ? new Date(r[16]).getTime() : 0, resposta: String(r[17] || '') };
}

function appGravarAjuste_(s, it) {
  var a = it.ajuste || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.data || ''))) throw new Error('Data inválida.');
  if (a.data.slice(0, 7) < APP_ESPELHO_INICIO) throw new Error('Ajustes de ponto só a partir de 01/11/2026.');
  if (APP_AJUSTE_TIPOS.indexOf(a.tipo) < 0) throw new Error('Tipo de ajuste inválido.');
  if (String(a.motivo || '').trim().length < 5) throw new Error('Explique o motivo do ajuste.');
  var p = (a.p || []).concat(['', '', '', '', '', '']).slice(0, 6).map(function (x) { return freqHora_(x); });
  // períodos incompletos são aceitos (ex.: só a volta do almoço); o escritório completa na aprovação
  var situacao = FREQ_SITUACOES.indexOf(a.situacao) >= 0 ? a.situacao : (p.some(function (x) { return x; }) ? 'Trabalhado' : 'Falta justificada');
  if (situacao === 'Trabalhado' && !p.some(function (x) { return x; })) throw new Error('Informe pelo menos um horário.');
  var fotoId = a.foto ? appSalvarFoto_(a.foto, s.nome + '_ajuste_' + a.data + '.jpg') : '';
  var tx = function (v) { return v ? "'" + v : ''; };
  appAbaAjustes_().appendRow([String(it.uid), s.fid, "'" + a.data, a.tipo, situacao, tx(p[0]), tx(p[1]), tx(p[2]), tx(p[3]), tx(p[4]), tx(p[5]),
    String(a.motivo).trim().slice(0, 500), fotoId, 'Pendente', new Date(), '', '', '']);
  invalidarCacheAba_(APP_AJUSTES_ABA);
  return 'Ajuste de ' + a.data.split('-').reverse().join('/') + ' enviado para aprovação';
}

function appMeusAjustes_(fid) {
  var d;
  try { d = obterDadosAba_(APP_AJUSTES_ABA); } catch (e) { return []; }
  var lim = Date.now() - 90 * 864e5, out = [];
  for (var i = 1; i < d.length; i++) {
    if (String(d[i][1]) !== String(fid)) continue;
    var o = appAjusteObj_(d[i]);
    if (o.criadoEm >= lim) out.push(o);
  }
  return out.sort(function (a, b) { return b.criadoEm - a.criadoEm; });
}

// ---- tela do sistema ----

function appAdminAjustes(token) {
  exigirPermissao_(token, 'frequencia', 'ver');
  var d;
  try { d = obterDadosAba_(APP_AJUSTES_ABA); } catch (e) { return []; }
  var nomes = obterMapaNomesFuncionarios_(), regs = {}, lista = [];
  for (var i = d.length - 1; i >= 1 && lista.length < 100; i--) {
    var o = appAjusteObj_(d[i]);
    if (o.status !== 'Pendente' && Date.now() - o.criadoEm > 30 * 864e5) continue;
    o.nome = nomes[o.funcionarioId] || o.funcionarioId;
    var mes = o.data.slice(0, 7);
    if (!regs[mes]) regs[mes] = freqRegistrosMes_(mes);
    var r = (regs[mes][o.funcionarioId] || {})[o.data] || null;
    o.atual = r ? { situacao: r.situacao, p: [r.entrada1, r.saida1, r.entrada2, r.saida2, r.entrada3, r.saida3].map(function (x) { return x || ''; }), origem: r.origem, ht: r.horasTrabalhadas } : null;
    lista.push(o);
  }
  return lista.sort(function (a, b) { return (a.status === 'Pendente' ? 0 : 1) - (b.status === 'Pendente' ? 0 : 1) || b.criadoEm - a.criadoEm; });
}

function appAdminDecidirAjuste(token, id, aprovar, resposta, horarios) {
  var u = exigirPermissao_(token, 'frequencia', 'editar');
  var aba = appAbaAjustes_(), v = aba.getDataRange().getValues(), linha = -1, o = null;
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === String(id)) { linha = i + 1; o = appAjusteObj_(v[i]); break; }
  if (!o) throw new Error('Solicitação não encontrada.');
  if (o.status !== 'Pendente') throw new Error('Esta solicitação já foi ' + o.status.toLowerCase() + '.');
  if (aprovar) {
    var p = (horarios && horarios.length ? horarios : o.p).map(function (x) { return freqHora_(x); });
    var reg = (freqRegistrosMes_(o.data.slice(0, 7))[o.funcionarioId] || {})[o.data] || {};
    salvarDiaEspelho(token, { funcionarioId: o.funcionarioId, data: o.data, situacao: o.situacao, feriado: !!reg.feriado,
      entrada1: p[0], saida1: p[1], entrada2: p[2], saida2: p[3], entrada3: p[4], saida3: p[5],
      observacao: 'Ajuste aprovado (' + o.tipo + '): ' + o.motivo });
  }
  aba.getRange(linha, 14).setValue(aprovar ? 'Aprovado' : 'Recusado');
  aba.getRange(linha, 16, 1, 3).setValues([[u.email, new Date(), String(resposta || '').slice(0, 300)]]);
  invalidarCacheAba_(APP_AJUSTES_ABA);
  registrarLog_(u.id, u.email, aprovar ? 'APROVAR_AJUSTE_PONTO' : 'RECUSAR_AJUSTE_PONTO', o.funcionarioId + ' ' + o.data);
  return { sucesso: true };
}


// ---------- módulos do sistema no app (orçamentos, requisições, cadastros) ----------
// O funcionário do app é vinculado a um usuário do sistema (AppAcessos.UsuarioID). O app usa
// uma sessão normal desse usuário: valem exatamente as permissões do perfil dele.

var APP_EXIGIR_ORIG = null; // guardada no início de cada chamada (as rotinas do ponto/RDO trocam exigirPermissao_ dentro da execução)

var APP_FUNCOES_SISTEMA = {
  listarOrcamentos: 1, obterOrcamento: 1, listarEtapas: 1, criarEtapa: 1, criarOrcamento: 1, adicionarItemOrcamento: 1,
  editarQuantidadeItemOrcamento: 1, removerItemOrcamento: 1, atualizarStatusOrcamento: 1, gerarPropostas: 1, listarPropostasGeradas: 1,
  listarClientes: 1, criarCliente: 1, consultarCnpj: 1,
  listarItensMaoDeObra: 1, listarItensMaterial: 1, criarItemMaoDeObra: 1, criarItemMaterial: 1,
  listarComposicoes: 1, obterComposicao: 1, criarComposicao: 1, adicionarSubitemComposicao: 1,
  listarProjetosParaSelecao: 1, listarProjetos: 1, atualizarStatusProjeto: 1, listarClientesParaSelecao: 1, listarItensParaSelecao: 1, listarFormasPagamento: 1, listarTiposDespesaReembolso: 1,
  listarRequisicoesCompra: 1, criarRequisicaoCompra: 1, marcarRequisicaoCompraCiente: 1, marcarRequisicaoCompraPaga: 1,
  listarReembolsos: 1, criarReembolso: 1, marcarReembolsoPago: 1,
  atualizarCondicoesOrcamento: 1, editarDadosOrcamento: 1, duplicarOrcamento: 1, excluirOrcamento: 1, editarEtapa: 1, removerEtapa: 1, definirFaturamentoDiretoEtapa: 1,
  definirCustoOverrideItemOrcamento: 1, definirBDIItemOrcamento: 1, obterConfigBDI: 1, salvarConfigBDI: 1,
  converterOrcamentoEmProjeto: 1, verificarProjetoDoOrcamento: 1, editarItemMaoDeObra: 1, editarItemMaterial: 1,
  alternarStatusItemMaoDeObra: 1, alternarStatusItemMaterial: 1, editarComposicao: 1, removerSubitemComposicao: 1,
  obterTabelaHhOrcamento: 1, salvarLinhaHhOrcamento: 1, gerarTabelaHhPdf: 1, obterItensHhOrcamento: 1, salvarItemHhOrcamento: 1,
  removerItemHhOrcamento: 1, atualizarItensHhOrcamento: 1
};

function appUsuarioSistema_(s) {
  if (s && s.sistemaUsuario) return s.sistemaUsuario; // app DNP Gestão (login do sistema)
  var ac = appAcesso_(s.fid);
  if (!ac || !ac.usuarioId) return null;
  var u = obterUsuarioPorId_(ac.usuarioId);
  return u && u.ativo ? u : null;
}

function appTokenSistema_(s) {
  if (APP_EXIGIR_ORIG) exigirPermissao_ = APP_EXIGIR_ORIG;
  if (s && s.tokenSistema) return s.tokenSistema;
  var u = appUsuarioSistema_(s);
  if (!u) throw new Error('Seu acesso não está vinculado a um usuário ativo do sistema. Fale com o escritório.');
  var cache = CacheService.getScriptCache(), k = 'appsys_' + u.id, tok = cache.get(k);
  if (tok && validarSessao(tok).valido) return tok;
  tok = criarSessao_(u.id);
  cache.put(k, tok, 6 * 3600);
  return tok;
}

function appChamarSistema_(s, fn, args) {
  if (!APP_FUNCOES_SISTEMA[fn] && !(s.tokenSistema && gFuncaoLiberada_(fn))) throw new Error('Função não liberada no app: ' + fn);
  var tok = appTokenSistema_(s);
  args = (args || []).slice();
  if (fn === 'criarReembolso' && args[0] && args[0].foto) { // comprovante tirado no celular
    var fotoId = appSalvarFoto_(args[0].foto, 'reembolso_' + s.nome + '_' + (args[0].data || '') + '.jpg');
    args[0].observacoes = (String(args[0].observacoes || '').trim() + '\nComprovante: https://drive.google.com/file/d/' + fotoId + '/view').trim();
    delete args[0].foto;
  }
  var f = globalThis[fn];
  if (typeof f !== 'function') throw new Error('Função inexistente: ' + fn);
  var r = f.apply(null, [tok].concat(args));
  return r === undefined ? null : JSON.parse(JSON.stringify(r));
}

// Orçamento montado no celular (pode ter sido feito sem internet): cliente (existente ou novo),
// título, etapas e itens (do catálogo ou itens novos criados junto).
function appCriarOrcamentoCompleto_(s, o) {
  var tok = appTokenSistema_(s);
  if (!o || !String(o.titulo || '').trim()) throw new Error('Informe o título do orçamento.');
  var clienteId = o.clienteId;
  if (!clienteId && o.novoCliente) clienteId = criarCliente(tok, o.novoCliente).id;
  if (!clienteId) throw new Error('Escolha o cliente.');
  var orc = criarOrcamento(tok, { clienteId: clienteId, titulo: o.titulo });
  var nItens = 0;
  (o.etapas || []).forEach(function (e, ie) {
    if (!String(e.nome || '').trim()) return;
    var et = criarEtapa(tok, orc.id, { nome: e.nome, numero: String(ie + 1) });
    (e.itens || []).forEach(function (it) {
      var ref = it.referenciaId, tipo = it.tipoItem;
      if (!ref && it.novo) { // item novo do catálogo, criado no celular
        var criado = tipo === 'material' ? criarItemMaterial(tok, it.novo) : criarItemMaoDeObra(tok, it.novo);
        ref = criado.id;
      }
      if (!ref || !(Number(it.quantidade) > 0)) return;
      adicionarItemOrcamento(tok, orc.id, { etapaId: et.id, tipoItem: tipo, referenciaId: ref, quantidade: Number(it.quantidade) });
      nItens++;
    });
  });
  if (o.condicoes && (o.condicoes.escopoTexto || o.condicoes.formaPagamento || o.condicoes.prazoExecucao || o.condicoes.validadeProposta || o.condicoes.exclusoes || o.condicoes.escopoTipo === 'manual')) {
    atualizarCondicoesOrcamento(tok, orc.id, { escopoTipo: o.condicoes.escopoTipo === 'manual' ? 'manual' : 'tabela', escopoTexto: o.condicoes.escopoTexto || '', formaPagamento: o.condicoes.formaPagamento || '',
      prazoExecucao: o.condicoes.prazoExecucao || '', validadeProposta: o.condicoes.validadeProposta || '', exclusoes: o.condicoes.exclusoes || '' });
  }
  return 'Orçamento "' + o.titulo + '" criado (' + nItens + ' item(ns))';
}

function appResumoSistema_(fn, args, r) {
  var a = (args && args[0]) || {};
  var nomes = { criarRequisicaoCompra: 'Requisição de compra', criarReembolso: 'Reembolso', criarCliente: 'Cliente', criarItemMaoDeObra: 'Item de mão de obra',
    criarItemMaterial: 'Item de material', criarComposicao: 'Composição', marcarRequisicaoCompraCiente: 'Ciência na requisição',
    marcarRequisicaoCompraPaga: 'Requisição paga', marcarReembolsoPago: 'Reembolso pago', atualizarStatusOrcamento: 'Status do orçamento' };
  return (nomes[fn] || fn) + (r && r.numero ? ' nº ' + r.numero : '') + (a.descricao ? ': ' + a.descricao : (a.nome ? ': ' + a.nome : (a.nomeEmpresa ? ': ' + a.nomeEmpresa : ''))) + ' – ok';
}

function appInfoSistema_(s) {
  var u = appUsuarioSistema_(s);
  if (!u) return { vinculado: false };
  var perms = obterPermissoesPerfil_(u.perfilId);
  return { vinculado: true, usuario: u.nome, permissoes: perms, socio: appEhSocio_(u, perms) };
}

function appCriarComposicao_(s, c) {
  var tok = appTokenSistema_(s);
  var r = criarComposicao(tok, { nome: c.nome, descricao: c.descricao || '', unidade: c.unidade || 'un' });
  (c.itens || []).forEach(function (it) { adicionarSubitemComposicao(tok, r.id, { tipoItem: it.tipoItem, itemId: it.itemId, quantidade: Number(it.quantidade) }); });
  return 'Composição "' + c.nome + '" criada (' + (c.itens || []).length + ' item(ns))';
}


// ---------- inspeções de campo (relatório com fotos, recomendações, materiais, plano de ação) ----------
var APP_INSP_ABA = 'Inspecoes';
var APP_INSP_COLS = ['ID', 'FuncionarioID', 'Responsavel', 'Cliente', 'Local', 'Data', 'Titulo', 'DadosJSON', 'TotalEstimado', 'CriadoEm', 'PdfID', 'AtualizadoEm'];
var APP_INSP_PRIO = ['Alta', 'Média', 'Baixa'];

function appAbaInsp_() {
  var ss = obterPlanilha_();
  return ss.getSheetByName(APP_INSP_ABA) || criarAba_(ss, APP_INSP_ABA, APP_INSP_COLS);
}
function appInspNum_(v) { var n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
function appInspTotais_(d) {
  var vh = appInspNum_(d.valorHora), tot = { materiais: 0, maoObra: 0, geral: 0, horas: 0 };
  (d.itens || []).forEach(function (it) {
    it.totMateriais = (it.materiais || []).reduce(function (a, m) { return a + appInspNum_(m.qtd) * appInspNum_(m.valor); }, 0);
    it.hh = appInspNum_(it.horas) * Math.max(1, appInspNum_(it.pessoas) || 1);
    it.totMaoObra = it.hh * vh;
    it.total = it.totMateriais + it.totMaoObra + appInspNum_(it.outros);
    tot.materiais += it.totMateriais; tot.maoObra += it.totMaoObra; tot.horas += it.hh; tot.geral += it.total;
  });
  return tot;
}

function appGravarInspecao_(s, it) {
  if (!appUsuarioSistema_(s)) throw new Error('Seu acesso não está vinculado a um usuário do sistema.');
  var d = it.insp || {};
  if (!d.id) throw new Error('Inspeção sem identificação.');
  if (!String(d.titulo || '').trim()) throw new Error('Informe o título da inspeção.');
  var aba = appAbaInsp_(), v = aba.getDataRange().getValues(), linha = -1, antigas = [];
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === String(d.id)) { linha = i + 1; try { JSON.parse(v[i][7]).itens.forEach(function (x) { (x.fotos || []).forEach(function (f) { antigas.push(f); }); }); } catch (e) {} break; }
  var usadas = {};
  (d.itens || []).forEach(function (x, ix) {
    x.fotos = (x.fotos || []).map(function (f, k) {
      if (typeof f === 'string' && f.indexOf('data:') === 0) return appSalvarFoto_(f, 'inspecao_' + String(d.titulo).slice(0, 30) + '_' + (ix + 1) + '_' + (k + 1) + '.jpg');
      return f;
    }).filter(String);
    x.fotos.forEach(function (f) { usadas[f] = 1; });
  });
  antigas.forEach(function (f) { if (!usadas[f]) try { DriveApp.getFileById(f).setTrashed(true); } catch (e) {} });
  var tot = appInspTotais_(d);
  d.totais = tot;
  var json = JSON.stringify(d);
  if (json.length > 49000) throw new Error('Inspeção muito grande (textos). Divida em duas.');
  var row = [String(d.id), s.fid, s.nome, String(d.cliente || ''), String(d.local || ''), "'" + String(d.data || ''), String(d.titulo).trim(), json, Math.round(tot.geral * 100) / 100,
    linha > 0 ? v[linha - 1][9] : new Date(), linha > 0 ? v[linha - 1][10] : '', new Date()];
  if (linha > 0) aba.getRange(linha, 1, 1, row.length).setValues([row]); else aba.appendRow(row);
  invalidarCacheAba_(APP_INSP_ABA);
  return 'Inspeção "' + d.titulo + '" salva (' + (d.itens || []).length + ' itens)';
}

function appInspecao_(s, req) {
  if (!appUsuarioSistema_(s)) throw new Error('Seu acesso não está vinculado a um usuário do sistema.');
  var aba = appAbaInsp_(), v = aba.getDataRange().getValues();
  if (req.op === 'listar') {
    var out = [];
    for (var i = v.length - 1; i >= 1 && out.length < 60; i--) {
      out.push({ id: String(v[i][0]), responsavel: String(v[i][2]), cliente: String(v[i][3]), local: String(v[i][4]), data: String(v[i][5]).replace(/^'/, ''), titulo: String(v[i][6]),
        total: Number(v[i][8]) || 0, pdfUrl: v[i][10] ? 'https://drive.google.com/file/d/' + v[i][10] + '/view' : '' });
    }
    return out;
  }
  if (req.op === 'obter') {
    for (var j = 1; j < v.length; j++) if (String(v[j][0]) === String(req.id)) { var d = JSON.parse(v[j][7]); d.status = 'enviada'; return d; }
    throw new Error('Inspeção não encontrada.');
  }
  if (req.op === 'pdf') return appInspecaoPdf_(s, req.id);
  throw new Error('Operação inválida.');
}

function appInspecaoPdf_(s, id) {
  var aba = appAbaInsp_(), v = aba.getDataRange().getValues(), linha = -1, d = null;
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === String(id)) { linha = i + 1; d = JSON.parse(v[i][7]); break; }
  if (!d) throw new Error('Inspeção ainda não chegou ao sistema. Envie e tente de novo.');
  var tot = appInspTotais_(d), brl = function (n) { return 'R$ ' + (Math.round(n * 100) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  var num = function (n) { return String(Math.round(n * 100) / 100).replace('.', ','); };
  var dataBr = String(d.data || '').split('-').reverse().join('/');
  var e = []; try { e = obterDadosAba_(CONFIG.ABAS.EMPRESA)[1] || []; } catch (x) {}
  var emp = { razaoSocial: e[1] || '', nomeFantasia: e[2] || 'DNP', cnpj: e[3] || '', crea: e[4] || '', endereco: e[6] || '', cidade: e[7] || '', estado: e[8] || '', email: e[9] || '', site: e[10] || '', telefone: e[11] || '' };
  var laranja = '#F07C00', escuro = '#0E1A2E', cinza = '#5B6573', H1 = DocumentApp.ParagraphHeading.HEADING1, H2 = DocumentApp.ParagraphHeading.HEADING2;
  var numero = 'INSP-' + String(d.data || '').replace(/-/g, '').slice(0, 6) + '-' + String(d.id).replace(/-/g, '').slice(0, 6).toUpperCase();

  // documento com o timbrado da DNP (logo no cabeçalho + rodapé), o mesmo das propostas
  var doc, timbrado = true;
  try { doc = criarDocumentoComLetterhead_('tmp-inspecao-' + Utilities.getUuid(), emp); } catch (x) { timbrado = false; doc = DocumentApp.create('tmp-inspecao-' + Utilities.getUuid()); }
  var body = doc.getBody();
  if (!timbrado) body.setMarginTop(40).setMarginBottom(40).setMarginLeft(45).setMarginRight(45);
  var largura = body.getPageWidth() - body.getMarginLeft() - body.getMarginRight();
  var altura = body.getPageHeight() - body.getMarginTop() - body.getMarginBottom();

  // marca d'água da DNP centralizada em cada página (proporção original da imagem)
  var marca = null;
  try { marca = obterBlobMarcaDaguaEpi_(); } catch (x) {}
  var marcaDagua = function (par) {
    if (!marca) return;
    try {
      var b = marca.getBytes(), w0 = ((b[16] & 255) << 24) | ((b[17] & 255) << 16) | ((b[18] & 255) << 8) | (b[19] & 255), h0 = ((b[20] & 255) << 24) | ((b[21] & 255) << 16) | ((b[22] & 255) << 8) | (b[23] & 255);
      var w = largura * 0.85, h = w0 > 0 ? w * h0 / w0 : w;
      if (h > altura * 0.8) { h = altura * 0.8; w = h0 > 0 ? h * w0 / h0 : h; }
      var img = par.addPositionedImage(marca);
      img.setLayout(DocumentApp.PositionedLayout.ABOVE_TEXT).setWidth(Math.round(w)).setHeight(Math.round(h)).setLeftOffset(Math.round((largura - w) / 2)).setTopOffset(Math.round(altura * 0.22));
    } catch (x) {}
  };
  var titulo = function (txt, nivel, cor) { var p = body.appendParagraph(txt); p.setHeading(nivel); p.editAsText().setForegroundColor(cor || escuro).setBold(true).setFontSize(nivel === H1 ? 15 : 12); p.setSpacingBefore(12).setSpacingAfter(6); return p; };
  var faixa = function (txt) { // título de seção com faixa laranja
    var t = body.appendTable([[txt]]); t.setBorderWidth(0);
    var c = t.getCell(0, 0); c.setBackgroundColor(escuro).setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(8);
    c.editAsText().setForegroundColor('#FFFFFF').setBold(true).setItalic(false).setFontSize(11);
    body.appendParagraph('').setSpacingAfter(0);
    return t;
  };
  var corpoNormal = function (t) { for (var r = 1; r < t.getNumRows(); r++) t.getRow(r).editAsText().setBold(false).setItalic(false); return t; };
  var tabelaInfo = function (linhas) {
    var t = body.appendTable(linhas); t.setBorderColor('#D5DAE1').setBorderWidth(0.5);
    for (var r = 0; r < t.getNumRows(); r++) {
      var a = t.getCell(r, 0); a.setWidth(150).setBackgroundColor('#F3F5F8'); a.editAsText().setBold(true).setFontSize(9).setForegroundColor(cinza);
      t.getCell(r, 1).editAsText().setFontSize(10).setForegroundColor(escuro);
      for (var c2 = 0; c2 < 2; c2++) t.getCell(r, c2).setPaddingTop(3).setPaddingBottom(3);
    }
    return t;
  };

  // ---------- capa ----------
  var p0 = body.getNumChildren() ? body.getChild(0).asParagraph() : body.appendParagraph('');
  p0.setText('RELATÓRIO DE INSPEÇÃO TÉCNICA'); p0.setHeading(H1); p0.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  p0.editAsText().setForegroundColor(escuro).setBold(true).setFontSize(20);
  marcaDagua(p0);
  var pt = body.appendParagraph(String(d.titulo)); pt.editAsText().setFontSize(13).setForegroundColor(laranja).setBold(true);
  body.appendParagraph(numero + '   ·   Emitido em ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy')).editAsText().setFontSize(9).setForegroundColor(cinza).setBold(false);
  body.appendParagraph('');
  faixa('IDENTIFICAÇÃO');
  tabelaInfo([['Cliente', String(d.cliente || '—')], ['Local / unidade', String(d.local || '—')], ['Data da inspeção', dataBr || '—'],
    ['Responsável pela inspeção', String(d.responsavel || s.nome || '—') + (d.cargo ? ' — ' + d.cargo : '') + (d.registro ? ' (' + d.registro + ')' : '')],
    ['Empresa executora', (emp.razaoSocial || emp.nomeFantasia) + (emp.cnpj ? ' — CNPJ ' + emp.cnpj : '')]]);
  if (d.objetivo) { body.appendParagraph(''); faixa('OBJETIVO'); body.appendParagraph(String(d.objetivo)).editAsText().setFontSize(10).setForegroundColor(escuro).setBold(false); }

  body.appendParagraph(''); faixa('RESUMO EXECUTIVO');
  var cont = {}; (d.itens || []).forEach(function (it) { var pr = it.prioridade || '—'; cont[pr] = (cont[pr] || 0) + 1; });
  var resumoTxt = (d.itens || []).length + ' item(ns) inspecionado(s)' + APP_INSP_PRIO.filter(function (pr) { return cont[pr]; }).map(function (pr) { return ' · ' + cont[pr] + ' de prioridade ' + pr.toLowerCase(); }).join('') + '. Investimento total estimado: ' + brl(tot.geral) + ' (' + num(tot.horas) + ' HH de mão de obra).';
  body.appendParagraph(resumoTxt).editAsText().setFontSize(10).setForegroundColor(escuro).setBold(false);
  var res = [['#', 'Equipamento / item', 'Prioridade', 'HH', 'Valor estimado']];
  (d.itens || []).forEach(function (it, k) { res.push([String(k + 1), String(it.equipamento || ''), String(it.prioridade || ''), num(it.hh), brl(it.total)]); });
  res.push(['', 'TOTAL', '', num(tot.horas), brl(tot.geral)]);
  var tr = body.appendTable(res); appInspEstiloTabela_(tr, true); corpoNormal(tr); tr.getRow(tr.getNumRows() - 1).editAsText().setBold(true);

  // ---------- itens ----------
  (d.itens || []).forEach(function (it, k) {
    body.appendPageBreak();
    var ph = body.appendParagraph('ITEM ' + (k + 1) + ' — ' + String(it.equipamento || 'Item').toUpperCase());
    ph.setHeading(H2); ph.editAsText().setForegroundColor(escuro).setBold(true).setFontSize(13);
    marcaDagua(ph);
    var sub = [it.tag ? 'Tag / localização: ' + it.tag : '', it.prioridade ? 'Prioridade: ' + it.prioridade + (it.prazo ? ' (' + it.prazo + ')' : '') : ''].filter(String).join('   ·   ');
    if (sub) body.appendParagraph(sub).editAsText().setFontSize(9).setForegroundColor(laranja).setBold(true);
    var fotos = (it.fotos || []).slice(0, 6);
    for (var f = 0; f < fotos.length; f += 2) {
      var tf = body.appendTable([['', '']]); tf.setBorderWidth(0);
      [0, 1].forEach(function (c) {
        var fid = fotos[f + c], cel = tf.getCell(0, c); cel.setPaddingLeft(2).setPaddingRight(2);
        if (!fid) return;
        try {
          var pc = cel.getChild(0).asParagraph(); pc.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
          var img = pc.appendInlineImage(DriveApp.getFileById(fid).getBlob());
          var w = img.getWidth(), h = img.getHeight(), maxW = largura / 2 - 12, maxH = 200, fat = Math.min(maxW / w, maxH / h, 1);
          img.setWidth(Math.round(w * fat)).setHeight(Math.round(h * fat));
          cel.appendParagraph('Foto ' + (f + c + 1)).setAlignment(DocumentApp.HorizontalAlignment.CENTER).editAsText().setFontSize(8).setForegroundColor(cinza).setItalic(true);
        } catch (x) {}
      });
    }
    var campo = function (rot, txt) {
      if (!txt) return;
      var q = body.appendParagraph(''); q.setSpacingBefore(6);
      q.appendText(rot.toUpperCase() + '\n').setBold(true).setFontSize(9).setForegroundColor(laranja);
      q.appendText(String(txt)).setBold(false).setFontSize(10).setForegroundColor(escuro);
    };
    campo('Situação encontrada', it.situacao);
    campo('Recomendação', it.recomendacao);
    campo('Tempo estimado', num(appInspNum_(it.horas)) + ' h × ' + Math.max(1, appInspNum_(it.pessoas) || 1) + ' profissional(is) = ' + num(it.hh) + ' HH');
    var mats = (it.materiais || []).filter(function (m) { return String(m.desc || '').trim(); });
    if (mats.length) {
      body.appendParagraph('MATERIAIS / RECURSOS').editAsText().setBold(true).setFontSize(9).setForegroundColor(laranja);
      var t = [['Material', 'Qtd', 'Un', 'Valor unit.', 'Total']];
      mats.forEach(function (m) { t.push([String(m.desc), num(appInspNum_(m.qtd)), String(m.un || ''), brl(appInspNum_(m.valor)), brl(appInspNum_(m.qtd) * appInspNum_(m.valor))]); });
      var tm = body.appendTable(t); appInspEstiloTabela_(tm, true); corpoNormal(tm);
    }
    body.appendParagraph('').setSpacingAfter(0);
    var tv = tabelaInfo([['Materiais', brl(it.totMateriais)], ['Mão de obra (' + num(it.hh) + ' HH × ' + brl(appInspNum_(d.valorHora)) + ')', brl(it.totMaoObra)]]
      .concat(appInspNum_(it.outros) ? [['Outros', brl(appInspNum_(it.outros))]] : []).concat([['TOTAL ESTIMADO DO ITEM', brl(it.total)]]));
    tv.getRow(tv.getNumRows() - 1).editAsText().setBold(true).setForegroundColor(escuro);
  });

  // ---------- plano de ação ----------
  body.appendPageBreak();
  var pp = body.appendParagraph('PLANO DE AÇÃO'); pp.setHeading(H1); pp.editAsText().setForegroundColor(escuro).setBold(true).setFontSize(15);
  marcaDagua(pp);
  var plano = [['Prioridade', 'Prazo', 'Item', 'Ação recomendada', 'Valor']], subt = {};
  APP_INSP_PRIO.concat(['']).forEach(function (pr) {
    (d.itens || []).forEach(function (it, k) {
      var ip = APP_INSP_PRIO.indexOf(it.prioridade) >= 0 ? it.prioridade : '';
      if (ip !== pr) return;
      plano.push([pr || '—', String(it.prazo || ''), (k + 1) + '. ' + String(it.equipamento || ''), String(it.recomendacao || ''), brl(it.total)]);
      subt[pr] = (subt[pr] || 0) + it.total;
    });
  });
  var tpl = body.appendTable(plano); appInspEstiloTabela_(tpl, true); corpoNormal(tpl);
  [62, 62, 105, largura - 62 - 62 - 105 - 78, 78].forEach(function (w, ix) { try { tpl.setColumnWidth(ix, w); } catch (x) {} });
  body.appendParagraph(''); faixa('VALORES ESTIMADOS');
  var tt = [];
  APP_INSP_PRIO.forEach(function (pr) { if (subt[pr]) tt.push(['Prioridade ' + pr, brl(subt[pr])]); });
  tt.push(['Materiais (total)', brl(tot.materiais)], ['Mão de obra (total ' + num(tot.horas) + ' HH)', brl(tot.maoObra)], ['TOTAL GERAL ESTIMADO', brl(tot.geral)]);
  var tg = tabelaInfo(tt); tg.getRow(tg.getNumRows() - 1).editAsText().setBold(true).setForegroundColor(laranja).setFontSize(11);
  if (d.consideracoes) { body.appendParagraph(''); faixa('CONSIDERAÇÕES FINAIS'); body.appendParagraph(String(d.consideracoes)).editAsText().setFontSize(10).setForegroundColor(escuro).setBold(false); }
  body.appendParagraph('Valores estimados com base em pesquisa de mercado na data da inspeção, sujeitos a confirmação em proposta comercial.').editAsText().setItalic(true).setFontSize(8).setForegroundColor('#777777').setBold(false);

  // ---------- responsável pela inspeção / ciência do cliente ----------
  body.appendParagraph(''); faixa('RESPONSÁVEL PELA INSPEÇÃO');
  var nomeResp = String(d.responsavel || s.nome || '');
  var ass = body.appendTable([
    ['\n\n_______________________________________\n' + nomeResp + (d.cargo ? '\n' + d.cargo : '') + (d.registro ? '\n' + d.registro : '') + '\nResponsável pela inspeção — ' + (emp.nomeFantasia || 'DNP'),
     '\n\n_______________________________________\nNome:\nCargo:\nCiente pelo cliente — ' + String(d.cliente || '')],
    ['Data: ____/____/________', 'Data: ____/____/________']]);
  ass.setBorderWidth(0);
  for (var r = 0; r < 2; r++) for (var c = 0; c < 2; c++) { var ce = ass.getCell(r, c); ce.editAsText().setFontSize(9).setForegroundColor(escuro).setItalic(false).setBold(false); for (var q2 = 0; q2 < ce.getNumChildren(); q2++) try { ce.getChild(q2).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER); } catch (x) {} }
  try { body.editAsText().setFontFamily('Arial'); } catch (x) {}
  doc.saveAndClose();

  var pasta = appPastaFotos_(), it2 = pasta.getFoldersByName('Relatorios de inspecao'), destino = it2.hasNext() ? it2.next() : pasta.createFolder('Relatorios de inspecao');
  var nome = 'Inspeção - ' + String(d.titulo).replace(/[\\/:*?"<>|]/g, '-') + ' - ' + (dataBr || '').replace(/\//g, '-') + '.pdf';
  var pdf = destino.createFile(DriveApp.getFileById(doc.getId()).getAs('application/pdf')).setName(nome);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  try { pdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (x) {}
  if (v[linha - 1][10]) try { DriveApp.getFileById(v[linha - 1][10]).setTrashed(true); } catch (x) {}
  aba.getRange(linha, 11).setValue(pdf.getId());
  invalidarCacheAba_(APP_INSP_ABA);
  return { url: 'https://drive.google.com/file/d/' + pdf.getId() + '/view', nome: nome };
}

function appInspEstiloTabela_(t, cabecalho) {
  t.setBorderColor('#D5DAE1');
  for (var r = 0; r < t.getNumRows(); r++) {
    var row = t.getRow(r);
    for (var c = 0; c < row.getNumCells(); c++) {
      var cell = row.getCell(c); cell.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(5).setPaddingRight(5);
      cell.editAsText().setFontSize(9.5);
      if (cabecalho && r === 0) cell.setBackgroundColor('#0E1A2E').editAsText().setForegroundColor('#FFFFFF').setBold(true);
    }
  }
}


// ---------- Inspeções no sistema web (lista e PDF) ----------
function inspListarSistema(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  var v = appAbaInsp_().getDataRange().getValues(), out = [], tz = Session.getScriptTimeZone();
  for (var i = 1; i < v.length; i++) {
    if (!v[i][0]) continue;
    var d = {}; try { d = JSON.parse(v[i][7] || '{}'); } catch (e) {}
    var tot = appInspTotais_(d), data = d.data || (v[i][5] instanceof Date ? Utilities.formatDate(v[i][5], tz, 'yyyy-MM-dd') : String(v[i][5] || ''));
    out.push({
      id: String(v[i][0]), responsavel: String(d.responsavel || v[i][2] || ''), cliente: String(d.cliente || v[i][3] || ''),
      local: String(d.local || v[i][4] || ''), data: data, titulo: String(d.titulo || v[i][6] || ''),
      total: tot.geral || Number(v[i][8]) || 0, pdfId: String(v[i][10] || ''), qtdItens: (d.itens || []).length,
      itens: (d.itens || []).map(function (it) { return { equipamento: String(it.equipamento || ''), prioridade: String(it.prioridade || ''), recomendacao: String(it.recomendacao || ''), hh: Math.round((it.hh || 0) * 100) / 100, total: it.total || 0 }; })
    });
  }
  out.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
  return out;
}

function inspGerarPdfSistema(token, id) {
  var u = exigirPermissao_(token, 'orcamentos', 'ver');
  return appInspecaoPdf_({ nome: u.nome }, id);
}

// ---------- sistema completo pelo celular (só sócios) ----------
var APP_URL_SISTEMA = 'https://script.google.com/macros/s/AKfycbwlOXiIzS4mSxtW_xriuBU3rhlDIqp4fPvYOD7_o82ctZgL4AIuUVuXfIokqmQ67DiJ/exec';
function appNomeTokens_(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(function (x) { return x.length > 2; }); }
// sócio = tem acesso ao módulo Sócios ou o nome bate com um sócio ativo (primeiro nome; e último, se cadastrado)
function appEhSocio_(u, perms) {
  if (!u) return false;
  if (perms && perms.socios && perms.socios.ver) return true;
  try {
    var d = obterDadosAba_(CONFIG.ABAS.SOCIOS), nu = appNomeTokens_(u.nome);
    if (!nu.length) return false;
    for (var i = 1; i < d.length; i++) {
      if (d[i][4] === false || String(d[i][4]).toUpperCase() === 'FALSE') continue;
      var ns = appNomeTokens_(d[i][1]);
      if (ns.length && ns[0] === nu[0] && (ns.length === 1 || ns[ns.length - 1] === nu[nu.length - 1])) return true; // sócio cadastrado só com o primeiro nome
    }
  } catch (e) {}
  return false;
}
function appLinkSistema_(s) {
  if (APP_EXIGIR_ORIG) exigirPermissao_ = APP_EXIGIR_ORIG;
  var u = appUsuarioSistema_(s);
  if (!u || (!s.tokenSistema && !appEhSocio_(u, obterPermissoesPerfil_(u.perfilId)))) throw new Error('O sistema completo pelo celular é liberado só para sócios.');
  var tok = criarSessao_(u.id), cod = Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('applink_' + cod, tok, 180); // código de uso único, vale 3 minutos
  return { url: APP_URL_SISTEMA + '?c=' + cod };
}
// chamado pela página do sistema: troca o código pelo acesso (uma vez só)
function trocarCodigoLink(cod) {
  var c = CacheService.getScriptCache(), k = 'applink_' + String(cod || '').replace(/[^a-f0-9]/g, ''), tok = c.get(k);
  if (!tok) return { valido: false };
  c.remove(k);
  var r = validarSessao(tok);
  return r && r.valido ? { valido: true, token: tok, usuario: r.usuario } : { valido: false };
}

// ================== APP DNP GESTÃO (sócios e gestores, login do sistema) ==================
// O app de gestão usa as mesmas rotas do app de campo, mas com a sessão do Sistema de Gestão.
function gLogin_(email, senha) {
  if (APP_EXIGIR_ORIG) exigirPermissao_ = APP_EXIGIR_ORIG;
  var r = login(String(email || '').trim(), String(senha || ''));
  if (!r || !r.sucesso) throw new Error((r && r.mensagem) || 'E-mail ou senha incorretos.');
  return { token: r.token, usuario: { nome: r.usuario.nome, email: r.usuario.email } };
}
function gSessaoSistema_(tok) {
  if (APP_EXIGIR_ORIG) exigirPermissao_ = APP_EXIGIR_ORIG;
  var r; try { r = validarSessao(tok); } catch (e) { return null; }
  if (!r || !r.valido || !r.usuario) return null;
  var u = obterUsuarioPorId_(r.usuario.id);
  if (!u || !u.ativo) return null;
  return { fid: '', nome: u.nome, podeRdo: false, gestor: true, token: tok, sistemaUsuario: u, tokenSistema: tok };
}
var G_BLOQUEADAS = { doGet: 1, doPost: 1, include: 1, login: 1 };
// qualquer função pública do sistema que recebe a sessão como 1º parâmetro (as permissões são checadas dentro dela)
function gFuncaoLiberada_(fn) {
  fn = String(fn || '');
  if (!/^[a-zA-Z]\w*$/.test(fn) || /_$/.test(fn) || G_BLOQUEADAS[fn] || /^(zz|migrar|setup|importar|semear|instalar|configurar|limpar|reprocessar)/i.test(fn)) return false;
  var f = globalThis[fn];
  return typeof f === 'function' && /^function\s+\w+\s*\(\s*token\s*[,)]/.test(String(f));
}

// catálogo das funções do sistema para o app montar as telas (nome, parâmetros e campos usados em "dados")
function gMeta_() {
  var c = CacheService.getScriptCache(), k = 'gmeta_v1', t = c.get(k);
  if (t) return JSON.parse(t);
  var out = [];
  Object.getOwnPropertyNames(globalThis).forEach(function (n) {
    if (!gFuncaoLiberada_(n)) return;
    var src = String(globalThis[n]), m = src.match(/^function\s+\w+\s*\(([^)]*)\)/);
    var ps = m ? m[1].split(',').map(function (x) { return x.trim(); }).filter(String) : [];
    var cs = {};
    ps.slice(1).forEach(function (p) {
      var re = new RegExp('\\b' + p + '\\.(\\w+)', 'g'), x, set = {};
      while ((x = re.exec(src))) set[x[1]] = 1;
      var l = Object.keys(set).filter(function (f) { return !/^(length|hasOwnProperty|forEach|map|filter|push|indexOf|trim|toString)$/.test(f); });
      if (l.length) cs[p] = l;
    });
    out.push({ n: n, p: ps.slice(1), c: cs });
  });
  try { c.put(k, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}


// ===== Fluxo de caixa (calendário do app DNP Gestão) =====
function obterSaldoCaixa(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var p = PropertiesService.getScriptProperties();
  return { valor: Number(p.getProperty('FLUXO_SALDO') || 0), data: p.getProperty('FLUXO_SALDO_DATA') || '', informadoPor: p.getProperty('FLUXO_SALDO_USUARIO') || '', inicio: p.getProperty('FLUXO_INICIO') || '', linhaInicio: Number(p.getProperty('FLUXO_LINHA_INICIO') || 0), auto: p.getProperty('FLUXO_AUTO') === 'sim', definido: p.getProperty('FLUXO_SALDO_DATA') ? true : false };
}
function salvarSaldoCaixa(token, valor, data) {
  var usuario = exigirPermissao_(token, 'financeiro', 'editar');
  if (isNaN(Number(valor))) throw new Error('Informe um valor válido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) throw new Error('Informe a data do saldo.');
  var p = PropertiesService.getScriptProperties();
  p.setProperties({ FLUXO_SALDO: String(Number(valor)), FLUXO_SALDO_DATA: String(data), FLUXO_SALDO_USUARIO: (usuario && (usuario.nome || usuario.email)) || '' });
  return { sucesso: true };
}
function alterarVencimentoLancamento(token, lancamentoId, novaData) {
  exigirPermissao_(token, 'financeiro', 'editar');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(novaData || ''))) throw new Error('Informe a nova data.');
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      aba.getRange(i + 1, 8).setValue(new Date(novaData));
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

function salvarConfigFluxo(token, inicio, auto, manterLinha) {
  exigirPermissao_(token, 'financeiro', 'editar');
  if (inicio && !/^\d{4}-\d{2}-\d{2}$/.test(String(inicio))) throw new Error('Data de início inválida.');
  var p = PropertiesService.getScriptProperties();
  p.setProperties({ FLUXO_INICIO: inicio ? String(inicio) : '', FLUXO_AUTO: auto ? 'sim' : 'nao' });
  if (!manterLinha) p.deleteProperty('FLUXO_LINHA_INICIO');
  return { sucesso: true };
}

var APP_GESTAO_URL = 'https://dnpmanutencao.github.io/Dnpmanutencao/gestao/';
function gerarLinkFluxo(token) {
  var usuario = exigirPermissao_(token, 'financeiro', 'ver');
  var cod = Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('appcod_' + cod, JSON.stringify({ token: token, nome: (usuario && usuario.nome) || '', email: (usuario && usuario.email) || '' }), 120);
  return { url: APP_GESTAO_URL + '#c=' + cod + '&ir=fluxo' };
}

// Começa o fluxo do zero: ignora tudo que já existe na planilha; vale a partir do próximo lançamento
function zerarFluxoAgora(token) {
  exigirPermissao_(token, 'financeiro', 'editar');
  return zerarFluxo_();
}
function zerarFluxo_() {
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var p = PropertiesService.getScriptProperties();
  p.setProperties({ FLUXO_LINHA_INICIO: String(aba.getLastRow()), FLUXO_INICIO: '', FLUXO_AUTO: 'nao' });
  p.deleteProperty('FLUXO_SALDO'); p.deleteProperty('FLUXO_SALDO_DATA');
  return { sucesso: true, linha: aba.getLastRow() };
}
function zzZerarFluxo() { Logger.log(fxTodos_().length + ' itens no FluxoCaixa'); }


// ===================== FLUXO DE CAIXA (novo, manual, só sócios) =====================
// Aba própria "FluxoCaixa": não usa os lançamentos antigos do sistema (que viram histórico).
var FX_ABA = 'FluxoCaixa';
var FX_COLS = ['id', 'tipo', 'valor', 'descricao', 'categoria', 'projetoId', 'nomeObra', 'fornecedorCliente', 'formaPagamento', 'status', 'dataVencimento', 'dataPagamento', 'origemTipo', 'origemId', 'comprovanteUrl', 'criadoEm', 'criadoPor', 'atualizadoEm', 'dadosPagamento', 'obs', 'funcionarioId', 'funcionarioNome'];
// dadosPagamento: JSON com o que o financeiro precisa para pagar {metodo, chave, favorecido, documento, obs}
function fxSocio_(token) {
  var s = validarSessao(token);
  if (!s || !s.valido) throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  if (!appEhSocio_(s.usuario, s.usuario.permissoes)) throw new Error('O fluxo de caixa é só para os sócios.');
  return s.usuario;
}
function fxAba_() {
  var pl = obterPlanilha_(), aba = pl.getSheetByName(FX_ABA);
  if (!aba) { aba = pl.insertSheet(FX_ABA); aba.getRange(1, 1, 1, FX_COLS.length).setValues([FX_COLS]).setFontWeight('bold'); aba.setFrozenRows(1); }
  else if (aba.getLastColumn() < FX_COLS.length) aba.getRange(1, 1, 1, FX_COLS.length).setValues([FX_COLS]).setFontWeight('bold');
  return aba;
}
function fxData_(v) { if (!v) return ''; if (v instanceof Date) return Utilities.formatDate(v, 'GMT', 'yyyy-MM-dd'); return String(v).slice(0, 10); }
function fxLinhaParaObj_(r) { var o = {}; FX_COLS.forEach(function (c, i) { o[c] = r[i]; }); o.valor = Number(o.valor) || 0; ['dataVencimento', 'dataPagamento'].forEach(function (k) { o[k] = fxData_(o[k]); }); o.criadoEm = o.criadoEm instanceof Date ? o.criadoEm.toISOString() : String(o.criadoEm || ''); o.atualizadoEm = ''; try { o.dadosPagamento = o.dadosPagamento ? JSON.parse(o.dadosPagamento) : null; } catch (e) { o.dadosPagamento = null; } return o; }
function fxTodos_() { var aba = fxAba_(), v = aba.getDataRange().getValues(), out = []; for (var i = 1; i < v.length; i++) if (v[i][0]) out.push(fxLinhaParaObj_(v[i])); return out; }
function fxAcharLinha_(aba, id) { var ids = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), 1).getValues(); for (var i = 1; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 1; throw new Error('Lançamento não encontrado.'); }
function fxSet_(aba, linha, campos) { Object.keys(campos).forEach(function (k) { var c = FX_COLS.indexOf(k); if (c >= 0) aba.getRange(linha, c + 1).setValue(campos[k]); }); aba.getRange(linha, FX_COLS.indexOf('atualizadoEm') + 1).setValue(new Date()); }
function fxNomeObra_(projetoId) { if (!projetoId) return ''; try { var m = obterMapaProjetos_(); return (m[projetoId] && m[projetoId].titulo) || ''; } catch (e) { return ''; } }

function fxListar(token) {
  fxSocio_(token);
  var p = PropertiesService.getScriptProperties();
  return { itens: fxTodos_(), saldo: { valor: Number(p.getProperty('FX_SALDO') || 0), data: p.getProperty('FX_SALDO_DATA') || '', definido: !!p.getProperty('FX_SALDO_DATA') } };
}
function fxSalvarSaldo(token, valor, data) {
  fxSocio_(token);
  if (isNaN(Number(valor))) throw new Error('Informe um valor válido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) throw new Error('Informe a data do saldo.');
  PropertiesService.getScriptProperties().setProperties({ FX_SALDO: String(Number(valor)), FX_SALDO_DATA: String(data) });
  return { sucesso: true };
}
// dados: {id?, tipo, valor, descricao, categoria, projetoId, fornecedorCliente, formaPagamento, status('Pago'|'A pagar'|'Previsto'), dataVencimento, dataPagamento, parcelas}
function fxSalvar(token, dados) {
  var u = fxSocio_(token), aba = fxAba_();
  if (!dados || !(Number(dados.valor) > 0)) throw new Error('Informe o valor.');
  if (!String(dados.descricao || '').trim()) throw new Error('Informe a descrição.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dados.dataVencimento || ''))) throw new Error('Informe a data.');
  var tipo = dados.tipo === 'Entrada' ? 'Entrada' : 'Saida', st = ['Pago', 'A pagar', 'Previsto'].indexOf(dados.status) >= 0 ? dados.status : 'A pagar';
  var base = { tipo: tipo, descricao: String(dados.descricao).trim(), categoria: dados.categoria || 'Outro', projetoId: dados.projetoId || '', nomeObra: fxNomeObra_(dados.projetoId), fornecedorCliente: dados.fornecedorCliente || '', formaPagamento: dados.formaPagamento || '' };
  if (dados.id) {
    var ln = fxAcharLinha_(aba, dados.id);
    base.valor = Number(dados.valor); base.dataVencimento = new Date(dados.dataVencimento);
    fxSet_(aba, ln, base); return { sucesso: true, id: dados.id };
  }
  var n = Math.max(1, Math.min(60, Math.round(Number(dados.parcelas) || 1))), total = Math.round(Number(dados.valor) * 100), linhas = [], ids = [];
  for (var k = 0; k < n; k++) {
    var cent = Math.floor(total / n) + (k < total % n ? 1 : 0), d = new Date(dados.dataVencimento + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + k);
    var id = Utilities.getUuid(); ids.push(id);
    var pago = st === 'Pago' && n === 1;
    linhas.push([id, tipo, cent / 100, base.descricao + (n > 1 ? ' (' + (k + 1) + '/' + n + ')' : ''), base.categoria, base.projetoId, base.nomeObra, base.fornecedorCliente, base.formaPagamento, pago ? 'Pago' : (st === 'Pago' ? 'A pagar' : st), new Date(Utilities.formatDate(d, 'GMT', 'yyyy-MM-dd')), pago ? new Date(dados.dataPagamento || dados.dataVencimento) : '', dados.origemTipo || 'Manual', dados.origemId || '', '', new Date(), (u && (u.nome || u.email)) || '', new Date(), '']);
  }
  linhas.forEach(function (r) { while (r.length < FX_COLS.length) r.push(''); });
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, FX_COLS.length).setValues(linhas);
  return { sucesso: true, id: ids[0], ids: ids };
}
// Grava forma de pagamento e chave PIX / dados bancários de vários lançamentos (relatório para o financeiro).
// lista: [{id, metodo, chave, favorecido, documento, obs}]
function fxSalvarPagamentos(token, lista) {
  fxSocio_(token);
  if (!Array.isArray(lista) || !lista.length) throw new Error('Escolha ao menos uma conta.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = fxAba_(), t = function (v) { return String(v == null ? '' : v).trim().slice(0, 500); };
    lista.forEach(function (x) {
      var d = { metodo: t(x.metodo), chave: t(x.chave), favorecido: t(x.favorecido), documento: t(x.documento), obs: t(x.obs) };
      var campos = { dadosPagamento: JSON.stringify(d) };
      if (d.metodo) campos.formaPagamento = d.metodo;
      fxSet_(aba, fxAcharLinha_(aba, x.id), campos);
    });
    return { sucesso: true, total: lista.length };
  } finally { lock.releaseLock(); }
}
function fxBaixar(token, id, data) {
  fxSocio_(token); var aba = fxAba_(), ln = fxAcharLinha_(aba, id), o = fxLinhaParaObj_(aba.getRange(ln, 1, 1, FX_COLS.length).getValues()[0]);
  var dt = /^\d{4}-\d{2}-\d{2}$/.test(String(data || '')) ? data : Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  fxSet_(aba, ln, { status: 'Pago', dataPagamento: new Date(dt) });
  var aviso = '';
  try { // mantém a requisição/reembolso de origem em dia
    if (o.origemTipo === 'Requisicao' && o.origemId) marcarRequisicaoCompraPaga(token, o.origemId, { formaPagamento: o.formaPagamento || 'Outro', numeroParcelas: 1 });
    if (o.origemTipo === 'Reembolso' && o.origemId) marcarReembolsoPago(token, o.origemId);
  } catch (e) { aviso = ' (pedido de origem não atualizado: ' + e.message + ')'; }
  return { sucesso: true, mensagem: 'Pagamento registrado.' + aviso };
}
function fxReabrir(token, id) { fxSocio_(token); var aba = fxAba_(); fxSet_(aba, fxAcharLinha_(aba, id), { status: 'A pagar', dataPagamento: '' }); return { sucesso: true }; }
function fxConfirmar(token, id) { fxSocio_(token); var aba = fxAba_(); fxSet_(aba, fxAcharLinha_(aba, id), { status: 'A pagar' }); return { sucesso: true }; }
function fxAlterarData(token, id, data) {
  fxSocio_(token); if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) throw new Error('Informe a nova data.');
  var aba = fxAba_(); fxSet_(aba, fxAcharLinha_(aba, id), { dataVencimento: new Date(data) }); return { sucesso: true };
}
function fxExcluir(token, id) { fxSocio_(token); var aba = fxAba_(); aba.deleteRow(fxAcharLinha_(aba, id)); return { sucesso: true }; }
function fxAnexar(token, id, arquivo) {
  fxSocio_(token); if (!arquivo || !arquivo.data) throw new Error('Escolha o arquivo.');
  var p = PropertiesService.getScriptProperties(), pid = p.getProperty('FX_PASTA'), pasta;
  try { pasta = pid ? DriveApp.getFolderById(pid) : null; } catch (e) { pasta = null; }
  if (!pasta) { pasta = DriveApp.createFolder('DNP - Fluxo de Caixa - Comprovantes'); p.setProperty('FX_PASTA', pasta.getId()); }
  var f = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(arquivo.data), arquivo.mimeType || 'application/octet-stream', arquivo.nome || 'comprovante'));
  var aba = fxAba_(); fxSet_(aba, fxAcharLinha_(aba, id), { comprovanteUrl: f.getUrl() }); return { sucesso: true, url: f.getUrl() };
}
// Pedidos (requisições e reembolsos) que ainda não entraram no fluxo
function fxPendentesAprovacao(token) {
  fxSocio_(token);
  var ja = {}; fxTodos_().forEach(function (o) { if (o.origemId) ja[o.origemTipo + ':' + o.origemId] = 1; });
  var req = [], reb = [];
  try { req = listarRequisicoesCompra(token).filter(function (r) { return r.status !== 'Pago' && !ja['Requisicao:' + r.id]; }); } catch (e) {}
  try { reb = listarReembolsos(token).filter(function (r) { return r.status !== 'Pago' && !ja['Reembolso:' + r.id]; }); } catch (e) {}
  return { requisicoes: req, reembolsos: reb };
}
// Aprova: dá ciência (requisição) e lança no fluxo como "A pagar"
function fxAprovarPedido(token, tipo, id, dados) {
  fxSocio_(token); dados = dados || {};
  var lista = tipo === 'Requisicao' ? listarRequisicoesCompra(token) : listarReembolsos(token), r = null;
  for (var i = 0; i < lista.length; i++) if (String(lista[i].id) === String(id)) r = lista[i];
  if (!r) throw new Error('Pedido não encontrado.');
  if (tipo === 'Requisicao' && r.status === 'Aberto') { try { marcarRequisicaoCompraCiente(token, id); } catch (e) {} }
  var valor = Number(dados.valor) || Number(tipo === 'Requisicao' ? r.valorEstimado : r.valor) || 0;
  if (!(valor > 0)) throw new Error('Informe o valor para aprovar.');
  var desc = (tipo === 'Requisicao' ? 'Requisição nº ' : 'Reembolso nº ') + (r.numero || '') + ' — ' + (r.descricao || '') + (tipo === 'Reembolso' && r.nomeSolicitante ? ' (' + r.nomeSolicitante + ')' : '');
  return fxSalvar(token, { tipo: 'Saida', valor: valor, descricao: desc, categoria: dados.categoria || (tipo === 'Requisicao' ? 'Compras' : 'Reembolso'), projetoId: r.projetoId || '', fornecedorCliente: tipo === 'Reembolso' ? (r.nomeSolicitante || '') : (dados.fornecedor || ''), formaPagamento: dados.formaPagamento || r.formaPagamento || '', status: 'A pagar', dataVencimento: dados.dataVencimento || Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'), origemTipo: tipo, origemId: id });
}


// ===== Editar RDO pelo celular (app Campo) =====
// Lista os RDOs dos últimos 30 dias das obras ativas, com o que é preciso para editar.
function appRdoMeus_(s) {
  if (!s.podeRdo) throw new Error('Você não tem permissão para lançar RDO.');
  var ativas = {}; appObrasAtivas_().forEach(function (o) { ativas[String(o.id)] = o; });
  var lim = new Date(); lim.setDate(lim.getDate() - 30);
  var di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), lista = [];
  for (var i = 1; i < di.length; i++) {
    var pid = String(di[i][1]); if (!ativas[pid] || !di[i][3]) continue;
    var dt = new Date(di[i][3]); if (dt < lim) continue;
    lista.push({ id: String(di[i][0]), projetoId: pid, numero: di[i][2], data: Utilities.formatDate(dt, 'GMT', 'yyyy-MM-dd'), ehFeriado: di[i][11] === true || di[i][11] === 'TRUE', obra: ativas[pid].nome || '' });
  }
  lista.sort(function (a, b) { return b.data.localeCompare(a.data); });
  return lista.slice(0, 25).map(function (r) {
    var a = obterDiarioObra_(r.projetoId, r.id) || {};
    r.clima = a.clima || ''; r.atividades = a.atividades || ''; r.ocorrencias = a.ocorrencias || '';
    r.maoDeObra = (a.maoDeObra || []).map(function (x) { return { funcionarioId: String(x.funcionarioId), entrada1: x.entrada1 || '', saida1: x.saida1 || '', entrada2: x.entrada2 || '', saida2: x.saida2 || '' }; });
    r.fotos = (a.fotos || []).length; r.medido = diarioObraTemEtapaMedida_(r.id);
    r.fotosLista = (a.fotos || []).map(function (f) { return { id: String(f.id || ''), nome: f.nome || '', url: f.url || '' }; });
    return r;
  });
}
// Apaga uma foto de um RDO (online). Só RDOs de obras ativas dos últimos 30 dias, como na lista de edição.
function appRdoFotoRemover_(s, req) {
  if (!s.podeRdo) throw new Error('Você não tem permissão para lançar RDO.');
  var pid = String(req.projetoId || ''), did = String(req.diarioId || ''), fid = String(req.fotoId || '');
  if (!pid || !did || !fid) throw new Error('Foto não informada.');
  var ativa = appObrasAtivas_().some(function (o) { return String(o.id) === pid; });
  if (!ativa) throw new Error('Obra não está ativa.');
  var di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), ok = false, lim = new Date(); lim.setDate(lim.getDate() - 31);
  for (var i = 1; i < di.length; i++) if (String(di[i][0]) === did && String(di[i][1]) === pid) { ok = di[i][3] && new Date(di[i][3]) >= lim; break; }
  if (!ok) throw new Error('Só dá para apagar fotos de RDOs dos últimos 30 dias pelo app. Fale com o escritório.');
  exigirPermissao_ = function () { return { id: 'app:' + s.fid, email: s.nome + ' (app)' }; };
  var r = removerFotoDiarioObra('', pid, did, fid);
  return { fotos: (r.fotos || []).map(function (f) { return { id: String(f.id || ''), nome: f.nome || '', url: f.url || '' }; }) };
}
// Grava a edição (vem pela fila de sincronização, funciona offline).
function appEditarRdo_(s, it) {
  if (!s.podeRdo) throw new Error('Você não tem permissão para lançar RDO.');
  var d = it.rdo || {}, pid = String(d.projetoId || ''), did = String(d.diarioId || '');
  if (!did) throw new Error('RDO não informado.');
  if (diarioObraTemEtapaMedida_(did)) throw new Error('Este RDO já entrou em medição e não pode ser alterado. Fale com o escritório.');
  var atual = obterDiarioObra_(pid, did); if (!atual) throw new Error('RDO não encontrado.');
  exigirPermissao_ = function () { return { id: 'app:' + s.fid, email: s.nome + ' (app)' }; };
  var data = /^\d{4}-\d{2}-\d{2}$/.test(String(d.data || '')) ? String(d.data) : String(atual.data || '').split('/').reverse().join('-');
  var fotos = (d.fotos || []).slice(0, 10).map(function (f, k) { return { nome: 'app_' + data + '_' + s.nome.split(' ')[0] + '_ed' + (k + 1) + '.jpg', mimeType: 'image/jpeg', data: String(f).replace(/^data:[^,]+,/, '') }; });
  var mdo = (d.maoDeObra || []).filter(function (m) { return m.funcionarioId && m.entrada1 && m.saida1; }).map(function (m) { return { funcionarioId: String(m.funcionarioId), entrada1: m.entrada1, saida1: m.saida1, entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; });
  var afetados = {}; (atual.maoDeObra || []).concat(mdo).forEach(function (m) { afetados[String(m.funcionarioId)] = 1; });
  // etapas lançadas à mão são preservadas (as automáticas por horas são recalculadas)
  var autos = {}; listarProjetoEtapasBrutas_(pid).forEach(function (ce) { if (ce.apontarPorHoras) autos[String(ce.id)] = true; });
  var de = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS), setDe = {}, etapas = [];
  for (var e = 1; e < de.length; e++) {
    if (String(de[e][1]) !== did || autos[String(de[e][2])]) continue;
    setDe[String(de[e][0])] = true;
    etapas.push({ deId: String(de[e][0]), projetoEtapaId: String(de[e][2]), descricao: de[e][3], percentualAcumulado: Number(de[e][4]) || 0, itens: [] });
  }
  var itens = obterItensPorDiarioEtapa_(setDe);
  etapas.forEach(function (ea) { ea.itens = (itens[ea.deId] || []).map(function (x) { return { orcamentoItemId: x.orcamentoItemId, quantidade: x.quantidade }; }); });
  editarDiarioObra('', pid, did, {
    data: data, clima: d.clima || atual.clima || '', efetivo: mdo.length + ' funcionário(s)',
    atividades: String(d.atividades || ''), ocorrencias: String(d.ocorrencias || '').replace(/\n?\[editado no app[^\]]*\]/g, '') + '\n[editado no app por ' + s.nome + ' em ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM HH:mm') + ']',
    ehFeriado: !!d.ehFeriado, etapas: etapas, fotos: fotos, maoDeObra: mdo
  });
  Object.keys(afetados).forEach(function (f) { appMarcarEspelho_(f, data); });
  return 'RDO nº ' + (d.numero || '') + ' atualizado (' + mdo.length + ' funcionário(s)' + (fotos.length ? ', ' + fotos.length + ' foto(s) nova(s)' : '') + ')';
}


// ===== Ver / editar RDO completo pelo app Gestão =====
function gRdoObter(token, projetoId, diarioId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var a = obterDiarioObra_(projetoId, diarioId); if (!a) throw new Error('RDO não encontrado.');
  var di = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), fer = false;
  for (var i = 1; i < di.length; i++) if (String(di[i][0]) === String(diarioId)) { fer = di[i][11] === true || di[i][11] === 'TRUE'; break; }
  var funcs = [];
  try { funcs = listarFuncionariosAtivos(token).map(function (f) { return { id: String(f.id), nome: f.nome || f.nomeCompleto || f.id }; }); } catch (e) {}
  return {
    id: String(a.id), projetoId: String(projetoId), numero: a.numero, data: String(a.data || '').split('/').reverse().join('-'),
    clima: a.clima || '', ehFeriado: fer, atividades: a.atividades || '', ocorrencias: a.ocorrencias || '',
    fotos: (a.fotos || []).map(function (f) { return typeof f === 'string' ? f : (f.url || f.link || ''); }),
    maoDeObra: (a.maoDeObra || []).map(function (x) { return { funcionarioId: String(x.funcionarioId), nome: x.nomeFuncionario, entrada1: x.entrada1 || '', saida1: x.saida1 || '', entrada2: x.entrada2 || '', saida2: x.saida2 || '', horas: x.horas, custoTotal: x.custoTotal }; }),
    etapas: (a.etapas || []).map(function (e) { return { nome: e.nomeEtapa || e.descricao || '', perc: e.percentualAcumulado }; }),
    custo: a.custoMaoDeObraTotal || 0, medido: diarioObraTemEtapaMedida_(diarioId),
    climas: ['Bom', 'Nublado', 'Chuva', 'Chuva forte (impraticável)'], funcionarios: funcs
  };
}
function gRdoEditar(token, projetoId, diarioId, d) {
  var u = exigirPermissao_(token, 'projetos', 'editar');
  var pid = String(projetoId), did = String(diarioId); d = d || {};
  if (diarioObraTemEtapaMedida_(did)) throw new Error('Este RDO já entrou em medição e não pode ser alterado.');
  var atual = obterDiarioObra_(pid, did); if (!atual) throw new Error('RDO não encontrado.');
  var data = /^\d{4}-\d{2}-\d{2}$/.test(String(d.data || '')) ? String(d.data) : String(atual.data || '').split('/').reverse().join('-');
  var nome = (u && (u.nome || u.email)) || 'gestão';
  var fotos = (d.fotos || []).slice(0, 10).map(function (f, k) { return { nome: 'gestao_' + data + '_ed' + (k + 1) + '.jpg', mimeType: 'image/jpeg', data: String(f).replace(/^data:[^,]+,/, '') }; });
  var mdo = (d.maoDeObra || []).filter(function (m) { return m.funcionarioId && m.entrada1 && m.saida1; }).map(function (m) { return { funcionarioId: String(m.funcionarioId), entrada1: m.entrada1, saida1: m.saida1, entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; });
  var afetados = {}; (atual.maoDeObra || []).concat(mdo).forEach(function (m) { afetados[String(m.funcionarioId)] = 1; });
  var autos = {}; listarProjetoEtapasBrutas_(pid).forEach(function (ce) { if (ce.apontarPorHoras) autos[String(ce.id)] = true; });
  var de = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS), setDe = {}, etapas = [];
  for (var e = 1; e < de.length; e++) {
    if (String(de[e][1]) !== did || autos[String(de[e][2])]) continue;
    setDe[String(de[e][0])] = true;
    etapas.push({ deId: String(de[e][0]), projetoEtapaId: String(de[e][2]), descricao: de[e][3], percentualAcumulado: Number(de[e][4]) || 0, itens: [] });
  }
  var itens = obterItensPorDiarioEtapa_(setDe);
  etapas.forEach(function (ea) { ea.itens = (itens[ea.deId] || []).map(function (x) { return { orcamentoItemId: x.orcamentoItemId, quantidade: x.quantidade }; }); });
  editarDiarioObra(token, pid, did, {
    data: data, clima: d.clima || atual.clima || '', efetivo: mdo.length + ' funcionário(s)',
    atividades: String(d.atividades || ''), ocorrencias: String(d.ocorrencias || ''),
    ehFeriado: !!d.ehFeriado, etapas: etapas, fotos: fotos, maoDeObra: mdo
  });
  Object.keys(afetados).forEach(function (f) { try { appMarcarEspelho_(f, data); } catch (x) {} });
  if (String(atual.data || '').split('/').reverse().join('-') !== data) Object.keys(afetados).forEach(function (f) { try { appMarcarEspelho_(f, String(atual.data).split('/').reverse().join('-')); } catch (x) {} });
  return { mensagem: 'RDO nº ' + (atual.numero || '') + ' atualizado (' + mdo.length + ' funcionário(s)' + (fotos.length ? ', ' + fotos.length + ' foto(s) nova(s)' : '') + ').' };
}

// ===================== EXTRATO: importar e classificar =====================
// Importa itens do extrato (OFX/CSV/PDF lidos no app). Cada item tem uma chave (origemId) — o que já existe é pulado, nunca substituído.
function fxFormaExtrato_(d) {
  d = String(d || '').toUpperCase();
  if (/\bPIX\b/.test(d)) return 'PIX';
  if (/TARIFA|\bTAR\b|CESTA|PACOTE DE SERV/.test(d)) return 'Tarifa bancária';
  if (/BOLETO|TITULO|COBRAN|PAGTO|PAGAMENTO/.test(d)) return 'Boleto';
  if (/\bTED\b|\bDOC\b|TRANSF/.test(d)) return 'Transferência';
  if (/CART|COMPRA|DEBITO|ELO|VISA|MASTER/.test(d)) return 'Cartão de débito';
  return '';
}
function fxImportarExtrato(token, itens, saldo) {
  var u = fxSocio_(token);
  if (!Array.isArray(itens) || !itens.length) throw new Error('Nenhum lançamento encontrado no arquivo.');
  if (itens.length > 5000) throw new Error('Arquivo grande demais: envie no máximo 5.000 lançamentos por vez.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = fxAba_(), v = aba.getDataRange().getValues(), ci = FX_COLS.indexOf('origemId'), ct = FX_COLS.indexOf('origemTipo'), ja = {};
    for (var i = 1; i < v.length; i++) if (v[i][ct] === 'Extrato') ja[String(v[i][ci])] = 1;
    var linhas = [], dup = 0, inval = 0, agora = new Date(), quem = (u && (u.nome || u.email)) || '';
    itens.forEach(function (x) {
      var k = String(x && x.chave || '').slice(0, 250), val = Math.round(Number(x && x.valor) * 100) / 100, d = String(x && x.data || '');
      if (!k || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !val) { inval++; return; }
      if (ja[k]) { dup++; return; }
      ja[k] = 1;
      var desc = String(x.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 300) || '(sem descrição)';
      var o = { id: Utilities.getUuid(), tipo: val > 0 ? 'Entrada' : 'Saida', valor: Math.abs(val), descricao: desc, categoria: 'A classificar', formaPagamento: fxFormaExtrato_(desc), status: 'Pago', dataVencimento: new Date(d + 'T12:00:00Z'), dataPagamento: new Date(d + 'T12:00:00Z'), origemTipo: 'Extrato', origemId: k, criadoEm: agora, criadoPor: quem, atualizadoEm: agora };
      linhas.push(FX_COLS.map(function (c) { return o[c] === undefined ? '' : o[c]; }));
    });
    if (linhas.length) aba.getRange(aba.getLastRow() + 1, 1, linhas.length, FX_COLS.length).setValues(linhas);
    var r = { sucesso: true, novos: linhas.length, duplicados: dup, invalidos: inval };
    if (saldo && /^\d{4}-\d{2}-\d{2}$/.test(String(saldo.data || '')) && saldo.valor !== '' && !isNaN(Number(saldo.valor))) {
      PropertiesService.getScriptProperties().setProperties({ FX_SALDO: String(Number(saldo.valor)), FX_SALDO_DATA: String(saldo.data) });
      r.saldo = { valor: Number(saldo.valor), data: saldo.data };
    }
    return r;
  } finally { lock.releaseLock(); }
}
// Classificação feita na lista do app. lista: [{id, projetoId?, categoria?, obs?, funcionarioId?, funcionarioNome?}]
function fxClassificar(token, lista) {
  fxSocio_(token);
  if (!Array.isArray(lista) || !lista.length) throw new Error('Nada para salvar.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = fxAba_(), v = aba.getDataRange().getValues(), idx = {}, mapa = {};
    try { mapa = obterMapaProjetos_() || {}; } catch (e) {}
    for (var i = 1; i < v.length; i++) idx[String(v[i][0])] = i;
    var col = function (k) { return FX_COLS.indexOf(k); }, t = function (x) { return String(x == null ? '' : x).trim().slice(0, 500); }, n = 0;
    lista.forEach(function (x) {
      var r = idx[String(x && x.id)]; if (r === undefined) return;
      var row = v[r].slice(0, FX_COLS.length); while (row.length < FX_COLS.length) row.push('');
      if ('projetoId' in x) { row[col('projetoId')] = t(x.projetoId); row[col('nomeObra')] = (mapa[t(x.projetoId)] && mapa[t(x.projetoId)].titulo) || ''; }
      if ('categoria' in x) row[col('categoria')] = t(x.categoria) || 'A classificar';
      if ('obs' in x) row[col('obs')] = t(x.obs);
      if ('funcionarioId' in x) { row[col('funcionarioId')] = t(x.funcionarioId); row[col('funcionarioNome')] = t(x.funcionarioNome); }
      row[col('atualizadoEm')] = new Date();
      aba.getRange(r + 1, 1, 1, FX_COLS.length).setValues([row]); n++;
    });
    return { sucesso: true, total: n };
  } finally { lock.releaseLock(); }
}
function fxZerarSaldo(token) { fxSocio_(token); var p = PropertiesService.getScriptProperties(); p.deleteProperty('FX_SALDO'); p.deleteProperty('FX_SALDO_DATA'); return { sucesso: true }; }
function zzZerarSaldoFluxo() { var p = PropertiesService.getScriptProperties(); p.deleteProperty('FX_SALDO'); p.deleteProperty('FX_SALDO_DATA'); Logger.log('Saldo do fluxo zerado.'); }
