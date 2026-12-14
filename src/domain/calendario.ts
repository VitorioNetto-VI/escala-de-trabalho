import type { ItemEscalaGerado } from "./geradorEscala";

export type SituacaoEscala = "PASSADA" | "ATUAL" | "FUTURA";

export function classificarEscala(
  dataInicial: string,
  dataFinal: string,
  hoje: string,
): SituacaoEscala {
  if (dataFinal < hoje) return "PASSADA";
  if (dataInicial > hoje) return "FUTURA";
  return "ATUAL";
}

export function diasDoCalendario(ano: number, mes: number): (string | null)[] {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return [];
  }

  const primeiroDia = new Date(Date.UTC(ano, mes - 1, 1));
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const diasAntesDoMes = (primeiroDia.getUTCDay() + 6) % 7;
  const celulas: (string | null)[] = Array.from({ length: diasAntesDoMes }, () => null);

  for (let dia = 1; dia <= diasNoMes; dia += 1) {
    celulas.push(`${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`);
  }

  while (celulas.length % 7 !== 0) {
    celulas.push(null);
  }

  return celulas;
}

export type TotalHorasSemana = {
  funcionarioId: string;
  nomeFuncionario: string;
  semanaInicio: string;
  minutos: number;
};

function inicioSemanaUtc(data: string): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const instante = new Date(Date.UTC(ano, mes - 1, dia));
  const diaDaSemana = instante.getUTCDay();
  instante.setUTCDate(instante.getUTCDate() - ((diaDaSemana + 6) % 7));
  return instante.toISOString().slice(0, 10);
}

export function totaisHorasPorSemana(itens: ItemEscalaGerado[]): TotalHorasSemana[] {
  const totais = new Map<string, TotalHorasSemana>();

  for (const item of itens) {
    const semanaInicio = inicioSemanaUtc(item.data);
    const chave = `${item.funcionarioId}:${semanaInicio}`;
    const existente = totais.get(chave);
    if (existente) {
      existente.minutos += item.minutos;
    } else {
      totais.set(chave, {
        funcionarioId: item.funcionarioId,
        nomeFuncionario: item.nomeFuncionario,
        semanaInicio,
        minutos: item.minutos,
      });
    }
  }

  return [...totais.values()].sort((a, b) =>
    a.semanaInicio.localeCompare(b.semanaInicio)
    || a.nomeFuncionario.localeCompare(b.nomeFuncionario, "pt-BR"),
  );
}
