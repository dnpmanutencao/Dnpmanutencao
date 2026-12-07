#!/usr/bin/env python3
"""Gera sistema/index.html a partir do código do Apps Script em sistema/servidor/.

O Index.html do Apps Script usa <?!= include('Arquivo'); ?> para juntar os arquivos .html.
Aqui o mesmo é feito de forma estática, e entram também:
  - ponte.js  (recria o google.script.run chamando o servidor por HTTP)
  - tema.css  (visual no padrão do app DNP Gestão)

Uso:  python3 sistema/build.py
Rode sempre que mudar algum arquivo de sistema/servidor/ e faça o commit do index.html gerado.
"""
import os
import re

AQUI = os.path.dirname(os.path.abspath(__file__))
SERV = os.path.join(AQUI, 'servidor')


def ler(nome):
    with open(os.path.join(SERV, nome), encoding='utf-8') as f:
        return f.read()


def main():
    html = ler('Index.html')

    # entrada direta pelo app Gestão (?c=codigo)
    html = html.replace("var DNP_LINK = '<?= codigoLink ?>';",
                        "var DNP_LINK = (new URLSearchParams(location.search).get('c') || '').replace(/[^a-f0-9]/g, '');")

    def incluir(m):
        return ler(m.group(1) + '.html')
    html = re.sub(r"<\?!=\s*include\('([A-Za-z0-9_]+)'\);?\s*\?>", incluir, html)

    if '<?' in html:
        raise SystemExit('Sobrou marcação de template do Apps Script no index: ' + html[html.index('<?'):][:80])

    cabeca = (
        '<meta charset="utf-8">\n'
        '  <meta name="viewport" content="width=device-width, initial-scale=1">\n'
        '  <meta name="theme-color" content="#0B1A2E">\n'
        '  <title>DNP - Sistema de Gestão</title>\n'
        '  <link rel="icon" href="icon.svg" type="image/svg+xml">\n'
        '  <script src="ponte.js"></script>\n'
    )
    html = html.replace('<head>', '<head>\n  ' + cabeca, 1)
    html = html.replace('</head>', '  <link rel="stylesheet" href="tema.css">\n</head>', 1)

    # logo da DNP no login e na barra lateral
    html = html.replace('<div class="cartao-login">',
                        '<div class="cartao-login">\n      <div class="login-marca"><img src="logo-dnp.jpg" alt="DNP"></div>', 1)
    html = html.replace('<div class="logo">DNP<span>Manutenção e Instalação Industrial</span></div>',
                        '<div class="logo"><img src="logo-marca.png" alt="DNP"><span>Sistema de Gestão</span></div>', 1)
    html = html.replace('<h1>DNP - Manutenção e Instalação Industrial</h1>', '<h1>Entrar no sistema</h1>', 1)
    html = html.replace('<body>', '<body>\n  <div id="ponte-carregando"></div>', 1)
    # ícone que faltava no menu (EPI / Treinamentos)
    _a, _b, _c = html.rpartition('</body>')
    html = _a + '<script src="shell.js"></script>\n<script src="orcamento-rapido.js"></script>\n<script>if (typeof ICONES_MODULOS === "object" && !ICONES_MODULOS.epi) ICONES_MODULOS.epi = \'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>\';</script>\n</body>' + _c

    destino = os.path.join(AQUI, 'index.html')
    with open(destino, 'w', encoding='utf-8') as f:
        f.write(html.replace('<head>', '<head>\n  <!-- GERADO por sistema/build.py a partir de sistema/servidor/. Não edite à mão. -->', 1))
    print('ok:', destino, len(html), 'caracteres')


if __name__ == '__main__':
    main()
