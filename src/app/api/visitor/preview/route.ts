import { NextRequest, NextResponse } from "next/server";
import { gerarEscala } from "@/domain/geradorEscala";
import type { FuncionarioEscala } from "@/domain/geradorEscala";
import { geracaoVisitanteSchema } from "@/domain/cadastro";
import { cotaFreeAposCadastro, cotaVisitante } from "@/domain/cotas";
import { prisma } from "@/lib/prisma";
import { lerJsonLimitado } from "@/lib/request";
import { lerSessao } from "@/lib/sessao";
import { obterPadraoFolgasAnterior, temEscalaAnterior } from "@/lib/padraoEscala";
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

  const entrada = geracaoVisitanteSchema.safeParse(corpo.valor);
  if (!entrada.success) {
    return NextResponse.json({
      erro: "Confira os dados da empresa, os funcionários e as preferências informadas.",
      detalhes: entrada.error.issues.map((problema) => ({
        campo: problema.path.join("."),
        mensagem: problema.message,
      })),
    }, { status: 400 });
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

  const sessao = lerSessao(request);
  const conta = sessao
    ? await prisma.usuario.findFirst({
        where: {
          id: sessao.usuarioId,
          empresaId: sessao.empresaId,
          papel: "GESTOR",
        },
        include: {
          empresa: {
            include: { funcionarios: { where: { ativo: true } } },
          },
        },
      })
    : null;
  const contaAtiva = conta?.empresaId && conta.empresa
    ? { ...conta, empresaId: conta.empresaId, empresa: conta.empresa }
    : null;

  if (sessao && !contaAtiva) {
    return definirCookieVisitante(
      NextResponse.json({ erro: "A sessão não corresponde a uma conta ativa." }, { status: 401 }),
      identidade,
    );
  }

  const funcionarios: FuncionarioEscala[] = contaAtiva
    ? contaAtiva.empresa.funcionarios.map((funcionario) => ({
        id: funcionario.id,
        nome: funcionario.nome ?? `Funcionário ${funcionario.id.slice(0, 6)}`,
        funcao: funcionario.funcao,
        idade: funcionario.idade,
        cargaHorariaSemanal: funcionario.cargaHorariaSemanal,
        senioridade: funcionario.senioridade,
        tipoVinculo: funcionario.tipoVinculo,
      }))
    : entrada.data.funcionarios.map((funcionario, indice) => ({
        id: `visitante-${indice}`,
        ...funcionario,
      }));
  const dataLimite = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const totalGeracoes = contaAtiva
    ? await prisma.usoGeracao.count({
        where: { empresaId: contaAtiva.empresaId, data: { gte: dataLimite } },
      })
    : await prisma.usoGeracao.count({
        where: { visitanteHash: identidade.hash, data: { gte: dataLimite } },
      });
  const cota = contaAtiva
    ? cotaFreeAposCadastro(totalGeracoes, contaAtiva.bonusGeracaoUsado)
    : cotaVisitante(totalGeracoes);

  if (!cota.permitido) {
    return definirCookieVisitante(
      NextResponse.json({
        erro: cota.motivo,
        cadastroNecessario: !contaAtiva,
        remaining: 0,
      }, { status: 429 }),
      identidade,
    );
  }

  const escalaAnteriorDisponivel = contaAtiva
    ? await temEscalaAnterior(
        contaAtiva.empresaId,
        entrada.data.preferencias.ano,
        entrada.data.preferencias.mes,
      )
    : false;
  const padraoFolgasAnterior =
    contaAtiva && entrada.data.preferencias.manterPadraoAnterior
      ? await obterPadraoFolgasAnterior(
          contaAtiva.empresaId,
          entrada.data.preferencias.ano,
          entrada.data.preferencias.mes,
        )
      : undefined;
  const resultado = gerarEscala(
    funcionarios,
    { ...entrada.data.preferencias, padraoFolgasAnterior: padraoFolgasAnterior ?? undefined },
    entrada.data.operacao,
  );

  if (!resultado.valido) {
    return definirCookieVisitante(
      NextResponse.json({ erro: resultado.motivo }, { status: 422 }),
      identidade,
    );
  }

  return definirCookieVisitante(
    NextResponse.json({
      ok: true,
      restanteAposConfirmacao: cota.restantes - 1,
      escalaAnteriorDisponivel,
      resultado,
    }),
    identidade,
  );
}
