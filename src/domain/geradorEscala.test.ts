import { describe, expect, it } from "vitest";
import { gerarEscala } from "./geradorEscala";

const funcionario = {
  id: "func-1",
  nome: "Ana",
  funcao: "Operadora",
  idade: 30,
  cargaHorariaSemanal: 40,
  senioridade: "PLENO" as const,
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

  it("gera 6x1 quando escolhido, recomenda 5x2 e exibe alerta após 16/12/2026", () => {
    const resultado = gerarEscala([funcionario], {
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
