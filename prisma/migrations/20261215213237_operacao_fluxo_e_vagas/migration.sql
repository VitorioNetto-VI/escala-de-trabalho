CREATE TYPE "TipoVinculoFuncionario" AS ENUM (
  'EFETIVO',
  'CONTRATACAO_SIMULADA',
  'FREELANCER_SIMULADO'
);

ALTER TABLE "Empresa"
  ADD COLUMN "diasAbertos" JSONB,
  ADD COLUMN "horariosFuncionamento" JSONB,
  ADD COLUMN "fluxoPorDia" JSONB,
  ADD COLUMN "fluxoPorSemana" JSONB,
  ADD COLUMN "fluxoPorMes" JSONB;

ALTER TABLE "Funcionario"
  ALTER COLUMN "nome" DROP NOT NULL,
  ALTER COLUMN "funcao" DROP NOT NULL,
  ALTER COLUMN "idade" DROP NOT NULL,
  ALTER COLUMN "contato" DROP NOT NULL,
  ALTER COLUMN "tempoEmpresaMeses" DROP NOT NULL,
  ALTER COLUMN "senioridade" DROP NOT NULL,
  ADD COLUMN "tipoVinculo" "TipoVinculoFuncionario" NOT NULL DEFAULT 'EFETIVO';

ALTER TABLE "EscalaItem"
  ALTER COLUMN "funcaoFuncionario" DROP NOT NULL,
  ADD COLUMN "tipoVinculoFuncionario" "TipoVinculoFuncionario" NOT NULL DEFAULT 'EFETIVO';
