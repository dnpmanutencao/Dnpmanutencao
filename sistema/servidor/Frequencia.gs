// ================== MÓDULO FREQUÊNCIA (ESPELHO DE PONTO) ==================
// Aba EspelhoPonto: um registro por funcionário/dia. Origem 'RDO' (gerado a partir dos
// apontamentos de mão de obra dos RDOs) ou 'Manual' (editado — nunca é sobrescrito ao gerar).

var FREQ_COLS = ['ID', 'FuncionarioID', 'Data', 'MesReferencia', 'Situacao',
  'Entrada1', 'Saida1', 'Entrada2', 'Saida2', 'Entrada3', 'Saida3',
  'HorasTrabalhadas', 'HorasNormais', 'HorasExtra50', 'HorasExtra100', 'HorasNoturnas',
  'Feriado', 'Origem', 'RdoIds', 'Observacao', 'EditadoPor', 'EditadoEm', 'OrigemMarcacoes'];
// OrigemMarcacoes: JSON com a origem de cada uma das 6 marcações (Ent.1..Saí.3): 'RDO', 'App' (batida) ou 'Manual'.
var FREQ_CAMPOS_HORA = ['entrada1', 'saida1', 'entrada2', 'saida2', 'entrada3', 'saida3'];

var FREQ_SITUACOES = ['Trabalhado', 'Falta', 'Falta justificada', 'Atestado', 'Folga', 'Férias', 'Feriado', 'Afastado'];

// Rodar UMA vez pelo editor: cria a aba e dá permissão do módulo aos perfis.
function migrarModuloFrequencia() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, CONFIG.ABAS.ESPELHO_PONTO, FREQ_COLS);
  var abaPerfis = planilha.getSheetByName(CONFIG.ABAS.PERFIS);
  var valores = abaPerfis.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    var p;
    try { p = JSON.parse(valores[i][2]); } catch (e) { p = {}; }
    if (p.frequencia) continue;
    var rh = p.rh || {};
    p.frequencia = { ver: !!rh.ver, criar: !!rh.editar, editar: !!rh.editar, excluir: !!rh.excluir };
    abaPerfis.getRange(i + 1, 3).setValue(JSON.stringify(p));
  }
  invalidarCacheAba_(CONFIG.ABAS.PERFIS);
  Logger.log('Módulo Frequência pronto.');
}

// ---------- utilitários ----------

function freqDataIso_(v) {
  if (!v) return '';
  if (v instanceof Date) return Utilities.formatDate(v, 'GMT', 'yyyy-MM-dd'); // RDO grava new Date('yyyy-MM-dd') = meia-noite UTC
  return String(v).slice(0, 10);
}

function freqHora_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) return formatarHora_(v);
  var s = String(v).trim();
  var m = s.match(/^(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

function freqDiasDoMes_(mesAno) {
  var p = mesAno.split('-');
  var total = new Date(Number(p[0]), Number(p[1]), 0).getDate();
  var dias = [];
  for (var d = 1; d <= total; d++) dias.push(mesAno + '-' + ('0' + d).slice(-2));
  return dias;
}

function freqValidarMes_(mesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) throw new Error('Informe o mês no formato AAAA-MM.');
}

// Junta segmentos [ini,fim] em minutos, ordena e funde sobreposições.
function freqFundirSegmentos_(segs) {
  segs.sort(function (a, b) { return a[0] - b[0]; });
  var r = [];
  segs.forEach(function (s) {
    if (r.length && s[0] <= r[r.length - 1][1]) r[r.length - 1][1] = Math.max(r[r.length - 1][1], s[1]);
    else r.push([s[0], s[1]]);
  });
  return r;
}

function freqMinParaHora_(m) {
  m = ((m % 1440) + 1440) % 1440;
  return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
}

// Calcula as horas de um dia com N períodos, usando as mesmas regras do RDO
// (ConfigHorasExtras): jornada diária, sábado = HE50, domingo/feriado = HE100, noturno.
function freqCalcularDia_(periodos, dataIso, ehFeriado) {
  var config = obterConfigHorasExtras_();
  var segs = [];
  periodos.forEach(function (p) {
    if (!p.entrada || !p.saida) return;
    var ini = paraMinutosDoDia_(p.entrada), fim = paraMinutosDoDia_(p.saida);
    if (fim <= ini) fim += 1440;
    segs.push([ini, fim]);
  });
  segs = freqFundirSegmentos_(segs);
  var dia = new Date(dataIso + 'T00:00:00').getDay();
  var dom = !!ehFeriado || dia === 0, sab = dia === 6;
  var limite = config.jornadaNormalHoras * 60;
  // horários noturnos podem vir como Date da planilha: normaliza para HH:mm
  var iniN = paraMinutosDoDia_(freqHora_(config.horaInicioNoturno) || '22:00'), fimN = paraMinutosDoDia_(freqHora_(config.horaFimNoturno) || '05:00');
  var mn = 0, m50 = 0, m100 = 0, mNot = 0, acum = 0;
  segs.forEach(function (s) {
    for (var m = s[0]; m < s[1]; m++) {
      if (dom) m100++;
      else if (sab || acum >= limite) m50++;
      else mn++;
      acum++;
      var rel = m % 1440;
      var not = iniN > fimN ? (rel >= iniN || rel < fimN) : (rel >= iniN && rel < fimN);
      if (not) mNot++;
    }
  });
  var h = function (x) { return arredondarMoeda_(x / 60); };
  return { horasTrabalhadas: h(acum), horasNormais: h(mn), horasExtra50: h(m50), horasExtra100: h(m100), horasNoturnas: h(mNot), segmentos: segs };
}

// ---------- leitura dos RDOs ----------

// { funcionarioId: { 'yyyy-MM-dd': { segs:[[ini,fim]], feriado:bool, rdoIds:[] } } }
function freqApontamentosRdoMes_(mesAno) {
  var diarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var infoRdo = {};
  for (var r = 1; r < diarios.length; r++) {
    var data = freqDataIso_(diarios[r][3]);
    if (data.slice(0, 7) !== mesAno) continue;
    infoRdo[String(diarios[r][0])] = { data: data, feriado: diarios[r][11] === true || diarios[r][11] === 'TRUE', numero: diarios[r][2] };
  }
  var mdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var mapa = {};
  for (var i = 1; i < mdo.length; i++) {
    var info = infoRdo[String(mdo[i][1])];
    if (!info) continue;
    var fid = String(mdo[i][2]);
    if (!mapa[fid]) mapa[fid] = {};
    var d = mapa[fid][info.data] || (mapa[fid][info.data] = { segs: [], feriado: false, rdoIds: [] });
    [[mdo[i][6], mdo[i][7]], [mdo[i][12], mdo[i][13]]].forEach(function (par) {
      var e = freqHora_(par[0]), s = freqHora_(par[1]);
      if (!e || !s) return;
      var ini = paraMinutosDoDia_(e), fim = paraMinutosDoDia_(s);
      if (fim <= ini) fim += 1440;
      d.segs.push([ini, fim]);
    });
    d.feriado = d.feriado || info.feriado;
    if (d.rdoIds.indexOf(String(mdo[i][1])) < 0) d.rdoIds.push(String(mdo[i][1]));
  }
  return mapa;
}

// Converte segmentos fundidos em até 3 pares entrada/saída (excedentes viram o 3º par).
function freqSegsParaPeriodos_(segs) {
  segs = freqFundirSegmentos_(segs.slice());
  var out = [];
  for (var i = 0; i < segs.length; i++) {
    if (out.length < 3) out.push([segs[i][0], segs[i][1]]);
    else out[2][1] = segs[i][1];
  }
  return out.map(function (s) { return { entrada: freqMinParaHora_(s[0]), saida: freqMinParaHora_(s[1]) }; });
}

// ---------- gravação ----------

// Origem de cada marcação: [Ent.1, Saí.1, Ent.2, Saí.2, Ent.3, Saí.3]; '' onde não há horário.
function freqMarcacoesPadrao_(periodos, origem) {
  var p = (periodos || []).concat([{}, {}, {}]).slice(0, 3), out = [];
  p.forEach(function (x) { out.push(x.entrada ? origem : ''); out.push(x.saida ? origem : ''); });
  return out;
}

function freqGarantirColunaMarcacoes_(aba) {
  if (aba.getLastColumn() < FREQ_COLS.length) aba.getRange(1, FREQ_COLS.length).setValue(FREQ_COLS[FREQ_COLS.length - 1]);
}

function freqLinhaRegistro_(id, fid, data, situacao, periodos, calc, feriado, origem, rdoIds, obs, usuarioEmail, marcacoes) {
  var p = periodos.concat([{}, {}, {}]).slice(0, 3);
  var t = function (v) { return v ? "'" + v : ''; };
  return [id, fid, "'" + data, "'" + data.slice(0, 7), situacao,
    t(p[0].entrada), t(p[0].saida), t(p[1].entrada), t(p[1].saida), t(p[2].entrada), t(p[2].saida),
    calc.horasTrabalhadas, calc.horasNormais, calc.horasExtra50, calc.horasExtra100, calc.horasNoturnas,
    !!feriado, origem, (rdoIds || []).join(','), obs || '', usuarioEmail || '', new Date(),
    JSON.stringify(marcacoes || freqMarcacoesPadrao_(periodos, origem))];
}

// As 6 marcações [Ent.1..Saí.3] de um dia agregado (RDO ou batidas); null se não houver nada.
function freqHorasDoDia_(d) {
  if (!d || (!(d.segs || []).length && d.aberta == null)) return null;
  var p = d.segs.length ? freqSegsParaPeriodos_(d.segs) : [];
  if (d.aberta != null && p.length < 3) p.push({ entrada: freqMinParaHora_(d.aberta), saida: '' });
  var out = [];
  p.concat([{}, {}, {}]).slice(0, 3).forEach(function (x) { out.push(x.entrada || ''); out.push(x.saida || ''); });
  return out;
}

// Comparativo do mês: o que foi apontado no RDO e o que foi batido no app, separados.
function freqComparativoMes_(mesAno, apontRdo) {
  var rdo = apontRdo || freqApontamentosRdoMes_(mesAno), bat = {};
  appSobreporBatidas_(bat, mesAno);
  return { rdo: rdo, bat: bat };
}

function freqComparativoDia_(cmp, fid, data) {
  var r = freqHorasDoDia_((cmp.rdo[fid] || {})[data]), b = freqHorasDoDia_((cmp.bat[fid] || {})[data]);
  return (r || b) ? { rdo: r, batida: b } : null;
}

function freqCalcVazio_() { return { horasTrabalhadas: 0, horasNormais: 0, horasExtra50: 0, horasExtra100: 0, horasNoturnas: 0 }; }

// Gera/atualiza o espelho do mês a partir dos RDOs. Dias 'Manual' são preservados.
function gerarEspelhoPonto(token, mesAno, funcionarioId) {
  var usuario = exigirPermissao_(token, 'frequencia', 'criar');
  freqValidarMes_(mesAno);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.ESPELHO_PONTO);
    if (!aba) throw new Error('Aba do espelho não existe. Rode migrarModuloFrequencia no editor.');
    freqGarantirColunaMarcacoes_(aba);
    var apont = freqApontamentosRdoMes_(mesAno);
    appSobreporBatidas_(apont, mesAno); // ponto batido no app vale mais que o horário do RDO
    var valores = aba.getDataRange().getValues();
    var manuais = {}, linhasRdo = [];
    for (var i = valores.length - 1; i >= 1; i--) {
      if (freqDataIso_(valores[i][2]).slice(0, 7) !== mesAno) continue;
      var fid = String(valores[i][1]);
      if (funcionarioId && fid !== String(funcionarioId)) continue;
      if (valores[i][17] === 'Manual') manuais[fid + '|' + freqDataIso_(valores[i][2])] = true;
      else linhasRdo.push(i + 1);
    }
    linhasRdo.forEach(function (n) { aba.deleteRow(n); }); // já em ordem decrescente

    var novas = [];
    Object.keys(apont).forEach(function (fid) {
      if (funcionarioId && fid !== String(funcionarioId)) return;
      Object.keys(apont[fid]).forEach(function (data) {
        if (manuais[fid + '|' + data]) return;
        var d = apont[fid][data];
        if (!d.segs.length && d.aberta == null) return;
        var periodos = d.segs.length ? freqSegsParaPeriodos_(d.segs) : [];
        var calc = freqCalcularDia_(periodos, data, d.feriado);
        if (d.aberta != null && periodos.length < 3) periodos.push({ entrada: freqMinParaHora_(d.aberta), saida: '' });
        novas.push(freqLinhaRegistro_(Utilities.getUuid(), fid, data, 'Trabalhado', periodos, calc, d.feriado, d.origem || 'RDO', d.rdoIds, '', usuario.email));
      });
    });
    if (novas.length) aba.getRange(aba.getLastRow() + 1, 1, novas.length, FREQ_COLS.length).setValues(novas);
    invalidarCacheAba_(CONFIG.ABAS.ESPELHO_PONTO);
    registrarLog_(usuario.id, usuario.email, 'GERAR_ESPELHO_PONTO', mesAno + (funcionarioId ? ' / ' + funcionarioId : ''));
    return { sucesso: true, gerados: novas.length, preservadosManuais: Object.keys(manuais).length };
  } finally {
    lock.releaseLock();
  }
}

function freqRegistrosMes_(mesAno) {
  var dados = obterDadosAba_(CONFIG.ABAS.ESPELHO_PONTO);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var data = freqDataIso_(dados[i][2]);
    if (data.slice(0, 7) !== mesAno) continue;
    var fid = String(dados[i][1]);
    (mapa[fid] || (mapa[fid] = {}))[data] = {
      id: dados[i][0], data: data, situacao: dados[i][4] || 'Trabalhado',
      entrada1: freqHora_(dados[i][5]), saida1: freqHora_(dados[i][6]),
      entrada2: freqHora_(dados[i][7]), saida2: freqHora_(dados[i][8]),
      entrada3: freqHora_(dados[i][9]), saida3: freqHora_(dados[i][10]),
      horasTrabalhadas: Number(dados[i][11]) || 0, horasNormais: Number(dados[i][12]) || 0,
      horasExtra50: Number(dados[i][13]) || 0, horasExtra100: Number(dados[i][14]) || 0,
      horasNoturnas: Number(dados[i][15]) || 0,
      feriado: dados[i][16] === true || dados[i][16] === 'TRUE',
      origem: dados[i][17], rdoIds: dados[i][18], observacao: dados[i][19],
      editadoPor: dados[i][20]
    };
    var reg = mapa[fid][data], marc = null;
    try { marc = dados[i][22] ? JSON.parse(dados[i][22]) : null; } catch (e) { marc = null; }
    if (!Array.isArray(marc) || marc.length !== 6) marc = FREQ_CAMPOS_HORA.map(function (k) { return reg[k] ? (reg.origem || 'RDO') : ''; });
    reg.origemMarcacoes = FREQ_CAMPOS_HORA.map(function (k, j) { return reg[k] ? (marc[j] || reg.origem || 'RDO') : ''; });
  }
  return mapa;
}

function freqFuncionarios_() {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapaFuncoes = {};
  var fx = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  for (var f = 1; f < fx.length; f++) mapaFuncoes[fx[f][0]] = fx[f][1];
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: String(dados[i][0]), nome: dados[i][1], cpf: dados[i][2],
      funcao: dados[i][9] || mapaFuncoes[dados[i][3]] || '', funcaoId: String(dados[i][3] || ''),
      admissao: freqDataIso_(dados[i][4]),
      ativo: dados[i][5] === true || dados[i][5] === 'TRUE',
      vinculo: normalizarTipoVinculo_(dados[i][8])
    });
  }
  return lista;
}

function freqTotais_(regs) {
  var t = { diasTrabalhados: 0, faltas: 0, faltasJustificadas: 0, horasTrabalhadas: 0, horasNormais: 0, horasExtra50: 0, horasExtra100: 0, horasNoturnas: 0 };
  Object.keys(regs || {}).forEach(function (d) {
    var r = regs[d];
    if (r.situacao === 'Falta') t.faltas++;
    else if (r.situacao === 'Falta justificada' || r.situacao === 'Atestado') t.faltasJustificadas++;
    if (r.horasTrabalhadas > 0) t.diasTrabalhados++;
    ['horasTrabalhadas', 'horasNormais', 'horasExtra50', 'horasExtra100', 'horasNoturnas'].forEach(function (k) { t[k] += r[k]; });
  });
  ['horasTrabalhadas', 'horasNormais', 'horasExtra50', 'horasExtra100', 'horasNoturnas'].forEach(function (k) { t[k] = arredondarMoeda_(t[k]); });
  return t;
}

// ---------- API do front ----------

function listarResumoFrequencia(token, mesAno) {
  exigirPermissao_(token, 'frequencia', 'ver');
  freqValidarMes_(mesAno);
  var regs = freqRegistrosMes_(mesAno);
  return freqFuncionarios_()
    .filter(function (f) { return f.ativo || regs[f.id]; })
    .map(function (f) { return { funcionario: f, totais: freqTotais_(regs[f.id]) }; })
    .sort(function (a, b) { return String(a.funcionario.nome).localeCompare(String(b.funcionario.nome)); });
}

function obterEspelhoPonto(token, mesAno, funcionarioId) {
  exigirPermissao_(token, 'frequencia', 'ver');
  freqValidarMes_(mesAno);
  var func = freqFuncionarios_().filter(function (f) { return f.id === String(funcionarioId); })[0];
  if (!func) throw new Error('Funcionário não encontrado.');
  var regs = freqRegistrosMes_(mesAno)[func.id] || {};
  var apont = freqApontamentosRdoMes_(mesAno)[func.id] || {};
  var obras = freqMapaObrasRdo_();
  var cmp = freqComparativoMes_(mesAno, freqApontamentosRdoMes_(mesAno));
  var nomesDia = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  var dias = freqDiasDoMes_(mesAno).map(function (data) {
    return { data: data, diaSemana: nomesDia[new Date(data + 'T00:00:00').getDay()], registro: regs[data] || null,
      comparar: freqComparativoDia_(cmp, func.id, data),
      obras: ((apont[data] || {}).rdoIds || []).map(function (id) { return obras[id]; }).filter(function (o, i, arr) { return o && arr.indexOf(o) === i; }).join(', ') };
  });
  return { funcionario: func, mesAno: mesAno, dias: dias, totais: freqTotais_(regs), situacoes: FREQ_SITUACOES, empresa: CONFIG.NOME_EMPRESA };
}

function salvarDiaEspelho(token, dados) {
  var usuario = exigirPermissao_(token, 'frequencia', 'editar');
  if (!dados || !dados.funcionarioId || !/^\d{4}-\d{2}-\d{2}$/.test(dados.data || '')) throw new Error('Dados do dia inválidos.');
  var situacao = FREQ_SITUACOES.indexOf(dados.situacao) >= 0 ? dados.situacao : 'Trabalhado';
  var periodos = [];
  for (var k = 1; k <= 3; k++) {
    var e = freqHora_(dados['entrada' + k]), s = freqHora_(dados['saida' + k]);
    if (e && s) periodos.push({ entrada: e, saida: s });
    else if (e || s) throw new Error('Preencha entrada e saída do período ' + k + '.');
  }
  if (situacao === 'Trabalhado' && !periodos.length) throw new Error('Informe ao menos um período trabalhado ou mude a situação.');
  var calc = periodos.length ? freqCalcularDia_(periodos, dados.data, dados.feriado) : freqCalcVazio_();

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.ESPELHO_PONTO);
    freqGarantirColunaMarcacoes_(aba);
    var valores = aba.getDataRange().getValues();
    var linha = -1, id = Utilities.getUuid(), rdoIds = '', antes = null;
    for (var i = 1; i < valores.length; i++) {
      if (String(valores[i][1]) === String(dados.funcionarioId) && freqDataIso_(valores[i][2]) === dados.data) {
        linha = i + 1; id = valores[i][0]; rdoIds = valores[i][18]; antes = valores[i]; break;
      }
    }
    // Marcação que não mudou mantém a origem (RDO ou batida); a que foi digitada/alterada vira 'Manual'.
    var horasAntes = antes ? [5, 6, 7, 8, 9, 10].map(function (c) { return freqHora_(antes[c]); }) : ['', '', '', '', '', ''];
    var marcAntes = null;
    try { marcAntes = antes && antes[22] ? JSON.parse(antes[22]) : null; } catch (e) { marcAntes = null; }
    var pn = periodos.concat([{}, {}, {}]).slice(0, 3), horasNovas = [];
    pn.forEach(function (x) { horasNovas.push(x.entrada || ''); horasNovas.push(x.saida || ''); });
    var cmpDia = freqComparativoDia_(freqComparativoMes_(dados.data.slice(0, 7)), String(dados.funcionarioId), dados.data) || {};
    var marcacoes = horasNovas.map(function (h, j) {
      if (!h) return '';
      var ant = h === horasAntes[j] ? ((marcAntes && marcAntes[j]) || (antes && antes[17]) || 'Manual') : '';
      var cands = [];
      if (cmpDia.batida && cmpDia.batida[j] === h) cands.push('App');
      if (cmpDia.rdo && cmpDia.rdo[j] === h) cands.push('RDO');
      if (cands.length) return cands.indexOf(ant) >= 0 ? ant : cands[0]; // igual ao batido/apontado: fica com essa origem
      return ant || 'Manual';
    });
    var reg = freqLinhaRegistro_(id, String(dados.funcionarioId), dados.data, situacao, periodos, calc, dados.feriado, 'Manual',
      rdoIds ? String(rdoIds).split(',') : [], dados.observacao, usuario.email, marcacoes);
    if (linha > 0) aba.getRange(linha, 1, 1, reg.length).setValues([reg]);
    else aba.appendRow(reg);
    invalidarCacheAba_(CONFIG.ABAS.ESPELHO_PONTO);
    registrarLog_(usuario.id, usuario.email, 'EDITAR_ESPELHO_PONTO', dados.funcionarioId + ' ' + dados.data);
    var p3 = periodos.concat([{}, {}, {}]);
    return { sucesso: true, registro: { id: id, data: dados.data, situacao: situacao, entrada1: p3[0].entrada || '', saida1: p3[0].saida || '', entrada2: p3[1].entrada || '', saida2: p3[1].saida || '', entrada3: p3[2].entrada || '', saida3: p3[2].saida || '', horasTrabalhadas: calc.horasTrabalhadas, horasNormais: calc.horasNormais, horasExtra50: calc.horasExtra50, horasExtra100: calc.horasExtra100, horasNoturnas: calc.horasNoturnas, feriado: !!dados.feriado, origem: 'Manual', origemMarcacoes: marcacoes, observacao: dados.observacao || '' } };
  } finally {
    lock.releaseLock();
  }
}

// Desfaz a edição manual do dia e volta ao que está nos RDOs.
function restaurarDiaEspelho(token, funcionarioId, data) {
  var usuario = exigirPermissao_(token, 'frequencia', 'editar');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.ESPELHO_PONTO);
    freqGarantirColunaMarcacoes_(aba);
    var valores = aba.getDataRange().getValues();
    for (var i = valores.length - 1; i >= 1; i--) {
      if (String(valores[i][1]) === String(funcionarioId) && freqDataIso_(valores[i][2]) === data) aba.deleteRow(i + 1);
    }
    var apont = freqApontamentosRdoMes_(data.slice(0, 7));
    appSobreporBatidas_(apont, data.slice(0, 7)); // ponto batido no app vale mais que o horário do RDO
    var d = (apont[String(funcionarioId)] || {})[data];
    if (d && (d.segs.length || d.aberta != null)) {
      var periodos = d.segs.length ? freqSegsParaPeriodos_(d.segs) : [];
      var calc = freqCalcularDia_(periodos, data, d.feriado);
      if (d.aberta != null && periodos.length < 3) periodos.push({ entrada: freqMinParaHora_(d.aberta), saida: '' });
      aba.appendRow(freqLinhaRegistro_(Utilities.getUuid(), String(funcionarioId), data, 'Trabalhado', periodos,
        calc, d.feriado, d.origem || 'RDO', d.rdoIds, '', usuario.email));
    }
    invalidarCacheAba_(CONFIG.ABAS.ESPELHO_PONTO);
    return { sucesso: true };
  } finally {
    lock.releaseLock();
  }
}

// Usado pela folha de pagamento (etapas 2 e 3).
function obterEspelhoParaFolha_(mesAno) {
  return { registros: freqRegistrosMes_(mesAno), funcionarios: freqFuncionarios_() };
}

// rdoId -> obra: 'Cliente (Cidade) – Título do projeto'
function freqMapaObrasRdo_() {
  var cli = obterDadosAba_(CONFIG.ABAS.CLIENTES), nomeCli = {};
  for (var c = 1; c < cli.length; c++) {
    var nome = String(cli[c][2] || '').replace(/\s+(LTDA|LTDA\.?\s*-?\s*ME|EIRELI|S\/?A|ME)\.?$/i, '').trim();
    nomeCli[String(cli[c][0])] = nome + (cli[c][8] ? ' (' + cli[c][8] + ')' : '');
  }
  var proj = obterDadosAba_(CONFIG.ABAS.PROJETOS), titulos = {};
  for (var p = 1; p < proj.length; p++) {
    var cl = nomeCli[String(proj[p][2])];
    titulos[String(proj[p][0])] = (cl ? cl + ' – ' : '') + proj[p][3];
  }
  var diarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), mapa = {};
  for (var d = 1; d < diarios.length; d++) mapa[String(diarios[d][0])] = titulos[String(diarios[d][1])] || '';
  return mapa;
}
