/** Prisma 6 PostgreSQL URL options; direct migration URLs are never rewritten. */
export function runtimeDatabaseUrl(raw: string, options: {connectionLimit?: number; poolTimeout?: number; connectTimeout?: number}) {
  const url = new URL(raw);
  for (const [key, value] of Object.entries({connection_limit: options.connectionLimit, pool_timeout: options.poolTimeout, connect_timeout: options.connectTimeout})) {
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('Database budgets must be positive integers.');
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}
