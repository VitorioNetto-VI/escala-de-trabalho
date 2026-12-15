import {
  dataUtc,
  fimSemana,
  inicioSemana,
  menorTrabalhaNoite,
  regraDaSemana,
  validarDescansoMinimo,
  validarIntervalo,
} from "./jornada";
import {
  diaSemanaDaData,
  indiceDiaSemana,
  melhorDiaFechado,
  piorDiaAberto,
  type DiaSemana,
  type Operacao,
} from "./operacao";

export type ModeloEscala = "5X2" | "4X3" | "6X1" | "12X36";

export type SenioridadeEscala = "JUNIOR" | "PLENO" | "SENIOR";

export type FuncionarioEscala = {
  id: string;
  nome: string;
  funcao: string | null;
  idade: number | null;
  cargaHorariaSemanal: number;
  senioridade: SenioridadeEscala | null;
  tipoVinculo?: "EFETIVO" | "CONTRATACAO_SIMULADA" | "FREELANCER_SIMULADO";
};

export type AjusteOperacional =
  | { tipo: "NENHUM" }
  | { tipo: "CONTRATACAO" | "FREELANCER"; quantidade: number }
  | { tipo: "FECHAR_DIA" | "ABRIR_DIA"; diaSemana: DiaSemana };

export type PreferenciasEscala = {
  mes: number;
  ano: number;
  modelo: ModeloEscala;
  horarioEntrada: string;
  horasPorDia: number;
  acordoOuConvencao: boolean;
  ajuste?: AjusteOperacional;
  manterPadraoAnterior?: boolean;
  padraoFolgasAnterior?: Record<string, number[]>;
};

export type ItemEscalaGerado = {
  funcionarioId: string;
  nomeFuncionario: string;
  funcaoFuncionario: string | null;
  data: string;
  tipo: "TRABALHO" | "FOLGA";
  entrada: string | null;
  saida: string | null;
  intervalo: number | null;
  minutos: number;
  tipoVinculoFuncionario: "EFETIVO" | "CONTRATACAO_SIMULADA" | "FREELANCER_SIMULADO";
};

export type SugestaoOperacional =
  | { tipo: "CONTRATACAO" | "FREELANCER"; quantidade: number; descricao: string }
  | { tipo: "FECHAR_DIA" | "ABRIR_DIA"; diaSemana: DiaSemana; fluxo: string; descricao: string };

export type ResultadoGeracao =
  | {
      valido: true;
      itens: ItemEscalaGerado[];
      resumo: string;
      avisos: string[];
      modeloRecomendado: "5X2" | null;
      cobertura: {
        diaSemana: DiaSemana;
        data: string;
        escalados: number;
        minimo: number;
        faltam: number;
      }[];
      sugestoes: SugestaoOperacional[];
      requerAjuste: boolean;
      funcionariosSimulados: FuncionarioEscala[];
    }
  | { valido: false; motivo: string };

function horarioParaNumero(horario: string): number | null {
  const correspondencia = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(horario);
  if (!correspondencia) {
    return null;
  }

  return Number(correspondencia[1]) + Number(correspondencia[2]) / 60;
}

function numeroParaHorario(horas: number): string {
  const normalizado = ((horas % 24) + 24) % 24;
  const parteHora = Math.floor(normalizado);
  const minutos = Math.round((normalizado - parteHora) * 60);
  if (minutos === 60) {
    return `${String(parteHora + 1).padStart(2, "0")}:00`;
  }
  return `${String(parteHora).padStart(2, "0")}:${String(minutos).padStart(2, "0")}`;
}

function diasDoMes(mes: number, ano: number): Date[] {
  const quantidade = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return Array.from({ length: quantidade }, (_, indice) => dataUtc(ano, mes, indice + 1));
}

function folgasPorModelo(modelo: ModeloEscala, dia: Date, indiceFuncionario: number): boolean {
  const diaDoMes = dia.getUTCDate();

  if (modelo === "12X36") {
    return (diaDoMes + indiceFuncionario) % 3 !== 1;
  }

  if (modelo === "6X1") {
    return dia.getUTCDay() === 0;
  }

  if (modelo === "4X3") {
    return (diaDoMes - 1 + indiceFuncionario) % 7 >= 4;
  }

  if (modelo === "5X2") {
    const quantidadeDomingos = Array.from(
      { length: new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth() + 1, 0)).getUTCDate() },
      (_, indice) => new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), indice + 1)),
    ).filter((data) => data.getUTCDay() === 0).length;
    const domingoFolgaIndice = indiceFuncionario % quantidadeDomingos;
    const domingoDoMes = Math.floor((diaDoMes - 1) / 7);
    const domingoFolga = domingoDoMes === domingoFolgaIndice;

    if (dia.getUTCDay() === 0) {
      return domingoFolga;
    }

    const diaUtil = dia.getUTCDay();
    const primeiraFolga = (indiceFuncionario % 5) + 1;
    const segundaFolga = ((indiceFuncionario + 1) % 5) + 1;
    return diaUtil === primeiraFolga || (!domingoFolga && diaUtil === segundaFolga);
  }

  const posicao = (diaDoMes - 1 + indiceFuncionario) % 7;
  return posicao >= 5;
}

function dataTrabalhada(
  dia: Date,
  funcionario: FuncionarioEscala,
  preferencias: PreferenciasEscala,
  indiceFuncionario: number,
  operacao: Operacao | undefined,
): boolean {
  const diaSemana = diaSemanaDaData(dia);
  if (operacao && !operacao.diasAbertos.includes(diaSemana)) {
    return false;
  }

  const padraoAnterior = preferencias.manterPadraoAnterior
    ? preferencias.padraoFolgasAnterior?.[funcionario.id]
    : undefined;
  if (padraoAnterior && padraoAnterior.includes(indiceDiaSemana(diaSemana))) {
    return false;
  }

  return !folgasPorModelo(preferencias.modelo, dia, indiceFuncionario);
}

function gerarEscalaInterna(
  funcionarios: FuncionarioEscala[],
  preferencias: PreferenciasEscala,
  operacao?: Operacao,
  testarSugestoes = true,
): ResultadoGeracao {
  if (preferencias.mes < 1 || preferencias.mes > 12) {
    return { valido: false, motivo: "O mês informado é inválido." };
  }

  if (funcionarios.length === 0) {
    return { valido: false, motivo: "Cadastre pelo menos um funcionário antes de gerar a escala." };
  }

  if (operacao && operacao.diasAbertos.length === 0) {
    return { valido: false, motivo: "Selecione pelo menos um dia de funcionamento." };
  }

  const entrada = horarioParaNumero(preferencias.horarioEntrada);
  if (entrada === null) {
    return { valido: false, motivo: "O horário de entrada deve estar no formato HH:mm." };
  }

  const intervalo = validarIntervalo(preferencias.horasPorDia);
  if (!intervalo.valido) {
    return { valido: false, motivo: intervalo.motivo };
  }

  if (preferencias.horasPorDia > 8 && !preferencias.acordoOuConvencao) {
    return {
      valido: false,
      motivo: "Jornada acima de 8 horas por dia exige acordo ou convenção coletiva declarada.",
    };
  }

  const intervaloMinutos =
    preferencias.horasPorDia > 6
      ? intervalo.intervaloMinutos
      : preferencias.horasPorDia > 4
        ? 15
        : 0;
  const saida = entrada + preferencias.horasPorDia + intervaloMinutos / 60;
  const descanso = validarDescansoMinimo(entrada, saida);
  if (!descanso.valido) {
    return { valido: false, motivo: descanso.motivo };
  }

  let diasAbertos = operacao?.diasAbertos.slice() ?? [
    "SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO",
  ] as DiaSemana[];
  if (preferencias.ajuste?.tipo === "FECHAR_DIA") {
    const diaParaFechar = preferencias.ajuste.diaSemana;
    if (!diasAbertos.includes(diaParaFechar)) {
      return { valido: false, motivo: "O dia escolhido para fechar já está fechado." };
    }
    diasAbertos = diasAbertos.filter((dia) => dia !== diaParaFechar);
  }
  if (preferencias.ajuste?.tipo === "ABRIR_DIA") {
    const diaParaAbrir = preferencias.ajuste.diaSemana;
    if (diasAbertos.includes(diaParaAbrir)) {
      return { valido: false, motivo: "O dia escolhido para abrir já está aberto." };
    }
    diasAbertos = [...diasAbertos, diaParaAbrir];
  }
  if (diasAbertos.length === 0) {
    return { valido: false, motivo: "A simulação não pode fechar todos os dias de funcionamento." };
  }

  const operacaoSimulada = operacao
    ? { ...operacao, diasAbertos }
    : undefined;
  const funcionariosComSimulacao = funcionarios.slice();
  const ajuste = preferencias.ajuste;
  if (ajuste?.tipo === "CONTRATACAO" || ajuste?.tipo === "FREELANCER") {
    const tipoSimulacao = ajuste.tipo;
    const quantidade = ajuste.quantidade;
    for (let indice = 1; indice <= quantidade; indice += 1) {
      funcionariosComSimulacao.push({
        id: `simulado:${tipoSimulacao}:${indice}`,
        nome: `${tipoSimulacao === "CONTRATACAO" ? "Contratação" : "Freelancer"} simulada ${indice}`,
        funcao: null,
        idade: null,
        cargaHorariaSemanal: Math.max(...funcionarios.map((item) => item.cargaHorariaSemanal)),
        senioridade: null,
        tipoVinculo: tipoSimulacao === "CONTRATACAO" ? "CONTRATACAO_SIMULADA" : "FREELANCER_SIMULADO",
      });
    }
  }

  const itens: ItemEscalaGerado[] = [];
  const dias = diasDoMes(preferencias.mes, preferencias.ano);

  for (let indiceFuncionario = 0; indiceFuncionario < funcionariosComSimulacao.length; indiceFuncionario += 1) {
    const funcionario = funcionariosComSimulacao[indiceFuncionario];

    if (
      (funcionario.idade === null && (entrada >= 22 || saida > 22 || saida <= entrada))
      || (funcionario.idade !== null && menorTrabalhaNoite(funcionario.idade, entrada, saida))
    ) {
      return {
        valido: false,
        motivo: funcionario.idade === null
          ? `Informe a idade de ${funcionario.nome} antes de atribuir horário noturno.`
          : `Menor de 18 anos não pode trabalhar em horário noturno: ${funcionario.nome}.`,
      };
    }

    for (const dia of dias) {
      const diaSemana = diaSemanaDaData(dia);
      const horarioDia = operacaoSimulada?.horariosPorDia[diaSemana];
      const horarioDoDia = horarioDia;
      if (
        horarioDoDia
        && diasAbertos.includes(diaSemana)
        && (preferencias.horarioEntrada < horarioDia.abertura
          || numeroParaHorario(saida) > horarioDia.fechamento)
      ) {
        return {
          valido: false,
          motivo: `O turno de ${funcionario.nome} está fora do horário de funcionamento de ${diaSemana.toLocaleLowerCase("pt-BR")}.`,
        };
      }

      const trabalho = dataTrabalhada(dia, funcionario, preferencias, indiceFuncionario, operacaoSimulada);
      const folga = !trabalho;
      if (folga) {
        itens.push({
          funcionarioId: funcionario.id,
          nomeFuncionario: funcionario.nome,
          funcaoFuncionario: funcionario.funcao,
          data: dia.toISOString().slice(0, 10),
          tipo: "FOLGA",
          entrada: null,
          saida: null,
          intervalo: null,
          minutos: 0,
          tipoVinculoFuncionario: funcionario.tipoVinculo ?? "EFETIVO",
        });
        continue;
      }

      const minutosTrabalhados = Math.round(preferencias.horasPorDia * 60);
      itens.push({
        funcionarioId: funcionario.id,
        nomeFuncionario: funcionario.nome,
        funcaoFuncionario: funcionario.funcao,
        data: dia.toISOString().slice(0, 10),
        tipo: "TRABALHO",
        entrada: preferencias.horarioEntrada,
        saida: numeroParaHorario(saida),
        intervalo: intervaloMinutos,
        minutos: minutosTrabalhados,
        tipoVinculoFuncionario: funcionario.tipoVinculo ?? "EFETIVO",
      });
    }

    const cargaInformada = funcionario.cargaHorariaSemanal;
    if (!Number.isFinite(cargaInformada) || cargaInformada <= 0) {
      return { valido: false, motivo: `Carga horária inválida para ${funcionario.nome}.` };
    }
  }

  const itensPorFuncionarioData = new Map(
    itens.map((item) => [`${item.funcionarioId}:${item.data}`, item]),
  );
  const minutosPorDia = Math.round(preferencias.horasPorDia * 60);
  for (let indiceFuncionario = 0; indiceFuncionario < funcionariosComSimulacao.length; indiceFuncionario += 1) {
    const funcionario = funcionariosComSimulacao[indiceFuncionario];
    const primeiraSemana = inicioSemana(dias[0]);
    const ultimaSemana = inicioSemana(dias[dias.length - 1]);

    for (
      let inicioSemanaAtual = primeiraSemana.getTime();
      inicioSemanaAtual <= ultimaSemana.getTime();
      inicioSemanaAtual += 7 * 24 * 60 * 60 * 1000
    ) {
      const inicio = new Date(inicioSemanaAtual);
      const fim = fimSemana(inicio);
      const regra = regraDaSemana(inicio, fim);
      let folgas = 0;
      let minutosTrabalhados = 0;
      for (let dataSemanaAtual = inicio.getTime(); dataSemanaAtual <= fim.getTime(); dataSemanaAtual += 24 * 60 * 60 * 1000) {
        const data = new Date(dataSemanaAtual);
        const chave = `${funcionario.id}:${data.toISOString().slice(0, 10)}`;
        const item = itensPorFuncionarioData.get(chave);
        if (item) {
          if (item.tipo === "FOLGA") folgas += 1;
          minutosTrabalhados += item.minutos;
        } else if (dataTrabalhada(data, funcionario, preferencias, indiceFuncionario, operacaoSimulada)) {
          minutosTrabalhados += minutosPorDia;
        } else {
          folgas += 1;
        }
      }

      if (
        preferencias.modelo === "12X36"
        || preferencias.modelo === "4X3"
        || preferencias.modelo === "5X2"
        || preferencias.modelo === "6X1"
      ) {
        const limiteSemanalContrato = funcionario.cargaHorariaSemanal * 60;
        const limiteSemanal = Math.min(regra.maximoSemanalMinutos, limiteSemanalContrato);
        if (minutosTrabalhados > limiteSemanal) {
          if (limiteSemanalContrato < regra.maximoSemanalMinutos) {
            return {
              valido: false,
              motivo: `A escala excede a carga horária semanal informada de ${funcionario.cargaHorariaSemanal} horas para ${funcionario.nome}. Reduza as horas diárias ou escolha outro modelo.`,
            };
          }
          return {
            valido: false,
            motivo: `A semana de ${inicio.toISOString().slice(0, 10)} excede o máximo de ${regra.maximoSemanalMinutos / 60} horas para ${funcionario.nome}.`,
          };
        }
      }

      if (preferencias.modelo !== "12X36" && preferencias.modelo !== "6X1" && folgas < regra.folgasMinimasSemana) {
        return {
          valido: false,
          motivo: `A semana de ${inicio.toISOString().slice(0, 10)} não contém as folgas mínimas exigidas para ${funcionario.nome}.`,
        };
      }
    }
  }

  const domingos = dias.filter((dia) => dia.getUTCDay() === 0);
  for (const funcionario of funcionariosComSimulacao) {
    const domingosDeFolga = domingos.some((domingo) =>
      itens.some((item) =>
        item.funcionarioId === funcionario.id
        && item.data === domingo.toISOString().slice(0, 10)
        && item.tipo === "FOLGA",
      ),
    );

    if (!domingosDeFolga) {
      const domingoDisponivel = domingos.find((domingo) =>
        itens.some((item) =>
          item.funcionarioId === funcionario.id
          && item.data === domingo.toISOString().slice(0, 10)
          && item.tipo === "TRABALHO",
        ),
      );
      if (domingoDisponivel) {
        const indiceItem = itens.findIndex((item) =>
          item.funcionarioId === funcionario.id
          && item.data === domingoDisponivel.toISOString().slice(0, 10),
        );
        if (indiceItem >= 0) {
          itens[indiceItem] = {
            ...itens[indiceItem],
            tipo: "FOLGA",
            entrada: null,
            saida: null,
            intervalo: null,
            minutos: 0,
          };
        }
      }
    }
  }

  const cobertura = operacaoSimulada
    ? dias
        .filter((dia) => diasAbertos.includes(diaSemanaDaData(dia)))
        .map((dia) => {
          const data = dia.toISOString().slice(0, 10);
          const escalados = itens.filter((item) => item.data === data && item.tipo === "TRABALHO").length;
          return {
            diaSemana: diaSemanaDaData(dia),
            data,
            escalados,
            minimo: 1,
            faltam: Math.max(0, 1 - escalados),
          };
        })
    : [];
  const diasSemCobertura = cobertura.filter((dia) => dia.faltam > 0);
  const diasComFluxoInformado = operacaoSimulada?.diasAbertos.filter(
    (dia) => operacaoSimulada.fluxoPorDia[dia] !== "NAO_INFORMADO",
  ) ?? [];
  const diaFluxoBaixo = operacaoSimulada && diasComFluxoInformado.length > 0
    ? diasComFluxoInformado.find((dia) => operacaoSimulada.fluxoPorDia[dia] === "BAIXO")
      ?? piorDiaAberto({ ...operacaoSimulada, diasAbertos: diasComFluxoInformado })
    : null;
  const diaParaAbrir = operacaoSimulada ? melhorDiaFechado(operacaoSimulada) : null;
  const sugestoes: SugestaoOperacional[] = [];

  if (testarSugestoes && diasSemCobertura.length > 0) {
    const faltaMaxima = Math.max(...diasSemCobertura.map((dia) => dia.faltam));
    for (const tipo of ["CONTRATACAO", "FREELANCER"] as const) {
      for (let quantidade = faltaMaxima; quantidade <= 100; quantidade += 1) {
        const ajuste: AjusteOperacional = { tipo, quantidade };
        const simulacao = gerarEscalaInterna(
          funcionarios,
          { ...preferencias, ajuste },
          operacao,
          false,
        );
        if (simulacao.valido && !simulacao.requerAjuste) {
          sugestoes.push({
            tipo,
            quantidade,
            descricao: tipo === "CONTRATACAO"
              ? `Contrate ${quantidade} funcionário(s). Simulação testada e cobertura atendida.`
              : `Contrate ${quantidade} freelancer(s). Simulação testada e cobertura atendida.`,
          });
          break;
        }
      }
    }
    if (diaFluxoBaixo && operacaoSimulada && diasAbertos.length > 1) {
      const ajuste: AjusteOperacional = { tipo: "FECHAR_DIA", diaSemana: diaFluxoBaixo };
      const simulacao = gerarEscalaInterna(
        funcionarios,
        { ...preferencias, ajuste },
        operacao,
        false,
      );
      if (simulacao.valido && !simulacao.requerAjuste) {
        sugestoes.push({
          tipo: "FECHAR_DIA",
          diaSemana: diaFluxoBaixo,
          fluxo: operacaoSimulada.fluxoPorDia[diaFluxoBaixo].toLocaleLowerCase("pt-BR"),
          descricao: `Feche ${diaFluxoBaixo.toLocaleLowerCase("pt-BR")} (fluxo ${operacaoSimulada.fluxoPorDia[diaFluxoBaixo].toLocaleLowerCase("pt-BR")}). Simulação testada e cobertura atendida.`,
        });
      }
    }
  } else if (testarSugestoes && operacaoSimulada && diaParaAbrir) {
    const ajuste: AjusteOperacional = { tipo: "ABRIR_DIA", diaSemana: diaParaAbrir };
    const simulacao = gerarEscalaInterna(
      funcionarios,
      { ...preferencias, ajuste },
      operacao,
      false,
    );
    if (simulacao.valido && !simulacao.requerAjuste) {
      sugestoes.push({
        tipo: "ABRIR_DIA",
        diaSemana: diaParaAbrir,
        fluxo: operacaoSimulada.fluxoPorDia[diaParaAbrir].toLocaleLowerCase("pt-BR"),
        descricao: `Abra ${diaParaAbrir.toLocaleLowerCase("pt-BR")} (fluxo ${operacaoSimulada.fluxoPorDia[diaParaAbrir].toLocaleLowerCase("pt-BR")}). Simulação testada e cobertura atendida.`,
      });
    }
  }

  const avisos = ["Confira a escala com sua convenção coletiva e seu contador ou advogado"];

  if (preferencias.modelo === "12X36") {
    avisos.unshift(
      "O regime 12x36 exige opção explícita e deve ser conferido com convenção coletiva e contador ou advogado.",
    );
  }

  if (preferencias.modelo === "6X1") {
    avisos.unshift(
      "Recomendamos o modelo 5x2. A proposta 6x1 foi gerada por sua escolha e pode não atender às regras de folgas aplicáveis; confira com sua convenção coletiva e seu contador ou advogado antes de usar.",
    );
  }

  return {
    valido: true,
    itens,
    resumo: `Escala ${preferencias.modelo} gerada para ${funcionariosComSimulacao.length} funcionário(s).`,
    avisos,
    modeloRecomendado: preferencias.modelo === "6X1" ? "5X2" : null,
    cobertura,
    sugestoes,
    requerAjuste: diasSemCobertura.length > 0,
    funcionariosSimulados: funcionariosComSimulacao.filter((funcionario) =>
      funcionario.tipoVinculo === "CONTRATACAO_SIMULADA"
      || funcionario.tipoVinculo === "FREELANCER_SIMULADO",
    ),
  };
}

export function gerarEscala(
  funcionarios: FuncionarioEscala[],
  preferencias: PreferenciasEscala,
  operacao?: Operacao,
): ResultadoGeracao {
  return gerarEscalaInterna(funcionarios, preferencias, operacao);
}
