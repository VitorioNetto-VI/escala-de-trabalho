import { diaSemanaDaData, indiceDiaSemana } from "@/domain/operacao";
import { prisma } from "@/lib/prisma";

function mesAnterior(ano: number, mes: number): { ano: number; mes: number } {
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}

export async function obterPadraoFolgasAnterior(
  empresaId: string,
  ano: number,
  mes: number,
): Promise<Record<string, number[]> | null> {
  const anterior = mesAnterior(ano, mes);
  const escala = await prisma.escala.findFirst({
    where: {
      empresaId,
      ano: anterior.ano,
      mes: anterior.mes,
    },
    orderBy: { versao: "desc" },
    select: { itens: { select: { funcionarioId: true, data: true, tipo: true } } },
  });

  if (!escala) return null;

  const domingosDeFolga = new Map<string, Date>();
  for (const item of escala.itens) {
    if (item.tipo !== "FOLGA" || diaSemanaDaData(item.data) !== "DOMINGO") continue;
    const atual = domingosDeFolga.get(item.funcionarioId);
    if (!atual || item.data > atual) {
      domingosDeFolga.set(item.funcionarioId, item.data);
    }
  }

  const padrao: Record<string, number[]> = {};
  for (const [funcionarioId, domingoFolga] of domingosDeFolga) {
    const dataInicioSemana = new Date(domingoFolga);
    dataInicioSemana.setUTCDate(dataInicioSemana.getUTCDate() - 6);
    const diasFolgaSemana = escala.itens
      .filter((item) =>
        item.funcionarioId === funcionarioId
        && item.tipo === "FOLGA"
        && item.data >= dataInicioSemana
        && item.data <= domingoFolga,
      )
      .map((item) => indiceDiaSemana(diaSemanaDaData(item.data)));
    padrao[funcionarioId] = [...new Set(diasFolgaSemana)];
  }

  return padrao;
}

export async function temEscalaAnterior(
  empresaId: string,
  ano: number,
  mes: number,
): Promise<boolean> {
  const anterior = mesAnterior(ano, mes);
  const escala = await prisma.escala.findFirst({
    where: { empresaId, ano: anterior.ano, mes: anterior.mes },
    select: { id: true },
  });
  return escala !== null;
}
