export type TipoLicencaCota = "FREE" | "EXECUTIVA";

export type ResultadoCota =
  | { permitido: true; restantes: number }
  | { permitido: false; restantes: 0; motivo: string };

export function cotaVisitante(geracoesNosUltimos365Dias: number): ResultadoCota {
  const restantes = Math.max(0, 3 - geracoesNosUltimos365Dias);
  if (restantes === 0) {
    return {
      permitido: false,
      restantes: 0,
      motivo: "Limite gratuito de 3 escalas por visitante em 365 dias atingido.",
    };
  }

  return { permitido: true, restantes };
}

export function cotaFreeAposCadastro(
  geracoesNosUltimos365Dias: number,
  bonusGeracaoUsado = false,
): ResultadoCota {
  const limite = bonusGeracaoUsado ? 3 : 4;
  const restantes = Math.max(0, limite - geracoesNosUltimos365Dias);
  if (restantes === 0) {
    return {
      permitido: false,
      restantes: 0,
      motivo: bonusGeracaoUsado
        ? "Limite de 3 escalas gratuitas em 365 dias atingido. O bônus de cadastro já foi utilizado."
        : "Limite de 3 escalas gratuitas e 1 bônus em 365 dias atingido.",
    };
  }

  return { permitido: true, restantes };
}

export function cotaExecutiva(geracoesNoMesCivil: number): ResultadoCota {
  const restantes = Math.max(0, 3 - geracoesNoMesCivil);
  if (restantes === 0) {
    return {
      permitido: false,
      restantes: 0,
      motivo: "Limite executivo de 3 escalas por mês civil atingido.",
    };
  }

  return { permitido: true, restantes };
}

export function verificarCota(
  licenca: TipoLicencaCota,
  periodoVisitanteOuFree: number,
  geracoesNoMesCivil: number,
  cadastrado: boolean,
  bonusGeracaoUsado = false,
): ResultadoCota {
  if (licenca === "EXECUTIVA") {
    return cotaExecutiva(geracoesNoMesCivil);
  }

  if (!cadastrado) {
    return cotaVisitante(periodoVisitanteOuFree);
  }

  return cotaFreeAposCadastro(periodoVisitanteOuFree, bonusGeracaoUsado);
}
