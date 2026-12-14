import { NextRequest, NextResponse } from "next/server";
import { csvVisitanteSchema, analisarCsvFuncionarios } from "@/domain/cadastro";
import { lerJsonLimitado } from "@/lib/request";
import {
  definirCookieVisitante,
  identidadeVisitante,
  limitarRequisicoesVisitante,
} from "@/lib/visitante";

export const runtime = "nodejs";

const limiteCorpoBytes = 2_100_000;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const corpo = await lerJsonLimitado(request, limiteCorpoBytes);
  if (!corpo.valido) {
    return NextResponse.json({ erro: corpo.mensagem }, { status: corpo.status });
  }

  const entrada = csvVisitanteSchema.safeParse(corpo.valor);
  if (!entrada.success) {
    return NextResponse.json({ erro: "O CSV está vazio ou excede o limite permitido." }, { status: 400 });
  }

  const identidade = identidadeVisitante(request);
  const permitido = await limitarRequisicoesVisitante(identidade);
  if (!permitido) {
    return definirCookieVisitante(
      NextResponse.json({ erro: "Limite de requisições atingido. Aguarde um minuto e tente novamente." }, {
        status: 429,
        headers: { "Retry-After": "60" },
      }),
      identidade,
    );
  }

  const resultado = analisarCsvFuncionarios(entrada.data.csv);
  return definirCookieVisitante(
    NextResponse.json({
      funcionarios: resultado.funcionarios,
      erros: resultado.erros,
    }, { status: resultado.erros.length > 0 ? 422 : 200 }),
    identidade,
  );
}
