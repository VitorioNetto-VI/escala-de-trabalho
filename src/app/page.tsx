"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { z } from "zod";
import {
  geracaoVisitanteSchema,
  funcionarioEscalaEntradaSchema,
  funcionarioCadastroSchema,
  type FuncionarioEscalaEntrada,
} from "@/domain/cadastro";
import type { AjusteOperacional, ModeloEscala } from "@/domain/geradorEscala";
import {
  diasDaSemana,
  operacaoSchema,
  type FaixaCobertura,
  type DiaSemana,
  type NivelFluxo,
  type Operacao,
} from "@/domain/operacao";

const csvRespostaSchema = z.object({
  funcionarios: z.array(funcionarioCadastroSchema),
  erros: z.array(z.object({ linha: z.number(), mensagem: z.string() })),
});

const resultadoGeracaoSchema = z.object({
  itens: z.array(z.object({
    funcionarioId: z.string(),
    nomeFuncionario: z.string(),
    funcaoFuncionario: z.string(),
    data: z.string(),
    tipo: z.enum(["TRABALHO", "FOLGA"]),
    entrada: z.string().nullable(),
    saida: z.string().nullable(),
    intervalo: z.number().nullable(),
    minutos: z.number(),
    tipoVinculoFuncionario: z.enum(["EFETIVO", "CONTRATACAO_SIMULADA", "FREELANCER_SIMULADO"]),
  })),
  resumo: z.string(),
  avisos: z.array(z.string()),
  modeloRecomendado: z.enum(["5X2"]).nullable(),
  cobertura: z.array(z.object({
    diaSemana: z.enum(diasDaSemana),
    data: z.string(),
    inicio: z.string(),
    fim: z.string(),
    escalados: z.number(),
    minimo: z.number(),
    faltam: z.number(),
  })),
  demandaSemanalHoras: z.number(),
  capacidadeSemanalHoras: z.number(),
  deficitSemanalHoras: z.number(),
  deficitSemanalPessoas: z.number(),
  sugestoes: z.array(z.discriminatedUnion("tipo", [
    z.object({
      tipo: z.enum(["CONTRATACAO", "FREELANCER"]),
      quantidade: z.number(),
      descricao: z.string(),
    }),
    z.object({
      tipo: z.enum(["FECHAR_DIA", "ABRIR_DIA"]),
      diaSemana: z.enum(diasDaSemana),
      fluxo: z.string(),
      descricao: z.string(),
    }),
    z.object({
      tipo: z.literal("REDUZIR_COBERTURA"),
      diaSemana: z.enum(diasDaSemana),
      indiceFaixa: z.number(),
      minimo: z.number(),
      descricao: z.string(),
    }),
    z.object({
      tipo: z.literal("REDUZIR_HORARIO"),
      diaSemana: z.enum(diasDaSemana),
      fechamento: z.string(),
      horasReduzidas: z.number(),
      descricao: z.string(),
    }),
  ])),
  requerAjuste: z.boolean(),
  funcionariosSimulados: z.array(funcionarioEscalaEntradaSchema),
});

const previewRespostaSchema = z.object({
  ok: z.literal(true),
  restanteAposConfirmacao: z.number(),
  escalaAnteriorDisponivel: z.boolean(),
  resultado: resultadoGeracaoSchema,
});

const erroRespostaSchema = z.object({
  erro: z.string(),
  cadastroNecessario: z.boolean().optional(),
  detalhes: z.array(z.object({ campo: z.string(), mensagem: z.string() })).optional(),
});

const confirmacaoRespostaSchema = z.object({
  ok: z.literal(true),
  remaining: z.number(),
  mensagem: z.string(),
  escalaId: z.string().nullable(),
});

const sessaoRespostaSchema = z.object({
  autenticado: z.literal(true),
  usuario: z.object({ id: z.string(), email: z.string() }),
  empresa: z.object({
    id: z.string(),
    nome: z.string(),
    quantidadeFuncionarios: z.number(),
    fluxoDiario: z.number(),
    fluxoSemanal: z.number(),
    fluxoMensal: z.number(),
    fuso: z.string(),
    diasAbertos: z.unknown().nullable(),
    horariosFuncionamento: z.unknown().nullable(),
    coberturaPorDia: z.unknown().nullable(),
    fluxoPorDia: z.unknown().nullable(),
    fluxoPorSemana: z.unknown().nullable(),
    fluxoPorMes: z.unknown().nullable(),
  }),
  funcionarios: z.array(funcionarioEscalaEntradaSchema.extend({ id: z.string() })),
});

const contaCriadaSchema = z.object({
  ok: z.literal(true),
  mensagem: z.string(),
});

const nomesDias: Record<DiaSemana, string> = {
  SEGUNDA: "Segunda",
  TERCA: "Terça",
  QUARTA: "Quarta",
  QUINTA: "Quinta",
  SEXTA: "Sexta",
  SABADO: "Sábado",
  DOMINGO: "Domingo",
};
const niveisFluxo: { valor: NivelFluxo; rotulo: string }[] = [
  { valor: "NAO_INFORMADO", rotulo: "Não informado" },
  { valor: "BAIXO", rotulo: "Baixo" },
  { valor: "MEDIO", rotulo: "Médio" },
  { valor: "ALTO", rotulo: "Alto" },
];
const nomesMeses = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const defaultHorario = { abertura: "08:00", fechamento: "17:00" };
const horariosPossiveis = Array.from({ length: 48 }, (_, indice) =>
  `${String(Math.floor(indice / 2)).padStart(2, "0")}:${indice % 2 === 0 ? "00" : "30"}`,
);
const defaultHorariosPorDia = Object.fromEntries(
  diasDaSemana.map((dia) => [dia, defaultHorario]),
) as Record<DiaSemana, { abertura: string; fechamento: string }>;
const defaultFluxoPorDia = Object.fromEntries(
  diasDaSemana.map((dia) => [dia, "NAO_INFORMADO"]),
) as Record<DiaSemana, NivelFluxo>;
const defaultCoberturaPorDia = diasDaSemana.reduce(
  (atual, dia) => ({ ...atual, [dia]: [] }),
  {} as Record<DiaSemana, { inicio: string; fim: string; minimo: string }[]>,
);
const modelos: { valor: ModeloEscala; rotulo: string }[] = [
  { valor: "5X2", rotulo: "5x2 — recomendado" },
  { valor: "4X3", rotulo: "4x3" },
  { valor: "6X1", rotulo: "6x1 — opção escolhida pelo gestor" },
  { valor: "12X36", rotulo: "12x36 — regime especial" },
];

type DadosEmpresa = {
  nome: string;
  fluxoDiario: string;
  fluxoSemanal: string;
  fluxoMensal: string;
  fuso: string;
};

type RascunhoFuncionario = {
  nome: string;
  cargaHorariaSemanal: string;
  funcao: string;
  idade: string;
  contato: string;
  tempoEmpresaMeses: string;
  senioridade: "JUNIOR" | "PLENO" | "SENIOR";
};

type AjusteSelecionado = Exclude<AjusteOperacional, { tipo: "NENHUM" }>;

function erroDeResposta(valor: unknown, fallback: string): string {
  const resultado = erroRespostaSchema.safeParse(valor);
  return resultado.success ? resultado.data.erro : fallback;
}

function rotuloSenioridade(senioridade: FuncionarioEscalaEntrada["senioridade"]): string {
  if (!senioridade) return "Não informada";
  if (senioridade === "JUNIOR") return "Júnior";
  if (senioridade === "PLENO") return "Pleno";
  return "Sênior";
}

export default function Home() {
  const agora = new Date();
  const [empresa, setEmpresa] = useState<DadosEmpresa>({
    nome: "",
    fluxoDiario: "0",
    fluxoSemanal: "0",
    fluxoMensal: "0",
    fuso: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const [rascunho, setRascunho] = useState<RascunhoFuncionario>({
    nome: "",
    cargaHorariaSemanal: "40",
    funcao: "",
    idade: "18",
    contato: "",
    tempoEmpresaMeses: "0",
    senioridade: "JUNIOR",
  });
  const [funcionarios, setFuncionarios] = useState<FuncionarioEscalaEntrada[]>([]);
  const [modoFuncionario, setModoFuncionario] = useState<"INDIVIDUAL" | "QUANTIDADE">("INDIVIDUAL");
  const [quantidadeGenerica, setQuantidadeGenerica] = useState("1");
  const [cargaHorariaGenerica, setCargaHorariaGenerica] = useState("40");
  const [diasAbertos, setDiasAbertos] = useState<DiaSemana[]>([]);
  const [modoHorario, setModoHorario] = useState<"GERAL" | "POR_DIA">("GERAL");
  const [horarioGeral, setHorarioGeral] = useState(defaultHorario);
  const [horariosPorDia, setHorariosPorDia] = useState(defaultHorariosPorDia);
  const [coberturaPorDia, setCoberturaPorDia] = useState(defaultCoberturaPorDia);
  const [fluxoPorDia, setFluxoPorDia] = useState(defaultFluxoPorDia);
  const [fluxoPorSemana, setFluxoPorSemana] = useState<NivelFluxo[]>(Array(6).fill("NAO_INFORMADO"));
  const [fluxoPorMes, setFluxoPorMes] = useState<NivelFluxo[]>(Array(12).fill("NAO_INFORMADO"));
  const [mesAno, setMesAno] = useState(`${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`);
  const [modelo, setModelo] = useState<ModeloEscala>("5X2");
  const [horarioEntrada, setHorarioEntrada] = useState("08:00");
  const [horasPorDia, setHorasPorDia] = useState("8");
  const [acordo, setAcordo] = useState(false);
  const [erro, setErro] = useState("");
  const [erroCadastro, setErroCadastro] = useState(false);
  const [emailCadastro, setEmailCadastro] = useState("");
  const [senhaCadastro, setSenhaCadastro] = useState("");
  const [csvErros, setCsvErros] = useState<{ linha: number; mensagem: string }[]>([]);
  const [csvFuncionarios, setCsvFuncionarios] = useState<z.infer<typeof funcionarioCadastroSchema>[]>([]);
  const [carregandoCsv, setCarregandoCsv] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [resultado, setResultado] = useState<z.infer<typeof resultadoGeracaoSchema> | null>(null);
  const [confirmada, setConfirmada] = useState(false);
  const [geracoesRestantes, setGeracoesRestantes] = useState<number | null>(null);
  const [escalaSalva, setEscalaSalva] = useState(false);
  const [usuarioAutenticado, setUsuarioAutenticado] = useState(false);
  const [escalaAnteriorDisponivel, setEscalaAnteriorDisponivel] = useState(false);
  const [manterPadraoAnterior, setManterPadraoAnterior] = useState(false);
  const [ajustes, setAjustes] = useState<AjusteSelecionado[]>([]);
  const [paginaItens, setPaginaItens] = useState(0);

  function operacaoAtual(): Operacao {
    const horarios = Object.fromEntries(diasDaSemana.map((dia) => [
      dia,
      modoHorario === "GERAL" ? horarioGeral : horariosPorDia[dia],
    ])) as Operacao["horariosPorDia"];
    const cobertura = Object.fromEntries(diasDaSemana.map((dia) => [
      dia,
      coberturaPorDia[dia].flatMap((faixa) => {
        const minimo = Number(faixa.minimo);
        return faixa.minimo.trim() && Number.isInteger(minimo) && minimo > 0
          ? [{ inicio: faixa.inicio, fim: faixa.fim, minimo }]
          : [];
      }).sort((a, b) => a.inicio.localeCompare(b.inicio)),
    ])) as Record<DiaSemana, FaixaCobertura[]>;

    return operacaoSchema.parse({
      diasAbertos,
      horariosPorDia: horarios,
      coberturaPorDia: cobertura,
      fluxoPorDia,
      fluxoPorSemana,
      fluxoPorMes,
    });
  }

  function ajusteDaSugestao(sugestao: z.infer<typeof resultadoGeracaoSchema>["sugestoes"][number]): AjusteSelecionado {
    if ("quantidade" in sugestao) {
      return { tipo: sugestao.tipo, quantidade: sugestao.quantidade };
    }
    if ("fluxo" in sugestao) {
      return { tipo: sugestao.tipo, diaSemana: sugestao.diaSemana };
    }
    if (sugestao.tipo === "REDUZIR_COBERTURA") {
      return {
        tipo: sugestao.tipo,
        diaSemana: sugestao.diaSemana,
        indiceFaixa: sugestao.indiceFaixa,
        minimo: sugestao.minimo,
      };
    }
    return {
      tipo: sugestao.tipo,
      diaSemana: sugestao.diaSemana,
      fechamento: sugestao.fechamento,
    };
  }

  function selecionarSugestao(sugestao: z.infer<typeof resultadoGeracaoSchema>["sugestoes"][number]): void {
    const novoAjuste = ajusteDaSugestao(sugestao);
    const jaSelecionado = ajustes.some((ajusteAtual) => JSON.stringify(ajusteAtual) === JSON.stringify(novoAjuste));
    const atualizados = jaSelecionado
      ? ajustes.filter((ajusteAtual) => JSON.stringify(ajusteAtual) !== JSON.stringify(novoAjuste))
      : [...ajustes, novoAjuste];
    setAjustes(atualizados);
    void gerarPrevia(atualizados);
  }

  function sugestaoSelecionada(sugestao: z.infer<typeof resultadoGeracaoSchema>["sugestoes"][number]): boolean {
    const ajuste = ajusteDaSugestao(sugestao);
    return ajustes.some((ajusteAtual) => JSON.stringify(ajusteAtual) === JSON.stringify(ajuste));
  }

  useEffect(() => {
    let ativo = true;
    async function carregarConta(): Promise<void> {
      try {
        const resposta = await fetch("/api/sessao");
        const corpo: unknown = await resposta.json();
        const dados = sessaoRespostaSchema.safeParse(corpo);
        if (!ativo || !dados.success) return;

        setUsuarioAutenticado(true);
        setEmpresa({
          nome: dados.data.empresa.nome,
          fluxoDiario: String(dados.data.empresa.fluxoDiario),
          fluxoSemanal: String(dados.data.empresa.fluxoSemanal),
          fluxoMensal: String(dados.data.empresa.fluxoMensal),
          fuso: dados.data.empresa.fuso,
        });
        setFuncionarios(dados.data.funcionarios);
        const operacao = operacaoSchema.safeParse({
          diasAbertos: dados.data.empresa.diasAbertos,
          horariosPorDia: dados.data.empresa.horariosFuncionamento,
          coberturaPorDia: dados.data.empresa.coberturaPorDia ?? undefined,
          fluxoPorDia: dados.data.empresa.fluxoPorDia,
          fluxoPorSemana: dados.data.empresa.fluxoPorSemana,
          fluxoPorMes: dados.data.empresa.fluxoPorMes,
        });
        if (operacao.success) {
          setDiasAbertos(operacao.data.diasAbertos);
          setHorariosPorDia(operacao.data.horariosPorDia);
          setCoberturaPorDia(Object.fromEntries(diasDaSemana.map((dia) => [
            dia,
            (operacao.data.coberturaPorDia?.[dia] ?? []).map((faixa) => ({
              ...faixa,
              minimo: String(faixa.minimo),
            })),
          ])) as typeof coberturaPorDia);
          setFluxoPorDia(operacao.data.fluxoPorDia);
          setFluxoPorSemana(operacao.data.fluxoPorSemana);
          setFluxoPorMes(operacao.data.fluxoPorMes);
          setModoHorario("POR_DIA");
        }
      } catch {
        if (ativo) setUsuarioAutenticado(false);
      }
    }

    void carregarConta();
    return () => { ativo = false; };
  }, []);

  function adicionarFuncionario(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault();
    setErro("");

    const validacao = funcionarioCadastroSchema.safeParse({
      nome: rascunho.nome,
      cargaHorariaSemanal: Number(rascunho.cargaHorariaSemanal),
      funcao: rascunho.funcao,
      idade: Number(rascunho.idade),
      contato: rascunho.contato,
      tempoEmpresaMeses: Number(rascunho.tempoEmpresaMeses),
      senioridade: rascunho.senioridade,
    });

    if (!validacao.success) {
      setErro(validacao.error.issues.map((problema) => problema.message).join(" "));
      return;
    }

    setFuncionarios((atuais) => [...atuais, { ...validacao.data, simulado: false }]);
    setModoFuncionario("INDIVIDUAL");
    setRascunho((atual) => ({ ...atual, nome: "", funcao: "", contato: "" }));
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);
  }

  function aplicarQuantidadeGenerica(): void {
    const quantidade = Number(quantidadeGenerica);
    const carga = Number(cargaHorariaGenerica);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 1000) {
      setErro("Informe uma quantidade entre 1 e 1000 funcionários.");
      return;
    }

    if (!Number.isFinite(carga) || carga <= 0 || carga > 168) {
      setErro("Informe uma carga horária semanal válida.");
      return;
    }

    setErro("");
    setModoFuncionario("QUANTIDADE");
    setFuncionarios(Array.from({ length: quantidade }, (_, indice) => ({
      nome: `Funcionário ${indice + 1}`,
      cargaHorariaSemanal: carga,
      funcao: null,
      idade: null,
      contato: null,
      tempoEmpresaMeses: null,
      senioridade: null,
      tipoVinculo: "EFETIVO" as const,
      simulado: false,
    })));
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);
  }

  async function importarCsv(evento: FormEvent<HTMLInputElement>): Promise<void> {
    const arquivo = evento.currentTarget.files?.[0];
    evento.currentTarget.value = "";
    if (!arquivo) return;

    setErro("");
    setCsvErros([]);
    setCsvFuncionarios([]);
    if (arquivo.size > 2_000_000) {
      setErro("O CSV excede o limite de 2 MB.");
      return;
    }

    setCarregandoCsv(true);
    try {
      const resposta = await fetch("/api/visitor/csv-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: await arquivo.text() }),
      });
      const corpo: unknown = await resposta.json();
      const validacao = csvRespostaSchema.safeParse(corpo);
      if (!validacao.success) {
        setErro(erroDeResposta(corpo, "Não foi possível validar o CSV."));
        return;
      }

      setCsvFuncionarios(validacao.data.funcionarios);
      setCsvErros(validacao.data.erros);
      if (validacao.data.funcionarios.length === 0 && validacao.data.erros.length === 0) {
        setErro("O CSV não contém funcionários.");
      }
    } catch {
      setErro("Não foi possível enviar o CSV. Verifique a conexão e tente novamente.");
    } finally {
      setCarregandoCsv(false);
    }
  }

  function confirmarImportacaoCsv(): void {
    if (csvErros.length > 0 || csvFuncionarios.length === 0) return;
    setFuncionarios((atuais) => [...atuais, ...csvFuncionarios.map((funcionario) => ({
      ...funcionario,
      simulado: false,
    }))]);
    setModoFuncionario("INDIVIDUAL");
    setCsvFuncionarios([]);
    setCsvErros([]);
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);
  }

  function dadosGeracaoAtual(ajustesAtuais: AjusteSelecionado[] = ajustes) {
    const partesData = mesAno.split("-");
    let operacao: Operacao;
    try {
      operacao = operacaoAtual();
    } catch (falha: unknown) {
      setErro(falha instanceof z.ZodError
        ? falha.issues.map((problema) => problema.message).join(" ")
        : "Confira os dias, faixas e horários de funcionamento.");
      return null;
    }

    const dados = geracaoVisitanteSchema.safeParse({
      empresa: {
        nome: empresa.nome,
        quantidadeFuncionarios: funcionarios.length,
        fluxoDiario: 0,
        fluxoSemanal: 0,
        fluxoMensal: 0,
        fuso: empresa.fuso,
      },
      funcionarios,
      preferencias: {
        mes: Number(partesData[1]),
        ano: Number(partesData[0]),
        modelo,
        horarioEntrada,
        horasPorDia: Number(horasPorDia),
        acordoOuConvencao: acordo,
        ajuste: { tipo: "NENHUM" },
        ajustes: ajustesAtuais,
        manterPadraoAnterior,
      },
      operacao,
    });

    if (!dados.success) {
      setErro(dados.error.issues.map((problema) => problema.message).join(" "));
      return null;
    }

    return dados.data;
  }

  async function gerarPrevia(ajustesAtuais: AjusteSelecionado[] = ajustes): Promise<void> {
    setErro("");
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);

    if (funcionarios.length === 0) {
      setErro("Cadastre ou importe pelo menos um funcionário.");
      return;
    }

    const dados = dadosGeracaoAtual(ajustesAtuais);
    if (!dados) return;

    setGerando(true);
    try {
      const resposta = await fetch("/api/visitor/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados),
      });
      const corpo: unknown = await resposta.json();
      const previa = previewRespostaSchema.safeParse(corpo);

      if (!resposta.ok || !previa.success) {
        const mensagem = erroDeResposta(corpo, "Não foi possível gerar a prévia.");
        const erroValidado = erroRespostaSchema.safeParse(corpo);
        const cadastroNecessario = erroValidado.success && erroValidado.data.cadastroNecessario === true;
        setErroCadastro(cadastroNecessario);
        if (cadastroNecessario) {
          setErro(`${mensagem} Faça seu cadastro para continuar e liberar uma geração adicional.`);
        } else {
          setErro(mensagem);
        }
        return;
      }

      setResultado(previa.data.resultado);
      setEscalaAnteriorDisponivel(previa.data.escalaAnteriorDisponivel);
      setErroCadastro(false);
    } catch {
      setErro("Não foi possível gerar a prévia. Verifique a conexão e tente novamente.");
    } finally {
      setGerando(false);
    }
  }

  async function confirmarGeracao(): Promise<void> {
    setErro("");
    if (resultado?.requerAjuste) {
      setErro("A prévia ainda tem dias sem cobertura mínima. Simule uma das sugestões antes de confirmar.");
      return;
    }

    const dados = dadosGeracaoAtual();
    if (!dados) return;
    setGerando(true);
    try {
      const resposta = await fetch("/api/visitor/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados),
      });
      const corpo: unknown = await resposta.json();
      const validacao = confirmacaoRespostaSchema.safeParse(corpo);
      if (!resposta.ok || !validacao.success) {
        const erroValidado = erroRespostaSchema.safeParse(corpo);
        setErroCadastro(erroValidado.success && erroValidado.data.cadastroNecessario === true);
        setErro(erroValidado.success ? erroValidado.data.erro : "Não foi possível confirmar a geração.");
        return;
      }

      setConfirmada(true);
      setGeracoesRestantes(validacao.data.remaining);
      setEscalaSalva(validacao.data.escalaId !== null);
    } catch {
      setErro("Não foi possível confirmar a geração. Verifique a conexão e tente novamente.");
    } finally {
      setGerando(false);
    }
  }

  async function criarCadastro(): Promise<void> {
    setErro("");
    let operacao: Operacao;
    try {
      operacao = operacaoAtual();
    } catch (falha: unknown) {
      setErro(falha instanceof z.ZodError
        ? falha.issues.map((problema) => problema.message).join(" ")
        : "Confira os dias e horários de funcionamento.");
      return;
    }
    setGerando(true);
    try {
      const resposta = await fetch("/api/conta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailCadastro,
          senha: senhaCadastro,
          empresa: {
            nome: empresa.nome,
            quantidadeFuncionarios: funcionarios.length,
            fluxoDiario: Number(empresa.fluxoDiario),
            fluxoSemanal: Number(empresa.fluxoSemanal),
            fluxoMensal: Number(empresa.fluxoMensal),
            fuso: empresa.fuso,
          },
          funcionarios,
          operacao,
        }),
      });
      const corpo: unknown = await resposta.json();
      const validacao = contaCriadaSchema.safeParse(corpo);
      if (!resposta.ok || !validacao.success) {
        setErro(erroDeResposta(corpo, "Não foi possível criar o cadastro."));
        return;
      }

      setErroCadastro(false);
      setUsuarioAutenticado(true);
      setSenhaCadastro("");
      setErro(`${validacao.data.mensagem} Gere novamente a prévia e confirme a geração adicional.`);
    } catch {
      setErro("Não foi possível criar o cadastro. Verifique a conexão e tente novamente.");
    } finally {
      setGerando(false);
    }
  }

  const itens = resultado?.itens ?? [];
  const tamanhoPagina = 50;
  const totalPaginas = Math.ceil(itens.length / tamanhoPagina);
  const itensVisiveis = itens.slice(paginaItens * tamanhoPagina, (paginaItens + 1) * tamanhoPagina);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-950 px-6 py-10 text-white">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm font-bold uppercase tracking-[0.24em] text-emerald-300">Time em Campo</p>
            <nav className="flex gap-4 text-sm font-semibold">
              <a href="/escalas" className="hover:text-emerald-200">Calendário</a>
              <a href={usuarioAutenticado ? "/escalas" : "/login"} className="hover:text-emerald-200">
                {usuarioAutenticado ? "Minha conta" : "Entrar"}
              </a>
            </nav>
          </div>
          <h1 className="mt-4 max-w-3xl text-4xl font-black md:text-5xl">
            Não atrase para entrar em campo. Escale a melhor formação.
          </h1>
          <p className="mt-4 max-w-2xl text-emerald-100">
            Monte uma prévia da escala mensal com seus funcionários, sem precisar criar uma conta para começar.
          </p>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:px-6">
        <aside className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          {usuarioAutenticado
            ? "Sua conta FREE tem 3 gerações em 365 dias e um bônus único de cadastro. A prévia não consome cota; ao confirmar, a escala é salva e fica disponível no calendário."
            : "Visitantes podem gerar até 3 escalas em 365 dias. A prévia não consome cota; a confirmação consome uma geração. Visitantes não podem salvar escalas nem acessar histórico. Os dados ficam apenas durante o uso e não são armazenados até o cadastro."}
        </aside>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-2xl font-bold">1. Dados da empresa</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium">
              Nome da empresa
              <input className="rounded-lg border border-slate-300 px-3 py-2" value={empresa.nome}
                onChange={(event) => setEmpresa({ ...empresa, nome: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Fluxo diário
              <input type="number" min="0" className="rounded-lg border border-slate-300 px-3 py-2"
                value={empresa.fluxoDiario} onChange={(event) => setEmpresa({ ...empresa, fluxoDiario: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Fluxo semanal
              <input type="number" min="0" className="rounded-lg border border-slate-300 px-3 py-2"
                value={empresa.fluxoSemanal} onChange={(event) => setEmpresa({ ...empresa, fluxoSemanal: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Fluxo mensal
              <input type="number" min="0" className="rounded-lg border border-slate-300 px-3 py-2"
                value={empresa.fluxoMensal} onChange={(event) => setEmpresa({ ...empresa, fluxoMensal: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Fuso horário
              <input className="rounded-lg border border-slate-300 px-3 py-2" value={empresa.fuso}
                onChange={(event) => setEmpresa({ ...empresa, fuso: event.target.value })} />
            </label>
            <div className="grid content-center gap-1 text-sm">
              <span className="font-medium">Funcionários informados</span>
              <span className="text-lg font-bold">{funcionarios.length}</span>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-2xl font-bold">2. Dias, horários e fluxo de funcionamento</h2>
          <p className="mt-2 text-sm text-slate-600">
            Selecione os dias abertos. Informe o fluxo por dia da semana, semana de calendário e mês; quando não souber, mantenha “Não informado”.
          </p>
          <fieldset className="mt-5">
            <legend className="text-sm font-semibold">Dias da semana em que abre</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {diasDaSemana.map((dia) => (
                <label key={dia} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <input type="checkbox" checked={diasAbertos.includes(dia)}
                    onChange={() => setDiasAbertos((atuais) =>
                      atuais.includes(dia) ? atuais.filter((atual) => atual !== dia) : [...atuais, dia],
                    )} />
                  {nomesDias[dia]}
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm font-medium text-emerald-900">
              Aberto {diasAbertos.length} dia(s) por semana.
            </p>
          </fieldset>

          <div className="mt-5">
            <label className="grid max-w-md gap-1 text-sm font-medium">
              Como informar o horário de funcionamento?
              <select className="rounded-lg border border-slate-300 px-3 py-2" value={modoHorario}
                onChange={(event) => setModoHorario(event.target.value as typeof modoHorario)}>
                <option value="GERAL">Mesmo horário para todos os dias selecionados</option>
                <option value="POR_DIA">Horários diferentes por dia da semana</option>
              </select>
            </label>
            {modoHorario === "GERAL" ? (
              <div className="mt-3 grid max-w-md gap-4 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  Abertura
                  <input type="time" className="rounded-lg border border-slate-300 px-3 py-2" value={horarioGeral.abertura}
                    onChange={(event) => setHorarioGeral({ ...horarioGeral, abertura: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Fechamento
                  <input type="time" className="rounded-lg border border-slate-300 px-3 py-2" value={horarioGeral.fechamento}
                    onChange={(event) => setHorarioGeral({ ...horarioGeral, fechamento: event.target.value })} />
                </label>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {diasAbertos.map((dia) => (
                  <div key={dia} className="rounded-lg border border-slate-200 p-3">
                    <p className="mb-2 text-sm font-semibold">{nomesDias[dia]}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="grid gap-1 text-xs">
                        Abertura
                        <input type="time" className="rounded border border-slate-300 px-2 py-1.5"
                          value={horariosPorDia[dia].abertura}
                          onChange={(event) => setHorariosPorDia((atuais) => ({
                            ...atuais,
                            [dia]: { ...atuais[dia], abertura: event.target.value },
                          }))} />
                      </label>
                      <label className="grid gap-1 text-xs">
                        Fechamento
                        <input type="time" className="rounded border border-slate-300 px-2 py-1.5"
                          value={horariosPorDia[dia].fechamento}
                          onChange={(event) => setHorariosPorDia((atuais) => ({
                            ...atuais,
                            [dia]: { ...atuais[dia], fechamento: event.target.value },
                          }))} />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <h3 className="font-bold">Cobertura mínima por faixa de horário</h3>
              <p className="mt-1 text-sm text-slate-600">
                Informe quantas pessoas precisam estar escaladas simultaneamente em cada faixa dos dias abertos.
                As faixas não podem se sobrepor e devem ficar dentro do horário de funcionamento.
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {diasDaSemana.map((dia) => {
                  const horarioDia = modoHorario === "GERAL" ? horarioGeral : horariosPorDia[dia];
                  return (
                    <fieldset key={`cobertura-${dia}`} className="rounded-lg border border-slate-200 p-3">
                      <legend className="px-1 text-sm font-semibold">
                        {nomesDias[dia]}{diasAbertos.includes(dia) ? "" : " (fechado)"}
                      </legend>
                      <div className="space-y-2">
                        {coberturaPorDia[dia].map((faixa, indice) => (
                          <div key={`${dia}-faixa-${indice}`} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                            <label className="grid gap-1 text-xs">
                              Início
                              <input type="time" step="1800" className="min-w-0 rounded border border-slate-300 px-2 py-1.5"
                                value={faixa.inicio}
                                onChange={(event) => setCoberturaPorDia((atual) => ({
                                  ...atual,
                                  [dia]: atual[dia].map((item, atualIndice) =>
                                    atualIndice === indice ? { ...item, inicio: event.target.value } : item,
                                  ),
                                }))} />
                            </label>
                            <label className="grid gap-1 text-xs">
                              Fim
                              <input type="time" step="1800" className="min-w-0 rounded border border-slate-300 px-2 py-1.5"
                                value={faixa.fim}
                                onChange={(event) => setCoberturaPorDia((atual) => ({
                                  ...atual,
                                  [dia]: atual[dia].map((item, atualIndice) =>
                                    atualIndice === indice ? { ...item, fim: event.target.value } : item,
                                  ),
                                }))} />
                            </label>
                            <label className="grid gap-1 text-xs">
                              Pessoas mín.
                              <input type="number" min="1" max="1000" className="min-w-0 rounded border border-slate-300 px-2 py-1.5"
                                value={faixa.minimo}
                                onChange={(event) => setCoberturaPorDia((atual) => ({
                                  ...atual,
                                  [dia]: atual[dia].map((item, atualIndice) =>
                                    atualIndice === indice ? { ...item, minimo: event.target.value } : item,
                                  ),
                                }))} />
                            </label>
                            <button type="button" aria-label={`Remover faixa ${indice + 1} de ${nomesDias[dia]}`}
                              className="mb-1 text-xs font-semibold text-red-700 underline"
                              onClick={() => setCoberturaPorDia((atual) => ({
                                ...atual,
                                [dia]: atual[dia].filter((_, atualIndice) => atualIndice !== indice),
                              }))}>
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                      <button type="button" className="mt-2 text-sm font-semibold text-emerald-800 underline"
                        onClick={() => setCoberturaPorDia((atual) => ({
                          ...atual,
                          [dia]: [...atual[dia], {
                            inicio: horarioDia.abertura,
                            fim: horarioDia.fechamento,
                            minimo: "",
                          }],
                        }))}>
                        Adicionar faixa
                      </button>
                    </fieldset>
                  );
                })}
              </div>
            </div>
            <div>
              <h3 className="font-bold">Fluxo por dia da semana</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {diasDaSemana.map((dia) => (
                  <label key={dia} className="flex items-center justify-between gap-2 text-sm">
                    {nomesDias[dia]}
                    <select className="rounded-lg border border-slate-300 px-2 py-1.5"
                      value={fluxoPorDia[dia]}
                      onChange={(event) => setFluxoPorDia((atual) => ({
                        ...atual,
                        [dia]: event.target.value as NivelFluxo,
                      }))}>
                      {niveisFluxo.map((nivel) => <option key={nivel.valor} value={nivel.valor}>{nivel.rotulo}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-bold">Fluxo por semana do calendário (segunda a domingo)</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {fluxoPorSemana.map((fluxo, indice) => (
                  <label key={`semana-${indice}`} className="flex items-center justify-between gap-2 text-sm">
                    Semana {indice + 1}
                    <select className="rounded-lg border border-slate-300 px-2 py-1.5" value={fluxo}
                      onChange={(event) => setFluxoPorSemana((atual) =>
                        atual.map((valor, atualIndice) => atualIndice === indice ? event.target.value as NivelFluxo : valor),
                      )}>
                      {niveisFluxo.map((nivel) => <option key={nivel.valor} value={nivel.valor}>{nivel.rotulo}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
            <div className="lg:col-span-2">
              <h3 className="font-bold">Fluxo por mês</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {nomesMeses.map((nomeMes, indice) => (
                  <label key={nomeMes} className="flex items-center justify-between gap-2 text-sm">
                    {nomeMes}
                    <select className="rounded-lg border border-slate-300 px-2 py-1.5" value={fluxoPorMes[indice]}
                      onChange={(event) => setFluxoPorMes((atual) =>
                        atual.map((valor, atualIndice) => atualIndice === indice ? event.target.value as NivelFluxo : valor),
                      )}>
                      {niveisFluxo.map((nivel) => <option key={nivel.valor} value={nivel.valor}>{nivel.rotulo}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-2xl font-bold">3. Funcionários</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => setModoFuncionario("INDIVIDUAL")}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${modoFuncionario === "INDIVIDUAL" ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-800"}`}>
              Informar funcionários
            </button>
            <button type="button" onClick={() => setModoFuncionario("QUANTIDADE")}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${modoFuncionario === "QUANTIDADE" ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-800"}`}>
              Informar somente quantidade
            </button>
          </div>
          {modoFuncionario === "QUANTIDADE" ? (
            <div className="mt-4 rounded-xl border border-slate-200 p-4">
              <p className="text-sm text-slate-700">
                As vagas serão identificadas como “Funcionário 1”, “Funcionário 2” etc. Como a idade não foi informada,
                o sistema não atribuirá horário noturno a essas vagas. Informe uma carga horária semanal comum para elas.
              </p>
              <div className="mt-4 grid max-w-lg gap-4 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  Quantidade de funcionários
                  <input type="number" min="1" max="1000" className="rounded-lg border border-slate-300 px-3 py-2"
                    value={quantidadeGenerica} onChange={(event) => setQuantidadeGenerica(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Carga horária semanal por funcionário
                  <input type="number" min="1" max="168" className="rounded-lg border border-slate-300 px-3 py-2"
                    value={cargaHorariaGenerica} onChange={(event) => setCargaHorariaGenerica(event.target.value)} />
                </label>
              </div>
              <button type="button" onClick={aplicarQuantidadeGenerica}
                className="mt-4 rounded-lg bg-emerald-800 px-4 py-2.5 font-bold text-white">
                Usar esta quantidade
              </button>
            </div>
          ) : (
          <>
          <form onSubmit={adicionarFuncionario} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">
              Nome
              <input required className="rounded-lg border border-slate-300 px-3 py-2" value={rascunho.nome}
                onChange={(event) => setRascunho({ ...rascunho, nome: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Carga horária semanal
              <input required type="number" min="1" max="168" className="rounded-lg border border-slate-300 px-3 py-2"
                value={rascunho.cargaHorariaSemanal}
                onChange={(event) => setRascunho({ ...rascunho, cargaHorariaSemanal: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Função
              <input required className="rounded-lg border border-slate-300 px-3 py-2" value={rascunho.funcao}
                onChange={(event) => setRascunho({ ...rascunho, funcao: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Idade
              <input required type="number" min="0" max="120" className="rounded-lg border border-slate-300 px-3 py-2"
                value={rascunho.idade} onChange={(event) => setRascunho({ ...rascunho, idade: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Contato
              <input required className="rounded-lg border border-slate-300 px-3 py-2" value={rascunho.contato}
                onChange={(event) => setRascunho({ ...rascunho, contato: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Tempo de empresa (meses)
              <input required type="number" min="0" className="rounded-lg border border-slate-300 px-3 py-2"
                value={rascunho.tempoEmpresaMeses}
                onChange={(event) => setRascunho({ ...rascunho, tempoEmpresaMeses: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Senioridade
              <select className="rounded-lg border border-slate-300 px-3 py-2" value={rascunho.senioridade}
                onChange={(event) => setRascunho({ ...rascunho, senioridade: event.target.value as RascunhoFuncionario["senioridade"] })}>
                <option value="JUNIOR">Júnior</option>
                <option value="PLENO">Pleno</option>
                <option value="SENIOR">Sênior</option>
              </select>
            </label>
            <div className="flex items-end">
              <button className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 font-bold text-white hover:bg-emerald-900">
                Adicionar funcionário
              </button>
            </div>
          </form>

          <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold">Importar funcionários por CSV</h3>
                <p className="text-sm text-slate-600">Aceita vírgula ou ponto e vírgula. Nenhum dado é adicionado até confirmar a importação.</p>
              </div>
              <a className="text-sm font-semibold text-emerald-800 underline" href="/modelo-funcionarios.csv" download>
                Baixar modelo CSV
              </a>
            </div>
            <input type="file" accept=".csv,text/csv" className="mt-3 block text-sm"
              onChange={(event) => void importarCsv(event)} disabled={carregandoCsv} />
            {carregandoCsv && <p className="mt-2 text-sm">Validando arquivo...</p>}
            {csvErros.length > 0 && (
              <ul className="mt-3 list-inside list-disc text-sm text-red-700">
                {csvErros.map((item, indice) => <li key={`${item.linha}-${indice}`}>Linha {item.linha}: {item.mensagem}</li>)}
              </ul>
            )}
            {csvFuncionarios.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-sm">{csvFuncionarios.length} funcionário(s) válido(s) para importação.</p>
                <button type="button" onClick={confirmarImportacaoCsv} disabled={csvErros.length > 0}
                  className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-400">
                  Confirmar importação
                </button>
              </div>
            )}
          </div>

          {funcionarios.length > 0 && (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b text-xs uppercase text-slate-500">
                  <tr><th className="py-2">Nome</th><th>Função</th><th>Carga semanal</th><th>Senioridade</th><th /></tr>
                </thead>
                <tbody>
                  {funcionarios.map((funcionario, indice) => (
                    <tr key={`${funcionario.nome}-${indice}`} className="border-b last:border-0">
                      <td className="py-2">{funcionario.nome}</td>
                      <td>{funcionario.funcao ?? "Não informada"}</td>
                      <td>{funcionario.cargaHorariaSemanal} h</td>
                      <td>{rotuloSenioridade(funcionario.senioridade)}</td>
                      <td className="text-right">
                        <button type="button" aria-label={`Remover ${funcionario.nome}`}
                          onClick={() => setFuncionarios((atuais) => atuais.filter((_, atual) => atual !== indice))}
                          className="text-red-700 underline">Remover</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </>
          )}
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-2xl font-bold">4. Preferências da escala</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">
              Mês da escala
              <input type="month" className="rounded-lg border border-slate-300 px-3 py-2" value={mesAno}
                onChange={(event) => {
                  setMesAno(event.target.value);
                  setResultado(null);
                  setEscalaAnteriorDisponivel(false);
                  setManterPadraoAnterior(false);
                  setAjustes([]);
                }} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Modelo
              <select className="rounded-lg border border-slate-300 px-3 py-2" value={modelo}
                onChange={(event) => setModelo(event.target.value as ModeloEscala)}>
                {modelos.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Horário de início
              <select className="rounded-lg border border-slate-300 px-3 py-2" value={horarioEntrada}
                onChange={(event) => setHorarioEntrada(event.target.value)}>
                {horariosPossiveis.map((horario) => <option key={horario} value={horario}>{horario}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Horas trabalhadas por dia
              <input type="number" min="1" max="12" step="0.25" className="rounded-lg border border-slate-300 px-3 py-2"
                value={horasPorDia} onChange={(event) => setHorasPorDia(event.target.value)} />
            </label>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={acordo} onChange={(event) => setAcordo(event.target.checked)} className="mt-1" />
            <span>Declaro que há acordo ou convenção coletiva para jornada superior a 8 horas por dia ou para o regime especial escolhido.</span>
          </label>
          <p className="mt-3 text-sm text-slate-600">Confira a escala com sua convenção coletiva e seu contador ou advogado.</p>
          {usuarioAutenticado && escalaAnteriorDisponivel && (
            <label className="mt-4 flex max-w-2xl items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
              <input type="checkbox" className="mt-1" checked={manterPadraoAnterior}
                onChange={(event) => setManterPadraoAnterior(event.target.checked)} />
              <span>
                Manter o padrão de dias de trabalho e folga da escala do mês anterior. Desmarque para refazer.
                As datas e regras de jornada do mês escolhido serão recalculadas.
              </span>
            </label>
          )}
          <button type="button" disabled={gerando} onClick={() => void gerarPrevia()}
            className="mt-5 rounded-lg bg-emerald-800 px-5 py-3 font-bold text-white hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
            {gerando ? "Gerando..." : "Gerar prévia"}
          </button>
          {erro && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
          {erroCadastro && (
            <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
              <h3 className="font-bold text-emerald-950">Crie sua conta e libere uma geração adicional</h3>
              <p className="mt-1 text-sm text-emerald-900">
                O cadastro salva os dados da empresa e dos funcionários. A cota conta as gerações anônimas dos últimos 365 dias.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  E-mail
                  <input type="email" autoComplete="email" required className="rounded-lg border border-slate-300 px-3 py-2"
                    value={emailCadastro} onChange={(event) => setEmailCadastro(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Senha (mínimo 12 caracteres)
                  <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required
                    className="rounded-lg border border-slate-300 px-3 py-2" value={senhaCadastro}
                    onChange={(event) => setSenhaCadastro(event.target.value)} />
                </label>
              </div>
              <button type="button" disabled={gerando || funcionarios.length === 0} onClick={() => void criarCadastro()}
                className="mt-3 rounded-lg bg-emerald-800 px-4 py-2 font-bold text-white disabled:opacity-50">
                {gerando ? "Criando cadastro..." : "Criar cadastro"}
              </button>
            </div>
          )}
        </section>

        {resultado && (
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold">Prévia da escala</h2>
                <p className="mt-1 text-slate-600">{resultado.resumo} {itens.length} registros no mês.</p>
              </div>
              {!confirmada ? (
                <button type="button" disabled={gerando || resultado.requerAjuste} onClick={() => void confirmarGeracao()}
                  className="rounded-lg bg-amber-500 px-4 py-2.5 font-bold text-amber-950 hover:bg-amber-400 disabled:opacity-60">
                  {gerando ? "Confirmando..." : "Confirmar geração"}
                </button>
              ) : (
                <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2.5 font-semibold text-emerald-900">
                  Geração confirmada. Restam {geracoesRestantes ?? 0} gerações gratuitas.
                </p>
              )}
            </div>
            {resultado.modeloRecomendado && (
              <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
                Modelo recomendado: 5x2. A opção 6x1 foi gerada conforme sua escolha.
              </p>
            )}
            {confirmada && escalaSalva && (
              <a href="/escalas" className="mt-4 inline-block text-sm font-bold text-emerald-800 underline">
                Abrir a escala salva no calendário
              </a>
            )}
            {resultado.cobertura.length > 0 && (
              <div className={`mt-4 rounded-lg p-3 text-sm ${resultado.requerAjuste ? "bg-red-50 text-red-950" : "bg-emerald-50 text-emerald-950"}`}>
                <h3 className="font-bold">
                  {resultado.requerAjuste
                    ? "A escala não foi gerada porque há déficit de capacidade ou cobertura"
                    : "Cobertura mínima atendida em todas as faixas"}
                </h3>
                <p className="mt-1">
                  Demanda: {resultado.demandaSemanalHoras.toFixed(1)} h/semana ·
                  Capacidade: {resultado.capacidadeSemanalHoras.toFixed(1)} h/semana
                  {resultado.deficitSemanalHoras > 0 && (
                    <> · Déficit: {resultado.deficitSemanalHoras.toFixed(1)} h/semana
                      ({resultado.deficitSemanalPessoas} funcionário(s) pela carga semanal)</>
                  )}
                </p>
                {resultado.requerAjuste && (
                  <ul className="mt-2 list-inside list-disc">
                    {resultado.cobertura.filter((dia) => dia.faltam > 0).map((dia) => (
                      <li key={`${dia.data}-${dia.inicio}-${dia.fim}`}>
                        {nomesDias[dia.diaSemana]}, {dia.data}, {dia.inicio}–{dia.fim}: faltam {dia.faltam}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {resultado.sugestoes.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
                <h3 className="font-bold text-amber-950">
                  {resultado.requerAjuste
                    ? "Alternativas testadas para corrigir a cobertura"
                    : "Cenário adicional testado"}
                </h3>
                <p className="mt-1 text-sm text-amber-900">
                  Selecione uma ou mais propostas para combinar as mudanças e resimular. As simulações não consomem cota;
                  somente a confirmação final conta como geração.
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {resultado.sugestoes.map((sugestao, indice) => (
                    <button key={`${sugestao.tipo}-${indice}`} type="button"
                      onClick={() => selecionarSugestao(sugestao)}
                      className={`rounded-lg border p-3 text-left text-sm ${
                        sugestaoSelecionada(sugestao)
                          ? "border-emerald-700 bg-white ring-2 ring-emerald-700"
                          : "border-amber-300 bg-white hover:border-amber-500"
                      }`}>
                      <span className="font-semibold">{sugestao.descricao}</span>
                      {"fluxo" in sugestao && (
                        <span className="mt-1 block text-xs text-slate-600">
                          Fluxo do dia: {sugestao.fluxo}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {resultado.requerAjuste && resultado.sugestoes.length === 0 && (
              <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                Não encontramos uma contratação, freelancer ou fechamento de dia que resolva todas as faltas nesta escala.
                Confira os dias abertos e a disponibilidade dos funcionários; nenhuma alternativa foi aplicada.
              </p>
            )}
            {resultado.funcionariosSimulados.length > 0 && (
              <p className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
                Esta simulação inclui {resultado.funcionariosSimulados.length} vaga(s) de contratação/freelancer. Ao confirmar,
                elas serão registradas como simuladas, sem dados pessoais.
              </p>
            )}
            <ul className="mt-4 list-inside list-disc space-y-1 text-sm text-slate-700">
              {resultado.avisos.map((aviso, indice) => <li key={`${indice}-${aviso}`}>{aviso}</li>)}
            </ul>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                  <tr><th className="px-3 py-2">Data</th><th>Funcionário</th><th>Função</th><th>Tipo</th><th>Horário</th><th>Intervalo</th></tr>
                </thead>
                <tbody>
                  {itensVisiveis.map((item, indice) => (
                    <tr key={`${item.funcionarioId}-${item.data}-${indice}`} className="border-b last:border-0">
                      <td className="px-3 py-2">{item.data}</td>
                      <td>{item.nomeFuncionario}</td>
                      <td>{item.funcaoFuncionario}</td>
                      <td>{item.tipo === "FOLGA" ? "Folga" : "Trabalho"}</td>
                      <td>{item.entrada && item.saida ? `${item.entrada}–${item.saida}` : "—"}</td>
                      <td>{item.intervalo ? `${item.intervalo} min` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPaginas > 1 && (
              <div className="mt-3 flex items-center justify-end gap-3 text-sm">
                <button type="button" disabled={paginaItens === 0} onClick={() => setPaginaItens((pagina) => pagina - 1)}
                  className="rounded border px-3 py-1 disabled:opacity-40">Anterior</button>
                <span>Página {paginaItens + 1} de {totalPaginas}</span>
                <button type="button" disabled={paginaItens + 1 >= totalPaginas} onClick={() => setPaginaItens((pagina) => pagina + 1)}
                  className="rounded border px-3 py-1 disabled:opacity-40">Próxima</button>
              </div>
            )}
            <p className="mt-4 text-xs text-slate-500">
              Pré-visualizações não consomem geração. A cota é consumida somente após confirmar. Visitantes não salvam esta escala.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
