function numeroPorExtenso_(valor) {
  var valorArred = Math.round((Number(valor) || 0) * 100) / 100;
  var inteiro = Math.floor(valorArred);
  var centavos = Math.round((valorArred - inteiro) * 100);

  var resultado = extensoInteiro_(inteiro) + ' ' + (inteiro === 1 ? 'real' : 'reais');

  if (centavos > 0) {
    resultado += ' e ' + extensoInteiro_(centavos) + ' ' + (centavos === 1 ? 'centavo' : 'centavos');
  }
  return resultado;
}

function extensoInteiro_(numero) {
  if (numero === 0) return 'zero';

  var unidades = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  var dezA19 = ['dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  var dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  var centenas = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  function ateNoveNoveNove(n) {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    var c = Math.floor(n / 100);
    var resto = n % 100;
    var partes = [];
    if (c > 0) partes.push(centenas[c]);
    if (resto > 0) {
      if (resto < 10) partes.push(unidades[resto]);
      else if (resto < 20) partes.push(dezA19[resto - 10]);
      else {
        var d = Math.floor(resto / 10);
        var u = resto % 10;
        partes.push(u > 0 ? dezenas[d] + ' e ' + unidades[u] : dezenas[d]);
      }
    }
    return partes.join(' e ');
  }

  var escalas = [
    { valor: 1000000000, singular: 'bilhão', plural: 'bilhões' },
    { valor: 1000000, singular: 'milhão', plural: 'milhões' },
    { valor: 1000, singular: 'mil', plural: 'mil' }
  ];

  var grupos = [];
  var resto = numero;
  escalas.forEach(function (escala) {
    var qtd = Math.floor(resto / escala.valor);
    if (qtd > 0) {
      if (escala.valor === 1000 && qtd === 1) grupos.push('mil');
      else grupos.push(ateNoveNoveNove(qtd) + ' ' + (qtd === 1 ? escala.singular : escala.plural));
      resto = resto % escala.valor;
    }
  });
  if (resto > 0) grupos.push(ateNoveNoveNove(resto));

  return grupos.join(' ');
}
