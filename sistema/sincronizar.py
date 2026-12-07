#!/usr/bin/env python3
"""Coloca o visual novo e a edição rápida de orçamento dentro do código do Apps Script (sistema/servidor/).

Fontes (edite estes):
  sistema/tema.css             -> vai para o fim do servidor/Estilos.html
  sistema/shell.js             -> vai para o fim do servidor/AppJS.html
  sistema/orcamento-rapido.js  -> vai para o fim do servidor/AppJS.html
O trecho fica entre os marcadores WEB:INICIO / WEB:FIM e é trocado inteiro a cada execução.
O Index.html recebe o logo (servido pelo GitHub Pages, que funciona nas duas versões).

Depois rode:  python3 sistema/build.py   e copie Estilos.html, AppJS.html e Index.html para o Apps Script.
"""
import os
import re

AQUI = os.path.dirname(os.path.abspath(__file__))
SERV = os.path.join(AQUI, 'servidor')
URL_BASE = 'https://dnpmanutencao.github.io/Dnpmanutencao/sistema/'
INI, FIM = '<!-- WEB:INICIO (gerado por sistema/sincronizar.py) -->', '<!-- WEB:FIM -->'

ICONE_EPI = ('<script>if (typeof ICONES_MODULOS === "object" && !ICONES_MODULOS.epi) ICONES_MODULOS.epi = '
             '\'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
             'stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>\';</script>')


def ler(caminho):
    with open(caminho, encoding='utf-8') as f:
        return f.read()


def gravar(caminho, txt):
    with open(caminho, 'w', encoding='utf-8') as f:
        f.write(txt)


def trocar_bloco(txt, bloco):
    txt = re.sub(r'\n?' + re.escape(INI) + r'.*?' + re.escape(FIM) + r'\n?', '\n', txt, flags=re.S).rstrip('\n')
    return txt + '\n' + INI + '\n' + bloco + '\n' + FIM + '\n'


def main():
    css = ler(os.path.join(AQUI, 'tema.css'))
    p = os.path.join(SERV, 'Estilos.html')
    gravar(p, trocar_bloco(ler(p), '<style>\n' + css + '\n</style>'))

    js = ler(os.path.join(AQUI, 'shell.js')) + '\n' + ler(os.path.join(AQUI, 'orcamento-rapido.js'))
    if '</script' in js:
        raise SystemExit('Os .js não podem conter "</script".')
    p = os.path.join(SERV, 'AppJS.html')
    gravar(p, trocar_bloco(ler(p), ICONE_EPI + '\n<script>\n' + js + '\n</script>'))

    p = os.path.join(SERV, 'Index.html')
    idx = ler(p)
    if 'login-marca' not in idx:
        idx = idx.replace('<div class="cartao-login">',
                          '<div class="cartao-login">\n      <div class="login-marca"><img src="' + URL_BASE + 'logo-dnp.jpg" alt="DNP"></div>', 1)
        idx = idx.replace('<h1>DNP - Manutenção e Instalação Industrial</h1>', '<h1>Entrar no sistema</h1>', 1)
        idx = idx.replace('<div class="logo">DNP<span>Manutenção e Instalação Industrial</span></div>',
                          '<div class="logo"><img src="' + URL_BASE + 'logo-marca.png" alt="DNP"><span>Sistema de Gestão</span></div>', 1)
        idx = idx.replace('<body>', '<body>\n  <div id="ponte-carregando"></div>', 1)
        gravar(p, idx)
    print('ok: Estilos.html, AppJS.html e Index.html atualizados em', SERV)


if __name__ == '__main__':
    main()
