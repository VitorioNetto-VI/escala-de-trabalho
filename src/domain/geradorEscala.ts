import {
  dataUtc,
  fimSemana,
  inicioSemana,
  menorTrabalhaNoite,
  regraDaSemana,
  validarDescansoMinimo,
  validarIntervalo,
} from "./jornada";

export type ModeloEscala = "5X2" | "4X3" | "6X1" | "12X36";

export type SenioridadeEscala = "JUNIOR" | "PLENO" | "SENIOR";

export type FuncionarioEscala = {
  id: string;
  nome: string;
  funcao: string;
  idade: number;
  cargaHorariaSemanal: number;
  senioridade: SenioridadeEscala;
};

export type PreferenciasEscala = {
  mes: number;
  ano: number;
  modelo: ModeloEscala;
  horarioEntrada: string;
  horasPorDia: number;
  acordoOuConvencao: boolean;
};

export type ItemEscalaGerado = {
  funcionarioId: string;
  nomeFuncionario: string;
  funcaoFuncionario: string;
  data: string;
  tipo: "TRABALHO" | "FOLGA";
  entrada: string | null;
  saida: string | null;
  intervalo: number | null;
  minutos: number;
};

export type ResultadoGeracao =
  | {
      valido: true;
      itens: ItemEscalaGerado[];
      resumo: string;
      avisos: string[];
      modeloRecomendado: "5X2" | null;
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

  if (dia.getUTCDay() === 0) {
    return true;
  }

  if (indiceFuncionario % 2 === 0) {
    return dia.getUTCDay() === 6;
  }

  return dia.getUTCDay() === 1;
}

export function gerarEscala(
  funcionarios: FuncionarioEscala[],
  preferencias: PreferenciasEscala,
): ResultadoGeracao {
  if (preferencias.mes < 1 || preferencias.mes > 12) {
    return { valido: false, motivo: "O mês informado é inválido." };
  }

  if (funcionarios.length === 0) {
    return { valido: false, motivo: "Cadastre pelo menos um funcionário antes de gerar a escala." };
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

  const itens: ItemEscalaGerado[] = [];
  const dias = diasDoMes(preferencias.mes, preferencias.ano);

  for (let indiceFuncionario = 0; indiceFuncionario < funcionarios.length; indiceFuncionario += 1) {
    const funcionario = funcionarios[indiceFuncionario];

    if (menorTrabalhaNoite(funcionario.idade, entrada, saida)) {
      return {
        valido: false,
        motivo: `Menor de 18 anos não pode trabalhar em horário noturno: ${funcionario.nome}.`,
      };
    }

    for (const dia of dias) {
      const folga = folgasPorModelo(preferencias.modelo, dia, indiceFuncionario);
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
      });
    }

    const cargaInformada = funcionario.cargaHorariaSemanal;
    if (!Number.isFinite(cargaInformada) || cargaInformada <= 0) {
      return { valido: false, motivo: `Carga horária inválida para ${funcionario.nome}.` };
    }
  }

  for (const funcionario of funcionarios) {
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
      const itensDaSemana = itens.filter((item) =>
        item.funcionarioId === funcionario.id
        && item.data >= inicio.toISOString().slice(0, 10)
        && item.data <= fim.toISOString().slice(0, 10),
      );
      const folgas = itensDaSemana.filter((item) => item.tipo === "FOLGA").length;
      const minutosTrabalhados = itensDaSemana.reduce((total, item) => total + item.minutos, 0);

      if (
        preferencias.modelo === "12X36"
        || preferencias.modelo === "4X3"
        || preferencias.modelo === "5X2"
        || preferencias.modelo === "6X1"
      ) {
        if (minutosTrabalhados > regra.maximoSemanalMinutos) {
          return {
            valido: false,
            motivo: `A semana de ${inicio.toISOString().slice(0, 10)} excede o máximo de ${regra.maximoSemanalMinutos / 60} horas para ${funcionario.nome}.`,
          };
        }
      }

      if (
        preferencias.modelo !== "12X36"
        && preferencias.modelo !== "6X1"
        && folgas < regra.folgasMinimasSemana
      ) {
        return {
          valido: false,
          motivo: `A semana de ${inicio.toISOString().slice(0, 10)} não contém as folgas mínimas exigidas para ${funcionario.nome}.`,
        };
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
    itens,
    resumo: `Escala ${preferencias.modelo} gerada para ${funcionarios.length} funcionário(s).`,
    avisos,
    modeloRecomendado: preferencias.modelo === "6X1" ? "5X2" : null,
  };
}
