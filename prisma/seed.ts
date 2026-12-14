import "dotenv/config";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient, PapelUsuario, TipoLicenca } from "../src/generated/prisma/client";
import { hashSync } from "bcryptjs";

const databaseUrl = process.env.DATABASE_URL;
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;

if (!databaseUrl) {
  throw new Error("DATABASE_URL não está configurada.");
}

if (!adminEmail || !adminPassword) {
  throw new Error("ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórias.");
}

const adminEmailConfigurado = adminEmail;
const adminPasswordConfigurada = adminPassword;
const senhaAdmin = hashSync(adminPasswordConfigurada, 12);

const adapter = new PrismaNeon({ connectionString: databaseUrl });
const prisma = new PrismaClient({ adapter });

async function main(): Promise<void> {
  const empresa = await prisma.empresa.upsert({
    where: { id: "empresa-principal" },
    update: { nome: "Time em Campo" },
    create: {
      id: "empresa-principal",
      nome: "Time em Campo",
      quantidadeFuncionarios: 0,
      fluxoDiario: 0,
      fluxoSemanal: 0,
      fluxoMensal: 0,
      fuso: "America/Cuiaba",
    },
  });

  await prisma.usuario.upsert({
    where: { email: adminEmailConfigurado },
    update: { senhaHash: senhaAdmin, papel: PapelUsuario.ADMIN },
    create: {
      email: adminEmailConfigurado,
      senhaHash: senhaAdmin,
      papel: PapelUsuario.ADMIN,
      empresaId: empresa.id,
    },
  });

  const licencaAtiva = await prisma.licenca.findFirst({
    where: { empresaId: empresa.id, ativa: true },
  });

  if (!licencaAtiva) {
    await prisma.licenca.create({
      data: {
        empresaId: empresa.id,
        tipo: TipoLicenca.EXECUTIVA,
        inicio: new Date(),
        fim: new Date("2099-12-31T23:59:59.999Z"),
        ativa: true,
      },
    });
  }

  const regras = [
    {
      id: "jornada-ate-2026-12-15",
      inicioVigencia: new Date("2020-01-01T00:00:00.000Z"),
      fimVigencia: new Date("2026-12-15T23:59:59.999Z"),
      maximoSemanal: 44,
      maximoDiario: 8,
      folgasMinimasSemana: 1,
    },
    {
      id: "jornada-2026-12-16-a-2027-12-15",
      inicioVigencia: new Date("2026-12-16T00:00:00.000Z"),
      fimVigencia: new Date("2027-12-15T23:59:59.999Z"),
      maximoSemanal: 42,
      maximoDiario: 8,
      folgasMinimasSemana: 2,
    },
    {
      id: "jornada-a-partir-2027-12-16",
      inicioVigencia: new Date("2027-12-16T00:00:00.000Z"),
      fimVigencia: null,
      maximoSemanal: 40,
      maximoDiario: 8,
      folgasMinimasSemana: 2,
    },
  ];

  for (const regra of regras) {
    await prisma.regraJornada.upsert({
      where: { id: regra.id },
      update: regra,
      create: regra,
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error("Falha ao executar o seed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
