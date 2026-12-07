#!/usr/bin/env python3
"""Gera sistema/index.html a partir do código do Apps Script em sistema/servidor/.

O Index.html do Apps Script usa <?!= include('Arquivo'); ?> para juntar os arquivos .html.
Aqui o mesmo é feito de forma estática, e entram também:
  - ponte.js  (recria o google.script.run chamando o servidor por HTTP)

Uso:  python3 sistema/sincronizar.py && python3 sistema/build.py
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
    # o visual (tema.css) e os scripts (shell.js, orcamento-rapido.js) já estão dentro de
    # servidor/Estilos.html e servidor/AppJS.html — rode antes o sincronizar.py
    if 'WEB:INICIO' not in html:
        raise SystemExit('Rode antes: python3 sistema/sincronizar.py')

    destino = os.path.join(AQUI, 'index.html')
    with open(destino, 'w', encoding='utf-8') as f:
        f.write(html.replace('<head>', '<head>\n  <!-- GERADO por sistema/build.py a partir de sistema/servidor/. Não edite à mão. -->', 1))
    print('ok:', destino, len(html), 'caracteres')


if __name__ == '__main__':
    main()
