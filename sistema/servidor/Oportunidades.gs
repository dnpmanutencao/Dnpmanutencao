// ---------- Apoio ----------

var ETAPAS_FUNIL = ['Novo Lead', 'Contato Feito', 'Proposta Enviada', 'Negociação', 'Ganho', 'Perdido'];
var ORIGENS_LEAD = ['Indicação', 'Site', 'Portal de Compras', 'Prospecção Ativa', 'Evento', 'Outro'];

function listarEtapasFunil(token) {
  exigirPermissao_(token, 'crm', 'ver');
  return ETAPAS_FUNIL;
}

function listarOrigensLead(token) {
  exigirPermissao_(token, 'crm', 'ver');
  return ORIGENS_LEAD;
}

// Usa 'excluir' (não 'editar') como sinal de "gerencia o funil de todo mundo": o perfil Vendas
// já tem crm.editar=true para poder editar clientes/contatos, então editar não distingue
// vendedor comum de gestor. Só o Administrador tem crm.excluir=true hoje (Setup.js:253/265).
function podeGerenciarCRM_(usuario) {
  return temPermissao_(usuario.permissoes, 'crm', 'excluir');
}

function listarUsuariosParaSelecaoCRM(token) {
  exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.USUARIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][6]) continue;
    lista.push({ id: dados[i][0], nome: dados[i][1] });
  }
  return lista;
}

function registrarHistoricoCRM_(clienteId, oportunidadeId, tipo, descricao, autorId) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.HISTORICO_CRM);
  aba.appendRow([Utilities.getUuid(), clienteId, oportunidadeId || '', tipo, descricao, autorId, new Date()]);
  invalidarCacheAba_(CONFIG.ABAS.HISTORICO_CRM);
}

// ---------- Oportunidades ----------

function listarOportunidades(token) {
  var usuario = exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.OPORTUNIDADES);
  var mapaClientes = obterMapaNomesClientes_();
  var mapaUsuarios = obterMapaUsuarios_();
  var verTudo = podeGerenciarCRM_(usuario);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (!verTudo && String(linha[7]) !== String(usuario.id)) continue;
    lista.push({
      id: linha[0], clienteId: linha[1],
      nomeCliente: mapaClientes[linha[1]] || '(cliente removido)',
      contatoId: linha[2] || '', titulo: linha[3], etapa: linha[4],
      valorEstimado: Number(linha[5]) || 0, origemLead: linha[6],
      responsavelId: linha[7], nomeResponsavel: mapaUsuarios[linha[7]] || '(usuário removido)',
      dataPrevisaoFechamento: linha[8] ? Utilities.formatDate(new Date(linha[8]), 'GMT', 'yyyy-MM-dd') : '',
      orcamentoId: linha[9] || '', motivoPerda: linha[10] || '',
      criadoEm: linha[12] ? Utilities.formatDate(new Date(linha[12]), 'GMT', 'yyyy-MM-dd') : '',
      dataFechamento: linha[14] ? Utilities.formatDate(new Date(linha[14]), 'GMT', 'yyyy-MM-dd') : '',
ultimaAtividadeEm: linha[13] ? Utilities.formatDate(new Date(linha[13]), 'GMT', "yyyy-MM-dd'T'HH:mm:ss") : ''
    });
  }
  return lista;
}

function criarOportunidade(token, dados) {
  var usuario = exigirPermissao_(token, 'crm', 'criar');
  if (!dados || !dados.clienteId) throw new Error('Selecione o cliente.');
  if (!String(dados.titulo || '').trim()) throw new Error('Informe um título para a oportunidade.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.OPORTUNIDADES);
  var novoId = Utilities.getUuid();
  var responsavelId = dados.responsavelId || usuario.id;
  var agora = new Date();

  aba.appendRow([
    novoId, dados.clienteId, dados.contatoId || '', dados.titulo.trim(), 'Novo Lead',
    Number(dados.valorEstimado) || 0, (dados.origemLead || 'Outro').trim(),
    responsavelId, dados.dataPrevisaoFechamento ? new Date(dados.dataPrevisaoFechamento) : '',
    '', '', usuario.id, agora, agora, ''
  ]);
  invalidarCacheAba_(CONFIG.ABAS.OPORTUNIDADES);
  registrarHistoricoCRM_(dados.clienteId, novoId, 'Criacao', 'Oportunidade criada: ' + dados.titulo.trim(), usuario.id);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_OPORTUNIDADE', dados.titulo);
  return { sucesso: true, id: novoId };
}

function editarOportunidade(token, id, dados) {
  var usuario = exigirPermissao_(token, 'crm', 'editar');
  if (!dados || !String(dados.titulo || '').trim()) throw new Error('Informe um título para a oportunidade.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.OPORTUNIDADES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 3, 1, 7).setValues([[
        dados.contatoId || '', dados.titulo.trim(), valores[i][4],
        Number(dados.valorEstimado) || 0, (dados.origemLead || 'Outro').trim(),
        dados.responsavelId || valores[i][7], dados.dataPrevisaoFechamento ? new Date(dados.dataPrevisaoFechamento) : ''
      ]]);
      aba.getRange(i + 1, 14).setValue(new Date());
      invalidarCacheAba_(CONFIG.ABAS.OPORTUNIDADES);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_OPORTUNIDADE', dados.titulo);
      return { sucesso: true };
    }
  }
  throw new Error('Oportunidade não encontrada.');
}

function moverEtapaOportunidade(token, id, novaEtapa, extras) {
  var usuario = exigirPermissao_(token, 'crm', 'editar');
  if (ETAPAS_FUNIL.indexOf(novaEtapa) === -1) throw new Error('Etapa inválida.');
  var motivoPerda = extras && extras.motivoPerda ? String(extras.motivoPerda).trim() : '';
  if (novaEtapa === 'Perdido' && !motivoPerda) throw new Error('Informe o motivo da perda.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.OPORTUNIDADES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      var etapaAnterior = valores[i][4];
      if (etapaAnterior === 'Ganho' || etapaAnterior === 'Perdido') {
        throw new Error('Esta oportunidade já está fechada (' + etapaAnterior + ') e não pode mudar de etapa.');
      }
      aba.getRange(i + 1, 5).setValue(novaEtapa);
      aba.getRange(i + 1, 14).setValue(new Date());
      if (novaEtapa === 'Perdido') aba.getRange(i + 1, 11).setValue(motivoPerda);
      if (novaEtapa === 'Ganho' || novaEtapa === 'Perdido') aba.getRange(i + 1, 15).setValue(new Date());

      invalidarCacheAba_(CONFIG.ABAS.OPORTUNIDADES);
      var descricaoHistorico = etapaAnterior + ' → ' + novaEtapa + (novaEtapa === 'Perdido' ? ' (' + motivoPerda + ')' : '');
      registrarHistoricoCRM_(valores[i][1], id, 'MudancaEtapa', descricaoHistorico, usuario.id);
      registrarLog_(usuario.id, usuario.email, 'MOVER_ETAPA_OPORTUNIDADE', valores[i][3]);
      return { sucesso: true };
    }
  }
  throw new Error('Oportunidade não encontrada.');
}

function vincularOrcamentoOportunidade(token, id, orcamentoId) {
  var usuario = exigirPermissao_(token, 'crm', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.OPORTUNIDADES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 10).setValue(orcamentoId);
      aba.getRange(i + 1, 14).setValue(new Date());
      invalidarCacheAba_(CONFIG.ABAS.OPORTUNIDADES);
      registrarHistoricoCRM_(valores[i][1], id, 'OrcamentoVinculado', 'Orçamento vinculado à oportunidade.', usuario.id);
      return { sucesso: true };
    }
  }
  throw new Error('Oportunidade não encontrada.');
}

function excluirOportunidade(token, id) {
  var usuario = exigirPermissao_(token, 'crm', 'excluir');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.OPORTUNIDADES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.OPORTUNIDADES);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_OPORTUNIDADE', valores[i][3]);
      return { sucesso: true };
    }
  }
  throw new Error('Oportunidade não encontrada.');
}

// ---------- Atividades / Agenda / Prospecção ----------

function listarAtividadesCRM(token, filtros) {
  var usuario = exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.ATIVIDADES_CRM);
  var mapaClientes = obterMapaNomesClientes_();
  var mapaUsuarios = obterMapaUsuarios_();
  var verTudo = podeGerenciarCRM_(usuario);
  filtros = filtros || {};

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (!verTudo && String(linha[7]) !== String(usuario.id)) continue;
    if (filtros.clienteId && String(linha[2]) !== String(filtros.clienteId)) continue;
    if (filtros.oportunidadeId && String(linha[1]) !== String(filtros.oportunidadeId)) continue;
    if (filtros.apenasMinhas && String(linha[7]) !== String(usuario.id)) continue;
    if (filtros.apenasPendentes && linha[8] === true) continue;
    lista.push({
      id: linha[0], oportunidadeId: linha[1] || '', clienteId: linha[2],
      nomeCliente: mapaClientes[linha[2]] || '(cliente removido)',
      tipo: linha[3], titulo: linha[4], descricao: linha[5],
      dataHora: linha[6] ? Utilities.formatDate(new Date(linha[6]), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm") : '',
      responsavelId: linha[7], nomeResponsavel: mapaUsuarios[linha[7]] || '(usuário removido)',
      concluida: linha[8] === true,
      dataConclusao: linha[9] ? Utilities.formatDate(new Date(linha[9]), 'GMT', 'yyyy-MM-dd') : ''
    });
  }
  lista.sort(function (a, b) { return new Date(a.dataHora) - new Date(b.dataHora); });
  return lista;
}

function criarAtividadeCRM(token, dados) {
  var usuario = exigirPermissao_(token, 'crm', 'criar');
  if (!dados || !dados.clienteId) throw new Error('Selecione o cliente.');
  if (!String(dados.titulo || '').trim()) throw new Error('Informe um título para a atividade.');
  if (!dados.dataHora) throw new Error('Informe a data e hora.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ATIVIDADES_CRM);
  var novoId = Utilities.getUuid();
  var responsavelId = dados.responsavelId || usuario.id;

  aba.appendRow([
    novoId, dados.oportunidadeId || '', dados.clienteId, dados.tipo || 'Tarefa',
    dados.titulo.trim(), (dados.descricao || '').trim(), new Date(dados.dataHora),
    responsavelId, false, '', usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.ATIVIDADES_CRM);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_ATIVIDADE_CRM', dados.titulo);
  return { sucesso: true, id: novoId };
}

function concluirAtividadeCRM(token, id) {
  var usuario = exigirPermissao_(token, 'crm', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ATIVIDADES_CRM);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 9).setValue(true);
      aba.getRange(i + 1, 10).setValue(new Date());
      invalidarCacheAba_(CONFIG.ABAS.ATIVIDADES_CRM);
      registrarHistoricoCRM_(valores[i][2], valores[i][1] || '', 'AtividadeConcluida', valores[i][4], usuario.id);
      return { sucesso: true };
    }
  }
  throw new Error('Atividade não encontrada.');
}

function excluirAtividadeCRM(token, id) {
  var usuario = exigirPermissao_(token, 'crm', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ATIVIDADES_CRM);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      if (!podeGerenciarCRM_(usuario) && String(valores[i][7]) !== String(usuario.id)) {
        throw new Error('Você só pode excluir suas próprias atividades.');
      }
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.ATIVIDADES_CRM);
      return { sucesso: true };
    }
  }
  throw new Error('Atividade não encontrada.');
}

// ---------- Histórico / Notas ----------

function listarHistoricoCliente(token, clienteId) {
  exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.HISTORICO_CRM);
  var mapaUsuarios = obterMapaUsuarios_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (String(linha[1]) !== String(clienteId)) continue;
    lista.push({
      id: linha[0], clienteId: linha[1], oportunidadeId: linha[2] || '',
      tipo: linha[3], descricao: linha[4],
      autorId: linha[5], nomeAutor: mapaUsuarios[linha[5]] || '(usuário removido)',
      criadoEm: linha[6] ? Utilities.formatDate(new Date(linha[6]), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm") : ''
    });
  }
  lista.sort(function (a, b) { return new Date(b.criadoEm) - new Date(a.criadoEm); });
  return lista;
}

function adicionarNotaCRM(token, dados) {
  var usuario = exigirPermissao_(token, 'crm', 'criar');
  if (!dados || !dados.clienteId) throw new Error('Cliente não informado.');
  if (!String(dados.texto || '').trim()) throw new Error('Escreva a nota.');
  registrarHistoricoCRM_(dados.clienteId, dados.oportunidadeId || '', 'Nota', dados.texto.trim(), usuario.id);
  return { sucesso: true };
}

// ---------- Relatórios ----------

function obterRelatorioFunil(token) {
  var usuario = exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.OPORTUNIDADES);
  var mapaUsuarios = obterMapaUsuarios_();
  var verTudo = podeGerenciarCRM_(usuario);

  var porEtapa = {};
  ETAPAS_FUNIL.forEach(function (e) { porEtapa[e] = { contagem: 0, valorTotal: 0 }; });

  var motivosPerda = {};
  var porResponsavel = {};

  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (!verTudo && String(linha[7]) !== String(usuario.id)) continue;

    var etapa = linha[4];
    if (porEtapa[etapa]) {
      porEtapa[etapa].contagem++;
      porEtapa[etapa].valorTotal += Number(linha[5]) || 0;
    }

    var respId = linha[7];
    if (!porResponsavel[respId]) {
      porResponsavel[respId] = { nome: mapaUsuarios[respId] || '(usuário removido)', abertas: 0, ganhas: 0, perdidas: 0, valorGanho: 0 };
    }
    if (etapa === 'Ganho') {
      porResponsavel[respId].ganhas++;
      porResponsavel[respId].valorGanho += Number(linha[5]) || 0;
    } else if (etapa === 'Perdido') {
      porResponsavel[respId].perdidas++;
    } else {
      porResponsavel[respId].abertas++;
    }

    if (etapa === 'Perdido' && linha[10]) {
      motivosPerda[linha[10]] = (motivosPerda[linha[10]] || 0) + 1;
    }
  }

  var totalGanho = porEtapa['Ganho'].contagem;
  var totalPerdido = porEtapa['Perdido'].contagem;
  var taxaConversao = (totalGanho + totalPerdido) > 0 ? totalGanho / (totalGanho + totalPerdido) : 0;

  var listaMotivos = Object.keys(motivosPerda).map(function (m) {
    return { motivo: m, contagem: motivosPerda[m] };
  }).sort(function (a, b) { return b.contagem - a.contagem; });

  var listaResponsaveis = Object.keys(porResponsavel).map(function (id) {
    var r = porResponsavel[id];
    var totalFechadas = r.ganhas + r.perdidas;
    return {
      responsavelId: id, nome: r.nome, abertas: r.abertas, ganhas: r.ganhas, perdidas: r.perdidas,
      valorGanho: r.valorGanho, taxaConversao: totalFechadas > 0 ? r.ganhas / totalFechadas : 0
    };
  }).sort(function (a, b) { return b.valorGanho - a.valorGanho; });

  var dadosHistorico = obterDadosAba_(CONFIG.ABAS.HISTORICO_CRM);
var eventosPorOportunidade = {};
for (var h = 1; h < dadosHistorico.length; h++) {
var linhaH = dadosHistorico[h];
var oppId = linhaH[2];
if (!oppId) continue;
var etapaEntrada = null;
if (linhaH[3] === 'Criacao') {
etapaEntrada = 'Novo Lead';
} else if (linhaH[3] === 'MudancaEtapa') {
var partesDesc = String(linhaH[4]).split(' \u2192 ');
if (partesDesc.length > 1) etapaEntrada = partesDesc[1].split(' (')[0];
}
if (!etapaEntrada) continue;
if (!eventosPorOportunidade[oppId]) eventosPorOportunidade[oppId] = [];
eventosPorOportunidade[oppId].push({ etapa: etapaEntrada, data: new Date(linhaH[6]) });
}
var somaDiasPorEtapa = {};
var contagemDiasPorEtapa = {};
Object.keys(eventosPorOportunidade).forEach(function (oppId) {
var eventosOpp = eventosPorOportunidade[oppId].sort(function (a, b) { return a.data - b.data; });
for (var j = 0; j < eventosOpp.length - 1; j++) {
var diasEtapa = (eventosOpp[j + 1].data - eventosOpp[j].data) / 86400000;
if (diasEtapa < 0) continue;
somaDiasPorEtapa[eventosOpp[j].etapa] = (somaDiasPorEtapa[eventosOpp[j].etapa] || 0) + diasEtapa;
contagemDiasPorEtapa[eventosOpp[j].etapa] = (contagemDiasPorEtapa[eventosOpp[j].etapa] || 0) + 1;
}
});
var tempoMedioPorEtapa = {};
ETAPAS_FUNIL.forEach(function (e) {
tempoMedioPorEtapa[e] = contagemDiasPorEtapa[e] ? Math.round((somaDiasPorEtapa[e] / contagemDiasPorEtapa[e]) * 10) / 10 : 0;
});
return {
    porEtapa: porEtapa, etapasOrdem: ETAPAS_FUNIL, taxaConversao: taxaConversao,
    motivosPerda: listaMotivos, responsaveis: listaResponsaveis, tempoMedioPorEtapa: tempoMedioPorEtapa
  };
}
