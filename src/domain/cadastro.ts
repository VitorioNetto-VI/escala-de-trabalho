import { parse } from "csv-parse/sync";
import { z } from "zod";
import { diasDaSemana, operacaoSchema } from "./operacao";

const senioridadeSchema = z.enum(["JUNIOR", "PLENO", "SENIOR"]);

export const funcionarioCadastroSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(160),
  cargaHorariaSemanal: z.number().finite().gt(0).max(168),
  funcao: z.string().trim().min(1, "Informe a função.").max(160),
  idade: z.number().int().min(0).max(120),
  contato: z.string().trim().min(1, "Informe o contato.").max(200),
  tempoEmpresaMeses: z.number().int().min(0).max(1200),
  senioridade: senioridadeSchema,
});

export type FuncionarioCadastro = z.infer<typeof funcionarioCadastroSchema>;

export const funcionarioEscalaEntradaSchema = z.object({
  id: z.string().min(1).optional(),
  nome: z.string().trim().min(1, "Informe o nome.").max(160),
  cargaHorariaSemanal: z.number().finite().gt(0).max(168),
  funcao: z.string().trim().min(1).max(160).nullable(),
  idade: z.number().int().min(0).max(120).nullable(),
  contato: z.string().trim().max(200).nullable(),
  tempoEmpresaMeses: z.number().int().min(0).max(1200).nullable(),
  senioridade: senioridadeSchema.nullable(),
  tipoVinculo: z.enum(["EFETIVO", "CONTRATACAO_SIMULADA", "FREELANCER_SIMULADO"]).optional(),
  simulado: z.boolean().default(false),
  tipoSimulacao: z.enum(["CONTRATACAO", "FREELANCER"]).nullable().optional(),
});

export type FuncionarioEscalaEntrada = z.infer<typeof funcionarioEscalaEntradaSchema>;

export const empresaCadastroSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome da empresa.").max(160),
  quantidadeFuncionarios: z.number().int().positive(),
  fluxoDiario: z.number().int().min(0),
  fluxoSemanal: z.number().int().min(0),
  fluxoMensal: z.number().int().min(0),
  fuso: z.string().min(1).refine((fuso) => {
    try {
      new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
      return true;
    } catch {
      return false;
    }
  }, "Informe um fuso horário válido."),
});

export const preferenciasCadastroSchema = z.object({
  mes: z.number().int().min(1).max(12),
  ano: z.number().int().min(2000).max(2200),
  modelo: z.enum(["5X2", "4X3", "6X1", "12X36"]),
  horarioEntrada: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  horasPorDia: z.number().finite().gt(0).max(24),
  acordoOuConvencao: z.boolean(),
  ajuste: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("NENHUM") }),
    z.object({
      tipo: z.enum(["CONTRATACAO", "FREELANCER"]),
      quantidade: z.number().int().min(1).max(100),
    }),
    z.object({ tipo: z.literal("FECHAR_DIA"), diaSemana: z.enum(diasDaSemana) }),
    z.object({ tipo: z.literal("ABRIR_DIA"), diaSemana: z.enum(diasDaSemana) }),
    z.object({
      tipo: z.literal("REDUZIR_COBERTURA"),
      diaSemana: z.enum(diasDaSemana),
      indiceFaixa: z.number().int().min(0).max(23),
      minimo: z.number().int().min(1).max(1000),
    }),
    z.object({
      tipo: z.literal("REDUZIR_HORARIO"),
      diaSemana: z.enum(diasDaSemana),
      fechamento: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    }),
  ]).default({ tipo: "NENHUM" }),
  ajustes: z.array(z.discriminatedUnion("tipo", [
    z.object({ tipo: z.enum(["CONTRATACAO", "FREELANCER"]), quantidade: z.number().int().min(1).max(100) }),
    z.object({ tipo: z.enum(["FECHAR_DIA", "ABRIR_DIA"]), diaSemana: z.enum(diasDaSemana) }),
    z.object({
      tipo: z.literal("REDUZIR_COBERTURA"),
      diaSemana: z.enum(diasDaSemana),
      indiceFaixa: z.number().int().min(0).max(23),
      minimo: z.number().int().min(1).max(1000),
    }),
    z.object({
      tipo: z.literal("REDUZIR_HORARIO"),
      diaSemana: z.enum(diasDaSemana),
      fechamento: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    }),
  ])).max(14).default([]),
  manterPadraoAnterior: z.boolean().default(false),
});

export const geracaoVisitanteSchema = z.object({
  empresa: empresaCadastroSchema,
  funcionarios: z.array(funcionarioEscalaEntradaSchema).min(1).max(1000),
  preferencias: preferenciasCadastroSchema,
  operacao: operacaoSchema,
}).superRefine((dados, contexto) => {
  if (dados.empresa.quantidadeFuncionarios !== dados.funcionarios.length) {
    contexto.addIssue({
      code: "custom",
      path: ["empresa", "quantidadeFuncionarios"],
      message: "A quantidade de funcionários deve corresponder aos funcionários informados.",
    });
  }
});

export type GeracaoVisitante = z.infer<typeof geracaoVisitanteSchema>;

export const cadastroContaSchema = z.object({
  email: z.email().trim().toLowerCase(),
  senha: z.string().min(12).max(128),
  empresa: empresaCadastroSchema,
  operacao: operacaoSchema,
  funcionarios: z.array(funcionarioEscalaEntradaSchema).min(1).max(1000),
}).superRefine((dados, contexto) => {
  if (dados.empresa.quantidadeFuncionarios !== dados.funcionarios.length) {
    contexto.addIssue({
      code: "custom",
      path: ["empresa", "quantidadeFuncionarios"],
      message: "A quantidade de funcionários deve corresponder aos funcionários informados.",
    });
  }
});

export type CadastroConta = z.infer<typeof cadastroContaSchema>;

export const csvVisitanteSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
});

export type ErroLinhaCsv = {
  linha: number;
  mensagem: string;
};

const cabecalhoCsv = [
  "nome",
  "carga_horaria_semanal",
  "funcao",
  "idade",
  "contato",
  "tempo_empresa_meses",
  "senioridade",
] as const;

function detectarDelimitador(texto: string): "," | ";" {
  const cabecalho = texto.split(/\r?\n/, 1)[0] ?? "";
  const virgulas = (cabecalho.match(/,/g) ?? []).length;
  const pontoEVirgulas = (cabecalho.match(/;/g) ?? []).length;
  return pontoEVirgulas > virgulas ? ";" : ",";
}

function normalizarSenioridade(valor: string): string {
  const normalizado = valor.trim().toLocaleUpperCase("pt-BR");
  if (normalizado === "SÊNIOR") {
    return "SENIOR";
  }
  return normalizado;
}

function numeroCsv(valor: string): number {
  return Number(valor.trim().replace(",", "."));
}

export function analisarCsvFuncionarios(csv: string): {
  funcionarios: FuncionarioCadastro[];
  erros: ErroLinhaCsv[];
} {
  let registros: string[][];

  try {
    registros = parse(csv, {
      bom: true,
      delimiter: detectarDelimitador(csv),
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (erro: unknown) {
    const linha =
      typeof erro === "object"
      && erro !== null
      && "lines" in erro
      && typeof erro.lines === "number"
        ? erro.lines
        : 1;
    return { funcionarios: [], erros: [{ linha, mensagem: "O CSV não pôde ser lido. Verifique as aspas e os delimitadores." }] };
  }

  if (registros.length === 0) {
    return { funcionarios: [], erros: [{ linha: 1, mensagem: "O arquivo está vazio." }] };
  }

  const cabecalho = registros[0].map((coluna) => coluna.trim().toLocaleLowerCase("pt-BR"));
  if (cabecalho.join(",") !== cabecalhoCsv.join(",")) {
    return {
      funcionarios: [],
      erros: [{
        linha: 1,
        mensagem: `Cabeçalho inválido. Use: ${cabecalhoCsv.join(",")}`,
      }],
    };
  }

  const funcionarios: FuncionarioCadastro[] = [];
  const erros: ErroLinhaCsv[] = [];

  for (let indice = 1; indice < registros.length; indice += 1) {
    const linha = indice + 1;
    const colunas = registros[indice];

    if (colunas.length !== cabecalhoCsv.length) {
      erros.push({ linha, mensagem: `Esperadas ${cabecalhoCsv.length} colunas; encontradas ${colunas.length}.` });
      continue;
    }

    const funcionario = funcionarioCadastroSchema.safeParse({
      nome: colunas[0],
      cargaHorariaSemanal: numeroCsv(colunas[1]),
      funcao: colunas[2],
      idade: numeroCsv(colunas[3]),
      contato: colunas[4],
      tempoEmpresaMeses: numeroCsv(colunas[5]),
      senioridade: normalizarSenioridade(colunas[6]),
    });

    if (!funcionario.success) {
      erros.push({
        linha,
        mensagem: funcionario.error.issues.map((problema) => problema.message).join(" "),
      });
      continue;
    }

    funcionarios.push(funcionario.data);
  }

  return { funcionarios, erros };
}
