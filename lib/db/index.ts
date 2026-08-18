/**
 * Two drivers, one schema. PGlite runs in-process with no setup at all, which
 * means the whole product works offline on a fresh clone. Set DATABASE_URL to
 * point at a real Postgres for production; the SQL is identical either way.
 */
import fs from 'node:fs';
import path from 'node:path';

export type Row = Record<string, any>;

interface Driver {
  query(text: string, params?: any[]): Promise<{ rows: Row[] }>;
  /** Runs a whole script. Both drivers accept multiple statements at once. */
  exec(sql: string): Promise<void>;
}

let driver: Promise<Driver> | null = null;

async function makeDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;

  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: url });
    return {
      query: (text, params) => pool.query(text, params) as any,
      exec: async (sql) => {
        await pool.query(sql);
      },
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const { vector } = await import('@electric-sql/pglite/vector');
  const dir = path.join(process.cwd(), '.stray-data');
  fs.mkdirSync(dir, { recursive: true });

  const pg = new PGlite(dir, { extensions: { vector } });
  await pg.waitReady;
  return {
    query: (text, params) => pg.query(text, params ?? []) as any,
    exec: async (sql) => {
      await pg.exec(sql);
    },
  };
}

export function db(): Promise<Driver> {
  if (!driver) driver = makeDriver();
  return driver;
}

export async function query<T = Row>(text: string, params: any[] = []): Promise<T[]> {
  const d = await db();
  const res = await d.query(text, params);
  return res.rows as T[];
}

export async function one<T = Row>(text: string, params: any[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** pgvector wants a bracketed literal, not a JSON array. */
export function vec(embedding: number[]): string {
  return `[${embedding.join(',')}]`;
}

export function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

export async function migrate(): Promise<void> {
  const sql = fs.readFileSync(path.join(process.cwd(), 'lib/db/schema.sql'), 'utf8');
  const d = await db();
  await d.exec(sql);
}
