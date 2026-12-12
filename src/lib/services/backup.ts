/**
 * Database backups — a consistent snapshot of the SQLite database written to
 * <db folder>/backups (never inside public/). Used by the AI db_backup tool and
 * before destructive admin actions such as removing demo data.
 */
import path from "path";
import { mkdir, stat } from "fs/promises";
import { db } from "@/lib/core/db";

/** SQLite file behind DATABASE_URL (db.ts has already normalised it to an absolute file: URL at import) */
function sqliteFilePath(): string {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) throw new Error("Database backup is only supported for the SQLite file database");
  return path.resolve(url.slice("file:".length).split("?")[0]);
}

/** Write a backup and return its absolute path and size in bytes. */
export async function createDatabaseBackup(label = "backup"): Promise<{ path: string; bytes: number }> {
  const dbFile = sqliteFilePath();
  const dir = path.join(path.dirname(dbFile), "backups"); // default DATABASE_URL → <root>/db/backups
  const publicDir = path.resolve(process.cwd(), "public");
  const rel = path.relative(publicDir, dir);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) throw new Error("Refusing to write a backup inside public/");
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  await db.$executeRawUnsafe("VACUUM INTO ?", target); // consistent snapshot; bound parameter, no quoting
  const { size } = await stat(target);
  return { path: target, bytes: size };
}
