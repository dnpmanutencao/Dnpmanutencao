/* ===================================================================
 * MÓDULO EPI / TREINAMENTOS
 * Segue os padrões reais do sistema DNP:
 *  - exigirPermissao_(token, 'epi', acao)
 *  - obterDadosAba_(CONFIG.ABAS.XXX) / invalidarCacheAba_
 *  - criarDocumentoComLetterhead_ (timbrado/logo) + exportarComoPdf_
 *  - obterOuCriarPasta_ / obterPastaPorChave_ / obterPastaFuncionario_
 * =================================================================== */

/* ---------- CRIAÇÃO DAS ABAS DO MÓDULO (rodar uma única vez via Executar) ---------- */

function inicializarModuloEpi_() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, CONFIG.ABAS.EPI_CATALOGO, [
    'ID', 'Nome', 'Norma', 'Modalidade', 'CargaHoraria', 'ConteudoProgramatico', 'ValidadeMeses', 'Ativo', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.EPI_TURMAS, [
    'ID', 'CatalogoID', 'DataInicio', 'DataFim', 'Instrutor', 'InstrutorRegistro',
    'ResponsavelTecnico', 'ResponsavelTecnicoRegistro', 'Local', 'Observacoes', 'Status', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.EPI_PARTICIPANTES, [
    'ID', 'TurmaID', 'FuncionarioID', 'Presente', 'CertificadoUrl', 'CertificadoGeradoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.EPI_ITENS, [
    'ID', 'Nome', 'CA', 'Ativo', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.EPI_ENTREGAS, [
    'ID', 'FuncionarioID', 'ItemID', 'Quantidade', 'DataEntrega', 'DataValidadeTroca', 'CriadoEm'
  ]);
  Logger.log('Módulo EPI: abas criadas/verificadas com sucesso.');
}

/* ---------- CATÁLOGO DE TREINAMENTOS ---------- */

function listarCatalogoTreinamentos(token) {
  exigirPermissao_(token, 'epi', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_CATALOGO);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: dados[i][0], nome: dados[i][1], norma: dados[i][2], modalidade: dados[i][3],
      cargaHoraria: dados[i][4], conteudoProgramatico: dados[i][5], validadeMeses: dados[i][6],
      ativo: dados[i][7]
    });
  }
  return lista;
}

function validarDadosCatalogo_(dados) {
  if (!dados || !dados.nome) throw new Error('Informe o nome do treinamento.');
  if (!dados.modalidade || ['Formação', 'Reciclagem'].indexOf(dados.modalidade) === -1) {
    throw new Error('Modalidade deve ser "Formação" ou "Reciclagem".');
  }
  if (!dados.cargaHoraria || Number(dados.cargaHoraria) <= 0) throw new Error('Informe a carga horária (em horas).');
}

function criarItemCatalogo(token, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'criar');
  validarDadosCatalogo_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_CATALOGO);
  var id = Utilities.getUuid();
  aba.appendRow([
    id, dados.nome, dados.norma || '', dados.modalidade, Number(dados.cargaHoraria),
    dados.conteudoProgramatico || '', Number(dados.validadeMeses) || 0, true, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.EPI_CATALOGO);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_CATALOGO_EPI', dados.nome);
  return { sucesso: true, id: id };
}

function editarItemCatalogo(token, id, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  validarDadosCatalogo_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_CATALOGO);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 2, 1, 7).setValues([[
        dados.nome, dados.norma || '', dados.modalidade, Number(dados.cargaHoraria),
        dados.conteudoProgramatico || '', Number(dados.validadeMeses) || 0, valores[i][7]
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.EPI_CATALOGO);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_CATALOGO_EPI', dados.nome);
      return { sucesso: true };
    }
  }
  throw new Error('Item de catálogo não encontrado.');
}

function alternarStatusItemCatalogo(token, id, ativo) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_CATALOGO);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 8).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.EPI_CATALOGO);
      registrarLog_(usuario.id, usuario.email, ativo ? 'ATIVAR_CATALOGO_EPI' : 'DESATIVAR_CATALOGO_EPI', valores[i][1]);
      return { sucesso: true };
    }
  }
  throw new Error('Item de catálogo não encontrado.');
}

/* ---------- FUNCIONÁRIOS (leitura leve, só exige permissão 'epi') ---------- */

function listarFuncionariosParaTreinamento(token) {
  exigirPermissao_(token, 'epi', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][5]) { // Ativo
      lista.push({ id: dados[i][0], nome: dados[i][1], cpf: dados[i][2] });
    }
  }
  return lista;
}

function obterFuncionarioBasico_(funcionarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) {
      return { id: dados[i][0], nome: dados[i][1], cpf: dados[i][2] };
    }
  }
  return null;
}

/* ---------- TURMAS ---------- */

function obterMapaCatalogoEpi_() {
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_CATALOGO);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    mapa[dados[i][0]] = {
      nome: dados[i][1], norma: dados[i][2], modalidade: dados[i][3],
      cargaHoraria: dados[i][4], conteudoProgramatico: dados[i][5], validadeMeses: dados[i][6]
    };
  }
  return mapa;
}

function garantirColunasTurmasEpi_() {
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_TURMAS);
  if (dados.length > 0 && dados[0].indexOf('InstrutorRegistro') !== -1) return;
  var aba = obterPlanilha_().getSheetByName(CONFIG.ABAS.EPI_TURMAS);
  if (!aba) return;
  var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
  if (cab.indexOf('InstrutorRegistro') !== -1) { invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS); return; }
  var pos = cab.indexOf('Instrutor');
  if (pos === -1) return;
  aba.insertColumnsAfter(pos + 1, 3);
  aba.getRange(1, pos + 2, 1, 3).setValues([['InstrutorRegistro', 'ResponsavelTecnico', 'ResponsavelTecnicoRegistro']]).setFontWeight('bold');
  invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS);
}

function listarTurmas(token) {
  exigirPermissao_(token, 'epi', 'ver');
  garantirColunasTurmasEpi_();
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_TURMAS);
  var mapaCatalogo = obterMapaCatalogoEpi_();
  var participantesPorTurma = contarParticipantesPorTurma_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var catalogoId = dados[i][1];
    var cat = mapaCatalogo[catalogoId] || {};
    lista.push({
      id: dados[i][0], catalogoId: catalogoId, nomeTreinamento: cat.nome || '(treinamento removido)',
      modalidade: cat.modalidade || '', cargaHoraria: cat.cargaHoraria || '',
      dataInicio: dados[i][2] ? Utilities.formatDate(new Date(dados[i][2]), 'GMT', 'yyyy-MM-dd') : '',
      dataFim: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'yyyy-MM-dd') : '',
      instrutor: dados[i][4], local: dados[i][8], observacoes: dados[i][9], status: dados[i][10],
      totalParticipantes: participantesPorTurma[dados[i][0]] || 0
    });
  }
  return lista.reverse();
}

function contarParticipantesPorTurma_() {
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var turmaId = dados[i][1];
    mapa[turmaId] = (mapa[turmaId] || 0) + 1;
  }
  return mapa;
}

function obterTurma(token, turmaId) {
  exigirPermissao_(token, 'epi', 'ver');
  garantirColunasTurmasEpi_();
  var dadosTurmas = obterDadosAba_(CONFIG.ABAS.EPI_TURMAS);
  var mapaCatalogo = obterMapaCatalogoEpi_();
  var turmaLinha = null;
  for (var i = 1; i < dadosTurmas.length; i++) {
    if (String(dadosTurmas[i][0]) === String(turmaId)) { turmaLinha = dadosTurmas[i]; break; }
  }
  if (!turmaLinha) throw new Error('Turma não encontrada.');

  var cat = mapaCatalogo[turmaLinha[1]] || {};
  var turma = {
    id: turmaLinha[0], catalogoId: turmaLinha[1], nomeTreinamento: cat.nome || '(treinamento removido)',
    norma: cat.norma || '', modalidade: cat.modalidade || '', cargaHoraria: cat.cargaHoraria || '',
    conteudoProgramatico: cat.conteudoProgramatico || '', validadeMeses: cat.validadeMeses || 0,
    dataInicio: turmaLinha[2] ? Utilities.formatDate(new Date(turmaLinha[2]), 'GMT', 'yyyy-MM-dd') : '',
    dataFim: turmaLinha[3] ? Utilities.formatDate(new Date(turmaLinha[3]), 'GMT', 'yyyy-MM-dd') : '',
    instrutor: turmaLinha[4], instrutorRegistro: turmaLinha[5],
    responsavelTecnico: turmaLinha[6], responsavelTecnicoRegistro: turmaLinha[7],
    local: turmaLinha[8], observacoes: turmaLinha[9], status: turmaLinha[10]
  };

  var dadosParticipantes = obterDadosAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
  var participantes = [];
  for (var p = 1; p < dadosParticipantes.length; p++) {
    if (String(dadosParticipantes[p][1]) === String(turmaId)) {
      var func = obterFuncionarioBasico_(dadosParticipantes[p][2]);
      participantes.push({
        id: dadosParticipantes[p][0], funcionarioId: dadosParticipantes[p][2],
        nome: func ? func.nome : '(funcionário removido)', cpf: func ? func.cpf : '',
        presente: dadosParticipantes[p][3], certificadoUrl: dadosParticipantes[p][4] || ''
      });
    }
  }
  turma.participantes = participantes;
  return turma;
}

function validarDadosTurma_(dados) {
  if (!dados || !dados.catalogoId) throw new Error('Selecione o treinamento do catálogo.');
  if (!dados.dataInicio) throw new Error('Informe a data de início.');
}

function criarTurma(token, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'criar');
  garantirColunasTurmasEpi_();
  validarDadosTurma_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_TURMAS);
  var id = Utilities.getUuid();
  aba.appendRow([
    id, dados.catalogoId, new Date(dados.dataInicio + 'T00:00:00'),
    dados.dataFim ? new Date(dados.dataFim + 'T00:00:00') : '', dados.instrutor || '',
    dados.instrutorRegistro || '', dados.responsavelTecnico || '', dados.responsavelTecnicoRegistro || '',
    dados.local || '', dados.observacoes || '', 'Agendada', new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS);

  var abaPart = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var idsIniciais = dados.funcionarioIds || [];
  idsIniciais.forEach(function (funcionarioId) {
    abaPart.appendRow([Utilities.getUuid(), id, funcionarioId, false, '', '']);
  });
  invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);

  registrarLog_(usuario.id, usuario.email, 'CRIAR_TURMA_EPI', id);
  return { sucesso: true, id: id };
}

function editarTurma(token, id, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  garantirColunasTurmasEpi_();
  validarDadosTurma_(dados);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_TURMAS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 2, 1, 9).setValues([[
        dados.catalogoId, new Date(dados.dataInicio + 'T00:00:00'),
        dados.dataFim ? new Date(dados.dataFim + 'T00:00:00') : '', dados.instrutor || '',
        dados.instrutorRegistro || '', dados.responsavelTecnico || '', dados.responsavelTecnicoRegistro || '',
        dados.local || '', dados.observacoes || ''
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_TURMA_EPI', id);
      return { sucesso: true };
    }
  }
  throw new Error('Turma não encontrada.');
}

function excluirTurma(token, id) {
  var usuario = exigirPermissao_(token, 'epi', 'excluir');
  garantirColunasTurmasEpi_();
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_TURMAS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS);
      break;
    }
  }
  var abaPart = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var valoresPart = abaPart.getDataRange().getValues();
  for (var p = valoresPart.length - 1; p >= 1; p--) {
    if (String(valoresPart[p][1]) === String(id)) abaPart.deleteRow(p + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
  registrarLog_(usuario.id, usuario.email, 'EXCLUIR_TURMA_EPI', id);
  return { sucesso: true };
}

function adicionarParticipante(token, turmaId, funcionarioId) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var planilha = obterPlanilha_();
  var abaPart = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var valoresPart = abaPart.getDataRange().getValues();
  for (var p = 1; p < valoresPart.length; p++) {
    if (String(valoresPart[p][1]) === String(turmaId) && String(valoresPart[p][2]) === String(funcionarioId)) {
      throw new Error('Funcionário já está nesta turma.');
    }
  }
  var id = Utilities.getUuid();
  abaPart.appendRow([id, turmaId, funcionarioId, false, '', '']);
  invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
  registrarLog_(usuario.id, usuario.email, 'ADICIONAR_PARTICIPANTE_EPI', funcionarioId);
  return { sucesso: true, id: id };
}

function removerParticipante(token, participanteId) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(participanteId)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
      registrarLog_(usuario.id, usuario.email, 'REMOVER_PARTICIPANTE_EPI', participanteId);
      return { sucesso: true };
    }
  }
  throw new Error('Participante não encontrado.');
}

function marcarPresenca(token, participanteId, presente) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(participanteId)) {
      aba.getRange(i + 1, 4).setValue(!!presente);
      invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
      registrarLog_(usuario.id, usuario.email, 'MARCAR_PRESENCA_EPI', participanteId);
      return { sucesso: true };
    }
  }
  throw new Error('Participante não encontrado.');
}

/* ---------- PASTAS NO DRIVE ---------- */

function obterPastaEpi_() {
  var pastaRH = obterPastaPorChave_('PASTA_RH_ID');
  return obterOuCriarPasta_('EPI - Treinamentos', pastaRH);
}

function obterPastaTurmaEpi_(nomeTurma) {
  return obterOuCriarPasta_(nomeTurma, obterPastaEpi_());
}

/* ---------- LISTA DE PRESENÇA (PDF) ---------- */

function gerarListaPresencaPdf(token, turmaId) {
  var usuario = exigirPermissao_(token, 'epi', 'ver');
  var turma = obterTurma(token, turmaId);
  var empresa = obterConfigEmpresa(token);

  var nomeArquivo = 'Lista de Presenca - ' + turma.nomeTreinamento + ' - ' + turma.dataInicio;
  var doc = criarDocumentoComLetterhead_('tmp-lista-presenca-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'LISTA DE PRESENÇA');
  subtituloDocumento_(body, turma.nomeTreinamento + ' (' + turma.modalidade + ')' +
    (turma.norma ? ' — ' + turma.norma : ''));

  var pInfo = body.appendParagraph(
    'Data: ' + formatarDataBr_(turma.dataInicio) + (turma.dataFim && turma.dataFim !== turma.dataInicio ? ' a ' + formatarDataBr_(turma.dataFim) : '') +
    '   |   Carga horária: ' + turma.cargaHoraria + 'h' +
    '   |   Instrutor: ' + (turma.instrutor || '—') +
    '   |   Local: ' + (turma.local || '—')
  );
  pInfo.setSpacingAfter(14);
  pInfo.editAsText().setFontSize(10);

  var linhas = [['Nome', 'CPF', 'Assinatura']];
  turma.participantes.forEach(function (p) {
    linhas.push([p.nome, p.cpf || '', '']);
  });
  var tabela = body.appendTable(linhas);
  tabela.setColumnWidth(0, 220);
  tabela.setColumnWidth(1, 110);
  compactarTabela_(tabela);
  formatarCabecalhoTabela_(tabela);
  for (var r = 1; r < tabela.getNumRows(); r++) {
    tabela.getRow(r).getCell(2).setMinimumHeight(28);
  }

  doc.saveAndClose();
  var pastaDestino = obterPastaTurmaEpi_(turma.nomeTreinamento + ' - ' + turma.dataInicio);
  var pdf = exportarComoPdf_(doc.getId(), nomeArquivo, pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);

  registrarLog_(usuario.id, usuario.email, 'GERAR_LISTA_PRESENCA_EPI', turmaId);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

/* ---------- CERTIFICADOS (PDF por participante, paisagem, frente e verso) ---------- */

// Divide o conteúdo programático em duas colunas equilibradas pelo número de
// caracteres, cortando apenas entre tópicos (separados por ";") para não partir
// frases ao meio.
function dividirConteudoEmColunas_(texto) {
  if (!texto) return [[], []];
  var topicos = String(texto).split(';')
    .map(function (x) { return x.trim().replace(/\.+$/, '').trim(); })
    .filter(function (x) { return x; });
  if (topicos.length <= 1) return [topicos, []];
  var total = 0;
  topicos.forEach(function (x) { total += x.length; });
  var colunaA = [], colunaB = [], acumulado = 0;
  topicos.forEach(function (x) {
    if (acumulado < total / 2) colunaA.push(x); else colunaB.push(x);
    acumulado += x.length;
  });
  if (colunaB.length === 0 && colunaA.length > 1) colunaB.push(colunaA.pop());
  return [colunaA, colunaB];
}

// Timbrado do template é em retrato: cabeçalho e rodapé são tabelas de 1 coluna com a
// largura útil do retrato. Ao virar paisagem, estica essas tabelas para a nova largura útil.
function ajustarTimbradoPaisagemEpi_(doc, larguraUtil) {
  try {
    [doc.getHeader(), doc.getFooter()].forEach(function (secao) {
      if (!secao) return;
      for (var i = 0; i < secao.getNumChildren(); i++) {
        var filho = secao.getChild(i);
        if (filho.getType() === DocumentApp.ElementType.TABLE) {
          var tab = filho.asTable();
          if (tab.getRow(0).getNumCells() === 1) tab.setColumnWidth(0, larguraUtil);
        }
      }
    });
  } catch (e) {
    Logger.log('Não foi possível ajustar o timbrado ao modo paisagem: ' + e.message);
  }
}

// Marca d'água (PNG com transparência, ver EpiWatermark.gs) "colada" sobre o parágrafo
// informado, esticada para cobrir a área útil da página. Usa PositionedLayout.ABOVE_TEXT
// porque o Apps Script não tem um modo "atrás do texto" — por isso a imagem precisa ser
// bem clara/translúcida para não atrapalhar a leitura do que fica por baixo.
// Autocontida: se a inserção falhar por qualquer motivo, não derruba a geração do PDF.
function inserirMarcaDaguaEpi_(paragrafo, largura, altura) {
  try {
    var imagem = paragrafo.addPositionedImage(obterBlobMarcaDaguaEpi_());
    imagem.setLayout(DocumentApp.PositionedLayout.ABOVE_TEXT);
    imagem.setLeftOffset(0).setTopOffset(0);
    imagem.setWidth(largura).setHeight(altura);
  } catch (e) {
    Logger.log('Não foi possível inserir a marca d\'água no certificado: ' + e.message);
  }
}

/* ---------- INSTRUTORES / RESPONSÁVEIS — cadastro com imagem de assinatura ---------- */

var EPI_ABA_INSTRUTORES_ = 'EpiInstrutores';

function garantirAbaInstrutoresEpi_() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(EPI_ABA_INSTRUTORES_);
  if (!aba) {
    criarAba_(planilha, EPI_ABA_INSTRUTORES_, [
      'ID', 'Nome', 'Registro', 'Funcao', 'AssinaturaArquivoID', 'Ativo', 'CriadoEm', 'CPF'
    ]);
    invalidarCacheAba_(EPI_ABA_INSTRUTORES_);
    return;
  }
  // Abas criadas antes do campo CPF: acrescenta a coluna 8 (CPF) sem mexer nas demais.
  var cabecalho = aba.getRange(1, 1, 1, Math.max(aba.getLastColumn(), 1)).getValues()[0];
  if (cabecalho.indexOf('CPF') < 0) {
    if (aba.getMaxColumns() < 8) aba.insertColumnsAfter(aba.getMaxColumns(), 8 - aba.getMaxColumns());
    aba.getRange(1, 8).setValue('CPF');
    try { aba.getRange(1, 7).copyTo(aba.getRange(1, 8), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); } catch (eFmt) { /* só formatação */ }
    invalidarCacheAba_(EPI_ABA_INSTRUTORES_);
  }
}

// Valida e formata CPF (000.000.000-00). Vazio é aceito (campo opcional).
function formatarCpfEpi_(texto) {
  var d = String(texto || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) throw new Error('CPF inválido. Informe os 11 dígitos.');
  for (var t = 9; t <= 10; t++) {
    var soma = 0;
    for (var k = 0; k < t; k++) soma += parseInt(d.charAt(k), 10) * (t + 1 - k);
    var dv = (soma * 10) % 11;
    if (dv === 10) dv = 0;
    if (dv !== parseInt(d.charAt(t), 10)) throw new Error('CPF inválido. Confira os números digitados.');
  }
  return d.substring(0, 3) + '.' + d.substring(3, 6) + '.' + d.substring(6, 9) + '-' + d.substring(9);
}

// CPF cadastrado para o nome (usado no certificado). Nunca derruba a geração do PDF.
function obterCpfAssinanteEpi_(nome) {
  try {
    if (!nome) return '';
    garantirAbaInstrutoresEpi_();
    var dados = obterDadosAba_(EPI_ABA_INSTRUTORES_);
    var alvo = normalizarNomeEpi_(nome);
    for (var i = 1; i < dados.length; i++) {
      if (normalizarNomeEpi_(dados[i][1]) === alvo) return String(dados[i][7] || '');
    }
  } catch (e) {
    Logger.log('Não foi possível obter o CPF de "' + nome + '": ' + e.message);
  }
  return '';
}

function normalizarNomeEpi_(texto) {
  return String(texto || '').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}

function listarInstrutoresEpi(token) {
  exigirPermissao_(token, 'epi', 'ver');
  garantirAbaInstrutoresEpi_();
  var dados = obterDadosAba_(EPI_ABA_INSTRUTORES_);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][0]) continue;
    lista.push({
      id: String(dados[i][0]), nome: String(dados[i][1] || ''), registro: String(dados[i][2] || ''),
      funcao: String(dados[i][3] || ''), cpf: String(dados[i][7] || ''), temAssinatura: !!dados[i][4], ativo: dados[i][5] !== false
    });
  }
  return lista;
}

// Devolve a imagem da assinatura como data URI (para pré-visualizar no formulário).
function obterAssinaturaEpi(token, id) {
  exigirPermissao_(token, 'epi', 'ver');
  garantirAbaInstrutoresEpi_();
  var dados = obterDadosAba_(EPI_ABA_INSTRUTORES_);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(id)) {
      if (!dados[i][4]) return null;
      try {
        var blob = DriveApp.getFileById(String(dados[i][4])).getBlob();
        return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

// dados: { nome, registro, funcao, cpf, assinatura (data URI PNG/JPG ou vazio), removerAssinatura (bool) }
function salvarInstrutorEpi(token, id, dados) {
  var usuario = exigirPermissao_(token, 'epi', id ? 'editar' : 'criar');
  garantirAbaInstrutoresEpi_();
  var nome = String((dados && dados.nome) || '').trim();
  if (!nome) throw new Error('Informe o nome.');
  var cpf = formatarCpfEpi_(dados.cpf);

  var aba = obterPlanilha_().getSheetByName(EPI_ABA_INSTRUTORES_);
  var valores = aba.getDataRange().getValues();
  var linha = -1;
  for (var i = 1; i < valores.length; i++) {
    if (id && String(valores[i][0]) === String(id)) linha = i + 1;
    if (String(valores[i][0]) !== String(id || '') && normalizarNomeEpi_(valores[i][1]) === normalizarNomeEpi_(nome)) {
      throw new Error('Já existe um cadastro com esse nome.');
    }
  }
  if (id && linha < 0) throw new Error('Cadastro não encontrado.');

  var idFinal = id || Utilities.getUuid();
  var arquivoId = linha > 0 ? String(valores[linha - 1][4] || '') : '';

  if (dados.removerAssinatura && arquivoId) {
    try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e1) { /* já removido */ }
    arquivoId = '';
  }
  if (dados.assinatura) {
    var partes = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(String(dados.assinatura));
    if (!partes) throw new Error('Imagem inválida. Use um arquivo PNG ou JPG.');
    if (partes[2].length > 4000000) throw new Error('Imagem muito grande. Use uma imagem menor que 3 MB.');
    var extensao = partes[1] === 'image/png' ? '.png' : '.jpg';
    var blob = Utilities.newBlob(Utilities.base64Decode(partes[2]), partes[1], 'assinatura-' + idFinal + extensao);
    var pasta = obterOuCriarPasta_('Assinaturas', obterPastaEpi_());
    var arquivo = pasta.createFile(blob);
    if (arquivoId) {
      try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e2) { /* ignora */ }
    }
    arquivoId = arquivo.getId();
  }

  var registro = String(dados.registro || '').trim();
  var funcao = String(dados.funcao || '').trim();
  if (linha > 0) {
    aba.getRange(linha, 2, 1, 4).setValues([[nome, registro, funcao, arquivoId]]);
    aba.getRange(linha, 8).setNumberFormat('@').setValue(cpf);
  } else {
    aba.appendRow([idFinal, nome, registro, funcao, arquivoId, true, new Date(), cpf]);
  }
  invalidarCacheAba_(EPI_ABA_INSTRUTORES_);
  registrarLog_(usuario.id, usuario.email, id ? 'EDITAR_INSTRUTOR_EPI' : 'CRIAR_INSTRUTOR_EPI', nome);
  return { sucesso: true, id: idFinal };
}

function alternarStatusInstrutorEpi(token, id, ativo) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  garantirAbaInstrutoresEpi_();
  var aba = obterPlanilha_().getSheetByName(EPI_ABA_INSTRUTORES_);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 6).setValue(!!ativo);
      invalidarCacheAba_(EPI_ABA_INSTRUTORES_);
      registrarLog_(usuario.id, usuario.email, ativo ? 'ATIVAR_INSTRUTOR_EPI' : 'DESATIVAR_INSTRUTOR_EPI', valores[i][1]);
      return { sucesso: true };
    }
  }
  throw new Error('Cadastro não encontrado.');
}

/* ---------- ASSINATURA DO FUNCIONÁRIO (treinando) ---------- */

var EPI_ABA_ASSIN_FUNC_ = 'EpiAssinaturasFuncionarios';

function garantirAbaAssinaturasFuncionariosEpi_() {
  var planilha = obterPlanilha_();
  if (planilha.getSheetByName(EPI_ABA_ASSIN_FUNC_)) return;
  criarAba_(planilha, EPI_ABA_ASSIN_FUNC_, ['FuncionarioID', 'Nome', 'AssinaturaArquivoID', 'AtualizadoEm']);
  invalidarCacheAba_(EPI_ABA_ASSIN_FUNC_);
}

// IDs dos funcionários que já têm imagem de assinatura salva.
function listarAssinaturasFuncionariosEpi(token) {
  exigirPermissao_(token, 'epi', 'ver');
  garantirAbaAssinaturasFuncionariosEpi_();
  var dados = obterDadosAba_(EPI_ABA_ASSIN_FUNC_);
  var ids = [];
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0] && dados[i][2]) ids.push(String(dados[i][0]));
  }
  return ids;
}

function obterAssinaturaFuncionarioEpi(token, funcionarioId) {
  exigirPermissao_(token, 'epi', 'ver');
  var blob = obterBlobAssinaturaFuncionarioEpi_(funcionarioId);
  if (!blob) return null;
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// dados: { assinatura (data URI PNG/JPG ou vazio), removerAssinatura (bool) }
function salvarAssinaturaFuncionarioEpi(token, funcionarioId, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  garantirAbaAssinaturasFuncionariosEpi_();
  var func = obterFuncionarioBasico_(funcionarioId);
  if (!func) throw new Error('Funcionário não encontrado.');

  var aba = obterPlanilha_().getSheetByName(EPI_ABA_ASSIN_FUNC_);
  var valores = aba.getDataRange().getValues();
  var linha = -1;
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(funcionarioId)) { linha = i + 1; break; }
  }
  var arquivoId = linha > 0 ? String(valores[linha - 1][2] || '') : '';

  if (dados.removerAssinatura && arquivoId) {
    try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e1) { /* já removido */ }
    arquivoId = '';
  }
  if (dados.assinatura) {
    var partes = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(String(dados.assinatura));
    if (!partes) throw new Error('Imagem inválida. Use um arquivo PNG ou JPG.');
    if (partes[2].length > 4000000) throw new Error('Imagem muito grande. Use uma imagem menor que 3 MB.');
    var extensao = partes[1] === 'image/png' ? '.png' : '.jpg';
    var blob = Utilities.newBlob(Utilities.base64Decode(partes[2]), partes[1], 'assinatura-func-' + funcionarioId + extensao);
    var pasta = obterOuCriarPasta_('Assinaturas Funcionários', obterPastaEpi_());
    var arquivo = pasta.createFile(blob);
    if (arquivoId) {
      try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e2) { /* ignora */ }
    }
    arquivoId = arquivo.getId();
  }

  if (linha > 0) {
    aba.getRange(linha, 2, 1, 3).setValues([[func.nome, arquivoId, new Date()]]);
  } else {
    aba.appendRow([String(funcionarioId), func.nome, arquivoId, new Date()]);
  }
  invalidarCacheAba_(EPI_ABA_ASSIN_FUNC_);
  registrarLog_(usuario.id, usuario.email, 'SALVAR_ASSINATURA_FUNCIONARIO_EPI', func.nome);
  return { sucesso: true };
}

function obterBlobAssinaturaFuncionarioEpi_(funcionarioId) {
  try {
    if (!funcionarioId) return null;
    garantirAbaAssinaturasFuncionariosEpi_();
    var dados = obterDadosAba_(EPI_ABA_ASSIN_FUNC_);
    for (var i = 1; i < dados.length; i++) {
      if (String(dados[i][0]) === String(funcionarioId) && dados[i][2]) {
        return DriveApp.getFileById(String(dados[i][2])).getBlob();
      }
    }
  } catch (e) {
    Logger.log('Não foi possível obter a assinatura do funcionário: ' + e.message);
  }
  return null;
}

// Imagem da assinatura pelo nome (usada no certificado). Nunca derruba a geração do PDF.
function obterBlobAssinaturaEpi_(nome) {
  try {
    if (!nome) return null;
    garantirAbaInstrutoresEpi_();
    var dados = obterDadosAba_(EPI_ABA_INSTRUTORES_);
    var alvo = normalizarNomeEpi_(nome);
    for (var i = 1; i < dados.length; i++) {
      if (dados[i][4] && normalizarNomeEpi_(dados[i][1]) === alvo) {
        return DriveApp.getFileById(String(dados[i][4])).getBlob();
      }
    }
  } catch (e) {
    Logger.log('Não foi possível obter a assinatura de "' + nome + '": ' + e.message);
  }
  return null;
}

// Insere a imagem centralizada no parágrafo da célula, limitada a 170 x 46 pt.
// Assinaturas cadastradas "com linha" (nome do arquivo contém "linha") já trazem o traço desenhado na própria imagem,
// com a assinatura apoiada nele; nesse caso a imagem é ajustada à largura do traço e a linha de sublinhado é esvaziada.
function assinaturaComLinhaEpi_(blob) {
  try { return !!blob && /linha/i.test(String(blob.getName() || '')); } catch (e) { return false; }
}

function esvaziarTracoAssinaturaEpi_(celulaTraco) {
  try {
    celulaTraco.setText('');
    celulaTraco.editAsText().setFontSize(1);
    for (var k = 0; k < celulaTraco.getNumChildren(); k++) {
      var filho = celulaTraco.getChild(k);
      if (filho.getType() === DocumentApp.ElementType.PARAGRAPH) filho.asParagraph().setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1);
    }
  } catch (e) { Logger.log('Não foi possível esvaziar o traço: ' + e.message); }
}

// Insere a imagem centralizada no parágrafo da célula. Sem linha embutida: limitada a 170 x 46 pt.
// Com linha embutida: largura fixa (larguraComLinha) e altura proporcional.
function inserirAssinaturaEpi_(celula, blob, larguraComLinha) {
  try {
    var paragrafo = celula.getChild(0).asParagraph();
    var imagem = paragrafo.appendInlineImage(blob);
    var largura = imagem.getWidth(), altura = imagem.getHeight();
    var fator = (assinaturaComLinhaEpi_(blob) && larguraComLinha) ? (larguraComLinha / largura) : Math.min(170 / largura, 46 / altura);
    imagem.setWidth(Math.round(largura * fator)).setHeight(Math.round(altura * fator));
    return true;
  } catch (e) {
    Logger.log('Não foi possível inserir a assinatura no certificado: ' + e.message);
    return false;
  }
}

// Aproxima a imagem da assinatura da linha: zera as folgas de célula e de parágrafo, para que
// a assinatura "assente" sobre o traço e o bloco todo caiba na página da frente.
// A linha 1 (traço) usa fonte pequena: o traço fica mais perto da imagem, sem cortar o sublinhado.
function compactarTabelaAssinaturaEpi_(tabela, tamanhoTraco) {
  try {
    for (var r = 0; r < tabela.getNumRows(); r++) {
      var linha = tabela.getRow(r);
      for (var c = 0; c < linha.getNumCells(); c++) {
        var cel = linha.getCell(c);
        cel.setPaddingTop(r === 2 ? 3 : 0).setPaddingBottom(0);
        // Linha 0 (imagem): fonte mínima no parágrafo e imagem alinhada ao fundo da célula, para a
        // assinatura "assentar" na linha sem a folga que a fonte padrão deixa abaixo da imagem.
        if (r === 0) {
          try { cel.setVerticalAlignment(DocumentApp.VerticalAlignment.BOTTOM); } catch (eVa) { Logger.log('Alinhamento vertical: ' + eVa.message); }
          try { cel.editAsText().setFontSize(1); } catch (eF0) { Logger.log('Fonte da linha da assinatura: ' + eF0.message); }
        }
        // Linha 1 (traço): caracteres "─" (fio fino no meio da altura da linha) com espaçamento reduzido.
        if (r === 1) {
          cel.setText(new Array(Math.round(tamanhoTraco / 2) + 1).join('\u2500'));
          cel.editAsText().setFontSize(6).setForegroundColor('#6B6B6B');
        }
        for (var k = 0; k < cel.getNumChildren(); k++) {
          var filho = cel.getChild(k);
          if (filho.getType() === DocumentApp.ElementType.PARAGRAPH) {
            var par = filho.asParagraph().setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(r === 1 ? 0.5 : 1);
            if (r === 1) par.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
          }
        }
      }
    }
  } catch (e) {
    Logger.log('Não foi possível compactar a tabela de assinatura: ' + e.message);
  }
}

function gerarCertificadoParticipante_(turma, participante, empresa, pastaDestino) {
  var nomeArquivo = participante.nome + ' - Certificado ' + turma.nomeTreinamento + ' (' + turma.modalidade + ')';
  var doc = criarDocumentoComLetterhead_('tmp-certificado-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  // Certificado em paisagem: inverte a largura/altura herdadas do template (que
  // normalmente vem em retrato, A4 ou Carta — a troca funciona para qualquer um dos dois).
  var larguraOriginal = body.getPageWidth();
  var alturaOriginal = body.getPageHeight();
  body.setPageWidth(alturaOriginal).setPageHeight(larguraOriginal);
  var larguraUtil = body.getPageWidth() - body.getMarginLeft() - body.getMarginRight();
  var alturaUtil = body.getPageHeight() - body.getMarginTop() - body.getMarginBottom();
  ajustarTimbradoPaisagemEpi_(doc, larguraUtil);

  // Número de identificação do certificado (rastreabilidade) — AAAAMM + 8 primeiros
  // caracteres do ID do participante na turma, sem exigir nova coluna na planilha.
  var numeroCertificado = Utilities.formatDate(new Date(), 'GMT-3', 'yyyyMM') + '-' +
    String(participante.id).replace(/-/g, '').substring(0, 8).toUpperCase();

  /* ----- FRENTE: dados do certificado ----- */

  var pTituloFrente = tituloDocumento_(body, 'CERTIFICADO');
  pTituloFrente.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  inserirMarcaDaguaEpi_(pTituloFrente, larguraUtil, alturaUtil);
  subtituloDocumento_(body, 'Treinamento de Segurança do Trabalho   —   Nº ' + numeroCertificado)
    .setAlignment(DocumentApp.HorizontalAlignment.CENTER);

  var texto = 'Certificamos que ' + participante.nome.toUpperCase() +
    (participante.cpf ? ', CPF ' + participante.cpf : '') +
    ', participou e foi considerado(a) apto(a) no treinamento de ' + turma.nomeTreinamento.toUpperCase() +
    ' — ' + turma.modalidade.toUpperCase() +
    (turma.norma ? ', em conformidade com a ' + turma.norma : '') +
    ', realizado em ' + formatarDataBr_(turma.dataInicio) +
    (turma.dataFim && turma.dataFim !== turma.dataInicio ? ' a ' + formatarDataBr_(turma.dataFim) : '') +
    ', com carga horária de ' + turma.cargaHoraria + ' horas (teóricas e práticas). O conteúdo programático consta no verso deste certificado.';
  var pTexto = body.appendParagraph(texto);
  pTexto.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pTexto.setSpacingBefore(14).setSpacingAfter(20);
  pTexto.editAsText().setFontSize(12);

  var validade = '';
  if (turma.validadeMeses) {
    var dataBase = new Date(turma.dataFim || turma.dataInicio);
    var dataValidade = new Date(dataBase);
    dataValidade.setMonth(dataValidade.getMonth() + Number(turma.validadeMeses));
    validade = Utilities.formatDate(dataValidade, 'GMT', 'dd/MM/yyyy');
  }

  var pRodape = body.appendParagraph(
    'Local: ' + (turma.local || '—') + '   |   Carga horária: ' + turma.cargaHoraria + 'h' +
    (validade ? '   |   Validade: ' + validade : '   |   Validade: conforme critério do empregador') +
    '   |   Emitido em ' + Utilities.formatDate(new Date(), 'GMT-3', 'dd/MM/yyyy')
  );
  pRodape.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pRodape.setSpacingBefore(10);
  pRodape.editAsText().setFontSize(9).setForegroundColor('#6B6B6B');

  // Assinaturas: linha 1 = traço; linha 2 = nome de quem assina, já com o número de
  // registro no conselho/órgão de classe entre parênteses; linha 3 = função de cada um.
  // Instrutor e Responsável Técnico podem ser definidos por turma (campos abaixo); se a
  // turma não informar, o Responsável Técnico cai para o cadastro de Configurações da
  // Empresa (nome/cargo/CREA).
  var nomeInstrutor = turma.instrutor || '';
  var cpfInstrutor = obterCpfAssinanteEpi_(nomeInstrutor);
  var linhaInstrutor = nomeInstrutor
    ? nomeInstrutor + (turma.instrutorRegistro ? ' (' + turma.instrutorRegistro + ')' : '')
    : '_________________________________';

  var nomeResponsavel = turma.responsavelTecnico || empresa.responsavelNome || '';
  var registroResponsavel = turma.responsavelTecnico
    ? (turma.responsavelTecnicoRegistro || '') // responsável definido na turma: só usa o registro informado nela
    : (empresa.crea ? 'CREA ' + empresa.crea : ''); // caiu para o responsável da Empresa: usa o CREA cadastrado lá
  var cpfResponsavel = obterCpfAssinanteEpi_(nomeResponsavel);
  var linhaResponsavel = nomeResponsavel
    ? nomeResponsavel + (registroResponsavel ? ' (' + registroResponsavel + ')' : '')
    : '_________________________________';
  var captionResponsavel = 'Responsável Técnico';

  // Imagens de assinatura salvas no cadastro de Instrutores / Assinaturas (aba do módulo EPI).
  // A busca é feita pelo nome digitado na turma; sem cadastro/imagem, a linha fica para assinar à caneta.
  var blobAssinaturaInstrutor = obterBlobAssinaturaEpi_(nomeInstrutor);
  var blobAssinaturaResponsavel = obterBlobAssinaturaEpi_(nomeResponsavel);

  var tabelaAssinatura = body.appendTable([
    ['', ''],
    ['_______________________________', '_______________________________'],
    [linhaInstrutor, linhaResponsavel],
    ['Instrutor Responsável', captionResponsavel]
  ]);
  tabelaAssinatura.setBorderWidth(0);
  tabelaAssinatura.setColumnWidth(0, larguraUtil / 2);
  tabelaAssinatura.setColumnWidth(1, larguraUtil / 2);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);
  compactarTabelaAssinaturaEpi_(tabelaAssinatura, 62);
  var blobsAssinatura = [blobAssinaturaInstrutor, blobAssinaturaResponsavel];
  for (var colImg = 0; colImg < 2; colImg++) {
    var celulaImg = tabelaAssinatura.getRow(0).getCell(colImg);
    var inseriu = blobsAssinatura[colImg] ? inserirAssinaturaEpi_(celulaImg, blobsAssinatura[colImg], 250) : false;
    if (inseriu && assinaturaComLinhaEpi_(blobsAssinatura[colImg])) esvaziarTracoAssinaturaEpi_(tabelaAssinatura.getRow(1).getCell(colImg));
    if (!inseriu) {
      // sem imagem: linha praticamente sem altura (assinatura à caneta como antes)
      try { celulaImg.getChild(0).asParagraph().setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(0.1); } catch (e3) { /* ignora */ }
    }
  }
  // CPF do instrutor / responsável técnico em linha própria, logo abaixo do nome e registro.
  var cpfsAssinantes = [nomeInstrutor ? cpfInstrutor : '', nomeResponsavel ? cpfResponsavel : ''];
  for (var colCpf = 0; colCpf < 2; colCpf++) {
    if (!cpfsAssinantes[colCpf]) continue;
    try {
      tabelaAssinatura.getRow(2).getCell(colCpf).appendParagraph('CPF ' + cpfsAssinantes[colCpf])
        .setAlignment(DocumentApp.HorizontalAlignment.CENTER).setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1);
    } catch (eCpf) { Logger.log('Não foi possível inserir o CPF do assinante: ' + eCpf.message); }
  }
  for (var linhaAss = 2; linhaAss <= 3; linhaAss++) {
    for (var colAss = 0; colAss < 2; colAss++) {
      tabelaAssinatura.getRow(linhaAss).getCell(colAss).editAsText()
        .setFontSize(linhaAss === 2 ? 10 : 9)
        .setForegroundColor(linhaAss === 2 ? '#0B1A2E' : '#6B6B6B');
    }
  }

  // Assinatura do treinando (instruído): nome, CPF e linha para assinatura — o aluno
  // também assina reconhecendo a participação e o conteúdo ministrado.
  var pEspacoTreinando = body.appendParagraph('');
  pEspacoTreinando.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pEspacoTreinando.setSpacingBefore(4).setSpacingAfter(0);
  try { pEspacoTreinando.setLineSpacing(0.6); } catch (eEsp) { /* ignora */ }

  var linhaTreinando = participante.nome.toUpperCase() +
    (participante.cpf ? ' — CPF ' + participante.cpf : '');
  // Imagem da assinatura do funcionário, se cadastrada (aba Instrutores / Assinaturas).
  var blobAssinaturaTreinando = obterBlobAssinaturaFuncionarioEpi_(participante.funcionarioId);
  var tabelaTreinando = body.appendTable([
    [''],
    ['_______________________________________________________'],
    [linhaTreinando],
    ['Assinatura do Treinando']
  ]);
  tabelaTreinando.setBorderWidth(0);
  tabelaTreinando.setColumnWidth(0, larguraUtil);
  alinharColunas_(tabelaTreinando, [DocumentApp.HorizontalAlignment.CENTER]);
  compactarTabelaAssinaturaEpi_(tabelaTreinando, 110);
  var celulaImgTr = tabelaTreinando.getRow(0).getCell(0);
  var inseriuTr = blobAssinaturaTreinando ? inserirAssinaturaEpi_(celulaImgTr, blobAssinaturaTreinando, 330) : false;
  if (inseriuTr && assinaturaComLinhaEpi_(blobAssinaturaTreinando)) esvaziarTracoAssinaturaEpi_(tabelaTreinando.getRow(1).getCell(0));
  if (!inseriuTr) {
    try { celulaImgTr.getChild(0).asParagraph().setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(0.1); } catch (e4) { /* ignora */ }
  }
  for (var linhaTr = 2; linhaTr <= 3; linhaTr++) {
    tabelaTreinando.getRow(linhaTr).getCell(0).editAsText()
      .setFontSize(linhaTr === 2 ? 10 : 9)
      .setForegroundColor(linhaTr === 2 ? '#0B1A2E' : '#6B6B6B');
  }

  /* ----- VERSO: conteúdo programático em duas colunas ----- */

  body.appendPageBreak();
  var pTituloVerso = tituloDocumento_(body, 'CONTEÚDO PROGRAMÁTICO');
  pTituloVerso.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  inserirMarcaDaguaEpi_(pTituloVerso, larguraUtil, alturaUtil);
  subtituloDocumento_(body, turma.nomeTreinamento + ' — ' + turma.modalidade +
    (turma.norma ? '   |   ' + turma.norma : '') +
    '   |   ' + turma.cargaHoraria + 'h   |   Nº ' + numeroCertificado)
    .setAlignment(DocumentApp.HorizontalAlignment.CENTER);

  if (turma.conteudoProgramatico) {
    var colunas = dividirConteudoEmColunas_(turma.conteudoProgramatico);
    var tabelaConteudo = body.appendTable([['', '']]);
    tabelaConteudo.setBorderWidth(0);
    tabelaConteudo.setColumnWidth(0, larguraUtil / 2);
    tabelaConteudo.setColumnWidth(1, larguraUtil / 2);
    for (var cCol = 0; cCol < 2; cCol++) {
      var celulaConteudo = tabelaConteudo.getCell(0, cCol);
      var topicosColuna = colunas[cCol];
      celulaConteudo.setPaddingRight(cCol === 0 ? 22 : 0).setPaddingLeft(cCol === 1 ? 22 : 0);
      celulaConteudo.setText(topicosColuna.length ? '• ' + topicosColuna[0] : '');
      for (var kTop = 1; kTop < topicosColuna.length; kTop++) {
        celulaConteudo.appendParagraph('• ' + topicosColuna[kTop]);
      }
      celulaConteudo.editAsText().setFontSize(11);
      for (var pTop = 0; pTop < celulaConteudo.getNumChildren(); pTop++) {
        var parTop = celulaConteudo.getChild(pTop).asParagraph();
        parTop.setIndentStart(12).setIndentFirstLine(0).setSpacingBefore(0).setSpacingAfter(5);
      }
    }
  } else {
    var pSemConteudo = body.appendParagraph('Conteúdo programático não cadastrado para este treinamento.');
    pSemConteudo.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    pSemConteudo.setSpacingBefore(10);
    pSemConteudo.editAsText().setFontSize(10).setForegroundColor('#6B6B6B');
  }

  doc.saveAndClose();
  var pdf = exportarComoPdf_(doc.getId(), nomeArquivo, pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdf;
}

function encerrarTurmaEGerarCertificados(token, turmaId) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var turma = obterTurma(token, turmaId);
  var empresa = obterConfigEmpresa(token);
  var pastaDestino = obterPastaTurmaEpi_(turma.nomeTreinamento + ' - ' + turma.dataInicio);

  var planilha = obterPlanilha_();
  var abaPart = planilha.getSheetByName(CONFIG.ABAS.EPI_PARTICIPANTES);
  var valoresPart = abaPart.getDataRange().getValues();

  var resultado = [];
  turma.participantes.forEach(function (p) {
    if (!p.presente) return;
    var pdf = gerarCertificadoParticipante_(turma, p, empresa, pastaDestino);
    for (var i = 1; i < valoresPart.length; i++) {
      if (String(valoresPart[i][0]) === String(p.id)) {
        abaPart.getRange(i + 1, 5, 1, 2).setValues([[pdf.getUrl(), new Date()]]);
        break;
      }
    }
    resultado.push({ participanteId: p.id, nome: p.nome, url: pdf.getUrl() });
  });
  invalidarCacheAba_(CONFIG.ABAS.EPI_PARTICIPANTES);

  var abaTurmas = planilha.getSheetByName(CONFIG.ABAS.EPI_TURMAS);
  var valoresTurmas = abaTurmas.getDataRange().getValues();
  for (var t = 1; t < valoresTurmas.length; t++) {
    if (String(valoresTurmas[t][0]) === String(turmaId)) {
      abaTurmas.getRange(t + 1, valoresTurmas[0].indexOf('Status') + 1).setValue('Concluída');
      break;
    }
  }
  invalidarCacheAba_(CONFIG.ABAS.EPI_TURMAS);

  registrarLog_(usuario.id, usuario.email, 'ENCERRAR_TURMA_EPI', turmaId);
  return { sucesso: true, certificados: resultado };
}

/* ---------- CATÁLOGO DE ITENS DE EPI (equipamentos) ---------- */

function listarItensEpi(token) {
  exigirPermissao_(token, 'epi', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_ITENS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nome: dados[i][1], ca: dados[i][2], ativo: dados[i][3] });
  }
  return lista;
}

function criarItemEpi(token, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'criar');
  if (!dados || !dados.nome) throw new Error('Informe o nome do equipamento.');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_ITENS);
  var id = Utilities.getUuid();
  aba.appendRow([id, dados.nome, dados.ca || '', true, new Date()]);
  invalidarCacheAba_(CONFIG.ABAS.EPI_ITENS);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_ITEM_EPI', dados.nome);
  return { sucesso: true, id: id };
}

function editarItemEpi(token, id, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  if (!dados || !dados.nome) throw new Error('Informe o nome do equipamento.');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_ITENS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 2, 1, 2).setValues([[dados.nome, dados.ca || '']]);
      invalidarCacheAba_(CONFIG.ABAS.EPI_ITENS);
      registrarLog_(usuario.id, usuario.email, 'EDITAR_ITEM_EPI', dados.nome);
      return { sucesso: true };
    }
  }
  throw new Error('Equipamento não encontrado.');
}

function alternarStatusItemEpi(token, id, ativo) {
  var usuario = exigirPermissao_(token, 'epi', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_ITENS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.getRange(i + 1, 4).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.EPI_ITENS);
      return { sucesso: true };
    }
  }
  throw new Error('Equipamento não encontrado.');
}

/* ---------- ENTREGAS DE EPI / FICHA ---------- */

function listarEntregasFuncionario(token, funcionarioId) {
  exigirPermissao_(token, 'epi', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.EPI_ENTREGAS);
  var mapaItens = {};
  var dadosItens = obterDadosAba_(CONFIG.ABAS.EPI_ITENS);
  for (var k = 1; k < dadosItens.length; k++) {
    mapaItens[dadosItens[k][0]] = { nome: dadosItens[k][1], ca: dadosItens[k][2] };
  }

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== String(funcionarioId)) continue;
    var item = mapaItens[dados[i][2]] || {};
    lista.push({
      id: dados[i][0], itemId: dados[i][2], nomeItem: item.nome || '(equipamento removido)', ca: item.ca || '',
      quantidade: dados[i][3],
      dataEntrega: dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'yyyy-MM-dd') : '',
      dataValidadeTroca: dados[i][5] ? Utilities.formatDate(new Date(dados[i][5]), 'GMT', 'yyyy-MM-dd') : ''
    });
  }
  return lista.reverse();
}

function registrarEntregaEpi(token, dados) {
  var usuario = exigirPermissao_(token, 'epi', 'criar');
  if (!dados || !dados.funcionarioId || !dados.itemId || !dados.dataEntrega) {
    throw new Error('Informe funcionário, equipamento e data de entrega.');
  }
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_ENTREGAS);
  var id = Utilities.getUuid();
  aba.appendRow([
    id, dados.funcionarioId, dados.itemId, Number(dados.quantidade) || 1,
    new Date(dados.dataEntrega + 'T00:00:00'),
    dados.dataValidadeTroca ? new Date(dados.dataValidadeTroca + 'T00:00:00') : '',
    new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.EPI_ENTREGAS);
  registrarLog_(usuario.id, usuario.email, 'REGISTRAR_ENTREGA_EPI', dados.funcionarioId);
  return { sucesso: true, id: id };
}

function excluirEntregaEpi(token, id) {
  var usuario = exigirPermissao_(token, 'epi', 'excluir');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_ENTREGAS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.EPI_ENTREGAS);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_ENTREGA_EPI', id);
      return { sucesso: true };
    }
  }
  throw new Error('Entrega não encontrada.');
}

// Responsável pela entrega que assina a ficha de EPI (nome igual ao do cadastro de Instrutores / Responsáveis,
// de onde vem a imagem da assinatura).
var EPI_RESPONSAVEL_ENTREGA_ = 'Matheus Felipe da Silva';

function gerarFichaEpiPdf(token, funcionarioId) {
  var usuario = exigirPermissao_(token, 'epi', 'ver');
  var funcionario = obterFuncionarioBasico_(funcionarioId);
  if (!funcionario) throw new Error('Funcionário não encontrado.');
  var entregas = listarEntregasFuncionario(token, funcionarioId);
  if (entregas.length === 0) throw new Error('Nenhuma entrega de EPI registrada para este funcionário.');

  var empresa = obterConfigEmpresa(token);
  var pdf = montarFichaEpiPdf_(funcionario, funcionarioId, entregas, empresa, null);

  registrarLog_(usuario.id, usuario.email, 'GERAR_FICHA_EPI', funcionarioId);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName() };
}

function montarFichaEpiPdf_(funcionario, funcionarioId, entregas, empresa, pastaForcada) {
  var nomeArquivo = funcionario.nome + ' - Ficha de EPI';
  var doc = criarDocumentoComLetterhead_('tmp-ficha-epi-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'FICHA DE CONTROLE DE EPI');
  subtituloDocumento_(body, funcionario.nome + (funcionario.cpf ? '  —  CPF ' + funcionario.cpf : '') +
    (empresa.razaoSocial ? '  —  ' + empresa.razaoSocial + (empresa.cnpj ? ' (CNPJ ' + empresa.cnpj + ')' : '') : ''));

  var linhas = [['Data Entrega', 'Equipamento', 'CA', 'Qtd', 'Próx. Troca']];
  entregas.forEach(function (e) {
    linhas.push([formatarDataBr_(e.dataEntrega), e.nomeItem, e.ca || '—', String(e.quantidade), e.dataValidadeTroca ? formatarDataBr_(e.dataValidadeTroca) : '—']);
  });
  var tabela = body.appendTable(linhas);
  compactarTabela_(tabela);
  formatarCabecalhoTabela_(tabela);
  alinharColunas_(tabela, [null, null, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);

  var pDeclaracao = body.appendParagraph(
    'Declaro ter recebido os Equipamentos de Proteção Individual (EPI) relacionados acima, ' +
    'em perfeito estado de conservação e funcionamento, comprometendo-me a utilizá-los corretamente, ' +
    'conservá-los e comunicar qualquer alteração que os torne impróprios para uso, conforme NR-06.'
  );
  pDeclaracao.setSpacingBefore(20).setSpacingAfter(12);
  pDeclaracao.editAsText().setFontSize(9).setForegroundColor('#6B6B6B');

  // Assinaturas: imagem salva (funcionário e responsável pela entrega), traço, nome e função de cada um.
  // Sem imagem cadastrada, sobra espaço em branco acima do traço para assinar à caneta.
  var nomeResponsavelEntrega = EPI_RESPONSAVEL_ENTREGA_;
  var blobsAssinatura = [obterBlobAssinaturaFuncionarioEpi_(funcionarioId), obterBlobAssinaturaEpi_(nomeResponsavelEntrega)];
  var tabelaAssinatura = body.appendTable([
    ['', ''],
    ['_______________________________', '_______________________________'],
    [funcionario.nome, nomeResponsavelEntrega],
    ['Funcionário', 'Responsável pela Entrega']
  ]);
  tabelaAssinatura.setBorderWidth(0);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);
  compactarTabelaAssinaturaEpi_(tabelaAssinatura, 56);
  try { tabelaAssinatura.getRow(0).setMinimumHeight(34); } catch (eAlt) { Logger.log('Altura mínima da assinatura: ' + eAlt.message); }
  for (var colImg = 0; colImg < 2; colImg++) {
    var celulaImg = tabelaAssinatura.getRow(0).getCell(colImg);
    var inseriu = blobsAssinatura[colImg] ? inserirAssinaturaEpi_(celulaImg, blobsAssinatura[colImg], 220) : false;
    if (inseriu && assinaturaComLinhaEpi_(blobsAssinatura[colImg])) esvaziarTracoAssinaturaEpi_(tabelaAssinatura.getRow(1).getCell(colImg));
  }
  for (var linhaAssF = 2; linhaAssF <= 3; linhaAssF++) {
    for (var colAssF = 0; colAssF < 2; colAssF++) {
      tabelaAssinatura.getRow(linhaAssF).getCell(colAssF).editAsText()
        .setFontSize(linhaAssF === 2 ? 10 : 9)
        .setForegroundColor(linhaAssF === 2 ? '#0B1A2E' : '#6B6B6B');
    }
  }

  doc.saveAndClose();
  var pastaDestino = pastaForcada;
  if (!pastaDestino) {
    var pastaFuncionario = obterPastaFuncionario_(funcionarioId);
    pastaDestino = pastaFuncionario ? obterOuCriarPasta_('Ficha EPI', pastaFuncionario) : obterOuCriarPasta_('Ficha EPI - Sem Pasta', obterPastaEpi_());
  }
  var pdf = exportarComoPdf_(doc.getId(), nomeArquivo, pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdf;
}

/* ---------- SEED DO CATÁLOGO PADRÃO (rodar uma única vez via Executar) ---------- */

function semearCatalogoEpiPadrao_() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EPI_CATALOGO);
  if (aba.getLastRow() > 1) { Logger.log('Catálogo EPI já possui dados — seed não executado.'); return; }

  // Carga horária, periodicidade e conteúdo programático levantados a partir do texto oficial
  // das NRs (Ministério do Trabalho e Emprego) em vigor. Onde a norma não fixa carga horária
  // ou prazo de reciclagem (NR-06, NR-11, NR-12), foi usada a prática consolidada do mercado de
  // treinamento — indicado em cada item. Fontes consultadas: NR-06, NR-35 (item 35.4), NR-33
  // (Anexo), NR-12 (Anexo II), NR-34 (Anexo I), NR-10 (Anexo II/III), NR-11, NR-18 + NBR 16776.
  var cursos = [
    {
      nome: 'EPI — Equipamento de Proteção Individual', norma: 'NR-06',
      formacaoH: 3, reciclagemH: 3, validadeMeses: 12, // NR-06 não fixa carga horária nem prazo de reciclagem — valores de referência de mercado
      conteudoFormacao: 'Conceito de EPI e diferença entre EPI e EPC; tipos de EPI por parte do corpo protegida (cabeça, olhos e face, audição, respiração, membros superiores e inferiores, tronco e proteção contra quedas); critérios de seleção e adequação ao risco da atividade; Certificado de Aprovação (CA) — o que é, como consultar e importância; responsabilidades do empregador (fornecimento, orientação, higienização e substituição) e do empregado (uso, guarda e conservação); forma correta de uso, ajuste e manutenção; prazo de validade, troca e descarte; consequências do uso incorreto ou da não utilização.',
      conteudoReciclagem: 'Revisão dos EPIs utilizados na função e verificação da validade do CA; inspeção do estado de conservação e identificação de danos ou desgaste; reforço sobre uso correto, guarda e higienização; análise de ocorrências relacionadas ao uso inadequado de EPI no período.'
    },
    {
      nome: 'Trabalho em Altura', norma: 'NR-35',
      formacaoH: 8, reciclagemH: 8, validadeMeses: 24, // NR-35, item 35.4: formação mínima de 8h; reciclagem a cada 2 anos, mínimo de 8h
      conteudoFormacao: 'Normas e regulamentos aplicáveis ao trabalho em altura; Análise de Risco e condições impeditivas; riscos potenciais inerentes ao trabalho em altura e medidas de prevenção e controle; sistemas, equipamentos e procedimentos de proteção coletiva; Equipamentos de Proteção Individual para trabalho em altura — seleção, inspeção, conservação e limitação de uso; acidentes típicos de trabalho em altura; condutas em situações de emergência, incluindo noções de técnicas de resgate e de primeiros socorros.',
      conteudoReciclagem: 'Revisão das normas e dos procedimentos de trabalho em altura adotados pela empresa; análise de acidentes e incidentes ocorridos no período; inspeção e uso correto dos sistemas de ancoragem e EPI para altura; simulado de situação de emergência e resgate.'
    },
    {
      nome: 'Espaço Confinado — Trabalhador Autorizado e Vigia', norma: 'NR-33',
      formacaoH: 16, reciclagemH: 8, validadeMeses: 12, // NR-33: formação de 16h; reciclagem anual de 8h (mínimo de 50% de carga prática)
      conteudoFormacao: 'Definições; reconhecimento, avaliação e controle de riscos em espaços confinados; funcionamento dos equipamentos utilizados (ventilação, detecção de gases, monitoramento de atmosfera); procedimentos e utilização da Permissão de Entrada e Trabalho (PET); noções de resgate e de primeiros socorros. Parte prática com no mínimo 50% da carga horária total.',
      conteudoReciclagem: 'Revisão dos procedimentos de entrada, da PET e do reconhecimento de riscos; uso de equipamentos de monitoramento de atmosfera e de resgate; análise de ocorrências do período. Parte prática com no mínimo 50% da carga horária total.'
    },
    {
      nome: 'Segurança no Trabalho em Máquinas e Equipamentos', norma: 'NR-12',
      formacaoH: 16, reciclagemH: 8, validadeMeses: 24, // NR-12, Anexo II: carga horária mínima definida pelo empregador conforme o risco — valores de referência de mercado
      conteudoFormacao: 'Descrição e identificação dos riscos associados a cada máquina/equipamento e seus dispositivos de proteção específicos; funcionamento das proteções e forma correta de utilização; procedimentos para remoção/reposição de proteções e responsabilidades; ações a adotar quando as proteções estão danificadas ou com funcionamento comprometido; princípios gerais de segurança na operação; riscos mecânicos, elétricos e outros riscos associados; método de trabalho seguro; permissão de trabalho e sistema de bloqueio e etiquetagem (LOTO) para inspeção, limpeza, lubrificação e manutenção.',
      conteudoReciclagem: 'Revisão dos dispositivos de segurança e dos procedimentos de bloqueio e etiquetagem; alterações nas máquinas, instalações, processos ou organização do trabalho ocorridas desde o último treinamento; análise de quase-acidentes e incidentes do período.'
    },
    {
      nome: 'Condições de Trabalho na Indústria da Construção e Reparação Naval', norma: 'NR-34',
      formacaoH: 6, reciclagemH: 4, validadeMeses: 12, // NR-34, Anexo I: admissional mínimo de 6h; periódico anual mínimo de 4h
      conteudoFormacao: 'Riscos inerentes à atividade na construção, reparação e desmonte naval; condições e meio ambiente de trabalho; Equipamentos de Proteção Coletiva (EPC) existentes; uso adequado dos Equipamentos de Proteção Individual (EPI); noções de sinalização de segurança e de procedimentos de emergência.',
      conteudoReciclagem: 'Revisão dos riscos e dos procedimentos de segurança da atividade; alterações nas condições de trabalho ocorridas desde o último treinamento; análise de acidentes e incidentes do período.'
    },
    {
      nome: 'Segurança em Instalações e Serviços com Eletricidade', norma: 'NR-10',
      formacaoH: 40, reciclagemH: 16, validadeMeses: 24, // NR-10, Anexo II: curso básico de 40h; reciclagem bienal, mínimo de 16h
      conteudoFormacao: 'Introdução à segurança com eletricidade; normas técnicas e regulamentadoras aplicáveis; riscos elétricos — choque elétrico, arco elétrico e campos eletromagnéticos; técnicas de análise de risco; medidas de controle do risco e sistemas de proteção coletiva; medidas de proteção individual; regulamentação do setor elétrico; responsabilidades; exemplos de acidentes de origem elétrica. Parte prática: desenergização e procedimentos de segurança, medidas de proteção coletiva e individual, análise de riscos, noções de primeiros socorros e de prevenção e combate a incêndio.',
      conteudoReciclagem: 'Revisão das normas e dos procedimentos de segurança em instalações e serviços com eletricidade; análise de acidentes e incidentes elétricos ocorridos no período; reforço de primeiros socorros, com ênfase em ressuscitação cardiopulmonar; alterações em instalações, equipamentos ou procedimentos de trabalho.'
    },
    {
      nome: 'Operador de Plataforma Elevatória', norma: 'NR-18 / NBR 16776',
      formacaoH: 8, reciclagemH: 4, validadeMeses: 24, // NR-18 (atualizada) + NBR 16776 (PEMT): formação de 8h; reciclagem a cada 2 anos, mínimo de 4h
      conteudoFormacao: 'Tipos de plataformas elevatórias (tesoura, articulada, telescópica) e suas aplicações; inspeção pré-operacional (checklist diário); dispositivos de segurança — sensores de sobrecarga, nivelamento e inclinação; operação segura — limites de carga, estabilidade, deslocamento e velocidades permitidas; uso do Sistema de Proteção Individual contra Quedas (SPIQ) e pontos de ancoragem; riscos de queda, tombamento, esmagamento e choque elétrico (distância mínima de redes energizadas); procedimentos de emergência e resgate; prática supervisionada de operação.',
      conteudoReciclagem: 'Revisão da inspeção pré-operacional e dos dispositivos de segurança; revisão dos procedimentos de operação segura e do uso do SPIQ; análise de ocorrências e de alterações no equipamento ou no ambiente de trabalho.'
    },
    {
      nome: 'Operador de Empilhadeira', norma: 'NR-11',
      formacaoH: 16, reciclagemH: 8, validadeMeses: 12, // NR-11 não fixa carga horária — valores de referência de mercado, alinhados à renovação anual do cartão do operador (item 11.1.6.1)
      conteudoFormacao: 'Legislação e normas aplicáveis à operação de equipamentos de transporte motorizado de cargas; componentes, funcionamento e capacidade de carga do equipamento; inspeção pré-operacional (checklist); operação segura — movimentação, empilhamento e circulação em corredores, rampas e docas; riscos de tombamento, atropelamento e queda de carga; sinalização de segurança e convivência com pedestres; prática de direção e manobra supervisionada.',
      conteudoReciclagem: 'Revisão da inspeção pré-operacional e dos procedimentos de operação segura; análise de ocorrências e quase-acidentes do período; reforço de prática de direção e manobra.'
    }
  ];

  cursos.forEach(function (c) {
    aba.appendRow([Utilities.getUuid(), c.nome, c.norma, 'Formação', c.formacaoH, c.conteudoFormacao, c.validadeMeses, true, new Date()]);
    aba.appendRow([Utilities.getUuid(), c.nome, c.norma, 'Reciclagem', c.reciclagemH, c.conteudoReciclagem, c.validadeMeses, true, new Date()]);
  });

  Logger.log('Catálogo EPI semeado com ' + (cursos.length * 2) + ' itens.');
}

/* ---------- MIGRAÇÃO DE PERMISSÕES (rodar uma única vez via Executar) ---------- */

function migrarPermissaoEpiPerfis_() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PERFIS);
  var valores = aba.getDataRange().getValues();
  var alterados = [];

  for (var i = 1; i < valores.length; i++) {
    var permissoes;
    try { permissoes = JSON.parse(valores[i][2]); } catch (e) { permissoes = {}; }
    if (permissoes.epi) continue; // já tem — não sobrescreve

    if (String(valores[i][0]) === '1' || String(valores[i][1]).toLowerCase() === 'administrador') {
      permissoes.epi = { ver: true, criar: true, editar: true, excluir: true };
    } else {
      permissoes.epi = { ver: true, criar: true, editar: true, excluir: false };
    }
    aba.getRange(i + 1, 3).setValue(JSON.stringify(permissoes));
    alterados.push(valores[i][1]);
  }
  invalidarCacheAba_(CONFIG.ABAS.PERFIS);
  Logger.log('Perfis atualizados com permissão "epi": ' + (alterados.length ? alterados.join(', ') : 'nenhum (todos já possuíam)'));
}

/* ========== ORDEM DE SERVIÇO DE SST (NR-1, item 1.4.1, alínea "c") — por cargo / GES do PCMSO ========== */

var OS_REF_PCMSO_ = 'PCMSO da DNP Manutenção Industrial Ltda (Grupo BRASEG, elaboração setembro/2026)';

var OS_RISCOS_ = {
  inesp: { grupo: 'Inespecífico', nome: 'Ausência de risco específico (NR-1 e NR-9; eSocial 09.01.001)', dano: 'Realizar exames conforme PCMSO',
    medidas: 'Cumprir os exames do PCMSO; comunicar à chefia qualquer alteração na saúde; seguir as regras gerais de segurança da empresa.' },
  ergoMusc: { grupo: 'Ergonômico', nome: 'Ergonomia: postura, esforço físico e movimentos repetitivos', dano: 'Desconforto musculoesquelético e fadiga muscular',
    medidas: 'Manter postura adequada e alternar posições; fazer pausas; ajustar mobiliário e ferramentas; não levantar peso acima do permitido (usar auxílio mecânico ou pedir ajuda); seguir a NR-17.' },
  ergoMent: { grupo: 'Ergonômico', nome: 'Ergonomia: organização do trabalho', dano: 'Sobrecarga mental e fadiga cognitiva',
    medidas: 'Respeitar pausas e intervalos; organizar as tarefas por prioridade; comunicar à chefia excesso de demanda, cansaço ou dificuldade de concentração.' },
  mecProj: { grupo: 'Mecânico / acidentes', nome: 'Projeção de objetos nos olhos; escoriações nas mãos; batidas contra partes do corpo', dano: 'Cortes, lesões e escoriações',
    medidas: 'Usar óculos de segurança, luvas e calçado de segurança nas tarefas aplicáveis; manter ordem e limpeza; desobstruir e sinalizar passagens; usar a ferramenta correta e em bom estado.' },
  mecMaq: { grupo: 'Mecânico / acidentes', nome: 'Projeção de objetos nos olhos; escoriações nas mãos; batidas contra partes do corpo; acidentes com máquinas e equipamentos', dano: 'Lesões de média gravidade',
    medidas: 'Operar somente máquinas e equipamentos para os quais esteja treinado e autorizado (NR-12); manter as proteções no lugar; bloquear e etiquetar a energia antes de qualquer intervenção; não usar adornos nem roupas soltas; usar óculos, luvas e calçado de segurança.' },
  eletr: { grupo: 'Mecânico / acidentes', nome: 'Condições ou procedimentos que possam provocar contato com eletricidade', dano: 'Choque elétrico, queimaduras e óbito',
    medidas: 'Intervir em instalações elétricas somente se habilitado, qualificado e autorizado (NR-10); desenergizar, bloquear, etiquetar, testar ausência de tensão e aterrar antes do serviço; usar ferramentas isoladas e os EPI exigidos; seguir a análise de risco da atividade.' },
  ruido: { grupo: 'Físico', nome: 'Ruído (eSocial 02.01.001)', dano: 'Perda auditiva',
    medidas: 'Usar protetor auricular em áreas e atividades ruidosas, sem retirá-lo durante a exposição; realizar a audiometria conforme o PCMSO; manter máquinas e ferramentas conservadas.' },
  hc: { grupo: 'Químico', nome: 'Hidrocarbonetos e outros compostos de carbono: óleos, graxas e solventes (eSocial 01.17.001)', dano: 'Doenças de pele',
    medidas: 'Usar luvas de proteção química/nitrílicas; evitar contato prolongado da pele com óleos, graxas e solventes; higienizar as mãos após o uso; consultar a FISPQ dos produtos; armazenar e descartar corretamente.' },
  radSolda: { grupo: 'Físico', nome: 'Radiação não ionizante (solda)', dano: 'Doenças de pele e irritação nos olhos',
    medidas: 'Usar máscara de solda com filtro adequado, avental, mangotes e luvas de raspa; isolar a área e proteger terceiros com biombos ou cortinas; nunca olhar o arco sem proteção.' },
  fumos: { grupo: 'Químico', nome: 'Fumos metálicos de solda (eSocial 01.14.001)', dano: 'Irritação das vias respiratórias, dos olhos e da pele',
    medidas: 'Usar proteção respiratória adequada ao fumo metálico; garantir ventilação ou exaustão local; não soldar em local fechado sem exaustão.' },
  altura: { grupo: 'Mecânico / acidentes', nome: 'Trabalho em altura', dano: 'Lesões e traumas graves',
    medidas: 'Trabalhar em altura (acima de 2 m do nível inferior) somente com treinamento da NR-35, ASO apto e autorização; usar cinto tipo paraquedista com talabarte e trava-quedas ancorados em ponto seguro; fazer análise de risco; isolar e sinalizar a área abaixo; inspecionar os equipamentos antes do uso.' },
  confinado: { grupo: 'Mecânico / acidentes', nome: 'Trabalho em espaço confinado', dano: 'Asfixia, intoxicação e óbito',
    medidas: 'Entrar somente com treinamento da NR-33, Permissão de Entrada e Trabalho (PET) e vigia no exterior; medir a atmosfera antes e durante o serviço; manter ventilação; ter plano de resgate; nunca entrar para resgatar sem equipamento e treinamento.' },
  uv: { grupo: 'Físico', nome: 'Radiação não ionizante: raios solares UVA/UVB', dano: 'Doenças de pele e irritação nos olhos',
    medidas: 'Usar protetor solar, vestimenta com proteção solar e óculos com proteção UV; hidratar-se com frequência; fazer pausas à sombra quando possível.' },
  vibr: { grupo: 'Físico', nome: 'Vibração, inferior ao limite de tolerância (eSocial 02.01.003)', dano: 'Disfunções musculoesqueléticas',
    medidas: 'Manter assento e suspensão do equipamento em bom estado; fazer pausas; relatar desconforto à chefia.' },
  transito: { grupo: 'Mecânico / acidentes', nome: 'Acidentes de trânsito', dano: 'Lesões graves',
    medidas: 'Respeitar a legislação de trânsito e a sinalização interna; usar cinto de segurança; não usar celular ao dirigir; verificar o veículo antes de iniciar; não conduzir sob efeito de álcool, drogas ou medicamentos que reduzam a atenção.' }
};

var OS_T1_ = 'Admissional, mudança de risco/função e demissional';
var OS_T2_ = 'Admissional e mudança de risco/função';
var OS_T3_ = 'Admissional, 6 meses após a admissão, mudança de risco/função e demissional';
var OS_EX_ = {
  cl: ['Avaliação clínica ocupacional', '12 meses', 'Admissional, retorno ao trabalho, mudança de risco/função e demissional'],
  ac: ['Acuidade visual', '12 meses', OS_T1_],
  au: ['Audiometria', '12 meses', OS_T1_],
  he: ['Hemograma completo', '12 meses', OS_T1_],
  ah: ['Ácido hipúrico', '6 meses', OS_T1_],
  am: ['Ácido metil-hipúrico', '6 meses', OS_T1_],
  ps: ['Avaliação psicossocial', '12 meses', OS_T2_],
  gl: ['Glicemia', '12 meses', OS_T2_],
  ecg: ['Eletrocardiograma (ECG)', '12 meses', OS_T2_],
  eeg: ['Eletroencefalograma (EEG)', '24 meses', OS_T2_],
  es: ['Espirometria', '24 meses', OS_T1_],
  rx: ['Raio X de tórax', '12 meses', OS_T1_],
  cd: ['Cádmio no sangue', '6 meses', OS_T3_],
  mn: ['Manganês no sangue', '6 meses', OS_T3_],
  pb: ['Chumbo no sangue', '6 meses', OS_T3_],
  cr: ['Cromo na urina', '6 meses', OS_T3_],
  tx: ['Toxicológico', '30 meses', OS_T1_]
};

var OS_EPI_ESCRITORIO_ = [
  'Não há EPI de uso contínuo nas atividades de escritório.',
  'Ao acessar áreas operacionais (oficina e campo): capacete de segurança, óculos de segurança, protetor auricular e calçado de segurança.'
];
var OS_TREIN_ESCRITORIO_ = [
  'Integração de segurança e saúde no trabalho (NR-1)',
  'Ergonomia (NR-17) e orientações sobre pausas',
  'Prevenção e combate a incêndio, rotas de fuga e abandono de área'
];

var OS_GES_ = {
  '01': { riscos: ['inesp', 'ergoMusc', 'ergoMent'], exames: ['cl', 'ac'], epis: OS_EPI_ESCRITORIO_, treinamentos: OS_TREIN_ESCRITORIO_ },
  '02': { riscos: ['ergoMusc', 'ergoMent', 'mecProj'], exames: ['cl', 'ac'],
    epis: ['Calçado de segurança com biqueira de proteção', 'Luvas de proteção contra riscos mecânicos', 'Óculos de segurança incolor', 'Colete refletivo ao circular em áreas com movimentação de veículos e equipamentos'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Movimentação e armazenamento de materiais (NR-11) e levantamento manual de cargas', 'Ergonomia (NR-17)', 'Prevenção e combate a incêndio'] },
  '03': { riscos: ['ergoMusc', 'ergoMent', 'mecProj'], exames: ['cl', 'ac'],
    epis: ['Calçado de segurança', 'Luvas de proteção contra riscos mecânicos', 'Óculos de segurança incolor'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Noções de segurança em máquinas, equipamentos e ferramentas (NR-12)', 'Ergonomia (NR-17)', 'Prevenção e combate a incêndio'] },
  '04': { riscos: ['inesp', 'ergoMusc', 'ergoMent'], exames: ['cl', 'ac'], epis: OS_EPI_ESCRITORIO_, treinamentos: OS_TREIN_ESCRITORIO_ },
  '05': { riscos: ['ergoMusc', 'ergoMent', 'mecProj'], exames: ['cl', 'ac'],
    epis: ['Capacete de segurança', 'Óculos de segurança', 'Calçado de segurança', 'Luvas de proteção contra riscos mecânicos (quando houver manuseio de materiais e ferramentas)', 'Protetor auricular ao acessar áreas ruidosas'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Segurança em máquinas e equipamentos (NR-12): conhecimento dos riscos', 'NR-10 e NR-35, conforme as atividades coordenadas', 'Primeiros socorros e combate a incêndio', 'Ergonomia (NR-17)'] },
  '06': { riscos: ['inesp', 'ergoMusc', 'ergoMent'], exames: ['cl', 'ac'], epis: OS_EPI_ESCRITORIO_, treinamentos: OS_TREIN_ESCRITORIO_ },
  '07': { riscos: ['ruido', 'ergoMusc', 'ergoMent', 'mecProj'], exames: ['cl', 'au', 'ac'],
    epis: ['Protetor auricular (plug ou concha)', 'Óculos de segurança', 'Luvas de proteção contra riscos mecânicos', 'Calçado de segurança', 'Capacete de segurança', 'Vestimenta de trabalho adequada à atividade'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Segurança em máquinas e equipamentos (NR-12)', 'NR-10 básico e NR-35, quando aplicável à atividade', 'Primeiros socorros e combate a incêndio', 'Ergonomia (NR-17)'] },
  '08': { riscos: ['ruido', 'ergoMusc', 'ergoMent', 'mecMaq', 'eletr'], exames: ['cl', 'au', 'ac'],
    epis: ['Capacete de segurança classe B (isolante)', 'Óculos de segurança e protetor facial contra arco elétrico, quando aplicável', 'Protetor auricular', 'Luvas isolantes de borracha (classe conforme a tensão) com luvas de cobertura', 'Calçado de segurança isolante, sem partes metálicas', 'Vestimenta de proteção contra os efeitos térmicos do arco elétrico (NR-10), quando aplicável', 'Cinto tipo paraquedista com talabarte, quando houver trabalho em altura'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'NR-10: curso básico de segurança em instalações e serviços em eletricidade, com reciclagem periódica', 'NR-10 Complementar (SEP), quando houver atuação em sistema elétrico de potência', 'Trabalho em altura (NR-35), quando aplicável', 'Segurança em máquinas e equipamentos (NR-12)', 'Primeiros socorros e resgate em acidentes com eletricidade', 'Prevenção e combate a incêndio'] },
  '09': { riscos: ['ruido', 'hc', 'ergoMusc', 'ergoMent', 'mecMaq'], exames: ['cl', 'au', 'ac', 'he'],
    epis: ['Protetor auricular', 'Óculos de segurança', 'Luvas de proteção contra riscos mecânicos', 'Luvas nitrílicas ou de proteção química para óleos, graxas e solventes', 'Calçado de segurança', 'Capacete de segurança quando houver risco de queda de objetos', 'Creme de proteção para a pele, quando indicado', 'Luvas isolantes, capacete classe B e demais EPI da NR-10 nos serviços em eletricidade', 'Cinto tipo paraquedista com talabarte, quando houver trabalho em altura'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Segurança em máquinas e equipamentos (NR-12)', 'NR-10 básico, para os serviços em eletricidade', 'Trabalho em altura (NR-35), quando aplicável', 'Produtos químicos: FISPQ e rotulagem (NR-26)', 'Primeiros socorros e combate a incêndio'] },
  '10': { riscos: ['ruido', 'hc', 'ergoMusc', 'ergoMent', 'mecMaq'], exames: ['cl', 'au', 'ac', 'he', 'ah', 'am'],
    epis: ['Protetor auricular', 'Óculos de segurança', 'Luvas de proteção contra riscos mecânicos', 'Luvas nitrílicas ou de proteção química para óleos, graxas e solventes', 'Calçado de segurança', 'Capacete de segurança quando houver risco de queda de objetos', 'Creme de proteção para a pele, quando indicado', 'Cinto tipo paraquedista com talabarte, quando houver trabalho em altura'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Segurança em máquinas e equipamentos (NR-12)', 'Trabalho em altura (NR-35), quando aplicável', 'Produtos químicos: FISPQ e rotulagem (NR-26)', 'Movimentação de cargas e içamento (NR-11), quando aplicável', 'Primeiros socorros e combate a incêndio'] },
  '11': { riscos: ['radSolda', 'ruido', 'fumos', 'ergoMusc', 'ergoMent', 'mecMaq', 'altura', 'confinado'], exames: ['cl', 'au', 'ac', 'ps', 'he', 'gl', 'ecg', 'eeg', 'es', 'rx', 'cd', 'mn', 'pb', 'cr'],
    epis: ['Máscara ou capacete de solda com filtro adequado', 'Óculos de segurança sob a máscara de solda', 'Avental, mangotes e perneiras de raspa', 'Luvas de raspa', 'Calçado de segurança', 'Protetor auricular', 'Respirador contra fumos metálicos (conforme avaliação)', 'Cinto tipo paraquedista com talabarte e trava-quedas, quando houver trabalho em altura', 'Equipamentos de entrada e resgate, detector de gases e ventilação, quando houver espaço confinado'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Segurança em máquinas e equipamentos (NR-12)', 'Trabalho em altura (NR-35)', 'Trabalho em espaço confinado (NR-33): trabalhador autorizado e vigia', 'Trabalho a quente: prevenção de incêndio e permissão de trabalho', 'Riscos da soldagem: fumos metálicos e radiação', 'Primeiros socorros e combate a incêndio'] },
  '12': { riscos: ['uv', 'ruido', 'vibr', 'ergoMusc', 'ergoMent', 'transito'], exames: ['cl', 'au', 'ac', 'ps', 'he', 'gl', 'ecg', 'eeg', 'tx'],
    epis: ['Capacete de segurança', 'Óculos de segurança com proteção UV', 'Luvas de proteção contra riscos mecânicos', 'Calçado de segurança', 'Protetor auricular', 'Colete refletivo', 'Protetor solar (FPS 30 ou superior) e vestimenta com proteção solar'],
    treinamentos: ['Integração de segurança e saúde no trabalho (NR-1)', 'Uso, guarda e conservação de EPI (NR-6)', 'Operação de guindauto (munck) e movimentação de cargas: amarração, sinalização e içamento seguro (NR-11 e NR-12)', 'Direção defensiva', 'Trabalho em altura (NR-35), quando aplicável', 'Primeiros socorros e combate a incêndio'] },
  '13': { riscos: ['inesp', 'ergoMusc', 'ergoMent'], exames: ['cl', 'ac'], epis: OS_EPI_ESCRITORIO_, treinamentos: OS_TREIN_ESCRITORIO_ },
  '14': { riscos: ['inesp', 'ergoMusc', 'ergoMent'], exames: ['cl', 'ac'], epis: OS_EPI_ESCRITORIO_, treinamentos: OS_TREIN_ESCRITORIO_ },
  '15': { riscos: ['ruido', 'ergoMusc', 'ergoMent', 'mecProj'], exames: ['cl', 'au', 'ac'],
    epis: ['Capacete de segurança', 'Óculos de segurança', 'Protetor auricular', 'Calçado de segurança', 'Luvas de proteção contra riscos mecânicos, quando em campo', 'Colete refletivo'],
    treinamentos: ['Formação técnica em segurança do trabalho (registro profissional)', 'Gerenciamento de riscos ocupacionais (NR-1)', 'Atualização periódica em NR-6, NR-10, NR-12, NR-33 e NR-35', 'Investigação e análise de acidentes', 'Primeiros socorros, brigada e combate a incêndio'] }
};

var OS_CARGOS_ = [
  { id: 'c01', n: 'Auxiliar Administrativo', g: '01', a: 'Executar rotinas administrativas de escritório: atendimento, digitação, arquivo e controle de documentos, emissão de relatórios e apoio às demais áreas da empresa, utilizando computador e equipamentos de escritório.' },
  { id: 'c02', n: 'Almoxarife', g: '02', a: 'Receber, conferir, armazenar, controlar e distribuir materiais, peças, EPI e ferramentas; manter o inventário e os registros de estoque atualizados; zelar pela organização e limpeza do almoxarifado.' },
  { id: 'c03', n: 'Auxiliar de Almoxarife', g: '02', a: 'Auxiliar no recebimento, conferência, armazenamento e separação de materiais; movimentar cargas respeitando os limites de peso e as regras de ergonomia; manter a organização e a limpeza do almoxarifado.' },
  { id: 'c04', n: 'Ferramenteiro', g: '03', a: 'Controlar a guarda, a entrega e a devolução de ferramentas e instrumentos; inspecionar o estado de conservação das ferramentas; manter a ferramentaria organizada e os registros atualizados.' },
  { id: 'c05', n: 'Orçamentista', g: '04', a: 'Elaborar orçamentos e propostas comerciais; levantar quantitativos e custos dos serviços; realizar visitas técnicas aos locais de serviço quando necessário.' },
  { id: 'c06', n: 'Coordenador de Serviços', g: '05', a: 'Planejar, coordenar e acompanhar a execução dos serviços de manutenção industrial; distribuir as tarefas; verificar o cumprimento dos procedimentos de segurança e do uso de EPI; acompanhar prazos e qualidade.' },
  { id: 'c07', n: 'Analista Financeiro', g: '06', a: 'Executar rotinas financeiras: contas a pagar e a receber, conciliações, fluxo de caixa e relatórios, utilizando computador e equipamentos de escritório.' },
  { id: 'c08', n: 'Supervisor', g: '07', a: 'Supervisionar as equipes e os serviços de manutenção em campo e em oficina; orientar os trabalhadores; verificar o cumprimento dos procedimentos de segurança, da análise de risco e do uso de EPI; apoiar a execução das tarefas.' },
  { id: 'c09', n: 'Líder', g: '07', a: 'Liderar a equipe operacional, distribuindo e orientando as tarefas; acompanhar o cumprimento das regras de segurança e do uso de EPI; participar da execução dos serviços de manutenção.' },
  { id: 'c10', n: 'Auxiliar de Manutenção', g: '07', a: 'Auxiliar nos serviços de manutenção industrial: preparar o local de trabalho, fornecer ferramentas e materiais, realizar limpeza e executar montagens e desmontagens simples sob orientação.' },
  { id: 'c11', n: 'Oficial de Manutenção', g: '07', a: 'Executar serviços de manutenção industrial preventiva e corretiva em máquinas e equipamentos, incluindo montagem, desmontagem, ajustes e testes.' },
  { id: 'c12', n: 'Técnico em Elétrica', g: '08', a: 'Executar, inspecionar e orientar a manutenção preventiva e corretiva de instalações e equipamentos elétricos, painéis e motores; interpretar diagramas elétricos; realizar medições e testes.' },
  { id: 'c13', n: 'Meio-Oficial Elétrica', g: '08', a: 'Auxiliar o eletricista na instalação e na manutenção de circuitos, painéis e equipamentos elétricos, sob orientação e supervisão, preparando materiais e ferramentas.' },
  { id: 'c14', n: 'Eletricista', g: '08', a: 'Instalar, manter e reparar circuitos, painéis, motores e equipamentos elétricos; realizar medições, testes e ajustes; seguir os procedimentos de desenergização e a análise de risco.' },
  { id: 'c15', n: 'Meio-Oficial Eletromecânico', g: '09', a: 'Auxiliar o eletromecânico na manutenção de máquinas e equipamentos mecânicos e elétricos, sob orientação e supervisão, realizando montagens, desmontagens e lubrificações.' },
  { id: 'c16', n: 'Eletromecânico', g: '09', a: 'Executar a manutenção preventiva e corretiva de máquinas e equipamentos mecânicos e elétricos, incluindo diagnóstico de falhas, montagem, desmontagem, ajustes e testes.' },
  { id: 'c17', n: 'Técnico em Mecânica', g: '10', a: 'Executar, inspecionar e orientar a manutenção preventiva e corretiva de máquinas e equipamentos mecânicos; interpretar desenhos e manuais; realizar diagnósticos, ajustes e testes.' },
  { id: 'c18', n: 'Meio-Oficial Mecânico', g: '10', a: 'Auxiliar o mecânico na manutenção de máquinas e equipamentos, sob orientação e supervisão, realizando montagens, desmontagens, lubrificações e limpeza de peças.' },
  { id: 'c19', n: 'Mecânico', g: '10', a: 'Executar a manutenção preventiva e corretiva de máquinas e equipamentos mecânicos, incluindo diagnóstico de falhas, desmontagem, reparo, montagem, lubrificação e testes.' },
  { id: 'c20', n: 'Soldador', g: '11', a: 'Executar soldagem e corte de peças e estruturas metálicas pelos processos aplicáveis; preparar e posicionar as peças; realizar acabamentos e inspeção visual das soldas.' },
  { id: 'c21', n: 'Serralheiro', g: '11', a: 'Fabricar, montar e reparar estruturas e peças metálicas: corte, dobra, furação, esmerilhamento e soldagem, seguindo desenhos e especificações.' },
  { id: 'c22', n: 'Caldeireiro', g: '11', a: 'Traçar, cortar, conformar, montar e soldar chapas, tubos e estruturas metálicas pesadas, incluindo reparos em tanques, vasos e equipamentos industriais.' },
  { id: 'c23', n: 'Operador de Guindauto', g: '12', a: 'Operar o guindauto (munck) para carga, descarga e movimentação de materiais e equipamentos; inspecionar o veículo e os acessórios de içamento; conduzir o veículo até os locais de serviço.' },
  { id: 'c24', n: 'Técnico de Planejamento', g: '13', a: 'Planejar e programar os serviços de manutenção; elaborar cronogramas e controlar prazos e recursos; acompanhar a execução e emitir relatórios, utilizando computador e, quando necessário, visitando os locais de serviço.' },
  { id: 'c25', n: 'Analista de RH', g: '14', a: 'Executar as rotinas de recursos humanos: recrutamento, admissão, folha, benefícios, treinamentos e controle da documentação dos colaboradores, utilizando computador e equipamentos de escritório.' },
  { id: 'c26', n: 'Auxiliar de RH', g: '14', a: 'Apoiar as rotinas de recursos humanos: organização de documentos, controle de ponto, atendimento aos colaboradores e lançamentos administrativos, utilizando computador e equipamentos de escritório.' },
  { id: 'c27', n: 'Técnico de Segurança', g: '15', a: 'Elaborar e acompanhar os programas de segurança e saúde no trabalho; inspecionar os locais e as atividades; orientar e treinar os trabalhadores; investigar acidentes; controlar o uso e a entrega de EPI.' }
];

var OS_OBRIGACOES_ = [
  'Cumprir as disposições legais e regulamentares sobre segurança e saúde no trabalho, inclusive as ordens de serviço expedidas pela empresa.',
  'Submeter-se aos exames médicos previstos no PCMSO e nas Normas Regulamentadoras.',
  'Colaborar com a empresa na aplicação das Normas Regulamentadoras e participar dos treinamentos exigidos para a função.',
  'Usar, guardar e conservar os EPI fornecidos pela empresa, comunicando à chefia qualquer dano, desgaste ou necessidade de troca.',
  'Comunicar imediatamente à chefia qualquer condição insegura, acidente, quase acidente ou problema de saúde relacionado ao trabalho.',
  'Utilizar máquinas, equipamentos e ferramentas somente quando treinado e autorizado, e mantê-los em boas condições.',
  'Respeitar a sinalização de segurança, as rotas de fuga e as áreas isoladas; manter o local de trabalho organizado e limpo.',
  'Interromper a atividade e comunicar imediatamente à chefia sempre que constatar situação de risco grave e iminente para a sua vida ou saúde.'
];
var OS_PROIBICOES_ = [
  'Executar atividades para as quais não tenha sido treinado ou autorizado.',
  'Remover, desativar ou improvisar dispositivos de segurança, proteções de máquinas e sinalizações.',
  'Iniciar ou continuar o trabalho sem os EPI exigidos para a atividade.',
  'Trabalhar sob efeito de álcool, drogas ou medicamentos que reduzam a atenção e os reflexos.',
  'Fumar ou usar chama aberta em áreas proibidas ou onde houver materiais inflamáveis.',
  'Utilizar ferramentas, escadas ou equipamentos improvisados, danificados ou inadequados à tarefa.',
  'Permanecer sob cargas suspensas ou em áreas isoladas, e fazer brincadeiras que coloquem pessoas em risco.'
];
var OS_ACIDENTE_ = [
  'Manter a calma, afastar-se do perigo e, se possível e seguro, interromper a máquina ou a atividade.',
  'Comunicar imediatamente a chefia imediata e o Técnico de Segurança.',
  'Prestar os primeiros socorros somente se treinado e sem se expor a risco; não mover vítima com suspeita de lesão na coluna.',
  'Em casos graves, acionar o atendimento de emergência: SAMU 192 ou Corpo de Bombeiros 193.',
  'Isolar e preservar o local para a investigação das causas; a empresa registrará o acidente e emitirá a CAT, quando cabível, conforme a legislação.',
  'Em caso de incêndio, acionar o alarme, usar o extintor apenas se treinado e abandonar a área pelas rotas de fuga até o ponto de encontro.'
];

/* ---------- Auxiliares ---------- */

function normCargoOsEpi_(texto) {
  var t = String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  t = t.replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ');
  var palavras = t.split(/\s+/).filter(function (p) { return p && ['em', 'de', 'da', 'do', 'e', 'terceirizado'].indexOf(p) === -1; });
  return palavras.join(' ');
}

function obterCargoOsPorId_(id) {
  for (var i = 0; i < OS_CARGOS_.length; i++) if (OS_CARGOS_[i].id === id) return OS_CARGOS_[i];
  return null;
}

function identificarCargoOsEpi_(nomeFuncao) {
  var n = normCargoOsEpi_(nomeFuncao);
  if (!n) return null;
  for (var i = 0; i < OS_CARGOS_.length; i++) {
    if (normCargoOsEpi_(OS_CARGOS_[i].n) === n) return OS_CARGOS_[i];
  }
  return null;
}

function obterFuncionarioOsEpi_(funcionarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapaFuncoes = obterMapaFuncoes_();
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) !== String(funcionarioId)) continue;
    var tipoVinculo = dados[i][8] || 'Proprio';
    var nomeFuncao = ehVinculoSimplificado_(tipoVinculo)
      ? (dados[i][9] || '')
      : ((mapaFuncoes[dados[i][3]] && mapaFuncoes[dados[i][3]].nome) || '');
    var adm = '';
    if (dados[i][4]) { try { adm = Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'dd/MM/yyyy'); } catch (eAdm) { adm = ''; } }
    var cpfTxt = String(dados[i][2] || '').replace(/\D/g, '');
    if (cpfTxt && cpfTxt.length < 11) cpfTxt = ('00000000000' + cpfTxt).slice(-11);
    return { id: dados[i][0], nome: dados[i][1], cpf: cpfTxt, nomeFuncao: nomeFuncao, dataAdmissao: adm };
  }
  return null;
}

function secaoOsEpi_(body, texto) {
  var p = body.appendParagraph(texto);
  p.setSpacingBefore(9).setSpacingAfter(3);
  p.editAsText().setFontSize(10).setBold(true).setForegroundColor('#0B1A2E');
  return p;
}

function paragrafoOsEpi_(body, texto, tamanho) {
  var p = body.appendParagraph(texto);
  p.setSpacingBefore(0).setSpacingAfter(3).setAlignment(DocumentApp.HorizontalAlignment.JUSTIFY);
  p.editAsText().setFontSize(tamanho || 9).setBold(false).setForegroundColor('#1C1C1C');
  return p;
}

function listaOsEpi_(body, itens) {
  itens.forEach(function (item) {
    var p = body.appendParagraph('•  ' + item);
    p.setSpacingBefore(0).setSpacingAfter(1.5).setIndentStart(14).setIndentFirstLine(4);
    p.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
    p.editAsText().setFontSize(9).setBold(false).setForegroundColor('#1C1C1C');
  });
}

function formatarTabelaOsEpi_(tabela, larguras, tamanhoFonte, comCabecalho) {
  compactarTabela_(tabela);
  if (comCabecalho) formatarCabecalhoTabela_(tabela);
  for (var r = 0; r < tabela.getNumRows(); r++) {
    var linha = tabela.getRow(r);
    for (var c = 0; c < linha.getNumCells(); c++) {
      var cel = linha.getCell(c);
      cel.setPaddingTop(2).setPaddingBottom(2).setPaddingLeft(4).setPaddingRight(4);
      cel.editAsText().setFontSize(tamanhoFonte);
    }
  }
  for (var k = 0; k < larguras.length; k++) { try { tabela.setColumnWidth(k, larguras[k]); } catch (eLar) { Logger.log('Largura coluna ' + k + ': ' + eLar.message); } }
}

/* ---------- Montagem do documento ---------- */

function montarOrdemServicoEpiPdf_(cargo, funcionario, empresa, pastaForcada) {
  var ges = OS_GES_[cargo.g];
  var comFunc = !!(funcionario && funcionario.id);
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy');
  var nomeArquivo = 'Ordem de Serviço NR-1 - ' + cargo.n + (comFunc ? ' - ' + funcionario.nome : '');
  var doc = criarDocumentoComLetterhead_('tmp-os-nr1-' + Utilities.getUuid(), empresa);
  var body = doc.getBody();

  tituloDocumento_(body, 'ORDEM DE SERVIÇO DE SEGURANÇA E SAÚDE NO TRABALHO').editAsText().setFontSize(14);
  var pSub = subtituloDocumento_(body, 'NR-1, item 1.4.1, alínea "c"  |  GES ' + cargo.g + '  |  ' +
    (empresa.razaoSocial || 'DNP Manutenção Industrial Ltda') + (empresa.cnpj ? '  (CNPJ ' + empresa.cnpj + ')' : ''));
  pSub.setSpacingAfter(6);

  var cpfFmt = '';
  if (comFunc && funcionario.cpf) { try { cpfFmt = formatarCpfEpi_(funcionario.cpf) || String(funcionario.cpf); } catch (eCpf) { cpfFmt = String(funcionario.cpf); } }
  var tabInfo = body.appendTable([
    ['Colaborador', comFunc ? funcionario.nome : '________________________________', 'CPF', comFunc ? (cpfFmt || '—') : '__________________'],
    ['Cargo / função', cargo.n, 'GES (PCMSO)', 'GES ' + cargo.g],
    ['Data de admissão', comFunc ? (funcionario.dataAdmissao || '—') : '____/____/________', 'Emissão', hoje + '  (rev. 00)']
  ]);
  formatarTabelaOsEpi_(tabInfo, [88, 168, 70, 114], 9, false);
  for (var rI = 0; rI < 3; rI++) {
    tabInfo.getRow(rI).getCell(0).editAsText().setBold(true);
    tabInfo.getRow(rI).getCell(2).editAsText().setBold(true);
    tabInfo.getRow(rI).getCell(0).setBackgroundColor('#EEF1F5');
    tabInfo.getRow(rI).getCell(2).setBackgroundColor('#EEF1F5');
  }

  var pIntro = paragrafoOsEpi_(body,
    'Em cumprimento ao item 1.4.1, alínea "c", da NR-1 e aos artigos 157 e 158 da CLT, a empresa emite esta Ordem de Serviço e dá ciência ao trabalhador ' +
    'dos riscos ocupacionais existentes em suas atividades, das medidas de prevenção adotadas, dos exames médicos previstos, ' +
    'dos procedimentos em caso de acidente e das normas de segurança que deve cumprir.');
  pIntro.setSpacingBefore(8);

  secaoOsEpi_(body, '1. DESCRIÇÃO DAS ATIVIDADES DO CARGO');
  paragrafoOsEpi_(body, cargo.a);

  secaoOsEpi_(body, '2. RISCOS OCUPACIONAIS, POSSÍVEIS DANOS À SAÚDE E MEDIDAS DE PREVENÇÃO');
  var linhasRisco = [['Risco ocupacional', 'Grupo', 'Possíveis danos à saúde', 'Medidas de prevenção e controle']];
  ges.riscos.forEach(function (chave) {
    var r = OS_RISCOS_[chave];
    linhasRisco.push([r.nome, r.grupo, r.dano, r.medidas]);
  });
  var tabRisco = body.appendTable(linhasRisco);
  formatarTabelaOsEpi_(tabRisco, [112, 56, 82, 190], 8, true);

  secaoOsEpi_(body, '3. EQUIPAMENTOS DE PROTEÇÃO INDIVIDUAL (EPI), CONFORME NR-6');
  listaOsEpi_(body, ges.epis);
  paragrafoOsEpi_(body, 'Os EPI são fornecidos gratuitamente pela empresa, com Certificado de Aprovação (CA) válido. O uso é obrigatório e a troca deve ser solicitada ao notar dano ou desgaste. A entrega é registrada na Ficha de Controle de EPI.', 8.5);

  secaoOsEpi_(body, '4. TREINAMENTOS E CAPACITAÇÕES EXIGIDOS PARA A FUNÇÃO');
  listaOsEpi_(body, ges.treinamentos);

  secaoOsEpi_(body, '5. EXAMES MÉDICOS OCUPACIONAIS (PCMSO)');
  var linhasEx = [['Exame', 'Periodicidade', 'Quando realizar']];
  ges.exames.forEach(function (chave) { linhasEx.push(OS_EX_[chave]); });
  var tabEx = body.appendTable(linhasEx);
  formatarTabelaOsEpi_(tabEx, [150, 70, 220], 8, true);
  paragrafoOsEpi_(body, 'Os resultados dos exames serão informados ao trabalhador (NR-1, item 1.4.1, alínea "b"). Riscos e exames conforme o ' + OS_REF_PCMSO_ + '.', 8.5).setSpacingBefore(3);

  secaoOsEpi_(body, '6. OBRIGAÇÕES DO TRABALHADOR (NR-1, ITEM 1.4.2)');
  listaOsEpi_(body, OS_OBRIGACOES_);

  secaoOsEpi_(body, '7. PROIBIÇÕES');
  listaOsEpi_(body, OS_PROIBICOES_);

  secaoOsEpi_(body, '8. PROCEDIMENTOS EM CASO DE ACIDENTE OU EMERGÊNCIA (NR-1, ITEM 1.4.1, ALÍNEA "e")');
  listaOsEpi_(body, OS_ACIDENTE_);

  secaoOsEpi_(body, '9. PENALIDADES');
  paragrafoOsEpi_(body,
    'Nos termos do item 1.4.2.1 da NR-1 e do artigo 158 da CLT, constitui ato faltoso a recusa injustificada do empregado à observância desta Ordem de Serviço ' +
    'e ao uso dos EPI fornecidos pela empresa, sujeitando-o às medidas disciplinares previstas na legislação trabalhista.');

  secaoOsEpi_(body, 'TERMO DE CIÊNCIA');
  paragrafoOsEpi_(body,
    'Declaro que recebi esta Ordem de Serviço, que fui informado sobre os riscos ocupacionais da minha função, as medidas de prevenção, os EPI, os exames e os procedimentos de emergência, ' +
    'e que compreendi o seu conteúdo, comprometendo-me a cumpri-lo. Esta Ordem de Serviço será revisada sempre que houver mudança de função, de riscos ou de procedimentos.');
  paragrafoOsEpi_(body, 'Data da ciência: ' + (comFunc ? hoje : '____/____/________')).setSpacingBefore(4).setSpacingAfter(6);

  var nomeResp = EPI_RESPONSAVEL_ENTREGA_;
  var blobsAssinatura = [comFunc ? obterBlobAssinaturaFuncionarioEpi_(funcionario.id) : null, obterBlobAssinaturaEpi_(nomeResp)];
  var tabelaAssinatura = body.appendTable([
    ['', ''],
    ['_______________________________', '_______________________________'],
    [comFunc ? funcionario.nome : 'Nome do colaborador', nomeResp],
    ['Colaborador (ciente)', 'Responsável pela empresa']
  ]);
  tabelaAssinatura.setBorderWidth(0);
  alinharColunas_(tabelaAssinatura, [DocumentApp.HorizontalAlignment.CENTER, DocumentApp.HorizontalAlignment.CENTER]);
  compactarTabelaAssinaturaEpi_(tabelaAssinatura, 56);
  try { tabelaAssinatura.getRow(0).setMinimumHeight(34); } catch (eAlt) { Logger.log('Altura mínima da assinatura: ' + eAlt.message); }
  for (var colImg = 0; colImg < 2; colImg++) {
    var celulaImg = tabelaAssinatura.getRow(0).getCell(colImg);
    var inseriu = blobsAssinatura[colImg] ? inserirAssinaturaEpi_(celulaImg, blobsAssinatura[colImg], 220) : false;
    if (inseriu && assinaturaComLinhaEpi_(blobsAssinatura[colImg])) esvaziarTracoAssinaturaEpi_(tabelaAssinatura.getRow(1).getCell(colImg));
  }
  for (var linhaAss = 2; linhaAss <= 3; linhaAss++) {
    for (var colAss = 0; colAss < 2; colAss++) {
      tabelaAssinatura.getRow(linhaAss).getCell(colAss).editAsText()
        .setFontSize(linhaAss === 2 ? 10 : 9)
        .setForegroundColor(linhaAss === 2 ? '#0B1A2E' : '#6B6B6B');
    }
  }

  doc.saveAndClose();
  var pastaDestino = pastaForcada;
  if (!pastaDestino) {
    var pastaFunc = comFunc ? obterPastaFuncionario_(funcionario.id) : null;
    pastaDestino = pastaFunc ? obterOuCriarPasta_('Ordem de Serviço', pastaFunc) : obterOuCriarPasta_('Ordens de Serviço - Sem Pasta', obterPastaEpi_());
  }
  var pdf = exportarComoPdf_(doc.getId(), nomeArquivo, pastaDestino);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdf;
}

/* ---------- Funções chamadas pela tela ---------- */

function listarCargosOrdemServicoEpi(token) {
  exigirPermissao_(token, 'epi', 'ver');
  return OS_CARGOS_.map(function (c) { return { id: c.id, nome: c.n, ges: c.g }; });
}

function gerarOrdemServicoPdf(token, funcionarioId, cargoId) {
  var usuario = exigirPermissao_(token, 'epi', 'ver');
  var funcionario = obterFuncionarioOsEpi_(funcionarioId);
  if (!funcionario) throw new Error('Funcionário não encontrado.');
  var cargo = cargoId ? obterCargoOsPorId_(cargoId) : identificarCargoOsEpi_(funcionario.nomeFuncao);
  if (!cargo) throw new Error('Não foi possível identificar o cargo "' + (funcionario.nomeFuncao || 'sem função cadastrada') + '" entre os cargos do PCMSO. Selecione o cargo na lista.');
  var empresa = obterConfigEmpresa(token);
  var pdf = montarOrdemServicoEpiPdf_(cargo, funcionario, empresa, null);
  registrarLog_(usuario.id, usuario.email, 'GERAR_ORDEM_SERVICO', funcionarioId);
  return { sucesso: true, url: pdf.getUrl(), nome: pdf.getName(), cargo: cargo.n };
}

function gerarOrdensServicoModelosEpi(token, inicio, quantidade) {
  var usuario = exigirPermissao_(token, 'epi', 'ver');
  var empresa = obterConfigEmpresa(token);
  var pasta = obterOuCriarPasta_('Ordens de Serviço NR-1 (modelos por cargo)', obterPastaEpi_());
  var ini = Math.max(0, Number(inicio) || 0);
  var fim = Math.min(OS_CARGOS_.length, ini + (Number(quantidade) || 5));
  var gerados = [];
  for (var i = ini; i < fim; i++) {
    var nomePdf = 'Ordem de Serviço NR-1 - ' + OS_CARGOS_[i].n + '.pdf';
    var antigos = pasta.getFilesByName(nomePdf);
    while (antigos.hasNext()) antigos.next().setTrashed(true);
    var pdf = montarOrdemServicoEpiPdf_(OS_CARGOS_[i], null, empresa, pasta);
    gerados.push({ nome: pdf.getName(), url: pdf.getUrl() });
  }
  registrarLog_(usuario.id, usuario.email, 'GERAR_OS_MODELOS', ini + '-' + fim);
  return { sucesso: true, gerados: gerados, proximo: fim, total: OS_CARGOS_.length, concluido: fim >= OS_CARGOS_.length, pastaUrl: pasta.getUrl() };
}

/* ---------- Download de todos os documentos de um colaborador (certificados, OS e ficha de EPI) ---------- */

function nomeArquivoColaboradorEpi_(nome, descricao) {
  var limpar = function (t) { return String(t || '').replace(/[\\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim(); };
  return limpar(nome) + '-' + limpar(descricao) + '.pdf';
}

function idDriveDeUrlEpi_(url) {
  var texto = String(url || '');
  var m = texto.match(/\/d\/([-\w]+)/) || texto.match(/[?&]id=([-\w]+)/);
  return m ? m[1] : '';
}

// Monta os PDFs do colaborador. "certificados" = [{ descricao, url }] já emitidos; "entregas" = entregas de EPI.
function montarPacoteDocumentosColaboradorEpi_(funcionarioId, cargoId, empresa, certificados, entregas, pastaForcada) {
  var funcionario = obterFuncionarioOsEpi_(funcionarioId);
  if (!funcionario) throw new Error('Funcionário não encontrado.');
  var arquivos = [];
  var avisos = [];

  function adicionar(descricao, arquivoDrive) {
    var bytes = arquivoDrive.getBlob().getBytes();
    arquivos.push({ nome: nomeArquivoColaboradorEpi_(funcionario.nome, descricao), base64: Utilities.base64Encode(bytes), url: arquivoDrive.getUrl() });
  }

  var nomesUsados = {};
  var totalCert = 0;
  (certificados || []).forEach(function (c) {
    var idArquivo = idDriveDeUrlEpi_(c.url);
    if (!idArquivo) return;
    var descricao = c.descricao;
    if (nomesUsados[descricao]) { nomesUsados[descricao]++; descricao += ' (' + nomesUsados[descricao] + ')'; } else { nomesUsados[descricao] = 1; }
    try { adicionar(descricao, DriveApp.getFileById(idArquivo)); totalCert++; }
    catch (eCert) { avisos.push('Não foi possível abrir o certificado "' + c.descricao + '": ' + eCert.message); }
  });
  if (!totalCert) avisos.push('Nenhum certificado emitido para este colaborador.');

  try {
    var cargo = cargoId ? obterCargoOsPorId_(cargoId) : identificarCargoOsEpi_(funcionario.nomeFuncao);
    if (!cargo) {
      avisos.push('Ordem de Serviço não gerada: cargo "' + (funcionario.nomeFuncao || 'sem função cadastrada') + '" não identificado. Escolha o cargo na lista e tente de novo.');
    } else {
      adicionar('Ordem de Serviço NR-1 - ' + cargo.n, montarOrdemServicoEpiPdf_(cargo, funcionario, empresa, pastaForcada || null));
    }
  } catch (eOs) { avisos.push('Ordem de Serviço não gerada: ' + eOs.message); }

  try {
    if (!entregas || entregas.length === 0) {
      avisos.push('Ficha de EPI não gerada: nenhuma entrega de EPI registrada.');
    } else {
      adicionar('Ficha de EPI', montarFichaEpiPdf_(obterFuncionarioBasico_(funcionarioId), funcionarioId, entregas, empresa, pastaForcada || null));
    }
  } catch (eFicha) { avisos.push('Ficha de EPI não gerada: ' + eFicha.message); }

  return { sucesso: true, funcionario: funcionario.nome, arquivos: arquivos, avisos: avisos };
}

function baixarDocumentosColaboradorEpi(token, funcionarioId, cargoId) {
  var usuario = exigirPermissao_(token, 'epi', 'ver');
  var empresa = obterConfigEmpresa(token);
  var entregas = listarEntregasFuncionario(token, funcionarioId);

  var certificados = [];
  var dadosPart = obterDadosAba_(CONFIG.ABAS.EPI_PARTICIPANTES);
  for (var i = 1; i < dadosPart.length; i++) {
    if (String(dadosPart[i][2]) !== String(funcionarioId) || !dadosPart[i][4]) continue;
    var turma = obterTurma(token, dadosPart[i][1]);
    var descricao = 'Certificado ' + turma.nomeTreinamento + (turma.modalidade ? ' (' + turma.modalidade + ')' : '') +
      (turma.dataInicio ? ' ' + formatarDataBr_(turma.dataInicio).replace(/\//g, '-') : '');
    certificados.push({ descricao: descricao, url: dadosPart[i][4] });
  }

  var resultado = montarPacoteDocumentosColaboradorEpi_(funcionarioId, cargoId, empresa, certificados, entregas);
  registrarLog_(usuario.id, usuario.email, 'BAIXAR_DOCUMENTOS_COLABORADOR_EPI', funcionarioId);
  return resultado;
}
