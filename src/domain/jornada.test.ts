import { describe, expect, it } from "vitest";
import {
  dataUtc,
  menorTrabalhaNoite,
  regraDaSemana,
  validarDescansoMinimo,
  validarIntervalo,
  vigenciaJornada,
} from "./jornada";

describe("regras de jornada", () => {
  it("aplica 44 horas até 15/12/2026", () => {
    expect(vigenciaJornada(dataUtc(2026, 12, 15)).maximoSemanalMinutos).toBe(44 * 60);
  });

  it("aplica 42 horas a partir de 16/12/2026", () => {
    expect(vigenciaJornada(dataUtc(2026, 12, 16)).maximoSemanalMinutos).toBe(42 * 60);
    expect(vigenciaJornada(dataUtc(2026, 12, 16)).folgasMinimasSemana).toBe(2);
  });

  it("aplica 40 horas a partir de 16/12/2027", () => {
    expect(vigenciaJornada(dataUtc(2027, 12, 16)).maximoSemanalMinutos).toBe(40 * 60);
  });

  it("usa a regra de transição na semana que cruza 16/12/2026", () => {
    const inicio = dataUtc(2026, 12, 14);
    const fim = dataUtc(2026, 12, 20);
    expect(regraDaSemana(inicio, fim).maximoSemanalMinutos).toBe(42 * 60);
  });

  it("calcula intervalo conforme a jornada", () => {
    expect(validarIntervalo(4)).toEqual({ valido: true, intervaloMinutos: 0 });
    expect(validarIntervalo(6)).toEqual({ valido: true, intervaloMinutos: 15 });
    expect(validarIntervalo(8)).toEqual({ valido: true, intervaloMinutos: 60 });
  });

  it("exige 11 horas de descanso", () => {
    expect(validarDescansoMinimo(8, 18).valido).toBe(true);
    expect(validarDescansoMinimo(22, 18).valido).toBe(false);
  });

  it("impede menor de 18 anos em horário noturno", () => {
    expect(menorTrabalhaNoite(17, 18, 23)).toBe(true);
    expect(menorTrabalhaNoite(18, 18, 22)).toBe(false);
  });
});
