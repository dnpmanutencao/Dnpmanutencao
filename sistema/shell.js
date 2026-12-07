/* DNP Sistema — moldura da versão web: menu agrupado, barra superior com o nome da tela,
   avatar do usuário e data. Só muda a apresentação; os módulos são os mesmos do Apps Script. */
(function () {
  if (typeof montarMenu !== 'function') return;

  var GRUPOS = [
    { nome: 'Comercial', mods: ['crm', 'orcamentos', 'inspecoes'] },
    { nome: 'Operação', mods: ['projetos', 'requisicoes', 'frequencia', 'epi'] },
    { nome: 'Gestão', mods: ['financeiro', 'socios', 'rh', 'usuarios'] }
  ];

  montarMenu = function () {
    var nav = document.getElementById('menu-nav'), perms = ESTADO.usuario.permissoes || {};
    nav.innerHTML = '';
    GRUPOS.forEach(function (g) {
      var visiveis = g.mods.filter(function (m) { return perms[m] && perms[m].ver; });
      if (!visiveis.length) return;
      var t = document.createElement('div'); t.className = 'menu-grupo'; t.textContent = g.nome; nav.appendChild(t);
      visiveis.forEach(function (chave) {
        var btn = document.createElement('button');
        btn.innerHTML = (ICONES_MODULOS[chave] || '') + '<span>' + NOMES_MODULOS[chave] + '</span>';
        btn.dataset.modulo = chave;
        btn.addEventListener('click', function () { abrirModulo(chave); fecharMenuMobile(); });
        nav.appendChild(btn);
      });
    });
  };

  function iniciais(nome) {
    var p = String(nome || '').trim().split(/\s+/);
    return ((p[0] || '')[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '');
  }

  function montarTopo() {
    var topo = document.querySelector('.topo'); if (!topo || topo.dataset.web) return;
    topo.dataset.web = '1';
    var info = topo.querySelector('.usuario-info');
    var titulo = document.createElement('div'); titulo.className = 'topo-titulo';
    titulo.innerHTML = '<small id="topo-grupo"></small><span id="topo-modulo"></span>';
    if (info) info.parentNode.replaceChild(titulo, info);
    var sair = document.getElementById('botao-logout');
    var dir = document.createElement('div'); dir.className = 'topo-direita';
    var hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    dir.innerHTML = '<span class="topo-data">' + hoje + '</span>' +
      '<div class="topo-usuario"><span class="avatar" id="topo-avatar"></span><span class="topo-nome"><b id="nome-usuario-topo"></b><small id="topo-email"></small></span></div>';
    topo.insertBefore(dir, sair);
    dir.appendChild(sair);
    sair.textContent = 'Sair';
  }

  var iniciar = iniciarSessao;
  iniciarSessao = function (token, usuario) {
    montarTopo();
    var r = iniciar.apply(this, arguments);
    document.getElementById('topo-avatar').textContent = iniciais(usuario.nome).toUpperCase();
    document.getElementById('topo-email').textContent = usuario.email || '';
    return r;
  };

  var abrir = abrirModulo;
  abrirModulo = function (chave) {
    var r = abrir.apply(this, arguments);
    var g = GRUPOS.filter(function (x) { return x.mods.indexOf(chave) >= 0; })[0];
    var tm = document.getElementById('topo-modulo'), tg = document.getElementById('topo-grupo');
    if (tm) tm.textContent = NOMES_MODULOS[chave] || '';
    if (tg) tg.textContent = g ? g.nome : '';
    document.body.dataset.modulo = chave;
    var c = document.getElementById('conteudo-modulo'); if (c) c.scrollTop = 0;
    return r;
  };
})();
