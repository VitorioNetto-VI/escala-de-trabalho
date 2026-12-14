import { describe, expect, it } from "vitest";
import { lerJsonLimitado } from "./request";

describe("leitura limitada de JSON", () => {
  it("lê um corpo JSON válido", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: JSON.stringify({ nome: "Empresa" }),
    });

    await expect(lerJsonLimitado(request, 100)).resolves.toEqual({
      valido: true,
      valor: { nome: "Empresa" },
    });
  });

  it("rejeita corpos maiores que o limite configurado", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: JSON.stringify({ nome: "Empresa" }),
    });

    await expect(lerJsonLimitado(request, 3)).resolves.toEqual({
      valido: false,
      status: 413,
      mensagem: "A solicitação excede o limite permitido.",
    });
  });

  it("rejeita JSON inválido", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: "{",
    });

    await expect(lerJsonLimitado(request, 100)).resolves.toMatchObject({
      valido: false,
      status: 400,
    });
  });
});
