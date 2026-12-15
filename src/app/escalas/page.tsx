"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { diasDoCalendario, totaisHorasPorSemana } from "@/domain/calendario";

const funcionarioSchema = z.object({
  id: z.string(),
  nome: z.string(),
  funcao: z.string(),
  cargaHorariaSemanal: z.number(),
  idade: z.number(),
  contato: z.string(),
  tempoEmpresaMeses: z.number(),
  senioridade: z.enum(["JUNIOR", "PLENO", "SENIOR"]),
});

const sessaoRespostaSchema = z.object({
  autenticado: z.literal(true),
  usuario: z.object({ id: z.string(), email: z.string() }),
  empresa: z.object({
    id: z.string(),
    nome: z.string(),
    fuso: z.string(),
  }),
  funcionarios: z.array(funcionarioSchema),
});

const escalaSchema = z.object({
  id: z.string(),
  mes: z.number(),
  ano: z.number(),
  dataInicial: z.string(),
  dataFinal: z.string(),
  modelo: z.string(),
  regraAplicada: z.string(),
  versao: z.number(),
  criadaEm: z.string(),
  situacao: z.enum(["PASSADA", "ATUAL", "FUTURA"]),
  itens: z.array(z.object({
    id: z.string(),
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
});

const escalasRespostaSchema = z.object({
  hoje: z.string(),
  total: z.number(),
  totalPaginas: z.number(),
  pagina: z.number(),
  escalas: z.array(escalaSchema),
});

const erroRespostaSchema = z.object({ erro: z.string() });

type Funcionario = z.infer<typeof funcionarioSchema>;
type Escala = z.infer<typeof escalaSchema>;

const diasSemana = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function nomeMes(ano: number, mes: number): string {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(ano, mes - 1, 1)));
}

function horaMinutos(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

export default function EscalasPage() {
  const router = useRouter();
  const hoje = new Date();
  const [mesAno, setMesAno] = useState(`${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`);
  const [visao, setVisao] = useState<"TODAS" | "PASSADAS" | "ATUAIS" | "FUTURAS">("TODAS");
  const [funcionarioId, setFuncionarioId] = useState("");
  const [funcao, setFuncao] = useState("");
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [empresaNome, setEmpresaNome] = useState("");
  const [escalas, setEscalas] = useState<Escala[]>([]);
  const [escalaSelecionada, setEscalaSelecionada] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const [anoSelecionado, mesSelecionado] = mesAno.split("-").map(Number);
  useEffect(() => {
    let ativo = true;
    async function carregarEscalas(): Promise<void> {
      try {
      const parametros = new URLSearchParams({
        ano: String(anoSelecionado),
        mes: String(mesSelecionado),
        visao,
        porPagina: "100",
      });
      if (funcionarioId) parametros.set("funcionarioId", funcionarioId);
      if (funcao.trim()) parametros.set("funcao", funcao.trim());

      const resposta = await fetch(`/api/escalas?${parametros.toString()}`);
      const corpo: unknown = await resposta.json();
      const dados = escalasRespostaSchema.safeParse(corpo);
      if (resposta.status === 401) {
        router.push("/login");
        return;
      }
      if (!resposta.ok || !dados.success) {
        const falha = erroRespostaSchema.safeParse(corpo);
        if (ativo) setErro(falha.success ? falha.data.erro : "Não foi possível carregar as escalas.");
        return;
      }

      if (ativo) {
        setErro("");
        setEscalas(dados.data.escalas);
        setEscalaSelecionada((atual) =>
          dados.data.escalas.some((escala) => escala.id === atual)
            ? atual
            : dados.data.escalas[0]?.id ?? "",
        );
      }
      } catch {
        if (ativo) setErro("Não foi possível conectar para carregar as escalas.");
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    void carregarEscalas();
    return () => { ativo = false; };
  }, [anoSelecionado, funcionarioId, funcao, mesSelecionado, router, visao]);

  useEffect(() => {
    let ativo = true;
    async function carregarSessao(): Promise<void> {
      try {
        const resposta = await fetch("/api/sessao");
        const corpo: unknown = await resposta.json();
        const dados = sessaoRespostaSchema.safeParse(corpo);
        if (resposta.status === 401) {
          router.push("/login");
          return;
        }
        if (!dados.success) {
          if (ativo) setErro("Não foi possível validar a sessão.");
          return;
        }
        if (ativo) {
          setEmpresaNome(dados.data.empresa.nome);
          setFuncionarios(dados.data.funcionarios);
        }
      } catch {
        if (ativo) setErro("Não foi possível carregar os dados da conta.");
      }
    }

    void carregarSessao();
    return () => { ativo = false; };
  }, [router]);

  const escalaAtual = escalas.find((escala) => escala.id === escalaSelecionada) ?? null;
  const calendario = useMemo(
    () => diasDoCalendario(anoSelecionado, mesSelecionado),
    [anoSelecionado, mesSelecionado],
  );
  const itensPorData = useMemo(() => {
    const grupos = new Map<string, Escala["itens"]>();
    for (const item of escalaAtual?.itens ?? []) {
      const itens = grupos.get(item.data) ?? [];
      itens.push(item);
      grupos.set(item.data, itens);
    }
    return grupos;
  }, [escalaAtual]);
  const totaisSemana = useMemo(
    () => totaisHorasPorSemana(escalaAtual?.itens ?? []),
    [escalaAtual],
  );
  const funcoes = [...new Set(funcionarios.map((funcionario) => funcionario.funcao))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  async function sair(): Promise<void> {
    await fetch("/api/sessao", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-emerald-950 px-4 py-6 text-white md:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-300">Time em Campo</Link>
            <h1 className="mt-2 text-3xl font-bold">Calendário de escalas</h1>
            <p className="mt-1 text-emerald-100">{empresaNome}</p>
          </div>
          <button type="button" onClick={() => void sair()} className="rounded-lg border border-emerald-500 px-4 py-2 text-sm font-semibold hover:bg-emerald-900">
            Sair
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8">
        <section className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 md:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">
            Mês
            <input type="month" className="rounded-lg border border-slate-300 px-3 py-2" value={mesAno}
              onChange={(evento) => { setCarregando(true); setMesAno(evento.target.value); }} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Período
            <select className="rounded-lg border border-slate-300 px-3 py-2" value={visao}
              onChange={(evento) => { setCarregando(true); setVisao(evento.target.value as typeof visao); }}>
              <option value="TODAS">Todas as situações</option>
              <option value="PASSADAS">Passadas</option>
              <option value="ATUAIS">Atual</option>
              <option value="FUTURAS">Futuras</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Funcionário
            <select className="rounded-lg border border-slate-300 px-3 py-2" value={funcionarioId}
              onChange={(evento) => { setCarregando(true); setFuncionarioId(evento.target.value); }}>
              <option value="">Todos</option>
              {funcionarios.map((funcionario) => <option key={funcionario.id} value={funcionario.id}>{funcionario.nome}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Função
            <select className="rounded-lg border border-slate-300 px-3 py-2" value={funcao}
              onChange={(evento) => { setCarregando(true); setFuncao(evento.target.value); }}>
              <option value="">Todas</option>
              {funcoes.map((nomeFuncao) => <option key={nomeFuncao} value={nomeFuncao}>{nomeFuncao}</option>)}
            </select>
          </label>
        </section>

        {erro && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
        {carregando && <p className="text-sm text-slate-600">Carregando calendário...</p>}

        {!carregando && escalas.length > 0 && (
          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">{nomeMes(anoSelecionado, mesSelecionado)}</h2>
                <p className="mt-1 text-sm text-slate-600">{escalas.length} versão(ões) de escala encontradas nesta página.</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium">
                Versão
                <select className="rounded-lg border border-slate-300 px-3 py-2" value={escalaSelecionada}
                  onChange={(evento) => setEscalaSelecionada(evento.target.value)}>
                  {escalas.map((escala) => (
                    <option key={escala.id} value={escala.id}>
                      {escala.modelo} v{escala.versao} — {escala.situacao.toLocaleLowerCase("pt-BR")}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {escalaAtual && (
              <>
                <div className="mt-5 grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
                  {diasSemana.map((dia) => (
                    <div key={dia} className="bg-slate-100 px-2 py-2 text-center text-xs font-bold uppercase text-slate-600">{dia}</div>
                  ))}
                  {calendario.map((data, indice) => (
                    <div key={data ?? `vazio-${indice}`} className="min-h-28 bg-white p-2">
                      {data && (
                        <>
                          <span className="text-xs font-bold text-slate-500">{Number(data.slice(-2))}</span>
                          <div className="mt-1 space-y-1">
                            {(itensPorData.get(data) ?? []).slice(0, 3).map((item) => (
                              <div key={item.id} className={`rounded px-1.5 py-1 text-[11px] leading-tight ${
                                item.tipo === "FOLGA" ? "bg-amber-100 text-amber-950" : "bg-emerald-50 text-emerald-950"
                              }`}>
                                <span className="font-semibold">{item.nomeFuncionario}</span>
                                <span className="block">
                                  {item.tipo === "FOLGA" ? "Folga" : `${item.entrada ?? ""}–${item.saida ?? ""}`}
                                </span>
                              </div>
                            ))}
                            {(itensPorData.get(data)?.length ?? 0) > 3 && (
                              <p className="text-[10px] text-slate-500">+{(itensPorData.get(data)?.length ?? 0) - 3} funcionários</p>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-6">
                  <h3 className="text-lg font-bold">Total de horas por semana</h3>
                  {totaisSemana.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-600">Não há horas registradas com os filtros atuais.</p>
                  ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {totaisSemana.map((total) => (
                        <div key={`${total.funcionarioId}-${total.semanaInicio}`} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                          <span className="font-semibold">{total.nomeFuncionario}</span>
                          <span className="ml-2 text-slate-600">semana de {total.semanaInicio}: {horaMinutos(total.minutos)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <p className="mt-5 text-xs text-slate-500">
                  Escalas {escalaAtual.situacao.toLocaleLowerCase("pt-BR")} são somente para consulta. Os itens guardam cópia do nome e da função no momento da geração.
                </p>
              </>
            )}
          </section>
        )}

        {!carregando && escalas.length === 0 && !erro && (
          <section className="rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
            <h2 className="text-xl font-bold">Nenhuma escala encontrada</h2>
            <p className="mt-2 text-sm text-slate-600">Gere e confirme uma escala para ela aparecer neste calendário.</p>
            <Link href="/" className="mt-4 inline-block rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Gerar escala</Link>
          </section>
        )}
      </div>
    </main>
  );
}
