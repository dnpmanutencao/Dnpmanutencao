function obterConfigEmpresa(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var linha = obterDadosAba_(CONFIG.ABAS.EMPRESA)[1];
  return {
    razaoSocial: linha[1] || '', nomeFantasia: linha[2] || '', cnpj: linha[3] || '',
    crea: linha[4] || '', im: linha[5] || '', endereco: linha[6] || '',
    cidade: linha[7] || '', estado: linha[8] || '', email: linha[9] || '',
    site: linha[10] || '', telefone: linha[11] || '',
    responsavelNome: linha[12] || '', responsavelCargo: linha[13] || '',
    responsavelTelefone: linha[14] || '', responsavelEmail: linha[15] || '',
    horarioSegQuiInicio: formatarHora_(linha[16]), horarioSegQuiFim: formatarHora_(linha[17]),
    horarioSexInicio: formatarHora_(linha[18]), horarioSexFim: formatarHora_(linha[19])
  };
}

function obterDadosConfigEmpresa(token) {
  return {
    empresa: obterConfigEmpresa(token),
    tiposDocumento: listarTiposDocumentoEmpresa(token),
    documentos: listarDocumentosEmpresa(token)
  };
}

function formatarHora_(valor) {
  if (!valor) return '';
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'HH:mm');
  return String(valor);
}

function salvarConfigEmpresa(token, dados) {
  exigirPermissao_(token, 'usuarios', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EMPRESA);
  aba.getRange(2, 2, 1, 19).setValues([[
    dados.razaoSocial || '', dados.nomeFantasia || '', dados.cnpj || '',
    dados.crea || '', dados.im || '', dados.endereco || '',
    dados.cidade || '', dados.estado || '', dados.email || '',
    dados.site || '', dados.telefone || '',
    dados.responsavelNome || '', dados.responsavelCargo || '',
    dados.responsavelTelefone || '', dados.responsavelEmail || '',
    dados.horarioSegQuiInicio || '', dados.horarioSegQuiFim || '',
    dados.horarioSexInicio || '', dados.horarioSexFim || ''
  ]]);
  aba.getRange(2, 21).setValue(new Date());
  invalidarCacheAba_(CONFIG.ABAS.EMPRESA);
  return { sucesso: true };
}

// ---------- Documentos da Empresa ----------

function listarTiposDocumentoEmpresa(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.TIPOS_DOCUMENTO_EMPRESA);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nome: dados[i][1], categoria: dados[i][2], ordem: Number(dados[i][3]) || 0 });
  }
  lista.sort(function (a, b) { return a.ordem - b.ordem; });
  return lista;
}

function listarDocumentosEmpresa(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.EMPRESA_DOCUMENTOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var validadeIso = dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'yyyy-MM-dd') : '';
    var dias = validadeIso ? diasParaVencer_(validadeIso) : null;
    lista.push({
      id: dados[i][0], tipoDocumento: dados[i][1], arquivoId: dados[i][2], nomeArquivo: dados[i][3],
      urlDownload: dados[i][2] ? ('https://drive.google.com/uc?export=download&id=' + dados[i][2]) : '',
      validade: validadeIso,
      dataUpload: dados[i][5] ? Utilities.formatDate(new Date(dados[i][5]), 'GMT', 'dd/MM/yyyy') : '',
      diasParaVencer: dias, alerta: dias !== null && dias <= 30
    });
  }
  lista.sort(function (a, b) { return a.tipoDocumento.localeCompare(b.tipoDocumento); });
  return lista;
}

function anexarDocumentoEmpresa(token, dados) {
  var usuario = exigirPermissao_(token, 'usuarios', 'editar');
  if (!dados || !String(dados.tipoDocumento || '').trim()) throw new Error('Selecione o tipo de documento.');
  if (!dados.arquivo || !dados.arquivo.data) throw new Error('Selecione o arquivo para anexar.');

  var pastaDocumentos = obterPastaPorChave_('PASTA_DOCUMENTOS_EMPRESA_ID');
  var bytes = Utilities.base64Decode(dados.arquivo.data);
  var blob = Utilities.newBlob(bytes, dados.arquivo.mimeType, dados.arquivo.nome || 'documento');
  var arquivo = pastaDocumentos.createFile(blob);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EMPRESA_DOCUMENTOS);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, dados.tipoDocumento.trim(), arquivo.getId(), arquivo.getName(),
    dados.validade ? new Date(dados.validade) : '', new Date(), usuario.id
  ]);
  invalidarCacheAba_(CONFIG.ABAS.EMPRESA_DOCUMENTOS);

  registrarLog_(usuario.id, usuario.email, 'ANEXAR_DOCUMENTO_EMPRESA', dados.tipoDocumento);
  return { sucesso: true, id: novoId };
}

function excluirDocumentoEmpresa(token, documentoId) {
  exigirPermissao_(token, 'usuarios', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EMPRESA_DOCUMENTOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(documentoId)) {
      var arquivoId = valores[i][2];
      if (arquivoId) {
        try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e) { /* arquivo já removido */ }
      }
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.EMPRESA_DOCUMENTOS);
      return { sucesso: true };
    }
  }
  throw new Error('Documento não encontrado.');
}

// ================== PASTA "DNP - Documentos da Empresa" (fora do sistema) ==================
// Consulta e download pelo app DNP Gestão. O arquivo passa pelo servidor (base64),
// então funciona para quem não tem acesso direto ao Drive. Só baixa arquivos desta pasta.
var PASTA_DOCS_EMPRESA_ID = '1aWrqJc59NfKRbjsoUEAgPE0tTrvLXT9H';

function listarPastaDocumentosEmpresa(token) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var it = DriveApp.getFolderById(PASTA_DOCS_EMPRESA_ID).getFiles(), lista = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    lista.push({
      id: f.getId(), nome: f.getName(), tamanho: f.getSize(), mime: f.getMimeType(),
      atualizado: Utilities.formatDate(f.getLastUpdated(), Session.getScriptTimeZone(), 'dd/MM/yyyy')
    });
  }
  lista.sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }); });
  return lista;
}

function baixarArquivoDocumentosEmpresa(token, arquivoId) {
  exigirPermissao_(token, 'usuarios', 'ver');
  var f = DriveApp.getFileById(String(arquivoId || ''));
  var pais = f.getParents(), naPasta = false;
  while (pais.hasNext()) { if (pais.next().getId() === PASTA_DOCS_EMPRESA_ID) naPasta = true; }
  if (!naPasta || f.isTrashed()) throw new Error('Este arquivo não está na pasta de documentos da empresa.');
  if (f.getSize() > 25 * 1024 * 1024) throw new Error('Arquivo grande demais para baixar pelo app (mais de 25 MB).');
  var b = f.getBlob();
  return { nome: f.getName(), mime: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) };
}
