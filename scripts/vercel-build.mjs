// Build para Vercel: genera Prisma, aplica migraciones, carga los datos de ejemplo
// SÓLO si la base está vacía (nunca borra datos existentes) y compila Next.js.
import { execSync } from "node:child_process";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });
// Las migraciones necesitan la conexión directa (sin pooler) de Neon/Supabase.
const directa = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!directa) throw new Error("Falta DATABASE_URL: conectá una base PostgreSQL al proyecto.");

run("npx prisma generate");

// Las vistas previas de los pull requests pueden compartir la base con producción: nunca migran ni
// cargan datos, para que una migración todavía no aprobada no cambie la base de la app en uso.
if (process.env.VERCEL_ENV === "preview") {
  console.log("Vista previa: no se aplican migraciones ni datos de ejemplo (la base puede ser la de producción).");
  run("npx next build");
  process.exit(0);
}

run("npx prisma migrate deploy", { DATABASE_URL: directa });

const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient({ datasources: { db: { url: directa } } });
const usuarios = await prisma.usuario.count();
await prisma.$disconnect();
if (usuarios === 0) {
  console.log("Base vacía: cargando datos de ejemplo...");
  run("npx tsx prisma/seed.ts", { DATABASE_URL: directa, SEED: "1" });
} else {
  console.log(`La base ya tiene ${usuarios} usuarios: no se cargan datos de ejemplo.`);
}
run("npx next build");
