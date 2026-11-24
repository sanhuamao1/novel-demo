import type { DB } from '@op-engineering/op-sqlite';

/**
 * Thin typed helpers over op-sqlite. Rows come back as plain objects; repos
 * cast them to row interfaces. Keeps the `as unknown as T[]` casts in one place.
 */

export type Scalar = string | number | null;

export function queryAll<T>(db: DB, sql: string, params: Scalar[] = []): Promise<T[]> {
  return db.execute(sql, params).then(res => (res.rows ?? []) as unknown as T[]);
}

export async function queryOne<T>(
  db: DB,
  sql: string,
  params: Scalar[] = [],
): Promise<T | null> {
  const rows = await queryAll<T>(db, sql, params);
  return rows[0] ?? null;
}

export async function run(db: DB, sql: string, params: Scalar[] = []): Promise<number> {
  const res = await db.execute(sql, params);
  return res.rowsAffected ?? 0;
}

export function now(): number {
  return Date.now();
}

/** Next `sort` value placed after the current max. */
export async function nextSort(
  db: DB,
  table: string,
  where: string,
  params: Scalar[] = [],
): Promise<number> {
  const row = await queryOne<{ max_sort: number | null }>(
    db,
    `SELECT MAX(sort) AS max_sort FROM ${table} WHERE ${where}`,
    params,
  );
  return (row?.max_sort ?? -1) + 1;
}
