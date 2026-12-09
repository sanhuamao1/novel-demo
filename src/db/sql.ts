import type { DB } from '@op-engineering/op-sqlite';

/**
 * Thin typed helpers over op-sqlite. Rows come back as plain objects; repos
 * cast them to row interfaces. Keeps the `as unknown as T[]` casts in one place.
 * Both the db handle and a transaction expose `execute`, so they share helpers.
 */

export type Scalar = string | number | null;

/** Anything with `execute`: the db handle or a transaction. */
export type Executor = Pick<DB, 'execute'>;

export function queryAll<T>(db: Executor, sql: string, params: Scalar[] = []): Promise<T[]> {
  return db.execute(sql, params).then(res => (res.rows ?? []) as unknown as T[]);
}

export async function queryOne<T>(
  db: Executor,
  sql: string,
  params: Scalar[] = [],
): Promise<T | null> {
  const rows = await queryAll<T>(db, sql, params);
  return rows[0] ?? null;
}

export async function run(db: Executor, sql: string, params: Scalar[] = []): Promise<number> {
  const res = await db.execute(sql, params);
  return res.rowsAffected ?? 0;
}

export function now(): number {
  return Date.now();
}

/** Escape LIKE wildcards so user input is matched literally. */
export function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, ch => `\\${ch}`);
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Patch a row by id, skipping `undefined` fields and always bumping
 * `updated_at`. Identifiers are validated because tables/columns are inlined.
 */
export async function updateById(
  db: Executor,
  table: string,
  id: string,
  patch: Record<string, Scalar | undefined>,
): Promise<void> {
  if (!IDENTIFIER.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const sets: string[] = [];
  const params: Scalar[] = [];
  for (const [column, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }
    if (!IDENTIFIER.test(column)) {
      throw new Error(`Invalid column name: ${column}`);
    }
    sets.push(`${column} = ?`);
    params.push(value);
  }
  if (sets.length === 0) {
    return;
  }
  sets.push('updated_at = ?');
  params.push(now(), id);
  await run(db, `UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, params);
}

/** Next `sort` value placed after the current max. */
export async function nextSort(
  db: Executor,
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
