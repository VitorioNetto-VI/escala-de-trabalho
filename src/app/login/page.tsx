"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";

const respostaLoginSchema = z.object({
  autenticado: z.literal(true),
  redirecionarPara: z.string(),
});

const erroLoginSchema = z.object({ erro: z.string() });

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: FormEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    setErro("");
    setEnviando(true);

    try {
      const resposta = await fetch("/api/sessao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });
      const corpo: unknown = await resposta.json();
      const dados = respostaLoginSchema.safeParse(corpo);
      if (!resposta.ok || !dados.success) {
        const falha = erroLoginSchema.safeParse(corpo);
        setErro(falha.success ? falha.data.erro : "Não foi possível entrar.");
        return;
      }

      router.push(dados.data.redirecionarPara);
      router.refresh();
    } catch {
      setErro("Não foi possível conectar. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl bg-white p-7 shadow-sm ring-1 ring-slate-200">
        <Link href="/" className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-800">Time em Campo</Link>
        <h1 className="mt-5 text-3xl font-bold">Acesse sua conta</h1>
        <p className="mt-2 text-sm text-slate-600">Entre para consultar suas escalas e o calendário da empresa.</p>
        <form onSubmit={(evento) => void entrar(evento)} className="mt-6 grid gap-4">
          <label className="grid gap-1 text-sm font-medium">
            E-mail
            <input autoComplete="email" type="email" required className="rounded-lg border border-slate-300 px-3 py-2.5"
              value={email} onChange={(evento) => setEmail(evento.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Senha
            <input autoComplete="current-password" type="password" required className="rounded-lg border border-slate-300 px-3 py-2.5"
              value={senha} onChange={(evento) => setSenha(evento.target.value)} />
          </label>
          {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
          <button type="submit" disabled={enviando}
            className="rounded-lg bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-60">
            {enviando ? "Entrando..." : "Entrar"}
          </button>
        </form>
        <p className="mt-5 text-sm text-slate-600">
          Ainda não tem conta? <Link href="/" className="font-semibold text-emerald-800 underline">Comece com uma prévia gratuita</Link>
        </p>
      </section>
    </main>
  );
}
