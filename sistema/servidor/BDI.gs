function obterConfigBDI_() {
  var linha = obterDadosAba_(CONFIG.ABAS.CONFIG_BDI)[1];
  return {
    imposto: Number(linha[1]) || 0,
    taxaAdministrativa: Number(linha[2]) || 0,
    taxaEngenharia: Number(linha[3]) || 0,
    lucroEsperado: Number(linha[4]) || 0
  };
}

function obterConfigBDI(token) {
  exigirPermissao_(token, 'orcamentos', 'ver');
  return obterConfigBDI_();
}

function salvarConfigBDI(token, dados) {
  exigirPermissao_(token, 'orcamentos', 'editar');
  validarParametrosBDI_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONFIG_BDI);
  aba.getRange(2, 2, 1, 4).setValues([[
    Number(dados.imposto) || 0, Number(dados.taxaAdministrativa) || 0,
    Number(dados.taxaEngenharia) || 0, Number(dados.lucroEsperado) || 0
  ]]);
  aba.getRange(2, 6).setValue(new Date());
  invalidarCacheAba_(CONFIG.ABAS.CONFIG_BDI);
  return { sucesso: true };
}

function validarParametrosBDI_(dados) {
  var soma = (Number(dados.imposto) || 0) + (Number(dados.taxaAdministrativa) || 0) +
    (Number(dados.taxaEngenharia) || 0) + (Number(dados.lucroEsperado) || 0);
  if (soma >= 100) {
    throw new Error('A soma de Imposto + Taxa Administrativa + Taxa de Engenharia + Lucro Esperado não pode ser igual ou maior que 100%.');
  }
}

function calcularBDI_(imposto, taxaAdministrativa, taxaEngenharia, lucroEsperado) {
  var soma = ((Number(imposto) || 0) + (Number(taxaAdministrativa) || 0) +
    (Number(taxaEngenharia) || 0) + (Number(lucroEsperado) || 0)) / 100;

  var denominador = 1 - soma;
  if (denominador <= 0) {
    throw new Error('A soma de Imposto + Taxa Administrativa + Taxa de Engenharia + Lucro Esperado não pode ser maior ou igual a 100%.');
  }
  return (1 / denominador) - 1;
}
