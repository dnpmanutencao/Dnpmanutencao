/* DNP Gestão — Relatório de RDOs por período (lista resumida com fotos reduzidas + assinatura do aprovador), no padrão DNP. */
var RR = { de: '', ate: '', fotos: 'todas', soMed: false, aprovador: '', cargo: '', empresa: '', obs: '' };

function rrIso(d) { return aIsoData(d.dataIso || d.data); }
function rrBr(iso) { return iso ? iso.slice(0, 10).split('-').reverse().join('/') : ''; }
function rrSemana(iso) { var d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()]; }
function rrFotoUrl(f, w) { return f.id ? 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(f.id) + '&sz=w' + (w || 480) : (f.url || ''); }

// Horas: executadas = calculadas pelos horários de entrada/saída do RDO; apontadas = lançadas no RDO (normais + 50% + 100%).
function rrMin(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
function rrExec(m) {
  var tot = 0, ok = false;
  [['entrada1', 'saida1'], ['entrada2', 'saida2'], ['entrada3', 'saida3']].forEach(function (p) {
    var a = rrMin(m[p[0]]), b = rrMin(m[p[1]]); if (a == null || b == null) return;
    if (b < a) b += 1440; tot += b - a; ok = true;
  });
  return ok ? tot / 60 : null;
}
function rrNum(v) { if (v === null || v === undefined || v === '') return null; if (typeof v === 'string' && v.indexOf(':') >= 0) { var x = rrMin(v); return x == null ? null : x / 60; } var n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
function rrApont(m) {
  var n = rrNum(m.horasNormais), e5 = rrNum(m.horasExtra50), e1 = rrNum(m.horasExtra100);
  if (n != null || e5 != null || e1 != null) return { tot: (n || 0) + (e5 || 0) + (e1 || 0), n: n || 0, e50: e5 || 0, e100: e1 || 0 };
  var t = ['horasApontadas', 'totalHoras', 'horasTotais', 'horasTrabalhadas', 'horas'].map(function (k) { return rrNum(m[k]); }).filter(function (x) { return x != null; })[0];
  return t != null ? { tot: t } : null;
}
function rrHM(h) { if (h == null) return '—'; var mi = Math.round(h * 60); return Math.floor(mi / 60) + ':' + ('0' + (mi % 60)).slice(-2); }

function tTelaRelRdo() {
  var p = T.proj; if (!p) return gIr('tObras');
  var l = tCarrega('diar_' + p.id, 'listarDiariosObra', [p.id], 'tRelRdo');
  var o = T.d['proj_' + p.id];
  var h = gVoltar('tDiarios') + tH('🧾 Relatório de RDOs por período', esc(p.nome) + ' · lista resumida com fotos, para coletar a assinatura do aprovador');
  if (!l) { $('tela').innerHTML = h + tCarregando(); return; }
  var datas = l.map(rrIso).filter(Boolean).sort();
  if (!RR.de || RR._proj !== p.id) {
    var hoje = dataIso(Date.now());
    RR.de = datas.length ? (datas[datas.length - 1].slice(0, 7) + '-01') : hoje.slice(0, 7) + '-01';
    RR.ate = datas.length ? datas[datas.length - 1] : hoje;
    RR.empresa = (o && (o.clienteNome || o.nomeCliente)) || '';
    RR._proj = p.id;
  }
  var sel = function (id, v, ops) { return '<select id="' + id + '">' + ops.map(function (x) { return '<option value="' + x[0] + '"' + (String(v) === String(x[0]) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'; };
  var qtd = l.filter(function (d) { var x = rrIso(d); return x >= RR.de && x <= RR.ate; }).length;
  h += '<div class="card"><h2 style="font-size:15px">Período</h2><div class="row"><div><label>De</label><input type="date" id="rr-de" value="' + RR.de + '"></div><div><label>Até</label><input type="date" id="rr-ate" value="' + RR.ate + '"></div></div>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">' +
    '<button class="btn sec" style="width:auto;padding:8px 10px;font-size:13px" onclick="rrAtalho(\'mes\')">Este mês</button>' +
    '<button class="btn sec" style="width:auto;padding:8px 10px;font-size:13px" onclick="rrAtalho(\'ant\')">Mês passado</button>' +
    '<button class="btn sec" style="width:auto;padding:8px 10px;font-size:13px" onclick="rrAtalho(\'tudo\')">Obra toda</button></div>' +
    '<p class="muted" style="margin:8px 0 0" id="rr-qtd">' + qtd + ' RDO(s) no período.</p></div>' +
    '<div class="card"><h2 style="font-size:15px">Fotos</h2><label>Fotos por RDO</label>' + sel('rr-fotos', RR.fotos, [['todas', 'Todas'], ['4', 'Até 4'], ['6', 'Até 6'], ['8', 'Até 8'], ['0', 'Sem fotos']]) +
    '<label style="display:flex;gap:8px;align-items:center;color:var(--texto)"><input type="checkbox" id="rr-med" style="width:auto"' + (RR.soMed ? ' checked' : '') + '> Só as fotos marcadas para medição</label>' +
    '<p class="muted" style="font-size:12px;margin:6px 0 0">As fotos saem reduzidas, 6 por linha, para o relatório ficar leve.</p></div>' +
    '<div class="card"><h2 style="font-size:15px">Aprovador</h2><label>Empresa / contratante</label><input id="rr-emp" value="' + esc(RR.empresa) + '">' +
    '<div class="row"><div><label>Nome do aprovador</label><input id="rr-apr" value="' + esc(RR.aprovador) + '" placeholder="deixe em branco para preencher à mão"></div><div><label>Cargo</label><input id="rr-cargo" value="' + esc(RR.cargo) + '"></div></div>' +
    '<label>Observação no rodapé (opcional)</label><textarea id="rr-obs" rows="2">' + esc(RR.obs) + '</textarea></div>' +
    tBtn('🧾 Gerar relatório para assinatura', 'rrGerar()', 'lar');
  $('tela').innerHTML = h;
  var conta = function () { rrLer(); $('rr-qtd').textContent = l.filter(function (d) { var x = rrIso(d); return x >= RR.de && x <= RR.ate; }).length + ' RDO(s) no período.'; };
  $('rr-de').onchange = conta; $('rr-ate').onchange = conta;
}
function rrLer() {
  if (!$('rr-de')) return;
  RR.de = $('rr-de').value; RR.ate = $('rr-ate').value; RR.fotos = $('rr-fotos').value; RR.soMed = $('rr-med').checked;
  RR.empresa = $('rr-emp').value.trim(); RR.aprovador = $('rr-apr').value.trim(); RR.cargo = $('rr-cargo').value.trim(); RR.obs = $('rr-obs').value.trim();
}
function rrAtalho(t) {
  rrLer();
  var hoje = dataIso(Date.now()), l = T.d['diar_' + T.proj.id] || [];
  if (t === 'mes') { RR.de = hoje.slice(0, 7) + '-01'; RR.ate = hoje; }
  if (t === 'ant') { var d = new Date(hoje.slice(0, 7) + '-01T12:00:00'); d.setDate(0); var a = dataIso(d.getTime()); RR.de = a.slice(0, 7) + '-01'; RR.ate = a; }
  if (t === 'tudo') { var ds = l.map(rrIso).filter(Boolean).sort(); RR.de = ds[0] || hoje; RR.ate = ds[ds.length - 1] || hoje; }
  render();
}

function rrGerar() {
  rrLer();
  if (!RR.de || !RR.ate || RR.de > RR.ate) return aviso('Confira o período.', 'err');
  var p = T.proj, o = T.d['proj_' + p.id] || {};
  var l = (T.d['diar_' + p.id] || []).filter(function (d) { var x = rrIso(d); return x >= RR.de && x <= RR.ate; })
    .sort(function (a, b) { return rrIso(a) < rrIso(b) ? -1 : rrIso(a) > rrIso(b) ? 1 : (Number(a.numero) || 0) - (Number(b.numero) || 0); });
  if (!l.length) return aviso('Nenhum RDO nesse período.', 'err');
  var max = RR.fotos === 'todas' ? 999 : Number(RR.fotos);
  var nFotos = 0, homensDia = 0, chuva = 0, totExec = 0, totApont = 0, temApont = false, porFunc = {};
  var blocos = l.map(function (d) {
    var iso = rrIso(d), eq = d.maoDeObra || [];
    homensDia += eq.length; if (/chuv|impratic/i.test(d.clima || '')) chuva++;
    var fotos = (d.fotos || []).filter(function (f) { return !RR.soMed || f.medicao !== false; });
    var total = fotos.length; fotos = fotos.slice(0, max); nFotos += fotos.length;
    var dExec = 0, dApont = 0, dTemA = false;
    var equipe = eq.map(function (m) {
      var hr = [['entrada1', 'saida1'], ['entrada2', 'saida2'], ['entrada3', 'saida3']].filter(function (p) { return m[p[0]] && m[p[1]]; }).map(function (p) { return m[p[0]] + '–' + m[p[1]]; }).join(' / ');
      var ex = rrExec(m), ap = rrApont(m), nome = m.nomeFuncionario || m.nome || '';
      var f = porFunc[nome] || (porFunc[nome] = { nome: nome, funcao: m.funcao || m.nomeFuncao || m.cargo || '', dias: 0, ex: 0, ap: 0, n: 0, e50: 0, e100: 0, temA: false });
      f.dias++; if (ex != null) { f.ex += ex; dExec += ex; }
      if (ap) { f.ap += ap.tot; f.n += ap.n || 0; f.e50 += ap.e50 || 0; f.e100 += ap.e100 || 0; f.temA = dTemA = temApont = true; dApont += ap.tot; }
      var det = ap && (ap.e50 || ap.e100) ? '<div class="cz" style="font-size:8px">N ' + rrHM(ap.n) + (ap.e50 ? ' · 50% ' + rrHM(ap.e50) : '') + (ap.e100 ? ' · 100% ' + rrHM(ap.e100) : '') + '</div>' : '';
      return '<tr><td>' + esc(nome) + (m.funcao ? '<div class="cz" style="font-size:8px">' + esc(m.funcao) + '</div>' : '') + '</td><td class="cz">' + esc(hr || '—') + '</td><td class="n">' + rrHM(ex) + '</td><td class="n">' + (ap ? rrHM(ap.tot) : '—') + det + '</td></tr>';
    }).join('');
    totExec += dExec; totApont += dApont;
    if (equipe) equipe = '<table class="eqt"><thead><tr><th>Profissional</th><th>Horário</th><th class="n">Exec.</th><th class="n">Apont.</th></tr></thead><tbody>' + equipe +
      '<tr class="tt"><td colspan="2">Total do dia</td><td class="n">' + rrHM(dExec) + '</td><td class="n">' + (dTemA ? rrHM(dApont) : '—') + '</td></tr></tbody></table>';
    var etapas = (d.etapas || []).map(function (e) { return esc(e.nomeEtapa || e.descricao || '') + (e.percentualAcumulado != null ? ' (' + esc(mVal('percentual', e.percentualAcumulado)) + '%)' : ''); }).join(' · ');
    return '<div class="rdo">' +
      '<div class="rdo-h"><b>RDO nº ' + esc(d.numero) + '</b><span>' + rrSemana(iso) + ', ' + rrBr(iso) + '</span><span>Clima: ' + esc(d.clima || '-') + '</span><span>Efetivo: ' + (eq.length || esc(d.efetivo || '-')) + '</span>' + (d.ehFeriado ? '<span class="tag">Dom./feriado</span>' : '') + '</div>' +
      '<div class="rdo-c"><div class="ativ"><div class="rot">Atividades executadas</div><div class="txt">' + (esc(d.atividades || '') || '<span class="cz">—</span>') + '</div>' +
      (d.ocorrencias ? '<div class="rot" style="margin-top:4px">Ocorrências</div><div class="txt">' + esc(d.ocorrencias) + '</div>' : '') +
      (etapas ? '<div class="rot" style="margin-top:4px">Etapas</div><div class="txt">' + etapas + '</div>' : '') + '</div>' +
      '<div class="eq"><div class="rot">Equipe (' + eq.length + ')</div>' + (equipe || '<span class="cz">—</span>') + '</div></div>' +
      (fotos.length ? '<div class="ft">' + fotos.map(function (f) { return '<img src="' + esc(rrFotoUrl(f)) + '" alt="" onload="rrFotoOk()" onerror="rrFotoOk(1)">'; }).join('') + '</div>' +
        (total > fotos.length ? '<div class="cz" style="font-size:9px;margin:0 8px 4px">+ ' + (total - fotos.length) + ' foto(s) no RDO completo</div>' : '') : '') +
      '<div class="vis"><div>Nome do aprovador' + (RR.aprovador ? ': <b>' + esc(RR.aprovador) + '</b>' : '') + '</div><div>Assinatura</div><div>Data</div></div>' +
      '</div>';
  }).join('');
  RR._fotosTot = nFotos; RR._fotosOk = 0; RR._fotosErr = 0;

  var NAV = '#011224', LAR = '#FF7E20';
  var css = '#rr-print{position:fixed;inset:0;z-index:9999;background:#fff;color:#111;overflow:auto;padding:12px;font-family:Arial,Helvetica,sans-serif;font-size:10.5px;line-height:1.35}' +
    '#rr-print *{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}' +
    '#rr-print .pg{max-width:190mm;margin:0 auto}#rr-print table.mold{width:100%;border-collapse:collapse}#rr-print table.mold>thead td,#rr-print table.mold>tfoot td{padding:0}' +
    '#rr-print .cab{background:' + NAV + ';border-bottom:3px solid ' + LAR + ';display:flex;align-items:center;justify-content:space-between;padding:6px 12px;margin-bottom:8px}' +
    '#rr-print .cab .t{color:#fff;font-size:14px;font-weight:bold}#rr-print .cab .t small{display:block;font-size:10px;font-weight:normal;color:#ffb27a}#rr-print .cab img{height:58px}' +
    '#rr-print .rod{background:' + NAV + ';color:#fff;font-size:8.5px;text-align:center;padding:4px;margin-top:8px}' +
    '#rr-print .res{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid #c9ced6;margin-bottom:8px}#rr-print .res div{padding:4px 6px;border-right:1px solid #c9ced6}#rr-print .res div:last-child{border:0}' +
    '#rr-print .res b{display:block;font-size:13px;color:' + NAV + '}#rr-print .inf{display:grid;grid-template-columns:1fr 1fr;gap:2px 16px;margin-bottom:6px}' +
    '#rr-print .rdo{border:1px solid #c9ced6;border-left:4px solid ' + LAR + ';margin-bottom:6px;break-inside:avoid;page-break-inside:avoid}' +
    '#rr-print .rdo-h{background:#eef1f5;display:flex;gap:14px;align-items:center;padding:3px 8px;flex-wrap:wrap}#rr-print .rdo-h b{color:' + NAV + ';font-size:11.5px}' +
    '#rr-print .tag{background:' + LAR + ';color:#fff;border-radius:8px;padding:0 6px;font-size:9px}' +
    '#rr-print .rdo-c{display:grid;grid-template-columns:1fr 92mm;gap:8px;padding:4px 8px}#rr-print .rot{font-size:8.5px;text-transform:uppercase;color:#5f6b7a;font-weight:bold;letter-spacing:.3px}' +
    '#rr-print .txt{white-space:pre-line}#rr-print .eq{font-size:9.5px;border-left:1px solid #e1e5ea;padding-left:8px}#rr-print .cz{color:#777}' +
    '#rr-print .ft{display:grid;grid-template-columns:repeat(6,1fr);gap:3px;padding:0 8px 6px}#rr-print .ft img{width:100%;aspect-ratio:4/3;object-fit:cover;border:1px solid #ddd;background:#f2f2f2}' +
    '#rr-print .vis{display:grid;grid-template-columns:1.4fr 1.6fr 1fr;gap:12px;padding:16px 8px 5px;border-top:1px dashed #c9ced6;font-size:9px;color:#5f6b7a}#rr-print .vis div{border-top:1px solid #000;padding-top:2px}#rr-print .vis b{color:#111}' +
    '#rr-print table.eqt{width:100%;border-collapse:collapse;margin-top:2px}#rr-print table.eqt th{font-size:8px;text-transform:uppercase;color:#5f6b7a;text-align:left;border-bottom:1px solid #c9ced6;padding:1px 3px}' +
    '#rr-print table.eqt td{padding:2px 3px;border-bottom:1px solid #eef1f5;vertical-align:top}#rr-print .n{text-align:right;white-space:nowrap}#rr-print tr.tt td{font-weight:bold;border-top:1px solid #c9ced6;border-bottom:0}' +
    '#rr-print .hf{break-inside:avoid;page-break-inside:avoid;margin-top:8px}#rr-print table.hft{width:100%;border-collapse:collapse}#rr-print table.hft th{background:#011224;color:#fff;font-size:9px;padding:3px 5px;text-align:left}' +
    '#rr-print table.hft td{border:1px solid #c9ced6;padding:3px 5px}#rr-print table.hft tr.tt td{font-weight:bold;background:#eef1f5}' +
    '#rr-print .ass{break-inside:avoid;page-break-inside:avoid;border:1px solid #c9ced6;margin-top:10px;padding:8px 10px}' +
    '#rr-print .ass .cols{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:34px}#rr-print .ass .ln{border-top:1px solid #000;padding-top:3px;text-align:center}' +
    '#rr-print .ass .dados{display:grid;grid-template-columns:2fr 1.3fr 1fr;gap:10px;margin-top:14px}#rr-print .ass .dados div{border-bottom:1px solid #000;padding-bottom:12px;font-size:9px;color:#5f6b7a}' +
    '#rr-print .tp-bar{display:flex;gap:8px;margin:0 auto 10px;max-width:190mm;flex-wrap:wrap;align-items:center}#rr-print .tp-bar button{flex:1;min-width:120px;padding:12px;font-size:15px;border-radius:8px;border:0}' +
    '#rr-print .tp-bar .st{flex-basis:100%;font-size:12px;color:#5f6b7a}' +
    '@media print{body>*:not(#rr-print){display:none!important}#rr-print{position:static;overflow:visible;padding:0}#rr-print .tp-bar{display:none}@page{size:A4 portrait;margin:8mm}}';

  var cab = '<div class="cab"><div class="t">RELATÓRIO DIÁRIO DE OBRA — CONSOLIDADO<small>Período de ' + rrBr(RR.de) + ' a ' + rrBr(RR.ate) + '</small></div><img src="logo-dnp.jpg" alt="DNP"></div>';
  var rod = '<div class="rod">DNP MANUTENÇÃO E MONTAGENS INDUSTRIAIS · www.dnpmanutencao.com.br · Emitido em ' + rrBr(dataIso(Date.now())) + '</div>';
  var topo = '<div class="inf"><div><span class="rot">Obra</span><br><b>' + esc(p.nome) + '</b></div><div><span class="rot">Contratante</span><br><b>' + esc(RR.empresa || o.clienteNome || o.nomeCliente || '—') + '</b></div></div>' +
    '<div class="res"><div>RDOs<b>' + l.length + '</b></div><div>Dias com chuva<b>' + chuva + '</b></div><div>Homens-dia<b>' + homensDia + '</b></div><div>Horas executadas<b>' + rrHM(totExec) + '</b></div><div>Horas apontadas<b>' + (temApont ? rrHM(totApont) : '—') + '</b></div><div>Fotos<b>' + nFotos + '</b></div></div>';
  var fl = Object.keys(porFunc).map(function (k) { return porFunc[k]; }).sort(function (a, b) { return a.nome.localeCompare(b.nome); });
  var hf = fl.length ? '<div class="hf"><div class="rot" style="margin-bottom:3px">Resumo de horas por profissional no período</div><table class="hft"><thead><tr><th>Profissional</th><th>Função</th><th class="n">Dias</th><th class="n">H. executadas</th><th class="n">H. apontadas</th><th class="n">Normais</th><th class="n">Extra 50%</th><th class="n">Extra 100%</th></tr></thead><tbody>' +
    fl.map(function (f) { return '<tr><td>' + esc(f.nome) + '</td><td>' + esc(f.funcao || '—') + '</td><td class="n">' + f.dias + '</td><td class="n">' + rrHM(f.ex) + '</td><td class="n">' + (f.temA ? rrHM(f.ap) : '—') + '</td><td class="n">' + (f.temA ? rrHM(f.n) : '—') + '</td><td class="n">' + (f.temA ? rrHM(f.e50) : '—') + '</td><td class="n">' + (f.temA ? rrHM(f.e100) : '—') + '</td></tr>'; }).join('') +
    '<tr class="tt"><td colspan="2">Total</td><td class="n">' + homensDia + '</td><td class="n">' + rrHM(totExec) + '</td><td class="n">' + (temApont ? rrHM(totApont) : '—') + '</td><td class="n">' + (temApont ? rrHM(fl.reduce(function (s, f) { return s + f.n; }, 0)) : '—') + '</td><td class="n">' + (temApont ? rrHM(fl.reduce(function (s, f) { return s + f.e50; }, 0)) : '—') + '</td><td class="n">' + (temApont ? rrHM(fl.reduce(function (s, f) { return s + f.e100; }, 0)) : '—') + '</td></tr></tbody></table>' +
    '<div class="cz" style="font-size:8.5px;margin-top:2px">Executadas: calculadas pelos horários de entrada e saída do RDO (sem o intervalo). Apontadas: horas lançadas no RDO (normais + extras 50% e 100%).</div></div>' : '';
  var ass = '<div class="ass"><div class="rot">Aprovação</div><div style="margin-top:3px">Declaro que conferi os ' + l.length + ' relatório(s) diário(s) de obra acima, referentes ao período de <b>' + rrBr(RR.de) + '</b> a <b>' + rrBr(RR.ate) + '</b>, e que as atividades descritas correspondem ao que foi executado.</div>' +
    (RR.obs ? '<div style="margin-top:4px"><b>Obs.:</b> ' + esc(RR.obs) + '</div>' : '') +
    '<div class="dados"><div>Nome do aprovador<br><b style="color:#111;font-size:10.5px">' + esc(RR.aprovador) + '</b></div><div>Cargo<br><b style="color:#111;font-size:10.5px">' + esc(RR.cargo) + '</b></div><div>Data<br>&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/</div></div>' +
    '<div class="cols"><div class="ln">Assinatura do aprovador<br><b>' + esc(RR.empresa || 'Contratante') + '</b></div><div class="ln">Responsável<br><b>DNP Manutenção e Montagens Industriais</b></div></div></div>';

  var el = document.getElementById('rr-print'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'rr-print';
  el.innerHTML = '<style>' + css + '</style>' +
    '<div class="tp-bar"><button style="background:' + NAV + ';color:#fff" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>' +
    '<button style="background:#ddd;color:#000" onclick="document.getElementById(\'rr-print\').remove()">Fechar</button>' +
    '<div class="st" id="rr-st">' + (nFotos ? 'Carregando fotos 0/' + nFotos + '... espere terminar antes de imprimir.' : 'Pronto para imprimir.') + '</div></div>' +
    '<div class="pg"><table class="mold"><thead><tr><td>' + cab + '</td></tr></thead><tfoot><tr><td>' + rod + '</td></tr></tfoot><tbody><tr><td>' +
    topo + blocos + hf + ass + '</td></tr></tbody></table></div>';
  document.body.appendChild(el);
}
function rrFotoOk(err) {
  if (err) RR._fotosErr++; else RR._fotosOk++;
  var st = $('rr-st'); if (!st) return;
  var n = RR._fotosOk + RR._fotosErr;
  st.textContent = n < RR._fotosTot ? 'Carregando fotos ' + n + '/' + RR._fotosTot + '... espere terminar antes de imprimir.' :
    'Fotos carregadas.' + (RR._fotosErr ? ' ' + RR._fotosErr + ' não abriram (confira se está logado no Google da DNP).' : '') + ' Pronto para imprimir.';
}
T_ROTAS.tRelRdo = tTelaRelRdo;
