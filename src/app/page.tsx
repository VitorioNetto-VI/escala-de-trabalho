"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { z } from "zod";
import {
  empresaCadastroSchema,
  funcionarioCadastroSchema,
  type FuncionarioCadastro,
} from "@/domain/cadastro";
import type { ModeloEscala } from "@/domain/geradorEscala";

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
  })),
  resumo: z.string(),
  avisos: z.array(z.string()),
  modeloRecomendado: z.enum(["5X2"]).nullable(),
});

const previewRespostaSchema = z.object({
  ok: z.literal(true),
  restanteAposConfirmacao: z.number(),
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
  }),
  funcionarios: z.array(funcionarioCadastroSchema.extend({ id: z.string() })),
});

const contaCriadaSchema = z.object({
  ok: z.literal(true),
  mensagem: z.string(),
});

const horariosPossiveis = ["06:00", "07:00", "08:00", "09:00", "14:00", "22:00"];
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

function erroDeResposta(valor: unknown, fallback: string): string {
  const resultado = erroRespostaSchema.safeParse(valor);
  return resultado.success ? resultado.data.erro : fallback;
}

function rotuloSenioridade(senioridade: FuncionarioCadastro["senioridade"]): string {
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
  const [funcionarios, setFuncionarios] = useState<FuncionarioCadastro[]>([]);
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
  const [csvFuncionarios, setCsvFuncionarios] = useState<FuncionarioCadastro[]>([]);
  const [carregandoCsv, setCarregandoCsv] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [resultado, setResultado] = useState<z.infer<typeof resultadoGeracaoSchema> | null>(null);
  const [confirmada, setConfirmada] = useState(false);
  const [geracoesRestantes, setGeracoesRestantes] = useState<number | null>(null);
  const [escalaSalva, setEscalaSalva] = useState(false);
  const [usuarioAutenticado, setUsuarioAutenticado] = useState(false);
  const [paginaItens, setPaginaItens] = useState(0);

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

    setFuncionarios((atuais) => [...atuais, validacao.data]);
    setRascunho((atual) => ({ ...atual, nome: "", funcao: "", contato: "" }));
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
    setFuncionarios((atuais) => [...atuais, ...csvFuncionarios]);
    setCsvFuncionarios([]);
    setCsvErros([]);
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);
  }

  async function gerarPrevia(): Promise<void> {
    setErro("");
    setResultado(null);
    setConfirmada(false);
    setEscalaSalva(false);

    const partesData = mesAno.split("-");
    const validacaoEmpresa = empresaCadastroSchema.safeParse({
      nome: empresa.nome,
      quantidadeFuncionarios: funcionarios.length,
      fluxoDiario: Number(empresa.fluxoDiario),
      fluxoSemanal: Number(empresa.fluxoSemanal),
      fluxoMensal: Number(empresa.fluxoMensal),
      fuso: empresa.fuso,
    });

    if (!validacaoEmpresa.success) {
      setErro(validacaoEmpresa.error.issues.map((problema) => problema.message).join(" "));
      return;
    }

    if (funcionarios.length === 0) {
      setErro("Cadastre ou importe pelo menos um funcionário.");
      return;
    }

    setGerando(true);
    try {
      const resposta = await fetch("/api/visitor/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          empresa: validacaoEmpresa.data,
          funcionarios,
          preferencias: {
            mes: Number(partesData[1]),
            ano: Number(partesData[0]),
            modelo,
            horarioEntrada,
            horasPorDia: Number(horasPorDia),
            acordoOuConvencao: acordo,
          },
        }),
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
      setErroCadastro(false);
    } catch {
      setErro("Não foi possível gerar a prévia. Verifique a conexão e tente novamente.");
    } finally {
      setGerando(false);
    }
  }

  async function confirmarGeracao(): Promise<void> {
    setErro("");
    setGerando(true);
    try {
      const partesData = mesAno.split("-");
      const resposta = await fetch("/api/visitor/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          empresa: {
            nome: empresa.nome,
            quantidadeFuncionarios: funcionarios.length,
            fluxoDiario: Number(empresa.fluxoDiario),
            fluxoSemanal: Number(empresa.fluxoSemanal),
            fluxoMensal: Number(empresa.fluxoMensal),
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
          },
        }),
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
          <h2 className="text-2xl font-bold">2. Funcionários</h2>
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
                      <td>{funcionario.funcao}</td>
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
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-2xl font-bold">3. Preferências da escala</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">
              Mês da escala
              <input type="month" className="rounded-lg border border-slate-300 px-3 py-2" value={mesAno}
                onChange={(event) => setMesAno(event.target.value)} />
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
                <button type="button" disabled={gerando} onClick={() => void confirmarGeracao()}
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
