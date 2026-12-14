import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { classificarEscala } from "@/domain/calendario";
import { prisma } from "@/lib/prisma";
import { lerSessao } from "@/lib/sessao";

export const runtime = "nodejs";

const consultaEscalasSchema = z.object({
  ano: z.coerce.number().int().min(2000).max(2200).optional(),
  mes: z.coerce.number().int().min(1).max(12).optional(),
  visao: z.enum(["TODAS", "PASSADAS", "ATUAIS", "FUTURAS"]).default("TODAS"),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(12),
  funcionarioId: z.string().min(1).max(128).optional(),
  funcao: z.string().trim().max(160).optional(),
});

function dataNoFuso(fuso: string): string {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const valor = (tipo: string): string => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessao = lerSessao(request);
  if (!sessao) {
    return NextResponse.json({ erro: "Entre na sua conta para acessar as escalas." }, { status: 401 });
  }

  const usuario = await prisma.usuario.findFirst({
    where: { id: sessao.usuarioId, empresaId: sessao.empresaId, papel: "GESTOR" },
    select: { empresaId: true, empresa: { select: { fuso: true } } },
  });
  if (!usuario?.empresaId || !usuario.empresa) {
    return NextResponse.json({ erro: "A sessão não corresponde a uma conta ativa." }, { status: 401 });
  }

  const parametros = Object.fromEntries(new URL(request.url).searchParams.entries());
  const consulta = consultaEscalasSchema.safeParse(parametros);
  if (!consulta.success) {
    return NextResponse.json({ erro: "Os filtros de consulta são inválidos." }, { status: 400 });
  }

  const hoje = dataNoFuso(usuario.empresa.fuso);
  const hojeDate = new Date(`${hoje}T00:00:00.000Z`);
  const where: Prisma.EscalaWhereInput = { empresaId: usuario.empresaId };
  const { ano, mes, visao, funcionarioId, funcao } = consulta.data;

  if (ano !== undefined && mes !== undefined) {
    where.mes = mes;
    where.ano = ano;
  } else if (ano !== undefined) {
    where.ano = ano;
  }

  if (visao === "PASSADAS") where.dataFinal = { lt: hojeDate };
  if (visao === "ATUAIS") {
    where.dataInicial = { lte: hojeDate };
    where.dataFinal = { gte: hojeDate };
  }
  if (visao === "FUTURAS") where.dataInicial = { gt: hojeDate };

  const filtroItens: Prisma.EscalaItemWhereInput = {};
  if (funcionarioId) filtroItens.funcionarioId = funcionarioId;
  if (funcao) filtroItens.funcaoFuncionario = { contains: funcao, mode: "insensitive" };

  if (funcionarioId || funcao) {
    where.itens = { some: filtroItens };
  }

  const skip = (consulta.data.pagina - 1) * consulta.data.porPagina;
  const [total, escalas] = await prisma.$transaction([
    prisma.escala.count({ where }),
    prisma.escala.findMany({
      where,
      orderBy: [{ ano: "desc" }, { mes: "desc" }, { versao: "desc" }],
      skip,
      take: consulta.data.porPagina,
      include: {
        itens: {
          where: funcionarioId || funcao ? filtroItens : undefined,
          orderBy: [{ data: "asc" }, { nomeFuncionario: "asc" }],
        },
      },
    }),
  ]);

  return NextResponse.json({
    hoje,
    pagina: consulta.data.pagina,
    porPagina: consulta.data.porPagina,
    total,
    totalPaginas: Math.ceil(total / consulta.data.porPagina),
    escalas: escalas.map((escala) => {
      const dataInicial = escala.dataInicial.toISOString().slice(0, 10);
      const dataFinal = escala.dataFinal.toISOString().slice(0, 10);
      return {
        id: escala.id,
        mes: escala.mes,
        ano: escala.ano,
        dataInicial,
        dataFinal,
        modelo: escala.modelo,
        regraAplicada: escala.regraAplicada,
        versao: escala.versao,
        criadaEm: escala.criadaEm.toISOString(),
        situacao: classificarEscala(dataInicial, dataFinal, hoje),
        itens: escala.itens.map((item) => ({
          id: item.id,
          funcionarioId: item.funcionarioId,
          nomeFuncionario: item.nomeFuncionario,
          funcaoFuncionario: item.funcaoFuncionario,
          data: item.data.toISOString().slice(0, 10),
          tipo: item.tipo,
          entrada: item.entrada,
          saida: item.saida,
          intervalo: item.intervalo,
          minutos: item.minutos,
        })),
      };
    }),
  });
}
