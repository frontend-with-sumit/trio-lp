// Applies migrations/*.sql in order, then seeds shop_settings from INITIAL_PIN
// (first run only). Usage: node --env-file=.env.local scripts/migrate.mjs
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import bcrypt from "bcryptjs";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new pg.Client({ connectionString: url });
await client.connect();

await client.query(
  "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
);
const dir = path.join(process.cwd(), "migrations");
const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  const done = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [f]);
  if (done.rowCount) continue;
  const sql = await readFile(path.join(dir, f), "utf8");
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
    await client.query("COMMIT");
    console.log("applied", f);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

const seeded = await client.query("SELECT 1 FROM shop_settings WHERE id = 1");
if (!seeded.rowCount) {
  const pin = process.env.INITIAL_PIN;
  if (!pin || !/^\d{4,12}$/.test(pin)) throw new Error("INITIAL_PIN must be 4 to 12 digits for the first seed");
  await client.query("INSERT INTO shop_settings (id, pin_hash, pin_version) VALUES (1, $1, 1)", [
    await bcrypt.hash(pin, 10),
  ]);
  console.log("seeded shop_settings from INITIAL_PIN");
}
await client.end();
