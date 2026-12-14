import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("configuração da fase 1", () => {
  it("documenta as variáveis necessárias no .env.example", () => {
    const content = readFileSync(resolve(process.cwd(), ".env.example"), "utf8");

    expect(content).toContain("DATABASE_URL=");
    expect(content).toContain("DATABASE_URL_UNPOOLED=");
    expect(content).toContain("JWT_SECRET=");
    expect(content).toContain("ADMIN_EMAIL=");
    expect(content).toContain("ADMIN_PASSWORD=");
  });

  it("fixa Node 24 no ambiente do projeto", () => {
    const content = readFileSync(resolve(process.cwd(), ".nvmrc"), "utf8").trim();

    expect(content).toBe("24");
  });
});
