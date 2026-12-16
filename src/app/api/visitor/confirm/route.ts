import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { gerarEscala } from "@/domain/geradorEscala";
import type { FuncionarioEscala } from "@/domain/geradorEscala";
import { geracaoVisitanteSchema } from "@/domain/cadastro";
import { cotaFreeAposCadastro, cotaVisitante } from "@/domain/cotas";
import { prisma } from "@/lib/prisma";
import { lerJsonLimitado } from "@/lib/request";
import { lerSessao } from "@/lib/sessao";
import { obterPadraoFolgasAnterior } from "@/lib/padraoEscala";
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
      id: funcionario.id ?? `visitante-${indice}`,
        ...funcionario,
      }));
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

  if (resultado.requerAjuste) {
    return definirCookieVisitante(
      NextResponse.json({
        erro: "A escala ainda tem déficit de capacidade ou cobertura mínima. Escolha uma sugestão e gere uma nova prévia.",
        cobertura: resultado.cobertura,
        sugestoes: resultado.sugestoes,
        demandaSemanalHoras: resultado.demandaSemanalHoras,
        capacidadeSemanalHoras: resultado.capacidadeSemanalHoras,
        deficitSemanalHoras: resultado.deficitSemanalHoras,
        deficitSemanalPessoas: resultado.deficitSemanalPessoas,
      }, { status: 422 }),
      identidade,
    );
  }

  const agora = new Date();
  const dataLimite = new Date(agora.getTime() - 365 * 24 * 60 * 60 * 1000);
  const consumo = await prisma.$transaction(async (transacao) => {
    if (contaAtiva) {
      await transacao.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtext(${contaAtiva.empresaId})::bigint)`;
      const contaAtual = await transacao.usuario.findFirst({
        where: {
          id: contaAtiva.id,
          empresaId: contaAtiva.empresaId,
          papel: "GESTOR",
        },
      });

      if (!contaAtual) {
        return { permitido: false as const, motivo: "A conta não está mais ativa.", exigeCadastro: false };
      }

      const totalGeracoes = await transacao.usoGeracao.count({
        where: { empresaId: contaAtiva.empresaId, data: { gte: dataLimite } },
      });
      const cota = cotaFreeAposCadastro(totalGeracoes, contaAtual.bonusGeracaoUsado);
      if (!cota.permitido) {
        return { permitido: false as const, motivo: cota.motivo, exigeCadastro: false };
      }

      await transacao.empresa.update({
        where: { id: contaAtiva.empresaId },
        data: {
          diasAbertos: entrada.data.operacao.diasAbertos as Prisma.InputJsonValue,
          horariosFuncionamento: entrada.data.operacao.horariosPorDia as Prisma.InputJsonValue,
          coberturaPorDia: entrada.data.operacao.coberturaPorDia as Prisma.InputJsonValue | undefined,
          fluxoPorDia: entrada.data.operacao.fluxoPorDia as Prisma.InputJsonValue,
          fluxoPorSemana: entrada.data.operacao.fluxoPorSemana as Prisma.InputJsonValue,
          fluxoPorMes: entrada.data.operacao.fluxoPorMes as Prisma.InputJsonValue,
        },
      });

      if (totalGeracoes >= 3 && !contaAtual.bonusGeracaoUsado) {
        await transacao.usuario.update({
          where: { id: contaAtual.id },
          data: { bonusGeracaoUsado: true },
        });
      }

      const ultimaEscala = await transacao.escala.findFirst({
        where: {
          empresaId: contaAtiva.empresaId,
          mes: entrada.data.preferencias.mes,
          ano: entrada.data.preferencias.ano,
        },
        orderBy: { versao: "desc" },
        select: { versao: true },
      });
      const versao = (ultimaEscala?.versao ?? 0) + 1;
      const mes = String(entrada.data.preferencias.mes).padStart(2, "0");
      const dataInicial = new Date(`${entrada.data.preferencias.ano}-${mes}-01T00:00:00.000Z`);
      const dataFinal = new Date(Date.UTC(
        entrada.data.preferencias.ano,
        entrada.data.preferencias.mes,
        0,
      ));
      const escala = await transacao.escala.create({
        data: {
          empresaId: contaAtiva.empresaId,
          mes: entrada.data.preferencias.mes,
          ano: entrada.data.preferencias.ano,
          dataInicial,
          dataFinal,
          modelo: entrada.data.preferencias.modelo,
          regraAplicada: JSON.stringify({
            preferencias: entrada.data.preferencias,
            operacao: entrada.data.operacao,
          }),
          versao,
        },
      });

      const idsFuncionarios = new Map(
        contaAtiva.empresa.funcionarios.map((funcionario) => [funcionario.id, funcionario.id]),
      );
      let novosFuncionariosSimulados = 0;
      for (const funcionario of resultado.funcionariosSimulados) {
        if (idsFuncionarios.has(funcionario.id)) continue;
        const criado = await transacao.funcionario.create({
          data: {
            empresaId: contaAtiva.empresaId,
            nome: funcionario.nome,
            cargaHorariaSemanal: funcionario.cargaHorariaSemanal,
            funcao: funcionario.funcao,
            idade: funcionario.idade,
            contato: null,
            tempoEmpresaMeses: null,
            senioridade: funcionario.senioridade,
            tipoVinculo: funcionario.tipoVinculo ?? "CONTRATACAO_SIMULADA",
          },
        });
        idsFuncionarios.set(funcionario.id, criado.id);
        novosFuncionariosSimulados += 1;
      }

      if (novosFuncionariosSimulados > 0) {
        await transacao.empresa.update({
          where: { id: contaAtiva.empresaId },
          data: { quantidadeFuncionarios: { increment: novosFuncionariosSimulados } },
        });
      }

      await transacao.escalaItem.createMany({
        data: resultado.itens.map((item) => ({
          escalaId: escala.id,
          funcionarioId: idsFuncionarios.get(item.funcionarioId) ?? item.funcionarioId,
          nomeFuncionario: item.nomeFuncionario,
          funcaoFuncionario: item.funcaoFuncionario,
          data: new Date(`${item.data}T00:00:00.000Z`),
          tipo: item.tipo,
          tipoVinculoFuncionario: item.tipoVinculoFuncionario,
          entrada: item.entrada,
          saida: item.saida,
          intervalo: item.intervalo,
          minutos: item.minutos,
        })),
      });

      await transacao.usoGeracao.create({
        data: { empresaId: contaAtiva.empresaId, data: agora, escalaId: escala.id },
      });
      return {
        permitido: true as const,
        restantes: cota.restantes - 1,
        registrado: true,
        escalaId: escala.id,
      };
    }

    await transacao.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtext(${identidade.hash})::bigint)`;
    const totalGeracoes = await transacao.usoGeracao.count({
      where: { visitanteHash: identidade.hash, data: { gte: dataLimite } },
    });
    const cota = cotaVisitante(totalGeracoes);
    if (!cota.permitido) {
      return { permitido: false as const, motivo: cota.motivo, exigeCadastro: true };
    }

    await transacao.usoGeracao.create({
      data: { visitanteHash: identidade.hash, data: agora },
    });
    return { permitido: true as const, restantes: cota.restantes - 1, registrado: false };
  });

  if (!consumo.permitido) {
    return definirCookieVisitante(
      NextResponse.json({
        erro: consumo.motivo,
        cadastroNecessario: consumo.exigeCadastro,
        remaining: 0,
      }, { status: 429 }),
      identidade,
    );
  }

  return definirCookieVisitante(
    NextResponse.json({
      ok: true,
      remaining: consumo.restantes,
      escalaId: consumo.registrado ? consumo.escalaId : null,
      mensagem: consumo.registrado
        ? "Geração confirmada e escala salva. Ela está disponível no calendário da sua conta."
        : "Geração confirmada. Visitantes não podem salvar escalas nem acessar histórico.",
    }),
    identidade,
  );
}
