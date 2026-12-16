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
  | { tipo: "FECHAR_DIA" | "ABRIR_DIA"; diaSemana: DiaSemana }
  | { tipo: "REDUZIR_COBERTURA"; diaSemana: DiaSemana; indiceFaixa: number; minimo: number }
  | { tipo: "REDUZIR_HORARIO"; diaSemana: DiaSemana; fechamento: string };

export type PreferenciasEscala = {
  mes: number;
  ano: number;
  modelo: ModeloEscala;
  horarioEntrada: string;
  horasPorDia: number;
  acordoOuConvencao: boolean;
  ajuste?: AjusteOperacional;
  ajustes?: Exclude<AjusteOperacional, { tipo: "NENHUM" }>[];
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
  | { tipo: "FECHAR_DIA" | "ABRIR_DIA"; diaSemana: DiaSemana; fluxo: string; descricao: string }
  | { tipo: "REDUZIR_COBERTURA"; diaSemana: DiaSemana; indiceFaixa: number; minimo: number; descricao: string }
  | { tipo: "REDUZIR_HORARIO"; diaSemana: DiaSemana; fechamento: string; horasReduzidas: number; descricao: string };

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
        inicio: string;
        fim: string;
        escalados: number;
        minimo: number;
        faltam: number;
      }[];
      demandaSemanalHoras: number;
      capacidadeSemanalHoras: number;
      deficitSemanalHoras: number;
      deficitSemanalPessoas: number;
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

function horasEntre(inicio: string, fim: string): number {
  const inicioNumero = horarioParaNumero(inicio);
  const fimNumero = horarioParaNumero(fim);
  if (inicioNumero === null || fimNumero === null || fimNumero <= inicioNumero) return 0;
  return fimNumero - inicioNumero;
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
    const semanaUtc = Math.floor(inicioSemana(dia).getTime() / (7 * 24 * 60 * 60 * 1000));
    const primeiraFolga = ((indiceFuncionario + semanaUtc) % 7 + 7) % 7;
    const segundaFolga = (primeiraFolga + 1) % 7;
    const indiceDia = (dia.getUTCDay() + 6) % 7;
    return indiceDia === primeiraFolga || indiceDia === segundaFolga;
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

function distribuirTurnosPorCobertura(
  itens: ItemEscalaGerado[],
  funcionarios: FuncionarioEscala[],
  preferencias: PreferenciasEscala,
  operacao: Operacao,
): boolean {
  const resultadoIntervalo = validarIntervalo(preferencias.horasPorDia);
  const intervaloMinutos = preferencias.horasPorDia > 6
    ? resultadoIntervalo.valido ? resultadoIntervalo.intervaloMinutos : 0
    : preferencias.horasPorDia > 4 ? 15 : 0;
  const duracaoTurno = preferencias.horasPorDia + intervaloMinutos / 60;
  const idadePorId = new Map(funcionarios.map((funcionario) => [funcionario.id, funcionario.idade]));
  const shiftsPorDia = new Map<string, Map<string, { inicio: number; fim: number }>>();
  const trabalhosPorFuncionario = new Map<string, ItemEscalaGerado[]>();
  for (const item of itens) {
    if (item.tipo !== "TRABALHO") continue;
    const turnos = trabalhosPorFuncionario.get(item.funcionarioId) ?? [];
    turnos.push(item);
    trabalhosPorFuncionario.set(item.funcionarioId, turnos);
  }
  const funcionariosOrdenados = [...trabalhosPorFuncionario.keys()].sort();
  for (const funcionarioId of funcionariosOrdenados) {
    const trabalhos = trabalhosPorFuncionario.get(funcionarioId) ?? [];
    let inicioPossivel = 0;
    let fimPossivel = 24;
    for (const trabalho of trabalhos) {
      const dia = diaSemanaDaData(new Date(`${trabalho.data}T00:00:00.000Z`));
      const horario = operacao.horariosPorDia[dia];
      const inicio = horarioParaNumero(horario.abertura);
      const fim = horarioParaNumero(horario.fechamento);
      if (inicio === null || fim === null) return false;
      inicioPossivel = Math.max(inicioPossivel, inicio);
      fimPossivel = Math.min(fimPossivel, fim);
    }

    const idade = idadePorId.get(funcionarioId) ?? null;
    const candidatos: { inicio: number; pontuacao: number; preferencia: number }[] = [];
    for (
      let inicio = Math.ceil(inicioPossivel * 2) / 2;
      inicio + duracaoTurno <= fimPossivel + 0.0001;
      inicio += 0.5
    ) {
      const fim = inicio + duracaoTurno;
      if (
        (idade === null && (inicio >= 22 || fim > 22))
        || (idade !== null && menorTrabalhaNoite(idade, inicio, fim))
      ) continue;

      let pontuacao = 0;
      for (const trabalho of trabalhos) {
        const dia = diaSemanaDaData(new Date(`${trabalho.data}T00:00:00.000Z`));
        const faixas = operacao.coberturaPorDia?.[dia] ?? [];
        const turnosDoDia = shiftsPorDia.get(trabalho.data) ?? new Map();
        for (const faixa of faixas) {
          const faixaInicio = horarioParaNumero(faixa.inicio);
          const faixaFim = horarioParaNumero(faixa.fim);
          if (faixaInicio === null || faixaFim === null) continue;
          for (let hora = faixaInicio; hora < faixaFim; hora += 0.5) {
            if (inicio > hora || fim < hora + 0.5) continue;
            const cobertos = [...turnosDoDia.values()].filter((turno) =>
              turno.inicio <= hora && turno.fim >= hora + 0.5,
            ).length;
            if (cobertos < faixa.minimo) pontuacao += 0.5 / faixa.minimo;
          }
        }
      }
      candidatos.push({
        inicio,
        pontuacao,
        preferencia: Math.abs(inicio - (horarioParaNumero(preferencias.horarioEntrada) ?? inicio)),
      });
    }

    candidatos.sort((a, b) => b.pontuacao - a.pontuacao || a.preferencia - b.preferencia || a.inicio - b.inicio);
    const escolhido = candidatos[0];
    if (!escolhido) return false;
    for (const trabalho of trabalhos) {
      const fim = escolhido.inicio + duracaoTurno;
      const indice = itens.findIndex((item) => item.funcionarioId === funcionarioId && item.data === trabalho.data);
      itens[indice] = {
        ...itens[indice],
        entrada: numeroParaHorario(escolhido.inicio),
        saida: numeroParaHorario(fim),
      };
      const turnosDoDia = shiftsPorDia.get(trabalho.data) ?? new Map();
      turnosDoDia.set(funcionarioId, { inicio: escolhido.inicio, fim });
      shiftsPorDia.set(trabalho.data, turnosDoDia);
    }
  }
  return true;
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

  if (!operacao) {
    return { valido: false, motivo: "Informe os dias e horários de funcionamento e a cobertura mínima por faixa antes de gerar." };
  }

  if (operacao.diasAbertos.length === 0) {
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

  const ajustes = [
    ...(preferencias.ajuste && preferencias.ajuste.tipo !== "NENHUM" ? [preferencias.ajuste] : []),
    ...(preferencias.ajustes ?? []),
  ];
  let diasAbertos = operacao?.diasAbertos.slice() ?? [
    "SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO",
  ] as DiaSemana[];
  const horariosAjustados = operacao ? { ...operacao.horariosPorDia } : undefined;
  const coberturaAjustada = operacao?.coberturaPorDia
    ? Object.fromEntries(
        Object.entries(operacao.coberturaPorDia).map(([dia, faixas]) => [
          dia,
          (faixas ?? []).map((faixa) => ({ ...faixa })),
        ]),
      ) as NonNullable<Operacao["coberturaPorDia"]>
    : undefined;
  for (const ajuste of ajustes) {
    if (ajuste.tipo === "FECHAR_DIA") {
      if (!diasAbertos.includes(ajuste.diaSemana)) {
        return { valido: false, motivo: "O dia escolhido para fechar já está fechado." };
      }
      diasAbertos = diasAbertos.filter((dia) => dia !== ajuste.diaSemana);
    } else if (ajuste.tipo === "ABRIR_DIA") {
      if (diasAbertos.includes(ajuste.diaSemana)) {
        return { valido: false, motivo: "O dia escolhido para abrir já está aberto." };
      }
      diasAbertos = [...diasAbertos, ajuste.diaSemana];
    } else if (ajuste.tipo === "REDUZIR_HORARIO") {
      if (!horariosAjustados || ajuste.fechamento <= horariosAjustados[ajuste.diaSemana].abertura) {
        return { valido: false, motivo: "O horário reduzido deve permanecer depois da abertura." };
      }
      const coberturaDia = coberturaAjustada?.[ajuste.diaSemana] ?? [];
      if (coberturaDia.some((faixa) => faixa.inicio >= ajuste.fechamento)) {
        return { valido: false, motivo: "A redução do horário removeria todas as faixas de cobertura do dia." };
      }
      if (coberturaAjustada) {
        coberturaAjustada[ajuste.diaSemana] = coberturaDia
          .filter((faixa) => faixa.inicio < ajuste.fechamento)
          .map((faixa) => ({ ...faixa, fim: faixa.fim > ajuste.fechamento ? ajuste.fechamento : faixa.fim }));
      }
      horariosAjustados[ajuste.diaSemana] = {
        ...horariosAjustados[ajuste.diaSemana],
        fechamento: ajuste.fechamento,
      };
    } else if (ajuste.tipo === "REDUZIR_COBERTURA") {
      const faixa = coberturaAjustada?.[ajuste.diaSemana]?.[ajuste.indiceFaixa];
      if (!faixa || ajuste.minimo < 1 || ajuste.minimo >= faixa.minimo) {
        return { valido: false, motivo: "A cobertura reduzida deve ser menor que a faixa mínima atual e permanecer em pelo menos uma pessoa." };
      }
      coberturaAjustada[ajuste.diaSemana][ajuste.indiceFaixa] = { ...faixa, minimo: ajuste.minimo };
    }
  }
  if (diasAbertos.length === 0) {
    return { valido: false, motivo: "A simulação não pode fechar todos os dias de funcionamento." };
  }

  const operacaoSimulada: Operacao = {
    ...operacao,
    diasAbertos,
    horariosPorDia: horariosAjustados ?? operacao.horariosPorDia,
    coberturaPorDia: coberturaAjustada ?? operacao.coberturaPorDia,
  };
  const faixasAusentes = diasAbertos.filter((dia) =>
    !operacaoSimulada.coberturaPorDia?.[dia]?.length,
  );
  if (faixasAusentes.length > 0) {
    return {
      valido: false,
      motivo: `Informe a cobertura mínima por faixa de horário para: ${faixasAusentes.map((dia) => dia.toLocaleLowerCase("pt-BR")).join(", ")}.`,
    };
  }
  const funcionariosComSimulacao = funcionarios.slice();
  const contratacoes = ajustes
    .filter((ajuste): ajuste is Extract<typeof ajuste, { tipo: "CONTRATACAO" | "FREELANCER" }> =>
      ajuste.tipo === "CONTRATACAO" || ajuste.tipo === "FREELANCER")
    .flatMap((ajuste) => Array.from({ length: ajuste.quantidade }, () => ajuste.tipo));
  for (let indice = 0; indice < contratacoes.length; indice += 1) {
    const tipoSimulacao = contratacoes[indice];
    const quantidade = funcionariosComSimulacao.filter((item) =>
      item.tipoVinculo === "CONTRATACAO_SIMULADA" || item.tipoVinculo === "FREELANCER_SIMULADO",
    ).length + 1;
    funcionariosComSimulacao.push({
      id: `simulado:${tipoSimulacao}:${quantidade}`,
      nome: `${tipoSimulacao === "CONTRATACAO" ? "Contratação" : "Freelancer"} simulada ${quantidade}`,
      funcao: null,
      idade: null,
      cargaHorariaSemanal: Math.max(...funcionarios.map((item) => item.cargaHorariaSemanal)),
      senioridade: null,
      tipoVinculo: tipoSimulacao === "CONTRATACAO" ? "CONTRATACAO_SIMULADA" : "FREELANCER_SIMULADO",
    });
  }

  const itens: ItemEscalaGerado[] = [];
  const dias = diasDoMes(preferencias.mes, preferencias.ano);
  const inicioDaPrimeiraSemana = inicioSemana(dias[0]);
  const regraDaPrimeiraSemana = regraDaSemana(
    inicioDaPrimeiraSemana,
    fimSemana(inicioDaPrimeiraSemana),
  );
  const capacidadeSemanalHoras = funcionariosComSimulacao.reduce((total, funcionario) => {
    const carga = funcionario.cargaHorariaSemanal;
    if (!Number.isFinite(carga) || carga <= 0) return total;
    return total + Math.min(carga, regraDaPrimeiraSemana.maximoSemanalMinutos / 60);
  }, 0);
  const demandaSemanalHoras = diasAbertos.reduce((total, dia) =>
    total + (operacaoSimulada?.coberturaPorDia?.[dia] ?? []).reduce((soma, faixa) =>
      soma + horasEntre(faixa.inicio, faixa.fim) * faixa.minimo, 0,
    ),
  0);
  const deficitSemanalHoras = Math.max(0, demandaSemanalHoras - capacidadeSemanalHoras);
  const maiorCargaSemanal = Math.max(
    0,
    ...funcionariosComSimulacao.map((funcionario) =>
      Math.min(funcionario.cargaHorariaSemanal, regraDaPrimeiraSemana.maximoSemanalMinutos / 60),
    ),
  );
  const deficitSemanalPessoas = deficitSemanalHoras === 0 || maiorCargaSemanal === 0
    ? 0
    : Math.ceil(deficitSemanalHoras / maiorCargaSemanal);

  for (let indiceFuncionario = 0; indiceFuncionario < funcionariosComSimulacao.length; indiceFuncionario += 1) {
    const funcionario = funcionariosComSimulacao[indiceFuncionario];

    for (const dia of dias) {
      const diaSemana = diaSemanaDaData(dia);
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

  const turnosDistribuidos = distribuirTurnosPorCobertura(
    itens,
    funcionariosComSimulacao,
    preferencias,
    operacaoSimulada,
  );
  if (!turnosDistribuidos) {
    return {
      valido: false,
      motivo: "Não foi possível distribuir os turnos sem violar o horário de funcionamento ou o descanso mínimo de 11 horas.",
    };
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

  const cobertura = operacaoSimulada
    ? dias
        .filter((dia) => diasAbertos.includes(diaSemanaDaData(dia)))
        .flatMap((dia) => {
          const data = dia.toISOString().slice(0, 10);
          const diaSemana = diaSemanaDaData(dia);
          return (operacaoSimulada.coberturaPorDia?.[diaSemana] ?? []).map((faixa) => {
            const inicioFaixa = horarioParaNumero(faixa.inicio) ?? 24;
            const fimFaixa = horarioParaNumero(faixa.fim) ?? 24;
            const escalados = Math.min(...Array.from(
              { length: Math.max(0, Math.ceil((fimFaixa - inicioFaixa) * 2)) },
              (_, indice) => {
                const hora = inicioFaixa + indice * 0.5;
                return itens.filter((item) => {
                  if (item.data !== data || item.tipo !== "TRABALHO" || !item.entrada || !item.saida) return false;
                  const inicioTurno = horarioParaNumero(item.entrada);
                  const fimTurno = horarioParaNumero(item.saida);
                  return inicioTurno !== null && fimTurno !== null
                    && inicioTurno <= hora && fimTurno >= hora + 0.5;
                }).length;
              },
            ));
            return {
              diaSemana,
              data,
              inicio: faixa.inicio,
              fim: faixa.fim,
              escalados,
              minimo: faixa.minimo,
              faltam: Math.max(0, faixa.minimo - escalados),
            };
          });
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
  const ajustesBase = ajustes;
  const medirDeficit = (resultado: Extract<ResultadoGeracao, { valido: true }>): number =>
    resultado.deficitSemanalHoras
    + resultado.cobertura.reduce((total, faixa) =>
      total + faixa.faltam * horasEntre(faixa.inicio, faixa.fim),
    0);
  const deficitAtual = deficitSemanalHoras
    + cobertura.reduce((total, faixa) => total + faixa.faltam * horasEntre(faixa.inicio, faixa.fim), 0);
  const testarAjuste = (novoAjuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }>): boolean => {
    const simulacao = gerarEscalaInterna(
      funcionarios,
      {
        ...preferencias,
        ajuste: { tipo: "NENHUM" },
        ajustes: [...ajustesBase, novoAjuste],
      },
      operacao,
      false,
    );
    if (!simulacao.valido) return false;
    return medirDeficit(simulacao) < deficitAtual;
  };

  if (testarSugestoes && (deficitSemanalHoras > 0 || diasSemCobertura.length > 0)) {
    const faltamNaFaixa = diasSemCobertura.length > 0
      ? Math.max(...diasSemCobertura.map((dia) => dia.faltam))
      : 0;
    const contratacaoExata = deficitSemanalHoras > 0 ? deficitSemanalPessoas : faltamNaFaixa;
    if (contratacaoExata > 0 && contratacaoExata <= 100) {
      for (const tipo of ["CONTRATACAO", "FREELANCER"] as const) {
        const ajuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }> = {
          tipo,
          quantidade: contratacaoExata,
        };
        if (testarAjuste(ajuste)) {
          sugestoes.push({
            tipo,
            quantidade: contratacaoExata,
            descricao: tipo === "CONTRATACAO"
              ? `Contrate ${contratacaoExata} funcionário(s) (${Math.ceil(deficitSemanalHoras)} h/semana de déficit ÷ carga semanal).`
              : `Adicione ${contratacaoExata} freelancer(s) (${Math.ceil(deficitSemanalHoras)} h/semana de déficit ÷ carga semanal).`,
          });
        }
      }
    }

    if (operacaoSimulada) {
      for (const dia of operacaoSimulada.diasAbertos) {
        const faixas = operacaoSimulada.coberturaPorDia?.[dia] ?? [];
        for (let indiceFaixa = 0; indiceFaixa < faixas.length; indiceFaixa += 1) {
          const faixa = faixas[indiceFaixa];
          if (faixa.minimo <= 1) continue;
          const horasFaixa = horasEntre(faixa.inicio, faixa.fim);
          const reducao = Math.min(
            faixa.minimo - 1,
            Math.max(1, Math.ceil(deficitSemanalHoras / Math.max(horasFaixa, 0.5))),
          );
          const minimo = faixa.minimo - reducao;
          const ajuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }> = {
            tipo: "REDUZIR_COBERTURA",
            diaSemana: dia,
            indiceFaixa,
            minimo,
          };
          if (testarAjuste(ajuste)) {
            sugestoes.push({
              tipo: "REDUZIR_COBERTURA",
              diaSemana: dia,
              indiceFaixa,
              minimo,
              descricao: `Reduza a cobertura de ${dia.toLocaleLowerCase("pt-BR")} ${faixa.inicio}–${faixa.fim} de ${faixa.minimo} para ${minimo} pessoa(s).`,
            });
          }
        }
      }

      if (diaFluxoBaixo && operacaoSimulada.diasAbertos.length > 1) {
        const ajuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }> = {
          tipo: "FECHAR_DIA",
          diaSemana: diaFluxoBaixo,
        };
        if (testarAjuste(ajuste)) {
          const fluxo = operacaoSimulada.fluxoPorDia[diaFluxoBaixo].toLocaleLowerCase("pt-BR");
          sugestoes.push({
            tipo: "FECHAR_DIA",
            diaSemana: diaFluxoBaixo,
            fluxo,
            descricao: `Feche ${diaFluxoBaixo.toLocaleLowerCase("pt-BR")} (fluxo ${fluxo}); simulação validada.`,
          });
        }
      }

      for (const dia of operacaoSimulada.diasAbertos) {
        const horario = operacaoSimulada.horariosPorDia[dia];
        const atual = horarioParaNumero(horario.fechamento);
        const abertura = horarioParaNumero(horario.abertura);
        if (atual === null || abertura === null) continue;
        for (let fechamento = atual - 0.5; fechamento > abertura; fechamento -= 0.5) {
          const horaFechamento = numeroParaHorario(fechamento);
          const ajuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }> = {
            tipo: "REDUZIR_HORARIO",
            diaSemana: dia,
            fechamento: horaFechamento,
          };
          if (testarAjuste(ajuste)) {
            sugestoes.push({
              tipo: "REDUZIR_HORARIO",
              diaSemana: dia,
              fechamento: horaFechamento,
              horasReduzidas: atual - fechamento,
              descricao: `Encerre ${dia.toLocaleLowerCase("pt-BR")} às ${horaFechamento}, reduzindo ${atual - fechamento} h de funcionamento.`,
            });
            break;
          }
        }
      }
    }
  }

  if (testarSugestoes && operacaoSimulada && diaParaAbrir) {
    const faixas = operacaoSimulada.coberturaPorDia?.[diaParaAbrir] ?? [];
    if (faixas.length > 0) {
      const ajuste: Exclude<AjusteOperacional, { tipo: "NENHUM" }> = {
        tipo: "ABRIR_DIA",
        diaSemana: diaParaAbrir,
      };
      const simulacao = gerarEscalaInterna(
        funcionarios,
        {
          ...preferencias,
          ajuste: { tipo: "NENHUM" },
          ajustes: [...ajustesBase, ajuste],
        },
        operacao,
        false,
      );
      if (simulacao.valido && !simulacao.requerAjuste) {
        const fluxo = operacaoSimulada.fluxoPorDia[diaParaAbrir].toLocaleLowerCase("pt-BR");
        sugestoes.push({
          tipo: "ABRIR_DIA",
          diaSemana: diaParaAbrir,
          fluxo,
          descricao: `Abra ${diaParaAbrir.toLocaleLowerCase("pt-BR")} (fluxo ${fluxo}); o rodízio atende à cobertura na simulação.`,
        });
      }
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
    itens: deficitSemanalHoras > 0 || diasSemCobertura.length > 0 ? [] : itens,
    resumo: deficitSemanalHoras > 0
      ? `Capacidade insuficiente: demanda de ${demandaSemanalHoras.toFixed(1)} h/semana e capacidade de ${capacidadeSemanalHoras.toFixed(1)} h/semana.`
      : diasSemCobertura.length > 0
        ? "A cobertura mínima por faixa não foi atendida; nenhuma escala irregular foi gerada."
        : `Escala ${preferencias.modelo} gerada para ${funcionariosComSimulacao.length} funcionário(s).`,
    avisos,
    modeloRecomendado: preferencias.modelo === "6X1" ? "5X2" : null,
    cobertura,
    demandaSemanalHoras,
    capacidadeSemanalHoras,
    deficitSemanalHoras,
    deficitSemanalPessoas,
    sugestoes,
    requerAjuste: deficitSemanalHoras > 0 || diasSemCobertura.length > 0,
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
