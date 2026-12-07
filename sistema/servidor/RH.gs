// ---------- Configuração de Encargos Trabalhistas ----------

function obterConfigEncargosRH(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.CONFIG_ENCARGOS_RH);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nome: dados[i][1], percentual: Number(dados[i][2]) || 0, ordem: Number(dados[i][3]) || 0 });
  }
  lista.sort(function (a, b) { return a.ordem - b.ordem; });
  return lista;
}

function salvarConfigEncargosRH(token, lista) {
  exigirPermissao_(token, 'rh', 'editar');
  if (!lista || lista.length === 0) throw new Error('Informe ao menos um encargo.');
  lista.forEach(function (e) {
    if (!String(e.nome || '').trim()) throw new Error('Todos os encargos precisam de um nome.');
  });

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONFIG_ENCARGOS_RH);
  aba.clear();
  aba.appendRow(['ID', 'Nome', 'Percentual', 'Ordem']);
  aba.setFrozenRows(1);
  aba.getRange(1, 1, 1, 4).setFontWeight('bold');

  var linhas = lista.map(function (e, idx) {
    return [e.id || Utilities.getUuid(), String(e.nome).trim(), Number(e.percentual) || 0, idx + 1];
  });
  aba.getRange(2, 1, linhas.length, 4).setValues(linhas);
  invalidarCacheAba_(CONFIG.ABAS.CONFIG_ENCARGOS_RH);
  return { sucesso: true };
}

function obterTotalPercentualEncargosRH(token) {
  exigirPermissao_(token, 'rh', 'ver');
  return obterTotalPercentualEncargos_();
}

function obterTotalPercentualEncargos_() {
  var dados = obterDadosAba_(CONFIG.ABAS.CONFIG_ENCARGOS_RH);
  var total = 0;
  for (var i = 1; i < dados.length; i++) total += Number(dados[i][2]) || 0;
  return total;
}

// ---------- Funções (cargo/custo por hora) ----------

function arredondarMoeda_(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function calcularCustoHoraFuncao_(funcao, totalEncargosPercentual) {
  var horasAno = CONFIG.RH_HORAS_MES * 12;
  var salarioHora = Number(funcao.salarioHora) || 0;
  var encargosHora = salarioHora * (totalEncargosPercentual / 100);
  var ferramentasHora = (Number(funcao.ferramentasAnual) || 0) / horasAno;
  var asoHora = (Number(funcao.asoAnual) || 0) / horasAno;
  var epiHora = (Number(funcao.epiAnual) || 0) / horasAno;
  var uniformeHora = (Number(funcao.uniformeAnual) || 0) / horasAno;
  var beneficiosHora = (Number(funcao.beneficiosMensal) || 0) / CONFIG.RH_HORAS_MES;
  var total = salarioHora + encargosHora + ferramentasHora + asoHora + epiHora + uniformeHora + beneficiosHora;
  return {
    salarioHora: arredondarMoeda_(salarioHora),
    encargosHora: arredondarMoeda_(encargosHora),
    ferramentasHora: arredondarMoeda_(ferramentasHora),
    asoHora: arredondarMoeda_(asoHora),
    epiHora: arredondarMoeda_(epiHora),
    uniformeHora: arredondarMoeda_(uniformeHora),
    beneficiosHora: arredondarMoeda_(beneficiosHora),
    custoHoraTotal: arredondarMoeda_(total)
  };
}

function montarFuncaoComCusto_(linha, totalEncargosPercentual) {
  var funcao = {
    id: linha[0], nome: linha[1], salarioHora: Number(linha[2]) || 0,
    ferramentasAnual: Number(linha[3]) || 0, asoAnual: Number(linha[4]) || 0,
    epiAnual: Number(linha[5]) || 0, uniformeAnual: Number(linha[6]) || 0,
    beneficiosMensal: Number(linha[7]) || 0, ativo: linha[8]
  };
  funcao.custo = calcularCustoHoraFuncao_(funcao, totalEncargosPercentual);
  return funcao;
}

function listarFuncoes(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var totalEncargos = obterTotalPercentualEncargos_();
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push(montarFuncaoComCusto_(dados[i], totalEncargos));
  }
  return lista;
}

function obterFuncao(token, funcaoId) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var totalEncargos = obterTotalPercentualEncargos_();
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcaoId)) return montarFuncaoComCusto_(dados[i], totalEncargos);
  }
  throw new Error('Função não encontrada.');
}

function validarDadosFuncao_(dados) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome da função.');
}

function criarFuncao(token, dados) {
  exigirPermissao_(token, 'rh', 'criar');
  validarDadosFuncao_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCOES);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, dados.nome.trim(), Number(dados.salarioHora) || 0,
    Number(dados.ferramentasAnual) || 0, Number(dados.asoAnual) || 0, Number(dados.epiAnual) || 0,
    Number(dados.uniformeAnual) || 0, Number(dados.beneficiosMensal) || 0, true, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.FUNCOES);
  return { sucesso: true, id: novoId };
}

function editarFuncao(token, funcaoId, dados) {
  exigirPermissao_(token, 'rh', 'editar');
  validarDadosFuncao_(dados);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCOES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(funcaoId)) {
      aba.getRange(i + 1, 2, 1, 7).setValues([[
        dados.nome.trim(), Number(dados.salarioHora) || 0,
        Number(dados.ferramentasAnual) || 0, Number(dados.asoAnual) || 0, Number(dados.epiAnual) || 0,
        Number(dados.uniformeAnual) || 0, Number(dados.beneficiosMensal) || 0
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.FUNCOES);
      return { sucesso: true };
    }
  }
  throw new Error('Função não encontrada.');
}

function alternarStatusFuncao(token, funcaoId, ativo) {
  exigirPermissao_(token, 'rh', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCOES);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(funcaoId)) {
      aba.getRange(i + 1, 9).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.FUNCOES);
      return { sucesso: true };
    }
  }
  throw new Error('Função não encontrada.');
}

function obterCustoHoraFuncao_(funcaoId) {
  if (!funcaoId) return 0;
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var totalEncargos = obterTotalPercentualEncargos_();
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcaoId)) {
      return calcularCustoHoraFuncao_({
        salarioHora: dados[i][2], ferramentasAnual: dados[i][3], asoAnual: dados[i][4],
        epiAnual: dados[i][5], uniformeAnual: dados[i][6], beneficiosMensal: dados[i][7]
      }, totalEncargos).custoHoraTotal;
    }
  }
  return 0;
}

// Vínculos "simplificados" (Terceirizado e Pessoa de Confiança) não têm encargos
// trabalhistas, ASO ou uniforme — só o valor pago por hora, o rateio de ferramentas e EPI,
// o benefício mensal e a refeição (custo por dia trabalhado, convertido a hora considerando
// 22 dias úteis/mês — mesma referência usada no RH para 190h/mês). Pessoa de Confiança é para
// quando o dono/sócio cobre a função de um funcionário: mesmo motor de custo do Terceirizado,
// só com rótulo e relatórios separados.
var RH_DIAS_UTEIS_MES = 22;
var RH_VINCULOS_SIMPLIFICADOS = ['Terceirizado', 'PessoaConfianca'];

function ehVinculoSimplificado_(tipoVinculo) {
  return RH_VINCULOS_SIMPLIFICADOS.indexOf(tipoVinculo) !== -1;
}

function calcularCustoHoraVinculoSimplificado_(linha) {
  var horasAno = CONFIG.RH_HORAS_MES * 12;
  var valorHora = Number(linha[10]) || 0;
  var ferramentasHora = (Number(linha[11]) || 0) / horasAno;
  var epiHora = (Number(linha[12]) || 0) / horasAno;
  var beneficioHora = (Number(linha[13]) || 0) / CONFIG.RH_HORAS_MES;
  var refeicaoHora = (Number(linha[14]) || 0) * RH_DIAS_UTEIS_MES / CONFIG.RH_HORAS_MES;
  return arredondarMoeda_(valorHora + ferramentasHora + epiHora + beneficioHora + refeicaoHora);
}

// Salário individual (por funcionário) sobrescreve o salário/h padrão da Função, mas os
// demais custos (encargos, ferramentas, ASO, EPI, uniforme, benefícios) continuam vindo da
// Função normalmente.
function obterCustoHoraFuncaoComSalario_(funcaoId, salarioHoraOverride) {
  if (!funcaoId) return 0;
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var totalEncargos = obterTotalPercentualEncargos_();
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcaoId)) {
      return calcularCustoHoraFuncao_({
        salarioHora: salarioHoraOverride, ferramentasAnual: dados[i][3], asoAnual: dados[i][4],
        epiAnual: dados[i][5], uniformeAnual: dados[i][6], beneficiosMensal: dados[i][7]
      }, totalEncargos).custoHoraTotal;
    }
  }
  return 0;
}

function obterCustoHoraFuncionario_(funcionarioId) {
  if (!funcionarioId) return 0;
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) {
      var tipoVinculo = dados[i][8] || 'Proprio';
      if (ehVinculoSimplificado_(tipoVinculo)) return calcularCustoHoraVinculoSimplificado_(dados[i]);
      var salarioOverride = Number(dados[i][15]) || 0;
      return salarioOverride > 0
        ? obterCustoHoraFuncaoComSalario_(dados[i][3], salarioOverride)
        : obterCustoHoraFuncao_(dados[i][3]);
    }
  }
  return 0;
}

function obterMapaFuncoes_() {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var mapa = {};
  for (var i = 1; i < dados.length; i++) mapa[dados[i][0]] = { nome: dados[i][1] };
  return mapa;
}

// ---------- Configuração de Horas Extras e Adicional Noturno ----------

function obterConfigHorasExtras_() {
  var linha = obterDadosAba_(CONFIG.ABAS.CONFIG_HORAS_EXTRAS)[1];
  return {
    jornadaNormalHoras: Number(linha[1]) || 9,
    percentualExtra50: Number(linha[2]) || 50,
    percentualExtra100: Number(linha[3]) || 100,
    percentualNoturno: Number(linha[4]) || 35,
    horaInicioNoturno: linha[5] || '22:00',
    horaFimNoturno: linha[6] || '05:00'
  };
}

function obterConfigHorasExtras(token) {
  exigirPermissao_(token, 'rh', 'ver');
  return obterConfigHorasExtras_();
}

function salvarConfigHorasExtras(token, dados) {
  exigirPermissao_(token, 'rh', 'editar');
  if (!dados) throw new Error('Informe os dados de horas extras.');

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.CONFIG_HORAS_EXTRAS);
  aba.getRange(2, 2, 1, 6).setValues([[
    Number(dados.jornadaNormalHoras) || 9, Number(dados.percentualExtra50) || 50,
    Number(dados.percentualExtra100) || 100, Number(dados.percentualNoturno) || 35,
    dados.horaInicioNoturno || '22:00', dados.horaFimNoturno || '05:00'
  ]]);
  aba.getRange(2, 8).setValue(new Date());
  invalidarCacheAba_(CONFIG.ABAS.CONFIG_HORAS_EXTRAS);
  return { sucesso: true };
}

function paraMinutosDoDia_(hhmm) {
  var partes = String(hhmm).split(':');
  return Number(partes[0]) * 60 + Number(partes[1]);
}

// Divide o(s) turno(s) trabalhado(s) no dia (1º turno antes do intervalo, 2º turno depois —
// se só o 1º vier preenchido, considera que não houve intervalo) em normal / extra 50%
// (jornada excedida, contando os dois turnos juntos, ou sábado) / extra 100% (domingo ou
// feriado), soma o adicional noturno (22h-5h, configurável) sobre as horas que caírem nessa
// janela, e devolve o custo total já com todos os adicionais aplicados.
function calcularCustoMaoDeObraDetalhado_(horarios, dataIso, ehFeriado, custoHora) {
  var config = obterConfigHorasExtras_();

  var segmentos = [];
  if (horarios.entrada1 && horarios.saida1) {
    var ini1 = paraMinutosDoDia_(horarios.entrada1);
    var fim1 = paraMinutosDoDia_(horarios.saida1);
    if (fim1 <= ini1) fim1 += 24 * 60;
    segmentos.push([ini1, fim1]);
  }
  if (horarios.entrada2 && horarios.saida2) {
    var ini2 = paraMinutosDoDia_(horarios.entrada2);
    var fim2 = paraMinutosDoDia_(horarios.saida2);
    if (fim2 <= ini2) fim2 += 24 * 60;
    segmentos.push([ini2, fim2]);
  }

  var data = new Date(dataIso + 'T00:00:00');
  var diaSemana = data.getDay();
  var ehDomingoOuFeriado = !!ehFeriado || diaSemana === 0;
  var ehSabado = diaSemana === 6;

  var jornadaLimiteMinutos = config.jornadaNormalHoras * 60;
  var minutoIniNoturno = paraMinutosDoDia_(config.horaInicioNoturno);
  var minutoFimNoturno = paraMinutosDoDia_(config.horaFimNoturno);

  var minutosNormais = 0, minutosExtra50 = 0, minutosExtra100 = 0, minutosNoturnos = 0;
  var duracaoAcumulada = 0;
  var totalMinutosTrabalhados = 0;

  segmentos.forEach(function (seg) {
    for (var m = seg[0]; m < seg[1]; m++) {
      var tipoExtra;
      if (ehDomingoOuFeriado) tipoExtra = 100;
      else if (ehSabado) tipoExtra = 50;
      else tipoExtra = (duracaoAcumulada < jornadaLimiteMinutos) ? 0 : 50;

      if (tipoExtra === 0) minutosNormais++;
      else if (tipoExtra === 50) minutosExtra50++;
      else minutosExtra100++;

      duracaoAcumulada++;
      totalMinutosTrabalhados++;

      var minutoRelogio = m % (24 * 60);
      var noturno = minutoIniNoturno > minutoFimNoturno
        ? (minutoRelogio >= minutoIniNoturno || minutoRelogio < minutoFimNoturno)
        : (minutoRelogio >= minutoIniNoturno && minutoRelogio < minutoFimNoturno);
      if (noturno) minutosNoturnos++;
    }
  });

  var horasNormais = arredondarMoeda_(minutosNormais / 60);
  var horasExtra50 = arredondarMoeda_(minutosExtra50 / 60);
  var horasExtra100 = arredondarMoeda_(minutosExtra100 / 60);
  var horasNoturnas = arredondarMoeda_(minutosNoturnos / 60);

  var custoBase = (horasNormais + horasExtra50 * (1 + config.percentualExtra50 / 100) +
    horasExtra100 * (1 + config.percentualExtra100 / 100)) * custoHora;
  var custoNoturno = horasNoturnas * custoHora * (config.percentualNoturno / 100);

  return {
    horas: arredondarMoeda_(totalMinutosTrabalhados / 60),
    horasNormais: horasNormais, horasExtra50: horasExtra50, horasExtra100: horasExtra100, horasNoturnas: horasNoturnas,
    custoTotal: arredondarMoeda_(custoBase + custoNoturno)
  };
}

// ---------- Funcionários ----------

function obterPastaFuncionario_(funcionarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) {
      var pastaId = dados[i][6];
      return pastaId ? DriveApp.getFolderById(pastaId) : null;
    }
  }
  return null;
}

function listarFuncionarios(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapaFuncoes = obterMapaFuncoes_();
  var mapaSocios = obterMapaSocios_();
  var alertas = contarDocumentosAlertaPorFuncionario_();

  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    var funcaoId = dados[i][3];
    var tipoVinculo = dados[i][8] || 'Proprio';
    var socioId = dados[i][16] || '';
    lista.push({
      id: dados[i][0], nome: dados[i][1], cpf: rhCpf_(dados[i][2]), funcaoId: funcaoId, tipoVinculo: tipoVinculo,
      nomeFuncao: ehVinculoSimplificado_(tipoVinculo)
        ? (dados[i][9] || '(sem descrição)')
        : ((mapaFuncoes[funcaoId] && mapaFuncoes[funcaoId].nome) || '(função removida)'),
      dataAdmissao: dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'yyyy-MM-dd') : '',
      ativo: dados[i][5], documentosAlerta: alertas[dados[i][0]] || 0,
      socioId: socioId, nomeSocio: socioId ? ((mapaSocios[socioId] && mapaSocios[socioId].nome) || '(sócio removido)') : ''
    });
  }
  return lista.reverse();
}

function obterFuncionario(token, funcionarioId) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);

  var funcionario = null;
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) {
      var pastaId = dados[i][6];
      var tipoVinculoFunc = dados[i][8] || 'Proprio';
      var salarioHoraOverride = Number(dados[i][15]) || 0;
      var socioId = dados[i][16] || '';
      funcionario = {
        id: dados[i][0], nome: dados[i][1], cpf: rhCpf_(dados[i][2]), funcaoId: dados[i][3],
        dataAdmissao: dados[i][4] ? Utilities.formatDate(new Date(dados[i][4]), 'GMT', 'yyyy-MM-dd') : '',
        ativo: dados[i][5], pastaUrl: pastaId ? ('https://drive.google.com/drive/folders/' + pastaId) : '',
        tipoVinculo: tipoVinculoFunc, funcaoDescricao: dados[i][9] || '',
        valorPagamentoHora: Number(dados[i][10]) || 0, ferramentasAnual: Number(dados[i][11]) || 0,
        epiAnual: Number(dados[i][12]) || 0, beneficioMensal: Number(dados[i][13]) || 0,
        refeicaoDiaria: Number(dados[i][14]) || 0, salarioHoraOverride: salarioHoraOverride,
        socioId: socioId,
        custoHoraTotal: ehVinculoSimplificado_(tipoVinculoFunc)
          ? calcularCustoHoraVinculoSimplificado_(dados[i])
          : (salarioHoraOverride > 0
            ? obterCustoHoraFuncaoComSalario_(dados[i][3], salarioHoraOverride)
            : obterCustoHoraFuncao_(dados[i][3]))
      };
      break;
    }
  }
  if (!funcionario) throw new Error('Funcionário não encontrado.');

  if (funcionario.socioId) {
    var socioVinculado = obterMapaSocios_()[funcionario.socioId];
    funcionario.nomeSocio = socioVinculado ? socioVinculado.nome : '(sócio removido)';
  }
  funcionario.documentos = listarDocumentosFuncionario_(funcionarioId);
  return funcionario;
}

function normalizarTipoVinculo_(valor) {
  return ehVinculoSimplificado_(valor) ? valor : 'Proprio';
}

function validarDadosFuncionario_(dados) {
  if (!dados || !String(dados.nome || '').trim()) throw new Error('Informe o nome do funcionário.');
  if (ehVinculoSimplificado_(dados.tipoVinculo)) {
    if (!String(dados.funcaoDescricao || '').trim()) throw new Error('Informe a função/serviço.');
    if (Number(dados.valorPagamentoHora) < 0) throw new Error('O valor de pagamento por hora não pode ser negativo.');
  } else {
    if (!dados.funcaoId) throw new Error('Selecione a função do funcionário.');
  }
}

function criarFuncionario(token, dados) {
  exigirPermissao_(token, 'rh', 'criar');
  validarDadosFuncionario_(dados);

  var tipoVinculo = normalizarTipoVinculo_(dados.tipoVinculo);
  var simplificado = ehVinculoSimplificado_(tipoVinculo);
  var cpfLimpo = rhCpf_(dados.cpf);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);

  var pastaRH = obterPastaPorChave_('PASTA_RH_ID');
  var nomePasta = dados.nome.trim() + (cpfLimpo ? ' - ' + cpfLimpo : '');
  var pastaFuncionario = pastaRH.createFolder(nomePasta);
  pastaFuncionario.createFolder('Documentos');

  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, dados.nome.trim(), (cpfLimpo ? "'" + cpfLimpo : ''), !simplificado ? dados.funcaoId : '',
    dados.dataAdmissao ? new Date(dados.dataAdmissao) : '', true, pastaFuncionario.getId(), new Date(),
    tipoVinculo,
    simplificado ? String(dados.funcaoDescricao || '').trim() : '',
    simplificado ? (Number(dados.valorPagamentoHora) || 0) : '',
    simplificado ? (Number(dados.ferramentasAnual) || 0) : '',
    simplificado ? (Number(dados.epiAnual) || 0) : '',
    simplificado ? (Number(dados.beneficioMensal) || 0) : '',
    simplificado ? (Number(dados.refeicaoDiaria) || 0) : '',
    !simplificado ? (Number(dados.salarioHoraOverride) || 0) : '',
    tipoVinculo === 'PessoaConfianca' ? (dados.socioId || '') : ''
  ]);
  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);

  var solicitante = validarSessao(token).usuario;
  registrarLog_(solicitante.id, solicitante.email, 'CRIAR_FUNCIONARIO', dados.nome);
  return { sucesso: true, id: novoId };
}

function editarFuncionario(token, funcionarioId, dados) {
  exigirPermissao_(token, 'rh', 'editar');
  validarDadosFuncionario_(dados);

  var tipoVinculo = normalizarTipoVinculo_(dados.tipoVinculo);
  var simplificado = ehVinculoSimplificado_(tipoVinculo);
  var cpfLimpo = rhCpf_(dados.cpf);
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(funcionarioId)) {
      aba.getRange(i + 1, 2, 1, 4).setValues([[
        dados.nome.trim(), (cpfLimpo ? "'" + cpfLimpo : ''), !simplificado ? dados.funcaoId : '',
        dados.dataAdmissao ? new Date(dados.dataAdmissao) : ''
      ]]);
      aba.getRange(i + 1, 9, 1, 9).setValues([[
        tipoVinculo,
        simplificado ? String(dados.funcaoDescricao || '').trim() : '',
        simplificado ? (Number(dados.valorPagamentoHora) || 0) : '',
        simplificado ? (Number(dados.ferramentasAnual) || 0) : '',
        simplificado ? (Number(dados.epiAnual) || 0) : '',
        simplificado ? (Number(dados.beneficioMensal) || 0) : '',
        simplificado ? (Number(dados.refeicaoDiaria) || 0) : '',
        !simplificado ? (Number(dados.salarioHoraOverride) || 0) : '',
        tipoVinculo === 'PessoaConfianca' ? (dados.socioId || '') : ''
      ]]);
      invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
      return { sucesso: true };
    }
  }
  throw new Error('Funcionário não encontrado.');
}

function alternarStatusFuncionario(token, funcionarioId, ativo) {
  exigirPermissao_(token, 'rh', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(funcionarioId)) {
      aba.getRange(i + 1, 6).setValue(!!ativo);
      invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIOS);
      return { sucesso: true };
    }
  }
  throw new Error('Funcionário não encontrado.');
}

function obterPastaFuncionario_(funcionarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) {
      var pastaId = dados[i][6];
      if (!pastaId) return null;
      try { return DriveApp.getFolderById(pastaId); } catch (e) { return null; }
    }
  }
  return null;
}

function listarFuncionariosAtivos(token) {
  exigirPermissao_(token, 'projetos', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var mapaFuncoes = obterMapaFuncoes_();
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][5]) continue;
    var funcaoId = dados[i][3];
    var tipoVinculo = dados[i][8] || 'Proprio';
    lista.push({
      id: dados[i][0], nome: dados[i][1], tipoVinculo: tipoVinculo,
      nomeFuncao: ehVinculoSimplificado_(tipoVinculo)
        ? (dados[i][9] || rotuloVinculo_(tipoVinculo)) + ' (' + rotuloVinculo_(tipoVinculo).toLowerCase() + ')'
        : ((mapaFuncoes[funcaoId] && mapaFuncoes[funcaoId].nome) || '(função removida)')
    });
  }
  return lista;
}

function rotuloVinculo_(tipoVinculo) {
  if (tipoVinculo === 'Terceirizado') return 'Terceirizado';
  if (tipoVinculo === 'PessoaConfianca') return 'Pessoa de Confiança';
  return 'Próprio';
}

// ---------- Tipos de documento (checklist configurável) ----------

function listarTiposDocumento(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.TIPOS_DOCUMENTO_FUNCIONARIO);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    lista.push({ id: dados[i][0], nome: dados[i][1], categoria: dados[i][2], ordem: Number(dados[i][3]) || 0 });
  }
  lista.sort(function (a, b) { return a.ordem - b.ordem; });
  return lista;
}

// ---------- Documentos do funcionário ----------

function diasParaVencer_(dataValidadeIso) {
  if (!dataValidadeIso) return null;
  var hojeIso = Utilities.formatDate(new Date(), 'GMT-3', 'yyyy-MM-dd');
  var hoje = new Date(hojeIso + 'T00:00:00');
  var validade = new Date(dataValidadeIso + 'T00:00:00');
  return Math.round((validade - hoje) / 86400000);
}

function listarDocumentosFuncionario_(funcionarioId) {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) === String(funcionarioId)) {
      var validadeIso = dados[i][5] ? Utilities.formatDate(new Date(dados[i][5]), 'GMT', 'yyyy-MM-dd') : '';
      var dias = validadeIso ? diasParaVencer_(validadeIso) : null;
      lista.push({
        id: dados[i][0], tipoDocumento: dados[i][2], arquivoId: dados[i][3], nomeArquivo: dados[i][4],
        urlDownload: dados[i][3] ? ('https://drive.google.com/uc?export=download&id=' + dados[i][3]) : '',
        validade: validadeIso,
        dataUpload: dados[i][6] ? Utilities.formatDate(new Date(dados[i][6]), 'GMT', 'dd/MM/yyyy') : '',
        diasParaVencer: dias,
        alerta: dias !== null && dias <= 30
      });
    }
  }
  lista.sort(function (a, b) { return a.tipoDocumento.localeCompare(b.tipoDocumento); });
  return lista;
}

function contarDocumentosAlertaPorFuncionario_() {
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
  var contagem = {};
  for (var i = 1; i < dados.length; i++) {
    if (!dados[i][5]) continue;
    var validadeIso = Utilities.formatDate(new Date(dados[i][5]), 'GMT', 'yyyy-MM-dd');
    if (diasParaVencer_(validadeIso) <= 30) {
      var fid = dados[i][1];
      contagem[fid] = (contagem[fid] || 0) + 1;
    }
  }
  return contagem;
}

function anexarDocumentoFuncionario(token, funcionarioId, dados) {
  var usuario = exigirPermissao_(token, 'rh', 'editar');
  if (!dados || !String(dados.tipoDocumento || '').trim()) throw new Error('Selecione o tipo de documento.');
  if (!dados.arquivo || !dados.arquivo.data) throw new Error('Selecione o arquivo para anexar.');

  var pastaFuncionario = obterPastaFuncionario_(funcionarioId);
  if (!pastaFuncionario) throw new Error('Pasta do funcionário não encontrada no Drive.');
  var pastaDocumentos = obterOuCriarPasta_('Documentos', pastaFuncionario);

  var bytes = Utilities.base64Decode(dados.arquivo.data);
  var blob = Utilities.newBlob(bytes, dados.arquivo.mimeType, dados.arquivo.nome || 'documento');
  var arquivo = pastaDocumentos.createFile(blob);

  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
  var novoId = Utilities.getUuid();
  aba.appendRow([
    novoId, funcionarioId, dados.tipoDocumento.trim(), arquivo.getId(), arquivo.getName(),
    dados.validade ? new Date(dados.validade) : '', new Date(), usuario.id
  ]);
  invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);

  registrarLog_(usuario.id, usuario.email, 'ANEXAR_DOCUMENTO_FUNCIONARIO', dados.tipoDocumento);
  return { sucesso: true, id: novoId };
}

function excluirDocumentoFuncionario(token, documentoId) {
  exigirPermissao_(token, 'rh', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(documentoId)) {
      var arquivoId = valores[i][3];
      if (arquivoId) {
        try { DriveApp.getFileById(arquivoId).setTrashed(true); } catch (e) { /* arquivo já removido */ }
      }
      aba.deleteRow(i + 1);
      invalidarCacheAba_(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
      return { sucesso: true };
    }
  }
  throw new Error('Documento não encontrado.');
}

// ---------- Relatório de documentos a vencer ----------

function relatorioDocumentosVencendo(token) {
  exigirPermissao_(token, 'rh', 'ver');
  var dadosDocs = obterDadosAba_(CONFIG.ABAS.FUNCIONARIO_DOCUMENTOS);
  var dadosFunc = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);

  var mapaFuncionarios = {};
  for (var f = 1; f < dadosFunc.length; f++) {
    mapaFuncionarios[dadosFunc[f][0]] = { nome: dadosFunc[f][1], ativo: dadosFunc[f][5] };
  }

  var lista = [];
  for (var i = 1; i < dadosDocs.length; i++) {
    if (!dadosDocs[i][5]) continue;
    var funcionario = mapaFuncionarios[dadosDocs[i][1]];
    if (!funcionario || !funcionario.ativo) continue;

    var validadeIso = Utilities.formatDate(new Date(dadosDocs[i][5]), 'GMT', 'yyyy-MM-dd');
    var dias = diasParaVencer_(validadeIso);
    if (dias > 30) continue;

    lista.push({
      funcionarioId: dadosDocs[i][1], nomeFuncionario: funcionario.nome,
      tipoDocumento: dadosDocs[i][2], validade: validadeIso, diasParaVencer: dias,
      vencido: dias < 0
    });
  }
  lista.sort(function (a, b) { return a.diasParaVencer - b.diasParaVencer; });
  return lista;
}

// ---------- Folha de Pagamento (gera Contas a Pagar no Financeiro) ----------

// Próprio: salário mensal fixo (salarioHora da Função x 190h) + adicional de horas extras/
// noturno apontado em RDO no mês (o salário fixo já cobre a jornada normal — só o adicional
// de hora extra/noturno é somado em cima, não a hora "normal" de novo).
// Terceirizado: soma do CustoTotal já calculado em cada apontamento de RDO (DiarioMaoDeObra)
// cujo RDO caiu dentro do mês pedido — ou seja, só entra o que foi de fato apontado como
// trabalhado (pago por hora), horas extras já embutidas no CustoTotal.
function calcularValoresFolhaMes_(mesAno) {
  var dadosFunc = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var dadosFuncoes = obterDadosAba_(CONFIG.ABAS.FUNCOES);
  var mapaSalarioHora = {};
  for (var f = 1; f < dadosFuncoes.length; f++) mapaSalarioHora[dadosFuncoes[f][0]] = Number(dadosFuncoes[f][2]) || 0;

  var dadosRdo = obterDadosAba_(CONFIG.ABAS.DIARIOS_OBRA);
  var mesPorRdoId = {};
  for (var r = 1; r < dadosRdo.length; r++) {
    mesPorRdoId[dadosRdo[r][0]] = dadosRdo[r][3] ? Utilities.formatDate(new Date(dadosRdo[r][3]), 'GMT', 'yyyy-MM') : '';
  }

  // CustoTotal de cada apontamento já embute o adicional de 50%/100%/noturno
  // (calcularCustoMaoDeObraDetalhado_). "Adicional" aqui é só a parte que passa do valor de
  // Horas × CustoHora — ou seja, só o adicional de hora extra/noturno, sem contar de novo a
  // hora "base" que pra um Próprio já está coberta pelo salário fixo mensal.
  var dadosMdo = obterDadosAba_(CONFIG.ABAS.DIARIO_MAO_DE_OBRA);
  var valorApontadoPorFuncionario = {};
  var adicionalHorasExtrasPorFuncionario = {};
  for (var m = 1; m < dadosMdo.length; m++) {
    if (mesPorRdoId[dadosMdo[m][1]] !== mesAno) continue;
    var fid = dadosMdo[m][2];
    var horas = Number(dadosMdo[m][3]) || 0;
    var custoHora = Number(dadosMdo[m][4]) || 0;
    var custoTotal = Number(dadosMdo[m][5]) || 0;
    valorApontadoPorFuncionario[fid] = (valorApontadoPorFuncionario[fid] || 0) + custoTotal;
    var adicional = custoTotal - (horas * custoHora);
    if (adicional > 0) {
      adicionalHorasExtrasPorFuncionario[fid] = (adicionalHorasExtrasPorFuncionario[fid] || 0) + adicional;
    }
  }

  var lista = [];
  for (var i = 1; i < dadosFunc.length; i++) {
    if (!dadosFunc[i][5]) continue; // só funcionários ativos
    var id = dadosFunc[i][0];
    var tipoVinculo = dadosFunc[i][8] || 'Proprio';
    var salarioOverride = Number(dadosFunc[i][15]) || 0;
    var salarioHoraEfetivo = salarioOverride > 0 ? salarioOverride : (mapaSalarioHora[dadosFunc[i][3]] || 0);
    var adicionalHorasExtras = arredondarMoeda_(adicionalHorasExtrasPorFuncionario[id] || 0);
    var simplificado = ehVinculoSimplificado_(tipoVinculo);
    var valorBase = simplificado ? arredondarMoeda_(valorApontadoPorFuncionario[id] || 0) : arredondarMoeda_(salarioHoraEfetivo * CONFIG.RH_HORAS_MES);
    var valor = simplificado ? valorBase : arredondarMoeda_(valorBase + adicionalHorasExtras);
    lista.push({
      id: id, nome: dadosFunc[i][1], tipoVinculo: tipoVinculo, valor: valor,
      valorBase: valorBase, adicionalHorasExtras: simplificado ? 0 : adicionalHorasExtras,
      semSalarioConfigurado: !simplificado && salarioHoraEfetivo === 0
    });
  }
  return lista;
}


// ---------- Adiantamentos avulsos (fora do percentual programado da folha) ----------

// Um adiantamento avulso já sai como lançamento "Baixado" no Financeiro (o dinheiro já foi
// entregue na Data informada) e fica pendente de desconto até a folha do MesReferencia ser
// lançada — ver lancarFolhaDoMes, que soma os avulsos pendentes de cada funcionário e abate
// do valor lançado, marcando-os como descontados pra não abater duas vezes.
function lancarAdiantamentoAvulso(token, dados) {
  var usuario = exigirPermissao_(token, 'rh', 'criar');
  if (!dados || !dados.funcionarioId) throw new Error('Selecione o funcionário.');
  if (!(Number(dados.valor) > 0)) throw new Error('Informe um valor maior que zero.');
  if (!dados.data) throw new Error('Informe a data do adiantamento.');
  if (!dados.mesReferencia) throw new Error('Informe o mês de referência (a folha que vai descontar este adiantamento).');

  var dadosFunc = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  var nomeFuncionario = '';
  for (var i = 1; i < dadosFunc.length; i++) {
    if (String(dadosFunc[i][0]) === String(dados.funcionarioId)) { nomeFuncionario = dadosFunc[i][1]; break; }
  }
  if (!nomeFuncionario) throw new Error('Funcionário não encontrado.');

  var planilha = obterPlanilha_();
  var novoId = Utilities.getUuid();
  var lancId = Utilities.getUuid();
  var valor = arredondarMoeda_(dados.valor);
  var observacao = String(dados.observacao || '').trim();

  var abaLanc = planilha.getSheetByName(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);
  abaLanc.appendRow([
    lancId, 'Saida', 'Adiantamento', '', 'Adiantamento avulso - ' + nomeFuncionario + ' (desconta na folha de ' + dados.mesReferencia + ')' + (observacao ? ' — ' + observacao : ''),
    valor, new Date(dados.data), new Date(dados.data), 'Baixado', new Date(dados.data), nomeFuncionario,
    'AdiantamentoAvulso', novoId, usuario.id, new Date()
  ]);
  invalidarCacheAba_(CONFIG.ABAS.LANCAMENTOS_FINANCEIROS);

  var abaAdto = planilha.getSheetByName(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
  abaAdto.appendRow([
    novoId, dados.funcionarioId, valor, new Date(dados.data), dados.mesReferencia,
    observacao, lancId, usuario.id, new Date(), ''
  ]);
  invalidarCacheAba_(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);

  registrarLog_(usuario.id, usuario.email, 'LANCAR_ADIANTAMENTO_AVULSO', nomeFuncionario + ' - ' + valor + ' (ref. ' + dados.mesReferencia + ')');
  return { sucesso: true, id: novoId };
}

function listarAdiantamentosFuncionario(token, funcionarioId) {
  exigirPermissao_(token, 'rh', 'ver');
  var dados = obterDadosAba_(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
  var lista = [];
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][1]) !== String(funcionarioId)) continue;
    lista.push({
      id: dados[i][0], valor: Number(dados[i][2]) || 0,
      data: dados[i][3] ? Utilities.formatDate(new Date(dados[i][3]), 'GMT', 'yyyy-MM-dd') : '',
      mesReferencia: folhaMesRef_(dados[i][4]), observacao: dados[i][5] || '',
      descontado: !!dados[i][9]
    });
  }
  lista.sort(function (a, b) { return a.data < b.data ? 1 : -1; });
  return lista;
}

// Só deixa excluir enquanto ainda não foi descontado numa folha — depois disso, o valor já
// afetou um lançamento de folha real, e apagar o registro sem mais nada só esconderia o
// desconto que já aconteceu (a correção nesse caso é manual, direto no Financeiro).
function excluirAdiantamentoAvulso(token, adiantamentoId) {
  var usuario = exigirPermissao_(token, 'rh', 'editar');
  var planilha = obterPlanilha_();
  var aba = planilha.getSheetByName(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
  var valores = aba.getDataRange().getValues();

  for (var i = 1; i < valores.length; i++) {
    if (String(valores[i][0]) === String(adiantamentoId)) {
      if (valores[i][9]) throw new Error('Este adiantamento já foi descontado numa folha e não pode mais ser excluído. Ajuste manualmente em Financeiro, se necessário.');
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
      invalidarCacheAba_(CONFIG.ABAS.ADIANTAMENTOS_FUNCIONARIOS);
      registrarLog_(usuario.id, usuario.email, 'EXCLUIR_ADIANTAMENTO_AVULSO', adiantamentoId);
      return { sucesso: true };
    }
  }
  throw new Error('Adiantamento não encontrado.');
}


// Tela de detalhe do funcionário: tudo em uma execução (sessão validada uma vez).
function obterDetalheFuncionario(token, funcionarioId) {
  return {
    funcionario: obterFuncionario(token, funcionarioId),
    tiposDocumento: listarTiposDocumento(token),
    adiantamentos: listarAdiantamentosFuncionario(token, funcionarioId)
  };
}


// CPF sempre com 11 dígitos (a planilha guardava como número e perdia o zero da frente)
function rhCpf_(v) {
  var d = String(v == null ? '' : v).replace(/\D/g, '');
  return d && d.length < 11 ? ('00000000000' + d).slice(-11) : d;
}

// Assinatura do funcionário (a mesma da ficha de EPI e dos certificados) para aplicar
// na ficha de registro e no contrato de trabalho ao anexar o PDF.
function obterAssinaturaParaDocumentoRh(token, funcionarioId) {
  exigirPermissao_(token, 'rh', 'editar');
  var nome = '';
  var dados = obterDadosAba_(CONFIG.ABAS.FUNCIONARIOS);
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][0]) === String(funcionarioId)) { nome = String(dados[i][1] || ''); break; }
  }
  var blob = obterBlobAssinaturaFuncionarioEpi_(funcionarioId);
  return {
    nome: nome,
    assinatura: blob ? ('data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes())) : ''
  };
}
