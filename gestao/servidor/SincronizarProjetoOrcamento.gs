// Inserir em Orcamentos.gs, chamada dentro de editarDadosOrcamento logo após gravar o orçamento:
//   var tituloAntigo = String(valores[i][2] || '');
//   aba.getRange(...).setValues(...);
//   sincronizarProjetoComOrcamento_(orcamentoId, dados.clienteId, tituloAntigo, dados.titulo.trim());

// Mantém a obra (Projetos) alinhada ao orçamento de origem quando o título ou o cliente muda.
// Se o título da obra contém o título antigo (ex.: "Cliente - <título> (datas)"), troca só essa parte;
// senão, a obra passa a ter o título novo. A pasta da obra no Drive é renomeada quando tinha o nome antigo.
function sincronizarProjetoComOrcamento_(orcamentoId, clienteId, tituloAntigo, tituloNovo) {
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.PROJETOS);
  if (!aba) return 0;
  var valores = aba.getDataRange().getValues();
  var alterados = 0;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][1]) !== String(orcamentoId)) continue;
    var atual = String(valores[i][3] || '');
    var novo = (tituloAntigo && atual.indexOf(tituloAntigo) >= 0) ? atual.split(tituloAntigo).join(tituloNovo) : tituloNovo;
    aba.getRange(i + 1, 3, 1, 2).setValues([[clienteId || valores[i][2], novo]]);
    alterados++;
    var pastaId = String(valores[i][10] || '');
    if (pastaId) {
      try {
        var pasta = DriveApp.getFolderById(pastaId);
        if (pasta.getName() === tituloAntigo || pasta.getName() === atual) pasta.setName(tituloNovo);
      } catch (e) { /* sem acesso à pasta: mantém o nome */ }
    }
  }
  if (alterados) invalidarCacheAba_(CONFIG.ABAS.PROJETOS);
  return alterados;
}
