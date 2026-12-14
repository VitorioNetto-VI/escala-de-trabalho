export type JsonLimitado =
  | { valido: true; valor: unknown }
  | { valido: false; status: 400 | 413; mensagem: string };

export async function lerJsonLimitado(
  request: Request,
  limiteBytes: number,
): Promise<JsonLimitado> {
  const leitor = request.body?.getReader();
  if (!leitor) {
    return { valido: false, status: 400, mensagem: "Envie um corpo JSON válido." };
  }

  const partes: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const parte = await leitor.read();
    if (parte.done) {
      break;
    }

    total += parte.value.byteLength;
    if (total > limiteBytes) {
      await leitor.cancel();
      return { valido: false, status: 413, mensagem: "A solicitação excede o limite permitido." };
    }
    partes.push(parte.value);
  }

  try {
    const corpo = new Uint8Array(total);
    let deslocamento = 0;
    for (const parte of partes) {
      corpo.set(parte, deslocamento);
      deslocamento += parte.byteLength;
    }

    const valor: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(corpo));
    return { valido: true, valor };
  } catch {
    return { valido: false, status: 400, mensagem: "Envie um corpo JSON válido em UTF-8." };
  }
}
