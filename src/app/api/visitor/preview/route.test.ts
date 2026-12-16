import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  usageCount: vi.fn(),
  usageCreate: vi.fn(),
  limitRequests: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    usoGeracao: {
      count: mocks.usageCount,
      create: mocks.usageCreate,
    },
  },
}));

vi.mock("@/lib/sessao", () => ({ lerSessao: () => null }));

vi.mock("@/lib/visitante", () => ({
  definirCookieVisitante: (response: Response) => response,
  identidadeVisitante: () => ({ hash: "visitor-hash" }),
  limitarRequisicoesVisitante: mocks.limitRequests,
}));

import { POST } from "./route";

const dias = ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO"] as const;
const operacao = {
  diasAbertos: ["QUARTA"],
  horariosPorDia: Object.fromEntries(dias.map((dia) => [dia, { abertura: "08:00", fechamento: "17:00" }])),
  coberturaPorDia: Object.fromEntries(dias.map((dia) => [
    dia,
    dia === "QUARTA" ? [{ inicio: "08:00", fim: "16:00", minimo: 1 }] : [],
  ])),
  fluxoPorDia: Object.fromEntries(dias.map((dia) => [dia, "NAO_INFORMADO"])),
  fluxoPorSemana: Array(6).fill("NAO_INFORMADO"),
  fluxoPorMes: Array(12).fill("NAO_INFORMADO"),
};
const payload = {
  empresa: {
    nome: "Loja teste",
    quantidadeFuncionarios: 1,
    fluxoDiario: 0,
    fluxoSemanal: 0,
    fluxoMensal: 0,
    fuso: "UTC",
  },
  funcionarios: [{
    nome: "Ana",
    cargaHorariaSemanal: 40,
    funcao: "Atendimento",
    idade: 30,
    contato: "ana@example.test",
    tempoEmpresaMeses: 0,
    senioridade: "PLENO",
  }],
  preferencias: {
    mes: 2,
    ano: 2027,
    modelo: "5X2",
    horarioEntrada: "08:00",
    horasPorDia: 8,
    acordoOuConvencao: false,
  },
  operacao,
};

function requisicaoPreview(): NextRequest {
  return new NextRequest("http://localhost/api/visitor/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

describe("prévia da geração", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.usageCount.mockResolvedValue(0);
    mocks.limitRequests.mockResolvedValue(true);
  });

  it("permite resimular sem gravar ou consumir uma geração", async () => {
    const primeira = await POST(requisicaoPreview());
    const segunda = await POST(requisicaoPreview());

    expect(primeira.status).toBe(200);
    expect(segunda.status).toBe(200);
    expect(mocks.usageCount).toHaveBeenCalledTimes(2);
    expect(mocks.usageCreate).not.toHaveBeenCalled();
  });
});
