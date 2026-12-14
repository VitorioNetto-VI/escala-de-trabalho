import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const cookieNome = "time-em-campo-visitante";
const limiteRequisicoes = 30;
const janelaMs = 60_000;
const retencaoMs = 15 * 60_000;

export type IdentidadeVisitante = {
  hash: string;
  ipHash: string;
  cookieNovo: string | null;
};

function segredo(): string {
  const valor = process.env.JWT_SECRET;
  if (!valor || valor.length < 32) {
    throw new Error("JWT_SECRET deve conter pelo menos 32 caracteres.");
  }
  return valor;
}

function hmac(valor: string): string {
  return createHmac("sha256", segredo()).update(valor).digest("hex");
}

function validarTokenAssinado(valor: string | undefined): string | null {
  if (!valor) {
    return null;
  }

  const [token, assinatura, extra] = valor.split(".");
  if (!token || !assinatura || extra !== undefined || !/^[\w-]{40,60}$/.test(token)) {
    return null;
  }

  const assinaturaEsperada = hmac(`cookie:${token}`);
  const assinaturaRecebida = Buffer.from(assinatura, "hex");
  const assinaturaCorreta = Buffer.from(assinaturaEsperada, "hex");

  if (
    assinaturaRecebida.length !== assinaturaCorreta.length
    || !timingSafeEqual(assinaturaRecebida, assinaturaCorreta)
  ) {
    return null;
  }

  return token;
}

export function identidadeVisitante(request: NextRequest): IdentidadeVisitante {
  const tokenExistente = validarTokenAssinado(request.cookies.get(cookieNome)?.value);
  const token = tokenExistente ?? randomBytes(32).toString("base64url");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? request.headers.get("x-real-ip")?.trim()
    ?? "indisponivel";
  const ipHash = hmac(`ip:${ip}`);
  const cookieNovo = tokenExistente
    ? null
    : `${token}.${hmac(`cookie:${token}`)}`;

  return {
    hash: hmac(`visitante:${token}:${ipHash}`),
    ipHash,
    cookieNovo,
  };
}

export function definirCookieVisitante<T extends NextResponse>(
  resposta: T,
  identidade: IdentidadeVisitante,
): T {
  if (identidade.cookieNovo) {
    resposta.cookies.set(cookieNome, identidade.cookieNovo, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return resposta;
}

export async function limitarRequisicoesVisitante(
  identidade: IdentidadeVisitante,
  maximo = limiteRequisicoes,
): Promise<boolean> {
  const agora = new Date();
  const inicioJanela = new Date(agora.getTime() - janelaMs);
  const expiracao = new Date(agora.getTime() - retencaoMs);
  const hashes = [identidade.hash, identidade.ipHash];

  return prisma.$transaction(async (transacao) => {
    for (const valor of hashes.toSorted()) {
      await transacao.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtext(${valor})::bigint)`;
    }

    await transacao.rateLimitVisitante.deleteMany({
      where: { criadoEm: { lt: expiracao } },
    });

    const requisicoes = await transacao.rateLimitVisitante.count({
      where: {
        criadoEm: { gte: inicioJanela },
        OR: [{ visitanteHash: identidade.hash }, { ipHash: identidade.ipHash }],
      },
    });

    if (requisicoes >= maximo) {
      return false;
    }

    await transacao.rateLimitVisitante.create({
      data: { visitanteHash: identidade.hash, ipHash: identidade.ipHash },
    });
    return true;
  });
}
