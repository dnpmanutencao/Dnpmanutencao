function doGet(e) {
  var t = HtmlService.createTemplateFromFile('Index');
  t.codigoLink = String((e && e.parameter && e.parameter.c) || '').replace(/[^a-f0-9]/g, ''); // entrada direta pelo app (sócios)
  return t
    .evaluate()
    .setTitle(CONFIG.NOME_EMPRESA + ' - Sistema de Gestão')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(nomeArquivo) {
  return HtmlService.createHtmlOutputFromFile(nomeArquivo).getContent();
}
