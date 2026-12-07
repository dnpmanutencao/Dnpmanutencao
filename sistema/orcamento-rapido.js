/* DNP Sistema — edição rápida de preço e BDI nos orçamentos (só na versão web do GitHub).
 *
 * Em cada item do orçamento:
 *   - BDI (%) e Venda unit. viram campos digitáveis direto na tabela.
 *   - Digitou o BDI  -> recalcula a venda.  Digitou a venda -> recalcula o BDI.
 *   - Enter salva e desce para o mesmo campo do próximo item (preenchimento rápido).
 *   - O servidor guarda o BDI personalizado do item: imposto, taxa adm. e taxa de eng.
 *     continuam os mesmos e o LUCRO é ajustado para chegar no preço pedido.
 * No resumo do orçamento:
 *   - "Preço total desejado": acha o lucro único que leva o orçamento inteiro a esse valor
 *     e aplica em todos os itens.
 *   - "Lucro para todos os itens": aplica o mesmo lucro (%) em todos os itens.
 * Usa as funções que o servidor já tem (definirBDIItemOrcamento).
 */
(function () {
  if (typeof itemLinhaHtml_ !== 'function') return;

  // ---------- números no padrão brasileiro ----------
  function lerNumero(txt) {
    var s = String(txt == null ? '' : txt).trim().replace(/[R$\s%]/g, '');
    if (!s) return NaN;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    return Number(s);
  }
  function fmt(n, casas) {
    return (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  }
  function esc(t) { return typeof escaparHtml === 'function' ? escaparHtml(t) : String(t == null ? '' : t); }

  // soma de imposto + adm + eng do item (em %), sem o lucro
  function baseItem(it) { return (Number(it.imposto) || 0) + (Number(it.taxaAdministrativa) || 0) + (Number(it.taxaEngenharia) || 0); }

  // lucro (%) que leva o item a um BDI (fração) — BDI = 1/(1 - soma/100) - 1
  function lucroParaBdi(it, bdi) {
    var soma = (1 - 1 / (1 + bdi)) * 100;
    return soma - baseItem(it);
  }

  function parametros(it, lucro) {
    return {
      imposto: Number(it.imposto) || 0,
      taxaAdministrativa: Number(it.taxaAdministrativa) || 0,
      taxaEngenharia: Number(it.taxaEngenharia) || 0,
      lucroEsperado: Math.round(lucro * 1e6) / 1e6
    };
  }

  function acharItem(id) {
    var etapas = (ORCAMENTO_ATUAL && ORCAMENTO_ATUAL.etapas) || [];
    for (var i = 0; i < etapas.length; i++) {
      for (var j = 0; j < etapas[i].itens.length; j++) if (String(etapas[i].itens[j].id) === String(id)) return etapas[i].itens[j];
    }
    return null;
  }
  function todosItens() {
    var r = [];
    ((ORCAMENTO_ATUAL && ORCAMENTO_ATUAL.etapas) || []).forEach(function (e) { r = r.concat(e.itens || []); });
    return r;
  }

  function salvar(id, dados) {
    return new Promise(function (ok, erro) {
      google.script.run.withSuccessHandler(ok).withFailureHandler(erro).definirBDIItemOrcamento(ESTADO.token, id, dados);
    });
  }

  // ---------- linha do item ----------
  var SVG_LIXO = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
  var SVG_AJUSTE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';
  var SVG_LAPIS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

  itemLinhaHtml_ = function (item, podeEditar) {
    var id = String(item.id);
    var h = '<tr id="item-row-' + id + '" class="orc-linha" data-item="' + id + '">';
    h += '<td class="orc-desc">' + esc(item.descricao) +
      (item.unidade ? ' <span class="orc-un">' + esc(item.unidade) + '</span>' : '') +
      (item.tipoItem === 'composicao' ? ' <span class="orc-tag">composição</span>' : '') + '</td>';

    if (podeEditar) {
      h += '<td class="num"><input class="orc-in" data-campo="qtd" inputmode="decimal" value="' + fmt(item.quantidade, 2) + '"></td>';
      h += '<td class="num"><input class="orc-in" data-campo="custo" inputmode="decimal" value="' + fmt(item.custoUnitario, 2) + '" title="' +
        (item.custoPersonalizado ? 'Custo personalizado neste orçamento' : 'Custo do catálogo — altere para personalizar só neste orçamento') + '">' +
        (item.custoPersonalizado ? '<button class="orc-ico" title="Voltar ao custo do catálogo" onclick="limparCustoInline_(\'' + id + '\')">↺</button>' : '') + '</td>';
    } else {
      h += '<td class="num">' + fmt(item.quantidade, 2) + '</td><td class="num">' + formatarMoeda(item.custoUnitario) + '</td>';
    }
    h += '<td class="num">' + formatarMoeda(item.custoTotal) + '</td>';

    var lucroTxt = 'lucro ' + fmt(item.lucroEsperado, 2) + '%';
    if (podeEditar) {
      h += '<td class="num orc-bdi' + (item.personalizado ? ' pers' : '') + '"><div class="orc-camp"><input class="orc-in" data-campo="bdi" inputmode="decimal" value="' + fmt(item.bdi * 100, 2) + '"></div>' +
        '<small title="' + (item.personalizado ? 'BDI personalizado neste item' : 'BDI padrão') + '">' + lucroTxt + (item.personalizado ? ' •' : '') + '</small></td>';
      h += '<td class="num"><div class="orc-camp"><input class="orc-in orc-venda" data-campo="venda" inputmode="decimal" value="' + fmt(item.vendaUnitario, 2) + '"></div></td>';
    } else {
      h += '<td class="num">' + fmt(item.bdi * 100, 2) + '%<small>' + lucroTxt + '</small></td><td class="num">' + formatarMoeda(item.vendaUnitario) + '</td>';
    }
    h += '<td class="num"><strong>' + formatarMoeda(item.vendaTotal) + '</strong></td>';

    if (podeEditar) {
      h += '<td class="orc-acoes">' +
        (item.tipoItem === 'composicao' && typeof editarComposicaoDoItem_ === 'function' ? '<button class="orc-ico" title="Editar a composição" onclick="editarComposicaoDoItem_(\'' + id + '\')">' + SVG_LAPIS + '</button>' : '') +
        '<button class="orc-ico" title="BDI detalhado (imposto, taxas e lucro)" onclick="alternarEdicaoBDIInline_(\'' + id + '\')">' + SVG_AJUSTE + '</button>' +
        '<button class="orc-ico perigo" title="Remover item" onclick="confirmarRemoverItemOrcamento(\'' + id + '\')">' + SVG_LIXO + '</button></td>';
    }
    h += '</tr>';
    if (podeEditar) h += '<tr id="item-bdi-linha-' + id + '" class="oculto orc-det"><td colspan="9">' + bdiEdicaoInlineHtml_(item) + '</td></tr>';
    return h;
  };

  // ---------- digitação na tabela ----------
  function linhaDe(el) { return el.closest && el.closest('tr.orc-linha'); }

  function previa(input) {
    var tr = linhaDe(input); if (!tr) return;
    var it = acharItem(tr.dataset.item); if (!it || !(it.custoUnitario > 0)) return;
    var v = lerNumero(input.value); if (!isFinite(v)) return;
    var campo = input.dataset.campo, bdiIn = tr.querySelector('[data-campo=bdi]'), vendaIn = tr.querySelector('[data-campo=venda]');
    var bdi = campo === 'bdi' ? v / 100 : (campo === 'venda' ? v / it.custoUnitario - 1 : null);
    if (bdi === null) return;
    if (campo === 'bdi' && vendaIn) vendaIn.value = fmt(it.custoUnitario * (1 + bdi), 2);
    if (campo === 'venda' && bdiIn) bdiIn.value = fmt(bdi * 100, 2);
    var sm = tr.querySelector('.orc-bdi small'); if (sm) sm.textContent = 'lucro ' + fmt(lucroParaBdi(it, bdi), 2) + '%';
  }

  function confirmar(input) {
    var tr = linhaDe(input); if (!tr) return;
    var it = acharItem(tr.dataset.item); if (!it) return;
    var campo = input.dataset.campo, v = lerNumero(input.value);
    var original = { qtd: it.quantidade, custo: it.custoUnitario, bdi: it.bdi * 100, venda: it.vendaUnitario }[campo];
    if (!isFinite(v)) { input.value = fmt(original, 2); return mostrarAviso('Valor inválido.', 'erro'); }
    if (Math.abs(v - original) < 0.005) return;
    tr.classList.add('salvando');
    var fim = function () { tr.classList.remove('salvando'); };
    if (campo === 'qtd') return salvarQuantidadeInline_(it.id, v);
    if (campo === 'custo') return salvarCustoInline_(it.id, v);
    if (!(it.custoUnitario > 0)) { fim(); input.value = fmt(original, 2); return mostrarAviso('Item sem custo: informe o custo antes do preço.', 'erro'); }
    var bdi = campo === 'bdi' ? v / 100 : v / it.custoUnitario - 1;
    var dados = parametros(it, lucroParaBdi(it, bdi));
    if (baseItem(it) + dados.lucroEsperado >= 100) { fim(); return mostrarAviso('BDI alto demais para este item.', 'erro'); }
    salvar(it.id, dados).then(function (r) {
      aplicarRespostaEdicaoItem_(r);
      mostrarAviso('Preço atualizado: lucro de ' + fmt(dados.lucroEsperado, 2) + '% neste item.', 'sucesso');
    }, function (e) { fim(); mostrarErroGeral(e); });
  }

  document.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('orc-in')) previa(e.target); });
  document.addEventListener('change', function (e) { if (e.target.classList && e.target.classList.contains('orc-in')) confirmar(e.target); });
  document.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('orc-in')) setTimeout(function () { e.target.select(); }, 0); });
  document.addEventListener('keydown', function (e) {
    var t = e.target; if (!t.classList || !t.classList.contains('orc-in')) return;
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var todos = Array.prototype.slice.call(document.querySelectorAll('input.orc-in[data-campo="' + t.dataset.campo + '"]'));
      var i = todos.indexOf(t), prox = todos[i + (e.key === 'ArrowUp' ? -1 : 1)];
      t.blur(); // dispara o change (salva)
      if (prox) prox.focus();
    } else if (e.key === 'Escape') {
      var it = acharItem((linhaDe(t) || {}).dataset ? linhaDe(t).dataset.item : '');
      if (it) { t.value = fmt({ qtd: it.quantidade, custo: it.custoUnitario, bdi: it.bdi * 100, venda: it.vendaUnitario }[t.dataset.campo], 2); previa(t); }
      t.blur();
    }
  });

  // ---------- ajuste do orçamento inteiro ----------
  function totalComLucro(itens, lucro) {
    return itens.reduce(function (s, it) {
      var d = 1 - (baseItem(it) + lucro) / 100;
      return s + (d > 0 ? it.custoUnitario * it.quantidade / d : Infinity);
    }, 0);
  }

  function aplicarLucroEmTodos(lucroPorItem, mensagem) {
    var itens = todosItens().filter(function (it) { return it.custoUnitario > 0; });
    if (!itens.length) return mostrarAviso('Nenhum item com custo neste orçamento.', 'erro');
    var box = document.getElementById('orc-ajuste-status');
    var feitos = 0, ultimaPorEtapa = {}, fila = itens.slice(), erros = [];
    if (box) box.textContent = 'Aplicando em ' + itens.length + ' itens...';
    function proximo() {
      var it = fila.shift(); if (!it) return Promise.resolve();
      return salvar(it.id, parametros(it, lucroPorItem(it))).then(function (r) {
        ultimaPorEtapa[r.etapa.id] = r; feitos++;
        if (box) box.textContent = 'Aplicando... ' + feitos + ' de ' + itens.length;
      }, function (e) { erros.push(e.message); }).then(proximo);
    }
    Promise.all([proximo(), proximo(), proximo()]).then(function () {
      Object.keys(ultimaPorEtapa).forEach(function (k) { aplicarRespostaEdicaoItem_(ultimaPorEtapa[k]); });
      if (box) box.textContent = '';
      if (erros.length) mostrarAviso('Alguns itens não foram atualizados: ' + erros[0], 'erro');
      else mostrarAviso(mensagem, 'sucesso');
    });
  }

  window.orcAplicarTotal_ = function () {
    var alvo = lerNumero(document.getElementById('orc-alvo-total').value);
    var itens = todosItens().filter(function (it) { return it.custoUnitario > 0 && it.quantidade > 0; });
    if (!(alvo > 0)) return mostrarAviso('Informe o preço total desejado.', 'erro');
    if (!itens.length) return mostrarAviso('Nenhum item com custo neste orçamento.', 'erro');
    var maxBase = Math.max.apply(null, itens.map(baseItem));
    var lo = -1000, hi = 100 - maxBase - 1e-6;
    if (totalComLucro(itens, lo) > alvo) return mostrarAviso('Esse valor fica abaixo do custo com impostos e taxas.', 'erro');
    for (var k = 0; k < 200; k++) { var m = (lo + hi) / 2; if (totalComLucro(itens, m) < alvo) lo = m; else hi = m; }
    var lucro = (lo + hi) / 2;
    if (!confirm('Aplicar lucro de ' + fmt(lucro, 2) + '% em todos os ' + itens.length + ' itens para o orçamento fechar em R$ ' + fmt(alvo, 2) + '?')) return;
    aplicarLucroEmTodos(function () { return lucro; }, 'Orçamento ajustado para R$ ' + fmt(alvo, 2) + ' (lucro de ' + fmt(lucro, 2) + '%).');
  };

  window.orcAplicarLucro_ = function () {
    var lucro = lerNumero(document.getElementById('orc-alvo-lucro').value);
    if (!isFinite(lucro)) return mostrarAviso('Informe o lucro (%).', 'erro');
    var n = todosItens().filter(function (it) { return it.custoUnitario > 0; }).length;
    if (!confirm('Aplicar lucro de ' + fmt(lucro, 2) + '% em todos os ' + n + ' itens?')) return;
    aplicarLucroEmTodos(function () { return lucro; }, 'Lucro de ' + fmt(lucro, 2) + '% aplicado em todos os itens.');
  };

  window.orcPreviaTotal_ = function () {
    var el = document.getElementById('orc-alvo-info'), alvo = lerNumero(document.getElementById('orc-alvo-total').value);
    var itens = todosItens().filter(function (it) { return it.custoUnitario > 0 && it.quantidade > 0; });
    if (!el) return;
    if (!(alvo > 0) || !itens.length) { el.textContent = ''; return; }
    var custo = itens.reduce(function (s, it) { return s + it.custoUnitario * it.quantidade; }, 0);
    el.textContent = 'BDI médio resultante: ' + fmt((alvo / custo - 1) * 100, 2) + '%';
  };

  var resumoOriginal = resumoBDIOrcamentoHtml_;
  resumoBDIOrcamentoHtml_ = function (o) {
    var podeEditar = ESTADO.usuario.permissoes.orcamentos.editar;
    var custo = Number(o.custoTotal) || 0, venda = Number(o.vendaTotal) || 0;
    var bdiMedio = custo > 0 ? (venda / custo - 1) : 0, margem = venda > 0 ? (Number(o.valorLucro) || 0) / venda : 0;
    var linha = function (rot, val, extra) { return '<div class="orc-res-l' + (extra || '') + '"><span>' + rot + '</span><b>' + val + '</b></div>'; };
    var h = '<div class="cartao orc-resumo" id="orcamento-resumo-bdi">' +
      '<div class="orc-res-total"><span>Total do orçamento</span><strong>' + formatarMoeda(venda) + '</strong>' +
      '<small>BDI médio ' + fmt(bdiMedio * 100, 2) + '% · lucro ' + fmt(margem * 100, 2) + '% da venda</small></div>' +
      linha('Custo direto', formatarMoeda(custo)) +
      linha('Imposto', formatarMoeda(o.valorImposto)) +
      linha('Taxa administrativa', formatarMoeda(o.valorTaxaAdm)) +
      linha('Taxa de engenharia', formatarMoeda(o.valorTaxaEng)) +
      linha('Lucro', formatarMoeda(o.valorLucro), ' lucro');
    if (podeEditar) {
      h += '<div class="orc-ajuste"><h4>Ajuste rápido de preço</h4>' +
        '<label>Preço total desejado</label><div class="orc-ajuste-l"><div class="orc-camp"><span>R$</span><input id="orc-alvo-total" inputmode="decimal" placeholder="' + fmt(venda, 2) + '" oninput="orcPreviaTotal_()" onkeydown="if(event.key===\'Enter\')orcAplicarTotal_()"></div>' +
        '<button class="botao-primario" onclick="orcAplicarTotal_()">Aplicar</button></div><div id="orc-alvo-info" class="orc-dica"></div>' +
        '<label>Lucro para todos os itens</label><div class="orc-ajuste-l"><div class="orc-camp"><input id="orc-alvo-lucro" inputmode="decimal" placeholder="' + fmt(margem * 100, 2) + '" onkeydown="if(event.key===\'Enter\')orcAplicarLucro_()"><span>%</span></div>' +
        '<button class="botao-secundario" onclick="orcAplicarLucro_()">Aplicar</button></div>' +
        '<div id="orc-ajuste-status" class="orc-dica"></div>' +
        '<p class="orc-dica">Na tabela, digite o <b>BDI</b> ou a <b>venda unit.</b> e tecle Enter: o outro é recalculado e o lucro do item é ajustado. Imposto e taxas não mudam.</p></div>';
    }
    return h + '</div>';
  };
  void resumoOriginal;

  // ---------- cabeçalho da tabela com 9 colunas ----------
  var etapaOriginal = etapaCorpoHtml_;
  etapaCorpoHtml_ = function (etapa, podeEditar, podeCriar) {
    var h = etapaOriginal(etapa, podeEditar, podeCriar);
    return h.replace('<th>Item</th><th>Qtde</th><th>Custo Unit.</th><th>Custo Total</th><th>BDI Aplicado</th><th>Venda Unit.</th><th>Venda Total</th>' + (podeEditar ? '<th>Ações</th>' : ''),
      '<th>Item</th><th class="num">Qtde</th><th class="num">Custo unit.</th><th class="num">Custo total</th><th class="num">BDI %</th><th class="num">Venda unit.</th><th class="num">Venda total</th>' + (podeEditar ? '<th></th>' : ''))
      .replace('<table>', '<table class="orc-tabela">');
  };

  // ---------- detalhe do orçamento em duas colunas (resumo fixo à direita) ----------
  var detalheOriginal = desenharDetalheOrcamento;
  desenharDetalheOrcamento = function (orcamento) {
    var r = detalheOriginal.apply(this, arguments);
    var corpo = document.getElementById('detalhe-orcamento-corpo') || document.getElementById('conteudo-modulo');
    var resumo = document.getElementById('orcamento-resumo-bdi');
    if (corpo && resumo && !document.getElementById('orc-grade')) {
      var grade = document.createElement('div'); grade.id = 'orc-grade';
      var esq = document.createElement('div'); esq.className = 'orc-principal';
      var dir = document.createElement('aside'); dir.className = 'orc-lateral';
      while (corpo.firstChild) esq.appendChild(corpo.firstChild);
      dir.appendChild(resumo);
      grade.appendChild(esq); grade.appendChild(dir); corpo.appendChild(grade);
    }
    return r;
  };
})();
