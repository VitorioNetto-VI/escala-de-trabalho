import { describe, expect, it } from "vitest";
import { classificarEscala, diasDoCalendario, totaisHorasPorSemana } from "./calendario";

describe("calendário mensal", () => {
  it("monta fevereiro bissexto com dias corretos e semanas completas", () => {
    const dias = diasDoCalendario(2028, 2);

    expect(dias.filter((dia) => dia !== null)).toHaveLength(29);
    expect(dias.length % 7).toBe(0);
    expect(dias.indexOf("2028-02-01")).toBe(1);
  });

  it("classifica escala passada, atual ou futura pelas datas locais", () => {
    expect(classificarEscala("2026-10-01", "2026-10-31", "2026-12-14")).toBe("PASSADA");
    expect(classificarEscala("2026-12-01", "2026-12-31", "2026-12-14")).toBe("ATUAL");
    expect(classificarEscala("2027-01-01", "2027-01-31", "2026-12-14")).toBe("FUTURA");
  });

  it("totaliza minutos por funcionário e semana iniciada na segunda-feira", () => {
    const resultado = totaisHorasPorSemana([
      {
        funcionarioId: "ana",
        nomeFuncionario: "Ana",
        funcaoFuncionario: "Operadora",
        data: "2027-01-03",
        tipo: "TRABALHO",
        entrada: "08:00",
        saida: "17:00",
        intervalo: 60,
        minutos: 480,
        tipoVinculoFuncionario: "EFETIVO",
      },
      {
        funcionarioId: "ana",
        nomeFuncionario: "Ana",
        funcaoFuncionario: "Operadora",
        data: "2027-01-04",
        tipo: "TRABALHO",
        entrada: "08:00",
        saida: "17:00",
        intervalo: 60,
        minutos: 480,
        tipoVinculoFuncionario: "EFETIVO",
      },
    ]);

    expect(resultado).toHaveLength(2);
    expect(resultado.map((total) => total.semanaInicio)).toEqual(["2026-12-28", "2027-01-04"]);
    expect(resultado.every((total) => total.minutos === 480)).toBe(true);
  });
});
