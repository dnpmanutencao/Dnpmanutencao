function listarClientes(token) {
  exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.CLIENTES);
  var contatos = obterDadosAba_(CONFIG.ABAS.CONTATOS);
  var contagem = {};
  for (var c = 1; c < contatos.length; c++) {
    var cid = contatos[c][1];
    contagem[cid] = (contagem[cid] || 0) + 1;
  }

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({
      id: dados[i][0], cnpj: dados[i][1], nomeEmpresa: dados[i][2],
      portal: dados[i][3], portalOutro: dados[i][4], status: dados[i][5],
      cidade: dados[i][8] || '', estado: dados[i][9] || '',
      totalContatos: contagem[dados[i][0]] || 0
    });
  }
  return lista;
}

function obterCliente(token, clienteId) {
  exigirPermissao_(token, 'crm', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.CLIENTES);

  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(clienteId)) {
      var pastaId = dados[i][6];
      var pastaUrl = pastaId ? ('https://drive.google.com/drive/folders/' + pastaId) : '';
      return {
        id: dados[i][0], cnpj: dados[i][1], nomeEmpresa: dados[i][2],
        portal: dados[i][3], portalOutro: dados[i][4], status: dados[i][5],
        cidade: dados[i][8] || '', estado: dados[i][9] || '',
        pastaUrl: pastaUrl
      };
    }
  }
  throw new Error('Cliente não encontrado.');
}

// Consulta a Receita Federal (via BrasilAPI, gratuita e sem chave) pelo CNPJ e devolve os
// dados que o formulário já sabe preencher (nome, cidade, UF) — não grava nada, só pré-
// preenche o formulário; quem confirma/edita e salva continua sendo o usuário.
function consultarCnpj(token, cnpj) {
  exigirPermissao_(token, 'crm', 'ver');
  var cnpjLimpo = String(cnpj || '').replace(/\D/g, '');
  if (cnpjLimpo.length !== 14) throw new Error('CNPJ inválido — precisa ter 14 dígitos.');

  var resposta = UrlFetchApp.fetch('https://brasilapi.com.br/api/cnpj/v1/' + cnpjLimpo, { muteHttpExceptions: true });
  var codigo = resposta.getResponseCode();
  if (codigo === 404) throw new Error('CNPJ não encontrado na Receita Federal.');
  if (codigo !== 200) throw new Error('Não foi possível consultar o CNPJ agora. Tente novamente em instantes.');

  var dados = JSON.parse(resposta.getContentText());
  return {
    nomeEmpresa: dados.razao_social || dados.nome_fantasia || '',
    cidade: dados.municipio || '',
    estado: dados.uf || '',
    situacao: dados.descricao_situacao_cadastral || ''
  };
}

function criarCliente(token, dados) {
  exigirPermissao_(token, 'crm', 'criar');
  if (!dados || !String(dados.nomeEmpresa || '').trim()) {
    throw new Error('Informe o nome da empresa.');
  }

  var cnpjLimpo = String(dados.cnpj || '').replace(/\D/g, '');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CLIENTES);
  var existentes = aba.getDataRange().getValues();
  if (cnpjLimpo) {
    for (var i = 1; i < existentes.length; i++) {
      if (String(existentes[i][1]).replace(/\D/g, '') === cnpjLimpo) {
        throw new Error('Já existe um cliente cadastrado com este CNPJ.');
      }
    }
  }

  var pastaClientes = obterPastaPorChave_('PASTA_CLIENTES_ID');
  var nomePasta = dados.nomeEmpresa.trim() + (cnpjLimpo ? ' - ' + formatarCnpj_(cnpjLimpo) : '');
  var pastaCliente = pastaClientes.createFolder(nomePasta);
  pastaCliente.createFolder('Propostas');
  pastaCliente.createFolder('Projetos');

  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, cnpjLimpo, dados.nomeEmpresa.trim(), dados.portal || 'Nenhum',
    dados.portalOutro || '', dados.status || 'Prospecto', pastaCliente.getId(), new Date(),
    (dados.cidade || '').trim(), (dados.estado || '').trim()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.CLIENTES);
  _MAPA_CLIENTES_CACHE_ = null;

  var solicitante = validarSessao(token).usuario;
  registrarLog_(solicitante.id, solicitante.email, 'CRIAR_CLIENTE', dados.nomeEmpresa);

  return { sucesso: true, id: novoId };
}

function editarCliente(token, clienteId, dados) {
  exigirPermissao_(token, 'crm', 'editar');
  if (!dados || !String(dados.nomeEmpresa || '').trim()) {
    throw new Error('Informe o nome da empresa.');
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CLIENTES);
  var valores = aba.getDataRange().getValues();
  var cnpjLimpo = String(dados.cnpj || '').replace(/\D/g, '');

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(clienteId)) {
      if (cnpjLimpo) {
        for (var j = 1; j < valores.length; j++) {
          if (j !== i && String(valores[j][1]).replace(/\D/g, '') === cnpjLimpo) {
            throw new Error('Já existe outro cliente cadastrado com este CNPJ.');
          }
        }
      }
      aba.getRange(i + 1, 2, 1, 5).setValues([[
        cnpjLimpo, dados.nomeEmpresa.trim(), dados.portal || 'Nenhum',
        dados.portalOutro || '', dados.status || 'Prospecto'
      ]]);
      aba.getRange(i + 1, 9, 1, 2).setValues([[(dados.cidade || '').trim(), (dados.estado || '').trim()]]);
      invalidarCacheAba_(CONFIG.ABAS.CLIENTES);
      _MAPA_CLIENTES_CACHE_ = null;
      var solicitante = validarSessao(token).usuario;
      registrarLog_(solicitante.id, solicitante.email, 'EDITAR_CLIENTE', dados.nomeEmpresa);
      return { sucesso: true };
    }
  }
  throw new Error('Cliente não encontrado.');
}

function alternarStatusCliente(token, clienteId, ativo) {
  exigirPermissao_(token, 'crm', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CLIENTES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(clienteId)) {
      aba.getRange(i + 1, 6).setValue(ativo ? 'Ativo' : 'Inativo');
      invalidarCacheAba_(CONFIG.ABAS.CLIENTES);
      _MAPA_CLIENTES_CACHE_ = null;
      return { sucesso: true };
    }
  }
  throw new Error('Cliente não encontrado.');
}

// Só permite excluir de vez um cliente que nunca teve orçamento nem projeto — caso
// contrário a exclusão quebraria o histórico. Para esses casos, o usuário deve marcar o
// cliente como Inativo em vez de excluir (some das listas ativas, mas nada é perdido).
function clienteTemOrcamentoOuProjeto_(clienteId) {
  var dadosOrc = obterDadosAba_(CONFIG.ABAS.ORCAMENTOS);
  for (var o = 1; o < dadosOrc.length; o++) {
    if (String(dadosOrc[o][1]) === String(clienteId)) return true;
  }
  var dadosProj = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  for (var p = 1; p < dadosProj.length; p++) {
    if (String(dadosProj[p][2]) === String(clienteId)) return true;
  }
  return false;
}

function excluirCliente(token, clienteId) {
  var usuario = exigirPermissao_(token, 'crm', 'excluir');
  if (clienteTemOrcamentoOuProjeto_(clienteId)) {
    throw new Error('Este cliente já tem orçamentos ou projetos cadastrados e não pode ser excluído. Marque-o como Inativo em vez disso.');
  }

  var planilha = obterPlanilha_();

  var abaContatos = planilha.getSheetByName(CONFIG.ABAS.CONTATOS);
  var valoresContatos = abaContatos.getDataRange().getValues();
  for (var c = valoresContatos.length - 1; c >= 1; c--) {
    if (String(valoresContatos[c][1]) === String(clienteId)) abaContatos.deleteRow(c + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.CONTATOS);

  var abaClientes = planilha.getSheetByName(CONFIG.ABAS.CLIENTES);
  var valoresClientes = abaClientes.getDataRange().getValues();
  for (var i = 1; i < valoresClientes.length; i++) {
    if (String(valoresClientes[i][0]) === String(clienteId)) {
      var pastaId = valoresClientes[i][6];
      if (pastaId) { try { DriveApp.getFolderById(pastaId).setTrashed(true); } catch (e) { /* pasta já removida */ } }
      abaClientes.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.CLIENTES);
      _MAPA_CLIENTES_CACHE_ = null;
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_CLIENTE', valoresClientes[i][2]);
      return { sucesso: true };
    }
  }
  throw new Error('Cliente não encontrado.');
}

function obterPastaClientePorId_(clienteId) {
  var dados = obterDadosAba_(CONFIG.ABAS.CLIENTES);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(clienteId)) {
      var pastaId = dados[i][6];
      if (!pastaId) return null;
      try { return DriveApp.getFolderById(pastaId); } catch (e) { return null; }
    }
  }
  return null;
}

function formatarCnpj_(cnpj) {
  if (cnpj.length !== 14) return cnpj;
  return cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
}
