// ---------- Sócios (cadastro + participação) ----------

var SOCIOS_TIPOS_MOVIMENTACAO = ['Aporte', 'Retirada', 'ProLabore'];
var FIN_CATEGORIA_RETIRADA_SOCIO = 'Retirada de Sócio';
var FIN_CATEGORIA_PROLABORE = 'Pró-labore';

function rotuloMovimentacaoSocio_(tipo) {
  if (tipo === 'Aporte') return 'Aporte';
  if (tipo === 'ProLabore') return 'Pró-labore';
  return 'Retirada';
}

function categoriaFinanceiraMovimentacaoSocio_(tipo) {
  if (tipo === 'Aporte') return FIN_CATEGORIA_APORTE;
  if (tipo === 'ProLabore') return FIN_CATEGORIA_PROLABORE;
  return FIN_CATEGORIA_RETIRADA_SOCIO;
}

function obterMapaSocios_() {
  var dados = obterDadosAba_(CONFIG.ABAS.SOCIOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    mapa[dados[i][0]] = { nome: dados[i][1], percentualParticipacao: Number(dados[i][2]) || 0, ativo: dados[i][4] };
  }
  return mapa;
}

// Saldo de cada sócio = soma dos aportes - soma das retiradas - soma dos pró-labores.
// Percorre o extrato inteiro uma única vez (usado tanto na lista quanto no resumo).
function calcularSaldosSocios_() {
  var dados = obterDadosAba_(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);
  var saldos = {};
  for (var i = 1; i < dados.length; i++) {
    var socioId = dados[i][1];
    var tipo = dados[i][2];
    var valor = Number(dados[i][3]) || 0;
    if (!saldos[socioId]) saldos[socioId] = { totalAportado: 0, totalRetirado: 0, totalProLabore: 0 };
    if (tipo === 'Aporte') saldos[socioId].totalAportado += valor;
    else if (tipo === 'ProLabore') saldos[socioId].totalProLabore += valor;
    else saldos[socioId].totalRetirado += valor;
  }
  return saldos;
}

function listarSocios(token) {
  exigirPermissao_(token, 'socios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.SOCIOS);
  var saldos = calcularSaldosSocios_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var id = dados[i][0];
    var s = saldos[id] || { totalAportado: 0, totalRetirado: 0, totalProLabore: 0 };
    lista.push({
      id: id, nome: dados[i][1], percentualParticipacao: Number(dados[i][2]) || 0,
      dataEntrada: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'yyyy-MM-dd') : '',
      ativo: dados[i][4],
      totalAportado: arredondarMoeda_(s.totalAportado), totalRetirado: arredondarMoeda_(s.totalRetirado),
      totalProLabore: arredondarMoeda_(s.totalProLabore),
      saldoAtual: arredondarMoeda_(s.totalAportado - s.totalRetirado - s.totalProLabore)
    });
  }
  return lista;
}

function listarSociosAtivos(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.SOCIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][4]) continue;
    lista.push({ id: dados[i][0], nome: dados[i][1] });
  }
  return lista;
}

function validarDadosSocio_(dados) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome do sócio.');
  var percentual = Number(dados.percentualParticipacao);
  if (!(percentual > 0) || percentual > 100) throw new Error('Informe um percentual de participação entre 0 e 100.');
}

function criarSocio(token, dados) {
  var usuario = exigirPermissao_(token, 'socios', 'criar');
  validarDadosSocio_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SOCIOS);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, dados.nome.trim(), Number(dados.percentualParticipacao),
    dados.dataEntrada ? new Date(dados.dataEntrada) : new Date(), true, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.SOCIOS);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_SOCIO', dados.nome);
  return { sucesso: true, id: novoId };
}

function editarSocio(token, socioId, dados) {
  var usuario = exigirPermissao_(token, 'socios', 'editar');
  validarDadosSocio_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SOCIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(socioId)) {
      aba.getRange(i + 1, 2, 1, 3).setValues([[
        dados.nome.trim(), Number(dados.percentualParticipacao),
        dados.dataEntrada ? new Date(dados.dataEntrada) : valores[i][3]
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.SOCIOS);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_SOCIO', dados.nome);
      return { sucesso: true };
    }
  }
  throw new Error('Sócio não encontrado.');
}

function alternarStatusSocio(token, socioId, ativo) {
  exigirPermissao_(token, 'socios', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.SOCIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(socioId)) {
      aba.getRange(i + 1, 5).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.SOCIOS);
      return { sucesso: true };
    }
  }
  throw new Error('Sócio não encontrado.');
}

// ---------- Resumo (capital social x participação combinada) ----------

// Compara, para cada sócio, o % de participação combinado (o que consta no contrato) com o
// % que ele efetivamente representa do capital líquido já aportado por todos — é o jeito
// mais direto de flagrar "sócio X tem 20% de participação mas só aportou 5% do capital".
function obterResumoSocios(token) {
  exigirPermissao_(token, 'socios', 'ver');
  var lista = listarSocios(token);
  var capitalLiquidoTotal = lista.reduce(function (acc, s) { return acc + Math.max(0, s.saldoAtual); }, 0);
  var percentualParticipacaoTotal = lista.reduce(function (acc, s) { return acc + s.percentualParticipacao; }, 0);

  var linhas = lista.map(function (s) {
    var percentualCapitalReal = capitalLiquidoTotal > 0 ? (Math.max(0, s.saldoAtual) / capitalLiquidoTotal) * 100 : 0;
    return {
      id: s.id, nome: s.nome, ativo: s.ativo,
      percentualParticipacao: s.percentualParticipacao,
      percentualCapitalReal: Math.round(percentualCapitalReal * 10) / 10,
      totalAportado: s.totalAportado, totalRetirado: s.totalRetirado, totalProLabore: s.totalProLabore,
      saldoAtual: s.saldoAtual
    };
  });

  return {
    socios: linhas,
    capitalSocialTotal: arredondarMoeda_(lista.reduce(function (acc, s) { return acc + s.totalAportado; }, 0)),
    capitalLiquidoTotal: arredondarMoeda_(capitalLiquidoTotal),
    totalRetiradoGeral: arredondarMoeda_(lista.reduce(function (acc, s) { return acc + s.totalRetirado + s.totalProLabore; }, 0)),
    percentualParticipacaoTotal: Math.round(percentualParticipacaoTotal * 10) / 10
  };
}

// ---------- Movimentações (Aporte / Retirada / Pró-labore) ----------

// Toda movimentação de sócio já sai "Baixada" no Financeiro (o dinheiro entrou ou saiu de
// fato na Data informada) e fica espelhada em MovimentacoesSocios para poder abrir o extrato
// por sócio sem precisar reler a categoria de cada lançamento do ledger geral.
function registrarMovimentacaoSocio(token, dados) {
  var usuario = exigirPermissao_(token, 'socios', 'criar');
  if (!dados || !dados.socioId) throw new Error('Selecione o sócio.');
  if (SOCIOS_TIPOS_MOVIMENTACAO.indexOf(dados.tipo) === -1) throw new Error('Tipo de movimentação inválido.');
  if (!(Number(dados.valor) > 0)) throw new Error('Informe um valor maior que zero.');
  if (!dados.data) throw new Error('Informe a data da movimentação.');

  var mapaSocios = obterMapaSocios_();
  var socio = mapaSocios[dados.socioId];
  if (!socio) throw new Error('Sócio não encontrado.');

  var planilha = obterPlanilha_();
  var novoId = Utilities.getUuid();
  var lancId = Utilities.getUuid();
  var valor = arredondarMoeda_(dados.valor);
  var observacao = String(dados.observacao || '').trim();
  var ehEntrada = dados.tipo === 'Aporte';
  var categoria = categoriaFinanceiraMovimentacaoSocio_(dados.tipo);
  var descricao = rotuloMovimentacaoSocio_(dados.tipo) + ' - ' + socio.nome + (observacao ? ' — ' + observacao : '');

  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  abaLanc.appendRow([
    lancId, ehEntrada ? 'Entrada' : 'Saida', categoria, '', descricao,
    valor, new Date(dados.data), new Date(dados.data), 'Baixado', new Date(dados.data), socio.nome,
    'MovimentacaoSocio', novoId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);

  var abaMov = planilha.getSheetByName(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);
  abaMov.appendRow([
    novoId, dados.socioId, dados.tipo, valor, new Date(dados.data), observacao, lancId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);

  registrarLog_(usuario.id, usuario.email, 'REGISTRAR_MOVIMENTACAO_SOCIO', rotuloMovimentacaoSocio_(dados.tipo) + ' - ' + socio.nome + ' - ' + valor);
  return { sucesso: true, id: novoId };
}

function listarMovimentacoesSocios(token, socioId) {
  exigirPermissao_(token, 'socios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);
  var mapaSocios = obterMapaSocios_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (socioId && String(dados[i][1]) !== String(socioId)) continue;
    var sid = dados[i][1];
    lista.push({
      id: dados[i][0], socioId: sid,
      nomeSocio: (mapaSocios[sid] && mapaSocios[sid].nome) || '(sócio removido)',
      tipo: dados[i][2], valor: Number(dados[i][3]) || 0,
      data: dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'yyyy-MM-dd') : '',
      observacao: dados[i][5] || ''
    });
  }
  lista.sort(function (a, b) { return a.data < b.data ? 1 : -1; });
  return lista;
}

function excluirMovimentacaoSocio(token, movimentacaoId) {
  var usuario = exigirPermissao_(token, 'socios', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(movimentacaoId)) {
      var lancId = valores[i][6];
      if (lancId) {
        var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
        var valoresLanc = abaLanc.getDataRange().getValues();
        for (var j = valoresLanc.length - 1; j >= 1; j--) {
          if (String(valoresLanc[j][0]) === String(lancId)) { abaLanc.deleteRow(j + 1); break; }
        }
        invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      }
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.MOVIMENTACOES_SOCIOS);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_MOVIMENTACAO_SOCIO', movimentacaoId);
      return { sucesso: true };
    }
  }
  throw new Error('Movimentação não encontrada.');
}
