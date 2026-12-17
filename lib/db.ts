import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { env } from "./config";

// Pooled TCP driver: stamping needs a real transaction with a row lock.
const g = globalThis as unknown as { __pool?: Pool };
export const pool: Pool = (g.__pool ??= new Pool({ connectionString: env.databaseUrl, max: 5 }));

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query<T>(text, params)).rows;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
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
