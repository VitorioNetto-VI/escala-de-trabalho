CREATE TYPE "PapelUsuario" AS ENUM ('GESTOR', 'ADMIN');
CREATE TYPE "TipoLicenca" AS ENUM ('FREE', 'EXECUTIVA');
CREATE TYPE "Senioridade" AS ENUM ('JUNIOR', 'PLENO', 'SENIOR');
CREATE TYPE "TipoEscalaItem" AS ENUM ('TRABALHO', 'FOLGA');

CREATE TABLE "Empresa" (
  "id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "quantidadeFuncionarios" INTEGER NOT NULL,
  "fluxoDiario" INTEGER NOT NULL,
  "fluxoSemanal" INTEGER NOT NULL,
  "fluxoMensal" INTEGER NOT NULL,
  "fuso" TEXT NOT NULL,
  "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadaEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Empresa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Usuario" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "senhaHash" TEXT NOT NULL,
  "papel" "PapelUsuario" NOT NULL,
  "empresaId" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");
CREATE INDEX "Usuario_empresaId_idx" ON "Usuario"("empresaId");
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Licenca" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "tipo" "TipoLicenca" NOT NULL,
  "inicio" TIMESTAMP(3) NOT NULL,
  "fim" TIMESTAMP(3) NOT NULL,
  "ativa" BOOLEAN NOT NULL DEFAULT true,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Licenca_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Licenca_empresaId_ativa_idx" ON "Licenca"("empresaId", "ativa");
CREATE INDEX "Licenca_inicio_fim_idx" ON "Licenca"("inicio", "fim");
ALTER TABLE "Licenca" ADD CONSTRAINT "Licenca_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "HistoricoLicenca" (
  "id" TEXT NOT NULL,
  "licencaAnteriorId" TEXT,
  "licencaNovaId" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "observacao" TEXT,
  "alteradaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HistoricoLicenca_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HistoricoLicenca_licencaNovaId_idx" ON "HistoricoLicenca"("licencaNovaId");
CREATE INDEX "HistoricoLicenca_adminId_idx" ON "HistoricoLicenca"("adminId");
ALTER TABLE "HistoricoLicenca" ADD CONSTRAINT "HistoricoLicenca_licencaAnteriorId_fkey"
  FOREIGN KEY ("licencaAnteriorId") REFERENCES "Licenca"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HistoricoLicenca" ADD CONSTRAINT "HistoricoLicenca_licencaNovaId_fkey"
  FOREIGN KEY ("licencaNovaId") REFERENCES "Licenca"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Funcionario" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "cargaHorariaSemanal" INTEGER NOT NULL,
  "funcao" TEXT NOT NULL,
  "idade" INTEGER NOT NULL,
  "contato" TEXT NOT NULL,
  "tempoEmpresaMeses" INTEGER NOT NULL,
  "senioridade" "Senioridade" NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Funcionario_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Funcionario_empresaId_ativo_idx" ON "Funcionario"("empresaId", "ativo");
CREATE INDEX "Funcionario_empresaId_funcao_idx" ON "Funcionario"("empresaId", "funcao");
ALTER TABLE "Funcionario" ADD CONSTRAINT "Funcionario_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Escala" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "mes" INTEGER NOT NULL,
  "ano" INTEGER NOT NULL,
  "dataInicial" TIMESTAMP(3) NOT NULL,
  "dataFinal" TIMESTAMP(3) NOT NULL,
  "modelo" TEXT NOT NULL,
  "regraAplicada" TEXT NOT NULL,
  "versao" INTEGER NOT NULL DEFAULT 1,
  "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadaEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Escala_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Escala_empresaId_mes_ano_versao_key"
  ON "Escala"("empresaId", "mes", "ano", "versao");
CREATE INDEX "Escala_empresaId_dataInicial_dataFinal_idx"
  ON "Escala"("empresaId", "dataInicial", "dataFinal");
ALTER TABLE "Escala" ADD CONSTRAINT "Escala_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EscalaItem" (
  "id" TEXT NOT NULL,
  "escalaId" TEXT NOT NULL,
  "funcionarioId" TEXT NOT NULL,
  "nomeFuncionario" TEXT NOT NULL,
  "funcaoFuncionario" TEXT NOT NULL,
  "data" TIMESTAMP(3) NOT NULL,
  "tipo" "TipoEscalaItem" NOT NULL,
  "entrada" TEXT,
  "saida" TEXT,
  "intervalo" INTEGER,
  "minutos" INTEGER NOT NULL,
  CONSTRAINT "EscalaItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EscalaItem_escalaId_data_idx" ON "EscalaItem"("escalaId", "data");
CREATE INDEX "EscalaItem_funcionarioId_data_idx" ON "EscalaItem"("funcionarioId", "data");
ALTER TABLE "EscalaItem" ADD CONSTRAINT "EscalaItem_escalaId_fkey"
  FOREIGN KEY ("escalaId") REFERENCES "Escala"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EscalaItem" ADD CONSTRAINT "EscalaItem_funcionarioId_fkey"
  FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "UsoGeracao" (
  "id" TEXT NOT NULL,
  "visitanteHash" TEXT,
  "empresaId" TEXT,
  "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "escalaId" TEXT,
  CONSTRAINT "UsoGeracao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UsoGeracao_visitanteHash_data_idx" ON "UsoGeracao"("visitanteHash", "data");
CREATE INDEX "UsoGeracao_empresaId_data_idx" ON "UsoGeracao"("empresaId", "data");

CREATE TABLE "RegraJornada" (
  "id" TEXT NOT NULL,
  "empresaId" TEXT,
  "inicioVigencia" TIMESTAMP(3) NOT NULL,
  "fimVigencia" TIMESTAMP(3),
  "maximoSemanal" INTEGER NOT NULL,
  "maximoDiario" INTEGER NOT NULL,
  "folgasMinimasSemana" INTEGER NOT NULL,
  CONSTRAINT "RegraJornada_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RegraJornada_empresaId_inicioVigencia_idx"
  ON "RegraJornada"("empresaId", "inicioVigencia");
ALTER TABLE "RegraJornada" ADD CONSTRAINT "RegraJornada_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "RascunhoImportacao" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "dadosRecebidos" JSONB NOT NULL,
  "expiraEm" TIMESTAMP(3) NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RascunhoImportacao_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RascunhoImportacao_tokenHash_key" ON "RascunhoImportacao"("tokenHash");
CREATE INDEX "RascunhoImportacao_expiraEm_idx" ON "RascunhoImportacao"("expiraEm");

CREATE INDEX "Empresa_nome_idx" ON "Empresa"("nome");

CREATE VIEW "vw_licenca_empresa" AS
SELECT
  e."id" AS "empresaId",
  e."nome" AS "nomeEmpresa",
  l."tipo" AS "tipoLicenca",
  CASE
    WHEN l."ativa" = false OR l."fim" < CURRENT_TIMESTAMP THEN 'INATIVA'
    WHEN l."inicio" > CURRENT_TIMESTAMP THEN 'FUTURA'
    ELSE 'ATIVA'
  END AS "situacao",
  l."inicio" AS "inicio",
  l."fim" AS "validade"
FROM "Empresa" e
LEFT JOIN "Licenca" l
  ON l."empresaId" = e."id"
 AND l."ativa" = true
 AND l."id" = (
   SELECT l2."id"
   FROM "Licenca" l2
   WHERE l2."empresaId" = e."id"
   ORDER BY l2."inicio" DESC, l2."criadoEm" DESC
   LIMIT 1
 );
