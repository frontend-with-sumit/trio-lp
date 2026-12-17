import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { env } from "./config";

// Pooled TCP driver: stamping needs a real transaction with a row lock.
// Created on first use, not at import, so `next build` works without DATABASE_URL.
const g = globalThis as unknown as { __pool?: Pool };
export function getPool(): Pool {
  return (g.__pool ??= new Pool({ connectionString: env.databaseUrl, max: 5 }));
}

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await getPool().query<T>(text, params)).rows;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
