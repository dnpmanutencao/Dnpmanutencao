// ---------- Helpers ----------

var FORMAS_PAGAMENTO_REQUISICOES = ['Pix', 'Boleto', 'Dinheiro', 'Cartão', 'Transferência'];

function listarFormasPagamento(token) {
  exigirVerRequisicoes_(token);
  return FORMAS_PAGAMENTO_REQUISICOES;
}

function validarFormaPagamento_(valor) {
  if (FORMAS_PAGAMENTO_REQUISICOES.indexOf(valor) === -1) throw new Error('Forma de pagamento inválida.');
}

// Tipo de Despesa do Reembolso: vira a categoria de verdade do lançamento no Financeiro
// (em vez do genérico "Reembolso"), pra dar pra comparar gasto de combustível, pedágio etc.
// entre os meses.
var TIPOS_DESPESA_REEMBOLSO = ['Combustivel', 'Pedagio', 'Refeicao', 'Outro'];

function rotuloTipoDespesaReembolso_(tipo) {
  if (tipo === 'Combustivel') return 'Combustível';
  if (tipo === 'Pedagio') return 'Pedágio';
  if (tipo === 'Refeicao') return 'Refeição';
  return 'Outro';
}

function listarTiposDespesaReembolso(token) {
  exigirVerRequisicoes_(token);
  return TIPOS_DESPESA_REEMBOLSO.map(function (t) { return { valor: t, rotulo: rotuloTipoDespesaReembolso_(t) }; });
}

function exigirVerRequisicoes_(token) {
  var sessao = validarSessao(token);
  if (!sessao.valido) throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  if (!temPermissao_(sessao.usuario.permissoes, 'requisicoes', 'ver') && !temPermissao_(sessao.usuario.permissoes, 'financeiro', 'ver')) {
    throw new Error('Você não tem permissão para executar esta ação.');
  }
  return sessao.usuario;
}

function exigirGerenciarRequisicoes_(token) {
  var sessao = validarSessao(token);
  if (!sessao.valido) throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  if (!temPermissao_(sessao.usuario.permissoes, 'requisicoes', 'editar') && !temPermissao_(sessao.usuario.permissoes, 'financeiro', 'editar')) {
    throw new Error('Você não tem permissão para executar esta ação.');
  }
  return sessao.usuario;
}

function podeGerenciarRequisicoes_(usuario) {
  return temPermissao_(usuario.permissoes, 'requisicoes', 'editar') || temPermissao_(usuario.permissoes, 'financeiro', 'editar');
}

function obterMapaUsuarios_() {
  var dados = obterDadosAba_(CONFIG.ABAS.USUARIOS);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    mapa[dados[i][0]] = dados[i][1];
  }
  return mapa;
}

function criarLancamentoRequisicao_(projetoId, descricao, valor, fornecedorCliente, categoria, origemTipo, origemId, usuario) {
  var planilha = obterPlanilha_();
  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var novoId = Utilities.getUuid();
  abaLanc.appendRow([
    novoId, 'Saida', categoria, projetoId || '', descricao, valor,
    new Date(), new Date(), 'Baixado', new Date(), fornecedorCliente || '',
    origemTipo, origemId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  return novoId;
}

// Mesma coisa, mas nasce "Aberto" (conta a pagar de verdade, aparece no Total a Pagar do
// Financeiro) em vez de já nascer baixado — usado pelo Reembolso, que agora vira compromisso
// no Financeiro assim que é solicitado, não só quando é efetivamente pago.
function criarLancamentoRequisicaoAberto_(projetoId, descricao, valor, vencimento, fornecedorCliente, categoria, origemTipo, origemId, usuario) {
  var planilha = obterPlanilha_();
  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var novoId = Utilities.getUuid();
  abaLanc.appendRow([
    novoId, 'Saida', categoria, projetoId || '', descricao, valor,
    new Date(), new Date(vencimento), 'Aberto', '', fornecedorCliente || '',
    origemTipo, origemId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  return novoId;
}

// Dá baixa por ID de lançamento sem exigir a permissão 'financeiro' (usado quando quem já
// tinha permissão de gerenciar Requisições/Reembolsos marca como pago — mesma checagem de
// permissão que o resto deste arquivo já usa, em vez da checagem própria de darBaixaLancamento).
function darBaixaLancamentoPorId_(lancamentoId, dataBaixa) {
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  var valores = aba.getDataRange().getValues();
  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(lancamentoId)) {
      aba.getRange(i + 1, 9, 1, 2).setValues([['Baixado', new Date(dataBaixa)]]);
      invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
      return;
    }
  }
  throw new Error('Lançamento vinculado não encontrado.');
}

// ---------- Apoio para dropdowns ----------

function listarUsuariosParaSelecao(token) {
  exigirVerRequisicoes_(token);
  var dados = obterDadosAba_(CONFIG.ABAS.USUARIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][6]) continue;
    lista.push({ id: dados[i][0], nome: dados[i][1] });
  }
  return lista;
}

function listarProjetosParaSelecao(token) {
  exigirVerRequisicoes_(token);
  var dados = obterDadosAba_(CONFIG.ABAS.PROJETOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (dados[i][4] === 'Cancelado') continue;
    lista.push({ id: dados[i][0], titulo: dados[i][3] });
  }
  return lista;
}

function listarClientesParaSelecao(token) {
  exigirVerRequisicoes_(token);
  var dados = obterDadosAba_(CONFIG.ABAS.CLIENTES);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nomeEmpresa: dados[i][2] });
  }
  return lista;
}

function listarItensParaSelecao(token) {
  exigirVerRequisicoes_(token);
  return listarItensGenerico_(CONFIG.ABAS.ITENS_MATERIAL).filter(function (item) { return item.ativo; });
}

// ---------- Requisição de Compra ----------

function listarRequisicoesCompra(token) {
  var usuario = exigirVerRequisicoes_(token);
  var dados = obterDadosAba_(CONFIG.ABAS.REQUISICOES);
  var mapaProjetos = obterMapaProjetos_();
  var mapaClientes = obterMapaNomesClientes_();
  var mapaUsuarios = obterMapaUsuarios_();
  var verTudo = podeGerenciarRequisicoes_(usuario);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (!verTudo && String(linha[9]) !== String(usuario.id) && String(linha[10]) !== String(usuario.id)) continue;
    var tipoDestino = linha[19] || 'Projeto';
    lista.push({
      id: linha[0], numero: linha[1], projetoId: linha[2],
      nomeProjeto: tipoDestino === 'VisitaTecnica' ? '' : ((mapaProjetos[linha[2]] && mapaProjetos[linha[2]].titulo) || '(projeto removido)'),
      itemId: linha[3], descricao: linha[4], quantidade: Number(linha[5]) || 0, unidade: linha[6],
      valorEstimado: Number(linha[7]) || 0,
      data: linha[8] ? Utilities.formatDate(new Date(linha[8]), 'GMT', 'yyyy-MM-dd') : '',
      responsavelId: linha[9], nomeResponsavel: mapaUsuarios[linha[9]] || '(usuário removido)',
      solicitanteId: linha[10], nomeSolicitante: mapaUsuarios[linha[10]] || '(usuário removido)',
      status: linha[11],
      cienciaPor: linha[12], nomeCienciaPor: mapaUsuarios[linha[12]] || '',
      cienciaEm: linha[13] ? Utilities.formatDate(new Date(linha[13]), 'GMT', 'yyyy-MM-dd') : '',
      formaPagamento: linha[14],
      pagoPor: linha[15], nomePagoPor: mapaUsuarios[linha[15]] || '',
      pagoEm: linha[16] ? Utilities.formatDate(new Date(linha[16]), 'GMT', 'yyyy-MM-dd') : '',
      tipoDestino: tipoDestino, clienteId: linha[20] || '',
      nomeCliente: linha[20] ? (mapaClientes[linha[20]] || '(cliente removido)') : '',
      observacoes: linha[21] || ''
    });
  }
  lista.sort(function (a, b) { return b.numero - a.numero; });
  return lista;
}

function criarRequisicaoCompra(token, dados) {
  var usuario = exigirPermissao_(token, 'requisicoes', 'criar');
  var tipoDestino = (dados && dados.tipoDestino === 'VisitaTecnica') ? 'VisitaTecnica' : 'Projeto';
  if (tipoDestino === 'VisitaTecnica') {
    if (!dados.clienteId) throw new Error('Selecione o cliente da visita técnica.');
  } else if (!dados || !dados.projetoId) {
    throw new Error('Selecione o projeto.');
  }
  if (!String(dados.descricao || '').trim()) throw new Error('Descreva o que precisa ser comprado.');
  if (!(Number(dados.quantidade) > 0)) throw new Error('Informe uma quantidade válida.');
  if (!(Number(dados.valorEstimado) > 0)) throw new Error('Informe um valor estimado válido.');
  if (!dados.data) throw new Error('Informe a data.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REQUISICOES);
  var existentes = obterDadosAba_(CONFIG.ABAS.REQUISICOES);
  var maiorNumero = 0;
  for (var i = 1; i < existentes.length; i++) {
    var n = Number(existentes[i][1]) || 0;
    if (n > maiorNumero) maiorNumero = n;
  }

  var novoId = Utilities.getUuid();
  var responsavelId = dados.responsavelId || usuario.id;
  aba.appendRow([
    novoId, maiorNumero + 1, tipoDestino === 'VisitaTecnica' ? '' : dados.projetoId, dados.itemId || '', dados.descricao.trim(),
    Number(dados.quantidade), dados.unidade || 'un', Number(dados.valorEstimado), new Date(dados.data),
    responsavelId, usuario.id, 'Pendente', '', '', '', '', '', '', new Date(),
    tipoDestino, tipoDestino === 'VisitaTecnica' ? dados.clienteId : '', String(dados.observacoes || '').trim()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.REQUISICOES);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_REQUISICAO_COMPRA', dados.descricao);
  return { sucesso: true, id: novoId, numero: maiorNumero + 1 };
}

function marcarRequisicaoCompraCiente(token, id) {
  var usuario = exigirGerenciarRequisicoes_(token);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REQUISICOES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      if (valores[i][11] !== 'Pendente') throw new Error('Esta requisição já foi marcada como ciente.');
      aba.getRange(i + 1, 12).setValue('Ciente');
      aba.getRange(i + 1, 13).setValue(usuario.id);
      aba.getRange(i + 1, 14).setValue(new Date());
      invalidarCacheAba_(CONFIG.ABAS.REQUISICOES);
      registrarLog_(usuario.id, usuario.email, 'CIENCIA_REQUISICAO_COMPRA', valores[i][4]);
      return { sucesso: true };
    }
  }
  throw new Error('Requisição não encontrada.');
}

// Compra parcelada (numeroParcelas > 1): em vez de uma baixa única, gera N contas a pagar
// futuras ("Aberto", uma por mês) no Financeiro — a requisição só registra que a compra foi
// decidida/confirmada; o controle de pagamento de cada parcela a partir daqui é o Financeiro
// normal (Entradas e Saídas), igual qualquer outra conta a pagar.
function marcarRequisicaoCompraPaga(token, id, dados) {
  var usuario = exigirGerenciarRequisicoes_(token);
  if (!dados || !dados.formaPagamento) throw new Error('Informe a forma de pagamento.');
  validarFormaPagamento_(dados.formaPagamento);
  var numeroParcelas = Math.round(Number(dados.numeroParcelas)) || 1;

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REQUISICOES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      if (valores[i][11] !== 'Ciente') throw new Error('A requisição precisa estar marcada como ciente antes de ser paga.');

      var linha = valores[i];
      var descricaoBase = linha[4] + ' (Req. Compra nº ' + linha[1] + ')';
      var lancamentoId;

      if (numeroParcelas > 1) {
        var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
        var idGrupo = Utilities.getUuid();
        var parcelas = gerarParcelas_(Number(linha[7]), numeroParcelas, new Date());
        var linhasLanc = parcelas.map(function (parcela) {
          return [
            Utilities.getUuid(), 'Saida', 'Requisição de Compra', linha[2] || '',
            descricaoBase + ' (parcela ' + parcela.numero + '/' + numeroParcelas + ')',
            parcela.valor, new Date(), parcela.vencimento, 'Aberto', '', dados.formaPagamento,
            'RequisicaoDeCompra', idGrupo, usuario.id, new Date()
          ];
        });
        var proximaLinha = abaLanc.getLastRow() + 1;
        abaLanc.getRange(proximaLinha, 1, linhasLanc.length, linhasLanc[0].length).setValues(linhasLanc);
        invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
        lancamentoId = idGrupo;
      } else {
        lancamentoId = criarLancamentoRequisicao_(
          linha[2], descricaoBase, Number(linha[7]), dados.formaPagamento,
          'Requisição de Compra', 'RequisicaoDeCompra', id, usuario
        );
      }

      aba.getRange(i + 1, 12).setValue('Pago');
      aba.getRange(i + 1, 15).setValue(dados.formaPagamento);
      aba.getRange(i + 1, 16).setValue(usuario.id);
      aba.getRange(i + 1, 17).setValue(new Date());
      aba.getRange(i + 1, 18).setValue(lancamentoId);
      invalidarCacheAba_(CONFIG.ABAS.REQUISICOES);
      registrarLog_(usuario.id, usuario.email, 'PAGAR_REQUISICAO_COMPRA', descricaoBase + (numeroParcelas > 1 ? ' (' + numeroParcelas + 'x)' : ''));
      return { sucesso: true, lancamentoId: lancamentoId };
    }
  }
  throw new Error('Requisição não encontrada.');
}

// ---------- Solicitação de Reembolso ----------

function listarReembolsos(token) {
  var usuario = exigirVerRequisicoes_(token);
  var dados = obterDadosAba_(CONFIG.ABAS.REEMBOLSOS);
  var mapaProjetos = obterMapaProjetos_();
  var mapaClientes = obterMapaNomesClientes_();
  var mapaUsuarios = obterMapaUsuarios_();
  var verTudo = podeGerenciarRequisicoes_(usuario);

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var linha = dados[i];
    if (!verTudo && String(linha[7]) !== String(usuario.id) && String(linha[8]) !== String(usuario.id)) continue;
    var tipoDestino = linha[16] || 'Projeto';
    var tipoDespesa = linha[19] || 'Outro';
    lista.push({
      id: linha[0], numero: linha[1], projetoId: linha[2],
      nomeProjeto: tipoDestino !== 'Projeto' ? '' : ((mapaProjetos[linha[2]] && mapaProjetos[linha[2]].titulo) || '(projeto removido)'),
      descricao: linha[3], valor: Number(linha[4]) || 0,
      data: linha[5] ? Utilities.formatDate(new Date(linha[5]), 'GMT', 'yyyy-MM-dd') : '',
      formaPagamento: linha[6],
      responsavelId: linha[7], nomeResponsavel: mapaUsuarios[linha[7]] || '(usuário removido)',
      solicitanteId: linha[8], nomeSolicitante: mapaUsuarios[linha[8]] || '(usuário removido)',
      status: linha[9],
      cienciaPor: linha[10], nomeCienciaPor: mapaUsuarios[linha[10]] || '',
      cienciaEm: linha[11] ? Utilities.formatDate(new Date(linha[11]), 'GMT', 'yyyy-MM-dd') : '',
      pagoPor: linha[12], nomePagoPor: mapaUsuarios[linha[12]] || '',
      pagoEm: linha[13] ? Utilities.formatDate(new Date(linha[13]), 'GMT', 'yyyy-MM-dd') : '',
      tipoDestino: tipoDestino, clienteId: linha[17] || '',
      nomeCliente: linha[17] ? (mapaClientes[linha[17]] || '(cliente removido)') : '',
      observacoes: linha[18] || '',
      tipoDespesa: tipoDespesa, rotuloTipoDespesa: rotuloTipoDespesaReembolso_(tipoDespesa)
    });
  }
  lista.sort(function (a, b) { return b.numero - a.numero; });
  return lista;
}

// Destino "Administrativo": gasto que não é nem obra nem visita a um cliente específico
// (ex: serviço interno, deslocamento administrativo) — não exige nem Projeto nem Cliente.
function criarReembolso(token, dados) {
  var usuario = exigirPermissao_(token, 'requisicoes', 'criar');
  var tiposDestinoValidos = ['Projeto', 'VisitaTecnica', 'Administrativo'];
  var tipoDestino = (dados && tiposDestinoValidos.indexOf(dados.tipoDestino) !== -1) ? dados.tipoDestino : 'Projeto';
  if (tipoDestino === 'VisitaTecnica') {
    if (!dados.clienteId) throw new Error('Selecione o cliente da visita técnica.');
  } else if (tipoDestino === 'Projeto') {
    if (!dados || !dados.projetoId) throw new Error('Selecione a obra.');
  }
  var tipoDespesa = (dados && TIPOS_DESPESA_REEMBOLSO.indexOf(dados.tipoDespesa) !== -1) ? dados.tipoDespesa : 'Outro';
  if (!(Number(dados.valor) > 0)) throw new Error('Informe um valor válido.');
  if (!dados.data) throw new Error('Informe a data.');
  if (!dados.formaPagamento) throw new Error('Informe a forma de pagamento.');
  validarFormaPagamento_(dados.formaPagamento);

  // Descrição é opcional pra lançar rápido pelo celular — sem ela, usa o Tipo de Despesa +
  // destino como descrição padrão (dá pra detalhar depois, se precisar).
  var descricao = String(dados.descricao || '').trim();
  if (!descricao) {
    var rotuloDestino = tipoDestino === 'VisitaTecnica' ? 'visita técnica' : (tipoDestino === 'Administrativo' ? 'administrativo' : 'obra');
    descricao = rotuloTipoDespesaReembolso_(tipoDespesa) + ' (' + rotuloDestino + ')';
  }

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REEMBOLSOS);
  var existentes = obterDadosAba_(CONFIG.ABAS.REEMBOLSOS);
  var maiorNumero = 0;
  for (var i = 1; i < existentes.length; i++) {
    var n = Number(existentes[i][1]) || 0;
    if (n > maiorNumero) maiorNumero = n;
  }

  var novoId = Utilities.getUuid();
  var responsavelId = dados.responsavelId || usuario.id;
  var numero = maiorNumero + 1;

  // Sem etapa de "ciente" — o reembolso já nasce como conta a pagar de verdade no Financeiro
  // (status "Aberto", categoria = Tipo de Despesa), no valor e vencimento da própria data
  // informada. Pagar o reembolso só dá baixa nesse mesmo lançamento (ver marcarReembolsoPago).
  var mapaUsuarios = obterMapaUsuarios_();
  var nomeResponsavel = mapaUsuarios[responsavelId] || '';
  var categoria = rotuloTipoDespesaReembolso_(tipoDespesa);
  var descricaoLancamento = descricao + ' (Reembolso nº ' + numero + ')';
  var lancamentoId = criarLancamentoRequisicaoAberto_(
    tipoDestino === 'Projeto' ? dados.projetoId : '', descricaoLancamento, Number(dados.valor), dados.data,
    nomeResponsavel, categoria, 'Reembolso', novoId, usuario
  );

  aba.appendRow([
    novoId, numero, tipoDestino === 'Projeto' ? dados.projetoId : '', descricao, Number(dados.valor),
    new Date(dados.data), dados.formaPagamento, responsavelId, usuario.id, 'Aberto',
    '', '', '', '', lancamentoId, new Date(),
    tipoDestino, tipoDestino === 'VisitaTecnica' ? dados.clienteId : '', String(dados.observacoes || '').trim(),
    tipoDespesa
  ]);
  invalidarCacheAba_(CONFIG.ABAS.REEMBOLSOS);
  registrarLog_(usuario.id, usuario.email, 'CRIAR_REEMBOLSO', descricao);
  return { sucesso: true, id: novoId, numero: numero };
}

function marcarReembolsoPago(token, id) {
  var usuario = exigirGerenciarRequisicoes_(token);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.REEMBOLSOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(id)) {
      if (valores[i][9] !== 'Aberto') throw new Error('Este reembolso já foi pago.');

      var linha = valores[i];
      var lancamentoId = linha[14];
      if (lancamentoId) darBaixaLancamentoPorId_(lancamentoId, new Date());

      aba.getRange(i + 1, 10).setValue('Pago');
      aba.getRange(i + 1, 13).setValue(usuario.id);
      aba.getRange(i + 1, 14).setValue(new Date());
      invalidarCacheAba_(CONFIG.ABAS.REEMBOLSOS);
      registrarLog_(usuario.id, usuario.email, 'PAGAR_REEMBOLSO', linha[3]);
      return { sucesso: true, lancamentoId: lancamentoId };
    }
  }
  throw new Error('Reembolso não encontrado.');
}
