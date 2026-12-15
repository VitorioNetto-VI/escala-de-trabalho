import { z } from "zod";

export const diasDaSemana = [
  "SEGUNDA",
  "TERCA",
  "QUARTA",
  "QUINTA",
  "SEXTA",
  "SABADO",
  "DOMINGO",
] as const;

export type DiaSemana = (typeof diasDaSemana)[number];
export type NivelFluxo = "BAIXO" | "MEDIO" | "ALTO" | "NAO_INFORMADO";

export const nivelFluxoSchema = z.enum(["BAIXO", "MEDIO", "ALTO", "NAO_INFORMADO"]);

export const horarioFuncionamentoSchema = z.object({
  abertura: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  fechamento: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
});

export const operacaoSchema = z.object({
  diasAbertos: z.array(z.enum(diasDaSemana)).min(1).max(7),
  horariosPorDia: z.record(z.enum(diasDaSemana), horarioFuncionamentoSchema),
  fluxoPorDia: z.record(z.enum(diasDaSemana), nivelFluxoSchema),
  fluxoPorSemana: z.array(nivelFluxoSchema).length(6),
  fluxoPorMes: z.array(nivelFluxoSchema).length(12),
}).superRefine((operacao, contexto) => {
  const diasUnicos = new Set(operacao.diasAbertos);
  if (diasUnicos.size !== operacao.diasAbertos.length) {
    contexto.addIssue({
      code: "custom",
      path: ["diasAbertos"],
      message: "Não repita dias da semana.",
    });
  }

  for (const dia of operacao.diasAbertos) {
    const horario = operacao.horariosPorDia[dia];
    if (horario.abertura >= horario.fechamento) {
      contexto.addIssue({
        code: "custom",
        path: ["horariosPorDia", dia],
        message: "O fechamento deve ser depois da abertura do estabelecimento.",
      });
    }
  }
});

export type Operacao = z.infer<typeof operacaoSchema>;

const diaIndexado: Record<DiaSemana, number> = {
  SEGUNDA: 1,
  TERCA: 2,
  QUARTA: 3,
  QUINTA: 4,
  SEXTA: 5,
  SABADO: 6,
  DOMINGO: 0,
};

const diaPorIndice: Record<number, DiaSemana> = {
  0: "DOMINGO",
  1: "SEGUNDA",
  2: "TERCA",
  3: "QUARTA",
  4: "QUINTA",
  5: "SEXTA",
  6: "SABADO",
};

export function diaSemanaDaData(data: Date): DiaSemana {
  return diaPorIndice[data.getUTCDay()];
}

export function indiceDiaSemana(dia: DiaSemana): number {
  return diaIndexado[dia];
}

export function semanaCalendarioDoMes(data: Date): number {
  const primeiro = new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), 1));
  const deslocamento = (primeiro.getUTCDay() + 6) % 7;
  return Math.floor((data.getUTCDate() + deslocamento - 1) / 7) + 1;
}

export function pesoFluxo(nivel: NivelFluxo): number | null {
  if (nivel === "BAIXO") return 1;
  if (nivel === "MEDIO") return 2;
  if (nivel === "ALTO") return 3;
  return null;
}

export function melhorDiaFechado(
  operacao: Operacao,
): DiaSemana | null {
  return diasDaSemana
    .filter((dia) => !operacao.diasAbertos.includes(dia))
    .sort((a, b) => {
      const fluxoA = pesoFluxo(operacao.fluxoPorDia[a]);
      const fluxoB = pesoFluxo(operacao.fluxoPorDia[b]);
      return (fluxoB ?? 0) - (fluxoA ?? 0) || diaIndexado[a] - diaIndexado[b];
    })[0] ?? null;
}

export function piorDiaAberto(operacao: Operacao): DiaSemana | null {
  return operacao.diasAbertos
    .slice()
    .sort((a, b) => {
      const fluxoA = pesoFluxo(operacao.fluxoPorDia[a]);
      const fluxoB = pesoFluxo(operacao.fluxoPorDia[b]);
      return (fluxoA ?? 4) - (fluxoB ?? 4) || diaIndexado[a] - diaIndexado[b];
    })[0] ?? null;
}
