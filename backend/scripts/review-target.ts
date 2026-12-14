import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

export const review = {
  project: 'sparkling-grass-96353908', branch: 'br-wispy-sunset-b3dp9jzg', database: 'astrak_review',
  endpoint: 'ep-bitter-rice-b3dn3my3.c-4.ap-southeast-1.aws.neon.tech',
  migrator: 'astrak_review_migrator', runtime: 'astrak_review_runtime',
} as const;

// Existing review records from 10 Dec. The deployed objects were compared with a fresh
// replay of all 15 migrations. Do not rewrite the original ledger entries.
const reviewedChecksums: Record<string, string> = {
  '20261207010000_phase5_invitations': 'c39b7ce9b9b47f1ac68c14b6959992f9a9d1d99648ba300b16f041e29d0e0bfe',
  '20261207020000_corporate_identity': '5f9a6b69dc1237238bd2140c2cbccc1e05802d3f7b4ac7d4a7d5b624be77a0d6',
};
const replayedChecksums: Record<string, string> = {
  '20261207010000_phase5_invitations': '1fb8a1d8c5dede0d2b717028290f716cb5df3312249b3d670bbe8a83c82817ea',
  '20261207020000_corporate_identity': '1d774343bceb33c546e49e415ac95ffe2efc309c7bde96713be2abc08b37bfa9',
};

async function verifyIdentityMigrationObjects(db: PrismaClient) {
  const [result] = await db.$queryRaw<Array<{ valid: boolean }>>`
    SELECT (SELECT NOT attnotnull FROM pg_attribute WHERE attrelid = 'public.users'::regclass AND attname = 'password_hash')
      AND (SELECT attnotnull AND format_type(atttypid,atttypmod) = 'character varying(20)' AND atthasdef
           FROM pg_attribute WHERE attrelid = 'public.users'::regclass AND attname = 'auth_mode')
      AND (SELECT count(*) = 3 FROM pg_index WHERE indrelid IN ('public.users'::regclass, 'public.invitations'::regclass, 'public.external_identities'::regclass)
           AND indexrelid::regclass::text IN ('users_email_lower_key','invitations_token_hash_key','external_identities_issuer_subject_key')
           AND indisvalid AND indisunique)
      AND (SELECT count(*) = 3 FROM pg_constraint WHERE conrelid IN ('public.users'::regclass, 'public.invitations'::regclass, 'public.external_identities'::regclass)
           AND conname IN ('users_auth_mode_check','invitations_user_id_fkey','external_identities_user_id_fkey') AND convalidated) AS valid`;
  return result?.valid === true;
}

export function reviewUrl(kind: 'runtime' | 'migrator') {
  const key = kind === 'runtime' ? 'DATABASE_URL' : 'DIRECT_URL';
  const hostname = kind === 'runtime' ? review.endpoint.replace('.', '-pooler.') : review.endpoint;
  const raw = process.env[key];
  let url: URL;
  try { url = new URL(raw ?? ''); } catch { throw new Error(`${key} is required for the Astrak review database.`); }
  const supportedParameters = new Set(['sslmode', 'channel_binding', 'connection_limit', 'connect_timeout', 'pool_timeout', 'pgbouncer']);
  if (!raw || !['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== hostname ||
    url.pathname !== `/${review.database}` || url.username !== review[kind] || !url.password ||
    !['', '5432'].includes(url.port) || url.hash ||
    !['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') ?? '') ||
    [...url.searchParams.keys()].some(key => !supportedParameters.has(key) || url.searchParams.getAll(key).length !== 1)) {
    throw new Error(`${key} does not identify the approved ${kind} review connection.`);
  }
  return raw;
}

export async function connectReview(kind: 'runtime' | 'migrator') {
  const db = new PrismaClient({ datasourceUrl: reviewUrl(kind) });
  try {
    const [identity] = await db.$queryRaw<Array<{ database: string; role: string; version: string; project: string; branch: string; endpointId: string }>>`
      SELECT current_database() AS database, current_user::text AS role, current_setting('server_version') AS version,
        current_setting('neon.project_id') AS project, current_setting('neon.branch_id') AS branch,
        current_setting('neon.endpoint_id') AS "endpointId"`;
    if (identity?.database !== review.database || identity.role !== review[kind] || identity.project !== review.project ||
      identity.branch !== review.branch || identity.endpointId !== review.endpoint.split('.')[0]) throw new Error('Review SQL identity mismatch.');
    return { db, identity };
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
}

export async function migrationEvidence(db: PrismaClient) {
  const directory = new URL('../prisma/migrations/', import.meta.url);
  const expected = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const rows = await db.$queryRaw<Array<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }>>`
    SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations ORDER BY migration_name`;
  const objectsVerified = rows.some(row => reviewedChecksums[row.migration_name] === row.checksum) && await verifyIdentityMigrationObjects(db);
  return Promise.all(expected.map(async name => {
    const source = await readFile(new URL(`${name}/migration.sql`, directory), 'utf8');
    const lf = source.replaceAll('\r\n', '\n');
    const checksums = [source, lf, lf.replaceAll('\n', '\r\n')].map(value => createHash('sha256').update(value).digest('hex'));
    const current = rows.filter(row => row.migration_name === name && !row.rolled_back_at);
    let result = 'failed or checksum mismatch';
    if (!current.length) result = 'pending';
    if (current.length === 1 && current[0].finished_at) {
      if (checksums.includes(current[0].checksum)) result = 'verified';
      else if (objectsVerified && reviewedChecksums[name] === current[0].checksum && checksums.includes(replayedChecksums[name])) result = 'verified by schema replay';
    }
    return { name, result };
  })).then(results => [...results, ...rows.filter(row => !expected.includes(row.migration_name) && !row.rolled_back_at).map(row => ({ name: row.migration_name, result: 'unexpected' }))]);
}
