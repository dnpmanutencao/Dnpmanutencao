/* DNP Sistema — ponte entre a tela (GitHub Pages) e o servidor (Apps Script).
   Recria o google.script.run do Apps Script: cada chamada vira um POST para a
   implantação do sistema (rotas "gLogin" e "sistema" do doPost), com o mesmo nome
   de função e os mesmos argumentos. Assim o código das telas continua igual ao do Apps Script. */
(function () {
  var API_URL = 'https://script.google.com/macros/s/AKfycbwlOXiIzS4mSxtW_xriuBU3rhlDIqp4fPvYOD7_o82ctZgL4AIuUVuXfIokqmQ67DiJ/exec';
  var TEMPO_LIMITE = 330000; // o Apps Script corta em 6 min
  var pendentes = 0;

  function carregando(delta) {
    pendentes = Math.max(0, pendentes + delta);
    var b = document.getElementById('ponte-carregando');
    if (b) b.classList.toggle('visivel', pendentes > 0);
  }

  function api(corpo) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, TEMPO_LIMITE) : 0;
    carregando(1);
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // evita o preflight de CORS
      body: JSON.stringify(corpo),
      redirect: 'follow',
      signal: ctl ? ctl.signal : undefined
    }).catch(function (e) {
      throw new Error(e && e.name === 'AbortError'
        ? 'O servidor demorou demais para responder. Tente de novo.'
        : 'Sem conexão com o servidor. Verifique a internet e tente de novo.');
    }).then(function (r) {
      return r.text().then(function (txt) {
        var j;
        try { j = JSON.parse(txt); } catch (e) { throw new Error('Resposta inválida do servidor (' + r.status + ').'); }
        if (!j.ok) throw new Error(j.erro || 'Erro no servidor.');
        return j.dados;
      });
    }).finally(function () { clearTimeout(t); carregando(-1); });
  }

  // Usa as rotas que o servidor já tem para o app DNP Gestão:
  //   gLogin   -> login com e-mail e senha do sistema (devolve o token da sessão do sistema)
  //   sistema  -> chama a função pública do sistema cujo 1º parâmetro é o token
  //               (o servidor recoloca o token e checa as permissões dentro da função)
  function chamar(fn, args) {
    if (fn === 'login') {
      return api({ acao: 'gLogin', email: args[0], senha: args[1] }).then(function (r) {
        return api({ acao: 'sistema', token: r.token, fn: 'validarSessao', args: [] }).then(function (v) {
          if (!v || !v.valido) throw new Error('Sessão inválida. Tente de novo.');
          return { sucesso: true, token: r.token, usuario: v.usuario };
        });
      }, function (e) {
        return { sucesso: false, mensagem: e.message };
      });
    }
    if (fn === 'trocarCodigoLink') return Promise.resolve({ valido: false }); // entrada por link só existe no Apps Script
    var token = args[0];
    if (!token) return Promise.reject(new Error('SESSAO: faça login novamente.'));
    return api({ acao: 'sistema', token: token, fn: fn, args: args.slice(1) });
  }

  // Como no Apps Script, google.script.run é um objeto fixo (o sistema substitui o
  // withSuccessHandler/withFailureHandler dele para travar botões durante a chamada).
  function corredor(ok, erro, obj) {
    var proprio = {};
    return new Proxy(proprio, {
      set: function (_, nome, valor) { proprio[nome] = valor; return true; },
      get: function (_, nome) {
        if (Object.prototype.hasOwnProperty.call(proprio, nome)) return proprio[nome];
        if (nome === 'withSuccessHandler') return function (f) { return corredor(f, erro, obj); };
        if (nome === 'withFailureHandler') return function (f) { return corredor(ok, f, obj); };
        if (nome === 'withUserObject') return function (o) { return corredor(ok, erro, o); };
        if (typeof nome !== 'string' || nome === 'then') return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          chamar(nome, args).then(function (d) {
            if (ok) ok(d, obj);
          }, function (e) {
            if (erro) erro(e, obj);
            else console.error('[' + nome + ']', e);
          });
        };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = corredor(null, null, undefined);
  window.google.script.host = { close: function () {}, setHeight: function () {}, setWidth: function () {}, editor: { focus: function () {} } };
})();
