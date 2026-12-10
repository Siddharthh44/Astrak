/**
 * Loopback hosts permitted for destructive database integration tests.
 * Anything else (including Neon/production hosts) is rejected before a connection is opened.
 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

/**
 * Validate a database URL for destructive integration-test use.
 *
 * The URL must use the `postgresql`/`postgres` scheme, resolve to a loopback
 * host, and target a database whose name contains `test` or `smoke`.
 * Throws (without opening any connection) when a condition is not met.
 */
export function assertIntegrationTestDatabaseUrl(rawUrl: string | undefined | null): URL {
  if (!rawUrl) {
    throw new Error('Database integration tests require DATABASE_URL to be set to a disposable local test database.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Database integration tests require a syntactically valid DATABASE_URL.');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('Database integration tests require a postgresql:// DATABASE_URL.');
  }
  if (parsed.hostname.toLowerCase() !== '127.0.0.1' || parsed.port !== '5433') {
    throw new Error('Database integration tests require the approved PostgreSQL 19 loopback endpoint 127.0.0.1:5433.');
  }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (databaseName !== 'astrak_phase7b_regression_test') {
    throw new Error('Database integration tests require the explicitly approved astrak_phase7b_regression_test database.');
  }
  return parsed;
}

/**
 * Read the environment configuration that gates destructive database tests.
 *
 * Integration tests are strictly opt-in: `integrationEnabled` is true only when
 * ASTRAK_DB_INTEGRATION === 'true'. `skipReason` explains a disabled run and is
 * safe to log; it never includes the database URL or credentials.
 */
export function readDatabaseTestConfig(
  env: NodeJS.ProcessEnv = process.env,
): { integrationEnabled: boolean; skipReason: string | null } {
  if (env.NODE_ENV === 'production') {
    throw new Error('Database integration tests are disabled when NODE_ENV=production.');
  }
  if (env.ASTRAK_DB_INTEGRATION !== 'true') {
    return {
      integrationEnabled: false,
      skipReason: 'Set ASTRAK_DB_INTEGRATION=true to opt in to destructive database integration tests.',
    };
  }
  const seedPassword = env.ASTRAK_SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error('Set ASTRAK_SEED_PASSWORD to a synthetic password of at least 12 characters to run database integration tests.');
  }
  // An explicit opt-in with an invalid target is a configuration error, not a
  // skipped run. Throw before PrismaClient is constructed or any hook runs.
  assertIntegrationTestDatabaseUrl(env.DATABASE_URL);
  return { integrationEnabled: true, skipReason: null };
}
