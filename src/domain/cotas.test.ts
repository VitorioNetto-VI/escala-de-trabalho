import { describe, expect, it } from "vitest";
import { cotaExecutiva, cotaFreeAposCadastro, cotaVisitante } from "./cotas";

describe("cotas de geração", () => {
  it("bloqueia a quarta geração de visitante", () => {
    expect(cotaVisitante(2).permitido).toBe(true);
    expect(cotaVisitante(3).permitido).toBe(false);
  });

  it("libera exatamente uma geração adicional após o cadastro", () => {
    expect(cotaFreeAposCadastro(3).permitido).toBe(true);
    expect(cotaFreeAposCadastro(3).restantes).toBe(1);
    expect(cotaFreeAposCadastro(4).permitido).toBe(false);
  });

  it("não repete o bônus de cadastro depois que ele foi consumido", () => {
    expect(cotaFreeAposCadastro(3, true).permitido).toBe(false);
    expect(cotaFreeAposCadastro(2, true).restantes).toBe(1);
  });

  it("libera 3 gerações executivas no mês civil", () => {
    expect(cotaExecutiva(2).permitido).toBe(true);
    expect(cotaExecutiva(3).permitido).toBe(false);
  });
});
