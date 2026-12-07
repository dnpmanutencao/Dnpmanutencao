function inicializarSistema() {
  var props = PropertiesService.getScriptProperties();

  var pastaRaiz = obterOuCriarPasta_(CONFIG.PASTAS.RAIZ, DriveApp.getRootFolder());
  var pastaSistema = obterOuCriarPasta_(CONFIG.PASTAS.SISTEMA, pastaRaiz);
  var pastaClientes = obterOuCriarPasta_(CONFIG.PASTAS.CLIENTES, pastaRaiz);
  var pastaFinanceiro = obterOuCriarPasta_(CONFIG.PASTAS.FINANCEIRO, pastaRaiz);
  var pastaRH = obterOuCriarPasta_(CONFIG.PASTAS.RH, pastaRaiz);
  var pastaDocumentosEmpresa = obterOuCriarPasta_(CONFIG.PASTAS.DOCUMENTOS_EMPRESA, pastaRaiz);

  props.setProperties({
    PASTA_RAIZ_ID: pastaRaiz.getId(),
    PASTA_SISTEMA_ID: pastaSistema.getId(),
    PASTA_CLIENTES_ID: pastaClientes.getId(),
    PASTA_FINANCEIRO_ID: pastaFinanceiro.getId(),
    PASTA_RH_ID: pastaRH.getId(),
    PASTA_DOCUMENTOS_EMPRESA_ID: pastaDocumentosEmpresa.getId()
  });

  var planilha = obterOuCriarPlanilha_(pastaSistema);
  props.setProperty('PLANILHA_ID', planilha.getId());

  criarAbasBase_(planilha);
  semearPerfis_(planilha);
  var senhaTemporaria = semearAdmin_(planilha);

  Logger.log('Sistema inicializado com sucesso.');
  Logger.log('Planilha de dados: ' + planilha.getUrl());
  Logger.log('Pasta raiz no Drive: ' + pastaRaiz.getUrl());
  if (senhaTemporaria) {
    Logger.log('=== CREDENCIAIS DO ADMINISTRADOR (troque a senha após o primeiro login) ===');
    Logger.log('Email: ' + CONFIG.ADMIN_EMAIL_PADRAO);
    Logger.log('Senha temporária: ' + senhaTemporaria);
  } else {
    Logger.log('Usuário administrador já existia — nenhuma nova senha foi gerada.');
  }
}

function obterOuCriarPasta_(nome, pastaPai) {
  var it = pastaPai.getFoldersByName(nome);
  if (it.hasNext()) return it.next();
  return pastaPai.createFolder(nome);
}

function obterOuCriarPlanilha_(pastaSistema) {
  var props = PropertiesService.getScriptProperties();
  var idExistente = props.getProperty('PLANILHA_ID');
  if (idExistente) {
    try { return SpreadsheetApp.openById(idExistente); } catch (e) { /* segue para recriar */ }
  }
  var arquivos = pastaSistema.getFilesByName(CONFIG.NOME_PLANILHA);
  if (arquivos.hasNext()) {
    return SpreadsheetApp.open(arquivos.next());
  }
  var planilha = SpreadsheetApp.create(CONFIG.NOME_PLANILHA);
  var arquivo = DriveApp.getFileById(planilha.getId());
  pastaSistema.addFile(arquivo);
  DriveApp.getRootFolder().removeFile(arquivo);
  return planilha;
}

function criarAbasBase_(planilha) {
  criarAba_(planilha, CONFIG.ABAS.USUARIOS, ['ID', 'Nome', 'Email', 'SenhaHash', 'Salt', 'PerfilID', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.PERFIS, ['ID', 'Nome', 'Permissoes']);
  criarAba_(planilha, CONFIG.ABAS.SESSOES, ['Token', 'UsuarioID', 'CriadoEm', 'ExpiraEm']);
  criarAba_(planilha, CONFIG.ABAS.LOG_ACESSOS, ['Timestamp', 'UsuarioID', 'Email', 'Acao', 'Detalhes']);
  var abaClientes = criarAba_(planilha, CONFIG.ABAS.CLIENTES, ['ID', 'CNPJ', 'NomeEmpresa', 'Portal', 'PortalOutro', 'Status', 'PastaID', 'CriadoEm']);
  abaClientes.getRange('B2:B10000').setNumberFormat('@');

  var abaContatos = criarAba_(planilha, CONFIG.ABAS.CONTATOS, ['ID', 'ClienteID', 'Nome', 'Profissao', 'Telefone', 'Email', 'Principal', 'CriadoEm']);
  abaContatos.getRange('E2:E10000').setNumberFormat('@');
  abaContatos.getRange('F2:F10000').setNumberFormat('@');

  criarAba_(planilha, CONFIG.ABAS.ITENS_MAO_DE_OBRA, ['ID', 'Codigo', 'Nome', 'Unidade', 'CustoUnitario', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.ITENS_MATERIAL, ['ID', 'Codigo', 'Nome', 'Unidade', 'CustoUnitario', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.COMPOSICOES, ['ID', 'Codigo', 'Nome', 'Descricao', 'Unidade', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.COMPOSICAO_ITENS, ['ID', 'ComposicaoID', 'TipoItem', 'ItemID', 'Quantidade']);

  var abaConfigBDI = criarAba_(planilha, CONFIG.ABAS.CONFIG_BDI, ['ID', 'Imposto', 'TaxaAdministrativa', 'TaxaEngenharia', 'LucroEsperado', 'AtualizadoEm']);
  if (abaConfigBDI.getLastRow() === 1) {
    abaConfigBDI.appendRow(['1', 0, 0, 0, 0, new Date()]);
  }

  criarAba_(planilha, CONFIG.ABAS.ORCAMENTOS, ['ID', 'ClienteID', 'Titulo', 'Status', 'CriadoPor', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.PROPOSTAS_GERADAS, [
    'ID', 'OrcamentoID', 'Revisao', 'ComercialArquivoID', 'ComercialNome',
    'TecnicaArquivoID', 'TecnicaNome', 'CriadoPor', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.ORCAMENTO_ITENS, ['ID', 'OrcamentoID', 'TipoItem', 'ReferenciaID', 'Descricao', 'Quantidade', 'ImpostoOverride', 'TaxaAdmOverride', 'TaxaEngOverride', 'LucroOverride', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.PROJETOS, ['ID', 'OrcamentoID', 'ClienteID', 'Titulo', 'Status', 'ResponsavelTecnico', 'DataInicio', 'PrazoExecucao', 'ValorContrato', 'PercentualConcluido', 'PastaID', 'CriadoPor', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.PROJETO_ETAPAS, ['ID', 'ProjetoID', 'EtapaID', 'Ordem', 'DataInicioPrevista', 'DataFimPrevista', 'DataInicioReal', 'DataFimReal', 'PercentualConcluido', 'ApontarPorHoras']);
  criarAba_(planilha, CONFIG.ABAS.DIARIOS_OBRA, ['ID', 'ProjetoID', 'Numero', 'Data', 'Clima', 'Efetivo', 'Atividades', 'Ocorrencias', 'Fotos', 'CriadoPor', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.DIARIO_ETAPAS, ['ID', 'DiarioID', 'ProjetoEtapaID', 'Descricao', 'PercentualAcumulado', 'Medido', 'MedicaoID']);
  criarAba_(planilha, CONFIG.ABAS.DIARIO_ETAPA_ITENS, ['ID', 'DiarioEtapaID', 'OrcamentoItemID', 'Descricao', 'Unidade', 'QuantidadeVendida', 'Quantidade']);
  criarAba_(planilha, CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS, ['ID', 'ProjetoEtapaID', 'OrcamentoItemID', 'FuncionarioID']);
  criarAba_(planilha, CONFIG.ABAS.MEDICOES, ['ID', 'ProjetoID', 'Numero', 'PeriodoInicio', 'PeriodoFim', 'Status', 'ValorTotal', 'CriadoPor', 'CriadoEm', 'Desconto', 'Acrescimo']);
  criarAba_(planilha, CONFIG.ABAS.MEDICAO_ITENS, ['ID', 'MedicaoID', 'DiarioEtapaID', 'ProjetoEtapaID', 'Descricao', 'PercentualAnterior', 'PercentualAtual', 'ValorContratado', 'ValorMedido']);
  criarAba_(planilha, CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES, ['ID', 'MedicaoID', 'DiarioEtapaID', 'OrcamentoItemID', 'Descricao', 'Unidade', 'QuantidadeVendida', 'Quantidade']);

  var abaEncargos = criarAba_(planilha, CONFIG.ABAS.CONFIG_ENCARGOS_RH, ['ID', 'Nome', 'Percentual', 'Ordem']);
  if (abaEncargos.getLastRow() === 1) {
    var encargosPadrao = [
      ['13º Salário', 8.33], ['Férias + 1/3', 11.11], ['FGTS', 8],
      ['Multa FGTS (rescisão)', 4], ['INSS Patronal', 20], ['RAT/SAT', 3],
      ['Sistema S (Sesi/Senai/Sebrae/Incra)', 5.8], ['Aviso Prévio (provisão)', 1.32]
    ];
    encargosPadrao.forEach(function (e, idx) {
      abaEncargos.appendRow([Utilities.getUuid(), e[0], e[1], idx + 1]);
    });
  }

  criarAba_(planilha, CONFIG.ABAS.FUNCOES, [
    'ID', 'Nome', 'SalarioHora', 'FerramentasAnual', 'AsoAnual', 'EpiAnual',
    'UniformeAnual', 'BeneficiosMensal', 'Ativo', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.FUNCIONARIOS, [
    'ID', 'Nome', 'CPF', 'FuncaoID', 'DataAdmissao', 'Ativo', 'PastaID', 'CriadoEm',
    'TipoVinculo', 'FuncaoDescricao', 'ValorPagamentoHora', 'FerramentasAnualTerceirizado', 'EpiAnualTerceirizado',
    'BeneficioMensalTerceirizado', 'RefeicaoDiariaTerceirizado', 'SalarioHoraOverride'
  ]);

  var abaTiposDoc = criarAba_(planilha, CONFIG.ABAS.TIPOS_DOCUMENTO_FUNCIONARIO, ['ID', 'Nome', 'Categoria', 'Ordem']);
  if (abaTiposDoc.getLastRow() === 1) {
    var tiposPadrao = [
      ['Documento de identidade (RG)', 'Documentação Pessoal'],
      ['CPF', 'Documentação Pessoal'],
      ['Comprovante de residência atualizado', 'Documentação Pessoal'],
      ['Título de eleitor', 'Documentação Pessoal'],
      ['Certificado de reservista', 'Documentação Pessoal'],
      ['Carteira de Trabalho (CTPS)', 'Documentação Pessoal'],
      ['PIS/PASEP', 'Documentação Pessoal'],
      ['Foto 3x4 recente', 'Documentação Pessoal'],
      ['Dados bancários para pagamento', 'Documentação Pessoal'],
      ['Contrato de trabalho assinado', 'Documentação Trabalhista e Previdenciária'],
      ['Exame admissional (ASO) NR-07', 'Documentação Trabalhista e Previdenciária'],
      ['Ficha de registro do empregado', 'Documentação Trabalhista e Previdenciária'],
      ['Comprovante de escolaridade', 'Documentação Trabalhista e Previdenciária'],
      ['Comprovante de vacinação', 'Documentação Trabalhista e Previdenciária'],
      ['Certificado de integração de segurança do trabalho', 'Treinamentos e Capacitações'],
      ['NR-35 – Trabalho em Altura', 'Treinamentos e Capacitações'],
      ['NR-33 – Espaço Confinado', 'Treinamentos e Capacitações'],
      ['NR-20 – Inflamáveis e Combustíveis', 'Treinamentos e Capacitações'],
      ['NR-10 – Segurança em Instalações Elétricas', 'Treinamentos e Capacitações'],
      ['NR-11 – Transporte de Materiais', 'Treinamentos e Capacitações'],
      ['NR-12 – Segurança em Máquinas e Equipamentos', 'Treinamentos e Capacitações'],
      ['NR-13 – Caldeiras e Vasos de Pressão', 'Treinamentos e Capacitações'],
      ['Treinamento de primeiros socorros', 'Treinamentos e Capacitações'],
      ['Treinamento de combate a incêndio', 'Treinamentos e Capacitações'],
      ['Certificado de operador de equipamentos', 'Treinamentos e Capacitações'],
      ['Habilitação (CNH)', 'Treinamentos e Capacitações'],
      ['Ficha de entrega de EPIs assinada', 'EPIs e Uniformes'],
      ['Certificado de Aprovação (CA) dos EPIs', 'EPIs e Uniformes'],
      ['Uniforme e calçado de segurança', 'EPIs e Uniformes']
    ];
    tiposPadrao.forEach(function (t, idx) {
      abaTiposDoc.appendRow([Utilities.getUuid(), t[0], t[1], idx + 1]);
    });
  }

  criarAba_(planilha, CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS, [
    'ID', 'FuncionarioID', 'TipoDocumento', 'ArquivoID', 'NomeArquivo', 'DataValidade', 'DataUpload', 'CriadoPor'
  ]);
  criarAba_(planilha, CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS, [
    'ID', 'FuncionarioID', 'Valor', 'Data', 'MesReferencia', 'Observacao', 'LancamentoFinanceiroID', 'CriadoPor', 'CriadoEm', 'DescontadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.DIARIO_MAO_DE_OBRA, ['ID', 'DiarioID', 'FuncionarioID', 'Horas', 'CustoHora', 'CustoTotal']);

  var abaTiposDocEmpresa = criarAba_(planilha, CONFIG.ABAS.TIPOS_DOCUMENTO_EMPRESA, ['ID', 'Nome', 'Categoria', 'Ordem']);
  if (abaTiposDocEmpresa.getLastRow() === 1) {
    var tiposDocEmpresaPadrao = [
      ['CNPJ ativo e comprovante de situação cadastral', 'Documentação Legal e Cadastral'],
      ['Inscrição Estadual e Municipal', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Débitos (CND) – Federal', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Débitos (CND) – Estadual', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Débitos (CND) – Municipal', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Débitos Trabalhistas (CNDT)', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Débitos do FGTS (CRF/CEF)', 'Documentação Legal e Cadastral'],
      ['Certidão Negativa de Falência e Recuperação Judicial', 'Documentação Legal e Cadastral'],
      ['Alvará de Funcionamento', 'Documentação Legal e Cadastral'],
      ['Contrato Social e alterações (ou comprovante de MEI)', 'Documentação Legal e Cadastral'],
      ['Comprovante de endereço da empresa', 'Documentação Legal e Cadastral'],
      ['Certificado de Regularidade do FGTS (CRF)', 'Documentação Legal e Cadastral'],
      ['PGR (Programa de Gerenciamento de Riscos) - NR-01', 'Documentação de Segurança e Saúde Ocupacional'],
      ['PCMSO (Programa de Controle Médico de Saúde Ocupacional) - NR-07', 'Documentação de Segurança e Saúde Ocupacional'],
      ['LTCAT (Laudo Técnico das Condições Ambientais de Trabalho)', 'Documentação de Segurança e Saúde Ocupacional'],
      ['PCA (Programa de Conservação Auditiva)', 'Documentação de Segurança e Saúde Ocupacional'],
      ['Mapa de Riscos Ambientais', 'Documentação de Segurança e Saúde Ocupacional'],
      ['Certificado de capacitação em NR-35', 'Documentação de Segurança e Saúde Ocupacional'],
      ['Certificado de capacitação em NR-33', 'Documentação de Segurança e Saúde Ocupacional'],
      ['Certificado de capacitação em NR-20', 'Documentação de Segurança e Saúde Ocupacional'],
      ['ART (Anotação de Responsabilidade Técnica)', 'Documentação de Responsabilidade Técnica'],
      ['Registro do responsável técnico no CREA/CAU', 'Documentação de Responsabilidade Técnica'],
      ['Certificado de capacitação técnica da empresa', 'Documentação de Responsabilidade Técnica']
    ];
    tiposDocEmpresaPadrao.forEach(function (t, idx) {
      abaTiposDocEmpresa.appendRow([Utilities.getUuid(), t[0], t[1], idx + 1]);
    });
  }
  criarAba_(planilha, CONFIG.ABAS.EMPRESA_DOCUMENTOS, ['ID', 'TipoDocumento', 'ArquivoID', 'NomeArquivo', 'DataValidade', 'DataUpload', 'CriadoPor']);

  criarAba_(planilha, CONFIG.ABAS.LANCAMENTOS_FINANCEIROS, [
    'ID', 'Tipo', 'Categoria', 'ProjetoID', 'Descricao', 'ValorTotal', 'DataLancamento', 'DataVencimento',
    'Status', 'DataBaixa', 'FornecedorCliente', 'OrigemTipo', 'OrigemID', 'CriadoPor', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.REQUISICOES_COMPRA, [
    'ID', 'ProjetoID', 'Numero', 'Data', 'SolicitadoPor', 'Descricao', 'Quantidade', 'Unidade',
    'Urgencia', 'Status', 'Observacoes', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.CUSTOS_FIXOS, ['ID', 'Nome', 'Categoria', 'ValorMensal', 'DiaVencimento', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.REQUISICOES, [
    'ID', 'Numero', 'ProjetoID', 'ItemID', 'Descricao', 'Quantidade', 'Unidade', 'ValorEstimado', 'Data',
    'ResponsavelID', 'SolicitanteID', 'Status', 'CienciaPor', 'CienciaEm',
    'FormaPagamento', 'PagoPor', 'PagoEm', 'LancamentoID', 'CriadoEm',
    'TipoDestino', 'ClienteID', 'Observacoes'
  ]);
  criarAba_(planilha, CONFIG.ABAS.REEMBOLSOS, [
    'ID', 'Numero', 'ProjetoID', 'Descricao', 'Valor', 'Data', 'FormaPagamento',
    'ResponsavelID', 'SolicitanteID', 'Status', 'CienciaPor', 'CienciaEm',
    'PagoPor', 'PagoEm', 'LancamentoID', 'CriadoEm',
    'TipoDestino', 'ClienteID', 'Observacoes'
  ]);
  criarAba_(planilha, CONFIG.ABAS.OPORTUNIDADES, [
    'ID', 'ClienteID', 'ContatoID', 'Titulo', 'Etapa', 'ValorEstimado', 'OrigemLead',
    'ResponsavelID', 'DataPrevisaoFechamento', 'OrcamentoID', 'MotivoPerda',
    'CriadoPor', 'CriadoEm', 'AtualizadoEm', 'DataFechamento'
  ]);
  criarAba_(planilha, CONFIG.ABAS.ATIVIDADES_CRM, [
    'ID', 'OportunidadeID', 'ClienteID', 'Tipo', 'Titulo', 'Descricao', 'DataHora',
    'ResponsavelID', 'Concluida', 'DataConclusao', 'CriadoPor', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.HISTORICO_CRM, [
    'ID', 'ClienteID', 'OportunidadeID', 'Tipo', 'Descricao', 'AutorID', 'CriadoEm'
  ]);

  var abasPadrao = ['Sheet1', 'Página1', 'Planilha1'];
  if (planilha.getSheets().length > 4) {
    abasPadrao.forEach(function (nome) {
      var aba = planilha.getSheetByName(nome);
      if (aba) planilha.deleteSheet(aba);
    });
  }
}

function criarAba_(planilha, nome, cabecalhos) {
  var aba = planilha.getSheetByName(nome);
  if (!aba) aba = planilha.insertSheet(nome);
  if (aba.getLastRow() === 0) {
    aba.appendRow(cabecalhos);
    aba.setFrozenRows(1);
    aba.getRange(1, 1, 1, cabecalhos.length).setFontWeight('bold');
  }
  return aba;
}

function semearPerfis_(planilha) {
  var aba = planilha.getSheetByName(CONFIG.ABAS.PERFIS);
  if (aba.getLastRow() > 1) return;

  var permissoesTotais = {};
  CONFIG.MODULOS.forEach(function (m) {
    permissoesTotais[m] = { ver: true, criar: true, editar: true, excluir: true };
  });
  aba.appendRow(['1', 'Administrador', JSON.stringify(permissoesTotais)]);

  var permissoesBasicas = {};
  CONFIG.MODULOS.forEach(function (m) {
    permissoesBasicas[m] = { ver: false, criar: false, editar: false, excluir: false };
  });

  var perfilVendas = clonarPermissoes_(permissoesBasicas);
  perfilVendas.crm = { ver: true, criar: true, editar: true, excluir: false };
  perfilVendas.orcamentos = { ver: true, criar: true, editar: true, excluir: false };
  aba.appendRow(['2', 'Vendas', JSON.stringify(perfilVendas)]);

  var perfilProjetos = clonarPermissoes_(permissoesBasicas);
  perfilProjetos.crm = { ver: true, criar: false, editar: false, excluir: false };
  perfilProjetos.projetos = { ver: true, criar: true, editar: true, excluir: false };
  aba.appendRow(['3', 'Projetos', JSON.stringify(perfilProjetos)]);

  var perfilFinanceiro = clonarPermissoes_(permissoesBasicas);
  perfilFinanceiro.financeiro = { ver: true, criar: true, editar: true, excluir: false };
  perfilFinanceiro.orcamentos = { ver: true, criar: false, editar: false, excluir: false };
  perfilFinanceiro.socios = { ver: true, criar: true, editar: true, excluir: false };
  aba.appendRow(['4', 'Financeiro', JSON.stringify(perfilFinanceiro)]);

  var perfilRH = clonarPermissoes_(permissoesBasicas);
  perfilRH.rh = { ver: true, criar: true, editar: true, excluir: false };
  aba.appendRow(['5', 'RH', JSON.stringify(perfilRH)]);
}

function clonarPermissoes_(base) {
  return JSON.parse(JSON.stringify(base));
}

function semearAdmin_(planilha) {
  var aba = planilha.getSheetByName(CONFIG.ABAS.USUARIOS);
  if (aba.getLastRow() > 1) return null;

  var senha = gerarSenhaTemporaria_();
  var salt = Utilities.getUuid();
  var hash = calcularHash_(senha, salt);
  aba.appendRow(['1', 'Administrador', CONFIG.ADMIN_EMAIL_PADRAO, hash, salt, '1', true, new Date()]);
  return senha;
}

function gerarSenhaTemporaria_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  var senha = '';
  for (var i = 0; i < 12; i++) {
    senha += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return senha;
}

function migrarCodigosItens() {
  migrarCodigoAba_(CONFIG.ABAS.ITENS_MAO_DE_OBRA, 'MO');
  migrarCodigoAba_(CONFIG.ABAS.ITENS_MATERIAL, 'MAT');
  migrarCodigoAba_(CONFIG.ABAS.COMPOSICOES, 'COMP');
}

function migrarCamposProposta() {
  var planilha = obterPlanilha_();

  var abaEmpresa = criarAba_(planilha, CONFIG.ABAS.EMPRESA, [
    'ID', 'RazaoSocial', 'NomeFantasia', 'CNPJ', 'CREA', 'IM', 'Endereco', 'Cidade', 'Estado',
    'Email', 'Site', 'Telefone', 'ResponsavelNome', 'ResponsavelCargo', 'ResponsavelTelefone',
    'ResponsavelEmail', 'HorarioSegQuiInicio', 'HorarioSegQuiFim', 'HorarioSexInicio', 'HorarioSexFim', 'AtualizadoEm'
  ]);
  if (abaEmpresa.getLastRow() === 1) {
    abaEmpresa.appendRow(['1'].concat(new Array(19).fill('')).concat([new Date()]));
    Logger.log('Empresa: aba criada com registro inicial vazio.');
  } else {
    Logger.log('Empresa: aba já existia.');
  }

  var abaClientes = planilha.getSheetByName(CONFIG.ABAS.CLIENTES);
  var cabecalhosClientes = abaClientes.getRange(1, 1, 1, abaClientes.getLastColumn()).getValues()[0];
  if (cabecalhosClientes.indexOf('Cidade') === -1) {
    var novaColClientes = abaClientes.getLastColumn() + 1;
    abaClientes.getRange(1, novaColClientes, 1, 2).setValues([['Cidade', 'Estado']]);
    abaClientes.getRange(1, novaColClientes, 1, 2).setFontWeight('bold');
    Logger.log('Clientes: colunas Cidade/Estado adicionadas.');
  } else {
    Logger.log('Clientes: colunas Cidade/Estado já existem.');
  }

  var abaOrcamentos = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var cabecalhosOrcamentos = abaOrcamentos.getRange(1, 1, 1, abaOrcamentos.getLastColumn()).getValues()[0];
  if (cabecalhosOrcamentos.indexOf('EscopoTipo') === -1) {
    var novaColOrcamentos = abaOrcamentos.getLastColumn() + 1;
    var novosCampos = ['EscopoTipo', 'EscopoTexto', 'FormaPagamento', 'PrazoExecucao', 'ValidadeProposta'];
    abaOrcamentos.getRange(1, novaColOrcamentos, 1, novosCampos.length).setValues([novosCampos]);
    abaOrcamentos.getRange(1, novaColOrcamentos, 1, novosCampos.length).setFontWeight('bold');
    var ultimaLinha = abaOrcamentos.getLastRow();
    if (ultimaLinha > 1) {
      abaOrcamentos.getRange(2, novaColOrcamentos, ultimaLinha - 1, 1).setValue('tabela');
    }
    Logger.log('Orcamentos: colunas de proposta adicionadas.');
  } else {
    Logger.log('Orcamentos: colunas de proposta já existem.');
  }
}

function migrarEtapasOrcamento() {
  var planilha = obterPlanilha_();

  var abaEtapas = criarAba_(planilha, CONFIG.ABAS.ETAPAS, ['ID', 'OrcamentoID', 'Numero', 'Nome', 'Ordem', 'CriadoEm']);

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var cabecalhos = abaItens.getRange(1, 1, 1, abaItens.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('EtapaID') === -1) {
    var novaCol = abaItens.getLastColumn() + 1;
    abaItens.getRange(1, novaCol).setValue('EtapaID');
    abaItens.getRange(1, novaCol).setFontWeight('bold');

    var dadosItens = abaItens.getDataRange().getValues();
    var etapaPorOrcamento = {};
    for (var i = 1; i < dadosItens.length; i++) {
      var orcamentoId = dadosItens[i][1];
      if (!etapaPorOrcamento[orcamentoId]) {
        var novaEtapaId = Utilities.getUuid();
        abaEtapas.appendRow([novaEtapaId, orcamentoId, '1', 'Etapa 1', 1, new Date()]);
        etapaPorOrcamento[orcamentoId] = novaEtapaId;
      }
      abaItens.getRange(i + 1, novaCol).setValue(etapaPorOrcamento[orcamentoId]);
    }
    Logger.log('OrcamentoItens: coluna EtapaID adicionada e itens existentes migrados para "Etapa 1".');
  } else {
    Logger.log('OrcamentoItens: coluna EtapaID já existe.');
  }
}

function migrarNumeroProposta() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('NumeroProposta') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol).setValue('NumeroProposta');
    aba.getRange(1, novaCol).setFontWeight('bold');

    var dados = aba.getDataRange().getValues();
    for (var i = 1; i < dados.length; i++) {
      aba.getRange(i + 1, novaCol).setValue(i);
    }
    Logger.log('Orcamentos: coluna NumeroProposta adicionada e numerada.');
  } else {
    Logger.log('Orcamentos: coluna NumeroProposta já existe.');
  }
}

function corrigirFormatoEmpresa() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EMPRESA);

  // CNPJ=4, Telefone=12, ResponsavelTelefone=15
  [4, 12, 15].forEach(function (col) {
    var range = aba.getRange(2, col, 999, 1);
    var valores = range.getValues();
    range.setNumberFormat('@');
    range.setValues(valores.map(function (linha) { return [String(linha[0] || '')]; }));
  });
  Logger.log('Empresa: colunas CNPJ, Telefone e ResponsavelTelefone corrigidas para texto.');
}

// Mesmo problema do corrigirFormatoEmpresa (CNPJ/Telefone): as colunas de horário estavam
// sem formato de texto, então o Sheets convertia "08:00" digitado em Date/hora. Na leitura,
// obterConfigEmpresa formatava esse Date usando fuso GMT em vez de America/Sao_Paulo, o que
// deslocava o horário em 3h a cada salvamento — por isso ele "voltava diferente".
function corrigirFormatoHorariosEmpresa() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.EMPRESA);
  var fusoPlanilha = planilha.getSpreadsheetTimeZone();

  // HorarioSegQuiInicio=17, HorarioSegQuiFim=18, HorarioSexInicio=19, HorarioSexFim=20
  [17, 18, 19, 20].forEach(function (col) {
    var range = aba.getRange(2, col, 999, 1);
    var valores = range.getValues();
    var corrigidos = valores.map(function (linha) {
      var v = linha[0];
      if (v instanceof Date) return [Utilities.formatDate(v, fusoPlanilha, 'HH:mm')];
      return [String(v || '')];
    });
    range.setNumberFormat('@');
    range.setValues(corrigidos);
  });
  Logger.log('Empresa: colunas de Horário de Trabalho corrigidas para texto (fuso usado na correção: ' + fusoPlanilha + ').');
}

function importarTemplateProposta() {
  var pastaSistema = obterPastaPorChave_('PASTA_SISTEMA_ID');
  var arquivos = pastaSistema.getFilesByName('Modelo_Proposta_Comercial_DNP.docx');
  if (!arquivos.hasNext()) {
    throw new Error('Arquivo "Modelo_Proposta_Comercial_DNP.docx" não encontrado na pasta do sistema. Faça upload dele lá primeiro.');
  }
  var arquivoDocx = arquivos.next();

  var copia = Drive.Files.copy(
    { name: 'TEMPLATE - Proposta Comercial DNP', mimeType: MimeType.GOOGLE_DOCS, parents: [pastaSistema.getId()] },
    arquivoDocx.getId()
  );

  PropertiesService.getScriptProperties().setProperty('TEMPLATE_PROPOSTA_ID', copia.id);
  Logger.log('Template importado com sucesso. ID do Google Doc: ' + copia.id);
}

function corrigirFormatoContatos() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONTATOS);

  // Telefone=5, Email=6
  [5, 6].forEach(function (col) {
    var range = aba.getRange(2, col, 999, 1);
    var valores = range.getValues();
    range.setNumberFormat('@');
    range.setValues(valores.map(function (linha) { return [String(linha[0] || '')]; }));
  });
  Logger.log('Contatos: colunas Telefone e Email corrigidas para texto.');
}

function migrarModeloMedicoesRdo() {
  var planilha = obterPlanilha_();

  criarAba_(planilha, CONFIG.ABAS.DIARIO_ETAPAS, ['ID', 'DiarioID', 'ProjetoEtapaID', 'Descricao', 'PercentualAcumulado', 'Medido', 'MedicaoID']);

  var abaMedicoes = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  abaMedicoes.clear();
  abaMedicoes.appendRow(['ID', 'ProjetoID', 'Numero', 'PeriodoInicio', 'PeriodoFim', 'Status', 'ValorTotal', 'CriadoPor', 'CriadoEm']);
  abaMedicoes.setFrozenRows(1);
  abaMedicoes.getRange(1, 1, 1, 9).setFontWeight('bold');

  var abaMedicaoItens = planilha.getSheetByName(CONFIG.ABAS.MEDICAO_ITENS);
  abaMedicaoItens.clear();
  var cabecalhos = ['ID', 'MedicaoID', 'DiarioEtapaID', 'ProjetoEtapaID', 'Descricao', 'PercentualAnterior', 'PercentualAtual', 'ValorContratado', 'ValorMedido'];
  abaMedicaoItens.appendRow(cabecalhos);
  abaMedicaoItens.setFrozenRows(1);
  abaMedicaoItens.getRange(1, 1, 1, cabecalhos.length).setFontWeight('bold');

  Logger.log('Modelo de medições migrado: agora baseado em apontamentos do Diário de Obra (RDO). Medições de teste anteriores foram limpas.');
}

function migrarCustoOverrideOrcamentoItens() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('CustoOverride') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol).setValue('CustoOverride');
    aba.getRange(1, novaCol).setFontWeight('bold');
    Logger.log('OrcamentoItens: coluna CustoOverride adicionada.');
  } else {
    Logger.log('OrcamentoItens: coluna CustoOverride já existe.');
  }
}

function migrarDescricaoComposicoesOrcamento() {
  var planilha = obterPlanilha_();
  var abaComposicoes = planilha.getSheetByName(CONFIG.ABAS.COMPOSICOES);
  var dadosComposicoes = abaComposicoes.getDataRange().getValues();
  var nomesPorId = {};
  for (var i = 1; i < dadosComposicoes.length; i++) {
    nomesPorId[String(dadosComposicoes[i][0])] = dadosComposicoes[i][2];
  }

  var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
  var dadosItens = abaItens.getDataRange().getValues();
  var corrigidos = 0;

  for (var j = 1; j < dadosItens.length; j++) {
    if (dadosItens[j][2] !== 'composicao') continue;
    var nomeCorreto = nomesPorId[String(dadosItens[j][3])];
    if (nomeCorreto && dadosItens[j][4] !== nomeCorreto) {
      abaItens.getRange(j + 1, 5).setValue(nomeCorreto);
      corrigidos++;
    }
  }

  invalidarCacheAba_(CONFIG.ABAS.ORCAMENTO_ITENS);
  Logger.log('OrcamentoItens: ' + corrigidos + ' descrições de composição corrigidas.');
}

function migrarModuloRequisicoes() {
  var planilha = obterPlanilha_();

  criarAba_(planilha, CONFIG.ABAS.REQUISICOES, [
    'ID', 'Numero', 'ProjetoID', 'ItemID', 'Descricao', 'Quantidade', 'Unidade', 'ValorEstimado', 'Data',
    'ResponsavelID', 'SolicitanteID', 'Status', 'CienciaPor', 'CienciaEm',
    'FormaPagamento', 'PagoPor', 'PagoEm', 'LancamentoID', 'CriadoEm',
    'TipoDestino', 'ClienteID', 'Observacoes'
  ]);
  criarAba_(planilha, CONFIG.ABAS.REEMBOLSOS, [
    'ID', 'Numero', 'ProjetoID', 'Descricao', 'Valor', 'Data', 'FormaPagamento',
    'ResponsavelID', 'SolicitanteID', 'Status', 'CienciaPor', 'CienciaEm',
    'PagoPor', 'PagoEm', 'LancamentoID', 'CriadoEm',
    'TipoDestino', 'ClienteID', 'Observacoes'
  ]);
  Logger.log('Requisicoes/Reembolsos: abas criadas ou já existentes.');

  var abaPerfis = planilha.getSheetByName(CONFIG.ABAS.PERFIS);
  var valores = abaPerfis.getDataRange().getValues();
  var atualizados = 0;

  for (var i = 1; i < valores.length; i++) {
    var permissoes;
    try { permissoes = JSON.parse(valores[i][2]); } catch (e) { permissoes = {}; }
    if (permissoes.requisicoes) continue;

    var modulosExistentes = ['usuarios', 'crm', 'orcamentos', 'projetos', 'financeiro', 'rh'];
    var todosModulosTotais = modulosExistentes.every(function (m) {
      return permissoes[m] && permissoes[m].ver && permissoes[m].criar && permissoes[m].editar && permissoes[m].excluir;
    });

    if (todosModulosTotais) {
      permissoes.requisicoes = { ver: true, criar: true, editar: true, excluir: true };
    } else if (permissoes.financeiro && permissoes.financeiro.editar) {
      permissoes.requisicoes = { ver: true, criar: true, editar: true, excluir: false };
    } else {
      permissoes.requisicoes = { ver: true, criar: true, editar: false, excluir: false };
    }

    abaPerfis.getRange(i + 1, 3).setValue(JSON.stringify(permissoes));
    atualizados++;
  }
  invalidarCacheAba_(CONFIG.ABAS.PERFIS);
  Logger.log('Perfis: ' + atualizados + ' perfil(is) atualizados com permissões de requisicoes.');
}

function migrarModuloOportunidades() {
  var planilha = obterPlanilha_();

  criarAba_(planilha, CONFIG.ABAS.OPORTUNIDADES, [
    'ID', 'ClienteID', 'ContatoID', 'Titulo', 'Etapa', 'ValorEstimado', 'OrigemLead',
    'ResponsavelID', 'DataPrevisaoFechamento', 'OrcamentoID', 'MotivoPerda',
    'CriadoPor', 'CriadoEm', 'AtualizadoEm', 'DataFechamento'
  ]);
  criarAba_(planilha, CONFIG.ABAS.ATIVIDADES_CRM, [
    'ID', 'OportunidadeID', 'ClienteID', 'Tipo', 'Titulo', 'Descricao', 'DataHora',
    'ResponsavelID', 'Concluida', 'DataConclusao', 'CriadoPor', 'CriadoEm'
  ]);
  criarAba_(planilha, CONFIG.ABAS.HISTORICO_CRM, [
    'ID', 'ClienteID', 'OportunidadeID', 'Tipo', 'Descricao', 'AutorID', 'CriadoEm'
  ]);

  Logger.log('Oportunidades/AtividadesCRM/HistoricoCRM: abas criadas ou já existentes. Nenhuma permissão de Perfis precisou ser alterada (módulo crm já existente).');
}

function migrarQuantidadesRdoEMedicao() {
  var planilha = obterPlanilha_();

  criarAba_(planilha, CONFIG.ABAS.DIARIO_ETAPA_ITENS, [
    'ID', 'DiarioEtapaID', 'OrcamentoItemID', 'Descricao', 'Unidade', 'QuantidadeVendida', 'Quantidade'
  ]);
  criarAba_(planilha, CONFIG.ABAS.MEDICAO_ITEM_QUANTIDADES, [
    'ID', 'MedicaoID', 'DiarioEtapaID', 'OrcamentoItemID', 'Descricao', 'Unidade', 'QuantidadeVendida', 'Quantidade'
  ]);

  Logger.log('DiarioEtapaItens/MedicaoItemQuantidades: abas criadas ou já existentes. Nenhuma coluna de aba existente foi alterada.');
}

function migrarExclusoesOrcamento() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('Exclusoes') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol).setValue('Exclusoes');
    aba.getRange(1, novaCol).setFontWeight('bold');
    Logger.log('Orcamentos: coluna Exclusoes adicionada.');
  } else {
    Logger.log('Orcamentos: coluna Exclusoes já existe.');
  }
}

function migrarHorarioMaoDeObraRdo() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('HoraInicio') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol, 1, 2).setValues([['HoraInicio', 'HoraFim']]);
    aba.getRange(1, novaCol, 1, 2).setFontWeight('bold');
    Logger.log('DiarioMaoDeObra: colunas HoraInicio/HoraFim adicionadas.');
  } else {
    Logger.log('DiarioMaoDeObra: colunas HoraInicio/HoraFim já existem.');
  }
}

function migrarHorasExtrasNoturno() {
  var planilha = obterPlanilha_();

  var abaConfig = criarAba_(planilha, CONFIG.ABAS.CONFIG_HORAS_EXTRAS, [
    'ID', 'JornadaNormalHoras', 'PercentualExtra50', 'PercentualExtra100',
    'PercentualNoturno', 'HoraInicioNoturno', 'HoraFimNoturno', 'AtualizadoEm'
  ]);
  if (abaConfig.getLastRow() === 1) {
    abaConfig.appendRow(['1', 9, 50, 100, 35, '22:00', '05:00', new Date()]);
    Logger.log('ConfigHorasExtras: aba criada com valores padrão.');
  } else {
    Logger.log('ConfigHorasExtras: aba já existia.');
  }

  var abaDiarios = planilha.getSheetByName(CONFIG.ABAS.DIARIOS_OBRA);
  var cabecalhosDiarios = abaDiarios.getRange(1, 1, 1, abaDiarios.getLastColumn()).getValues()[0];
  if (cabecalhosDiarios.indexOf('Feriado') === -1) {
    var novaColDiarios = abaDiarios.getLastColumn() + 1;
    abaDiarios.getRange(1, novaColDiarios).setValue('Feriado');
    abaDiarios.getRange(1, novaColDiarios).setFontWeight('bold');
    Logger.log('DiariosObra: coluna Feriado adicionada.');
  } else {
    Logger.log('DiariosObra: coluna Feriado já existe.');
  }

  var abaMdo = planilha.getSheetByName(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var cabecalhosMdo = abaMdo.getRange(1, 1, 1, abaMdo.getLastColumn()).getValues()[0];
  if (cabecalhosMdo.indexOf('HorasNormais') === -1) {
    var novaColMdo = abaMdo.getLastColumn() + 1;
    abaMdo.getRange(1, novaColMdo, 1, 4).setValues([['HorasNormais', 'HorasExtra50', 'HorasExtra100', 'HorasNoturnas']]);
    abaMdo.getRange(1, novaColMdo, 1, 4).setFontWeight('bold');
    Logger.log('DiarioMaoDeObra: colunas de detalhamento de horas adicionadas.');
  } else {
    Logger.log('DiarioMaoDeObra: colunas de detalhamento de horas já existem.');
  }
}

function migrarAdiantamentosFuncionarios() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS, [
    'ID', 'FuncionarioID', 'Valor', 'Data', 'MesReferencia', 'Observacao', 'LancamentoFinanceiroID', 'CriadoPor', 'CriadoEm', 'DescontadoEm'
  ]);
  Logger.log('AdiantamentosFuncionarios: aba garantida.');
}

function migrarItemEtapaFuncionarios() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, CONFIG.ABAS.ITEM_ETAPA_FUNCIONARIOS, ['ID', 'ProjetoEtapaID', 'OrcamentoItemID', 'FuncionarioID']);
  Logger.log('ItemEtapaFuncionarios: aba garantida.');
}

function migrarDescontoAcrescimoMedicao() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('Desconto') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol, 1, 2).setValues([['Desconto', 'Acrescimo']]);
    aba.getRange(1, novaCol, 1, 2).setFontWeight('bold');
    Logger.log('Medicoes: colunas Desconto/Acrescimo adicionadas.');
  } else {
    Logger.log('Medicoes: colunas Desconto/Acrescimo já existem.');
  }
}

function migrarApontarPorHorasCronograma() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.PROJETO_ETAPAS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('ApontarPorHoras') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol).setValue('ApontarPorHoras');
    aba.getRange(1, novaCol).setFontWeight('bold');
    Logger.log('ProjetoEtapas: coluna ApontarPorHoras adicionada.');
  } else {
    Logger.log('ProjetoEtapas: coluna ApontarPorHoras já existe.');
  }
}

function migrarIntervaloMaoDeObraRdo() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  aba.getRange(1, 7).setValue('Entrada1');
  aba.getRange(1, 8).setValue('Saida1');

  if (cabecalhos.indexOf('Entrada2') === -1) {
    var novaCol = aba.getLastColumn() + 1;
    aba.getRange(1, novaCol, 1, 2).setValues([['Entrada2', 'Saida2']]);
    aba.getRange(1, novaCol, 1, 2).setFontWeight('bold');
    Logger.log('DiarioMaoDeObra: colunas Entrada2/Saida2 adicionadas; HoraInicio/HoraFim renomeadas para Entrada1/Saida1.');
  } else {
    Logger.log('DiarioMaoDeObra: colunas de intervalo já existem.');
  }
}

function removerExclusoesDuplicadaTemplate() {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado.');
  var doc = DocumentApp.openById(templateId);
  var body = doc.getBody();

  var match = body.findText('4\\.1 Exclusões');
  if (!match) { Logger.log('"4.1 Exclusões" não encontrado - nada a fazer.'); return; }
  var paragrafo = match.getElement().getParent().asParagraph();
  var indice = body.getChildIndex(paragrafo);

  var removidos = [];
  while (body.getNumChildren() > indice && removidos.length < 5) {
    var candidato = body.getChild(indice);
    var texto = candidato.getType() === DocumentApp.ElementType.PARAGRAPH ? candidato.asParagraph().getText() : '';
    if (texto.indexOf('Histograma') !== -1) break;
    removidos.push(texto);
    body.removeChild(candidato);
  }
  Logger.log('Removidos ' + removidos.length + ' parágrafo(s): ' + JSON.stringify(removidos));

  var matchHistograma = body.findText('4\\.2 Histograma');
  if (matchHistograma) {
    var elemento = matchHistograma.getElement().asText();
    var comprimento = elemento.getText().length;
    elemento.deleteText(0, comprimento - 1);
    elemento.insertText(0, '4.1 Histograma');
    Logger.log('Renumerado "4.2 Histograma" para "4.1 Histograma".');
  } else {
    Logger.log('AVISO: "4.2 Histograma" não encontrado para renumerar.');
  }

  doc.saveAndClose();
  Logger.log('Concluído.');
}

function removerAbreviacaoEngenheiroTemplate() {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado.');
  var doc = DocumentApp.openById(templateId);
  var body = doc.getBody();

  var removidos = 0;
  var resultado = body.findText('Eng\\. X');
  while (resultado !== null) {
    var elemento = resultado.getElement().asText();
    var inicio = resultado.getStartOffset();
    elemento.deleteText(inicio, inicio + 4);
    Logger.log('Removido "Eng. " — parágrafo agora: [' + elemento.getParent().asText().getText() + ']');
    removidos++;
    resultado = body.findText('Eng\\. X');
  }
  Logger.log('Total de ocorrências removidas: ' + removidos);
  doc.saveAndClose();
}

function adicionarCodigoServicoTemplate() {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado.');
  var doc = DocumentApp.openById(templateId);
  var body = doc.getBody();

  var match = body.findText('Nesses valores já estão adicionados os valores de Nota Fiscal conforme o enquadramento da Contratada\\.');
  if (!match) { Logger.log('Parágrafo do item 12.1 não encontrado - nada a fazer.'); return; }

  var paragrafo = match.getElement().getParent().asParagraph();
  var textoAtual = paragrafo.getText();
  if (textoAtual.indexOf('14.01') !== -1) {
    Logger.log('Já contém "14.01" - nada a fazer. Texto atual: ' + textoAtual);
    return;
  }

  paragrafo.editAsText().appendText(' Todos os impostos estão inclusos no valor total. Código do Serviço: 14.01.');
  Logger.log('Parágrafo atualizado: ' + paragrafo.getText());

  doc.saveAndClose();
  Logger.log('Concluído.');
}

function inspecionarTemplateProposta() {
  var templateId = PropertiesService.getScriptProperties().getProperty('TEMPLATE_PROPOSTA_ID');
  if (!templateId) throw new Error('Template de proposta não configurado.');
  var doc = DocumentApp.openById(templateId);
  var body = doc.getBody();

  var resultado = body.findText('X{2,}');
  var i = 0;
  while (resultado !== null) {
    var el = resultado.getElement();
    var paragrafo = el.getParent();
    var textoCompleto = '';
    try { textoCompleto = paragrafo.asText().getText(); } catch (e) { textoCompleto = el.asText().getText(); }
    Logger.log(i + ': [' + textoCompleto + ']');
    i++;
    resultado = body.findText('X{2,}', resultado);
  }
}

function migrarFuncionarioTerceirizado() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('TipoVinculo') !== -1) {
    Logger.log('Funcionarios: colunas de terceirizado já existem.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol, 1, 5).setValues([[
    'TipoVinculo', 'FuncaoDescricao', 'ValorPagamentoHora', 'FerramentasAnualTerceirizado', 'EpiAnualTerceirizado'
  ]]);
  aba.getRange(1, novaCol, 1, 5).setFontWeight('bold');

  var numLinhas = aba.getLastRow() - 1;
  if (numLinhas > 0) {
    var valores = [];
    for (var i = 0; i < numLinhas; i++) valores.push(['Proprio', '', '', '', '']);
    aba.getRange(2, novaCol, numLinhas, 5).setValues(valores);
  }

  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
  Logger.log('Funcionarios: colunas de terceirizado adicionadas; ' + numLinhas + ' funcionário(s) marcado(s) como "Proprio".');
}

function migrarBeneficioRefeicaoTerceirizado() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('BeneficioMensalTerceirizado') !== -1) {
    Logger.log('Funcionarios: colunas de benefício/refeição do terceirizado já existem.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol, 1, 2).setValues([['BeneficioMensalTerceirizado', 'RefeicaoDiariaTerceirizado']]);
  aba.getRange(1, novaCol, 1, 2).setFontWeight('bold');

  var numLinhas = aba.getLastRow() - 1;
  if (numLinhas > 0) {
    var valores = [];
    for (var i = 0; i < numLinhas; i++) valores.push(['', '']);
    aba.getRange(2, novaCol, numLinhas, 2).setValues(valores);
  }

  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
  Logger.log('Funcionarios: colunas de benefício/refeição do terceirizado adicionadas.');
}

function migrarSalarioIndividualFuncionario() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('SalarioHoraOverride') !== -1) {
    Logger.log('Funcionarios: coluna de salário individual já existe.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol).setValue('SalarioHoraOverride');
  aba.getRange(1, novaCol).setFontWeight('bold');

  var numLinhas = aba.getLastRow() - 1;
  if (numLinhas > 0) {
    var valores = [];
    for (var i = 0; i < numLinhas; i++) valores.push(['']);
    aba.getRange(2, novaCol, numLinhas, 1).setValues(valores);
  }

  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
  Logger.log('Funcionarios: coluna de salário individual (SalarioHoraOverride) adicionada.');
}

// Limpeza única dos dados de teste: cliente "teste manuanel", orçamentos Nº1 (ZILOR, teste) e
// Nº3 ("teste ueder"), o projeto convertido do Nº1 e seus 3 RDOs — com toda a cascata
// (etapas, itens, medições, diário de etapas/mão de obra) e as pastas do Drive na lixeira.
function limparDadosTeste_() {
  var planilha = obterPlanilha_();
  var CLIENTE_ID = '775868be-0f4b-4ee5-9e9f-cc6fbf478bd8';
  var ORCAMENTO_IDS = ['9aac4b36-294f-4edd-954b-5c92351ce957', '4c208531-2b83-4e51-a597-84201e5349d7'];

  function deletarPorColuna_(nomeAba, idxColuna, alvos) {
    var aba = planilha.getSheetByName(nomeAba);
    if (!aba) return [];
    var valores = aba.getDataRange().getValues();
    var removidos = [];
    for (var i = valores.length - 1; i >= 1; i--) {
      if (alvos.indexOf(String(valores[i][idxColuna])) !== -1) {
        removidos.push(valores[i]);
        aba.deleteRow(i + 1);
      }
    }
    invalidarCacheAba_(nomeAba);
    return removidos;
  }

  function moverPastaParaLixeira_(pastaId) {
    if (!pastaId) return;
    try { DriveApp.getFolderById(pastaId).setTrashed(true); } catch (e) { Logger.log('Pasta ' + pastaId + ' não encontrada: ' + e); }
  }

  var linhasProjetos = deletarPorColuna_(CONFIG.ABAS.PROJETOS, 1, ORCAMENTO_IDS);
  var idsProjetos = linhasProjetos.map(function (l) { return String(l[0]); });
  linhasProjetos.forEach(function (l) { moverPastaParaLixeira_(l[10]); });

  var idsDiarios = [];
  if (idsProjetos.length > 0) {
    deletarPorColuna_(CONFIG.ABAS.PROJETO_ETAPAS, 1, idsProjetos);

    var linhasMedicoes = deletarPorColuna_(CONFIG.ABAS.MEDICOES, 1, idsProjetos);
    var idsMedicoes = linhasMedicoes.map(function (l) { return String(l[0]); });
    if (idsMedicoes.length > 0) deletarPorColuna_(CONFIG.ABAS.MEDICAO_ITENS, 1, idsMedicoes);

    var linhasDiarios = deletarPorColuna_(CONFIG.ABAS.DIARIOS_OBRA, 1, idsProjetos);
    idsDiarios = linhasDiarios.map(function (l) { return String(l[0]); });
    if (idsDiarios.length > 0) {
      deletarPorColuna_(CONFIG.ABAS.DIARIO_ETAPAS, 1, idsDiarios);
      deletarPorColuna_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA, 1, idsDiarios);
    }
  }

  var linhasEtapas = deletarPorColuna_(CONFIG.ABAS.ETAPAS, 1, ORCAMENTO_IDS);
  var idsEtapas = linhasEtapas.map(function (l) { return String(l[0]); });
  if (idsEtapas.length > 0) {
    var abaItens = planilha.getSheetByName(CONFIG.ABAS.ORCAMENTO_ITENS);
    var cabecalhosItens = abaItens.getRange(1, 1, 1, abaItens.getLastColumn()).getValues()[0];
    var colEtapaId = cabecalhosItens.indexOf('EtapaID');
    deletarPorColuna_(CONFIG.ABAS.ORCAMENTO_ITENS, colEtapaId, idsEtapas);
  }

  deletarPorColuna_(CONFIG.ABAS.ORCAMENTOS, 0, ORCAMENTO_IDS);

  var linhasCliente = deletarPorColuna_(CONFIG.ABAS.CLIENTES, 0, [CLIENTE_ID]);
  linhasCliente.forEach(function (l) { moverPastaParaLixeira_(l[6]); });
  deletarPorColuna_(CONFIG.ABAS.CONTATOS, 1, [CLIENTE_ID]);

  Logger.log('Limpeza concluída: ' + idsProjetos.length + ' projeto(s), ' + idsDiarios.length + ' RDO(s), ' +
    ORCAMENTO_IDS.length + ' orçamento(s), ' + idsEtapas.length + ' etapa(s), 1 cliente removidos. Pastas do Drive movidas para a lixeira.');
}


function migrarPropostasGeradas() {
  var planilha = obterPlanilha_();
  criarAba_(planilha, CONFIG.ABAS.PROPOSTAS_GERADAS, [
    'ID', 'OrcamentoID', 'Revisao', 'ComercialArquivoID', 'ComercialNome',
    'TecnicaArquivoID', 'TecnicaNome', 'CriadoPor', 'CriadoEm'
  ]);
  Logger.log('PropostasGeradas: aba criada ou já existente.');
}

// Requisição de Compra e Solicitação de Reembolso passam a aceitar "Visita Técnica" como
// destino alternativo ao Projeto — nesse caso ficam ligadas a um Cliente cadastrado em vez de
// uma obra, mais um campo de Observação livre. Colunas só acrescentadas no fim (não altera
// nenhum índice existente lido pelo resto do código).
function migrarVisitaTecnicaRequisicoes() {
  var planilha = obterPlanilha_();
  [CONFIG.ABAS.REQUISICOES, CONFIG.ABAS.REEMBOLSOS].forEach(function (nomeAba) {
    var aba = planilha.getSheetByName(nomeAba);
    var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    if (cabecalhos.indexOf('TipoDestino') === -1) {
      var novaCol = aba.getLastColumn() + 1;
      aba.getRange(1, novaCol, 1, 3).setValues([['TipoDestino', 'ClienteID', 'Observacoes']]);
      aba.getRange(1, novaCol, 1, 3).setFontWeight('bold');
      Logger.log(nomeAba + ': colunas TipoDestino/ClienteID/Observacoes adicionadas.');
    } else {
      Logger.log(nomeAba + ': colunas TipoDestino/ClienteID/Observacoes já existem.');
    }
  });
}

// Módulo Sócios: cadastro (com % de participação) + extrato de movimentações (aporte,
// retirada, pró-labore). Cada movimentação também gera um lançamento espelho no Financeiro
// (ver Socios.js), então o caixa sempre bate com a soma dos extratos individuais.
function migrarModuloSocios() {
  var planilha = obterPlanilha_();

  criarAba_(planilha, CONFIG.ABAS.SOCIOS, ['ID', 'Nome', 'PercentualParticipacao', 'DataEntrada', 'Ativo', 'CriadoEm']);
  criarAba_(planilha, CONFIG.ABAS.MOVIMENTACOES_SOCIOS, [
    'ID', 'SocioID', 'Tipo', 'Valor', 'Data', 'Descricao', 'LancamentoFinanceiroID', 'CriadoPor', 'CriadoEm'
  ]);

  var abaPerfis = planilha.getSheetByName(CONFIG.ABAS.PERFIS);
  var valores = abaPerfis.getDataRange().getValues();
  var atualizados = 0;

  for (var i = 1; i < valores.length; i++) {
    var permissoes;
    try { permissoes = JSON.parse(valores[i][2]); } catch (e) { permissoes = {}; }
    if (permissoes.socios) continue;

    var modulosExistentes = ['usuarios', 'crm', 'orcamentos', 'projetos', 'financeiro', 'rh', 'requisicoes'];
    var todosModulosTotais = modulosExistentes.every(function (m) {
      return permissoes[m] && permissoes[m].ver && permissoes[m].criar && permissoes[m].editar && permissoes[m].excluir;
    });

    if (todosModulosTotais) {
      permissoes.socios = { ver: true, criar: true, editar: true, excluir: true };
    } else if (permissoes.financeiro && permissoes.financeiro.editar) {
      permissoes.socios = { ver: true, criar: true, editar: true, excluir: false };
    } else {
      permissoes.socios = { ver: false, criar: false, editar: false, excluir: false };
    }

    abaPerfis.getRange(i + 1, 3).setValue(JSON.stringify(permissoes));
    atualizados++;
  }
  invalidarCacheAba_(CONFIG.ABAS.PERFIS);
  Logger.log('Socios/MovimentacoesSocios: abas criadas ou já existentes. ' + atualizados + ' perfil(is) atualizados com permissões de socios.');
}

// Permite vincular um funcionário do tipo "Pessoa de Confiança" ao cadastro de Sócios —
// assim a hora que o sócio trabalha na obra entra no custo real do projeto (ver
// listarComparativoCustosProjetos), mesmo quando não há pagamento formal por trás.
function migrarVinculoSocioFuncionario() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('SocioID') !== -1) {
    Logger.log('Funcionarios: coluna SocioID já existe.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol).setValue('SocioID');
  aba.getRange(1, novaCol).setFontWeight('bold');

  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
  Logger.log('Funcionarios: coluna SocioID adicionada.');
}

// Tipo de Despesa do Reembolso (Combustível/Pedágio/Refeição/Outro) — vira a categoria real
// do lançamento no Financeiro quando o reembolso é pago (ver marcarReembolsoPago em
// Requisicoes.js), em vez do genérico "Reembolso" de antes. O destino "Administrativo" não
// precisa de coluna nova: já reaproveita TipoDestino, só sem exigir ProjetoID nem ClienteID.
function migrarTipoDespesaReembolso() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REEMBOLSOS);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('TipoDespesa') !== -1) {
    Logger.log('Reembolsos: coluna TipoDespesa já existe.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol).setValue('TipoDespesa');
  aba.getRange(1, novaCol).setFontWeight('bold');

  invalidarCacheAba_(CONFIG.ABAS.REEMBOLSOS);
  Logger.log('Reembolsos: coluna TipoDespesa adicionada.');
}

// Dados de faturamento da medição (nota fiscal emitida, forma de pagamento, previsão de
// recebimento) — alimentam a Projeção de Medições no Financeiro, editável desde que a medição
// é Enviada (antes mesmo de virar conta a receber de fato, quando é Aprovada).
function migrarFaturamentoMedicoes() {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('NotaFiscalEmitida') !== -1) {
    Logger.log('Medicoes: colunas de faturamento já existem.');
    return;
  }

  var novaCol = aba.getLastColumn() + 1;
  aba.getRange(1, novaCol, 1, 3).setValues([['NotaFiscalEmitida', 'FormaPagamento', 'PrevisaoRecebimento']]);
  aba.getRange(1, novaCol, 1, 3).setFontWeight('bold');

  invalidarCacheAba_(CONFIG.ABAS.MEDICOES);
  Logger.log('Medicoes: colunas NotaFiscalEmitida/FormaPagamento/PrevisaoRecebimento adicionadas.');
}

// Limpeza pontual pedida pelo usuário (07/09/2026): reset total do Financeiro — o usuário vai
// relançar tudo manualmente — e das Medições antigas, mantendo só a última medição da obra do
// britador e da pedreira Ibiuana. Usa a mesma cascata de excluirMedicao (Projetos.js) pra cada
// medição removida, então nenhum RDO fica "preso" como já medido — eles voltam a ficar
// disponíveis pra nova medição. Rodar só uma vez; já existe um backup da planilha inteira
// antes dessa limpeza ("BACKUP DNP - Base de Dados - antes da limpeza financeiro 2026-09-07").
function limparFinanceiroEMedicoesAntigas_() {
  var planilha = obterPlanilha_();

  // ---------- Financeiro: zera tudo, o usuário vai relançar manualmente ----------
  ['LANCAMENTOS_FINANCEIROS', 'REEMBOLSOS', 'REQUISICOES', 'ADIANTAMENTOS_FUNCIONARIOS', 'MOVIMENTACOES_SOCIOS'].forEach(function (chave) {
    var aba = planilha.getSheetByName(CONFIG.ABAS[chave]);
    var ultimaLinha = aba.getLastRow();
    if (ultimaLinha > 1) aba.deleteRows(2, ultimaLinha - 1);
    invalidarCacheAba_(CONFIG.ABAS[chave]);
    Logger.log(CONFIG.ABAS[chave] + ': zerada (' + Math.max(0, ultimaLinha - 1) + ' linha(s) removida(s)).');
  });

  // ---------- Medições: mantém só a última de cada obra pedida ----------
  var TITULOS_MANTER = ['Travamento estrutural da base do britador', 'Fornecimento de hh por 30 dias'];
  var dadosProjetos = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var projetosIdsAlvo = [];
  for (var p = 1; p < dadosProjetos.length; p++) {
    if (TITULOS_MANTER.indexOf(dadosProjetos[p][3]) !== -1) projetosIdsAlvo.push(dadosProjetos[p][0]);
  }
  if (projetosIdsAlvo.length !== TITULOS_MANTER.length) {
    Logger.log('AVISO: esperava encontrar ' + TITULOS_MANTER.length + ' projeto(s) pelos títulos configurados, encontrou ' + projetosIdsAlvo.length + '. Confira TITULOS_MANTER antes de prosseguir se isso for inesperado.');
  }

  var dadosMed = obterDadosAba_(CONFIG.ABAS.MEDICOES);
  var idsParaManter = {};
  projetosIdsAlvo.forEach(function (projetoId) {
    var maiorNumero = -1, idMaior = null;
    for (var i = 1; i < dadosMed.length; i++) {
      if (String(dadosMed[i][1]) !== String(projetoId)) continue;
      var numero = Number(dadosMed[i][2]) || 0;
      if (numero > maiorNumero) { maiorNumero = numero; idMaior = dadosMed[i][0]; }
    }
    if (idMaior) idsParaManter[idMaior] = true;
  });

  var idsParaExcluir = [];
  for (var m = 1; m < dadosMed.length; m++) {
    if (!idsParaManter[dadosMed[m][0]]) idsParaExcluir.push(dadosMed[m][0]);
  }

  idsParaExcluir.forEach(function (medicaoId) {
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
  });

  var abaMed = planilha.getSheetByName(CONFIG.ABAS.MEDICOES);
  var valoresMed = abaMed.getDataRange().getValues();
  var idsExcluirSet = {};
  idsParaExcluir.forEach(function (id) { idsExcluirSet[id] = true; });
  for (var linha = valoresMed.length - 1; linha >= 1; linha--) {
    if (idsExcluirSet[valoresMed[linha][0]]) abaMed.deleteRow(linha + 1);
  }
  invalidarCacheAba_(CONFIG.ABAS.MEDICOES);

  Logger.log('Medicoes: mantida(s) ' + Object.keys(idsParaManter).length + ', excluída(s) ' + idsParaExcluir.length + '.');
  Logger.log('Limpeza concluída.');
}

function migrarCodigoAba_(nomeAba, prefixo) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(nomeAba);
  var cabecalhos = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];

  if (cabecalhos.indexOf('Codigo') !== -1) {
    Logger.log(nomeAba + ': coluna Codigo já existe, nada a fazer.');
    return;
  }

  aba.insertColumnBefore(2);
  aba.getRange(1, 2).setValue('Codigo');
  aba.getRange(1, 2).setFontWeight('bold');

  var ultimaLinha = aba.getLastRow();
  for (var linha = 2; linha <= ultimaLinha; linha++) {
    var codigo = prefixo + '-' + ('0000' + (linha - 1)).slice(-4);
    aba.getRange(linha, 2).setValue(codigo);
  }
  Logger.log(nomeAba + ': coluna Codigo criada, ' + (ultimaLinha - 1) + ' item(ns) codificado(s).');
}
