ALTER TABLE "Escala"
  ALTER COLUMN "dataInicial" TYPE DATE USING "dataInicial"::DATE,
  ALTER COLUMN "dataFinal" TYPE DATE USING "dataFinal"::DATE;

ALTER TABLE "EscalaItem"
  ALTER COLUMN "data" TYPE DATE USING "data"::DATE;
