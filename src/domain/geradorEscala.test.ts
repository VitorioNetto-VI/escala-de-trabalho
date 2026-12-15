import { describe, expect, it } from "vitest";
import { gerarEscala } from "./geradorEscala";
import type { Operacao } from "./operacao";

const funcionario = {
  id: "func-1",
  nome: "Ana",
  funcao: "Operadora",
  idade: 30,
  cargaHorariaSemanal: 40,
  senioridade: "PLENO" as const,
};
const operacao: Operacao = {
  diasAbertos: ["SEGUNDA"],
  horariosPorDia: {
    SEGUNDA: { abertura: "08:00", fechamento: "17:00" },
    TERCA: { abertura: "08:00", fechamento: "17:00" },
    QUARTA: { abertura: "08:00", fechamento: "17:00" },
    QUINTA: { abertura: "08:00", fechamento: "17:00" },
    SEXTA: { abertura: "08:00", fechamento: "17:00" },
    SABADO: { abertura: "08:00", fechamento: "17:00" },
    DOMINGO: { abertura: "08:00", fechamento: "17:00" },
  },
  fluxoPorDia: {
    SEGUNDA: "BAIXO",
    TERCA: "NAO_INFORMADO",
    QUARTA: "NAO_INFORMADO",
    QUINTA: "NAO_INFORMADO",
    SEXTA: "NAO_INFORMADO",
    SABADO: "NAO_INFORMADO",
    DOMINGO: "NAO_INFORMADO",
  },
  fluxoPorSemana: Array(6).fill("NAO_INFORMADO"),
  fluxoPorMes: Array(12).fill("NAO_INFORMADO"),
};
const operacaoTodosDias: Operacao = {
  ...operacao,
  diasAbertos: ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO"],
};
const operacaoSegundaETerca: Operacao = {
  ...operacao,
  diasAbertos: ["SEGUNDA", "TERCA"],
  fluxoPorDia: { ...operacao.fluxoPorDia, SEGUNDA: "MEDIO", TERCA: "BAIXO" },
};
const operacaoSeisDias: Operacao = {
  ...operacaoTodosDias,
  diasAbertos: ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO"],
};

describe("gerador de escala", () => {
  it("gera um calendário mensal real com 5x2", () => {
    const resultado = gerarEscala([funcionario], {
      mes: 2,
      ano: 2027,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    });

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      expect(resultado.itens).toHaveLength(28);
      expect(resultado.itens.filter((item) => item.tipo === "FOLGA").length).toBeGreaterThanOrEqual(8);
    }
  });

  it("identifica dias sem cobertura e simula contratação para resolver a falta", () => {
    const preferencias = {
      mes: 2,
      ano: 2027,
      modelo: "5X2" as const,
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    };
    const previa = gerarEscala([funcionario], preferencias, operacao);

    expect(previa.valido).toBe(true);
    if (!previa.valido) return;
    expect(previa.requerAjuste).toBe(true);
    expect(previa.sugestoes.some((sugestao) => sugestao.tipo === "CONTRATACAO")).toBe(true);
    expect(previa.sugestoes.some((sugestao) => sugestao.tipo === "FECHAR_DIA")).toBe(false);
    for (const sugestao of previa.sugestoes) {
      const ajuste = "quantidade" in sugestao
        ? { tipo: sugestao.tipo, quantidade: sugestao.quantidade }
        : { tipo: sugestao.tipo, diaSemana: sugestao.diaSemana };
      const alternativa = gerarEscala([funcionario], { ...preferencias, ajuste }, operacao);
      expect(alternativa.valido && !alternativa.requerAjuste).toBe(true);
    }

    const simulacao = gerarEscala([funcionario], {
      ...preferencias,
      ajuste: { tipo: "CONTRATACAO", quantidade: 1 },
    }, operacao);
    expect(simulacao.valido).toBe(true);
    if (simulacao.valido) {
      expect(simulacao.requerAjuste).toBe(false);
      expect(simulacao.funcionariosSimulados).toHaveLength(1);
      expect(simulacao.funcionariosSimulados[0].tipoVinculo).toBe("CONTRATACAO_SIMULADA");
    }
  });

  it("garante ao menos um domingo de folga no mês para cada funcionário", () => {
    const resultado = gerarEscala([funcionario], {
      mes: 2,
      ano: 2027,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    });

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      expect(resultado.itens.some((item) =>
        item.funcionarioId === funcionario.id
        && new Date(`${item.data}T00:00:00.000Z`).getUTCDay() === 0
        && item.tipo === "FOLGA",
      )).toBe(true);
    }
  });

  it("não excede a carga horária semanal informada", () => {
    const resultado = gerarEscala([{ ...funcionario, cargaHorariaSemanal: 36 }], {
      mes: 2,
      ano: 2027,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    });

    expect(resultado.valido).toBe(false);
    if (!resultado.valido) {
      expect(resultado.motivo).toContain("carga horária semanal informada de 36 horas");
    }
  });

  it("valida folgas da semana final usando também os dias fora do mês", () => {
    const funcionarios = Array.from({ length: 4 }, (_, indice) => ({
      ...funcionario,
      id: `func-${indice + 1}`,
      nome: `Funcionário ${indice + 1}`,
    }));
    const resultado = gerarEscala(funcionarios, {
      mes: 12,
      ano: 2026,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    }, operacaoTodosDias);

    expect(resultado.valido).toBe(true);
  });

  it("sugere fechar um dia de baixo fluxo somente quando a simulação resolve a falta", () => {
    const funcionarios = [funcionario, { ...funcionario, id: "func-2", nome: "Bruno" }];
    const resultado = gerarEscala(funcionarios, {
      mes: 2,
      ano: 2027,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    }, operacaoSegundaETerca);

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      const sugestao = resultado.sugestoes.find((item) => item.tipo === "FECHAR_DIA");
      expect(sugestao?.tipo === "FECHAR_DIA" && sugestao.diaSemana).toBe("TERCA");
      if (sugestao?.tipo === "FECHAR_DIA") {
        const alternativa = gerarEscala(funcionarios, {
          mes: 2,
          ano: 2027,
          modelo: "5X2",
          horarioEntrada: "08:00",
          horasPorDia: 8,
          acordoOuConvencao: false,
          ajuste: { tipo: "FECHAR_DIA", diaSemana: sugestao.diaSemana },
        }, operacaoSegundaETerca);
        expect(alternativa.valido && !alternativa.requerAjuste).toBe(true);
      }
    }
  });

  it("sugere abrir outro dia somente quando a equipe atual cobre a expansão", () => {
    const funcionarios = Array.from({ length: 4 }, (_, indice) => ({
      ...funcionario,
      id: `func-${indice + 1}`,
      nome: `Funcionário ${indice + 1}`,
    }));
    const resultado = gerarEscala(funcionarios, {
      mes: 12,
      ano: 2026,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 8,
      acordoOuConvencao: false,
    }, operacaoSeisDias);

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      const sugestao = resultado.sugestoes.find((item) => item.tipo === "ABRIR_DIA");
      expect(sugestao?.tipo === "ABRIR_DIA" && sugestao.diaSemana).toBe("DOMINGO");
      if (sugestao?.tipo === "ABRIR_DIA") {
        const alternativa = gerarEscala(funcionarios, {
          mes: 12,
          ano: 2026,
          modelo: "5X2",
          horarioEntrada: "08:00",
          horasPorDia: 8,
          acordoOuConvencao: false,
          ajuste: { tipo: "ABRIR_DIA", diaSemana: sugestao.diaSemana },
        }, operacaoSeisDias);
        expect(alternativa.valido && !alternativa.requerAjuste).toBe(true);
      }
    }
  });

  it("gera 6x1 quando escolhido, recomenda 5x2 e exibe alerta após 16/12/2026", () => {
    const resultado = gerarEscala([{ ...funcionario, cargaHorariaSemanal: 44 }], {
      mes: 12,
      ano: 2026,
      modelo: "6X1",
      horarioEntrada: "08:00",
      horasPorDia: 7,
      acordoOuConvencao: false,
    });

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      expect(resultado.modeloRecomendado).toBe("5X2");
      expect(resultado.avisos.join(" ")).toContain("Recomendamos o modelo 5x2");
      expect(resultado.itens.filter((item) => item.tipo === "FOLGA")).toHaveLength(4);
    }
  });

  it("impede menor em horário noturno", () => {
    const resultado = gerarEscala(
      [{ ...funcionario, idade: 17 }],
      {
        mes: 12,
        ano: 2026,
        modelo: "5X2",
        horarioEntrada: "22:00",
        horasPorDia: 8,
        acordoOuConvencao: false,
      },
    );

    expect(resultado.valido).toBe(false);
  });

  it("exige acordo para jornada acima de 8 horas", () => {
    const resultado = gerarEscala([funcionario], {
      mes: 11,
      ano: 2026,
      modelo: "5X2",
      horarioEntrada: "08:00",
      horasPorDia: 9,
      acordoOuConvencao: false,
    });

    expect(resultado.valido).toBe(false);
  });

  it("gera aviso específico para 12x36", () => {
    const resultado = gerarEscala([funcionario], {
      mes: 11,
      ano: 2026,
      modelo: "12X36",
      horarioEntrada: "08:00",
      horasPorDia: 12,
      acordoOuConvencao: true,
    });

    expect(resultado.valido).toBe(true);
    if (resultado.valido) {
      expect(resultado.avisos.join(" ")).toContain("12x36");
    }
  });
});
