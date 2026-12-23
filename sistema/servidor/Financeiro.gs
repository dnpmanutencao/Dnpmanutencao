// ---------- Helpers ----------

function obterMapaProjetos_() {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    mapa[dados[i][0]] = { titulo: dados[i][3], status: dados[i][4], orcamentoId: dados[i][1], clienteId: dados[i][2] };
  }
  return mapa;
}

function calcularCustoPrevistoOrcamento_(orcamentoId) {
  if (!orcamentoId) return 0;
  var padraoNeutro = { imposto: 0, taxaAdministrativa: 0, taxaEngenharia: 0, lucroEsperado: 0 };
  var itens = listarItensOrcamento_(orcamentoId, padraoNeutro);
  return itens.reduce(function (acc, item) { return item.faturamentoDireto ? acc : acc + item.custoTotal; }, 0);
}

// Valor total contratado (venda) do orçamento, com o BDI real — usado para saber quanto
// ainda falta faturar de cada projeto (contratado - já medido/aprovado).
function calcularValorContratadoOrcamento_(orcamentoId) {
  if (!orcamentoId) return 0;
  var padrao = obterConfigBDI_();
  var itens = listarItensOrcamento_(orcamentoId, padrao);
  return itens.reduce(function (acc, item) { return item.faturamentoDireto ? acc : acc + item.vendaTotal; }, 0);
}

// Soma o valor FINAL de cada medição (ValorTotal - Desconto + Acréscimo) — não o bruto —
// senão o "faturado" usado no Saldo a Faturar e no Previsto x Executado fica maior do que o
// que realmente foi cobrado do cliente sempre que uma medição teve desconto.
function obterMapaFaturadoMedicoes_() {
  var dados = obterDadosAba_(CONFIG.ABAS.MEDICOES);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var status = dados[i][5];
    if (status !== 'Aprovada' && status !== 'Paga') continue;
    var projetoId = dados[i][1];
    var valorFinal = (Number(dados[i][6]) || 0) - (Number(dados[i][9]) || 0) + (Number(dados[i][10]) || 0);
    mapa[projetoId] = (mapa[projetoId] || 0) + valorFinal;
  }
  return mapa;
}

var FIN_CATEGORIA_APORTE = 'Aporte de Sócio';

function montarLancamento_(linha, mapaProjetos) {
  var projetoId = linha[3];
  return {
    id: linha[0], tipo: linha[1], categoria: linha[2], projetoId: projetoId,
    nomeProjeto: projetoId ? ((mapaProjetos[projetoId] && mapaProjetos[projetoId].titulo) || '(projeto removido)') : '',
    descricao: linha[4], valorTotal: Number(linha[5]) || 0,
    dataLancamento: linha[6] ? Utilities.formatDate(new Date(linha[6]), 'GMT', 'yyyy-MM-dd') : '',
    dataVencimento: linha[7] ? Utilities.formatDate(new Date(linha[7]), 'GMT', 'yyyy-MM-dd') : '',
    status: linha[8],
    dataBaixa: linha[9] ? Utilities.formatDate(new Date(linha[9]), 'GMT', 'yyyy-MM-dd') : '',
    fornecedorCliente: linha[10], origemTipo: linha[11], origemId: linha[12]
  };
}

function listarProjetosParaFinanceiro(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][4] === 'Cancelado') continue;
    lista.push({ id: dados[i][0], titulo: dados[i][3] });
  }
  return lista;
}

// ---------- Lançamentos (Entradas / Saídas — ledger unificado) ----------

function listarLancamentos(token, filtros) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var mapaProjetos = obterMapaProjetos_();
  filtros = filtros || {};

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (filtros.tipo && linha[1] !== filtros.tipo) continue;
    if (filtros.projetoId && String(linha[3]) !== String(filtros.projetoId)) continue;
    if (filtros.status && linha[8] !== filtros.status) continue;
    var _lanc = montarLancamento_(linha, mapaProjetos); _lanc.linha = i + 1; lista.push(_lanc);
  }
  lista.sort(function (a, b) {
    return (b.dataVencimento || b.dataLancamento).localeCompare(a.dataVencimento || a.dataLancamento);
  });
  return lista;
}

var LANC_SITUACOES = ['previsto', 'aberto', 'pago'];

function validarDadosLancamento_(dados) {
  if (!dados || !String(dados.descricao || '').trim()) throw new Error('Informe a descrição do lançamento.');
  if (!dados.tipo || ['Entrada', 'Saida'].indexOf(dados.tipo) === -1) throw new Error('Tipo inválido.');
  if (!(Number(dados.valorTotal) > 0)) throw new Error('Informe um valor válido.');
  var situacao = dados.situacao || 'aberto';
  if (LANC_SITUACOES.indexOf(situacao) === -1) throw new Error('Situação inválida.');
  if (situacao === 'pago') {
    if (!dados.dataPagamento) throw new Error('Informe a data em que foi pago/recebido.');
  } else {
    if (!dados.dataVencimento) throw new Error('Informe a data (vencimento ou prevista).');
  }
}

// Divide um valor total em N parcelas mensais iguais a partir da data base (a última parcela
// absorve a diferença de arredondamento, pra soma bater exatamente com o valor total) — usado
// tanto pelo Lançamento Manual quanto pela Requisição de Compra pra gerar contas a pagar
// futuras em vez de uma baixa única.
function gerarParcelas_(valorTotal, numeroParcelas, dataBase) {
  var valorParcela = Math.floor((valorTotal / numeroParcelas) * 100) / 100;
  var somaParcelas = 0;
  var data = new Date(dataBase);
  var parcelas = [];
  for (var p = 1; p <= numeroParcelas; p++) {
    var vencimento = new Date(data.getFullYear(), data.getMonth() + (p - 1), data.getDate());
    var valor = (p === numeroParcelas) ? arredondarMoeda_(valorTotal - somaParcelas) : valorParcela;
    somaParcelas += valor;
    parcelas.push({ numero: p, vencimento: vencimento, valor: valor });
  }
  return parcelas;
}

// Conta manual: cobre três situações — "previsto" (estimativa, ainda não é compromisso
// firme: aporte planejado, custo que ainda não virou requisição etc.), "aberto" (provisão
// confirmada, com vencimento, até alguém dar baixa) e "pago" (registro retroativo de algo
// que já aconteceu, entra direto como "Baixado"). Parcelamento (opcional) só se aplica a
// "aberto" — um "previsto" ainda é estimativa e um "pago" retroativo já aconteceu de uma vez.
function criarLancamento(token, dados) {
  var usuario = exigirPermissao_(token, 'financeiro', 'criar');
  validarDadosLancamento_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var situacao = dados.situacao || 'aberto';
  var numeroParcelas = Math.round(Number(dados.numeroParcelas)) || 1;

  if (numeroParcelas > 1 && situacao === 'aberto') {
    var idGrupo = Utilities.getUuid();
    var parcelas = gerarParcelas_(Number(dados.valorTotal), numeroParcelas, dados.dataVencimento);
    var linhas = parcelas.map(function (parcela) {
      return [
        Utilities.getUuid(), dados.tipo, dados.categoria || 'Outro', dados.projetoId || '',
        dados.descricao.trim() + ' (parcela ' + parcela.numero + '/' + numeroParcelas + ')',
        parcela.valor, new Date(), parcela.vencimento, 'Aberto', '', dados.fornecedorCliente || '',
        'Manual', idGrupo, usuario.id, new Date()
      ];
    });
    var proximaLinha = aba.getLastRow() + 1;
    aba.getRange(proximaLinha, 1, linhas.length, linhas[0].length).setValues(linhas);
    invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
    registrarLog_(usuario.id, usuario.email, 'CRIAR_LANCAMENTO_FINANCEIRO', dados.descricao + ' (' + numeroParcelas + 'x)');
    return { sucesso: true, id: idGrupo, quantidade: linhas.length };
  }

  var novoId = Utilities.getUuid();
  var status = situacao === 'pago' ? 'Baixado' : (situacao === 'previsto' ? 'Previsto' : 'Aberto');
  var dataReferencia = situacao === 'pago' ? dados.dataPagamento : dados.dataVencimento;

  aba.appendRow([
    novoId, dados.tipo, dados.categoria || 'Outro', dados.projetoId || '', dados.descricao.trim(),
    Number(dados.valorTotal), new Date(dataReferencia), new Date(dataReferencia),
    status, situacao === 'pago' ? new Date(dados.dataPagamento) : '', dados.fornecedorCliente || '', 'Manual', '', usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_LANCAMENTO_FINANCEIRO', dados.descricao);
  return { sucesso: true, id: novoId };
}

// Uma estimativa "Previsto" vira um compromisso confirmado "Aberto" (ex: o aporte estimado
// virou uma data de entrada real, ou o custo estimado virou uma requisição de fato).
function confirmarLancamentoPrevisto(token, lancamentoId) {
  exigirPermissao_(token, 'financeiro', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      if (valores[i][8] !== 'Previsto') throw new Error('Este lançamento não está como previsto.');
      aba.getRange(i + 1, 9).setValue('Aberto');
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

function darBaixaLancamento(token, lancamentoId, dataBaixa) {
  exigirPermissao_(token, 'financeiro', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      aba.getRange(i + 1, 9, 1, 2).setValues([['Baixado', new Date(dataBaixa || new Date())]]);
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

function reabrirLancamento(token, lancamentoId) {
  exigirPermissao_(token, 'financeiro', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      aba.getRange(i + 1, 9, 1, 2).setValues([['Aberto', '']]);
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

// Só permite editar categoria/projeto/descrição/valor/fornecedor de um lançamento Manual —
// os gerados automaticamente (CustoFixo, Medicao) têm que continuar refletindo a origem que
// os criou. Não mexe em tipo/situação/datas: esses já têm seus próprios fluxos dedicados
// (confirmarLancamentoPrevisto/darBaixaLancamento/reabrirLancamento).
function editarLancamento(token, lancamentoId, dados) {
  var usuario = exigirPermissao_(token, 'financeiro', 'editar');
  if (!dados || !String(dados.descricao || '').trim()) throw new Error('Informe a descrição do lançamento.');
  if (!(Number(dados.valorTotal) > 0)) throw new Error('Informe um valor válido.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      if (valores[i][11] && valores[i][11] !== 'Manual') {
        throw new Error('Este lançamento foi gerado automaticamente (' + valores[i][11] + ') e não pode ser editado diretamente.');
      }
      aba.getRange(i + 1, 3, 1, 3).setValues([[dados.categoria || 'Outro', dados.projetoId || '', dados.descricao.trim()]]);
      aba.getRange(i + 1, 6).setValue(Number(dados.valorTotal));
      aba.getRange(i + 1, 11).setValue(dados.fornecedorCliente || '');
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_LANCAMENTO_FINANCEIRO', dados.descricao.trim());
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

function excluirLancamento(token, lancamentoId) {
  exigirPermissao_(token, 'financeiro', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      if (valores[i][11] && valores[i][11] !== 'Manual') {
        throw new Error('Este lançamento foi gerado automaticamente (' + valores[i][11] + ') e não pode ser excluído diretamente.');
      }
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return { sucesso: true };
    }
  }
  throw new Error('Lançamento não encontrado.');
}

// ---------- Resumo Financeiro ----------

function obterResumoFinanceiro(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var hoje = new Date();
  var mesAtual = Utilities.formatDate(hoje, 'GMT-3', 'yyyy-MM');
  var hojeIso = Utilities.formatDate(hoje, 'GMT-3', 'yyyy-MM-dd');

  var totalAPagar = 0, totalAReceber = 0, vencidosPagar = 0, vencidosReceber = 0;
  var receitaMes = 0, aportesMes = 0, saidasMes = 0;
  var previstoEntradas = 0, previstoSaidas = 0;

  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    var tipo = linha[1];
    var categoria = linha[2];
    var valor = Number(linha[5]) || 0;
    var vencimentoIso = linha[7] ? Utilities.formatDate(new Date(linha[7]), 'GMT', 'yyyy-MM-dd') : '';
    var status = linha[8];
    var dataBaixaIso = linha[9] ? Utilities.formatDate(new Date(linha[9]), 'GMT', 'yyyy-MM-dd') : '';

    if (status === 'Previsto') {
      if (tipo === 'Saida') previstoSaidas += valor; else previstoEntradas += valor;
    } else if (status === 'Aberto') {
      if (tipo === 'Saida') {
        totalAPagar += valor;
        if (vencimentoIso && vencimentoIso < hojeIso) vencidosPagar += valor;
      } else {
        totalAReceber += valor;
        if (vencimentoIso && vencimentoIso < hojeIso) vencidosReceber += valor;
      }
    } else if (status === 'Baixado' && dataBaixaIso.slice(0, 7) === mesAtual) {
      if (tipo === 'Saida') {
        saidasMes += valor;
      } else if (categoria === FIN_CATEGORIA_APORTE) {
        aportesMes += valor;
      } else {
        receitaMes += valor;
      }
    }
  }

  return {
    totalAPagar: totalAPagar, totalAReceber: totalAReceber,
    vencidosPagar: vencidosPagar, vencidosReceber: vencidosReceber,
    receitaMes: receitaMes, aportesMes: aportesMes, saidasMes: saidasMes,
    saldoMes: receitaMes + aportesMes - saidasMes,
    previstoEntradas: previstoEntradas, previstoSaidas: previstoSaidas,
    saldoAFaturarProjetos: calcularSaldoAFaturarTotal_()
  };
}

// Soma, entre os projetos ativos, quanto ainda falta faturar: valor contratado no
// orçamento menos o que já foi medido e aprovado — a "previsão de entrada" pedida pelo
// usuário, sem precisar de um lançamento manual pra cada projeto.
function calcularSaldoAFaturarTotal_() {
  var dadosProjetos = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var mapaFaturado = obterMapaFaturadoMedicoes_();
  var total = 0;
  for (var p = 1; p < dadosProjetos.length; p++) {
    if (dadosProjetos[p][4] === 'Cancelado') continue;
    var contratado = calcularValorContratadoOrcamento_(dadosProjetos[p][1]);
    var faturado = mapaFaturado[dadosProjetos[p][0]] || 0;
    total += Math.max(0, contratado - faturado);
  }
  return total;
}

// ---------- Custo Previsto x Executado por Projeto ----------

// Mão de obra própria (CLT) x terceirizado/diarista x sócio (Pessoa de Confiança) — separa
// custo que de fato saiu dinheiro do "custo de oportunidade" do sócio que executa serviço no
// lugar de contratar alguém (ver RH.js, vínculo Funcionário.SocioID).
function obterMapaTipoVinculoFuncionario_() {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) mapa[dados[i][0]] = dados[i][8] || 'Proprio';
  return mapa;
}

function listarComparativoCustosProjetos(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dadosProjetos = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var dadosLanc = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var dadosMdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var dadosDiarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var mapaTipoVinculo = obterMapaTipoVinculoFuncionario_();

  var mapaDiarioProjeto = {};
  for (var d = 1; d < dadosDiarios.length; d++) mapaDiarioProjeto[dadosDiarios[d][0]] = dadosDiarios[d][1];

  var custoMaoDeObraPorProjeto = {};
  var custoMaoDeObraPropriaPorProjeto = {};
  var custoMaoDeObraTerceirizadaPorProjeto = {};
  var custoMaoDeObraSocioPorProjeto = {};
  for (var m = 1; m < dadosMdo.length; m++) {
    var projetoIdMdo = mapaDiarioProjeto[dadosMdo[m][1]];
    if (!projetoIdMdo) continue;
    var custoApontado = Number(dadosMdo[m][5]) || 0;
    custoMaoDeObraPorProjeto[projetoIdMdo] = (custoMaoDeObraPorProjeto[projetoIdMdo] || 0) + custoApontado;

    var tipoVinculoMdo = mapaTipoVinculo[dadosMdo[m][2]] || 'Proprio';
    var mapaAlvo = tipoVinculoMdo === 'PessoaConfianca' ? custoMaoDeObraSocioPorProjeto
      : (tipoVinculoMdo === 'Terceirizado' ? custoMaoDeObraTerceirizadaPorProjeto : custoMaoDeObraPropriaPorProjeto);
    mapaAlvo[projetoIdMdo] = (mapaAlvo[projetoIdMdo] || 0) + custoApontado;
  }

  var custoComprasPorProjeto = {};
  for (var l = 1; l < dadosLanc.length; l++) {
    if (dadosLanc[l][1] !== 'Saida') continue;
    var projetoIdLanc = dadosLanc[l][3];
    if (!projetoIdLanc) continue;
    custoComprasPorProjeto[projetoIdLanc] = (custoComprasPorProjeto[projetoIdLanc] || 0) + (Number(dadosLanc[l][5]) || 0);
  }

  var mapaFaturado = obterMapaFaturadoMedicoes_();

  var lista = [];
  for (var p = 1; p < dadosProjetos.length; p++) {
    var projetoId = dadosProjetos[p][0];
    if (dadosProjetos[p][4] === 'Cancelado') continue;

    var custoPrevisto = calcularCustoPrevistoOrcamento_(dadosProjetos[p][1]);
    var custoMaoDeObra = custoMaoDeObraPorProjeto[projetoId] || 0;
    var custoMaoDeObraPropria = custoMaoDeObraPropriaPorProjeto[projetoId] || 0;
    var custoMaoDeObraTerceirizada = custoMaoDeObraTerceirizadaPorProjeto[projetoId] || 0;
    var custoMaoDeObraSocio = custoMaoDeObraSocioPorProjeto[projetoId] || 0;
    var custoCompras = custoComprasPorProjeto[projetoId] || 0;
    var custoExecutado = custoMaoDeObra + custoCompras;

    var valorContratado = calcularValorContratadoOrcamento_(dadosProjetos[p][1]);
    var faturado = mapaFaturado[projetoId] || 0;

    lista.push({
      id: projetoId, titulo: dadosProjetos[p][3], status: dadosProjetos[p][4],
      custoPrevisto: custoPrevisto, custoMaoDeObra: custoMaoDeObra, custoCompras: custoCompras,
      custoMaoDeObraPropria: arredondarMoeda_(custoMaoDeObraPropria),
      custoMaoDeObraTerceirizada: arredondarMoeda_(custoMaoDeObraTerceirizada),
      custoMaoDeObraSocio: arredondarMoeda_(custoMaoDeObraSocio),
      custoExecutado: custoExecutado,
      percentualConsumido: custoPrevisto > 0 ? Math.round((custoExecutado / custoPrevisto) * 100) : 0,
      valorContratado: valorContratado, faturado: faturado,
      saldoAFaturar: Math.max(0, valorContratado - faturado)
    });
  }
  lista.sort(function (a, b) { return b.custoExecutado - a.custoExecutado; });
  return lista;
}

// ---------- Custos Fixos ----------

function listarCustosFixos(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.CUSTOS_FIXOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: dados[i][0], nome: dados[i][1], categoria: dados[i][2],
      valorMensal: Number(dados[i][3]) || 0, diaVencimento: Number(dados[i][4]) || 1, ativo: dados[i][5]
    });
  }
  return lista;
}

function validarDadosCustoFixo_(dados) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome do custo fixo.');
  if (!(Number(dados.valorMensal) > 0)) throw new Error('Informe um valor mensal válido.');
}

function criarCustoFixo(token, dados) {
  exigirPermissao_(token, 'financeiro', 'criar');
  validarDadosCustoFixo_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CUSTOS_FIXOS);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, dados.nome.trim(), dados.categoria || 'Outro', Number(dados.valorMensal),
    Number(dados.diaVencimento) || 10, true, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.CUSTOS_FIXOS);
  return { sucesso: true, id: novoId };
}

function editarCustoFixo(token, custoFixoId, dados) {
  exigirPermissao_(token, 'financeiro', 'editar');
  validarDadosCustoFixo_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CUSTOS_FIXOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(custoFixoId)) {
      aba.getRange(i + 1, 2, 1, 3).setValues([[dados.nome.trim(), dados.categoria || 'Outro', Number(dados.valorMensal)]]);
      aba.getRange(i + 1, 5).setValue(Number(dados.diaVencimento) || 10);
      invalidarCacheAba_(CONFIG.ABAS.CUSTOS_FIXOS);
      return { sucesso: true };
    }
  }
  throw new Error('Custo fixo não encontrado.');
}

function alternarStatusCustoFixo(token, custoFixoId, ativo) {
  exigirPermissao_(token, 'financeiro', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CUSTOS_FIXOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(custoFixoId)) {
      aba.getRange(i + 1, 6).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.CUSTOS_FIXOS);
      return { sucesso: true };
    }
  }
  throw new Error('Custo fixo não encontrado.');
}

function lancarCustosFixosDoMes(token, mesAno) {
  var usuario = exigirPermissao_(token, 'financeiro', 'criar');
  if (!mesAno) throw new Error('Informe o mês/ano (yyyy-MM).');

  var dadosCustos = obterDadosAba_(CONFIG.ABAS.CUSTOS_FIXOS);
  var dadosLanc = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);

  var jaLancados = {};
  for (var l = 1; l < dadosLanc.length; l++) {
    if (dadosLanc[l][11] !== 'CustoFixo') continue;
    var vencIso = dadosLanc[l][7] ? Utilities.formatDate(new Date(dadosLanc[l][7]), 'GMT', 'yyyy-MM') : '';
    if (vencIso === mesAno) jaLancados[dadosLanc[l][12]] = true;
  }

  var planilha = obterPlanilha_();
  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var partesData = mesAno.split('-');
  var linhas = [];

  for (var i = 1; i < dadosCustos.length; i++) {
    var custoFixoId = dadosCustos[i][0];
    if (!dadosCustos[i][5]) continue;
    if (jaLancados[custoFixoId]) continue;
    var dia = Math.min(28, Number(dadosCustos[i][4]) || 10);
    var vencimento = new Date(Number(partesData[0]), Number(partesData[1]) - 1, dia);
    linhas.push([
      Utilities.getUuid(), 'Saida', 'Custo Fixo', '', dadosCustos[i][1],
      Number(dadosCustos[i][3]) || 0, new Date(), vencimento, 'Aberto', '', '',
      'CustoFixo', custoFixoId, usuario.id, new Date()
    ]);
  }

  if (linhas.length > 0) {
    var proximaLinha = abaLanc.getLastRow() + 1;
    abaLanc.getRange(proximaLinha, 1, linhas.length, linhas[0].length).setValues(linhas);
    invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  }

  registrarLog_(usuario.id, usuario.email, 'LANCAR_CUSTOS_FIXOS', mesAno + ' - ' + linhas.length + ' lançado(s)');
  return { sucesso: true, quantidade: linhas.length };
}

// ---------- Integração: Medição aprovada gera Conta a Receber ----------

function garantirContaReceberMedicao_(medicao) {
  var dadosLanc = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  for (var i = 1; i < dadosLanc.length; i++) {
    if (dadosLanc[i][11] === 'Medicao' && String(dadosLanc[i][12]) === String(medicao.id)) return;
  }

  var mapaProjetos = obterMapaProjetos_();
  var projeto = mapaProjetos[medicao.projetoId];
  var mapaClientes = obterMapaNomesClientes_();
  var nomeCliente = projeto ? (mapaClientes[projeto.clienteId] || '') : '';

  // Se já tinha uma previsão de recebimento definida na medição (ver atualizarFaturamentoMedicao)
  // antes mesmo dela ser aprovada, usa essa data — senão cai no padrão de sempre (30 dias após
  // o fim do período medido).
  var vencimento;
  if (medicao.previsaoRecebimento) {
    vencimento = new Date(medicao.previsaoRecebimento + 'T00:00:00');
  } else {
    var periodoFim = medicao.periodoFim ? new Date(medicao.periodoFim + 'T00:00:00') : new Date();
    vencimento = new Date(periodoFim.getTime() + 30 * 86400000);
  }

  var planilha = obterPlanilha_();
  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  abaLanc.appendRow([
    Utilities.getUuid(), 'Entrada', 'Receita Projeto', medicao.projetoId,
    'Medição nº ' + medicao.numero + (projeto ? ' — ' + projeto.titulo : ''),
    medicao.valorTotal, new Date(), vencimento, 'Aberto', '', nomeCliente,
    'Medicao', medicao.id, medicao.criadoPor || '', new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
}

// Mantém o vencimento da conta a receber já gerada em sincronia com a previsão da medição
// (ver atualizarFaturamentoMedicao) — só um lugar pra editar a data esperada de recebimento.
// Não mexe se já foi baixado (dinheiro já recebido, data real prevalece sobre a previsão).
function sincronizarVencimentoLancamentoMedicao_(medicaoId, novaData) {
  var planilha = obterPlanilha_();
  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = abaLanc.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (valores[i][11] === 'Medicao' && String(valores[i][12]) === String(medicaoId)) {
      if (valores[i][8] === 'Baixado') return;
      abaLanc.getRange(i + 1, 8).setValue(new Date(novaData + 'T00:00:00'));
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return;
    }
  }
}

// ---------- Projeção de Medições ----------

// Cruza toda medição Enviada/Aprovada/Paga (Rascunho ainda não é um compromisso real de
// faturamento) com a conta a receber gerada quando foi aprovada (se já existir), pra mostrar
// nota fiscal, forma de pagamento, previsão e status real de recebimento num só lugar, sem
// precisar abrir projeto por projeto.
function listarProjecaoMedicoes(token) {
  exigirPermissao_(token, 'financeiro', 'ver');
  var dadosMed = obterDadosAba_(CONFIG.ABAS.MEDICOES);
  var mapaProjetos = obterMapaProjetos_();
  var dadosLanc = obterDadosAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);

  var mapaLancPorMedicao = {};
  for (var l = 1; l < dadosLanc.length; l++) {
    if (dadosLanc[l][11] === 'Medicao') mapaLancPorMedicao[String(dadosLanc[l][12])] = dadosLanc[l];
  }

  var lista = [];
  for (var i = 1; i < dadosMed.length; i++) {
    var status = dadosMed[i][5];
    if (status === 'Rascunho') continue;

    var projeto = mapaProjetos[dadosMed[i][1]];
    var valorTotal = Number(dadosMed[i][6]) || 0;
    var desconto = Number(dadosMed[i][9]) || 0;
    var acrescimo = Number(dadosMed[i][10]) || 0;
    var lanc = mapaLancPorMedicao[String(dadosMed[i][0])];

    lista.push({
      id: dadosMed[i][0], projetoId: dadosMed[i][1],
      nomeProjeto: projeto ? projeto.titulo : '(projeto removido)',
      numero: dadosMed[i][2], status: status,
      valorFinal: valorTotal - desconto + acrescimo,
      notaFiscalEmitida: !!dadosMed[i][11], formaPagamento: dadosMed[i][12] || '',
      previsaoRecebimento: dadosMed[i][13] ? Utilities.formatDate(new Date(dadosMed[i][13]), 'GMT', 'yyyy-MM-dd') : '',
      statusRecebimento: lanc ? lanc[8] : '',
      vencimentoLancamento: lanc && lanc[7] ? Utilities.formatDate(new Date(lanc[7]), 'GMT', 'yyyy-MM-dd') : ''
    });
  }
  lista.sort(function (a, b) { return (b.previsaoRecebimento || b.vencimentoLancamento || '').localeCompare(a.previsaoRecebimento || a.vencimentoLancamento || ''); });
  return lista;
}
