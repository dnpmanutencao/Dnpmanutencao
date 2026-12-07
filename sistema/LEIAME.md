# DNP – Sistema de Gestão (versão web no GitHub Pages)

Endereço: https://dnpmanutencao.github.io/Dnpmanutencao/sistema/

Esta é a mesma tela do sistema do Apps Script, publicada no GitHub Pages e com o visual do app DNP Gestão.
O servidor continua sendo o Apps Script de sempre: planilhas, Drive, folha, RH, EPI, propostas e financeiro
não mudaram. O link antigo do Apps Script continua funcionando em paralelo.

## Como funciona

| Arquivo | O que é |
|---|---|
| `servidor/` | Cópia completa do projeto do Apps Script (`.gs`, `.html`, `appsscript.json`, `.clasp.json`). |
| `ponte.js` | Recria o `google.script.run`: cada chamada da tela vira um POST para a implantação do Apps Script, pelas rotas que o app Gestão já usa (`gLogin` para entrar e `sistema` para as funções). |
| `tema.css` | Visual no padrão do app DNP Gestão (azul-marinho #0B1A2E e laranja #F07C00). |
| `shell.js` | Menu agrupado (Comercial, Operação, Gestão), barra superior com a tela atual, avatar e data. |
| `orcamento-rapido.js` | Orçamento: BDI e venda unitária digitáveis na tabela (um recalcula o outro, Enter salva e desce), resumo fixo com "Preço total desejado" e "Lucro para todos os itens". Ajusta só o lucro de cada item; imposto e taxas ficam iguais. |
| `build.py` | Junta o `servidor/Index.html` com os arquivos incluídos e gera o `index.html`. |
| `index.html` | Gerado pelo `build.py`. Não edite à mão. |

O login é o mesmo do sistema (e-mail e senha). As permissões de cada usuário são checadas no servidor,
dentro de cada função, do mesmo jeito que no Apps Script.

## Visual novo e orçamento rápido também no Apps Script

`tema.css`, `shell.js` e `orcamento-rapido.js` são as fontes. O `sincronizar.py` coloca o conteúdo deles
no fim de `servidor/Estilos.html` e `servidor/AppJS.html` (entre os marcadores WEB:INICIO/WEB:FIM) e
ajusta o logo no `servidor/Index.html`. Assim as duas versões (Apps Script e GitHub) ficam iguais.

## Quando mudar o sistema

1. Altere o código no Apps Script (ou em `servidor/` e envie com `clasp push`).
2. Mantenha `servidor/` igual ao Apps Script (`clasp pull` dentro de `servidor/`).
3. Rode `python3 sistema/sincronizar.py && python3 sistema/build.py` e faça o commit do `index.html` gerado.
4. Se mudou algum `.gs`, crie uma nova versão na implantação do Apps Script (Implantar → Gerenciar implantações → editar → Nova versão), sem trocar a URL.

## Observações

- Funções novas chamadas pela tela precisam ter `token` como 1º parâmetro (regra da rota `sistema`).
- A entrada direta pelo botão do app Gestão (`?c=código`) continua abrindo a versão do Apps Script.
