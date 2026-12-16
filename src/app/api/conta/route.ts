import { hash } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { Prisma, PapelUsuario, TipoLicenca } from "@/generated/prisma/client";
import { cadastroContaSchema } from "@/domain/cadastro";
import { lerJsonLimitado } from "@/lib/request";
import { prisma } from "@/lib/prisma";
import { definirCookieSessao } from "@/lib/sessao";
import {
  definirCookieVisitante,
  identidadeVisitante,
  limitarRequisicoesVisitante,
} from "@/lib/visitante";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const corpo = await lerJsonLimitado(request, 2_100_000);
  if (!corpo.valido) {
    return NextResponse.json({ erro: corpo.mensagem }, { status: corpo.status });
  }

  const entrada = cadastroContaSchema.safeParse(corpo.valor);
  if (!entrada.success) {
    return NextResponse.json({
      erro: "Confira o e-mail, a senha, os dados da empresa e os funcionários.",
      detalhes: entrada.error.issues.map((problema) => ({
        campo: problema.path.join("."),
        mensagem: problema.message,
      })),
    }, { status: 400 });
  }

  const identidade = identidadeVisitante(request);
  if (!(await limitarRequisicoesVisitante(identidade))) {
    return definirCookieVisitante(
      NextResponse.json({ erro: "Limite de requisições atingido. Aguarde um minuto e tente novamente." }, {
        status: 429,
        headers: { "Retry-After": "60" },
      }),
      identidade,
    );
  }

  try {
    const senhaHash = await hash(entrada.data.senha, 12);
    const resultado = await prisma.$transaction(async (transacao) => {
      const empresa = await transacao.empresa.create({
        data: {
          ...entrada.data.empresa,
          diasAbertos: entrada.data.operacao.diasAbertos as Prisma.InputJsonValue,
          horariosFuncionamento: entrada.data.operacao.horariosPorDia as Prisma.InputJsonValue,
          coberturaPorDia: entrada.data.operacao.coberturaPorDia as Prisma.InputJsonValue | undefined,
          fluxoPorDia: entrada.data.operacao.fluxoPorDia as Prisma.InputJsonValue,
          fluxoPorSemana: entrada.data.operacao.fluxoPorSemana as Prisma.InputJsonValue,
          fluxoPorMes: entrada.data.operacao.fluxoPorMes as Prisma.InputJsonValue,
        },
      });

      const usuario = await transacao.usuario.create({
        data: {
          email: entrada.data.email,
          senhaHash,
          papel: PapelUsuario.GESTOR,
          empresaId: empresa.id,
        },
      });

      await transacao.funcionario.createMany({
        data: entrada.data.funcionarios.map((funcionario) => ({
          nome: funcionario.nome,
          cargaHorariaSemanal: funcionario.cargaHorariaSemanal,
          funcao: funcionario.funcao,
          idade: funcionario.idade,
          contato: funcionario.contato,
          tempoEmpresaMeses: funcionario.tempoEmpresaMeses,
          senioridade: funcionario.senioridade,
          empresaId: empresa.id,
        })),
      });

      await transacao.licenca.create({
        data: {
          empresaId: empresa.id,
          tipo: TipoLicenca.FREE,
          inicio: new Date(),
          fim: new Date("9999-12-31T23:59:59.999Z"),
          ativa: true,
        },
      });

      const dataLimite = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
      await transacao.usoGeracao.updateMany({
        where: {
          visitanteHash: identidade.hash,
          empresaId: null,
          data: { gte: dataLimite },
        },
        data: { empresaId: empresa.id },
      });

      return { empresa, usuario };
    });

    return definirCookieSessao(
      definirCookieVisitante(
        NextResponse.json({
          ok: true,
          mensagem: "Cadastro criado. A empresa e os funcionários foram salvos; o bônus de geração fica disponível conforme a cota FREE.",
        }),
        identidade,
      ),
      resultado.usuario.id,
      resultado.empresa.id,
    );
  } catch (erro: unknown) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      return definirCookieVisitante(
        NextResponse.json({ erro: "Já existe uma conta cadastrada com esse e-mail." }, { status: 409 }),
        identidade,
      );
    }
    throw erro;
  }
}
