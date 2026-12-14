export type VigenciaJornada = {
  inicio: Date;
  fim?: Date;
  maximoSemanalMinutos: number;
  maximoDiarioMinutos: number;
  folgasMinimasSemana: number;
};

export type ResultadoIntervalo =
  | { valido: true; intervaloMinutos: number }
  | { valido: false; motivo: string };

export type ResultadoDescanso =
  | { valido: true }
  | { valido: false; motivo: string };

export function dataUtc(ano: number, mes: number, dia: number): Date {
  return new Date(Date.UTC(ano, mes - 1, dia));
}

export function vigenciaJornada(data: Date): VigenciaJornada {
  const inicio2027 = dataUtc(2027, 12, 16);
  const inicio2026 = dataUtc(2026, 12, 16);

  if (data >= inicio2027) {
    return {
      inicio: inicio2027,
      maximoSemanalMinutos: 40 * 60,
      maximoDiarioMinutos: 8 * 60,
      folgasMinimasSemana: 2,
    };
  }

  if (data >= inicio2026) {
    return {
      inicio: inicio2026,
      fim: dataUtc(2027, 12, 15),
      maximoSemanalMinutos: 42 * 60,
      maximoDiarioMinutos: 8 * 60,
      folgasMinimasSemana: 2,
    };
  }

  return {
    inicio: dataUtc(2020, 1, 1),
    fim: dataUtc(2026, 12, 15),
    maximoSemanalMinutos: 44 * 60,
    maximoDiarioMinutos: 8 * 60,
    folgasMinimasSemana: 1,
  };
}

export function validarIntervalo(horasTrabalhadasPorDia: number): ResultadoIntervalo {
  if (!Number.isFinite(horasTrabalhadasPorDia) || horasTrabalhadasPorDia <= 0) {
    return { valido: false, motivo: "Informe uma jornada diária válida." };
  }

  if (horasTrabalhadasPorDia <= 4) {
    return { valido: true, intervaloMinutos: 0 };
  }

  if (horasTrabalhadasPorDia <= 6) {
    return { valido: true, intervaloMinutos: 15 };
  }

  if (horasTrabalhadasPorDia > 6) {
    return { valido: true, intervaloMinutos: 60 };
  }

  return { valido: false, motivo: "Não foi possível calcular o intervalo." };
}

export function validarDescansoMinimo(horarioEntrada: number, horarioSaida: number): ResultadoDescanso {
  const intervaloMinimo = 11;
  if (horarioSaida <= horarioEntrada) {
    horarioSaida += 24;
  }

  const descanso = 24 - (horarioSaida - horarioEntrada);
  if (descanso < intervaloMinimo) {
    return {
      valido: false,
      motivo: "O descanso entre jornadas seria inferior a 11 horas.",
    };
  }

  return { valido: true };
}

export function menorTrabalhaNoite(idade: number, horarioEntrada: number, horarioSaida: number): boolean {
  if (idade >= 18) {
    return false;
  }

  let saida = horarioSaida;
  if (saida <= horarioEntrada) {
    saida += 24;
  }

  for (let hora = horarioEntrada; hora < saida; hora += 1) {
    const horaNormalizada = hora % 24;
    if (horaNormalizada >= 22 || horaNormalizada < 5) {
      return true;
    }
  }

  return false;
}

export function inicioSemana(data: Date): Date {
  const dia = data.getUTCDay();
  const diferenca = dia === 0 ? -6 : 1 - dia;
  return dataUtc(data.getUTCFullYear(), data.getUTCMonth() + 1, data.getUTCDate() + diferenca);
}

export function fimSemana(data: Date): Date {
  const inicio = inicioSemana(data);
  return dataUtc(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, inicio.getUTCDate() + 6);
}

export function semanaCruzaMudancaDeVigencia(inicio: Date, fim: Date): boolean {
  const limite = dataUtc(2026, 12, 16);
  return inicio < limite && fim >= limite;
}

export function regraDaSemana(inicio: Date, fim: Date): VigenciaJornada {
  if (semanaCruzaMudancaDeVigencia(inicio, fim)) {
    return vigenciaJornada(dataUtc(2026, 12, 16));
  }

  return vigenciaJornada(inicio);
}

export function formatarDataUtc(data: Date): string {
  return data.toISOString().slice(0, 10);
}
