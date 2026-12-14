import { describe, expect, it } from "vitest";
import { analisarCsvFuncionarios } from "./cadastro";

const cabecalho = "nome,carga_horaria_semanal,funcao,idade,contato,tempo_empresa_meses,senioridade";

describe("importação CSV de funcionários", () => {
  it("lê CSV separado por vírgula e normaliza senioridade", () => {
    const resultado = analisarCsvFuncionarios(
      `${cabecalho}\nAna Silva,40,Operadora,32,ana@example.com,24,Sênior`,
    );

    expect(resultado.erros).toHaveLength(0);
    expect(resultado.funcionarios).toHaveLength(1);
    expect(resultado.funcionarios[0].senioridade).toBe("SENIOR");
  });

  it("lê CSV separado por ponto e vírgula", () => {
    const resultado = analisarCsvFuncionarios(
      `${cabecalho.replaceAll(",", ";")}\nBruno;36;Atendente;25;bruno@example.com;12;pleno`,
    );

    expect(resultado.erros).toHaveLength(0);
    expect(resultado.funcionarios[0].nome).toBe("Bruno");
  });

  it("informa linha e motivo para registros inválidos", () => {
    const resultado = analisarCsvFuncionarios(
      `${cabecalho}\nAna Silva,40,Operadora,32,ana@example.com,24,Sênior\nBruno,abc,Atendente,25,bruno@example.com,12,pleno`,
    );

    expect(resultado.funcionarios).toHaveLength(1);
    expect(resultado.erros).toHaveLength(1);
    expect(resultado.erros[0].linha).toBe(3);
    expect(resultado.erros[0].mensagem).not.toBe("");
  });
});
