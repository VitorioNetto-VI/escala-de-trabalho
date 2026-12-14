import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL não está configurada.");
}

const globalPrisma = globalThis as typeof globalThis & {
  timeEmCampoPrisma?: PrismaClient;
};

export const prisma =
  globalPrisma.timeEmCampoPrisma
  ?? new PrismaClient({
    adapter: new PrismaNeon({ connectionString: databaseUrl }),
  });

if (process.env.NODE_ENV !== "production") {
  globalPrisma.timeEmCampoPrisma = prisma;
}
