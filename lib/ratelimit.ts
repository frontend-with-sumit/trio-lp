import { query } from "./db";

/** Counts one attempt for `key` in a fixed window. Returns the count including this one. */
export async function hit(key: string, windowSeconds: number): Promise<number> {
  const rows = await query<{ count: number }>(
    `INSERT INTO attempt (key, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       window_start = CASE WHEN attempt.window_start < now() - make_interval(secs => $2) THEN now() ELSE attempt.window_start END,
       count        = CASE WHEN attempt.window_start < now() - make_interval(secs => $2) THEN 1 ELSE attempt.count + 1 END
     RETURNING count`,
    [key, windowSeconds],
  );
  return rows[0].count;
}

/** Current count for `key` without counting a new attempt (0 if the window has lapsed). */
export async function peek(key: string, windowSeconds: number): Promise<number> {
  const rows = await query<{ count: number }>(
    `SELECT count FROM attempt WHERE key = $1 AND window_start >= now() - make_interval(secs => $2)`,
    [key, windowSeconds],
  );
  return rows[0]?.count ?? 0;
}

export async function clear(key: string) {
  await query("DELETE FROM attempt WHERE key = $1", [key]);
}
