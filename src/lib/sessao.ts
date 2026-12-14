import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { NextRequest, NextResponse } from "next/server";

const cookieNome = "time-em-campo-sessao";
const validadeSegundos = 60 * 60 * 24 * 7;

const sessaoSchema = z.object({
  usuarioId: z.string().min(1),
  empresaId: z.string().min(1),
  expiraEm: z.number().int().positive(),
});

export type Sessao = z.infer<typeof sessaoSchema>;

function chaveSessao(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET deve conter pelo menos 32 caracteres.");
  }
  return secret;
}

function assinar(valor: string): string {
  return createHmac("sha256", chaveSessao()).update(valor).digest("hex");
}

export function criarTokenSessao(usuarioId: string, empresaId: string): string {
  const sessao: Sessao = {
    usuarioId,
    empresaId,
    expiraEm: Math.floor(Date.now() / 1000) + validadeSegundos,
  };
  const payload = Buffer.from(JSON.stringify(sessao)).toString("base64url");
  return `${payload}.${assinar(payload)}`;
}

export function lerSessao(request: NextRequest): Sessao | null {
  const valor = request.cookies.get(cookieNome)?.value;
  if (!valor) return null;

  const [payload, assinatura, extra] = valor.split(".");
  if (!payload || !assinatura || extra !== undefined) return null;

  const assinaturaRecebida = Buffer.from(assinatura, "hex");
  const assinaturaEsperada = Buffer.from(assinar(payload), "hex");
  if (
    assinaturaRecebida.length !== assinaturaEsperada.length
    || !timingSafeEqual(assinaturaRecebida, assinaturaEsperada)
  ) {
    return null;
  }

  try {
    const valorDecodificado: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const sessao = sessaoSchema.safeParse(valorDecodificado);
    if (!sessao.success || sessao.data.expiraEm <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return sessao.data;
  } catch {
    return null;
  }
}

export function definirCookieSessao<T extends NextResponse>(
  resposta: T,
  usuarioId: string,
  empresaId: string,
): T {
  resposta.cookies.set(cookieNome, criarTokenSessao(usuarioId, empresaId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: validadeSegundos,
  });
  return resposta;
}

export const nomeCookieSessao = cookieNome;
