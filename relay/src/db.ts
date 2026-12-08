import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

import { env } from './env.ts';

export const sql = postgres(env.DATABASE_URL, { max: 10, onnotice: () => {} });

// Plain SQL files applied in name order, each once, inside a transaction.
export async function migrate() {
  await sql`create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())`;
  const dir = new URL('./migrations/', import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const name of files) {
    const [done] = await sql`select 1 from migrations where name = ${name}`;
    if (done) continue;
    const text = await readFile(new URL(name, dir), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into migrations (name) values (${name})`;
    });
    console.log(`migrated ${name}`);
  }
}
