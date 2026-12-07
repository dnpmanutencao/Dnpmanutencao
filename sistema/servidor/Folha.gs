// ================== FOLHA DE PAGAMENTO CLT (HORISTAS) ==================
// Base: espelho de ponto (Frequencia.gs). Vínculo 'Proprio' = CLT horista (horas trabalhadas + DSR).
// Demais vínculos continuam no cálculo simplificado (calcularValoresFolhaMes_) até a etapa 3.

var FOLHA_ABAS = { CONFIG: 'ConfigFolha', AVULSOS: 'FolhaAvulsos', FECHAMENTO: 'FolhaPagamento' };

var FOLHA_PARAMETROS_PADRAO = {
  inss: [{ ate: 1621.00, aliq: 7.5 }, { ate: 2902.84, aliq: 9 }, { ate: 4354.27, aliq: 12 }, { ate: 8475.55, aliq: 14 }],
  irrf: [{ ate: 2428.80, aliq: 0, deduzir: 0 }, { ate: 2826.65, aliq: 7.5, deduzir: 182.16 }, { ate: 3751.05, aliq: 15, deduzir: 394.16 },
    { ate: 4664.68, aliq: 22.5, deduzir: 675.49 }, { ate: 0, aliq: 27.5, deduzir: 908.73 }],
  dependente: 189.59, simplificado: 607.20,
  redutorIsentoAte: 5000, redutorMaxIsento: 312.89, redutorAte: 7350, redutorA: 978.62, redutorB: 0.133145,
  fgts: 8, horaNoturnaReduzida: true, pagarAtestado: true, feriados: [], diaVencimentoGuias: 20,
  tercJornada: 9, tercMeiaAte: 4.5, tercPctExtra: 50,
  dsrPercentual: 16.6667, feriasDecimoMensal: true
};

// Rodar UMA vez pelo editor.
function migrarFolhaClt() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, FOLHA_ABAS.CONFIG, ['Chave', 'Valor']);
  criarAba_(planilha, FOLHA_ABAS.AVULSOS, ['ID', 'MesAno', 'FuncionarioID', 'Tipo', 'Descricao', 'Valor', 'Tributavel', 'CriadoPor', 'CriadoEm']);
  criarAba_(planilha, FOLHA_ABAS.FECHAMENTO, ['ID', 'MesAno', 'FuncionarioID', 'Nome', 'Tipo', 'Bruto', 'Descontos', 'Liquido', 'FGTS', 'DetalheJSON', 'LancadoPor', 'LancadoEm']);
  var aba = planilha.getSheetByName(FOLHA_ABAS.CONFIG);
  if (aba.getLastRow() < 2) aba.appendRow(['parametros', JSON.stringify(FOLHA_PARAMETROS_PADRAO)]);
  invalidarCacheAba_(FOLHA_ABAS.CONFIG);
  Logger.log('Folha CLT pronta.');
}

// ---------- configuração ----------

function folhaLerConfig_(chave, padrao) {
  var dados = obterDadosAba_(FOLHA_ABAS.CONFIG);
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] === chave) { try { return JSON.parse(dados[i][1]); } catch (e) { return padrao; } }
  }
  return padrao;
}

function folhaGravarConfig_(chave, valor) {
  var aba = obterPlanilha_().getSheetByName(FOLHA_ABAS.CONFIG);
  var v = aba.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] === chave) { aba.getRange(i + 1, 2).setValue(JSON.stringify(valor)); invalidarCacheAba_(FOLHA_ABAS.CONFIG); return; }
  }
  aba.appendRow([chave, JSON.stringify(valor)]);
  invalidarCacheAba_(FOLHA_ABAS.CONFIG);
}

function folhaParametros_() {
  var p = folhaLerConfig_('parametros', {});
  var r = {};
  Object.keys(FOLHA_PARAMETROS_PADRAO).forEach(function (k) { r[k] = p[k] !== undefined ? p[k] : FOLHA_PARAMETROS_PADRAO[k]; });
  return r;
}

function folhaObterConfig(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var p = folhaParametros_(), mp = folhaLerConfig_('periculosidadeFuncao', {});
  var fx = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  p.funcoes = [];
  for (var f = 1; f < fx.length; f++) p.funcoes.push({ id: String(fx[f][0]), nome: fx[f][1], periculosidade: Number(mp[String(fx[f][0])]) || 0 });
  return p;
}

// Periculosidade individual (vazio = usa a da função).
function folhaSalvarPericulosidade(token, funcionarioId, pct) {
  exigirPermissao_(token, 'rh', 'editar');
  var mapa = folhaLerConfig_('periculosidade', {});
  if (pct === '' || pct === null || pct === undefined) delete mapa[String(funcionarioId)];
  else mapa[String(funcionarioId)] = Math.max(0, Number(pct) || 0);
  folhaGravarConfig_('periculosidade', mapa);
  return { sucesso: true };
}

function folhaSalvarConfig(token, p) {
  var usuario = exigirPermissao_(token, 'rh', 'editar');
  var num = function (x) { if (x === '' || x === null || x === undefined) return 0; var n = Number(String(x).replace(',', '.')); if (isNaN(n) || n < 0) throw new Error('Valor inválido na configuração: ' + x); return n; };
  var limpo = {
    inss: (p.inss || []).map(function (f) { return { ate: num(f.ate), aliq: num(f.aliq) }; }),
    irrf: (p.irrf || []).map(function (f) { return { ate: num(f.ate), aliq: num(f.aliq), deduzir: num(f.deduzir) }; }),
    dependente: num(p.dependente), simplificado: num(p.simplificado),
    redutorIsentoAte: num(p.redutorIsentoAte), redutorMaxIsento: num(p.redutorMaxIsento), redutorAte: num(p.redutorAte),
    redutorA: num(p.redutorA), redutorB: num(p.redutorB), fgts: num(p.fgts),
    horaNoturnaReduzida: !!p.horaNoturnaReduzida, pagarAtestado: !!p.pagarAtestado,
    feriados: (p.feriados || []).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }),
    diaVencimentoGuias: Math.max(1, Math.min(28, num(p.diaVencimentoGuias) || 20)),
    tercJornada: num(p.tercJornada) || 9, tercMeiaAte: num(p.tercMeiaAte), tercPctExtra: 0,
    dsrPercentual: num(p.dsrPercentual), feriasDecimoMensal: !!p.feriasDecimoMensal
  };
  if (p.periculosidadeFuncao) {
    var mp = {};
    Object.keys(p.periculosidadeFuncao).forEach(function (k) { var x = num(p.periculosidadeFuncao[k]); if (x > 0) mp[k] = x; });
    folhaGravarConfig_('periculosidadeFuncao', mp);
  }
  if (!limpo.inss.length || !limpo.irrf.length) throw new Error('As tabelas de INSS e IRRF não podem ficar vazias.');
  folhaGravarConfig_('parametros', limpo);
  registrarLog_(usuario.id, usuario.email, 'CONFIG_FOLHA', 'Parâmetros da folha atualizados');
  return { sucesso: true };
}

function folhaSalvarDependentes(token, funcionarioId, quantidade) {
  exigirPermissao_(token, 'rh', 'editar');
  var mapa = folhaLerConfig_('dependentes', {});
  mapa[String(funcionarioId)] = Math.max(0, Math.floor(Number(quantidade) || 0));
  folhaGravarConfig_('dependentes', mapa);
  return { sucesso: true };
}

function folhaSalvarDiaria(token, funcionarioId, valor) {
  exigirPermissao_(token, 'rh', 'editar');
  var mapa = folhaLerConfig_('diarias', {});
  var v = arredondarMoeda_(Number(valor) || 0);
  if (v > 0) mapa[String(funcionarioId)] = v; else delete mapa[String(funcionarioId)];
  folhaGravarConfig_('diarias', mapa);
  return { sucesso: true };
}

// Valor-hora do terceirizado (cadastro do funcionário, coluna ValorPagamentoHora).
function folhaValorHoraTerc_() {
  var fn = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), mapa = {};
  for (var i = 1; i < fn.length; i++) mapa[String(fn[i][0])] = Number(fn[i][10]) || 0;
  return mapa;
}

// Terceirizado por diária: dia com horas <= tercMeiaAte = meia-diária; acima = diária inteira;
// horas além da jornada (tercJornada) = horas a mais, pagas a (diária / jornada) — sem adicional.
function folhaCalcularTerc_(regs, valorDiaria, p, adiantamento, avulsos) {
  var R = arredondarMoeda_, inteiras = 0, meias = 0, hExtra = 0, dias = [], vh = valorDiaria / p.tercJornada;
  Object.keys(regs).forEach(function (d) {
    var h = Number(regs[d].horasTrabalhadas) || 0;
    if (!(h > 0)) return;
    if (h <= p.tercMeiaAte) hExtra += h; else inteiras++; // dia curto: pago por hora (sem meia-diária)
    if (h > p.tercJornada) hExtra += h - p.tercJornada;
    var rg = regs[d], hor = [[rg.entrada1, rg.saida1], [rg.entrada2, rg.saida2], [rg.entrada3, rg.saida3]].filter(function (x) { return x[0] || x[1]; }).map(function (x) { return (x[0] || '?') + '–' + (x[1] || '?'); }).join(' / ');
    var curto = h <= p.tercMeiaAte, ex = curto ? h : Math.max(0, h - p.tercJornada);
    dias.push({ data: d, horarios: hor, horas: R(h), diaria: !curto, horasExcedentes: R(ex), valor: R((curto ? 0 : valorDiaria) + ex * vh) });
  });
  var prov = [], desc = [];
  var add = function (l, d, ref, v) { v = R(v); if (v > 0) l.push({ descricao: d, ref: ref, valor: v, tributavel: false }); };
  var hh = function (h) { var m = Math.round(h * 60); return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2) + 'h'; };
  add(prov, 'Diárias', inteiras + ' × ' + valorDiaria.toFixed(2), inteiras * valorDiaria);
  add(prov, 'Meias-diárias', meias + ' × ' + (valorDiaria / 2).toFixed(2), meias * valorDiaria / 2);
  add(prov, 'Horas excedentes', hh(hExtra), hExtra * (valorDiaria / p.tercJornada));
  (avulsos || []).forEach(function (a) { if (a.tipo === 'Provento') add(prov, a.descricao, 'avulso', a.valor); });
  if (adiantamento) add(desc, 'Adiantamentos', 'avulsos', adiantamento);
  (avulsos || []).forEach(function (a) { if (a.tipo === 'Desconto') add(desc, a.descricao, 'avulso', a.valor); });
  dias.sort(function (a, b) { return a.data < b.data ? -1 : 1; });
  if (dias.length) { var alvo = R(inteiras * valorDiaria) + R(hExtra * vh), soma = dias.reduce(function (s, x) { return s + x.valor; }, 0); dias[dias.length - 1].valor = R(dias[dias.length - 1].valor + alvo - soma); } // fecha centavos
  var bruto = R(prov.reduce(function (s, x) { return s + x.valor; }, 0));
  var td = R(desc.reduce(function (s, x) { return s + x.valor; }, 0));
  return { tipo: 'Diaria', valorDiaria: valorDiaria, proventos: prov, descontos: desc, bruto: bruto, totalDescontos: td,
    liquido: R(Math.max(0, bruto - td)), fgts: 0, inss: 0, irrf: 0, referencias: { diarias: inteiras, meias: meias, horasExtras: R(hExtra) },
    valorHora: R(vh), dias: dias };
}

// ---------- avulsos ----------

function folhaAvulsosMes_(mesAno) {
  var dados = obterDadosAba_(FOLHA_ABAS.AVULSOS), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== mesAno) continue;
    var fid = String(dados[i][2]);
    (mapa[fid] || (mapa[fid] = [])).push({ id: dados[i][0], tipo: dados[i][3], descricao: dados[i][4], valor: Number(dados[i][5]) || 0, tributavel: dados[i][6] === true || dados[i][6] === 'TRUE' });
  }
  return mapa;
}

function folhaSalvarAvulso(token, d) {
  var usuario = exigirPermissao_(token, 'rh', 'editar');
  if (!d || !/^\d{4}-\d{2}$/.test(d.mesAno || '') || !d.funcionarioId) throw new Error('Dados inválidos.');
  if (['Provento', 'Desconto'].indexOf(d.tipo) < 0) throw new Error('Tipo inválido.');
  var valor = arredondarMoeda_(Number(d.valor) || 0);
  if (!(valor > 0) || !String(d.descricao || '').trim()) throw new Error('Informe descrição e valor.');
  if (folhaEstaLancado_(String(d.funcionarioId), d.mesAno)) throw new Error('A folha deste funcionário já foi lançada neste mês.');
  obterPlanilha_().getSheetByName(FOLHA_ABAS.AVULSOS).appendRow([Utilities.getUuid(), "'" + d.mesAno, String(d.funcionarioId), d.tipo,
    String(d.descricao).trim(), valor, d.tipo === 'Provento' ? !!d.tributavel : false, usuario.email, new Date()]);
  invalidarCacheAba_(FOLHA_ABAS.AVULSOS);
  return { sucesso: true };
}

function folhaExcluirAvulso(token, id) {
  exigirPermissao_(token, 'rh', 'editar');
  var aba = obterPlanilha_().getSheetByName(FOLHA_ABAS.AVULSOS);
  var v = aba.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] === id) {
      if (folhaEstaLancado_(String(v[i][2]), String(v[i][1]))) throw new Error('Folha já lançada; não é possível excluir.');
      aba.deleteRow(i + 1); invalidarCacheAba_(FOLHA_ABAS.AVULSOS); return { sucesso: true };
    }
  }
  throw new Error('Lançamento avulso não encontrado.');
}

// ---------- cálculos ----------

function folhaInss_(base, faixas) {
  var total = 0, anterior = 0;
  for (var i = 0; i < faixas.length; i++) {
    var teto = faixas[i].ate;
    if (base <= anterior) break;
    total += (Math.min(base, teto) - anterior) * faixas[i].aliq / 100;
    anterior = teto;
  }
  return Math.floor(total * 100) / 100; // trunca centavos, como a contabilidade
}

function folhaIrTabela_(base, faixas) {
  if (base <= 0) return 0;
  for (var i = 0; i < faixas.length; i++) {
    if (!faixas[i].ate || base <= faixas[i].ate) return Math.max(0, base * faixas[i].aliq / 100 - faixas[i].deduzir);
  }
  var u = faixas[faixas.length - 1];
  return Math.max(0, base * u.aliq / 100 - u.deduzir);
}

// IRRF mensal 2026: menor entre deduções legais e desconto simplificado, depois o redutor (Lei 15.270/2025).
function folhaIrrf_(rendTributavel, inss, dependentes, p) {
  var baseLegal = rendTributavel - inss - dependentes * p.dependente;
  var baseSimp = rendTributavel - p.simplificado;
  var irLegal = folhaIrTabela_(baseLegal, p.irrf), irSimp = folhaIrTabela_(baseSimp, p.irrf);
  var usaSimp = irSimp < irLegal;
  var ir = usaSimp ? irSimp : irLegal;
  var reducao = 0;
  if (rendTributavel <= p.redutorIsentoAte) reducao = Math.min(ir, p.redutorMaxIsento);
  else if (rendTributavel <= p.redutorAte) reducao = Math.min(ir, Math.max(0, p.redutorA - p.redutorB * rendTributavel));
  return { valor: arredondarMoeda_(Math.max(0, ir - reducao)), base: arredondarMoeda_(usaSimp ? baseSimp : baseLegal), simplificado: usaSimp, reducao: arredondarMoeda_(reducao) };
}

function folhaSalarioHora_() {
  var fx = obterDadosAba_(CONFIG.ABAS.FUNCOES), porFuncao = {};
  for (var f = 1; f < fx.length; f++) porFuncao[fx[f][0]] = Number(fx[f][2]) || 0;
  var fn = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS), mapa = {};
  for (var i = 1; i < fn.length; i++) mapa[String(fn[i][0])] = (Number(fn[i][15]) || 0) > 0 ? Number(fn[i][15]) : (porFuncao[fn[i][3]] || 0);
  return mapa;
}

function folhaAdiantamentosPendentes_(mesAno) {
  var dados = obterDadosAba_(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS), mapa = {};
  for (var a = 1; a < dados.length; a++) {
    if (folhaMesRef_(dados[a][4]) !== mesAno || dados[a][9]) continue;
    var fid = String(dados[a][1]);
    mapa[fid] = arredondarMoeda_((mapa[fid] || 0) + (Number(dados[a][2]) || 0));
  }
  return mapa;
}

function folhaLancadosMes_(mesAno) {
  var dados = obterDadosAba_(FOLHA_ABAS.FECHAMENTO), mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== mesAno) continue;
    try { mapa[String(dados[i][2])] = JSON.parse(dados[i][9]); } catch (e) { mapa[String(dados[i][2])] = null; }
  }
  return mapa;
}

function folhaEstaLancado_(fid, mesAno) { return folhaLancadosMes_(mesAno).hasOwnProperty(fid); }

// Calendário do mês: dias úteis e descansos (domingos + feriados).
function folhaCalendario_(mesAno, p, regsTodos) {
  var feriados = {};
  (p.feriados || []).forEach(function (d) { if (d.slice(0, 7) === mesAno) feriados[d] = true; });
  Object.keys(regsTodos || {}).forEach(function (fid) {
    Object.keys(regsTodos[fid]).forEach(function (d) { var r = regsTodos[fid][d]; if (r.feriado || r.situacao === 'Feriado') feriados[d] = true; });
  });
  var dias = freqDiasDoMes_(mesAno), domingos = 0, ferNaoDom = 0;
  dias.forEach(function (d) {
    var dow = new Date(d + 'T00:00:00').getDay();
    if (dow === 0) domingos++; else if (feriados[d]) ferNaoDom++;
  });
  return { diasUteis: dias.length - domingos - ferNaoDom, descansos: domingos + ferNaoDom, feriados: feriados };
}

function folhaCalcularClt_(func, regs, sh, dependentes, avulsos, adiantamento, p, cal, he, pericPct, pericIndividual) {
  var t = { hn: 0, h50: 0, h100: 0, hnot: 0, diasAtest: 0, semanasFalta: {} };
  Object.keys(regs).forEach(function (d) {
    var r = regs[d];
    t.hn += r.horasNormais; t.h50 += r.horasExtra50; t.h100 += r.horasExtra100; t.hnot += r.horasNoturnas;
    if (r.situacao === 'Atestado' || r.situacao === 'Falta justificada') t.diasAtest++;
    if (r.situacao === 'Falta') {
      var dt = new Date(d + 'T00:00:00'); dt.setDate(dt.getDate() - dt.getDay());
      t.semanasFalta[Utilities.formatDate(dt, Session.getScriptTimeZone(), 'yyyy-MM-dd')] = true;
    }
  });
  var R = arredondarMoeda_;
  var n2 = function (x) { return (Math.round((Number(x) || 0) * 100) / 100).toFixed(2).replace('.', ','); };
  var hAtest = p.pagarAtestado ? t.diasAtest * he.jornadaNormalHoras : 0;
  var fatorNot = p.horaNoturnaReduzida ? 60 / 52.5 : 1;
  // valores-base (modelo do holerite da contabilidade)
  var vSal = R(t.hn * sh), vAtest = R(hAtest * sh);
  var v50 = R(t.h50 * sh * (1 + he.percentualExtra50 / 100)), v100 = R(t.h100 * sh * (1 + he.percentualExtra100 / 100));
  var vRed = R(t.hnot * (fatorNot - 1) * sh), vNot = R(t.hnot * fatorNot * sh * he.percentualNoturno / 100);
  var vPer = Math.floor((vSal + vAtest) * (pericPct || 0)) / 100; // trunca como a contabilidade
  var fDsr = p.dsrPercentual > 0 ? p.dsrPercentual / 100 : (cal.diasUteis > 0 ? cal.descansos / cal.diasUteis : 0);
  var perdidos = Math.min(cal.descansos, Object.keys(t.semanasFalta).length);
  if (cal.descansos > 0 && perdidos) fDsr = fDsr * (cal.descansos - perdidos) / cal.descansos;
  var dSal = R((vSal + vAtest) * fDsr), d50 = R(v50 * fDsr), d100 = R(v100 * fDsr), dNot = R((vNot + vRed) * fDsr);
  var avTrib = 0, avNao = [];
  (avulsos || []).forEach(function (a) { if (a.tipo === 'Provento') { if (a.tributavel) avTrib += a.valor; else avNao.push(a); } });
  var rem = R(vSal + vAtest + v50 + v100 + vRed + vNot + vPer + dSal + d50 + d100 + dNot + avTrib);
  // base de férias/13º como a contabilidade: remuneração sem o valor das horas extras (o DSR sobre HE entra)
  var baseFer = R(rem - v50 - v100);
  var vFer = p.feriasDecimoMensal ? R(baseFer / 12) : 0, vTerco = R(vFer / 3), v13 = p.feriasDecimoMensal ? R(baseFer / 12) : 0;

  var prov = [], desc = [];
  var add = function (lista, cod, descr, ref, valor, trib) { valor = R(valor); if (valor > 0) lista.push({ codigo: cod, descricao: descr, ref: ref, valor: valor, tributavel: trib !== false }); return valor; };
  var refDsr = n2(fDsr * 100);
  add(prov, 1, 'Salario', n2(t.hn), vSal);
  add(prov, 5, 'Faltas Justificadas / Atestado', n2(hAtest), vAtest);
  add(prov, 30, 'DSR Sobre Salario', refDsr, dSal);
  add(prov, 30, 'DSR Sobre Horas Extras ' + he.percentualExtra50 + '%', refDsr, d50);
  add(prov, 31, 'DSR Sobre Horas Extras ' + he.percentualExtra100 + '%', refDsr, d100);
  add(prov, 32, 'DSR Sobre Adic. Noturno', refDsr, dNot);
  add(prov, 40, 'Ferias', '1,00', vFer);
  add(prov, 50, '1/3 Ferias', '33,33', vTerco);
  add(prov, 73, '13º Salario Proporcional', '1,00', v13);
  add(prov, 170, 'Horas Extras ' + he.percentualExtra50 + '%', n2(t.h50), v50);
  add(prov, 171, 'Horas Extras ' + he.percentualExtra100 + '%', n2(t.h100), v100);
  add(prov, 180, 'Hora Noturna Reduzida', n2(t.hnot * (fatorNot - 1)), vRed);
  add(prov, 181, 'Adicional Noturno ' + he.percentualNoturno + '%', n2(t.hnot * fatorNot), vNot);
  add(prov, 257, 'Adc. Periculosidade', n2(pericPct), vPer);
  (avulsos || []).forEach(function (a, i) { if (a.tipo === 'Provento') add(prov, 300 + i, a.descricao, '', a.valor, a.tributavel); });

  var baseInss = R(rem + vFer + vTerco), inss = folhaInss_(baseInss, p.inss), inss13 = folhaInss_(v13, p.inss);
  var irMes = folhaIrrf_(rem, inss, dependentes, p);
  var irFer = vFer ? folhaIrrf_(R(vFer + vTerco), 0, 0, p) : { valor: 0, base: 0 };
  var base13 = R(v13 - inss13 - dependentes * p.dependente), ir13 = v13 ? R(folhaIrTabela_(base13, p.irrf)) : 0;
  add(desc, 500, 'Inss', baseInss ? n2(inss / baseInss * 100) : '', inss);
  add(desc, 501, 'I.n.s.s. Sobre 13º sal.', v13 ? n2(inss13 / v13 * 100) : '', inss13);
  add(desc, 600, 'IRRF' + (irMes.simplificado ? ' (simplificado)' : ''), '', irMes.valor);
  add(desc, 601, 'IRRF Ferias', '', irFer.valor);
  add(desc, 602, 'IRRF 13º Salario', '', ir13);
  if (adiantamento) add(desc, 900, 'Adiantamentos', '', adiantamento);
  (avulsos || []).forEach(function (a, i) { if (a.tipo === 'Desconto') add(desc, 910 + i, a.descricao, '', a.valor); });

  var bruto = R(prov.reduce(function (s, x) { return s + x.valor; }, 0));
  var totalDesc = R(desc.reduce(function (s, x) { return s + x.valor; }, 0));
  var baseFgts = R(baseInss + v13);
  return {
    tipo: 'CLT', salarioHora: sh, dependentes: dependentes, periculosidade: pericPct || 0, periculosidadeIndividual: pericIndividual,
    proventos: prov, descontos: desc, bruto: bruto, totalDescontos: totalDesc, liquido: R(Math.max(0, bruto - totalDesc)),
    baseInss: baseInss, baseInss13: v13, baseIrrf: irMes.base, baseIrrfFerias: R(vFer + vTerco), baseIrrf13: v13 ? base13 : 0,
    baseFgts: baseFgts, fgts: Math.floor(baseFgts * p.fgts) / 100, deducaoDep: R(dependentes * p.dependente),
    inss: R(inss + inss13), irrf: R(irMes.valor + irFer.valor + ir13),
    referencias: { horasNormais: R(t.hn), he50: R(t.h50), he100: R(t.h100), noturnas: R(t.hnot), diasUteis: cal.diasUteis, descansos: cal.descansos, descansosPerdidos: perdidos, dsr: R(fDsr * 100) }
  };
}

function folhaMontarMes_(mesAno) {
  var p = folhaParametros_(), he = obterConfigHorasExtras_();
  var esp = obterEspelhoParaFolha_(mesAno);
  var cal = folhaCalendario_(mesAno, p, esp.registros);
  var sh = folhaSalarioHora_(), deps = folhaLerConfig_('dependentes', {});
  var vhTerc = folhaValorHoraTerc_(), diarias = folhaLerConfig_('diarias', {});
  var chRdo = folhaCustoHoraRdo_(mesAno);
  var pix = folhaLerConfig_('pix', {});
  var pericFun = folhaLerConfig_('periculosidadeFuncao', {}), pericInd = folhaLerConfig_('periculosidade', {});
  var avulsos = folhaAvulsosMes_(mesAno), adto = folhaAdiantamentosPendentes_(mesAno), lancados = folhaLancadosMes_(mesAno);
  var simplificados = {};
  calcularValoresFolhaMes_(mesAno).forEach(function (it) { simplificados[String(it.id)] = it; });
  var itens = [];
  esp.funcionarios.forEach(function (f) {
    var regs = esp.registros[f.id] || {};
    var base = { id: f.id, nome: f.nome, cpf: f.cpf, funcao: f.funcao, admissao: f.admissao, vinculo: f.vinculo, avulsos: avulsos[f.id] || [] };
    if (lancados.hasOwnProperty(f.id)) {
      if (lancados[f.id]) { var snap = lancados[f.id]; snap.lancado = true; snap.avulsos = base.avulsos; itens.push(snap); }
      return;
    }
    var calc;
    if (f.vinculo === 'Proprio') {
      if (!f.ativo && !Object.keys(regs).length) return;
      var ind = pericInd.hasOwnProperty(f.id) ? Number(pericInd[f.id]) : null;
      calc = folhaCalcularClt_(f, regs, sh[f.id] || 0, Number(deps[f.id]) || 0, avulsos[f.id], adto[f.id] || 0, p, cal, he,
        ind !== null ? ind : (Number(pericFun[f.funcaoId]) || 0), ind);
    } else if (f.vinculo === 'Terceirizado') {
      if (!Object.keys(regs).length) return;
      var vd = Number(diarias[f.id]) || arredondarMoeda_((vhTerc[f.id] || chRdo[f.id] || 0) * p.tercJornada);
      calc = folhaCalcularTerc_(regs, vd, p, adto[f.id] || 0, avulsos[f.id]);
    } else {
      var s = simplificados[f.id];
      if (!s || !(s.valor > 0)) return;
      var desc = [];
      if (adto[f.id]) desc.push({ descricao: 'Adiantamentos', ref: 'avulsos', valor: adto[f.id] });
      (avulsos[f.id] || []).forEach(function (a) { if (a.tipo === 'Desconto') desc.push({ descricao: a.descricao, ref: 'avulso', valor: a.valor }); });
      var prov = [{ descricao: 'Pagamento apontado nos RDOs', ref: rotuloVinculo_(f.vinculo), valor: arredondarMoeda_(s.valor), tributavel: false }];
      (avulsos[f.id] || []).forEach(function (a) { if (a.tipo === 'Provento') prov.push({ descricao: a.descricao, ref: 'avulso', valor: a.valor, tributavel: false }); });
      var bruto = arredondarMoeda_(prov.reduce(function (x, y) { return x + y.valor; }, 0));
      var td = arredondarMoeda_(desc.reduce(function (x, y) { return x + y.valor; }, 0));
      calc = { tipo: 'Simplificado', proventos: prov, descontos: desc, bruto: bruto, totalDescontos: td, liquido: arredondarMoeda_(Math.max(0, bruto - td)), fgts: 0, inss: 0, irrf: 0 };
    }
    Object.keys(calc).forEach(function (k) { base[k] = calc[k]; });
    base.lancado = false;
    itens.push(base);
  });
  itens.sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome)); });
  var emp = obterDadosAba_(CONFIG.ABAS.EMPRESA)[1] || [];
  itens.forEach(function (it, i) { it.codigo = i + 1; it.pix = pix[String(it.id)] || ''; });
  return { itens: itens, calendario: { diasUteis: cal.diasUteis, descansos: cal.descansos }, empresa: emp[1] || CONFIG.NOME_EMPRESA,
    empresaInfo: { razao: emp[1] || CONFIG.NOME_EMPRESA, cnpj: emp[3] || '', endereco: emp[6] || '', cidade: emp[7] || '', uf: emp[8] || '' } };
}

// ---------- API do front ----------

function folhaCalcularMes(token, mesAno) {
  exigirPermissao_(token, 'rh', 'ver');
  freqValidarMes_(mesAno);
  return folhaMontarMes_(mesAno);
}

function folhaLancarMes(token, mesAno, opcoes) {
  var usuario = exigirPermissao_(token, 'rh', 'criar');
  freqValidarMes_(mesAno);
  opcoes = opcoes || {};
  var pctAdto = Math.max(0, Math.min(100, Number(opcoes.percentualAdiantamento) || 0));
  var diaAdto = Math.max(1, Math.min(28, Number(opcoes.diaAdiantamento) || 20));
  var diaSaldo = Math.max(1, Math.min(28, Number(opcoes.diaSaldo) || 5));
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var p = folhaParametros_();
    var mes = folhaMontarMes_(mesAno);
    var jaFin = {};
    var lanc = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
    for (var l = 1; l < lanc.length; l++) if (lanc[l][11] === 'FolhaPagamento') jaFin[lanc[l][12]] = true;
    var pd = mesAno.split('-'), ano = Number(pd[0]), mi = Number(pd[1]) - 1;
    var vAdto = new Date(ano, mi, diaAdto), vSaldo = new Date(ano, mi + 1, diaSaldo), vGuia = new Date(ano, mi + 1, p.diaVencimentoGuias);
    var linhas = [], fech = [], ids = [], tot = { fgts: 0, inss: 0, irrf: 0 };
    var linha = function (cat, descr, valor, venc, fav, chave) {
      return [Utilities.getUuid(), 'Saida', cat, '', descr, arredondarMoeda_(valor), new Date(), venc, 'Aberto', '', fav, 'FolhaPagamento', chave, usuario.id, new Date()];
    };
    var ids = opcoes.ids && opcoes.ids.length ? opcoes.ids.map(String) : null, lote = Utilities.formatDate(new Date(), 'GMT', 'yyyyMMddHHmmss');
    mes.itens.forEach(function (it) {
      if (it.lancado) return;
      if (ids && ids.indexOf(String(it.id)) < 0) return;
      var chave = it.id + '_' + mesAno;
      if (jaFin[chave] || !(it.liquido > 0 || it.bruto > 0)) return;
      var cat = it.tipo === 'CLT' ? 'Salário' : rotuloVinculo_(it.vinculo);
      var rot = it.tipo === 'CLT' ? 'Salário' : 'Pagamento';
      if (pctAdto > 0 && it.liquido > 0) {
        var adto = arredondarMoeda_(it.liquido * pctAdto / 100);
        linhas.push(linha(cat, 'Adiantamento - ' + it.nome + ' (' + mesAno + ')', adto, vAdto, it.nome, chave));
        linhas.push(linha(cat, 'Saldo - ' + it.nome + ' (' + mesAno + ')', it.liquido - adto, vSaldo, it.nome, chave));
      } else if (it.liquido > 0) {
        linhas.push(linha(cat, rot + ' - ' + it.nome + ' (' + mesAno + ')', it.liquido, vSaldo, it.nome, chave));
      }
      tot.fgts += it.fgts || 0; tot.inss += it.inss || 0; tot.irrf += it.irrf || 0;
      var snap = JSON.parse(JSON.stringify(it)); delete snap.avulsos;
      fech.push([Utilities.getUuid(), "'" + mesAno, it.id, it.nome, it.tipo, it.bruto, it.totalDescontos, it.liquido, it.fgts || 0, JSON.stringify(snap), usuario.email, new Date()]);
      ids.push(it.id);
    });
    if (tot.fgts > 0 && true) linhas.push(linha('Encargos', 'FGTS ' + mesAno, tot.fgts, vGuia, 'FGTS Digital', 'GUIA_FGTS_' + mesAno + '_' + lote));
    if (tot.inss > 0 && true) linhas.push(linha('Encargos', 'INSS retido empregados ' + mesAno, tot.inss, vGuia, 'Receita Federal (DCTFWeb)', 'GUIA_INSS_' + mesAno + '_' + lote));
    if (tot.irrf > 0 && true) linhas.push(linha('Encargos', 'IRRF retido ' + mesAno, tot.irrf, vGuia, 'Receita Federal (DCTFWeb)', 'GUIA_IRRF_' + mesAno + '_' + lote));
    var planilha = obterPlanilha_();
    if (linhas.length) {
      var abaL = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      abaL.getRange(abaL.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
    }
    if (fech.length) {
      var abaF = planilha.getSheetByName(FOLHA_ABAS.FECHAMENTO);
      abaF.getRange(abaF.getLastRow() + 1, 1, fech.length, fech[0].length).setValues(fech);
      invalidarCacheAba_(FOLHA_ABAS.FECHAMENTO);
    }
    if (ids.length) {
      var abaA = planilha.getSheetByName(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
      var va = abaA.getDataRange().getValues();
      for (var a = 1; a < va.length; a++) {
        if (folhaMesRef_(va[a][4]) === mesAno && !va[a][9] && ids.indexOf(String(va[a][1])) >= 0) abaA.getRange(a + 1, 10).setValue(new Date());
      }
      invalidarCacheAba_(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
    }
    registrarLog_(usuario.id, usuario.email, 'LANCAR_FOLHA_CLT', mesAno + ' - ' + ids.length + ' funcionário(s), ' + linhas.length + ' lançamento(s)');
    return { sucesso: true, funcionarios: ids.length, lancamentos: linhas.length };
  } finally {
    lock.releaseLock();
  }
}

// Reabre a folha de um funcionário (apaga o fechamento; os lançamentos no Financeiro devem ser excluídos lá).
function folhaReabrirFuncionario(token, mesAno, funcionarioId) {
  var usuario = exigirPermissao_(token, 'rh', 'excluir');
  var aba = obterPlanilha_().getSheetByName(FOLHA_ABAS.FECHAMENTO);
  var v = aba.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (String(v[i][1]) === mesAno && String(v[i][2]) === String(funcionarioId)) aba.deleteRow(i + 1);
  invalidarCacheAba_(FOLHA_ABAS.FECHAMENTO);
  registrarLog_(usuario.id, usuario.email, 'REABRIR_FOLHA', mesAno + ' ' + funcionarioId);
  return { sucesso: true };
}



// Custo-hora apontado nos RDOs do mês (fallback quando o cadastro não tem valor-hora).
function folhaCustoHoraRdo_(mesAno) {
  var diarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA), doMes = {};
  for (var r = 1; r < diarios.length; r++) if (freqDataIso_(diarios[r][3]).slice(0, 7) === mesAno) doMes[String(diarios[r][0])] = true;
  var mdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA), mapa = {};
  for (var i = 1; i < mdo.length; i++) {
    var c = Number(mdo[i][4]) || 0;
    if (doMes[String(mdo[i][1])] && c > 0) mapa[String(mdo[i][2])] = c;
  }
  return mapa;
}






// A planilha converte '2026-10' em data (01/10 00:00 de Brasília); normaliza para AAAA-MM.
function folhaMesRef_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM');
  return String(v || '').slice(0, 7);
}


function folhaSalvarPix(token, funcionarioId, chave) {
  exigirPermissao_(token, 'rh', 'editar');
  var mapa = folhaLerConfig_('pix', {}), c = String(chave || '').trim();
  if (c) mapa[String(funcionarioId)] = c; else delete mapa[String(funcionarioId)];
  folhaGravarConfig_('pix', mapa);
  return { sucesso: true };
}




