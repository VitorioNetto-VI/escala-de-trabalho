CREATE TABLE "RateLimitVisitante" (
  "id" TEXT NOT NULL,
  "visitanteHash" TEXT NOT NULL,
  "ipHash" TEXT NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RateLimitVisitante_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RateLimitVisitante_visitanteHash_criadoEm_idx"
  ON "RateLimitVisitante"("visitanteHash", "criadoEm");
CREATE INDEX "RateLimitVisitante_ipHash_criadoEm_idx"
  ON "RateLimitVisitante"("ipHash", "criadoEm");

ALTER TABLE "Usuario"
  ADD COLUMN "bonusGeracaoUsado" BOOLEAN NOT NULL DEFAULT false;
