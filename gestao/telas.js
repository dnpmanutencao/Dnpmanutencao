/* DNP Gestão — telas próprias: Obras (cronograma, diários), Frequência, Folha, Funil CRM, Treinamentos, EPI, Documentos, Resumo financeiro. */
var T = { mes: dataIso(Date.now()).slice(0, 7), proj: null, d: {}, func: null, opo: null, etapa: null, turma: null, dia: null };
function tCarrega(chave, fn, args, tela) { // busca no servidor e redesenha
  if (T.d[chave] !== undefined) return T.d[chave];
  T.d[chave] = null;
  if (navigator.onLine) sys(fn, args || []).then(function (r) { T.d[chave] = r; if (G.view === tela) render(); }).catch(function (e) { delete T.d[chave]; aviso(e.message, 'err'); });
  else aviso('Sem internet.', 'err');
  return null;
}
function tLimpa(prefixo) { Object.keys(T.d).forEach(function (k) { if (!prefixo || k.indexOf(prefixo) === 0) delete T.d[k]; }); }
function tCarregando() { return '<div class="card muted">Carregando...</div>'; }
function tH(t, sub) { return '<div class="card"><h2 style="margin:0">' + t + '</h2>' + (sub ? '<p class="muted" style="margin:4px 0 0">' + sub + '</p>' : '') + '</div>'; }
function tMesSel(tela) { return '<div class="card" style="display:flex;gap:8px;align-items:center"><label style="margin:0">Mês</label><input type="month" value="' + T.mes + '" onchange="T.mes=this.value;tLimpa();render()"></div>'; }
function tFn(fn, args, msg, depois) {
  if (!gOnline()) return Promise.reject();
  aviso(msg || 'Salvando...');
  return sys(fn, args).then(function (r) {
    if (r && typeof r === 'object' && r.url && !depois) { window.open(r.url, '_blank'); aviso('Pronto.', 'ok'); return r; }
    aviso((r && r.mensagem) || 'Feito.', 'ok'); if (depois) depois(r); return r;
  }).catch(function (e) { aviso(e.message, 'err'); throw e; });
}
// Gera o arquivo mostrando o progresso dentro do app; o PDF abre pelo toque no botão
// (aba em branco aberta antes da hora trava no celular).
function tPdf(fn, args) {
  if (!gOnline() || $('t-pdf')) return;
  var d = document.createElement('div'), ini = Date.now(); d.id = 't-pdf';
  d.style.cssText = 'position:fixed;inset:0;z-index:20;background:#0008;display:flex;align-items:center;justify-content:center;padding:20px';
  var caixa = function (html) { d.innerHTML = '<div class="card" style="width:100%;max-width:380px;margin:0;text-align:center">' + html + '</div>'; };
  var seg = function () { return Math.round((Date.now() - ini) / 1000); };
  var fechar = '<button class="btn sec" style="margin-top:8px" onclick="tPdfFechar()">Fechar</button>';
  caixa('<h2 style="font-size:16px">Gerando PDF...</h2><p class="muted"><span id="t-pdf-s">0</span> s. Deixe o app aberto.</p>');
  document.body.appendChild(d);
  var rel = setInterval(function () { var e = $('t-pdf-s'); if (e) e.textContent = seg(); }, 1000);
  return sys(fn, args).then(function (r) {
    clearInterval(rel);
    var u = r && (r.url || r.link || r);
    if (typeof u !== 'string' || !/^https?:/.test(u)) { caixa('<h2 style="font-size:16px">Arquivo gerado</h2>' + fechar); return; }
    caixa('<h2 style="font-size:16px">PDF pronto</h2><p class="muted">Gerado em ' + seg() + ' s.</p><a class="btn lar" target="_blank" rel="noopener" href="' + esc(u) + '" onclick="setTimeout(tPdfFechar, 500)" style="display:block;box-sizing:border-box;text-align:center;text-decoration:none;padding:12px;border-radius:10px">📄 Abrir PDF</a>' + fechar);
  }).catch(function (e) { clearInterval(rel); caixa('<h2 style="font-size:16px">Não foi possível gerar</h2><p class="muted">' + esc(e.message) + '</p>' + fechar); });
}
function tPdfFechar() { var d = $('t-pdf'); if (d) d.remove(); }
function tLi(onclick, titulo, badge, sub) { return '<li style="cursor:pointer;display:block" onclick="' + onclick + '"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + titulo + '</b>' + (badge ? aBadge(badge) : '') + '</div>' + (sub ? '<span class="muted" style="font-size:13px">' + sub + '</span>' : '') + '</li>'; }
function tBtn(txt, onclick, cls) { return '<button class="btn ' + (cls || '') + '" style="margin-top:8px" onclick="' + onclick + '">' + txt + '</button>'; }
function tId(s) { return String(s).replace(/'/g, "\\'"); }

// ================= OBRAS (hub) =================
function tTelaObras() {
  var l = tCarrega('projetos', 'listarProjetos', [], 'tObras');
  var h = gVoltar('auto') + tH('🏗️ Obras e projetos');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  var ord = { 'Em Andamento': 0, 'Planejamento': 1, 'Pausado': 2 };
  l = l.slice().sort(function (a, b) { return (ord[a.status] != null ? ord[a.status] : 9) - (ord[b.status] != null ? ord[b.status] : 9); });
  $('tela').innerHTML = h + '<div class="card"><input id="t-busca" placeholder="🔎 Buscar obra"><ul class="lista" id="t-lista"></ul></div>';
  var pinta = function () { var q = aSemAcento($('t-busca').value); $('t-lista').innerHTML = l.filter(function (p) { return !q || aSemAcento(JSON.stringify(p)).indexOf(q) >= 0; }).map(function (p) { return tLi("T.proj={id:'" + tId(p.id) + "',nome:this.dataset.n};gIr('tObra')\" data-n=\"" + esc(mTitulo(p)), esc(mTitulo(p)), p.status === 'Em Andamento' ? 'Em Execução' : p.status, esc(p.clienteNome || p.nomeCliente || '')); }).join(''); };
  $('t-busca').oninput = pinta; pinta();
}
function tTelaObra() {
  var p = T.proj; if (!p) return gIr('tObras');
  var o = tCarrega('proj_' + p.id, 'obterProjeto', [p.id], 'tObra');
  var h = gVoltar('tObras') + tH('🏗️ ' + esc(p.nome), o ? 'Status: ' + esc(o.status === 'Em Andamento' ? 'Em Execução' : o.status || '') : '');
  h += '<div class="card"><div class="grade">' +
    '<button class="bat" style="text-align:left;padding:14px" onclick="mdAbrirProjeto(T.proj.id, T.proj.nome)">📏 Medições<small>medir, PDF, faturar</small></button>' +
    '<button class="bat" style="text-align:left;padding:14px" onclick="gIr(\'tCrono\')">📊 Cronograma<small>etapas do orçamento</small></button>' +
    '<button class="bat" style="text-align:left;padding:14px" onclick="cmAbrirLista(T.proj.id, T.proj.nome)">🗓️ Cronograma manual<small>programado × executado</small></button>' +
    '<button class="bat" style="text-align:left;padding:14px" onclick="gIr(\'tDiarios\')">📒 Diários (RDO)<small>novo, lista e PDF</small></button>' +
    '<button class="bat" style="text-align:left;padding:14px" onclick="tObraStatus()">🚦 Status<small>executar, pausar, concluir</small></button></div></div>';
  if (o) {
    A.res = [o]; A.resFn = 'listarProjetos'; A.item = o; A.itemIdx = 0; A.info = aAnalisar([o]);
    if (o.orcamentoId) h += '<button class="btn sec" onclick="gAbrirOrc(\'' + tId(o.orcamentoId) + '\')">📄 Orçamento de origem</button>';
    h += '<button class="btn sec" onclick="gIr(\'autoItem\')">✏️ Editar dados da obra</button>';
  }
  $('tela').innerHTML = h;
}
function tObraStatus() {
  var st = [['Planejamento', 'Aprovado'], ['Em Andamento', 'Em Execução'], ['Pausado', 'Pausado'], ['Concluído', 'Concluído'], ['Faturado', 'Faturado'], ['Cancelado', 'Cancelado']];
  var s = prompt('Novo status:\n' + st.map(function (x, i) { return (i + 1) + ' - ' + x[1]; }).join('\n') + '\n\nDigite o número:');
  var i = parseInt(s, 10) - 1; if (!st[i]) return;
  tFn('atualizarStatusProjeto', [T.proj.id, st[i][0]], 'Atualizando...', function () { tLimpa('proj'); tLimpa('projetos'); render(); });
}
function tTelaCrono() {
  var p = T.proj; if (!p) return gIr('tObras');
  var c = tCarrega('crono_' + p.id, 'obterCronograma', [p.id], 'tCrono');
  var h = gVoltar('tObra') + tH('📊 Cronograma', esc(p.nome));
  if (!c) { $('tela').innerHTML = h + tCarregando(); return; }
  var et = c.etapas || c.itens || (Array.isArray(c) ? c : []);
  h += '<div class="card"><p class="muted" style="font-size:12px;margin:0 0 6px"><span style="display:inline-block;width:12px;height:8px;background:#9db7d9"></span> previsto &nbsp; <span style="display:inline-block;width:12px;height:8px;background:var(--laranja)"></span> realizado</p><ul class="lista">' + et.map(function (e, i) {
    var bp = e.barraPrevisto || {}, br = e.barraReal || {};
    return '<li style="display:block;cursor:pointer" onclick="tCronoEditar(' + i + ')"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc((e.numero ? e.numero + '. ' : '') + (e.nome || '')) + '</b><b>' + esc(mVal('percentual', e.percentualConcluido || 0)) + '%</b></div>' +
      '<div style="position:relative;height:16px;background:#eef1f5;border-radius:4px;margin:6px 0">' + (bp.larguraPct != null ? '<div style="position:absolute;top:2px;height:5px;left:' + bp.offsetPct + '%;width:' + Math.max(bp.larguraPct, 1) + '%;background:#9db7d9;border-radius:3px"></div>' : '') + (br.larguraPct != null ? '<div style="position:absolute;top:9px;height:5px;left:' + br.offsetPct + '%;width:' + Math.max(br.larguraPct, 1) + '%;background:var(--laranja);border-radius:3px"></div>' : '') + (c.hojePct != null ? '<div style="position:absolute;top:0;bottom:0;left:' + c.hojePct + '%;width:2px;background:#c62828"></div>' : '') + '</div>' +
      '<span class="muted" style="font-size:12px">Previsto: ' + mdData(e.dataInicioPrevista) + ' a ' + mdData(e.dataFimPrevista) + (e.dataInicioReal ? ' · Real: ' + mdData(e.dataInicioReal) + ' a ' + mdData(e.dataFimReal) : '') + '</span></li>';
  }).join('') + '</ul></div>' + tBtn('📄 PDF do cronograma', "tPdf('exportarCronogramaPdf',[T.proj.id])", 'lar');
  T.cronoEt = et; $('tela').innerHTML = h;
}
function tCronoEditar(i) {
  T.cronoI = i; var e = T.cronoEt && T.cronoEt[i]; if (!e) return gIr('tCrono');
  e = T.cronoEt[i], id = e.id || e.etapaId;
  var html = gVoltar('tCrono') + tH('Prazos da etapa', esc(e.nome || '')) + '<div class="card"><label>Início previsto</label><input type="date" id="tc-i" value="' + aIsoData(e.dataInicioPrevista) + '"><label>Fim previsto</label><input type="date" id="tc-f" value="' + aIsoData(e.dataFimPrevista) + '">' +
    '<label style="display:flex;gap:8px;align-items:center;color:var(--texto);margin-top:10px"><input type="checkbox" id="tc-h" style="width:auto"' + (e.apontarPorHoras ? ' checked' : '') + '> Apontar por horas (mão de obra)</label>' +
    tBtn('Salvar', 'tCronoSalvar()', 'lar') + '</div>';
  T.cronoSel = { id: id, horas: !!e.apontarPorHoras };
  G.view = 'tCronoEd'; $('tela').innerHTML = html;
  T.cronoSel.ok = 1;
}
function tCronoSalvar() {
  var s = T.cronoSel, hrs = $('tc-h').checked;
  tFn('atualizarCronogramaEtapa', [s.id, { dataInicioPrevista: $('tc-i').value, dataFimPrevista: $('tc-f').value }]).then(function () {
    return hrs !== s.horas ? sys('definirApontarPorHorasEtapa', [s.id, hrs]) : null;
  }).then(function () { tLimpa('crono_'); gIr('tCrono'); }).catch(function () {});
}
function tTelaDiarios() {
  var p = T.proj; if (!p) return gIr('tObras');
  var l = tCarrega('diar_' + p.id, 'listarDiariosObra', [p.id], 'tDiarios');
  var h = gVoltar('tObra') + tH('📒 Diários de obra', esc(p.nome) + ' · toque em Editar para corrigir o RDO ou anexar fotos');
  h += tBtn('➕ Novo RDO', 'tRdoNovo()', 'lar');
  h += tBtn('🧾 Relatório do período (para assinatura)', "gIr('tRelRdo')", 'sec');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  l = l.slice().sort(function (a, b) { return (Number(b.numero) || 0) - (Number(a.numero) || 0); });
  $('tela').innerHTML = h + '<div class="card"><ul class="lista">' + (l.length ? l.map(function (d, i) {
    return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>RDO nº ' + esc(d.numero) + ' · ' + mdData(d.dataIso || d.data) + '</b>' + (d.medido ? aBadge('Medido') : '') + '</div><span class="muted" style="font-size:13px">' + esc(d.clima || '') + (d.efetivo != null ? ' · Efetivo: ' + esc(d.efetivo) : '') + (d.custoMaoDeObraTotal ? ' · M.O.: ' + mdBrl(d.custoMaoDeObraTotal) : '') + '</span>' +
      (d.atividades ? '<p style="margin:6px 0;font-size:13px">' + esc(String(d.atividades).slice(0, 220)) + '</p>' : '') +
      ((d.etapas || []).length ? '<p class="muted" style="font-size:12px;margin:4px 0">' + d.etapas.map(function (e) { return esc(e.nomeEtapa || e.descricao || '') + (e.percentualAcumulado != null ? ' ' + esc(mVal('percentual', e.percentualAcumulado)) + '%' : ''); }).join(' · ') + '</p>' : '') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px"><button class="btn" style="padding:8px;flex:1" onclick="tRdoAbrir(\'' + tId(d.id) + '\')">' + (d.medido ? '📷 Fotos' : '✏️ Editar / 📷 Fotos') + ' (' + (d.fotos || []).length + ')</button><button class="btn sec" style="padding:8px;flex:1" onclick="tPdf(\'exportarDiarioObraPdf\',[T.proj.id,\'' + tId(d.id) + '\'])">📄 PDF</button></div></li>';
  }).join('') : '<li class="muted">Nenhum diário.</li>') + '</ul></div>';
}

// ================= FREQUÊNCIA =================
function tTelaFreq() {
  var l = tCarrega('freq_' + T.mes, 'listarResumoFrequencia', [T.mes], 'tFreq');
  var h = gVoltar('auto') + tH('📅 Frequência e ponto') + tMesSel();
  h += '<div class="card">' + tBtn('📨 Solicitações de ajuste do app', "tLimpa('ajustes');tLimpa('envErros');gIr('tAjustes')", 'lar') + tBtn('🔑 Acessos e PIN do app de campo', "tLimpa('acessos');gIr('tAcessos')", 'sec') + tBtn('📍 Local das obras (cerca do ponto)', "tLimpa('acessos');gIr('tLocais')", 'sec') + '</div>';
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  $('tela').innerHTML = h + '<div class="card"><input id="t-busca" placeholder="🔎 Buscar funcionário"><ul class="lista" id="t-lista"></ul></div>';
  var pinta = function () {
    var q = aSemAcento($('t-busca').value);
    $('t-lista').innerHTML = l.filter(function (r) { return !q || aSemAcento(JSON.stringify(r.funcionario || r)).indexOf(q) >= 0; }).map(function (r) {
      var f = r.funcionario || {}, t = r.totais || {};
      var resumo = Object.keys(t).filter(function (k) { return t[k] && typeof t[k] !== 'object'; }).slice(0, 5).map(function (k) { return esc(mRot(k)) + ': ' + esc(mVal(k, t[k])); }).join(' · ');
      return tLi("T.func={id:'" + tId(f.id) + "',nome:this.dataset.n};gIr('tEspelho')\" data-n=\"" + esc(f.nome || ''), esc(f.nome || ''), '', resumo);
    }).join('');
  };
  $('t-busca').oninput = pinta; pinta();
}
// Origem de cada marcação no espelho: R = RDO, B = batida no app, M = manual
var T_ORIG = { RDO: ['R', 'RDO', '#1565c0', '#e3f0fd'], App: ['B', 'Batida', '#1b7f3b', '#e6f6ec'], Manual: ['M', 'Manual', '#b35c00', '#fff1e0'] };
var T_HORAS = ['entrada1', 'saida1', 'entrada2', 'saida2', 'entrada3', 'saida3'];
function tOrigens(r) {
  var m = Array.isArray(r.origemMarcacoes) ? r.origemMarcacoes : [];
  return T_HORAS.map(function (k, j) { return r[k] ? (m[j] || r.origem || 'RDO') : ''; });
}
function tMarca(o) { var x = T_ORIG[o]; return x ? '<span title="' + x[1] + '" style="display:inline-block;min-width:15px;padding:0 3px;margin-left:2px;border-radius:4px;font-size:10px;font-weight:700;line-height:15px;text-align:center;color:' + x[2] + ';background:' + x[3] + '">' + x[0] + '</span>' : ''; }
function tMarcacoes(r) {
  var o = tOrigens(r);
  return [0, 2, 4].map(function (j) { return r[T_HORAS[j]] ? r[T_HORAS[j]] + tMarca(o[j]) + '–' + (r[T_HORAS[j + 1]] ? r[T_HORAS[j + 1]] + tMarca(o[j + 1]) : '…') : ''; }).filter(String).join('&nbsp;&nbsp; ');
}
function tLegendaOrigem() { return '<p class="muted" style="font-size:12px;margin:0 0 6px">' + ['RDO', 'App', 'Manual'].map(function (o) { return tMarca(o) + ' ' + T_ORIG[o][1]; }).join(' &nbsp; ') + '</p>'; }
function tTelaEspelho() {
  var f = T.func; if (!f) return gIr('tFreq');
  var e = tCarrega('esp_' + T.mes + f.id, 'obterEspelhoPonto', [T.mes, f.id], 'tEspelho');
  var h = gVoltar('tFreq') + tH('🕒 Espelho de ponto', esc(f.nome) + ' · ' + T.mes.split('-').reverse().join('/'));
  if (!e) { $('tela').innerHTML = h + tCarregando(); return; }
  T.esp = e;
  T.situacoes = e.situacoes || ['Trabalhado', 'Falta', 'Falta justificada', 'Atestado', 'Folga', 'Férias', 'Feriado', 'Afastado'];
  var t = e.totais || {};
  h += '<div class="card"><ul class="lista">' + Object.keys(t).filter(function (k) { return typeof t[k] !== 'object'; }).map(function (k) { return '<li><span>' + esc(mRot(k)) + '</span><b>' + esc(mVal(k, t[k])) + '</b></li>'; }).join('') + '</ul>' + tBtn('🖨️ Imprimir / PDF', 'tImprimirEspelho()', 'lar') + tBtn('🔑 Acesso / PIN do app', "T.acFid='" + tId(f.id) + "';T.acVolta='tEspelho';tLimpa('acessos');gIr('tAcesso')", 'sec') + '</div>';
  T.dias = e.dias || [];
  h += '<div class="card"><p class="muted" style="margin:0 0 6px">Toque num dia para corrigir</p>' + tLegendaOrigem() + '<ul class="lista">' + T.dias.map(function (d, i) {
    var r = d.registro || {}, bat = tMarcacoes(r);
    var sit = r.situacao || (bat ? 'Trabalhado' : '');
    return '<li style="cursor:pointer;display:block" onclick="T.dia=' + i + ';gIr(\'tDia\')"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + mdData(d.data) + ' <span class="muted" style="font-weight:400">' + esc(d.diaSemana || '') + '</span></b>' + (sit && sit !== 'Trabalhado' ? aBadge(sit) : '') + (tDiverge(d.comparar) ? '<span style="font-size:11px;font-weight:700;color:#b35c00;background:#fff1e0;border-radius:6px;padding:1px 6px">RDO ≠ batida</span>' : '') + '</div><span class="muted" style="font-size:13px">' + (bat || '—') + (r.horasTrabalhadas ? ' · ' + esc(r.horasTrabalhadas) + ' h' : '') + (r.horasExtra50 ? ' · HE50 ' + esc(r.horasExtra50) : '') + (r.horasExtra100 ? ' · HE100 ' + esc(r.horasExtra100) : '') + (r.feriado ? ' · Feriado' : '') + (r.observacao ? ' · ' + esc(r.observacao) : '') + '</span></li>';
  }).join('') + '</ul></div>';
  $('tela').innerHTML = h;
}

// Folha do espelho para imprimir ou salvar em PDF (mesmo layout do sistema web)
function tHHMM(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'string' && v.indexOf(':') >= 0) return v;
  var n = Number(v); if (isNaN(n)) return esc(String(v)); if (!n) return '';
  var h = Math.floor(n), m = Math.round((n - h) * 60); if (m === 60) { h++; m = 0; }
  return h + ':' + (m < 10 ? '0' : '') + m;
}
function tImprimirEspelho() {
  var e = T.esp; if (!e) { aviso('Abra o espelho primeiro.', 'err'); return; }
  var f = e.funcionario || T.func || {}, t = e.totais || {}, ma = String(e.mesAno || T.mes);
  var meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var mes = (meses[Number(ma.slice(5, 7)) - 1] || '') + ' de ' + ma.slice(0, 4);
  var br = function (s) { return s ? String(s).slice(0, 10).split('-').reverse().join('/') : ''; };
  var cols = ['entrada1', 'saida1', 'entrada2', 'saida2', 'entrada3', 'saida3'];
  var linhas = (e.dias || []).map(function (d) {
    var r = d.registro || {};
    return '<tr><td>' + br(d.data) + '</td><td>' + esc(d.diaSemana || '') + '</td><td>' + esc(d.obras || '') + '</td><td>' + esc(r.situacao || '') + '</td>' +
      cols.map(function (k, j) { return '<td>' + esc(r[k] || '') + (r[k] ? ' <sup>' + ((T_ORIG[tOrigens(r)[j]] || [''])[0]) + '</sup>' : '') + '</td>'; }).join('') +
      '<td>' + tHHMM(r.horasNormais) + '</td><td>' + tHHMM(r.horasExtra50) + '</td><td>' + tHHMM(r.horasExtra100) + '</td><td>' + tHHMM(r.horasNoturnas) + '</td></tr>';
  }).join('');
  var css = '#t-print{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;background:#fff;color:#000;overflow:auto;padding:16px;font-family:Arial,sans-serif;font-size:11px}' +
    '#t-print table{border-collapse:collapse;width:100%}#t-print td,#t-print th{border:1px solid #999;padding:3px;text-align:center;color:#000}' +
    '#t-print h2,#t-print p{margin:4px 0;color:#000}#t-print .ass{margin-top:50px;display:flex;justify-content:space-around}' +
    '#t-print .ass div{border-top:1px solid #000;width:40%;text-align:center;padding-top:4px}' +
    '#t-print .tp-bar{display:flex;gap:8px;margin-bottom:12px}#t-print .tp-bar button{flex:1;padding:12px;font-size:15px;border-radius:8px;border:0}' +
    '@media print{body>*:not(#t-print){display:none!important}#t-print{position:static;overflow:visible;padding:0}#t-print .tp-bar{display:none}@page{size:landscape;margin:10mm}}';
  var el = document.getElementById('t-print'); if (el) el.remove();
  el = document.createElement('div'); el.id = 't-print';
  el.innerHTML = '<style>' + css + '</style>' +
    '<div class="tp-bar"><button style="background:#0B1A2E;color:#fff" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>' +
    '<button style="background:#ddd;color:#000" onclick="document.getElementById(\'t-print\').remove()">Fechar</button></div>' +
    '<h2>Espelho de Ponto — ' + mes + '</h2><p><b>' + esc(e.empresa || '') + '</b></p>' +
    '<p>Funcionário: <b>' + esc(f.nome || '') + '</b> · Função: ' + esc(f.funcao || '-') + ' · CPF: ' + esc(f.cpf || '-') + ' · Admissão: ' + (br(f.admissao) || '-') + '</p>' +
    '<table><thead><tr><th>Data</th><th>Dia</th><th>Obra</th><th>Situação</th><th>Ent.1</th><th>Saí.1</th><th>Ent.2</th><th>Saí.2</th><th>Ent.3</th><th>Saí.3</th><th>Normais</th><th>HE50</th><th>HE100</th><th>Not.</th></tr></thead><tbody>' + linhas +
    '<tr style="font-weight:bold"><td colspan="10">Totais: ' + (t.diasTrabalhados || 0) + ' dias trab., ' + (t.faltas || 0) + ' faltas, ' + (t.faltasJustificadas || 0) + ' justificadas</td><td>' + tHHMM(t.horasNormais) + '</td><td>' + tHHMM(t.horasExtra50) + '</td><td>' + tHHMM(t.horasExtra100) + '</td><td>' + tHHMM(t.horasNoturnas) + '</td></tr></tbody></table>' +
    '<p style="font-size:10px;margin-top:6px">Origem das marcações: R = apontamento do RDO · B = batida no app de ponto · M = lançada ou alterada manualmente.</p>' +
    '<div class="ass"><div>Empregador</div><div>Empregado</div></div>';
  document.body.appendChild(el);
}

function tDiverge(c) { return !!(c && c.rdo && c.batida && c.rdo.join('|') !== c.batida.join('|')); }
var T_ROT_HORAS = ['Entrada 1', 'Saída 1', 'Entrada 2', 'Saída 2', 'Entrada 3', 'Saída 3'];
function tTelaDia() {
  var d = T.dias && T.dias[T.dia]; if (!d) return gIr('tEspelho');
  var r = d.registro || {}, c = d.comparar || {}, o = tOrigens(r);
  var chip = function (lado, j, orig) {
    var h = c[lado] && c[lado][j]; if (!h) return '<td style="color:#bbb;text-align:center">—</td>';
    var x = T_ORIG[orig];
    return '<td style="text-align:center"><button type="button" onclick="tDiaUsar(\'' + lado + '\',' + j + ')" style="width:auto;margin:0;padding:6px 8px;border-radius:6px;font-size:14px;font-weight:700;color:' + x[2] + ';background:' + x[3] + ';border:1px solid ' + x[2] + '55">' + esc(h) + '</button></td>';
  };
  var temCmp = c.rdo || c.batida;
  var tabela = '<table style="width:100%;border-collapse:collapse;font-size:13px;margin:6px 0"><thead><tr><th style="text-align:left">Marcação</th>' +
    (temCmp ? '<th>' + tMarca('RDO') + ' RDO</th><th>' + tMarca('App') + ' Batida</th>' : '') + '<th>Fica no espelho</th></tr></thead><tbody>' +
    T_HORAS.map(function (k, j) {
      return '<tr style="border-top:1px solid #eee"><td style="padding:4px 0">' + T_ROT_HORAS[j] + '</td>' + (temCmp ? chip('rdo', j, 'RDO') + chip('batida', j, 'App') : '') +
        '<td style="white-space:nowrap"><input type="time" id="td-h' + j + '" value="' + esc(r[k] || '') + '" style="width:96px;margin:0;padding:6px" oninput="tDiaMarca(' + j + ')"><span id="td-m' + j + '">' + tMarca(o[j]) + '</span></td></tr>';
    }).join('') + '</tbody></table>';
  $('tela').innerHTML = gVoltar('tEspelho') + tH('Corrigir dia ' + mdData(d.data), esc(T.func.nome)) + '<div class="card">' +
    (tDiverge(c) ? '<p style="margin:0 0 6px;font-size:13px;color:#b35c00"><b>O RDO e a batida estão diferentes.</b> Toque no horário que quer manter, ou use os botões abaixo.</p>' : '') +
    tLegendaOrigem() + tabela +
    (c.rdo && c.batida ? '<div style="display:flex;gap:8px">' + tBtn('Manter RDO', 'tDiaUsarLado(\'rdo\')', 'sec') + tBtn('Manter batida', 'tDiaUsarLado(\'batida\')', 'sec') + '</div>' : '') +
    '<label>Situação</label><select id="td-s">' + T.situacoes.map(function (s) { return '<option' + (s === (r.situacao || 'Trabalhado') ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
    '<label style="display:flex;gap:8px;align-items:center;color:var(--texto);margin-top:10px"><input type="checkbox" id="td-f" style="width:auto"' + (r.feriado ? ' checked' : '') + '> Feriado</label>' +
    '<label>Observação</label><textarea id="td-o" rows="2">' + esc(r.observacao || '') + '</textarea>' +
    tBtn('Salvar dia', 'tDiaSalvar()', 'lar') + tBtn('↩️ Restaurar dia (desfazer correções)', 'tDiaRestaurar()', 'sec') + '</div>';
}
// Origem prevista enquanto edita: igual à batida = B, igual ao RDO = R, senão M (o servidor confirma ao salvar)
function tDiaMarca(j) {
  var d = T.dias[T.dia], c = d.comparar || {}, r = d.registro || {}, h = $('td-h' + j).value, o = '';
  if (h) o = (c.batida && c.batida[j] === h) ? 'App' : (c.rdo && c.rdo[j] === h) ? 'RDO' : (h === r[T_HORAS[j]] ? tOrigens(r)[j] : 'Manual');
  $('td-m' + j).innerHTML = tMarca(o);
}
function tDiaUsar(lado, j) {
  var c = T.dias[T.dia].comparar || {}; if (!c[lado] || !c[lado][j]) return;
  $('td-h' + j).value = c[lado][j]; tDiaMarca(j);
}
function tDiaUsarLado(lado) {
  var c = T.dias[T.dia].comparar || {}; if (!c[lado]) return;
  T_HORAS.forEach(function (k, j) { $('td-h' + j).value = c[lado][j] || ''; tDiaMarca(j); });
  $('td-s').value = 'Trabalhado';
}
function tDiaSalvar() {
  var d = T.dias[T.dia], dados = { funcionarioId: T.func.id, data: aIsoData(d.data), situacao: $('td-s').value, feriado: $('td-f').checked, observacao: $('td-o').value };
  T_HORAS.forEach(function (k, j) { dados[k] = $('td-h' + j).value; });
  tFn('salvarDiaEspelho', [dados]).then(function () { tLimpa('esp_'); tLimpa('freq_'); gIr('tEspelho'); }).catch(function () {});
}
function tDiaRestaurar() {
  if (!confirm('Restaurar o dia com as batidas originais?')) return;
  tFn('restaurarDiaEspelho', [T.func.id, aIsoData(T.dias[T.dia].data)]).then(function () { tLimpa('esp_'); tLimpa('freq_'); gIr('tEspelho'); }).catch(function () {});
}

// ================= FOLHA =================
function tTelaFolha() {
  var f = tCarrega('folha_' + T.mes, 'folhaCalcularMes', [T.mes], 'tFolha');
  var h = gVoltar('auto') + tH('💵 Folha de pagamento') + tMesSel();
  if (!f) { $('tela').innerHTML = h + tCarregando(); return; }
  var it = f.itens || [], tb = 0, td = 0, tl = 0, pend = 0;
  it.forEach(function (x) { tb += +x.bruto || 0; td += +x.totalDescontos || 0; tl += +x.liquido || 0; if (!x.lancado) pend++; });
  h += '<div class="card"><ul class="lista"><li><span>Funcionários</span><b>' + it.length + '</b></li><li><span>Bruto</span><b>' + mdBrl(tb) + '</b></li><li><span>Descontos</span><b>' + mdBrl(td) + '</b></li><li><span>Líquido</span><b style="color:var(--laranja)">' + mdBrl(tl) + '</b></li>' + (f.calendario ? '<li><span>Dias úteis / descansos</span><b>' + esc(f.calendario.diasUteis) + ' / ' + esc(f.calendario.descansos) + '</b></li>' : '') + '</ul>' +
    (pend ? tBtn('💸 Lançar folha no financeiro (' + pend + ' pendente' + (pend > 1 ? 's' : '') + ')', 'tFolhaLancar()', 'lar') : '<p class="muted">Folha do mês já lançada.</p>') + '</div>';
  h += '<div class="card"><ul class="lista">' + it.map(function (x, i) {
    return tLi('T.folhaIdx=' + i + ";gIr('tFolhaFunc')", esc(x.nome), x.lancado ? 'Lançado' : 'Pendente', esc(x.funcao || '') + ' · Bruto ' + mdBrl(x.bruto) + ' · <b>Líquido ' + mdBrl(x.liquido) + '</b>');
  }).join('') + '</ul></div>';
  $('tela').innerHTML = h;
}
function tTelaFolhaFunc() {
  var f = T.d['folha_' + T.mes], x = f && f.itens[T.folhaIdx]; if (!x) return gIr('tFolha');
  var tab = function (l, cor) { return (l || []).map(function (p) { return '<li><span>' + esc(p.descricao) + (p.ref ? ' <span class="muted">(' + esc(p.ref) + ')</span>' : '') + '</span><b style="color:' + cor + '">' + mdBrl(p.valor) + '</b></li>'; }).join(''); };
  var h = gVoltar('tFolha') + tH(esc(x.nome), esc(x.funcao || '') + ' · ' + esc(x.vinculo || '') + (x.lancado ? ' · já lançado' : ''));
  h += '<div class="card"><h2 style="font-size:15px">Proventos</h2><ul class="lista">' + tab(x.proventos, '#1b7f3b') + '</ul><h2 style="font-size:15px;margin-top:10px">Descontos</h2><ul class="lista">' + tab(x.descontos, '#c62828') + '</ul>' +
    '<ul class="lista" style="margin-top:8px"><li><span>Bruto</span><b>' + mdBrl(x.bruto) + '</b></li><li><span>Descontos</span><b>' + mdBrl(x.totalDescontos) + '</b></li><li><span>Líquido</span><b style="color:var(--laranja)">' + mdBrl(x.liquido) + '</b></li><li><span>FGTS</span><b>' + mdBrl(x.fgts) + '</b></li><li><span>INSS / IRRF</span><b>' + mdBrl(x.inss) + ' / ' + mdBrl(x.irrf) + '</b></li></ul>' +
    tBtn('📄 Contracheque PDF', "tPdf('exportarContrachequePdf',[T.d['folha_'+T.mes].itens[T.folhaIdx].id,T.mes])", 'lar') + (x.lancado ? tBtn('↩️ Reabrir (desfazer lançamento)', 'tFolhaReabrir()', 'sec') : '') + '</div>';
  h += '<div class="card"><h2 style="font-size:15px">Avulsos do mês</h2><ul class="lista">' + ((x.avulsos || []).map(function (a) { return '<li><span>' + esc(a.tipo || '') + ' · ' + esc(a.descricao || '') + '</span><span><b>' + mdBrl(a.valor) + '</b> <a href="#" onclick="tFolhaExcluirAvulso(\'' + tId(a.id) + '\');return false" style="color:var(--erro)">🗑️</a></span></li>'; }).join('') || '<li class="muted">Nenhum</li>') + '</ul>' +
    '<div class="grade" style="margin-top:8px"><div><label>Tipo</label><select id="tf-t"><option>Provento</option><option>Desconto</option></select></div><div><label>Valor (R$)</label><input type="number" step="any" inputmode="decimal" id="tf-v"></div></div><label>Descrição</label><input id="tf-d" placeholder="Ex.: Bônus, vale, desconto de EPI"><label style="display:flex;gap:8px;align-items:center;color:var(--texto);margin-top:8px"><input type="checkbox" id="tf-tr" style="width:auto"> Tributável (entra no INSS/IRRF)</label>' + tBtn('+ Adicionar avulso', 'tFolhaAvulso()') + '</div>';
  if (x.tipo === 'Diaria') {
    var rf = x.referencias || {};
    h += '<div class="card"><h2 style="font-size:15px">💲 Valor da diária deste funcionário</h2>' +
      '<p class="muted" style="font-size:13px;margin:0 0 8px">Atual: <b>' + mdBrl(x.valorDiaria || 0) + '</b>' + (rf.diarias != null ? ' · ' + rf.diarias + ' diária(s) e ' + (rf.meias || 0) + ' meia(s) no mês' : '') + '. ' +
      'Sem valor próprio, o sistema usa o valor-hora do cadastro (ou do RDO) × a jornada padrão.</p>' +
      (x.lancado ? '<p class="muted" style="font-size:12px;color:var(--erro)">A folha deste funcionário já foi lançada: reabra para recalcular com o novo valor.</p>' : '') +
      '<label>Nova diária (R$)</label><input type="number" step="0.01" min="0" inputmode="decimal" id="tf-di" value="' + (x.valorDiaria || '') + '">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' + tBtn('Salvar diária', 'tFolhaDiaria()') + tBtn('Voltar ao valor automático', 'tFolhaDiaria(0)', 'sec') + '</div></div>';
  }
  h += '<div class="card"><h2 style="font-size:15px">Configurações do funcionário</h2><div class="grade">' +
    (x.tipo === 'CLT' ? '<div><label>Periculosidade (%)</label><input type="number" step="any" id="tf-pe" placeholder="0 ou 30"></div><div><label>Dependentes</label><input type="number" id="tf-de"></div>' : '') +
    '<div><label>Chave PIX</label><input id="tf-px" value="' + esc(x.pix || '') + '"></div></div>' +
    '<p class="muted" style="font-size:12px">Preencha só o que quiser mudar.</p>' + tBtn('Salvar configurações', 'tFolhaCfg()') + '</div>';
  $('tela').innerHTML = h;
}
function tFolhaRecalc() { tLimpa('folha_'); render(); }
function tFolhaAtual() { return T.d['folha_' + T.mes].itens[T.folhaIdx]; }
function tFolhaAvulso() {
  var v = Number($('tf-v').value); if (!v || !$('tf-d').value) return aviso('Informe valor e descrição.', 'err');
  tFn('folhaSalvarAvulso', [{ mesAno: T.mes, funcionarioId: tFolhaAtual().id, tipo: $('tf-t').value, valor: v, descricao: $('tf-d').value, tributavel: $('tf-tr').checked }]).then(tFolhaRecalc).catch(function () {});
}
function tFolhaExcluirAvulso(id) { if (confirm('Excluir este avulso?')) tFn('folhaExcluirAvulso', [id]).then(tFolhaRecalc).catch(function () {}); }
function tFolhaDiaria(valor) {
  var x = tFolhaAtual(), v = valor === 0 ? 0 : Number(String($('tf-di').value).replace(',', '.'));
  if (valor !== 0 && !(v > 0)) return aviso('Informe o valor da diária.', 'err');
  if (!gOnline()) return; aviso('Salvando...');
  sys('folhaSalvarDiaria', [x.id, v]).then(function () { aviso(v ? 'Diária de ' + x.nome + ' agora é ' + mdBrl(v) + '.' : 'Diária volta a ser calculada automaticamente.', 'ok'); tFolhaRecalc(); }).catch(function (e) { aviso(e.message, 'err'); });
}
function tFolhaCfg() {
  var id = tFolhaAtual().id, ps = [], val = function (k) { var e = $(k); return e ? e.value : ''; };
  if (val('tf-pe') !== '') ps.push(['folhaSalvarPericulosidade', [id, Number(val('tf-pe'))]]);
  if (val('tf-de') !== '') ps.push(['folhaSalvarDependentes', [id, Number(val('tf-de'))]]);
  if (val('tf-px') !== '' && val('tf-px') !== (tFolhaAtual().pix || '')) ps.push(['folhaSalvarPix', [id, val('tf-px')]]);
  if (!ps.length) return aviso('Nada para salvar.', 'err');
  if (!gOnline()) return; aviso('Salvando...');
  ps.reduce(function (p, c) { return p.then(function () { return sys(c[0], c[1]); }); }, Promise.resolve()).then(function () { aviso('Configurações salvas.', 'ok'); tFolhaRecalc(); }).catch(function (e) { aviso(e.message, 'err'); });
}
function tFolhaReabrir() { if (confirm('Reabrir a folha deste funcionário? Os lançamentos do financeiro dele neste mês serão desfeitos.')) tFn('folhaReabrirFuncionario', [T.mes, tFolhaAtual().id]).then(tFolhaRecalc).catch(function () {}); }
function tFolhaLancar() {
  var f = T.d['folha_' + T.mes], ids = f.itens.filter(function (x) { return !x.lancado; }).map(function (x) { return x.id; });
  var pct = prompt('Percentual de adiantamento (%)', '40'); if (pct === null) return;
  var da = prompt('Dia do adiantamento', '20'); if (da === null) return;
  var ds = prompt('Dia do pagamento do saldo (mês seguinte)', '5'); if (ds === null) return;
  if (!confirm('Lançar a folha de ' + ids.length + ' funcionário(s) no financeiro?')) return;
  tFn('folhaLancarMes', [T.mes, { percentualAdiantamento: Number(pct), diaAdiantamento: Number(da), diaSaldo: Number(ds), ids: ids }], 'Lançando folha...').then(tFolhaRecalc).catch(function () {});
}

// ================= FUNIL CRM =================
function tTelaFunil() {
  var et = tCarrega('funil_et', 'listarEtapasFunil', [], 'tFunil'), op = tCarrega('funil_op', 'listarOportunidades', [], 'tFunil');
  var h = gVoltar('auto') + tH('🎯 Funil de vendas');
  if (!et || !op) { $('tela').innerHTML = h + tCarregando(); return; }
  et = et.map(function (e) { return typeof e === 'object' ? (e.nome || e.etapa || e.id) : e; });
  var cont = {}, soma = {}; op.forEach(function (o) { cont[o.etapa] = (cont[o.etapa] || 0) + 1; soma[o.etapa] = (soma[o.etapa] || 0) + (+o.valorEstimado || 0); });
  if (!T.etapa || et.indexOf(T.etapa) < 0) T.etapa = et.filter(function (e) { return cont[e]; })[0] || et[0];
  h += '<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:8px">' + et.map(function (e) { return '<button class="btn ' + (e === T.etapa ? '' : 'sec') + '" style="width:auto;flex:0 0 auto;padding:8px 12px;font-size:13px" onclick="T.etapa=this.dataset.e;render()" data-e="' + esc(e) + '">' + esc(e) + ' (' + (cont[e] || 0) + ')</button>'; }).join('') + '</div>';
  var l = op.filter(function (o) { return o.etapa === T.etapa; });
  h += '<div class="card"><p class="muted" style="margin:0 0 6px">' + l.length + ' oportunidade(s) · ' + mdBrl(soma[T.etapa] || 0) + '</p>' + tBtn('+ Nova oportunidade', "T.novaOpo=1;aAbrirFnNova('criarOportunidade')", 'lar') + '<ul class="lista" style="margin-top:8px">' + (l.map(function (o) {
    return tLi("tAbrirOpo('" + tId(o.id) + "')", esc(o.titulo || ''), '', esc(o.nomeCliente || '') + ' · <b>' + mdBrl(o.valorEstimado) + '</b>' + (o.dataPrevisaoFechamento ? ' · prev. ' + mdData(o.dataPrevisaoFechamento) : '') + (o.nomeResponsavel ? ' · ' + esc(o.nomeResponsavel) : ''));
  }).join('') || '<li class="muted">Nada nesta etapa.</li>') + '</ul></div>';
  h += tBtn('📋 Minhas atividades pendentes', "gIr('tAtiv')", 'sec');
  $('tela').innerHTML = h;
}
function aAbrirFnNova(fn) { A.resFn = 'listar' + fn.replace(/^criar/, '') + 's'; A.res = T.d.funil_op || []; aAbrirFn(fn); }
function tAbrirOpo(id) { T.opo = (T.d.funil_op || []).filter(function (o) { return String(o.id) === String(id); })[0]; delete T.d['ativ_opo']; gIr('tOpo'); }
function tTelaOpo() {
  var o = T.opo; if (!o) return gIr('tFunil');
  var at = tCarrega('ativ_opo', 'listarAtividadesCRM', [{ oportunidadeId: o.id }], 'tOpo');
  var et = (T.d.funil_et || []).map(function (e) { return typeof e === 'object' ? (e.nome || e.etapa || e.id) : e; });
  var h = gVoltar('tFunil') + '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">' + esc(o.titulo || '') + '</h2>' + aBadge(o.etapa) + '</div><p class="muted">' + esc(o.nomeCliente || '') + '</p><ul class="lista"><li><span>Valor estimado</span><b>' + mdBrl(o.valorEstimado) + '</b></li><li><span>Previsão de fechamento</span><b>' + mdData(o.dataPrevisaoFechamento) + '</b></li><li><span>Responsável</span><b>' + esc(o.nomeResponsavel || '—') + '</b></li><li><span>Origem</span><b>' + esc(o.origemLead || '—') + '</b></li>' + (o.motivoPerda ? '<li><span>Motivo da perda</span><b>' + esc(o.motivoPerda) + '</b></li>' : '') + '</ul></div>';
  h += '<div class="card"><h2 style="font-size:15px">Mover para etapa</h2><div style="display:flex;gap:6px"><select id="to-e" style="flex:1">' + et.map(function (e) { return '<option' + (e === o.etapa ? ' selected' : '') + '>' + esc(e) + '</option>'; }).join('') + '</select><button class="btn" style="width:auto;padding:10px 14px" onclick="tOpoMover()">Mover</button></div></div>';
  h += '<div class="card"><h2 style="font-size:15px">Atividades</h2>' + (at ? '<ul class="lista">' + (at.map(function (a) { return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(a.titulo || a.tipo || '') + '</b>' + (a.concluida ? aBadge('Concluído') : '<a href="#" onclick="tAtivConcluir(\'' + tId(a.id) + '\');return false">✔️ concluir</a>') + '</div><span class="muted" style="font-size:13px">' + esc(a.tipo || '') + ' · ' + esc(String(a.dataHora || '').replace('T', ' ').slice(0, 16)) + (a.descricao ? ' · ' + esc(a.descricao) : '') + '</span></li>'; }).join('') || '<li class="muted">Nenhuma atividade.</li>') + '</ul>' : '<p class="muted">Carregando...</p>') +
    '<label>Nova atividade</label><div class="grade"><select id="ta-t"><option>Ligação</option><option>Reunião</option><option>Visita</option><option>E-mail</option><option>WhatsApp</option><option>Tarefa</option></select><input type="datetime-local" id="ta-d"></div><input id="ta-ti" placeholder="Título" style="margin-top:8px"><textarea id="ta-de" rows="2" placeholder="Descrição" style="margin-top:8px"></textarea>' + tBtn('+ Adicionar atividade', 'tAtivNova()') + '</div>';
  A.res = T.d.funil_op || [o]; A.resFn = 'listarOportunidades'; A.item = o; A.itemIdx = A.res.indexOf(o); A.info = aAnalisar(A.res);
  h += tBtn('✏️ Editar oportunidade', "gIr('autoItem')", 'sec') + tBtn('🗑️ Excluir oportunidade', 'tOpoExcluir()', 'sec');
  $('tela').innerHTML = h;
}
function tOpoMover() {
  var e = $('to-e').value, ex = {};
  if (/perd/i.test(e)) { var m = prompt('Motivo da perda:'); if (m === null) return; ex.motivoPerda = m; }
  tFn('moverEtapaOportunidade', [T.opo.id, e, ex]).then(function () { T.opo.etapa = e; if (ex.motivoPerda) T.opo.motivoPerda = ex.motivoPerda; T.etapa = e; render(); }).catch(function () {});
}
function tOpoExcluir() { if (confirm('Excluir esta oportunidade?')) tFn('excluirOportunidade', [T.opo.id]).then(function () { delete T.d.funil_op; gIr('tFunil'); }).catch(function () {}); }
function tAtivNova() {
  if (!$('ta-ti').value) return aviso('Informe o título.', 'err');
  var o = T.opo;
  tFn('criarAtividadeCRM', [{ oportunidadeId: o ? o.id : '', clienteId: o ? o.clienteId : '', tipo: $('ta-t').value, titulo: $('ta-ti').value, descricao: $('ta-de').value, dataHora: $('ta-d').value, responsavelId: o ? o.responsavelId : '' }]).then(function () { delete T.d.ativ_opo; delete T.d.ativ_minhas; render(); }).catch(function () {});
}
function tAtivConcluir(id) { tFn('concluirAtividadeCRM', [id]).then(function () { delete T.d.ativ_opo; delete T.d.ativ_minhas; render(); }).catch(function () {}); }
function tTelaAtiv() {
  var l = tCarrega('ativ_minhas', 'listarAtividadesCRM', [{ apenasMinhas: true, apenasPendentes: true }], 'tAtiv');
  var h = gVoltar('tFunil') + tH('📋 Minhas atividades pendentes');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  $('tela').innerHTML = h + '<div class="card"><ul class="lista">' + (l.map(function (a) { return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(a.titulo || '') + '</b><a href="#" onclick="tAtivConcluir(\'' + tId(a.id) + '\');return false">✔️ concluir</a></div><span class="muted" style="font-size:13px">' + esc(a.tipo || '') + ' · ' + esc(String(a.dataHora || '').replace('T', ' ').slice(0, 16)) + ' · ' + esc(a.nomeCliente || '') + '</span></li>'; }).join('') || '<li class="muted">Tudo em dia! 🎉</li>') + '</ul></div>';
}

// ================= TREINAMENTOS =================
function tTelaTurmas() {
  var l = tCarrega('turmas', 'listarTurmas', [], 'tTurmas');
  var h = gVoltar('auto') + tH('🎓 Treinamentos (turmas)');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  h += tBtn('+ Nova turma', "A.resFn='listarTurmas';A.res=T.d.turmas;aAbrirFn('criarTurma')", 'lar');
  $('tela').innerHTML = h + '<div class="card" style="margin-top:10px"><ul class="lista">' + (l.map(function (t) { return tLi("T.turma='" + tId(t.id) + "';delete T.d.turma;gIr('tTurma')", esc(t.nomeTreinamento || mTitulo(t)), t.status, mdData(t.dataInicio) + (t.dataFim ? ' a ' + mdData(t.dataFim) : '') + (t.instrutor ? ' · ' + esc(t.instrutor) : '')); }).join('') || '<li class="muted">Nenhuma turma.</li>') + '</ul></div>';
}
function tTelaTurma() {
  var t = tCarrega('turma', 'obterTurma', [T.turma], 'tTurma');
  var h = gVoltar('tTurmas');
  if (!t) { $('tela').innerHTML = h + tCarregando(); return; }
  var ps = t.participantes || Object.keys(t).map(function (k) { return t[k]; }).filter(function (v) { return Array.isArray(v) && v.length && v[0] && v[0].funcionarioId; })[0] || [];
  h += '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 style="margin:0">' + esc(t.nomeTreinamento || '') + '</h2>' + (t.status ? aBadge(t.status) : '') + '</div><p class="muted">' + esc(t.norma || '') + ' · ' + esc(t.cargaHoraria || '') + 'h · ' + mdData(t.dataInicio) + (t.dataFim ? ' a ' + mdData(t.dataFim) : '') + '<br>Instrutor: ' + esc(t.instrutor || '—') + ' · Local: ' + esc(t.local || '—') + '</p></div>';
  h += '<div class="card"><h2 style="font-size:15px">Participantes (' + ps.length + ')</h2><ul class="lista">' + (ps.map(function (p) { return '<li><label style="display:flex;gap:8px;align-items:center;color:var(--texto);margin:0"><input type="checkbox" style="width:auto"' + (p.presente ? ' checked' : '') + ' onchange="tFn(\'marcarPresenca\',[\'' + tId(p.id) + '\',this.checked],\'Salvando presença...\')"> ' + esc(p.nome || '') + '</label><span>' + (p.certificadoUrl ? '<a href="' + esc(p.certificadoUrl) + '" target="_blank">📜</a> ' : '') + '<a href="#" style="color:var(--erro)" onclick="tTurmaRemover(\'' + tId(p.id) + '\');return false">🗑️</a></span></li>'; }).join('') || '<li class="muted">Nenhum participante.</li>') + '</ul>' +
    '<label>Adicionar funcionário</label><div style="display:flex;gap:6px"><select id="tt-f" style="flex:1"><option value="">Carregando...</option></select><button class="btn" style="width:auto;padding:10px 14px" onclick="tTurmaAdd()">+</button></div></div>';
  h += tBtn('📄 Lista de presença PDF', "tPdf('gerarListaPresencaPdf',[T.turma])", 'lar') + tBtn('🎓 Encerrar turma e gerar certificados', 'tTurmaEncerrar()') + tBtn('✏️ Editar turma', "A.resFn='listarTurmas';A.res=[T.d.turma];A.itemIdx=0;A.item=T.d.turma;A.info=aAnalisar(A.res);gIr('autoItem')", 'sec') + tBtn('🗑️ Excluir turma', "if(confirm('Excluir a turma?'))tFn('excluirTurma',[T.turma]).then(function(){delete T.d.turmas;gIr('tTurmas')})", 'sec');
  $('tela').innerHTML = h;
  aOpcoes('listarFuncionariosParaTreinamento').then(function (l) { var ja = {}; ps.forEach(function (p) { ja[p.funcionarioId] = 1; }); if ($('tt-f')) $('tt-f').innerHTML = '<option value="">— escolha —</option>' + l.filter(function (f) { return !ja[f.id]; }).map(function (f) { return '<option value="' + esc(f.id) + '">' + esc(mTitulo(f)) + '</option>'; }).join(''); }).catch(function () {});
}
function tTurmaAdd() { var f = $('tt-f').value; if (!f) return; tFn('adicionarParticipante', [T.turma, f]).then(function () { delete T.d.turma; render(); }).catch(function () {}); }
function tTurmaRemover(id) { if (confirm('Remover participante?')) tFn('removerParticipante', [id]).then(function () { delete T.d.turma; render(); }).catch(function () {}); }
function tTurmaEncerrar() { if (confirm('Encerrar a turma e gerar os certificados dos presentes?')) tFn('encerrarTurmaEGerarCertificados', [T.turma], 'Gerando certificados... pode demorar.', function () { delete T.d.turma; delete T.d.turmas; render(); }).catch(function () {}); }

// ================= EPI POR FUNCIONÁRIO =================
function tTelaEpi() {
  var l = tCarrega('funcs', 'listarFuncionariosAtivos', [], 'tEpi');
  var h = gVoltar('auto') + tH('🦺 EPI por funcionário');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  $('tela').innerHTML = h + '<div class="card"><input id="t-busca" placeholder="🔎 Buscar funcionário"><ul class="lista" id="t-lista"></ul></div>';
  var pinta = function () { var q = aSemAcento($('t-busca').value); $('t-lista').innerHTML = l.filter(function (f) { return !q || aSemAcento(JSON.stringify(f)).indexOf(q) >= 0; }).map(function (f) { return tLi("T.func={id:'" + tId(f.id) + "',nome:this.dataset.n};delete T.d.epi_ent;gIr('tEpiFunc')\" data-n=\"" + esc(mTitulo(f)), esc(mTitulo(f)), '', esc(f.funcao || f.nomeFuncao || '')); }).join(''); };
  $('t-busca').oninput = pinta; pinta();
}
function tTelaEpiFunc() {
  var f = T.func; if (!f) return gIr('tEpi');
  var l = tCarrega('epi_ent', 'listarEntregasFuncionario', [f.id], 'tEpiFunc');
  var h = gVoltar('tEpi') + tH('🦺 ' + esc(f.nome));
  h += '<div class="card"><h2 style="font-size:15px">Entregas</h2>' + (l ? '<ul class="lista">' + (l.map(function (e) { var venc = e.dataValidadeTroca && aIsoData(e.dataValidadeTroca) < dataIso(Date.now()); return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(e.nomeItem || '') + ' × ' + esc(e.quantidade) + '</b>' + (venc ? aBadge('Vencido') : '') + '</div><span class="muted" style="font-size:13px">' + (e.ca ? 'CA ' + esc(e.ca) + ' · ' : '') + 'Entregue ' + mdData(e.dataEntrega) + (e.dataValidadeTroca ? ' · Troca ' + mdData(e.dataValidadeTroca) : '') + ' · <a href="#" style="color:var(--erro)" onclick="tEpiExcluir(\'' + tId(e.id) + '\');return false">excluir</a></span></li>'; }).join('') || '<li class="muted">Nenhuma entrega.</li>') + '</ul>' : '<p class="muted">Carregando...</p>') + '</div>';
  h += '<div class="card"><h2 style="font-size:15px">Registrar entrega</h2><label>EPI</label><select id="te-i"><option value="">Carregando...</option></select><div class="grade"><div><label>Quantidade</label><input type="number" id="te-q" value="1"></div><div><label>Data</label><input type="date" id="te-d" value="' + dataIso(Date.now()) + '"></div></div><label>Validade / troca</label><input type="date" id="te-v">' + tBtn('Registrar entrega', 'tEpiEntregar()', 'lar') + '</div>';
  h += '<div class="card"><h2 style="font-size:15px">Documentos</h2>' + tBtn('📄 Ficha de EPI (PDF)', "tPdf('gerarFichaEpiPdf',[T.func.id])") + '<label>Cargo para Ordem de Serviço</label><select id="te-c"><option value="">Carregando...</option></select>' + tBtn('📄 Ordem de Serviço (PDF)', "if($('te-c').value)tPdf('gerarOrdemServicoPdf',[T.func.id,$('te-c').value])") + tBtn('📦 Baixar todos os documentos do colaborador', "if($('te-c').value)tPdf('baixarDocumentosColaboradorEpi',[T.func.id,$('te-c').value]);else aviso('Escolha o cargo.','err')", 'sec') + '</div>';
  $('tela').innerHTML = h;
  aOpcoes('listarItensEpi').then(function (l) { if ($('te-i')) $('te-i').innerHTML = '<option value="">— escolha —</option>' + l.filter(function (i) { return i.ativo !== false; }).map(function (i) { return '<option value="' + esc(i.id) + '">' + esc(mTitulo(i)) + (i.ca ? ' (CA ' + esc(i.ca) + ')' : '') + '</option>'; }).join(''); }).catch(function () {});
  aOpcoes('listarCargosOrdemServicoEpi').then(function (l) { if ($('te-c')) $('te-c').innerHTML = '<option value="">— escolha —</option>' + l.map(function (c) { var id = c.id || c; return '<option value="' + esc(id) + '">' + esc(typeof c === 'object' ? mTitulo(c) : c) + '</option>'; }).join(''); }).catch(function () {});
}
function tEpiEntregar() {
  if (!$('te-i').value) return aviso('Escolha o EPI.', 'err');
  tFn('registrarEntregaEpi', [{ funcionarioId: T.func.id, itemId: $('te-i').value, quantidade: Number($('te-q').value) || 1, dataEntrega: $('te-d').value, dataValidadeTroca: $('te-v').value }]).then(function () { delete T.d.epi_ent; render(); }).catch(function () {});
}
function tEpiExcluir(id) { if (confirm('Excluir esta entrega?')) tFn('excluirEntregaEpi', [id]).then(function () { delete T.d.epi_ent; render(); }).catch(function () {}); }

// ================= FUNCIONÁRIO: documentos e adiantamentos =================
function tTelaFuncDocs() {
  var f = T.func; if (!f) return gIr('auto');
  var d = tCarrega('fdet_' + f.id, 'obterDetalheFuncionario', [f.id], 'tFuncDocs');
  var h = gVoltar('autoItem') + tH('📎 ' + esc(f.nome), 'Documentos e adiantamentos');
  if (!d) { $('tela').innerHTML = h + tCarregando(); return; }
  var fu = d.funcionario || {}, docs = fu.documentos || d.documentos || [];
  h += '<div class="card"><h2 style="font-size:15px">Documentos</h2><ul class="lista">' + (docs.map(function (x) { var venc = x.validade && aIsoData(x.validade) < dataIso(Date.now()); return '<li><span>' + (x.url ? '<a href="' + esc(x.url) + '" target="_blank">' + esc(x.tipoDocumento || x.nome || 'Documento') + '</a>' : esc(x.tipoDocumento || x.nome || 'Documento')) + (x.validade ? ' <span class="muted">até ' + mdData(x.validade) + '</span>' : '') + (venc ? ' ' + aBadge('Vencido') : '') + '</span><a href="#" style="color:var(--erro)" onclick="tDocExcluir(\'' + tId(x.id) + '\');return false">🗑️</a></li>'; }).join('') || '<li class="muted">Nenhum documento.</li>') + '</ul>' +
    '<label>Tipo</label><select id="tdc-t">' + (d.tiposDocumento || []).map(function (t) { var n = typeof t === 'object' ? (t.nome || t.tipo) : t; return '<option>' + esc(n) + '</option>'; }).join('') + '</select><label>Validade</label><input type="date" id="tdc-v"><label>Arquivo (foto ou PDF)</label><input type="file" id="tdc-a" accept="image/*,application/pdf">' + tBtn('📎 Anexar documento', 'tDocAnexar()', 'lar') + '</div>';
  var ad = d.adiantamentos || [];
  h += '<div class="card"><h2 style="font-size:15px">Adiantamentos avulsos</h2><ul class="lista">' + (ad.map(function (a) { return '<li><span>' + mdData(a.data || a.dataPagamento) + ' · ' + esc(a.descricao || a.observacao || '') + '</span><span><b>' + mdBrl(a.valor) + '</b> <a href="#" style="color:var(--erro)" onclick="tAdExcluir(\'' + tId(a.id) + '\');return false">🗑️</a></span></li>'; }).join('') || '<li class="muted">Nenhum.</li>') + '</ul>' +
    '<div class="grade"><div><label>Valor (R$)</label><input type="number" step="any" id="tad-v"></div><div><label>Data</label><input type="date" id="tad-d" value="' + dataIso(Date.now()) + '"></div></div><label>Descrição</label><input id="tad-o">' + tBtn('+ Lançar adiantamento', 'tAdLancar()') + '</div>';
  $('tela').innerHTML = h;
}
function tDocAnexar() {
  var a = $('tdc-a').files[0]; if (!a) return aviso('Escolha o arquivo.', 'err');
  if (a.size > 15e6) return aviso('Arquivo muito grande (máx. 15 MB).', 'err');
  var r = new FileReader();
  r.onload = function () { tFn('anexarDocumentoFuncionario', [T.func.id, { tipoDocumento: $('tdc-t').value, validade: $('tdc-v').value, arquivo: { data: String(r.result).split(',')[1], mimeType: a.type || 'application/octet-stream', nome: a.name } }], 'Enviando documento...').then(function () { tLimpa('fdet_'); render(); }).catch(function () {}); };
  r.readAsDataURL(a);
}
function tDocExcluir(id) { if (confirm('Excluir este documento?')) tFn('excluirDocumentoFuncionario', [id]).then(function () { tLimpa('fdet_'); render(); }).catch(function () {}); }
function tAdLancar() { var v = Number($('tad-v').value); if (!v) return aviso('Informe o valor.', 'err'); tFn('lancarAdiantamentoAvulso', [{ funcionarioId: T.func.id, valor: v, data: $('tad-d').value, descricao: $('tad-o').value }]).then(function () { tLimpa('fdet_'); render(); }).catch(function () {}); }
function tAdExcluir(id) { if (confirm('Excluir este adiantamento?')) tFn('excluirAdiantamentoAvulso', [id]).then(function () { tLimpa('fdet_'); render(); }).catch(function () {}); }

// ================= RESUMO FINANCEIRO =================
function tTelaFin() {
  var r = tCarrega('finres', 'obterResumoFinanceiro', [], 'tFin');
  var h = gVoltar('auto') + tH('💰 Resumo financeiro');
  if (!r) { $('tela').innerHTML = h + tCarregando(); return; }
  var c = function (t, v, cor) { return '<div class="card" style="margin:0;padding:12px"><div class="muted" style="font-size:12px">' + t + '</div><b style="font-size:17px;color:' + (cor || 'var(--texto)') + '">' + mdBrl(v) + '</b></div>'; };
  h += '<div class="grade" style="margin-bottom:12px">' + c('A receber', r.totalAReceber, '#1b7f3b') + c('A pagar', r.totalAPagar, '#c62828') + c('Vencidos a receber', r.vencidosReceber, '#c77700') + c('Vencidos a pagar', r.vencidosPagar, '#c62828') + c('Receita do mês', r.receitaMes, '#1b7f3b') + c('Saídas do mês', r.saidasMes, '#c62828') + c('Aportes do mês', r.aportesMes) + c('Saldo do mês', r.saldoMes, (+r.saldoMes || 0) < 0 ? '#c62828' : '#1b7f3b') + c('Previsto entradas', r.previstoEntradas) + c('Previsto saídas', r.previstoSaidas) + c('A faturar (obras)', r.saldoAFaturarProjetos, 'var(--laranja)') + '</div>';
  h += '<div class="grade">' + ['listarLancamentos|📒 Lançamentos', 'listarCustosFixos|🔁 Custos fixos', 'listarComparativoCustosProjetos|📊 Custos por obra', 'listarProjecaoMedicoes|📈 Projeção de medições'].map(function (x) { x = x.split('|'); return '<button class="bat" style="text-align:left;padding:14px" onclick="A.mod=\'fin\';aAbrirFn(\'' + x[0] + '\')">' + x[1] + '</button>'; }).join('') + '</div>';
  $('tela').innerHTML = h;
}

// ================= EDITAR RDO (qualquer RDO da obra) + FOTOS =================
// Texto, clima e equipe: editarDiarioObra (as etapas apontadas são reenviadas como estão).
// Fotos: sobem uma a uma (adicionarFotosDiarioObra) e já ficam salvas no RDO na hora.
var T_CLIMAS = ['Bom', 'Nublado', 'Chuvoso', 'Impraticável'];
function tRdoAbrir(id) {
  var d = (T.d['diar_' + T.proj.id] || []).filter(function (x) { return String(x.id) === String(id); })[0];
  if (!d) return aviso('RDO não encontrado. Atualize a lista.', 'err');
  T.rdo = JSON.parse(JSON.stringify(d));
  T.rdo.equipe = (d.maoDeObra || []).map(function (m) { return { funcionarioId: m.funcionarioId, nome: m.nomeFuncionario, entrada1: m.entrada1 || '', saida1: m.saida1 || '', entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; });
  T.rdoMudou = false;
  gIr('tRdoEd');
}
function tRdoFotoUrl(f) { return f.id ? 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(f.id) + '&sz=w400' : (f.url || ''); }
function tRdoLer() { // guarda o que foi digitado antes de redesenhar
  var r = T.rdo; if (!r || !$('re-data')) return;
  r.dataIso = $('re-data').value; r.clima = $('re-clima').value; r.ehFeriado = $('re-fer').checked;
  r.atividades = $('re-ativ').value; r.ocorrencias = $('re-ocor').value;
  r.equipe.forEach(function (m, i) { ['funcionarioId', 'entrada1', 'saida1', 'entrada2', 'saida2'].forEach(function (k) { var el = $('re-' + k + '-' + i); if (el) m[k] = el.value; }); });
}
function tTelaRdoEd() {
  var r = T.rdo; if (!r || !T.proj) return gIr('tDiarios');
  tRdoLer();
  var funcs = tCarrega('funcs', 'listarFuncionariosAtivos', [], 'tRdoEd') || [];
  var nomes = {}; funcs.forEach(function (f) { nomes[f.id] = mTitulo(f); });
  r.equipe.forEach(function (m) { if (m.funcionarioId && !nomes[m.funcionarioId]) nomes[m.funcionarioId] = m.nome || '(funcionário inativo)'; });
  var lista = Object.keys(nomes).map(function (id) { return { id: id, nome: nomes[id] }; }).sort(function (a, b) { return a.nome.localeCompare(b.nome); });
  var climas = T_CLIMAS.indexOf(r.clima) < 0 && r.clima ? T_CLIMAS.concat([r.clima]) : T_CLIMAS;
  var hora = function (k, i, v) { return '<input type="time" id="re-' + k + '-' + i + '" value="' + esc(v || '') + '" style="min-width:0">'; };
  var h = '<button class="btn sec" style="margin-bottom:10px" onclick="tRdoVoltar()">← Voltar</button>' + tH('📒 RDO nº ' + esc(r.numero) + ' · ' + mdData(r.dataIso || r.data), esc(T.proj.nome) + (r.medido ? ' · já medido: só fotos podem ser adicionadas' : ''));
  // fotos
  var fotos = r.fotos || [];
  var naMed = fotos.filter(function (f) { return f.medicao !== false; }).length;
  h += '<div class="card"><h2 style="font-size:15px">📷 Fotos (' + fotos.length + ')</h2>' +
    (fotos.length ? '<label style="display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px"><input type="checkbox" style="width:22px;height:22px;margin:0"' + (naMed === fotos.length ? ' checked' : '') + ' onchange="tRdoFotoMedTodas(this.checked)"> <b>Todas na medição</b> <span class="muted">(' + naMed + ' de ' + fotos.length + ')</span></label>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">' + fotos.map(function (f, i) {
      var fora = f.medicao === false;
      return '<div style="position:relative"><a href="' + esc(f.url || '#') + '" target="_blank"><img src="' + esc(tRdoFotoUrl(f)) + '" alt="' + esc(f.nome || 'foto') + '" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;background:#ddd' + (fora ? ';opacity:.45' : '') + '" onerror="this.style.opacity=.3"></a>' +
        '<button onclick="tRdoFotoExcluir(' + i + ')" title="Remover foto" style="position:absolute;top:4px;right:4px;border:0;border-radius:50%;width:28px;height:28px;background:rgba(0,0,0,.6);color:#fff;font-size:14px">✕</button>' +
        '<label style="display:flex;align-items:center;gap:6px;margin:4px 0 0;font-size:13px"><input type="checkbox" style="width:20px;height:20px;margin:0"' + (fora ? '' : ' checked') + ' onchange="tRdoFotoMed(' + i + ',this.checked)"> Medição</label></div>';
    }).join('') + '</div><p class="muted" style="font-size:12px;margin:6px 0 0">Desmarcadas continuam salvas no RDO, mas não entram no PDF da medição.</p>' : '<p class="muted">Nenhuma foto neste RDO.</p>') +
    '<input type="file" id="re-fotos" accept="image/*" multiple style="display:none" onchange="tRdoFotosEnviar(this)">' +
    tBtn('📷 Adicionar fotos', "$('re-fotos').click()", 'lar') + '<p class="muted" style="font-size:12px;margin:6px 0 0">As fotos são salvas no RDO assim que enviadas (pasta "Diario de Obra" da obra no Drive).</p></div>';
  if (!r.medido) {
    h += '<div class="card"><h2 style="font-size:15px">✏️ Dados do dia</h2>' +
      '<div class="row"><div><label>Data</label><input type="date" id="re-data" value="' + esc(r.dataIso || '') + '"></div><div><label>Clima</label><select id="re-clima">' + climas.map(function (c) { return '<option' + (c === r.clima ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div></div>' +
      '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="re-fer" style="width:auto"' + (r.ehFeriado ? ' checked' : '') + '> Domingo ou feriado</label>' +
      '<label>Atividades</label><textarea id="re-ativ" rows="5">' + esc(r.atividades || '') + '</textarea>' +
      '<label>Ocorrências</label><textarea id="re-ocor" rows="3">' + esc(r.ocorrencias || '') + '</textarea></div>';
    h += '<div class="card"><h2 style="font-size:15px">👷 Equipe e horários (' + r.equipe.length + ')</h2>' + (funcs.length ? '' : '<p class="muted">Carregando funcionários...</p>') +
      r.equipe.map(function (m, i) {
        return '<div style="border-top:1px solid var(--borda,#ddd);padding:8px 0"><div style="display:flex;gap:6px"><select id="re-funcionarioId-' + i + '" style="flex:1">' + gOpts(lista, m.funcionarioId, function (x) { return x.nome; }, 'Escolha o funcionário') + '</select>' +
          '<button class="btn sec" style="width:auto;padding:6px 12px" onclick="tRdoEquipeTirar(' + i + ')">✕</button></div>' +
          '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px;font-size:11px" class="muted"><span>Entrada</span><span>Saída</span><span>Entrada 2</span><span>Saída 2</span>' +
          hora('entrada1', i, m.entrada1) + hora('saida1', i, m.saida1) + hora('entrada2', i, m.entrada2) + hora('saida2', i, m.saida2) + '</div></div>';
      }).join('') + tBtn('➕ Adicionar funcionário', 'tRdoEquipeAdd()', 'sec') + '</div>';
    if ((r.etapas || []).length) h += '<div class="card"><h2 style="font-size:15px">📐 Etapas apontadas</h2><p class="muted" style="font-size:13px">' + r.etapas.map(function (e) { return esc(e.nomeEtapa || '') + (e.percentualAcumulado != null ? ' · ' + esc(mVal('percentual', e.percentualAcumulado)) + '%' : ''); }).join('<br>') + '</p><p class="muted" style="font-size:12px">Ficam como estão. Para mudar etapas ou quantidades use o sistema web.</p></div>';
    h += tBtn('💾 Salvar alterações do RDO', 'tRdoSalvar()', 'lar');
  }
  $('tela').innerHTML = h;
  ['re-data', 're-clima', 're-fer', 're-ativ', 're-ocor'].forEach(function (id) { if ($(id)) $(id).addEventListener('input', function () { T.rdoMudou = true; }); });
  Array.prototype.forEach.call(document.querySelectorAll('[id^="re-funcionarioId-"],[id^="re-entrada"],[id^="re-saida"]'), function (el) { el.addEventListener('input', function () { T.rdoMudou = true; }); });
}
function tRdoVoltar() { if (T.rdoMudou && !confirm('Sair sem salvar as alterações do texto/equipe?')) return; T.rdo = null; gIr('tDiarios'); }
function tRdoEquipeAdd() { tRdoLer(); T.rdo.equipe.push({ funcionarioId: '', entrada1: '07:00', saida1: '12:00', entrada2: '13:00', saida2: '17:00' }); T.rdoMudou = true; render(); }
function tRdoEquipeTirar(i) { tRdoLer(); T.rdo.equipe.splice(i, 1); T.rdoMudou = true; render(); }
function tRdoSalvar() {
  tRdoLer(); var r = T.rdo;
  if (!r.dataIso) return aviso('Informe a data.', 'err');
  var equipe = r.equipe.filter(function (m) { return m.funcionarioId && m.entrada1 && m.saida1; });
  if (equipe.length < r.equipe.length && !confirm((r.equipe.length - equipe.length) + ' linha(s) da equipe sem funcionário ou sem entrada/saída serão ignoradas. Continuar?')) return;
  if (!equipe.length && !String(r.atividades || '').trim()) return aviso('Informe as atividades ou a equipe com horários.', 'err');
  var dados = { data: r.dataIso, clima: r.clima, ehFeriado: !!r.ehFeriado, efetivo: equipe.length ? equipe.length + ' funcionário(s)' : (r.efetivo || ''),
    atividades: String(r.atividades || '').trim(), ocorrencias: String(r.ocorrencias || '').trim(), fotos: [],
    maoDeObra: equipe.map(function (m) { return { funcionarioId: m.funcionarioId, entrada1: m.entrada1, saida1: m.saida1, entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; }),
    etapas: (r.etapas || []).map(function (e) { return { projetoEtapaId: e.projetoEtapaId, descricao: e.descricao || '', percentualAcumulado: e.percentualAcumulado, itens: (e.itens || []).map(function (it) { return { orcamentoItemId: it.orcamentoItemId, quantidade: it.quantidade }; }) }; }) };
  if (!confirm('Salvar as alterações do RDO nº ' + r.numero + '?\n' + equipe.length + ' funcionário(s) na equipe.')) return;
  tFn('editarDiarioObra', [T.proj.id, r.id, dados], 'Salvando RDO...').then(function () { T.rdoMudou = false; T.rdo = null; tLimpa('diar_'); gIr('tDiarios'); }).catch(function () {});
}
function tRdoFotosEnviar(inp) {
  var arqs = Array.prototype.slice.call(inp.files || []); inp.value = '';
  if (!arqs.length || !gOnline()) return;
  tRdoLer();
  var r = T.rdo, n = 0, falhas = 0, projId = T.proj.id;
  arqs.reduce(function (p, a, k) {
    return p.then(function () {
      aviso('Enviando foto ' + (k + 1) + '/' + arqs.length + '...');
      return lerFoto(a, 1600, 0.7).then(function (data) {
        var nome = 'RDO' + r.numero + '_' + (r.dataIso || '') + '_' + Date.now() + '.jpg';
        return sys('adicionarFotosDiarioObra', [projId, r.id, [{ nome: nome, mimeType: 'image/jpeg', data: String(data).split(',')[1] }]]);
      }).then(function (res) { n++; if (res && res.fotos) r.fotos = res.fotos; if (G.view === 'tRdoEd' && T.rdo === r) render(); })
        .catch(function (e) { falhas++; aviso(e.message, 'err'); });
    });
  }, Promise.resolve()).then(function () {
    tLimpa('diar_'); // a lista volta atualizada
    aviso(n + ' foto(s) adicionada(s)' + (falhas ? ', ' + falhas + ' com erro' : '') + '.', falhas ? 'err' : 'ok');
  });
}
// Escolhe quais fotos vão para o PDF da medição (as desmarcadas continuam no RDO).
function tRdoFotoMedSalvar(ids) {
  var r = T.rdo, antes = JSON.stringify(r.fotos || []), marc = {};
  ids.forEach(function (id) { marc[id] = 1; });
  (r.fotos || []).forEach(function (f) { if (marc[String(f.id)]) delete f.medicao; else f.medicao = false; });
  render();
  sys('marcarFotosMedicaoDiarioObra', [T.proj.id, r.id, ids])
    .then(function (res) { if (res && res.fotos) r.fotos = res.fotos; tLimpa('diar_'); if (G.view === 'tRdoEd' && T.rdo === r) render(); })
    .catch(function (e) { r.fotos = JSON.parse(antes); if (G.view === 'tRdoEd' && T.rdo === r) render(); aviso(e.message, 'err'); });
}
function tRdoFotoMed(i, marcada) {
  var fotos = T.rdo.fotos || [], ids = [];
  fotos.forEach(function (f, k) { if (k === i ? marcada : f.medicao !== false) ids.push(String(f.id)); });
  tRdoFotoMedSalvar(ids);
}
function tRdoFotoMedTodas(marcada) {
  tRdoFotoMedSalvar(marcada ? (T.rdo.fotos || []).map(function (f) { return String(f.id); }) : []);
}
function tRdoFotoExcluir(i) {
  var r = T.rdo, f = (r.fotos || [])[i]; if (!f || !confirm('Remover esta foto do RDO? Ela vai para a lixeira do Drive.')) return;
  tRdoLer();
  tFn('removerFotoDiarioObra', [T.proj.id, r.id, f.id], 'Removendo foto...').then(function (res) { if (res && res.fotos) r.fotos = res.fotos; tLimpa('diar_'); render(); }).catch(function () {});
}

// ================= NOVO RDO =================
// Grava com criarDiarioObra: dados do dia, equipe com horários, quantidade executada por item
// de cada etapa (etapas "por horas" são calculadas pelo servidor a partir da equipe) e fotos
// (enviadas uma a uma depois que o RDO é criado).
function tRnNum(v) { var n = Number(String(v == null ? '' : v).trim().replace(',', '.')); return isFinite(n) ? n : 0; }
function tRdoNovo() {
  var hoje = dataIso(Date.now());
  T.rn = { dataIso: hoje, clima: 'Bom', ehFeriado: new Date(hoje + 'T12:00:00').getDay() === 0, efetivo: '', atividades: '', ocorrencias: '', equipe: [], qtd: {}, desc: {}, fotos: [] };
  T.rnMudou = false; delete T.d['rnEt_' + T.proj.id];
  gIr('tRdoNovo');
}
function tRnLer() {
  var r = T.rn; if (!r || !$('rn-data')) return;
  r.dataIso = $('rn-data').value; r.clima = $('rn-clima').value; r.ehFeriado = $('rn-fer').checked;
  r.efetivo = $('rn-efet').value; r.atividades = $('rn-ativ').value; r.ocorrencias = $('rn-ocor').value;
  r.equipe.forEach(function (m, i) { ['funcionarioId', 'entrada1', 'saida1', 'entrada2', 'saida2'].forEach(function (k) { var el = $('rn-' + k + '-' + i); if (el) m[k] = el.value; }); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-rnq]'), function (el) { r.qtd[el.getAttribute('data-rnq')] = el.value; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-rnd]'), function (el) { r.desc[el.getAttribute('data-rnd')] = el.value; });
}
function tTelaRdoNovo() {
  var r = T.rn; if (!r || !T.proj) return gIr('tDiarios');
  tRnLer();
  var funcs = tCarrega('funcs', 'listarFuncionariosAtivos', [], 'tRdoNovo') || [];
  var ets = tCarrega('rnEt_' + T.proj.id, 'obterEtapasParaApontamento', [T.proj.id], 'tRdoNovo');
  var lista = funcs.map(function (f) { return { id: f.id, nome: mTitulo(f) }; }).sort(function (a, b) { return a.nome.localeCompare(b.nome); });
  var hora = function (k, i, v) { return '<input type="time" id="rn-' + k + '-' + i + '" value="' + esc(v || '') + '" style="min-width:0">'; };
  var h = '<button class="btn sec" style="margin-bottom:10px" onclick="tRnVoltar()">← Voltar</button>' + tH('➕ Novo RDO', esc(T.proj.nome));
  h += '<div class="card"><h2 style="font-size:15px">📅 Dados do dia</h2>' +
    '<div class="row"><div><label>Data</label><input type="date" id="rn-data" value="' + esc(r.dataIso) + '" onchange="tRnData()"></div><div><label>Clima</label><select id="rn-clima">' + T_CLIMAS.map(function (c) { return '<option' + (c === r.clima ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div></div>' +
    '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rn-fer" style="width:auto"' + (r.ehFeriado ? ' checked' : '') + '> Domingo ou feriado (hora extra 100%)</label>' +
    '<label>Efetivo</label><input id="rn-efet" value="' + esc(r.efetivo) + '" placeholder="Ex.: 01 soldador, 01 ajudante (em branco = conta a equipe)">' +
    '<label>Atividades</label><textarea id="rn-ativ" rows="5" placeholder="O que foi feito no dia">' + esc(r.atividades) + '</textarea>' +
    '<label>Ocorrências</label><textarea id="rn-ocor" rows="2">' + esc(r.ocorrencias) + '</textarea></div>';
  h += '<div class="card"><h2 style="font-size:15px">👷 Equipe e horários (' + r.equipe.length + ')</h2><p class="muted" style="font-size:12px;margin:0 0 6px">Opcional. Com horário, o sistema calcula as horas normais/50%/100% e lança no espelho de ponto.</p>' +
    r.equipe.map(function (m, i) {
      return '<div style="border-top:1px solid var(--borda,#ddd);padding:8px 0"><div style="display:flex;gap:6px"><select id="rn-funcionarioId-' + i + '" style="flex:1">' + gOpts(lista, m.funcionarioId, function (x) { return x.nome; }, funcs.length ? 'Escolha o funcionário' : 'Carregando...') + '</select>' +
        '<button class="btn sec" style="width:auto;padding:6px 12px" onclick="tRnEquipeTirar(' + i + ')">✕</button></div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px;font-size:11px" class="muted"><span>Entrada</span><span>Saída</span><span>Entrada 2</span><span>Saída 2</span>' +
        hora('entrada1', i, m.entrada1) + hora('saida1', i, m.saida1) + hora('entrada2', i, m.entrada2) + hora('saida2', i, m.saida2) + '</div></div>';
    }).join('') + tBtn('➕ Adicionar funcionário', 'tRnEquipeAdd()', 'sec') + '</div>';
  h += '<div class="card"><h2 style="font-size:15px">📐 Executado no dia (para a medição)</h2>';
  if (!ets) h += '<p class="muted">Carregando etapas...</p>';
  else if (!ets.length) h += '<p class="muted">A obra não tem etapas.</p>';
  else h += ets.map(function (e) {
    var tit = '<b>' + esc((e.numero ? e.numero + '. ' : '') + (e.nome || '')) + '</b> <span class="muted" style="font-size:12px">' + esc(mVal('percentual', e.percentualAtual || 0)) + '%</span>';
    if (e.apontarPorHoras) return '<div style="border-top:1px solid var(--borda,#ddd);padding:8px 0">' + tit + '<p class="muted" style="font-size:12px;margin:4px 0 0">Calculada automaticamente pelas horas da equipe acima.</p></div>';
    var pe = String(e.projetoEtapaId);
    return '<div style="border-top:1px solid var(--borda,#ddd);padding:8px 0">' + tit +
      (e.itensOrcamento || []).map(function (it) {
        var k = pe + '|' + it.id;
        return '<div style="display:flex;gap:8px;align-items:center;margin-top:6px"><div style="flex:1;font-size:13px">' + esc(it.descricao || '') + '<br><span class="muted" style="font-size:11px">Vendido ' + esc(mVal('quantidade', it.quantidadeVendida)) + ' ' + esc(it.unidade || '') + ' · já executado ' + esc(mVal('quantidade', it.quantidadeAcumulada || 0)) + '</span></div>' +
          '<input data-rnq="' + esc(k) + '" inputmode="decimal" placeholder="0" value="' + esc(r.qtd[k] || '') + '" style="width:80px;min-width:0;text-align:right"></div>';
      }).join('') +
      '<input data-rnd="' + esc(pe) + '" placeholder="Descrição da etapa (opcional)" value="' + esc(r.desc[pe] || '') + '" style="margin-top:6px"></div>';
  }).join('');
  h += '</div>';
  h += '<div class="card"><h2 style="font-size:15px">📷 Fotos (' + r.fotos.length + ')</h2>' +
    (r.fotos.length ? '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">' + r.fotos.map(function (f, i) { return '<div style="position:relative"><img src="' + f.data + '" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px"><button onclick="tRnFotoTirar(' + i + ')" style="position:absolute;top:4px;right:4px;border:0;border-radius:50%;width:28px;height:28px;background:rgba(0,0,0,.6);color:#fff">✕</button></div>'; }).join('') + '</div>' : '') +
    '<input type="file" id="rn-fotos" accept="image/*" multiple style="display:none" onchange="tRnFotos(this)">' + tBtn('📷 Escolher fotos', "$('rn-fotos').click()", 'sec') + '</div>';
  h += tBtn('💾 Salvar RDO', 'tRnSalvar()', 'lar');
  $('tela').innerHTML = h;
  Array.prototype.forEach.call(document.querySelectorAll('#tela input,#tela textarea,#tela select'), function (el) { el.addEventListener('input', function () { T.rnMudou = true; }); });
}
function tRnData() { var v = $('rn-data').value; if (v && new Date(v + 'T12:00:00').getDay() === 0) $('rn-fer').checked = true; }
function tRnVoltar() { tRnLer(); if (T.rnMudou && !confirm('Sair sem salvar o RDO?')) return; T.rn = null; gIr('tDiarios'); }
function tRnEquipeAdd() { tRnLer(); T.rn.equipe.push({ funcionarioId: '', entrada1: '07:00', saida1: '12:00', entrada2: '13:00', saida2: '17:00' }); T.rnMudou = true; render(); }
function tRnEquipeTirar(i) { tRnLer(); T.rn.equipe.splice(i, 1); render(); }
function tRnFotoTirar(i) { tRnLer(); T.rn.fotos.splice(i, 1); render(); }
function tRnFotos(inp) {
  var arqs = Array.prototype.slice.call(inp.files || []); inp.value = ''; if (!arqs.length) return;
  tRnLer(); aviso('Preparando fotos...');
  arqs.reduce(function (p, a) { return p.then(function () { return lerFoto(a, 1600, 0.7).then(function (d) { T.rn.fotos.push({ data: d }); }); }); }, Promise.resolve())
    .then(function () { T.rnMudou = true; aviso(arqs.length + ' foto(s) prontas para enviar.', 'ok'); if (G.view === 'tRdoNovo') render(); });
}
function tRnSalvar() {
  tRnLer(); var r = T.rn, ets = T.d['rnEt_' + T.proj.id] || [];
  if (!r.dataIso) return aviso('Informe a data.', 'err');
  var equipe = r.equipe.filter(function (m) { return m.funcionarioId && m.entrada1 && m.saida1; });
  if (equipe.length < r.equipe.length && !confirm((r.equipe.length - equipe.length) + ' linha(s) da equipe sem funcionário ou sem horário serão ignoradas. Continuar?')) return;
  var etapas = [], resumo = [];
  ets.forEach(function (e) {
    if (e.apontarPorHoras) return;
    var pe = String(e.projetoEtapaId), itens = [];
    (e.itensOrcamento || []).forEach(function (it) {
      var q = tRnNum(r.qtd[pe + '|' + it.id]);
      if (q > 0) { itens.push({ orcamentoItemId: it.id, quantidade: q }); resumo.push(mVal('quantidade', q) + ' ' + (it.unidade || '') + ' ' + it.descricao); }
    });
    var d = String(r.desc[pe] || '').trim();
    if (itens.length || d) etapas.push({ projetoEtapaId: pe, descricao: d, itens: itens });
  });
  if (!String(r.atividades || '').trim() && !etapas.length && !equipe.length) return aviso('Informe as atividades, a equipe ou o executado em alguma etapa.', 'err');
  var dados = { data: r.dataIso, clima: r.clima, ehFeriado: !!r.ehFeriado,
    efetivo: String(r.efetivo || '').trim() || (equipe.length ? equipe.length + ' funcionário(s)' : ''),
    atividades: String(r.atividades || '').trim(), ocorrencias: String(r.ocorrencias || '').trim(), fotos: [],
    maoDeObra: equipe.map(function (m) { return { funcionarioId: m.funcionarioId, entrada1: m.entrada1, saida1: m.saida1, entrada2: m.entrada2 || '', saida2: m.saida2 || '' }; }),
    etapas: etapas };
  if (!confirm('Salvar RDO de ' + mdData(r.dataIso) + '?\n' + equipe.length + ' funcionário(s) na equipe' + (resumo.length ? '\nExecutado: ' + resumo.join('; ') : '') + (r.fotos.length ? '\n' + r.fotos.length + ' foto(s)' : ''))) return;
  if (T.rnSalvando) return aviso('Aguarde, o RDO já está sendo salvo...', 'err');
  T.rnSalvando = true;
  var projId = T.proj.id, fotos = r.fotos.slice();
  tFn('criarDiarioObra', [projId, dados], 'Salvando RDO...').then(function (res) {
    T.rnSalvando = false; T.rnMudou = false; T.rn = null; tLimpa('diar_'); tLimpa('proj_'); tLimpa('crono_');
    if (!fotos.length || !res || !res.id) return gIr('tDiarios');
    var n = 0;
    return fotos.reduce(function (p, f, k) {
      return p.then(function () {
        aviso('Enviando foto ' + (k + 1) + '/' + fotos.length + '...');
        return sys('adicionarFotosDiarioObra', [projId, res.id, [{ nome: 'RDO' + res.numero + '_' + dados.data + '_' + Date.now() + '.jpg', mimeType: 'image/jpeg', data: String(f.data).split(',')[1] }]]).then(function () { n++; }).catch(function (e) { aviso(e.message, 'err'); });
      });
    }, Promise.resolve()).then(function () { aviso('RDO nº ' + res.numero + ' salvo' + (n ? ' com ' + n + ' foto(s)' : '') + '.', 'ok'); tLimpa('diar_'); gIr('tDiarios'); });
  }).catch(function () { T.rnSalvando = false; });
}

// ================= rotas e ganchos =================
var _tRota = gRotaExtra;
var T_ROTAS = { tObras: tTelaObras, tObra: tTelaObra, tCrono: tTelaCrono, tDiarios: tTelaDiarios, tFreq: tTelaFreq, tEspelho: tTelaEspelho, tDia: tTelaDia, tFolha: tTelaFolha, tFolhaFunc: tTelaFolhaFunc, tFunil: tTelaFunil, tOpo: tTelaOpo, tAtiv: tTelaAtiv, tTurmas: tTelaTurmas, tTurma: tTelaTurma, tEpi: tTelaEpi, tEpiFunc: tTelaEpiFunc, tFuncDocs: tTelaFuncDocs, tFin: tTelaFin, tCronoEd: function () { tCronoEditar(T.cronoI); }, tRdoEd: tTelaRdoEd, tRdoNovo: tTelaRdoNovo };
gRotaExtra = function (v) { if (T_ROTAS[v]) { T_ROTAS[v](); return true; } return _tRota(v); };
// módulos genéricos que ganharam tela própria: abrem direto a tela nova
var T_ATALHO = { listarDiariosObra: 'tDiarios', obterCronograma: 'tCrono', listarResumoFrequencia: 'tFreq', obterEspelhoPonto: 'tFreq', folhaCalcularMes: 'tFolha', listarOportunidades: 'tFunil', listarAtividadesCRM: 'tAtiv', listarTurmas: 'tTurmas', obterResumoFinanceiro: 'tFin', listarEntregasFuncionario: 'tEpi', obterDetalheFuncionario: null };
var _tAbrir = aAbrirFn;
aAbrirFn = function (n, item) {
  if (/^(listarDiariosObra|obterCronograma)$/.test(n) && item && item.id) { T.proj = { id: item.id, nome: mTitulo(item) }; return gIr(T_ATALHO[n]); }
  if (n === 'obterDetalheFuncionario' && item && item.id) { T.func = { id: item.id, nome: mTitulo(item) }; return gIr('tFuncDocs'); }
  if (n === 'listarEntregasFuncionario' && item && item.id) { T.func = { id: item.id, nome: mTitulo(item) }; delete T.d.epi_ent; return gIr('tEpiFunc'); }
  if (T_ATALHO[n] && !(item && /^(listarAtividadesCRM)$/.test(n))) return gIr(T_ATALHO[n]);
  return _tAbrir(n, item);
};


// ================= DOCUMENTOS DA EMPRESA (pasta "DNP - Documentos da Empresa" no Drive) =================
// Lista a pasta e baixa cada arquivo pelo servidor (funciona sem acesso direto ao Drive).
function tTam(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function tPodeCompartilhar() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } }
function tTelaDocsEmp() {
  var l = tCarrega('docsEmp', 'listarPastaDocumentosEmpresa', [], 'tDocsEmp');
  var h = gVoltar('menu') + tH('📁 Documentos da empresa', 'Certidões, contrato social, cartão CNPJ, alvará, PGR, PCMSO e outros');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  var share = tPodeCompartilhar();
  h += '<div class="card">' + (l.length ? tBtn('⬇️ Baixar todos (' + l.length + ')', 'tDocBaixarTodos()', 'lar') : '') +
    tBtn('🔄 Atualizar lista', "delete T.d.docsEmp;render()", 'sec') + '</div>';
  h += '<div class="card"><ul class="lista">' + (l.map(function (f) {
    return '<li style="display:block"><div style="font-weight:600;word-break:break-word">' + esc(f.nome) + '</div>' +
      '<div class="muted" style="font-size:13px;margin:2px 0 6px">' + tTam(f.tamanho) + (f.atualizado ? ' · ' + esc(f.atualizado) : '') + '</div>' +
      '<div style="display:flex;gap:8px"><button class="btn" style="flex:1;margin:0" onclick="tDocBaixar(\'' + tId(f.id) + '\')">⬇️ Baixar</button>' +
      (share ? '<button class="btn sec" style="flex:1;margin:0" onclick="tDocBaixar(\'' + tId(f.id) + '\',true)">📤 Enviar</button>' : '') + '</div></li>';
  }).join('') || '<li class="muted">A pasta está vazia.</li>') + '</ul></div>';
  $('tela').innerHTML = h;
}
function tDocBaixar(id, compartilhar) {
  if (!gOnline()) return Promise.resolve();
  aviso('Baixando...');
  return sys('baixarArquivoDocumentosEmpresa', [id]).then(function (r) {
    var bin = atob(r.base64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var arq = new File([u8], r.nome, { type: r.mime || 'application/octet-stream' });
    if (compartilhar && navigator.canShare && navigator.canShare({ files: [arq] })) {
      aviso('Pronto.', 'ok');
      return navigator.share({ files: [arq], title: r.nome }).catch(function () {});
    }
    var url = URL.createObjectURL(arq), a = document.createElement('a');
    a.href = url; a.download = r.nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    aviso('Baixado: ' + r.nome, 'ok');
  }).catch(function (e) { aviso(e.message, 'err'); });
}
function tDocBaixarTodos() {
  var l = T.d.docsEmp || [], i = 0;
  if (!l.length || !gOnline()) return;
  (function prox() {
    if (i >= l.length) { aviso('Pronto: ' + l.length + ' arquivos baixados.', 'ok'); return; }
    var f = l[i++]; aviso('Baixando ' + i + ' de ' + l.length + '...');
    tDocBaixar(f.id).then(function () { setTimeout(prox, 800); });
  })();
}
T_ROTAS.tDocsEmp = tTelaDocsEmp;
var _tMenuExtra = gMenuExtra;
gMenuExtra = function () {
  return _tMenuExtra() + (gPode('usuarios', 'ver') ? '<button class="bat" style="text-align:left;padding:14px" onclick="gIr(\'tDocsEmp\')">📁 Documentos da empresa<small>certidões, alvará, PGR · baixar</small></button>' : '');
};

// ================= SOLICITAÇÕES DE AJUSTE DE PONTO (App de Campo) =================
// O funcionário pede pelo app de campo; aqui o gestor confere, completa os horários e aprova ou recusa.
function tAjHora(v) { return v ? String(v).slice(0, 5) : ''; }
function tTelaAjustes() {
  var l = tCarrega('ajustes', 'appAdminAjustes', [], 'tAjustes');
  var er = tCarrega('envErros', 'appAdminErrosEnvio', [], 'tAjustes');
  var h = gVoltar('tFreq') + tH('📨 Solicitações de ajuste', 'pedidos feitos pelos funcionários no app de campo');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  T.ajustes = l;
  var pend = l.filter(function (a) { return a.status === 'Pendente'; });
  h += '<div class="card"><h2 style="margin-top:0">Pendentes (' + pend.length + ')</h2>' + (pend.length ? '' : '<p class="muted">Nenhuma solicitação pendente.</p>') + '</div>';
  pend.forEach(function (a) {
    var i = l.indexOf(a), at = a.atual || {}, atP = at.p || [];
    var linhas = T_ROT_HORAS.map(function (rot, j) {
      var v = tAjHora(a.p[j]) || tAjHora(atP[j]);
      return '<tr style="border-top:1px solid #eee"><td style="padding:4px 0">' + rot + '</td><td style="text-align:center;color:#888">' + (tAjHora(atP[j]) || '—') + '</td><td style="text-align:center;font-weight:700">' + (tAjHora(a.p[j]) || '—') + '</td>' +
        '<td><input type="time" id="aj-' + i + '-' + j + '" value="' + esc(v) + '" style="width:96px;margin:0;padding:6px"></td></tr>';
    }).join('');
    h += '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(a.nome) + '</b>' + aBadge(a.tipo) + '</div>' +
      '<p style="margin:4px 0"><b>' + mdData(a.data) + '</b> · ' + esc(a.situacao || '') + '</p>' +
      '<p class="muted" style="margin:0 0 6px">Motivo: ' + esc(a.motivo || '—') + '</p>' +
      '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr><th style="text-align:left">Marcação</th><th>No espelho</th><th>Pedido</th><th>Vai ficar</th></tr></thead><tbody>' + linhas + '</tbody></table>' +
      '<p class="muted" style="font-size:12px;margin:6px 0 0">Complete os horários que faltarem (ex.: volta do almoço) antes de aprovar.</p>' +
      '<label>Resposta ao funcionário (opcional)</label><input id="aj-r-' + i + '" placeholder="Ex.: aprovado conforme RDO">' +
      '<div style="display:flex;gap:8px">' + tBtn('✅ Aprovar', 'tAjusteDecidir(' + i + ',true)', 'lar') + tBtn('✖️ Recusar', 'tAjusteDecidir(' + i + ',false)', 'sec') + '</div></div>';
  });
  var feitas = l.filter(function (a) { return a.status !== 'Pendente'; });
  if (feitas.length) h += '<div class="card"><h2 style="margin-top:0">Decididas (últimos 30 dias)</h2><ul class="lista">' + feitas.map(function (a) {
    return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(a.nome) + ' · ' + mdData(a.data) + '</b>' + aBadge(a.status) + '</div><span class="muted" style="font-size:13px">' + esc(a.tipo) + (a.resposta ? ' · ' + esc(a.resposta) : '') + '</span></li>';
  }).join('') + '</ul></div>';
  if (er && er.length) {
    var ep = er.filter(function (x) { return !x.resolvido; }).length;
    h += '<div class="card"><h2 style="margin-top:0">Envios recusados' + (ep ? ' (' + ep + ' sem resolver)' : '') + '</h2><p class="muted" style="font-size:12px;margin:0 0 6px">O que o funcionário tentou mandar pelo app e o sistema não aceitou.</p><ul class="lista">' + er.map(function (x) {
      return '<li style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(x.nome) + '</b>' + aBadge(x.resolvido ? 'Resolvido' : 'Pendente') + '</div><span class="muted" style="font-size:13px">' + esc(x.resumo) + '</span><br><span style="font-size:13px;color:var(--erro)">' + esc(x.erro) + '</span>' + (x.tentativas > 1 ? '<span class="muted" style="font-size:12px"> · ' + x.tentativas + ' tentativas</span>' : '') + '</li>';
    }).join('') + '</ul></div>';
  }
  h += tBtn('🔄 Atualizar', "tLimpa('ajustes');tLimpa('envErros');render()", 'sec');
  $('tela').innerHTML = h;
}
function tAjusteDecidir(i, aprovar) {
  var a = T.ajustes[i]; if (!a) return;
  var hor = T_ROT_HORAS.map(function (x, j) { return $('aj-' + i + '-' + j).value || ''; });
  var resp = $('aj-r-' + i).value || '';
  if (!aprovar && !resp && !confirm('Recusar sem escrever uma resposta ao funcionário?')) return;
  tFn('appAdminDecidirAjuste', [a.id, aprovar, resp, hor], aprovar ? 'Aprovando...' : 'Recusando...').then(function () {
    tLimpa('ajustes'); tLimpa('envErros'); tLimpa('esp_'); tLimpa('freq_'); render();
  }).catch(function () {});
}
T_ROTAS.tAjustes = tTelaAjustes;


// ================= ACESSOS DO APP DE CAMPO (PIN) E LOCAL DAS OBRAS =================
var T_APP_CAMPO = 'https://dnpmanutencao.github.io/Dnpmanutencao/';
function tCpfFmt(c) { c = String(c || '').replace(/\D/g, ''); return c.length === 11 ? c.slice(0, 3) + '.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-' + c.slice(9) : c; }
function tTelaAcessos() {
  var a = tCarrega('acessos', 'appAdminListar', [], 'tAcessos');
  var h = gVoltar('tFreq') + tH('🔑 Acessos do app de campo', 'PIN para bater ponto e enviar RDO no DNP Campo');
  if (!a) { $('tela').innerHTML = h + tCarregando(); return; }
  var l = a.funcionarios || [];
  $('tela').innerHTML = h + '<div class="card"><input id="t-busca" placeholder="🔎 Buscar funcionário"><ul class="lista" id="t-lista"></ul></div>';
  var pinta = function () {
    var q = aSemAcento($('t-busca').value);
    $('t-lista').innerHTML = l.filter(function (f) { return !q || aSemAcento(f.nome + ' ' + f.cpf).indexOf(q) >= 0; }).map(function (f) {
      var b = !f.temPin ? 'Sem PIN' : !f.ativo ? 'Bloqueado' : 'Liberado';
      return tLi("T.acFid='" + tId(f.id) + "';T.acVolta='tAcessos';gIr('tAcesso')", esc(f.nome), b, 'CPF ' + esc(tCpfFmt(f.cpf) || '—') + (f.podeRdo ? ' · envia RDO' : '') + (f.gestor ? ' · gestor' : ''));
    }).join('') || '<li class="muted">Nenhum funcionário.</li>';
  };
  $('t-busca').oninput = pinta; pinta();
}
function tTelaAcesso() {
  var a = tCarrega('acessos', 'appAdminListar', [], 'tAcesso');
  var h = gVoltar(T.acVolta || 'tAcessos');
  if (!a) { $('tela').innerHTML = h + tCarregando(); return; }
  var f = (a.funcionarios || []).filter(function (x) { return x.id === T.acFid; })[0];
  if (!f) { $('tela').innerHTML = h + '<div class="card muted">Funcionário não encontrado (precisa estar ativo no RH).</div>'; return; }
  var ck = function (id, v, txt) { return '<label style="display:flex;gap:8px;align-items:center;color:var(--texto);margin-top:10px"><input type="checkbox" id="' + id + '" style="width:auto"' + (v ? ' checked' : '') + '> ' + txt + '</label>'; };
  h += tH('🔑 ' + esc(f.nome), 'Usuário (CPF): <b>' + esc(tCpfFmt(f.cpf) || 'sem CPF no RH') + '</b> · ' + (f.temPin ? 'já tem PIN' : 'ainda sem PIN'));
  if (T.acPin && T.acPin.fid === f.id) {
    var msg = 'Olá ' + f.nome.split(' ')[0] + ', segue seu acesso ao app DNP Campo (ponto e RDO):\n\nLink: ' + T_APP_CAMPO + '\nUsuário: seu CPF (' + String(f.cpf || '').replace(/\D/g, '') + ')\nPIN: ' + T.acPin.pin + '\n\nAbra o link no Chrome, toque nos 3 pontinhos e em "Instalar app" / "Adicionar à tela inicial". Permita localização e câmera.';
    h += '<div class="card" style="border:2px solid var(--laranja)"><p class="muted" style="margin:0">Novo PIN (anote, ele não aparece de novo):</p><div style="font-size:38px;font-weight:800;letter-spacing:6px;text-align:center;margin:8px 0">' + esc(T.acPin.pin) + '</div>' +
      '<a class="btn" style="display:block;text-align:center;text-decoration:none" target="_blank" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">📲 Enviar pelo WhatsApp</a>' +
      tBtn('📋 Copiar mensagem', 'tAcCopiar()', 'sec') + '</div>';
    T.acMsg = msg;
  }
  h += '<div class="card">' + ck('ac-ativo', f.ativo, 'Acesso liberado (pode entrar no app)') + ck('ac-rdo', f.podeRdo, 'Pode enviar RDO') + ck('ac-gestor', f.gestor, 'Gestor (define local da obra, vê a equipe)') +
    tBtn('💾 Salvar acesso', 'tAcSalvar(false)', 'lar') + tBtn(f.temPin ? '🔑 Gerar novo PIN' : '🔑 Gerar PIN', 'tAcSalvar(true)', 'sec') +
    '<p class="muted" style="font-size:12px;margin:8px 0 0">Gerar um novo PIN invalida o anterior. O funcionário entra com o CPF (só números) e o PIN de 6 dígitos.</p></div>';
  $('tela').innerHTML = h;
}
function tAcSalvar(gerar) {
  if (gerar && !confirm('Gerar um novo PIN? O PIN anterior deixa de funcionar.')) return;
  var fid = T.acFid, dados = { ativo: $('ac-ativo').checked || gerar, podeRdo: $('ac-rdo').checked, gestor: $('ac-gestor').checked, gerarPin: !!gerar };
  tFn('appAdminSalvarAcesso', [fid, dados], gerar ? 'Gerando PIN...' : 'Salvando...').then(function (r) {
    T.acPin = r && r.pin ? { fid: fid, pin: r.pin } : null;
    tLimpa('acessos'); render();
  }).catch(function () {});
}
function tAcCopiar() {
  var t = T.acMsg || '';
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { aviso('Mensagem copiada.', 'ok'); }).catch(function () { prompt('Copie a mensagem:', t); });
}
function tTelaLocais() {
  var a = tCarrega('acessos', 'appAdminListar', [], 'tLocais');
  var h = gVoltar('tFreq') + tH('📍 Local das obras', 'Centro e raio da cerca usada para validar a batida de ponto');
  if (!a) { $('tela').innerHTML = h + tCarregando(); return; }
  T.locObras = a.obras || [];
  h += '<div class="card"><p class="muted" style="margin:0;font-size:13px">Dica: no local da obra, toque em "Usar minha localização" e salve. Raio padrão 300 m.</p></div>';
  h += T.locObras.map(function (o, i) {
    return '<div class="card"><b>' + esc((o.cliente ? o.cliente + ' – ' : '') + o.titulo) + '</b>' + (o.lat ? '' : ' ' + aBadge('Sem local')) +
      '<div class="row"><div><label>Latitude</label><input id="lo-lat' + i + '" inputmode="decimal" value="' + esc(o.lat == null ? '' : o.lat) + '"></div><div><label>Longitude</label><input id="lo-lng' + i + '" inputmode="decimal" value="' + esc(o.lng == null ? '' : o.lng) + '"></div><div style="flex:0 0 90px"><label>Raio (m)</label><input id="lo-r' + i + '" type="number" min="50" max="5000" value="' + esc(o.raio || 300) + '"></div></div>' +
      '<div style="display:flex;gap:8px">' + tBtn('📍 Usar minha localização', 'tLocGps(' + i + ')', 'sec') + tBtn('💾 Salvar', 'tLocSalvar(' + i + ')', 'lar') + '</div>' +
      (o.lat ? '<a class="muted" style="font-size:12px" target="_blank" href="https://maps.google.com/?q=' + o.lat + ',' + o.lng + '">ver no mapa</a>' : '') + '</div>';
  }).join('');
  $('tela').innerHTML = h;
}
function tLocGps(i) {
  if (!navigator.geolocation) return aviso('Este aparelho não tem GPS.', 'err');
  aviso('Buscando localização...');
  navigator.geolocation.getCurrentPosition(function (p) { $('lo-lat' + i).value = p.coords.latitude.toFixed(6); $('lo-lng' + i).value = p.coords.longitude.toFixed(6); aviso('Localização preenchida (±' + Math.round(p.coords.accuracy) + ' m). Toque em Salvar.', 'ok'); },
    function () { aviso('Não consegui a localização. Ative o GPS e permita o acesso.', 'err'); }, { enableHighAccuracy: true, timeout: 20000 });
}
function tLocSalvar(i) {
  var o = T.locObras[i];
  tFn('appAdminSalvarLocalObra', [o.id, $('lo-lat' + i).value, $('lo-lng' + i).value, $('lo-r' + i).value]).then(function () { tLimpa('acessos'); render(); }).catch(function () {});
}
T_ROTAS.tAcessos = tTelaAcessos; T_ROTAS.tAcesso = tTelaAcesso; T_ROTAS.tLocais = tTelaLocais;
