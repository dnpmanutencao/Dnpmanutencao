function listarProjetos(token) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var mapaClientes = obterMapaNomesClientes_();
  // Agrupa PROJETO_ETAPAS uma única vez em vez de rescanear a aba inteira a cada projeto
  // dentro de calcularProgressoProjeto_ (era O(nº projetos × nº linhas de PROJETO_ETAPAS)).
  var mapaCronogramas = agruparProjetoEtapasPorProjeto_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var id = dados[i][0];
    lista.push({
      id: id, orcamentoId: dados[i][1], clienteId: dados[i][2],
      nomeCliente: mapaClientes[dados[i][2]] || '(cliente removido)',
      titulo: dados[i][3], status: dados[i][4], responsavelTecnico: dados[i][5],
      dataInicio: dados[i][6] ? Utilities.formatDate(new Date(dados[i][6]), 'GMT', 'dd/MM/yyyy') : '',
      prazoExecucao: dados[i][7], valorContrato: Number(dados[i][8]) || 0,
      percentualConcluido: calcularProgressoProjeto_(id, Number(dados[i][9]) || 0, null, mapaCronogramas[String(id)] || [])
    });
  }
  return lista.reverse();
}

function obterProjeto(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);

  var projeto = null;
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(projetoId)) {
      projeto = {
        id: dados[i][0], orcamentoId: dados[i][1], clienteId: dados[i][2], titulo: dados[i][3],
        status: dados[i][4], responsavelTecnico: dados[i][5],
        dataInicio: dados[i][6] ? Utilities.formatDate(new Date(dados[i][6]), 'GMT', 'yyyy-MM-dd') : '',
        prazoExecucao: dados[i][7], valorContrato: Number(dados[i][8]) || 0,
        percentualLegado: Number(dados[i][9]) || 0, pastaId: dados[i][10]
      };
      break;
    }
  }
  if (!projeto) throw new Error('Projeto não encontrado.');

  projeto.nomeCliente = obterMapaNomesClientes_()[projeto.clienteId] || '(cliente removido)';

  projeto.pastaUrl = projeto.pastaId ? ('https://drive.google.com/drive/folders/' + projeto.pastaId) : '';

  var orcamento = obterOrcamento(token, projeto.orcamentoId);
  projeto.etapas = orcamento.etapas;
  garantirEtapasCronograma_(projeto.id, projeto.etapas);
  projeto.percentualConcluido = calcularProgressoProjeto_(projeto.id, projeto.percentualLegado, projeto.etapas);
  delete projeto.percentualLegado;

  return projeto;
}

function converterOrcamentoEmProjeto(token, orcamentoId, dados) {
  var usuario = exigirPermissao_(token, 'projetos', 'criar');
  var orcamento = obterOrcamento(token, orcamentoId);
  if (orcamento.status !== 'Aprovado') {
    throw new Error('Somente orçamentos aprovados podem virar projeto.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETOS);
  var existentes = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  for (var i = 1; i < existentes.length; i++) {
    if (String(existentes[i][1]) === String(orcamentoId)) {
      throw new Error('Este orçamento já foi convertido em projeto.');
    }
  }

  var pastaCliente = obterPastaClientePorId_(orcamento.clienteId);
  var pastaId = '';
  if (pastaCliente) {
    var pastaProjetos = obterOuCriarPasta_('Projetos', pastaCliente);
    var pastaProjeto = obterOuCriarPasta_(orcamento.titulo, pastaProjetos);
    pastaId = pastaProjeto.getId();
  }

  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, orcamentoId, orcamento.clienteId, orcamento.titulo, 'Planejamento',
    (dados && dados.responsavelTecnico) || '', (dados && dados.dataInicio) ? new Date(dados.dataInicio) : '',
    orcamento.prazoExecucao || '', orcamento.vendaTotal, 0, pastaId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.PROJETOS);

  garantirEtapasCronograma_(novoId, orcamento.etapas);

  registrarLog_(usuario.id, usuario.email, 'CONVERTER_PROJETO', orcamento.titulo);
  return { sucesso: true, id: novoId };
}

function atualizarStatusProjeto(token, projetoId, status) {
  exigirPermissao_(token, 'projetos', 'editar');
  var statusValidos = ['Planejamento', 'Em Andamento', 'Pausado', 'Concluído', 'Faturado', 'Cancelado'];
  if (statusValidos.indexOf(status) === -1) throw new Error('Status inválido.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETOS);
  var valores = obterDadosAba_(CONFIG.ABAS.PROJETOS);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(projetoId)) {
      aba.getRange(i + 1, 5).setValue(status);
      invalidarCacheAba_(CONFIG.ABAS.PROJETOS);
      return { sucesso: true };
    }
  }
  throw new Error('Projeto não encontrado.');
}

// Só permite excluir de vez um projeto que nunca teve nenhuma atividade real (RDO,
// medição, lançamento financeiro, requisição ou reembolso) — caso contrário a exclusão
// apagaria histórico de trabalho e pagamentos já realizados. Nesses casos, o usuário deve
// marcar o projeto como Cancelado em vez de excluir.
function projetoTemAtividade_(projetoId) {
  var abasParaChecar = [
    { aba: CONFIG.ABAS.DIARIOS_OBRA, coluna: 1 },
    { aba: CONFIG.ABAS.MEDICOES, coluna: 1 },
    { aba: CONFIG.ABAS.LANCAMENTOS_FINANCEIROS, coluna: 3 },
    { aba: CONFIG.ABAS.REQUISICOES, coluna: 2 },
    { aba: CONFIG.ABAS.REEMBOLSOS, coluna: 2 }
  ];
  for (var a = 0; a < abasParaChecar.length; a++) {
    var dados = obterDadosAba_(abasParaChecar[a].aba);
    var col = abasParaChecar[a].coluna;
    for (var i = 1; i < dados.length; i++) {
      if (String(dados[i][col]) === String(projetoId)) return true;
    }
  }
  return false;
}

function excluirProjeto(token, projetoId) {
  var usuario = exigirPermissao_(token, 'projetos', 'excluir');
  if (projetoTemAtividade_(projetoId)) {
    throw new Error('Este projeto já tem RDO, medição, lançamento financeiro, requisição ou reembolso registrado e não pode ser excluído. Marque-o como Cancelado em vez disso.');
  }

  var planilha = obterPlanilha_();

  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  for (var e = valoresEtapas.length - 1; e >= 1; e--) {
    if (String(valoresEtapas[e][1]) === String(projetoId)) abaEtapas.deleteRow(e + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);

  var abaProjetos = planilha.getSheetByName(CONFIG.ABAS.PROJETOS);
  var valoresProjetos = abaProjetos.getDataRange().getValues();
  for (var i = 1; i < valoresProjetos.length; i++) {
    if (String(valoresProjetos[i][0]) === String(projetoId)) {
      var pastaId = valoresProjetos[i][10];
      if (pastaId) { try { DriveApp.getFolderById(pastaId).setTrashed(true); } catch (err) { /* pasta já removida */ } }
      abaProjetos.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.PROJETOS);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_PROJETO', valoresProjetos[i][3]);
      return { sucesso: true };
    }
  }
  throw new Error('Projeto não encontrado.');
}

function editarProjeto(token, projetoId, dados) {
  exigirPermissao_(token, 'projetos', 'editar');
  if (!dados) throw new Error('Informe os dados do projeto.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETOS);
  var valores = obterDadosAba_(CONFIG.ABAS.PROJETOS);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(projetoId)) {
      aba.getRange(i + 1, 6, 1, 2).setValues([[
        dados.responsavelTecnico || '', dados.dataInicio ? new Date(dados.dataInicio) : ''
      ]]);
      aba.getRange(i + 1, 8).setValue(dados.prazoExecucao || '');
      invalidarCacheAba_(CONFIG.ABAS.PROJETOS);
      return { sucesso: true };
    }
  }
  throw new Error('Projeto não encontrado.');
}

function obterProjetoPorOrcamento_(orcamentoId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(orcamentoId)) return dados[i][0];
  }
  return null;
}

function verificarProjetoDoOrcamento(token, orcamentoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var projetoId = obterProjetoPorOrcamento_(orcamentoId);
  return { existe: !!projetoId, projetoId: projetoId };
}

function obterPastaProjeto_(projetoId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(projetoId)) {
      var pastaId = dados[i][10];
      return pastaId ? DriveApp.getFolderById(pastaId) : null;
    }
  }
  return null;
}

// ---------- Cronograma (planejado) ----------

function listarProjetoEtapasBrutas_(projetoId) {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(projetoId)) {
      lista.push({
        id: dados[i][0], projetoId: dados[i][1], etapaId: dados[i][2], ordem: Number(dados[i][3]) || 0,
        dataInicioPrevista: dados[i][4], dataFimPrevista: dados[i][5],
        dataInicioReal: dados[i][6], dataFimReal: dados[i][7],
        percentualConcluido: Number(dados[i][8]) || 0,
        apontarPorHoras: dados[i][9] === true || dados[i][9] === 'TRUE'
      });
    }
  }
  lista.sort(function (a, b) { return a.ordem - b.ordem; });
  return lista;
}

function garantirEtapasCronograma_(projetoId, etapasOrcamento) {
  if (!etapasOrcamento || etapasOrcamento.length === 0) return;

  var planilha = obterPlanilha_();
  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var existentes = listarProjetoEtapasBrutas_(projetoId);
  var idsExistentes = {};
  existentes.forEach(function (ce) { idsExistentes[ce.etapaId] = true; });

  var proximaOrdem = existentes.length;
  var linhasNovas = [];
  etapasOrcamento.forEach(function (etapa) {
    if (idsExistentes[etapa.id]) return;
    proximaOrdem++;
    linhasNovas.push([Utilities.getUuid(), projetoId, etapa.id, proximaOrdem, '', '', '', '', 0, false]);
  });
  if (linhasNovas.length > 0) {
    var proximaLinha = abaEtapas.getLastRow() + 1;
    abaEtapas.getRange(proximaLinha, 1, linhasNovas.length, linhasNovas[0].length).setValues(linhasNovas);
    invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  }
}

// Agrupa PROJETO_ETAPAS por projeto numa só varredura da aba — usado por listarProjetos pra
// não rescanear a aba inteira uma vez por projeto (o que listarProjetoEtapasBrutas_ faria).
function agruparProjetoEtapasPorProjeto_() {
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var projetoId = String(dados[i][1]);
    if (!mapa[projetoId]) mapa[projetoId] = [];
    mapa[projetoId].push({
      id: dados[i][0], projetoId: dados[i][1], etapaId: dados[i][2], ordem: Number(dados[i][3]) || 0,
      dataInicioPrevista: dados[i][4], dataFimPrevista: dados[i][5],
      dataInicioReal: dados[i][6], dataFimReal: dados[i][7],
      percentualConcluido: Number(dados[i][8]) || 0
    });
  }
  Object.keys(mapa).forEach(function (projetoId) {
    mapa[projetoId].sort(function (a, b) { return a.ordem - b.ordem; });
  });
  return mapa;
}

function calcularProgressoProjeto_(projetoId, valorPadrao, etapasOrcamento, cronogramaPreCarregado) {
  var cronograma = cronogramaPreCarregado || listarProjetoEtapasBrutas_(projetoId);
  if (cronograma.length === 0) return valorPadrao;

  if (!etapasOrcamento) {
    var somaSimples = cronograma.reduce(function (acc, e) { return acc + e.percentualConcluido; }, 0);
    return Math.round(somaSimples / cronograma.length);
  }

  var mapaValores = {};
  etapasOrcamento.forEach(function (e) { mapaValores[e.id] = e.subtotalVenda || 0; });

  var valorTotal = 0, valorPonderado = 0;
  cronograma.forEach(function (ce) {
    var peso = mapaValores[ce.etapaId] || 0;
    valorTotal += peso;
    valorPonderado += peso * ce.percentualConcluido;
  });
  if (valorTotal === 0) {
    var soma = cronograma.reduce(function (acc, e) { return acc + e.percentualConcluido; }, 0);
    return Math.round(soma / cronograma.length);
  }
  return Math.round(valorPonderado / valorTotal);
}

function obterCronograma(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var projeto = obterProjeto(token, projetoId);
  var cronograma = listarProjetoEtapasBrutas_(projetoId);
  var mapaEtapas = {};
  projeto.etapas.forEach(function (e) { mapaEtapas[e.id] = e; });

  var hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  var datasValidas = [hoje.getTime()];
  cronograma.forEach(function (ce) {
    [ce.dataInicioPrevista, ce.dataFimPrevista, ce.dataInicioReal, ce.dataFimReal].forEach(function (d) {
      if (d) datasValidas.push(new Date(d).getTime());
    });
  });
  var inicioProjeto = Math.min.apply(null, datasValidas);
  var fimProjeto = Math.max.apply(null, datasValidas);
  var duracaoTotal = fimProjeto > inicioProjeto ? (fimProjeto - inicioProjeto) : 0;

  function calcularBarra(inicioStr, fimStr) {
    if (!duracaoTotal || !inicioStr) return null;
    var ini = new Date(inicioStr).getTime();
    var fim = fimStr ? new Date(fimStr).getTime() : hoje.getTime();
    if (fim < ini) fim = ini;
    return {
      offsetPct: Math.max(0, ((ini - inicioProjeto) / duracaoTotal) * 100),
      larguraPct: Math.max(1.5, ((fim - ini) / duracaoTotal) * 100)
    };
  }

  var lista = cronograma.map(function (ce) {
    var etapa = mapaEtapas[ce.etapaId] || { numero: '', nome: '(etapa removida)', itens: [] };
    var temItensMaoDeObra = (etapa.itens || []).some(function (it) { return it.tipoItem === 'mao_de_obra'; });
    return {
      id: ce.id, etapaId: ce.etapaId, numero: etapa.numero, nome: etapa.nome,
      dataInicioPrevista: ce.dataInicioPrevista ? Utilities.formatDate(new Date(ce.dataInicioPrevista), 'GMT', 'yyyy-MM-dd') : '',
      dataFimPrevista: ce.dataFimPrevista ? Utilities.formatDate(new Date(ce.dataFimPrevista), 'GMT', 'yyyy-MM-dd') : '',
      dataInicioReal: ce.dataInicioReal ? Utilities.formatDate(new Date(ce.dataInicioReal), 'GMT', 'yyyy-MM-dd') : '',
      dataFimReal: ce.dataFimReal ? Utilities.formatDate(new Date(ce.dataFimReal), 'GMT', 'yyyy-MM-dd') : '',
      percentualConcluido: ce.percentualConcluido,
      barraPrevisto: calcularBarra(ce.dataInicioPrevista, ce.dataFimPrevista),
      barraReal: ce.dataInicioReal ? calcularBarra(ce.dataInicioReal, ce.dataFimReal) : null,
      apontarPorHoras: ce.apontarPorHoras, temItensMaoDeObra: temItensMaoDeObra
    };
  });

  var hojePct = duracaoTotal ? Math.max(0, Math.min(100, ((hoje.getTime() - inicioProjeto) / duracaoTotal) * 100)) : null;

  return { itens: lista, temDatas: duracaoTotal > 0, hojePct: hojePct };
}

function atualizarCronogramaEtapa(token, projetoEtapaId, dados) {
  exigirPermissao_(token, 'projetos', 'editar');
  if (!dados) throw new Error('Informe as datas planejadas.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var valores = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(projetoEtapaId)) {
      aba.getRange(i + 1, 5, 1, 2).setValues([[
        dados.dataInicioPrevista ? new Date(dados.dataInicioPrevista) : '',
        dados.dataFimPrevista ? new Date(dados.dataFimPrevista) : ''
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);
      return { sucesso: true };
    }
  }
  throw new Error('Etapa do cronograma não encontrada.');
}

// Ativa/desativa, por etapa do cronograma, o apontamento automático de quantidade pelas
// horas de mão de obra do RDO (ver calcularEtapasApontamentoPorHoras_) — pensado pra
// projetos de "fornecimento de HH" em que o item vendido já é a hora trabalhada, então não
// faz sentido o usuário digitar a quantidade manualmente todo RDO.
function definirApontarPorHorasEtapa(token, projetoEtapaId, ativo) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var valores = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(projetoEtapaId)) {
      aba.getRange(i + 1, 10).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);
      registrarLog_(usuario.id, usuario.email, 'CONFIG_APONTAR_POR_HORAS', 'Etapa ' + projetoEtapaId + ' -> ' + (!!ativo));
      return { sucesso: true };
    }
  }
  throw new Error('Etapa do cronograma não encontrada.');
}

function obterEtapasParaApontamento(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var projeto = obterProjeto(token, projetoId);
  var cronograma = listarProjetoEtapasBrutas_(projetoId);
  var mapaEtapas = {};
  projeto.etapas.forEach(function (e) { mapaEtapas[e.id] = e; });
  var mapaQuantidadeAcumulada = obterQuantidadeAcumuladaPorItem_(projetoId);

  return cronograma.map(function (ce) {
    var etapa = mapaEtapas[ce.etapaId] || { numero: '', nome: '(etapa removida)', itens: [] };
    var itensOrcamento = (etapa.itens || []).map(function (it) {
      return {
        id: it.id, descricao: it.descricao, unidade: it.unidade,
        quantidadeVendida: it.quantidade,
        quantidadeAcumulada: mapaQuantidadeAcumulada[String(it.id)] || 0
      };
    });
    return {
      projetoEtapaId: ce.id, numero: etapa.numero, nome: etapa.nome, percentualAtual: ce.percentualConcluido,
      itensOrcamento: itensOrcamento, apontarPorHoras: ce.apontarPorHoras
    };
  });
}

// Mapa ProjetoEtapaID (cronograma) -> etapa do orçamento (com .itens e .subtotalVenda, vindos
// de obterOrcamento/listarItensOrcamento_) — usado pra achar os itens vendidos de uma etapa
// na hora de gravar/recalcular um apontamento por quantidade.
function obterMapaEtapasOrcamentoPorCronograma_(token, projetoId) {
  var projeto = obterProjeto(token, projetoId);
  var mapaEtapasOrc = {};
  projeto.etapas.forEach(function (e) { mapaEtapasOrc[e.id] = e; });
  var cronograma = listarProjetoEtapasBrutas_(projetoId);
  var mapa = {};
  cronograma.forEach(function (ce) {
    mapa[ce.id] = mapaEtapasOrc[ce.etapaId] || { itens: [], subtotalVenda: 0 };
  });
  return mapa;
}

// Funcionários vinculados a cada item de mão de obra de uma etapa (configurado em
// definirConfigApontamentoPorHoras/salvarConfigApontamentoPorHoras) — define de quem a hora
// conta em qual item, já que um orçamento pode ter itens de funções diferentes (soldador,
// mecânico, supervisor...) na mesma etapa.
function obterFuncionariosPorItemEtapa_(projetoEtapaId) {
  var dados = obterDadosAba_(CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== String(projetoEtapaId)) continue;
    var itemId = String(dados[i][2]);
    if (!mapa[itemId]) mapa[itemId] = [];
    mapa[itemId].push(dados[i][3]);
  }
  return mapa;
}

// Para etapas do cronograma marcadas "ApontarPorHoras": em vez do usuário digitar a
// quantidade manualmente, a quantidade de cada item de mão de obra da etapa é calculada
// automaticamente somando as horas, apontadas no próprio RDO, dos funcionários vinculados
// àquele item especificamente (obterFuncionariosPorItemEtapa_) — pensado para projetos de
// "fornecimento de HH" em que o item vendido já é a hora trabalhada. Um item sem nenhum
// funcionário vinculado fica de fora do apontamento daquele dia (quantidade 0).
function calcularEtapasApontamentoPorHoras_(token, projetoId, maoDeObraComHoras) {
  if (!maoDeObraComHoras || maoDeObraComHoras.length === 0) return [];
  var etapasMarcadas = listarProjetoEtapasBrutas_(projetoId).filter(function (ce) { return ce.apontarPorHoras; });
  if (etapasMarcadas.length === 0) return [];
  var mapaEtapasOrcamento = obterMapaEtapasOrcamentoPorCronograma_(token, projetoId);
  var nomeItem = function (it) { return String(it.descricao || it.nome || '').toUpperCase(); };
  var ehExtra = function (it) { return /HORA\s*EXTRA|\bHE\b/.test(nomeItem(it)); };
  var eh100 = function (it) { return /DOMINGO|FERIADO|100/.test(nomeItem(it)); };
  var resultado = [];
  etapasMarcadas.forEach(function (ce) {
    var etapaOrc = mapaEtapasOrcamento[ce.id] || { itens: [] };
    var itensMdo = etapaOrc.itens.filter(function (it) { return it.tipoItem === 'mao_de_obra'; });
    if (itensMdo.length === 0) return;
    var mapaFuncionariosPorItem = obterFuncionariosPorItemEtapa_(ce.id);
    var qtd = {}, ordem = [];
    var somar = function (itemId, h) { if (!(h > 0)) return; if (!qtd[itemId]) { qtd[itemId] = 0; ordem.push(itemId); } qtd[itemId] += h; };
    itensMdo.forEach(function (it) {
      var funcionarioIds = mapaFuncionariosPorItem[String(it.id)] || [];
      if (funcionarioIds.length === 0) return;
      var setIds = {};
      funcionarioIds.forEach(function (fid) { setIds[String(fid)] = true; });
      var doItem = maoDeObraComHoras.filter(function (m) { return setIds[String(m.funcionarioId)]; });
      if (ehExtra(it)) { // funcionário vinculado direto a um item de hora extra: recebe todas as horas
        doItem.forEach(function (m) { somar(String(it.id), m.horas); });
        return;
      }
      // item base (ex.: MECANICO): normais no item; extras nos itens "<BASE> HORA EXTRA ..." da mesma etapa, se existirem
      var base = nomeItem(it).replace(/\s*\(.*$/, '').trim();
      var irmaos = itensMdo.filter(function (x) { return x !== it && ehExtra(x) && nomeItem(x).indexOf(base) === 0; });
      var it50 = irmaos.filter(function (x) { return !eh100(x); })[0], it100 = irmaos.filter(eh100)[0];
      doItem.forEach(function (m) {
        var hn = m.horasNormais, h50 = m.horasExtra50, h100 = m.horasExtra100;
        if (hn === undefined) { hn = m.horas; h50 = 0; h100 = 0; }
        somar(String(it.id), hn + (it50 ? 0 : h50) + (it100 ? 0 : h100));
        if (it50) somar(String(it50.id), h50);
        if (it100) somar(String(it100.id), h100);
      });
    });
    var itens = ordem.map(function (id) { return { orcamentoItemId: id, quantidade: Math.round(qtd[id] * 100) / 100 }; }).filter(function (x) { return x.quantidade > 0; });
    if (itens.length > 0) {
      resultado.push({ projetoEtapaId: ce.id, descricao: 'Mão de obra executada (apontamento automático por horas)', itens: itens });
    }
  });
  return resultado;
}
function obterConfigApontamentoPorHoras(token, projetoEtapaId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dadosCronograma = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  var projetoId = null;
  for (var i = 1; i < dadosCronograma.length; i++) {
    if (String(dadosCronograma[i][0]) === String(projetoEtapaId)) { projetoId = dadosCronograma[i][1]; break; }
  }
  if (!projetoId) throw new Error('Etapa do cronograma não encontrada.');

  var mapaEtapasOrcamento = obterMapaEtapasOrcamentoPorCronograma_(token, projetoId);
  var etapaOrc = mapaEtapasOrcamento[projetoEtapaId] || { itens: [], numero: '', nome: '' };
  var itensMdo = etapaOrc.itens.filter(function (it) { return it.tipoItem === 'mao_de_obra'; });
  var mapaFuncionariosPorItem = obterFuncionariosPorItemEtapa_(projetoEtapaId);

  return {
    etapaNumero: etapaOrc.numero || '', etapaNome: etapaOrc.nome || '',
    itens: itensMdo.map(function (it) {
      return {
        id: it.id, descricao: it.descricao, unidade: it.unidade, quantidadeVendida: it.quantidade,
        funcionarioIds: (mapaFuncionariosPorItem[String(it.id)] || []).map(String)
      };
    }),
    funcionariosAtivos: listarFuncionariosAtivos(token)
  };
}

// Substitui, pra uma etapa do cronograma, quais funcionários contam em cada item de mão de
// obra dela (apaga tudo dessa etapa e regrava, mesmo padrão de outros "salva tudo de novo"
// já usados no RDO).
function salvarConfigApontamentoPorHoras(token, projetoEtapaId, itensConfig) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS);
  var valores = aba.getDataRange().getValues();
  for (var i = valores.length - 1; i >= 1; i--) {
    if (String(valores[i][1]) === String(projetoEtapaId)) aba.deleteRow(i + 1);
  }

  var linhasNovas = [];
  (itensConfig || []).forEach(function (ic) {
    (ic.funcionarioIds || []).forEach(function (fid) {
      linhasNovas.push([Utilities.getUuid(), projetoEtapaId, ic.orcamentoItemId, fid]);
    });
  });
  if (linhasNovas.length > 0) {
    var proximaLinha = aba.getLastRow() + 1;
    aba.getRange(proximaLinha, 1, linhasNovas.length, 4).setValues(linhasNovas);
  }
  invalidarCacheAba_(CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS);
  registrarLog_(usuario.id, usuario.email, 'CONFIG_ITEM_ETAPA_FUNCIONARIOS', 'Etapa ' + projetoEtapaId);
  return { sucesso: true };
}

// Soma, por item de orçamento, a quantidade já executada em todos os RDOs do projeto
// (DIARIO_ETAPA_ITENS.Quantidade é um fato do dia, não acumulado — o acumulado é sempre
// recalculado como soma, nunca guardado).
function obterQuantidadeAcumuladaPorItem_(projetoId) {
  var dadosDiarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var idsDiarios = {};
  for (var i = 1; i < dadosDiarios.length; i++) {
    if (String(dadosDiarios[i][1]) === String(projetoId)) idsDiarios[String(dadosDiarios[i][0])] = true;
  }

  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var idsDiarioEtapas = {};
  for (var j = 1; j < dadosEtapas.length; j++) {
    if (idsDiarios[String(dadosEtapas[j][1])]) idsDiarioEtapas[String(dadosEtapas[j][0])] = true;
  }

  var dadosItens = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
  var mapa = {};
  for (var k = 1; k < dadosItens.length; k++) {
    if (!idsDiarioEtapas[String(dadosItens[k][1])]) continue;
    var orcamentoItemId = String(dadosItens[k][2]);
    mapa[orcamentoItemId] = (mapa[orcamentoItemId] || 0) + (Number(dadosItens[k][6]) || 0);
  }
  return mapa;
}

// % da etapa ponderado pelo valor de venda de cada item, dado o quanto já foi executado
// (mapaQuantidadeAcumulada) de cada um — mesma ideia de ponderação por valor que
// calcularProgressoProjeto_ já usa entre etapas, um nível abaixo, entre itens. Não trava em
// 100%: um item executado além da quantidade contratada pondera acima de 100% (ex: 176H
// vendidas e 220H executadas pesam 125% pra esse item) — isso é o que permite o excedente
// entrar automaticamente na Medição pela mesma conta de sempre (valorMedido = valorContratado
// * (percentualAtual - percentualAnterior) / 100), sem precisar de um ajuste manual à parte.
// Sem arredondar: guardar "42" em vez de "42,45" faz o total da Medição (soma dos incrementos
// de % arredondados de cada RDO) derivar do valor "horas × preço/hora" real — arredondar só na
// hora de mostrar pro usuário (formatarPercentual_/formatarPercentualServidor_), nunca aqui.
function calcularPercentualPorQuantidade_(itensOrcamentoEtapa, mapaQuantidadeAcumulada) {
  var subtotalVenda = itensOrcamentoEtapa.reduce(function (acc, it) { return acc + (it.vendaTotal || 0); }, 0);
  if (subtotalVenda === 0) return 0;
  var valorPonderado = itensOrcamentoEtapa.reduce(function (acc, it) {
    var acumulado = mapaQuantidadeAcumulada[String(it.id)] || 0;
    var fracao = it.quantidade > 0 ? acumulado / it.quantidade : 0;
    return acc + fracao * (it.vendaTotal || 0);
  }, 0);
  return Math.max(0, (valorPonderado / subtotalVenda) * 100);
}

// Monta uma linha de DIARIO_ETAPAS a partir de um apontamento (ea). Quando ea.itens vem
// preenchido (modo "quantidade"), o percentual é calculado a partir dos itens do orçamento
// da etapa (ignora ea.percentualAcumulado vindo do cliente) e empurra as linhas de
// DIARIO_ETAPA_ITENS correspondentes em linhasItensOut; senão, usa o percentual digitado,
// exatamente como hoje.
function montarLinhaDiarioEtapa_(ea, diarioId, mapaEtapasOrcamento, mapaQuantidadeAcumulada, linhasItensOut) {
  var diarioEtapaId = Utilities.getUuid();
  var itensApontados = (ea.itens || []).filter(function (it) {
    return it.orcamentoItemId && Number(it.quantidade) > 0;
  });
  var percentual;
  var descricao = String(ea.descricao || '').trim();

  if (itensApontados.length > 0) {
    var etapaOrc = mapaEtapasOrcamento[ea.projetoEtapaId] || { itens: [], subtotalVenda: 0 };
    var mapaItensOrc = {};
    etapaOrc.itens.forEach(function (it) { mapaItensOrc[String(it.id)] = it; });

    var mapaAcumuladoEtapa = {};
    etapaOrc.itens.forEach(function (it) {
      mapaAcumuladoEtapa[String(it.id)] = mapaQuantidadeAcumulada[String(it.id)] || 0;
    });
    itensApontados.forEach(function (it) {
      var itemOrc = mapaItensOrc[String(it.orcamentoItemId)];
      if (!itemOrc) return;
      var qtd = Number(it.quantidade) || 0;
      mapaAcumuladoEtapa[String(itemOrc.id)] = (mapaAcumuladoEtapa[String(itemOrc.id)] || 0) + qtd;
      linhasItensOut.push([Utilities.getUuid(), diarioEtapaId, itemOrc.id, itemOrc.descricao, itemOrc.unidade, itemOrc.quantidade, qtd]);
    });
    percentual = calcularPercentualPorQuantidade_(etapaOrc.itens, mapaAcumuladoEtapa);
    if (!descricao) {
      descricao = 'Execução por quantidade de item: ' + itensApontados.map(function (it) {
        var itemOrc = mapaItensOrc[String(it.orcamentoItemId)];
        return itemOrc ? (formatarQuantidadeMedicaoServidor_(it.quantidade, itemOrc.unidade) + ' de ' + itemOrc.descricao) : '';
      }).filter(function (s) { return s; }).join(', ');
    }
  } else {
    percentual = Math.max(0, Math.min(100, Number(ea.percentualAcumulado) || 0));
  }

  return [diarioEtapaId, diarioId, ea.projetoEtapaId, descricao, percentual, false, ''];
}

function aplicarApontamentosNoCronograma_(apontamentos, dataRdo) {
  var mapaApontamentos = {};
  apontamentos.forEach(function (ap) { mapaApontamentos[String(ap.projetoEtapaId)] = ap.percentualAcumulado; });

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var valores = obterDadosAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  if (valores.length <= 1) return;

  var linhas = [];
  for (var i = 1; i < valores.length; i++) {
    var linha = valores[i].slice();
    var percentualAcumulado = mapaApontamentos[String(linha[0])];
    if (percentualAcumulado !== undefined) {
      if (!linha[6]) linha[6] = new Date(dataRdo);
      var percentualAtual = Number(linha[8]) || 0;
      if (percentualAcumulado >= percentualAtual) {
        linha[8] = percentualAcumulado;
        if (percentualAcumulado >= 100) linha[7] = new Date(dataRdo);
      }
    }
    linhas.push(linha);
  }
  aba.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
}

// ---------- Diário de Obra (executado) ----------

function obterDadosDiarioObra(token, projetoId) {
  return {
    diarios: listarDiariosObra(token, projetoId),
    etapas: obterEtapasParaApontamento(token, projetoId),
    funcionariosAtivos: listarFuncionariosAtivos(token)
  };
}

function listarDiariosObra(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);

  var lista = [];
  var idsDiarios = {};
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(projetoId)) {
      var fotos = [];
      try { fotos = dados[i][8] ? JSON.parse(dados[i][8]) : []; } catch (e) { fotos = []; }
      var item = {
        id: dados[i][0], numero: dados[i][2],
        data: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'dd/MM/yyyy') : '',
        dataIso: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'yyyy-MM-dd') : '',
        clima: dados[i][4], efetivo: dados[i][5], atividades: dados[i][6],
        ocorrencias: dados[i][7], fotos: fotos, etapas: [], maoDeObra: [], custoMaoDeObraTotal: 0,
        ehFeriado: dados[i][11] === true || dados[i][11] === 'TRUE'
      };
      lista.push(item);
      idsDiarios[item.id] = true;
    }
  }

  var mapaNomesEtapa = obterMapaNomesEtapaCronograma_(projetoId);
  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var porDiario = {};
  var idsDiarioEtapas = {};
  for (var j = 1; j < dadosEtapas.length; j++) {
    var diarioId = String(dadosEtapas[j][1]);
    if (!idsDiarios[diarioId]) continue;
    if (!porDiario[diarioId]) porDiario[diarioId] = [];
    var projetoEtapaId = dadosEtapas[j][2];
    var diarioEtapaId = String(dadosEtapas[j][0]);
    idsDiarioEtapas[diarioEtapaId] = true;
    porDiario[diarioId].push({
      id: dadosEtapas[j][0], projetoEtapaId: projetoEtapaId,
      nomeEtapa: mapaNomesEtapa[projetoEtapaId] || '(etapa removida)',
      descricao: dadosEtapas[j][3], percentualAcumulado: Number(dadosEtapas[j][4]) || 0,
      medido: dadosEtapas[j][5] === true || dadosEtapas[j][5] === 'TRUE', itens: []
    });
  }
  var mapaItensPorDiarioEtapa = obterItensPorDiarioEtapa_(idsDiarioEtapas);
  Object.keys(porDiario).forEach(function (diarioId) {
    porDiario[diarioId].forEach(function (ea) {
      ea.itens = mapaItensPorDiarioEtapa[String(ea.id)] || [];
    });
  });
  lista.forEach(function (item) { item.etapas = porDiario[item.id] || []; });

  var mapaMaoDeObra = obterMaoDeObraPorDiario_(idsDiarios);
  lista.forEach(function (item) {
    item.maoDeObra = mapaMaoDeObra[item.id] || [];
    item.custoMaoDeObraTotal = arredondarMoeda_(item.maoDeObra.reduce(function (s, m) { return s + m.custoTotal; }, 0));
  });

  lista.sort(function (a, b) { return b.numero - a.numero; });
  return lista;
}

function obterMaoDeObraPorDiario_(idsDiariosSet) {
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var mapaFuncionarios = obterMapaNomesFuncionarios_();
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var diarioId = String(dados[i][1]);
    if (!idsDiariosSet[diarioId]) continue;
    if (!mapa[diarioId]) mapa[diarioId] = [];
    var funcionarioId = dados[i][2];
    mapa[diarioId].push({
      id: dados[i][0], funcionarioId: funcionarioId,
      nomeFuncionario: mapaFuncionarios[funcionarioId] || '(funcionário removido)',
      horas: Number(dados[i][3]) || 0, custoHora: Number(dados[i][4]) || 0, custoTotal: Number(dados[i][5]) || 0,
      entrada1: formatarHora_(dados[i][6]), saida1: formatarHora_(dados[i][7]),
      horasNormais: Number(dados[i][8]) || 0, horasExtra50: Number(dados[i][9]) || 0,
      horasExtra100: Number(dados[i][10]) || 0, horasNoturnas: Number(dados[i][11]) || 0,
      entrada2: formatarHora_(dados[i][12]), saida2: formatarHora_(dados[i][13])
    });
  }
  return mapa;
}

// Itens de quantidade apontados por apontamento de etapa (DiarioEtapaID) — usado pra
// alimentar histórico, edição e PDF do RDO, e a agregação de Medição.
function obterItensPorDiarioEtapa_(idsDiarioEtapasSet) {
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var diarioEtapaId = String(dados[i][1]);
    if (!idsDiarioEtapasSet[diarioEtapaId]) continue;
    if (!mapa[diarioEtapaId]) mapa[diarioEtapaId] = [];
    mapa[diarioEtapaId].push({
      id: dados[i][0], orcamentoItemId: dados[i][2], descricao: dados[i][3], unidade: dados[i][4],
      quantidadeVendida: Number(dados[i][5]) || 0, quantidade: Number(dados[i][6]) || 0
    });
  }
  return mapa;
}

function obterMapaNomesFuncionarios_() {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) mapa[dados[i][0]] = dados[i][1];
  return mapa;
}

function obterMapaNomesEtapaCronograma_(projetoId) {
  var dadosProjeto = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var orcamentoId = null;
  for (var i = 1; i < dadosProjeto.length; i++) {
    if (String(dadosProjeto[i][0]) === String(projetoId)) { orcamentoId = dadosProjeto[i][1]; break; }
  }

  var dadosEtapasOrc = obterDadosAba_(CONFIG.ABAS.ETAPAS);
  var mapaEtapaOrc = {};
  for (var j = 1; j < dadosEtapasOrc.length; j++) {
    if (String(dadosEtapasOrc[j][1]) === String(orcamentoId)) {
      mapaEtapaOrc[dadosEtapasOrc[j][0]] = dadosEtapasOrc[j][2] + ' - ' + dadosEtapasOrc[j][3];
    }
  }

  var mapa = {};
  listarProjetoEtapasBrutas_(projetoId).forEach(function (ce) {
    mapa[ce.id] = mapaEtapaOrc[ce.etapaId] || '(etapa removida)';
  });
  return mapa;
}

function criarDiarioObra(token, projetoId, dados) {
  var usuario = exigirPermissao_(token, 'projetos', 'criar');
  if (!dados || !dados.data) {
    throw new Error('Informe a data do RDO.');
  }

  var etapaIdsAutoHoras = {};
  listarProjetoEtapasBrutas_(projetoId).forEach(function (ce) {
    if (ce.apontarPorHoras) etapaIdsAutoHoras[String(ce.id)] = true;
  });

  var etapasApontadas = (dados.etapas || []).filter(function (e) {
    if (!e.projetoEtapaId || etapaIdsAutoHoras[String(e.projetoEtapaId)]) return false;
    var temDescricao = String(e.descricao || '').trim().length > 0;
    var temItens = (e.itens || []).some(function (it) { return it.orcamentoItemId && Number(it.quantidade) > 0; });
    return temDescricao || temItens;
  });

  var maoDeObraApontada = (dados.maoDeObra || []).filter(function (m) {
    return m.funcionarioId && m.entrada1 && m.saida1;
  });
  var maoDeObraComHoras = maoDeObraApontada.map(function (m) {
    var det = calcularCustoMaoDeObraDetalhado_(m, dados.data, dados.ehFeriado, 0);
    return { funcionarioId: m.funcionarioId, horas: det.horas, horasNormais: det.horasNormais, horasExtra50: det.horasExtra50, horasExtra100: det.horasExtra100 };
  });
  var totalHorasRdo = maoDeObraComHoras.reduce(function (s, m) { return s + m.horas; }, 0);

  var temEtapaAutoHoras = Object.keys(etapaIdsAutoHoras).length > 0 && totalHorasRdo > 0;
  if (!String(dados.atividades || '').trim() && etapasApontadas.length === 0 && !temEtapaAutoHoras) {
    throw new Error('Informe as atividades gerais do dia ou aponte ao menos uma etapa executada.');
  }

  etapasApontadas = etapasApontadas.concat(
    calcularEtapasApontamentoPorHoras_(token, projetoId, maoDeObraComHoras)
  );

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
  var existentes = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var maiorNumero = 0;
  for (var i = 1; i < existentes.length; i++) {
    if (String(existentes[i][1]) === String(projetoId)) {
      var n = Number(existentes[i][2]) || 0;
      if (n > maiorNumero) maiorNumero = n;
    }
  }

  var urlsFotos = salvarFotosDiarioObra_(projetoId, dados.fotos || []);

  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, projetoId, maiorNumero + 1, new Date(dados.data), dados.clima || '',
    dados.efetivo || '', (dados.atividades || '').trim(), dados.ocorrencias || '',
    JSON.stringify(urlsFotos), usuario.id, new Date(), !!dados.ehFeriado
  ]);
  invalidarCacheAba_(CONFIG.ABAS.DIARIOS_OBRA);

  if (etapasApontadas.length > 0) {
    var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPAS);
    var proximaLinha = abaEtapas.getLastRow() + 1;
    var mapaEtapasOrcamento = obterMapaEtapasOrcamentoPorCronograma_(token, projetoId);
    var mapaQuantidadeAcumulada = obterQuantidadeAcumuladaPorItem_(projetoId);
    var linhasItensParaGravar = [];

    var linhasEtapas = etapasApontadas.map(function (ea) {
      return montarLinhaDiarioEtapa_(ea, novoId, mapaEtapasOrcamento, mapaQuantidadeAcumulada, linhasItensParaGravar);
    });
    abaEtapas.getRange(proximaLinha, 1, linhasEtapas.length, 7).setValues(linhasEtapas);
    invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);

    if (linhasItensParaGravar.length > 0) {
      var abaEtapaItens = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
      var proximaLinhaItens = abaEtapaItens.getLastRow() + 1;
      abaEtapaItens.getRange(proximaLinhaItens, 1, linhasItensParaGravar.length, 7).setValues(linhasItensParaGravar);
      invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
    }

    aplicarApontamentosNoCronograma_(linhasEtapas.map(function (linha) {
      return { projetoEtapaId: linha[2], percentualAcumulado: linha[4] };
    }), dados.data);
    invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  }

  if (maoDeObraApontada.length > 0) {
    var abaMaoDeObra = planilha.getSheetByName(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
    var proximaLinhaMdo = abaMaoDeObra.getLastRow() + 1;
    var linhasMaoDeObra = maoDeObraApontada.map(function (m) {
      var custoHora = obterCustoHoraFuncionario_(m.funcionarioId);
      var detalhe = calcularCustoMaoDeObraDetalhado_(m, dados.data, dados.ehFeriado, custoHora);
      return [
        Utilities.getUuid(), novoId, m.funcionarioId, detalhe.horas, custoHora, detalhe.custoTotal,
        m.entrada1, m.saida1, detalhe.horasNormais, detalhe.horasExtra50, detalhe.horasExtra100, detalhe.horasNoturnas,
        m.entrada2 || '', m.saida2 || ''
      ];
    });
    abaMaoDeObra.getRange(proximaLinhaMdo, 1, linhasMaoDeObra.length, 14).setValues(linhasMaoDeObra);
    invalidarCacheAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  }

  registrarLog_(usuario.id, usuario.email, 'CRIAR_RDO', 'Projeto ' + projetoId + ' - RDO ' + (maiorNumero + 1));
  return { sucesso: true, id: novoId, numero: maiorNumero + 1 };
}

function diarioObraTemEtapaMedida_(diarioId) {
  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  for (var i = 1; i < dadosEtapas.length; i++) {
    if (String(dadosEtapas[i][1]) === String(diarioId) && (dadosEtapas[i][5] === true || dadosEtapas[i][5] === 'TRUE')) {
      return true;
    }
  }
  return false;
}

// O cronograma acumula o MAIOR percentual já apontado por etapa (entre todos os RDOs) —
// não é uma soma. Editar um RDO pode reduzir a contribuição dele, então recalculamos do
// zero (olhando de novo todos os apontamentos daquela etapa) em vez de só "empurrar pra
// cima" como faz o fluxo de criação.
function recalcularPercentualEtapaCronograma_(projetoEtapaId) {
  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var maior = 0;
  for (var i = 1; i < dadosEtapas.length; i++) {
    if (String(dadosEtapas[i][2]) === String(projetoEtapaId)) {
      var p = Number(dadosEtapas[i][4]) || 0;
      if (p > maior) maior = p;
    }
  }
  return maior;
}

// Só permite editar um RDO que ainda não teve nenhuma etapa incluída em medição — depois
// de medido/faturado, o registro do que foi executado naquele dia vira histórico fechado
// (o usuário pode registrar um novo RDO corrigindo/complementando, mas não reescrever um
// que já gerou cobrança ao cliente).
function editarDiarioObra(token, projetoId, diarioId, dados) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  if (!dados || !dados.data) {
    throw new Error('Informe a data do RDO.');
  }
  if (diarioObraTemEtapaMedida_(diarioId)) {
    throw new Error('Este RDO já teve uma etapa incluída em uma medição e não pode mais ser editado. Registre um novo RDO para corrigir ou complementar.');
  }

  var etapaIdsAutoHoras = {};
  listarProjetoEtapasBrutas_(projetoId).forEach(function (ce) {
    if (ce.apontarPorHoras) etapaIdsAutoHoras[String(ce.id)] = true;
  });

  var etapasApontadas = (dados.etapas || []).filter(function (e) {
    if (!e.projetoEtapaId || etapaIdsAutoHoras[String(e.projetoEtapaId)]) return false;
    var temDescricao = String(e.descricao || '').trim().length > 0;
    var temItens = (e.itens || []).some(function (it) { return it.orcamentoItemId && Number(it.quantidade) > 0; });
    return temDescricao || temItens;
  });

  var maoDeObraApontada = (dados.maoDeObra || []).filter(function (m) {
    return m.funcionarioId && m.entrada1 && m.saida1;
  });
  var maoDeObraComHoras = maoDeObraApontada.map(function (m) {
    var det = calcularCustoMaoDeObraDetalhado_(m, dados.data, dados.ehFeriado, 0);
    return { funcionarioId: m.funcionarioId, horas: det.horas, horasNormais: det.horasNormais, horasExtra50: det.horasExtra50, horasExtra100: det.horasExtra100 };
  });
  var totalHorasRdo = maoDeObraComHoras.reduce(function (s, m) { return s + m.horas; }, 0);

  var temEtapaAutoHoras = Object.keys(etapaIdsAutoHoras).length > 0 && totalHorasRdo > 0;
  if (!String(dados.atividades || '').trim() && etapasApontadas.length === 0 && !temEtapaAutoHoras) {
    throw new Error('Informe as atividades gerais do dia ou aponte ao menos uma etapa executada.');
  }

  etapasApontadas = etapasApontadas.concat(
    calcularEtapasApontamentoPorHoras_(token, projetoId, maoDeObraComHoras)
  );

  var planilha = obterPlanilha_();

  var abaDiarios = planilha.getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
  var valoresDiarios = abaDiarios.getDataRange().getValues();
  var linhaDiario = -1;
  var fotosExistentes = [];
  for (var i = 1; i < valoresDiarios.length; i++) {
    if (String(valoresDiarios[i][0]) === String(diarioId) && String(valoresDiarios[i][1]) === String(projetoId)) {
      linhaDiario = i + 1;
      try { fotosExistentes = valoresDiarios[i][8] ? JSON.parse(valoresDiarios[i][8]) : []; } catch (e) { fotosExistentes = []; }
      break;
    }
  }
  if (linhaDiario === -1) throw new Error('RDO não encontrado.');

  var fotosNovas = salvarFotosDiarioObra_(projetoId, dados.fotos || []);
  var todasFotos = fotosExistentes.concat(fotosNovas);

  abaDiarios.getRange(linhaDiario, 4, 1, 5).setValues([[
    new Date(dados.data), dados.clima || '', dados.efetivo || '',
    (dados.atividades || '').trim(), dados.ocorrencias || ''
  ]]);
  abaDiarios.getRange(linhaDiario, 9).setValue(JSON.stringify(todasFotos));
  abaDiarios.getRange(linhaDiario, 12).setValue(!!dados.ehFeriado);
  invalidarCacheAba_(CONFIG.ABAS.DIARIOS_OBRA);

  // Etapas: substitui os apontamentos antigos deste RDO pelos novos.
  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  var projetoEtapaIdsAfetados = {};
  var diarioEtapaIdsAntigos = [];
  for (var e = valoresEtapas.length - 1; e >= 1; e--) {
    if (String(valoresEtapas[e][1]) === String(diarioId)) {
      projetoEtapaIdsAfetados[String(valoresEtapas[e][2])] = true;
      diarioEtapaIdsAntigos.push(String(valoresEtapas[e][0]));
      abaEtapas.deleteRow(e + 1);
    }
  }
  invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);

  // Itens de quantidade: apaga os antigos ligados aos apontamentos removidos acima, antes de
  // recalcular o acumulado (senão a quantidade antiga deste próprio RDO contaria em dobro).
  if (diarioEtapaIdsAntigos.length > 0) {
    var abaEtapaItensDel = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
    var valoresEtapaItensDel = abaEtapaItensDel.getDataRange().getValues();
    for (var di = valoresEtapaItensDel.length - 1; di >= 1; di--) {
      if (diarioEtapaIdsAntigos.indexOf(String(valoresEtapaItensDel[di][1])) !== -1) {
        abaEtapaItensDel.deleteRow(di + 1);
      }
    }
    invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
  }

  if (etapasApontadas.length > 0) {
    var proximaLinhaEtapas = abaEtapas.getLastRow() + 1;
    var mapaEtapasOrcamento = obterMapaEtapasOrcamentoPorCronograma_(token, projetoId);
    var mapaQuantidadeAcumulada = obterQuantidadeAcumuladaPorItem_(projetoId);
    var linhasItensParaGravar = [];

    var linhasEtapas = etapasApontadas.map(function (ea) {
      projetoEtapaIdsAfetados[String(ea.projetoEtapaId)] = true;
      return montarLinhaDiarioEtapa_(ea, diarioId, mapaEtapasOrcamento, mapaQuantidadeAcumulada, linhasItensParaGravar);
    });
    abaEtapas.getRange(proximaLinhaEtapas, 1, linhasEtapas.length, 7).setValues(linhasEtapas);
    invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);

    if (linhasItensParaGravar.length > 0) {
      var abaEtapaItens = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
      var proximaLinhaItens = abaEtapaItens.getLastRow() + 1;
      abaEtapaItens.getRange(proximaLinhaItens, 1, linhasItensParaGravar.length, 7).setValues(linhasItensParaGravar);
      invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPA_ITENS);
    }
  }

  var idsAfetados = Object.keys(projetoEtapaIdsAfetados);
  if (idsAfetados.length > 0) {
    var abaCronograma = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
    var valoresCronograma = abaCronograma.getDataRange().getValues();
    for (var c = 1; c < valoresCronograma.length; c++) {
      if (idsAfetados.indexOf(String(valoresCronograma[c][0])) === -1) continue;
      var novoPercentual = recalcularPercentualEtapaCronograma_(String(valoresCronograma[c][0]));
      abaCronograma.getRange(c + 1, 9).setValue(novoPercentual);
      if (novoPercentual > 0 && !valoresCronograma[c][6]) {
        abaCronograma.getRange(c + 1, 7).setValue(new Date(dados.data));
      }
      if (novoPercentual >= 100) {
        abaCronograma.getRange(c + 1, 8).setValue(new Date(dados.data));
      }
    }
    invalidarCacheAba_(CONFIG.ABAS.PROJETO_ETAPAS);
  }

  // Mão de obra: substitui os apontamentos antigos deste RDO pelos novos.
  var abaMaoDeObra = planilha.getSheetByName(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var valoresMdo = abaMaoDeObra.getDataRange().getValues();
  for (var m = valoresMdo.length - 1; m >= 1; m--) {
    if (String(valoresMdo[m][1]) === String(diarioId)) abaMaoDeObra.deleteRow(m + 1);
  }
  if (maoDeObraApontada.length > 0) {
    var proximaLinhaMdo = abaMaoDeObra.getLastRow() + 1;
    var linhasMaoDeObra = maoDeObraApontada.map(function (mo) {
      var custoHora = obterCustoHoraFuncionario_(mo.funcionarioId);
      var detalhe = calcularCustoMaoDeObraDetalhado_(mo, dados.data, dados.ehFeriado, custoHora);
      return [
        Utilities.getUuid(), diarioId, mo.funcionarioId, detalhe.horas, custoHora, detalhe.custoTotal,
        mo.entrada1, mo.saida1, detalhe.horasNormais, detalhe.horasExtra50, detalhe.horasExtra100, detalhe.horasNoturnas,
        mo.entrada2 || '', mo.saida2 || ''
      ];
    });
    abaMaoDeObra.getRange(proximaLinhaMdo, 1, linhasMaoDeObra.length, 14).setValues(linhasMaoDeObra);
  }
  invalidarCacheAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);

  registrarLog_(usuario.id, usuario.email, 'EDITAR_RDO', 'Projeto ' + projetoId + ' - RDO ' + diarioId);
  return { sucesso: true };
}

function salvarFotosDiarioObra_(projetoId, fotos) {
  if (!fotos || fotos.length === 0) return [];

  var pastaProjeto = obterPastaProjeto_(projetoId);
  if (!pastaProjeto) return [];
  var pastaFotos = obterOuCriarPasta_('Diario de Obra', pastaProjeto);

  var urls = [];
  fotos.forEach(function (foto) {
    try {
      var bytes = Utilities.base64Decode(foto.data);
      var blob = Utilities.newBlob(bytes, foto.mimeType, foto.nome || 'foto.jpg');
      var arquivo = pastaFotos.createFile(blob);
      urls.push({ id: arquivo.getId(), nome: arquivo.getName(), url: arquivo.getUrl() });
    } catch (e) { /* foto inválida, ignora */ }
  });
  return urls;
}

function obterDiarioObra_(projetoId, diarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(projetoId) && String(dados[i][0]) === String(diarioId)) {
      var fotos = [];
      try { fotos = dados[i][8] ? JSON.parse(dados[i][8]) : []; } catch (e) { fotos = []; }
      var idSet = {}; idSet[String(dados[i][0])] = true;
      var maoDeObra = obterMaoDeObraPorDiario_(idSet)[String(dados[i][0])] || [];
      var etapas = obterEtapasApontadasPorDiario_(idSet)[String(dados[i][0])] || [];
      return {
        id: dados[i][0], numero: dados[i][2],
        data: Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'dd/MM/yyyy'),
        clima: dados[i][4], efetivo: dados[i][5], atividades: dados[i][6],
        ocorrencias: dados[i][7], fotos: fotos, maoDeObra: maoDeObra, etapas: etapas,
        custoMaoDeObraTotal: arredondarMoeda_(maoDeObra.reduce(function (s, m) { return s + m.custoTotal; }, 0))
      };
    }
  }
  return null;
}

// Etapas apontadas (com seus itens de quantidade, se houver) por RDO — usado por
// obterDiarioObra_ pra alimentar o PDF (execução por item) sem precisar do nome da etapa
// no cronograma (o PDF só precisa da descrição livre e dos itens, não do link de volta).
function obterEtapasApontadasPorDiario_(idsDiariosSet) {
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var mapa = {};
  var idsDiarioEtapas = {};
  for (var i = 1; i < dados.length; i++) {
    var diarioId = String(dados[i][1]);
    if (!idsDiariosSet[diarioId]) continue;
    if (!mapa[diarioId]) mapa[diarioId] = [];
    var diarioEtapaId = String(dados[i][0]);
    idsDiarioEtapas[diarioEtapaId] = true;
    mapa[diarioId].push({ id: dados[i][0], descricao: dados[i][3], percentualAcumulado: Number(dados[i][4]) || 0, itens: [] });
  }
  var mapaItens = obterItensPorDiarioEtapa_(idsDiarioEtapas);
  Object.keys(mapa).forEach(function (diarioId) {
    mapa[diarioId].forEach(function (ea) { ea.itens = mapaItens[String(ea.id)] || []; });
  });
  return mapa;
}

function obterDiariosVinculadosMedicao_(medicaoId, projetoId) {
  var dadosItens = obterDadosAba_(CONFIG.ABAS.MEDICAO_ITENS);
  var idsSet = {};
  for (var i = 1; i < dadosItens.length; i++) {
    if (String(dadosItens[i][1]) === String(medicaoId)) idsSet[String(dadosItens[i][2])] = true;
  }
  if (Object.keys(idsSet).length === 0) return [];

  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  var diarioIds = [];
  var vistos = {};
  for (var j = 1; j < dadosEtapas.length; j++) {
    var diarioEtapaId = String(dadosEtapas[j][0]);
    var diarioId = String(dadosEtapas[j][1]);
    if (idsSet[diarioEtapaId] && !vistos[diarioId]) {
      vistos[diarioId] = true;
      diarioIds.push(diarioId);
    }
  }

  var diarios = diarioIds
    .map(function (id) { return obterDiarioObra_(projetoId, id); })
    .filter(function (d) { return d; });
  diarios.sort(function (a, b) { return Number(a.numero) - Number(b.numero); });
  return diarios;
}

// ---------- Medições (nascem dos apontamentos do RDO) ----------

// medicaoIdIgnorar (opcional): trata os apontamentos já incluídos nessa medição como se
// ainda estivessem pendentes — usado para reabrir a seleção ao editar uma medição em
// Rascunho, recalculando o % anterior do zero como se ela ainda não existisse.
function listarApontamentosNaoMedidos_(token, projetoId, medicaoIdIgnorar) {
  var projeto = obterProjeto(token, projetoId);
  var mapaEtapasOrc = {};
  projeto.etapas.forEach(function (e) { mapaEtapasOrc[e.id] = e; });
  var mapaCronograma = {};
  listarProjetoEtapasBrutas_(projetoId).forEach(function (ce) { mapaCronograma[ce.id] = ce; });

  var dadosDiarios = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var mapaDiarios = {};
  for (var d = 1; d < dadosDiarios.length; d++) {
    if (String(dadosDiarios[d][1]) === String(projetoId)) {
      var dataDiario = new Date(dadosDiarios[d][3]);
      mapaDiarios[dadosDiarios[d][0]] = {
        numero: dadosDiarios[d][2],
        dataMs: dataDiario.getTime() || 0,
        data: Utilities.formatDate(dataDiario, 'GMT', 'dd/MM/yyyy')
      };
    }
  }

  var dadosEtapas = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);

  var baselinePorEtapa = {};
  var pendentesPorEtapa = {};
  for (var i = 1; i < dadosEtapas.length; i++) {
    var projetoEtapaId = dadosEtapas[i][2];
    if (!mapaCronograma[projetoEtapaId]) continue;
    var medido = dadosEtapas[i][5] === true || dadosEtapas[i][5] === 'TRUE';
    var pertenceAMedicaoIgnorada = medicaoIdIgnorar && String(dadosEtapas[i][6]) === String(medicaoIdIgnorar);
    var pct = Number(dadosEtapas[i][4]) || 0;
    if (medido && !pertenceAMedicaoIgnorada) {
      if (!baselinePorEtapa[projetoEtapaId] || pct > baselinePorEtapa[projetoEtapaId]) {
        baselinePorEtapa[projetoEtapaId] = pct;
      }
    } else {
      var diarioId = String(dadosEtapas[i][1]);
      if (!mapaDiarios[diarioId]) continue;
      if (!pendentesPorEtapa[projetoEtapaId]) pendentesPorEtapa[projetoEtapaId] = [];
      pendentesPorEtapa[projetoEtapaId].push({
        diarioEtapaId: dadosEtapas[i][0], diarioId: diarioId,
        descricao: dadosEtapas[i][3], percentualAcumulado: pct
      });
    }
  }

  var idsDiarioEtapasPendentes = {};
  Object.keys(pendentesPorEtapa).forEach(function (projetoEtapaId) {
    pendentesPorEtapa[projetoEtapaId].forEach(function (p) { idsDiarioEtapasPendentes[String(p.diarioEtapaId)] = true; });
  });
  var mapaItensPendentes = obterItensPorDiarioEtapa_(idsDiarioEtapasPendentes);

  var lista = [];
  Object.keys(pendentesPorEtapa).forEach(function (projetoEtapaId) {
    var etapaCron = mapaCronograma[projetoEtapaId];
    var etapaOrc = mapaEtapasOrc[etapaCron.etapaId] || { numero: '', nome: '(etapa removida)', subtotalVenda: 0, itens: [] };
    var pendentes = pendentesPorEtapa[projetoEtapaId];
    var baseline = baselinePorEtapa[projetoEtapaId] || 0;
    var subtotalVenda = etapaOrc.subtotalVenda || 0;
    var itensOrc = etapaOrc.itens || [];
    var idsItensOrc = {};
    itensOrc.forEach(function (it) { idsItensOrc[String(it.id)] = true; });

    // Modo quantidade: todos os apontamentos pendentes da etapa têm itens (horas/quantidades)
    // do orçamento. Nesse caso o valor de cada RDO vem SÓ do que foi apontado nele mesmo
    // (suas próprias quantidades x preço), sem depender do % acumulado gravado na planilha
    // (que é uma cadeia e muda quando um RDO antigo é editado depois de outros).
    var modoQuantidade = pendentes.length > 0 && pendentes.every(function (p) {
      var itens = mapaItensPendentes[String(p.diarioEtapaId)] || [];
      return itens.some(function (it) { return idsItensOrc[String(it.orcamentoItemId)]; });
    });

    function empilhar(p, anterior, atual, valor) {
      var diario = mapaDiarios[p.diarioId];
      lista.push({
        diarioEtapaId: p.diarioEtapaId, projetoEtapaId: projetoEtapaId,
        diarioNumero: diario.numero, diarioData: diario.data,
        nomeEtapa: etapaOrc.numero + ' - ' + etapaOrc.nome, descricao: p.descricao,
        percentualAcumulado: atual, percentualAnteriorMedido: anterior,
        valorContratado: subtotalVenda,
        valorAFaturar: valor,
        itens: mapaItensPendentes[String(p.diarioEtapaId)] || []
      });
    }

    if (modoQuantidade) {
      pendentes.forEach(function (p) {
        var qtdPorItem = {};
        (mapaItensPendentes[String(p.diarioEtapaId)] || []).forEach(function (it) {
          var chave = String(it.orcamentoItemId);
          qtdPorItem[chave] = (qtdPorItem[chave] || 0) + (Number(it.quantidade) || 0);
        });
        p.percentualProprio = calcularPercentualPorQuantidade_(itensOrc, qtdPorItem);
      });
      pendentes.sort(function (a, b) {
        var da = mapaDiarios[a.diarioId], db = mapaDiarios[b.diarioId];
        if (da.dataMs !== db.dataMs) return da.dataMs - db.dataMs;
        return (Number(da.numero) || 0) - (Number(db.numero) || 0);
      });
      var corrente = baseline;
      pendentes.forEach(function (p) {
        var anterior = corrente;
        corrente = anterior + p.percentualProprio;
        empilhar(p, anterior, corrente, subtotalVenda * p.percentualProprio / 100);
      });
    } else {
      pendentes.sort(function (a, b) { return a.percentualAcumulado - b.percentualAcumulado; });
      var anteriorLegado = baseline;
      pendentes.forEach(function (p) {
        empilhar(p, anteriorLegado, p.percentualAcumulado, subtotalVenda * Math.max(0, p.percentualAcumulado - anteriorLegado) / 100);
        anteriorLegado = Math.max(anteriorLegado, p.percentualAcumulado);
      });
    }
  });

  lista.sort(function (a, b) {
    if (a.nomeEtapa !== b.nomeEtapa) return a.nomeEtapa < b.nomeEtapa ? -1 : 1;
    return a.percentualAcumulado - b.percentualAcumulado;
  });
  return lista;
}

function listarMedicoes(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(projetoId)) {
      var desconto = Number(dados[i][9]) || 0;
      var acrescimo = Number(dados[i][10]) || 0;
      var valorTotal = Number(dados[i][6]) || 0;
      lista.push({
        id: dados[i][0], numero: dados[i][2],
        periodoInicio: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'dd/MM/yyyy') : '',
        periodoFim: dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'dd/MM/yyyy') : '',
        status: dados[i][5], valorTotal: valorTotal, desconto: desconto, acrescimo: acrescimo,
        valorFinal: valorTotal - desconto + acrescimo
      });
    }
  }
  lista.sort(function (a, b) { return b.numero - a.numero; });
  return lista;
}

function obterFormularioMedicao(token, projetoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  return { apontamentos: listarApontamentosNaoMedidos_(token, projetoId) };
}

// Só permite reabrir a seleção de uma medição em Rascunho — depois de Enviada, o conteúdo
// já foi comunicado ao cliente e não pode mudar por baixo dos panos.
function obterFormularioEdicaoMedicao(token, medicaoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var medicao = obterMedicao(token, medicaoId);
  if (medicao.status !== 'Rascunho') {
    throw new Error('Só é possível editar uma medição enquanto ela está em Rascunho (ainda não enviada).');
  }
  return {
    medicao: medicao,
    apontamentos: listarApontamentosNaoMedidos_(token, medicao.projetoId, medicaoId),
    idsSelecionados: medicao.itens.map(function (it) { return it.diarioEtapaId; })
  };
}

function obterMedicao(token, medicaoId) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dadosMed = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  var medicao = null;
  for (var i = 1; i < dadosMed.length; i++) {
    if (String(dadosMed[i][0]) === String(medicaoId)) {
      var descontoMed = Number(dadosMed[i][9]) || 0;
      var acrescimoMed = Number(dadosMed[i][10]) || 0;
      var valorTotalMed = Number(dadosMed[i][6]) || 0;
      medicao = {
        id: dadosMed[i][0], projetoId: dadosMed[i][1], numero: dadosMed[i][2],
        periodoInicio: dadosMed[i][3] ? Utilities.formatDate(new Date(dadosMed[i][3]), 'GMT', 'yyyy-MM-dd') : '',
        periodoFim: dadosMed[i][4] ? Utilities.formatDate(new Date(dadosMed[i][4]), 'GMT', 'yyyy-MM-dd') : '',
        status: dadosMed[i][5], valorTotal: valorTotalMed, desconto: descontoMed, acrescimo: acrescimoMed,
        valorFinal: valorTotalMed - descontoMed + acrescimoMed,
        notaFiscalEmitida: !!dadosMed[i][11], formaPagamento: dadosMed[i][12] || '',
        previsaoRecebimento: dadosMed[i][13] ? Utilities.formatDate(new Date(dadosMed[i][13]), 'GMT', 'yyyy-MM-dd') : ''
      };
      lerDescritivosAjusteMedicao_(medicao, dadosMed[0], dadosMed[i]);
      break;
    }
  }
  if (!medicao) throw new Error('Medição não encontrada.');

  var mapaEtapaApontarPorHoras = {};
  listarProjetoEtapasBrutas_(medicao.projetoId).forEach(function (ce) {
    mapaEtapaApontarPorHoras[String(ce.id)] = ce.apontarPorHoras;
  });

  // Quantidade por item de orçamento, só do apontamento (DiarioEtapaID) daquela linha — usado
  // pra mostrar execução em unidades (ex: horas) em vez de percentual nas etapas "ApontarPorHoras".
  var dadosQtdMedicao = obterDadosAba_(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);
  var mapaQtdPorDiarioEtapa = {};
  for (var q = 1; q < dadosQtdMedicao.length; q++) {
    if (String(dadosQtdMedicao[q][1]) !== String(medicaoId)) continue;
    var diarioEtapaIdQtd = String(dadosQtdMedicao[q][2]);
    if (!mapaQtdPorDiarioEtapa[diarioEtapaIdQtd]) mapaQtdPorDiarioEtapa[diarioEtapaIdQtd] = [];
    mapaQtdPorDiarioEtapa[diarioEtapaIdQtd].push({
      orcamentoItemId: String(dadosQtdMedicao[q][3]), descricao: dadosQtdMedicao[q][4], unidade: dadosQtdMedicao[q][5], quantidade: Number(dadosQtdMedicao[q][7]) || 0
    });
  }

  var dadosItens = obterDadosAba_(CONFIG.ABAS.MEDICAO_ITENS);
  var itens = [];
  for (var j = 1; j < dadosItens.length; j++) {
    if (String(dadosItens[j][1]) === String(medicaoId)) {
      var diarioEtapaId = String(dadosItens[j][2]);
      itens.push({
        diarioEtapaId: diarioEtapaId,
        descricao: dadosItens[j][4], percentualAnterior: Number(dadosItens[j][5]) || 0,
        percentualAtual: Number(dadosItens[j][6]) || 0, valorContratado: Number(dadosItens[j][7]) || 0,
        valorMedido: Number(dadosItens[j][8]) || 0,
        apontarPorHoras: !!mapaEtapaApontarPorHoras[String(dadosItens[j][3])],
        itensQuantidade: mapaQtdPorDiarioEtapa[diarioEtapaId] || []
      });
    }
  }
  medicao.itens = itens;
  medicao.quantidades = calcularQuantidadesMedicao_(token, medicao.projetoId, medicaoId);
  return medicao;
}

// Venda unitário atual (preço de hoje, não congelado) de cada item de orçamento do projeto —
// usado só pra estimar quanto cobrar a mais quando a quantidade executada passa da contratada,
// nunca pra faturamento em si (esse continua travado em 100% por item, ver
// calcularPercentualPorQuantidade_). Como o excedente ainda não foi cobrado, faz mais sentido
// usar o preço vigente do que congelar um preço antigo.
// Contratado (vendido) vs. realizado no período (desta medição) vs. realizado acumulado
// (todas as medições do projeto), por item de orçamento — agregando as linhas congeladas em
// MEDICAO_ITEM_QUANTIDADES no momento em que cada medição foi criada/editada. O % é sempre o
// acumulado sobre o contratado, sem travar em 100 — passar do contratado aparece como
// 110%, 120% etc. (o valor a mais já entra sozinho no total a faturar, pela mesma conta que
// calcula o resto: valorMedido = valorContratado * (percentualAtual - percentualAnterior) / 100,
// que também não trava em 100 — não existe mais um "excedente" separado pra ajustar à parte).
function calcularQuantidadesMedicao_(token, projetoId, medicaoId) {
  var dadosMed = obterDadosAba_(CONFIG.ABAS.MEDICOES);
  var idsMedicoesProjeto = {};
  for (var m = 1; m < dadosMed.length; m++) {
    if (String(dadosMed[m][1]) === String(projetoId)) idsMedicoesProjeto[String(dadosMed[m][0])] = true;
  }

  var dadosQtd = obterDadosAba_(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);
  var mapa = {};
  for (var i = 1; i < dadosQtd.length; i++) {
    if (!idsMedicoesProjeto[String(dadosQtd[i][1])]) continue;
    var orcamentoItemId = String(dadosQtd[i][3]);
    if (!mapa[orcamentoItemId]) {
      mapa[orcamentoItemId] = {
        orcamentoItemId: orcamentoItemId, descricao: dadosQtd[i][4], unidade: dadosQtd[i][5],
        quantidadeVendida: Number(dadosQtd[i][6]) || 0, quantidadePeriodo: 0, quantidadeAcumulada: 0
      };
    }
    var qtd = Number(dadosQtd[i][7]) || 0;
    mapa[orcamentoItemId].quantidadeAcumulada += qtd;
    if (String(dadosQtd[i][1]) === String(medicaoId)) mapa[orcamentoItemId].quantidadePeriodo += qtd;
  }

  return Object.keys(mapa).map(function (id) {
    var item = mapa[id];
    item.percentualExecutado = item.quantidadeVendida > 0
      ? Math.round((item.quantidadeAcumulada / item.quantidadeVendida) * 100)
      : 0;
    return item;
  });
}

function criarMedicao(token, projetoId, dados) {
  var usuario = exigirPermissao_(token, 'projetos', 'criar');
  if (!dados || !dados.periodoInicio || !dados.periodoFim || !dados.diarioEtapaIds || dados.diarioEtapaIds.length === 0) {
    throw new Error('Preencha o período e selecione ao menos um apontamento do diário de obra para medir.');
  }

  var pendentes = listarApontamentosNaoMedidos_(token, projetoId);
  var mapaPendentes = {};
  pendentes.forEach(function (p) { mapaPendentes[p.diarioEtapaId] = p; });

  var selecionadosPorEtapa = {};
  dados.diarioEtapaIds.forEach(function (id) {
    var p = mapaPendentes[id];
    if (!p) throw new Error('Apontamento inválido ou já medido. Atualize a tela e tente novamente.');
    if (!selecionadosPorEtapa[p.projetoEtapaId]) selecionadosPorEtapa[p.projetoEtapaId] = [];
    selecionadosPorEtapa[p.projetoEtapaId].push(p);
  });

  // Cascata: ao medir um apontamento, apontamentos anteriores pendentes da mesma etapa entram junto,
  // preservando a cadeia de % acumulado e evitando lacunas não faturadas.
  Object.keys(selecionadosPorEtapa).forEach(function (projetoEtapaId) {
    var maiorSelecionado = Math.max.apply(null, selecionadosPorEtapa[projetoEtapaId].map(function (p) { return p.percentualAcumulado; }));
    pendentes.forEach(function (p) {
      if (p.projetoEtapaId === projetoEtapaId && p.percentualAcumulado <= maiorSelecionado &&
        selecionadosPorEtapa[projetoEtapaId].indexOf(p) === -1) {
        selecionadosPorEtapa[projetoEtapaId].push(p);
      }
    });
  });

  var itensFinais = [];
  Object.keys(selecionadosPorEtapa).forEach(function (projetoEtapaId) {
    var grupo = selecionadosPorEtapa[projetoEtapaId].sort(function (a, b) { return a.percentualAcumulado - b.percentualAcumulado; });
    var anterior = grupo[0].percentualAnteriorMedido;
    grupo.forEach(function (p) {
      itensFinais.push({
        diarioEtapaId: p.diarioEtapaId, projetoEtapaId: p.projetoEtapaId,
        descricao: p.nomeEtapa + ' — ' + p.descricao + ' (RDO nº ' + p.diarioNumero + ' - ' + p.diarioData + ')',
        percentualAnterior: anterior, percentualAtual: p.percentualAcumulado,
        valorContratado: p.valorContratado,
        valorMedido: p.valorContratado * Math.max(0, p.percentualAcumulado - anterior) / 100,
        itens: p.itens || []
      });
      anterior = p.percentualAcumulado;
    });
  });

  if (itensFinais.length === 0) throw new Error('Nenhum apontamento válido para medir.');

  var planilha = obterPlanilha_();
  var abaMed = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var existentes = obterDadosAba_(CONFIG.ABAS.MEDICOES);
  var maiorNumero = 0;
  for (var i = 1; i < existentes.length; i++) {
    if (String(existentes[i][1]) === String(projetoId)) {
      var n = Number(existentes[i][2]) || 0;
      if (n > maiorNumero) maiorNumero = n;
    }
  }

  var valorTotalMedicao = itensFinais.reduce(function (acc, it) { return acc + it.valorMedido; }, 0);
  var novoId = Utilities.getUuid();
  abaMed.appendRow([
    novoId, projetoId, maiorNumero + 1, new Date(dados.periodoInicio), new Date(dados.periodoFim),
    'Rascunho', valorTotalMedicao, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.MEDICOES);

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITENS);
  var proximaLinhaItens = abaItens.getLastRow() + 1;
  var linhasItens = itensFinais.map(function (it) {
    return [
      Utilities.getUuid(), novoId, it.diarioEtapaId, it.projetoEtapaId, it.descricao,
      it.percentualAnterior, it.percentualAtual, it.valorContratado, it.valorMedido
    ];
  });
  abaItens.getRange(proximaLinhaItens, 1, linhasItens.length, linhasItens[0].length).setValues(linhasItens);
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITENS);

  marcarDiarioEtapasComoMedidos_(itensFinais.map(function (it) { return it.diarioEtapaId; }), novoId);
  gravarQuantidadesMedicao_(planilha, novoId, itensFinais);

  registrarLog_(usuario.id, usuario.email, 'CRIAR_MEDICAO', 'Projeto ' + projetoId + ' - Medição ' + (maiorNumero + 1));
  return { sucesso: true, id: novoId, numero: maiorNumero + 1 };
}

// Recalcula do zero a seleção de apontamentos de uma medição em Rascunho — os antigos
// voltam ao pool de pendentes (via listarApontamentosNaoMedidos_ ignorando esta medição) e
// os itens são regravados com a nova seleção. Só funciona enquanto Rascunho: depois de
// Enviada, o conteúdo já foi comunicado ao cliente.
function editarMedicao(token, medicaoId, dados) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  if (!dados || !dados.periodoInicio || !dados.periodoFim || !dados.diarioEtapaIds || dados.diarioEtapaIds.length === 0) {
    throw new Error('Preencha o período e selecione ao menos um apontamento do diário de obra para medir.');
  }

  var planilha = obterPlanilha_();
  var abaMed = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valoresMed = abaMed.getDataRange().getValues();
  var linhaMed = -1, projetoId = null;
  for (var i = 1; i < valoresMed.length; i++) {
    if (String(valoresMed[i][0]) === String(medicaoId)) {
      if (valoresMed[i][5] !== 'Rascunho') throw new Error('Só é possível editar uma medição enquanto ela está em Rascunho (ainda não enviada).');
      linhaMed = i + 1;
      projetoId = valoresMed[i][1];
      break;
    }
  }
  if (linhaMed === -1) throw new Error('Medição não encontrada.');

  var pendentes = listarApontamentosNaoMedidos_(token, projetoId, medicaoId);
  var mapaPendentes = {};
  pendentes.forEach(function (p) { mapaPendentes[p.diarioEtapaId] = p; });

  var selecionadosPorEtapa = {};
  dados.diarioEtapaIds.forEach(function (id) {
    var p = mapaPendentes[id];
    if (!p) throw new Error('Apontamento inválido ou já medido em outra medição. Atualize a tela e tente novamente.');
    if (!selecionadosPorEtapa[p.projetoEtapaId]) selecionadosPorEtapa[p.projetoEtapaId] = [];
    selecionadosPorEtapa[p.projetoEtapaId].push(p);
  });

  Object.keys(selecionadosPorEtapa).forEach(function (projetoEtapaId) {
    var maiorSelecionado = Math.max.apply(null, selecionadosPorEtapa[projetoEtapaId].map(function (p) { return p.percentualAcumulado; }));
    pendentes.forEach(function (p) {
      if (p.projetoEtapaId === projetoEtapaId && p.percentualAcumulado <= maiorSelecionado &&
        selecionadosPorEtapa[projetoEtapaId].indexOf(p) === -1) {
        selecionadosPorEtapa[projetoEtapaId].push(p);
      }
    });
  });

  var itensFinais = [];
  Object.keys(selecionadosPorEtapa).forEach(function (projetoEtapaId) {
    var grupo = selecionadosPorEtapa[projetoEtapaId].sort(function (a, b) { return a.percentualAcumulado - b.percentualAcumulado; });
    var anterior = grupo[0].percentualAnteriorMedido;
    grupo.forEach(function (p) {
      itensFinais.push({
        diarioEtapaId: p.diarioEtapaId, projetoEtapaId: p.projetoEtapaId,
        descricao: p.nomeEtapa + ' — ' + p.descricao + ' (RDO nº ' + p.diarioNumero + ' - ' + p.diarioData + ')',
        percentualAnterior: anterior, percentualAtual: p.percentualAcumulado,
        valorContratado: p.valorContratado,
        valorMedido: p.valorContratado * Math.max(0, p.percentualAcumulado - anterior) / 100,
        itens: p.itens || []
      });
      anterior = p.percentualAcumulado;
    });
  });

  if (itensFinais.length === 0) throw new Error('Nenhum apontamento válido para medir.');

  var abaEtapas = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPAS);
  var valoresEtapas = abaEtapas.getDataRange().getValues();
  for (var e = 1; e < valoresEtapas.length; e++) {
    if (String(valoresEtapas[e][6]) === String(medicaoId)) {
      abaEtapas.getRange(e + 1, 6, 1, 2).setValues([[false, '']]);
    }
  }
  invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITENS);
  var valoresItens = abaItens.getDataRange().getValues();
  for (var j = valoresItens.length - 1; j >= 1; j--) {
    if (String(valoresItens[j][1]) === String(medicaoId)) abaItens.deleteRow(j + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITENS);

  var valorTotalMedicao = itensFinais.reduce(function (acc, it) { return acc + it.valorMedido; }, 0);
  abaMed.getRange(linhaMed, 4, 1, 2).setValues([[new Date(dados.periodoInicio), new Date(dados.periodoFim)]]);
  abaMed.getRange(linhaMed, 7).setValue(valorTotalMedicao);
  invalidarCacheAba_(CONFIG.ABAS.MEDICOES);

  var proximaLinhaItens = abaItens.getLastRow() + 1;
  var linhasItens = itensFinais.map(function (it) {
    return [
      Utilities.getUuid(), medicaoId, it.diarioEtapaId, it.projetoEtapaId, it.descricao,
      it.percentualAnterior, it.percentualAtual, it.valorContratado, it.valorMedido
    ];
  });
  abaItens.getRange(proximaLinhaItens, 1, linhasItens.length, linhasItens[0].length).setValues(linhasItens);
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITENS);

  marcarDiarioEtapasComoMedidos_(itensFinais.map(function (it) { return it.diarioEtapaId; }), medicaoId);
  gravarQuantidadesMedicao_(planilha, medicaoId, itensFinais);

  registrarLog_(usuario.id, usuario.email, 'EDITAR_MEDICAO', 'Projeto ' + projetoId + ' - Medição ' + medicaoId);
  return { sucesso: true };
}

// Substitui (apaga e regrava) as linhas de quantidade por item de uma medição — mesmo padrão
// delete-and-reinsert usado pra DIARIO_ETAPAS/DIARIO_ETAPA_ITENS na edição de RDO.
function gravarQuantidadesMedicao_(planilha, medicaoId, itensFinais) {
  var abaQtd = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);
  var valoresQtd = abaQtd.getDataRange().getValues();
  for (var i = valoresQtd.length - 1; i >= 1; i--) {
    if (String(valoresQtd[i][1]) === String(medicaoId)) abaQtd.deleteRow(i + 1);
  }

  var linhasQtd = [];
  itensFinais.forEach(function (it) {
    (it.itens || []).forEach(function (item) {
      linhasQtd.push([
        Utilities.getUuid(), medicaoId, it.diarioEtapaId, item.orcamentoItemId,
        item.descricao, item.unidade, item.quantidadeVendida, item.quantidade
      ]);
    });
  });
  if (linhasQtd.length > 0) {
    var proximaLinha = abaQtd.getLastRow() + 1;
    abaQtd.getRange(proximaLinha, 1, linhasQtd.length, linhasQtd[0].length).setValues(linhasQtd);
  }
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);
}

// Só Administrador (projetos.excluir — mesmo padrão de podeGerenciarCRM_/crm.excluir): apaga
// a medição e desfaz o efeito dela nos RDOs envolvidos, que voltam a poder ser editados.
function excluirMedicao(token, medicaoId) {
  var usuario = exigirPermissao_(token, 'projetos', 'excluir');
  var planilha = obterPlanilha_();

  var abaMed = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valoresMed = abaMed.getDataRange().getValues();
  var linhaMed = -1, projetoId = null, numero = null;
  for (var i = 1; i < valoresMed.length; i++) {
    if (String(valoresMed[i][0]) === String(medicaoId)) {
      linhaMed = i + 1;
      projetoId = valoresMed[i][1];
      numero = valoresMed[i][2];
      break;
    }
  }
  if (linhaMed === -1) throw new Error('Medição não encontrada.');

  desmarcarDiarioEtapasMedidas_(medicaoId);

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITENS);
  var valoresItens = abaItens.getDataRange().getValues();
  for (var j = valoresItens.length - 1; j >= 1; j--) {
    if (String(valoresItens[j][1]) === String(medicaoId)) abaItens.deleteRow(j + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITENS);

  var abaQtd = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);
  var valoresQtd = abaQtd.getDataRange().getValues();
  for (var k = valoresQtd.length - 1; k >= 1; k--) {
    if (String(valoresQtd[k][1]) === String(medicaoId)) abaQtd.deleteRow(k + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES);

  abaMed.deleteRow(linhaMed);
  invalidarCacheAba_(CONFIG.ABAS.MEDICOES);

  registrarLog_(usuario.id, usuario.email, 'EXCLUIR_MEDICAO', 'Projeto ' + projetoId + ' - Medição ' + numero);
  return { sucesso: true };
}

// Reverte marcarDiarioEtapasComoMedidos_: limpa Medido/MedicaoID de todo apontamento de RDO
// ligado a essa medição — o RDO correspondente volta a passar em diarioObraTemEtapaMedida_
// (Projetos.js) e fica editável de novo.
function desmarcarDiarioEtapasMedidas_(medicaoId) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPAS);
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  if (dados.length <= 1) return;

  var linhas = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i].slice();
    if (String(linha[6]) === String(medicaoId)) {
      linha[5] = false;
      linha[6] = '';
    }
    linhas.push(linha);
  }
  aba.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
  invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);
}

function marcarDiarioEtapasComoMedidos_(diarioEtapaIds, medicaoId) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.DIARIO_ETAPAS);
  var dados = obterDadosAba_(CONFIG.ABAS.DIARIO_ETAPAS);
  if (dados.length <= 1) return;
  var idsSet = {};
  diarioEtapaIds.forEach(function (id) { idsSet[id] = true; });

  var linhas = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i].slice();
    if (idsSet[linha[0]]) {
      linha[5] = true;
      linha[6] = medicaoId;
    }
    linhas.push(linha);
  }
  aba.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
  invalidarCacheAba_(CONFIG.ABAS.DIARIO_ETAPAS);
}

// Desconto/acréscimo negociados na medição (ex: multa contratual, serviço extra não previsto
// no orçamento) — ajustam o valor final a faturar sem mexer nos itens/percentuais medidos.
function salvarAjustesMedicao(token, medicaoId, desconto, acrescimo, descritivos) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valores = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(medicaoId)) {
      aba.getRange(i + 1, 10, 1, 2).setValues([[Math.max(0, Number(desconto) || 0), Math.max(0, Number(acrescimo) || 0)]]);
      if (descritivos) gravarDescritivosAjusteMedicao_(aba, i + 1, descritivos);
      invalidarCacheAba_(CONFIG.ABAS.MEDICOES);
      registrarLog_(usuario.id, usuario.email, 'AJUSTAR_MEDICAO', 'Medição ' + medicaoId + ' - desconto ' + desconto + ' acréscimo ' + acrescimo);
      return { sucesso: true };
    }
  }
  throw new Error('Medição não encontrada.');
}

// Aceita quem gerencia Projetos OU Financeiro — a Projeção de Medições vive no Financeiro,
// então quem só tem permissão lá (sem editar Projetos) também precisa poder atualizar nota
// fiscal/forma de pagamento/previsão dali, sem precisar abrir o projeto.
function exigirEditarMedicaoFinanceiro_(token) {
  var sessao = validarSessao(token);
  if (!sessao.valido) throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  if (!temPermissao_(sessao.usuario.permissoes, 'projetos', 'editar') && !temPermissao_(sessao.usuario.permissoes, 'financeiro', 'editar')) {
    throw new Error('Você não tem permissão para executar esta ação.');
  }
  return sessao.usuario;
}

function alternarNotaFiscalMedicao(token, medicaoId, emitida) {
  exigirEditarMedicaoFinanceiro_(token);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valores = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(medicaoId)) {
      aba.getRange(i + 1, 12).setValue(!!emitida);
      invalidarCacheAba_(CONFIG.ABAS.MEDICOES);
      return { sucesso: true };
    }
  }
  throw new Error('Medição não encontrada.');
}

// Forma de pagamento e previsão de recebimento da medição — se já existe uma conta a receber
// gerada (medição Aprovada+, ver garantirContaReceberMedicao_), o vencimento dela é mantido em
// sincronia com a previsão, pra ter um único lugar de editar a data esperada de recebimento.
function atualizarFaturamentoMedicao(token, medicaoId, dados) {
  var usuario = exigirEditarMedicaoFinanceiro_(token);
  if (dados.formaPagamento) validarFormaPagamento_(dados.formaPagamento);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valores = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(medicaoId)) {
      aba.getRange(i + 1, 13, 1, 2).setValues([[
        dados.formaPagamento || '', dados.previsaoRecebimento ? new Date(dados.previsaoRecebimento) : ''
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.MEDICOES);
      if (dados.previsaoRecebimento) sincronizarVencimentoLancamentoMedicao_(medicaoId, dados.previsaoRecebimento);
      registrarLog_(usuario.id, usuario.email, 'ATUALIZAR_FATURAMENTO_MEDICAO', 'Medição ' + medicaoId);
      return { sucesso: true };
    }
  }
  throw new Error('Medição não encontrada.');
}

function atualizarStatusMedicao(token, medicaoId, status) {
  var usuario = exigirPermissao_(token, 'projetos', 'editar');
  var statusValidos = ['Rascunho', 'Enviada', 'Aprovada', 'Paga'];
  if (statusValidos.indexOf(status) === -1) throw new Error('Status inválido.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valores = obterDadosAba_(CONFIG.ABAS.MEDICOES);

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(medicaoId)) {
      aba.getRange(i + 1, 6).setValue(status);
      invalidarCacheAba_(CONFIG.ABAS.MEDICOES);

      if (status === 'Aprovada') {
        var valorTotalAprov = Number(valores[i][6]) || 0;
        var valorFinalAprov = valorTotalAprov - (Number(valores[i][9]) || 0) + (Number(valores[i][10]) || 0);
        garantirContaReceberMedicao_({
          id: medicaoId, projetoId: valores[i][1], numero: valores[i][2],
          valorTotal: valorFinalAprov,
          periodoFim: valores[i][4] ? Utilities.formatDate(new Date(valores[i][4]), 'GMT', 'yyyy-MM-dd') : '',
          previsaoRecebimento: valores[i][13] ? Utilities.formatDate(new Date(valores[i][13]), 'GMT', 'yyyy-MM-dd') : '',
          criadoPor: usuario.id
        });
      }
      return { sucesso: true };
    }
  }
  throw new Error('Medição não encontrada.');
}


// ===== App DNP Gestão: editar qualquer RDO e anexar fotos (uma por chamada) =====
function adicionarFotosDiarioObra(token, projetoId, diarioId, fotos) {
  exigirPermissao_(token, 'projetos', 'editar');
  fotos = (fotos || []).filter(function (f) { return f && f.data; });
  if (!fotos.length) throw new Error('Nenhuma foto enviada.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
    var v = aba.getDataRange().getValues(), linha = -1, existentes = [];
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0]) === String(diarioId) && String(v[i][1]) === String(projetoId)) {
        linha = i + 1;
        try { existentes = v[i][8] ? JSON.parse(v[i][8]) : []; } catch (e) { existentes = []; }
        break;
      }
    }
    if (linha === -1) throw new Error('RDO não encontrado.');
    var novas = salvarFotosDiarioObra_(projetoId, fotos);
    if (!novas.length) throw new Error('Não consegui salvar a foto no Drive (pasta da obra não encontrada?).');
    var todas = existentes.concat(novas);
    aba.getRange(linha, 9).setValue(JSON.stringify(todas));
    return { mensagem: novas.length + ' foto(s) adicionada(s).', fotos: todas };
  } finally { lock.releaseLock(); }
}

function removerFotoDiarioObra(token, projetoId, diarioId, fotoId) {
  exigirPermissao_(token, 'projetos', 'editar');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
    var v = aba.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0]) === String(diarioId) && String(v[i][1]) === String(projetoId)) {
        var fotos = [];
        try { fotos = v[i][8] ? JSON.parse(v[i][8]) : []; } catch (e) { fotos = []; }
        var resto = fotos.filter(function (f) { return String(f.id) !== String(fotoId); });
        if (resto.length === fotos.length) throw new Error('Foto não encontrada neste RDO.');
        aba.getRange(i + 1, 9).setValue(JSON.stringify(resto));
        try { DriveApp.getFileById(fotoId).setTrashed(true); } catch (e) { /* sem acesso ao arquivo: só tira da lista */ }
        return { mensagem: 'Foto removida.', fotos: resto };
      }
    }
    throw new Error('RDO não encontrado.');
  } finally { lock.releaseLock(); }
}


// Escolhe quais fotos do RDO entram no PDF da medição. Todas continuam salvas no RDO;
// as desmarcadas só ficam fora da medição (campo "medicao": false na foto).
function marcarFotosMedicaoDiarioObra(token, projetoId, diarioId, idsNaMedicao) {
  exigirPermissao_(token, 'projetos', 'editar');
  var marcadas = {}; (idsNaMedicao || []).forEach(function (id) { marcadas[String(id)] = true; });
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
    var v = aba.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0]) === String(diarioId) && String(v[i][1]) === String(projetoId)) {
        var fotos = [];
        try { fotos = v[i][8] ? JSON.parse(v[i][8]) : []; } catch (e) { fotos = []; }
        fotos.forEach(function (f) { if (marcadas[String(f.id)]) delete f.medicao; else f.medicao = false; });
        aba.getRange(i + 1, 9).setValue(JSON.stringify(fotos));
        var n = fotos.filter(function (f) { return f.medicao !== false; }).length;
        return { mensagem: n + ' de ' + fotos.length + ' foto(s) vão para a medição.', fotos: fotos };
      }
    }
    throw new Error('RDO não encontrado.');
  } finally { lock.releaseLock(); }
}

// ===== Descritivo do desconto / acréscimo da medição =====
// Fica em colunas próprias da aba Medicoes, achadas pelo cabeçalho (criadas no fim se não existirem).
var MED_COLS_DESCRITIVO = { descricaoDesconto: 'Descritivo desconto', descricaoAcrescimo: 'Descritivo acréscimo' };
function colunasDescritivoMedicao_(aba, criar) {
  var ult = aba.getLastColumn();
  var cab = ult ? aba.getRange(1, 1, 1, ult).getValues()[0].map(function (c) { return String(c).trim(); }) : [];
  var cols = {};
  Object.keys(MED_COLS_DESCRITIVO).forEach(function (k) {
    var ix = cab.indexOf(MED_COLS_DESCRITIVO[k]);
    if (ix < 0 && criar) { ult++; aba.getRange(1, ult).setValue(MED_COLS_DESCRITIVO[k]); cab.push(MED_COLS_DESCRITIVO[k]); ix = ult - 1; }
    if (ix >= 0) cols[k] = ix + 1;
  });
  return cols;
}
function gravarDescritivosAjusteMedicao_(aba, linha, descritivos) {
  descritivos = descritivos || {};
  var cols = colunasDescritivoMedicao_(aba, true);
  Object.keys(cols).forEach(function (k) {
    if (descritivos[k] === undefined) return;
    aba.getRange(linha, cols[k]).setValue(String(descritivos[k] || '').trim().slice(0, 500));
  });
}
function lerDescritivosAjusteMedicao_(medicao, cabecalho, linha) {
  if (!medicao) return medicao;
  var cab = (cabecalho || []).map(function (c) { return String(c).trim(); });
  Object.keys(MED_COLS_DESCRITIVO).forEach(function (k) {
    var ix = cab.indexOf(MED_COLS_DESCRITIVO[k]);
    medicao[k] = ix >= 0 ? String(linha[ix] || '') : '';
  });
  return medicao;
}


// ===== Resumo de horas do RDO (tela do computador; não entra na medição) =====
// Usa a mesma regra do custo (calcularCustoMaoDeObraDetalhado_) para separar normais, extras e noturnas.
function resumirHorasRdo(token, dataIso, ehFeriado, maoDeObra) {
  exigirPermissao_(token, 'projetos', 'ver');
  if (!dataIso) throw new Error('Informe a data do RDO.');
  var chaves = ['horas', 'horasNormais', 'horasExtra50', 'horasExtra100', 'horasNoturnas'];
  var total = {}; chaves.forEach(function (k) { total[k] = 0; });
  var linhas = (maoDeObra || []).filter(function (m) { return m && m.entrada1 && m.saida1; }).map(function (m) {
    var d = calcularCustoMaoDeObraDetalhado_(m, dataIso, !!ehFeriado, 0);
    var l = { funcionarioId: m.funcionarioId || '', nome: m.nome || '' };
    chaves.forEach(function (k) { l[k] = Number(d[k]) || 0; total[k] += l[k]; });
    return l;
  });
  chaves.forEach(function (k) { total[k] = Math.round(total[k] * 100) / 100; });
  return { linhas: linhas, total: total };
}
