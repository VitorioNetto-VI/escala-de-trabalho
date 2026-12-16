import { compare } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { definirCookieSessao, lerSessao, nomeCookieSessao } from "@/lib/sessao";
import { identidadeVisitante, limitarRequisicoesVisitante } from "@/lib/visitante";
import { lerJsonLimitado } from "@/lib/request";

export const runtime = "nodejs";

const entradaLoginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  senha: z.string().min(1).max(128),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessao = lerSessao(request);
  if (!sessao) {
    return NextResponse.json({ autenticado: false }, { status: 401 });
  }

  const usuario = await prisma.usuario.findFirst({
    where: {
      id: sessao.usuarioId,
      empresaId: sessao.empresaId,
      papel: "GESTOR",
    },
    include: {
      empresa: {
        include: { funcionarios: { where: { ativo: true }, orderBy: { nome: "asc" } } },
      },
    },
  });

  if (!usuario?.empresa) {
    const resposta = NextResponse.json({ autenticado: false }, { status: 401 });
    resposta.cookies.set(nomeCookieSessao, "", { path: "/", maxAge: 0 });
    return resposta;
  }

  return NextResponse.json({
    autenticado: true,
    usuario: { id: usuario.id, email: usuario.email },
    empresa: {
      id: usuario.empresa.id,
      nome: usuario.empresa.nome,
      quantidadeFuncionarios: usuario.empresa.quantidadeFuncionarios,
      fluxoDiario: usuario.empresa.fluxoDiario,
      fluxoSemanal: usuario.empresa.fluxoSemanal,
      fluxoMensal: usuario.empresa.fluxoMensal,
      fuso: usuario.empresa.fuso,
      diasAbertos: usuario.empresa.diasAbertos,
      horariosFuncionamento: usuario.empresa.horariosFuncionamento,
      coberturaPorDia: usuario.empresa.coberturaPorDia,
      fluxoPorDia: usuario.empresa.fluxoPorDia,
      fluxoPorSemana: usuario.empresa.fluxoPorSemana,
      fluxoPorMes: usuario.empresa.fluxoPorMes,
    },
    funcionarios: usuario.empresa.funcionarios.map((funcionario) => ({
      id: funcionario.id,
      nome: funcionario.nome,
      cargaHorariaSemanal: funcionario.cargaHorariaSemanal,
      funcao: funcionario.funcao,
      idade: funcionario.idade,
      contato: funcionario.contato,
      tempoEmpresaMeses: funcionario.tempoEmpresaMeses,
      senioridade: funcionario.senioridade,
      tipoVinculo: funcionario.tipoVinculo,
    })),
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const corpo = await lerJsonLimitado(request, 32_000);
  if (!corpo.valido) {
    return NextResponse.json({ erro: corpo.mensagem }, { status: corpo.status });
  }

  const entrada = entradaLoginSchema.safeParse(corpo.valor);
  if (!entrada.success) {
    return NextResponse.json({ erro: "Informe um e-mail e uma senha válidos." }, { status: 400 });
  }

  const identidade = identidadeVisitante(request);
  if (!(await limitarRequisicoesVisitante(identidade, 10))) {
    return NextResponse.json(
      { erro: "Muitas tentativas. Aguarde um minuto antes de tentar novamente." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  const usuario = await prisma.usuario.findUnique({
    where: { email: entrada.data.email },
  });
  const senhaValida = usuario ? await compare(entrada.data.senha, usuario.senhaHash) : false;
  if (!usuario || usuario.papel !== "GESTOR" || !usuario.empresaId || !senhaValida) {
    return NextResponse.json({ erro: "E-mail ou senha incorretos." }, { status: 401 });
  }

  return definirCookieSessao(
    NextResponse.json({ autenticado: true, redirecionarPara: "/escalas" }),
    usuario.id,
    usuario.empresaId,
  );
}

export async function DELETE(): Promise<NextResponse> {
  const resposta = NextResponse.json({ autenticado: false });
  resposta.cookies.set(nomeCookieSessao, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return resposta;
}
