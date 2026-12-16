import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from '../test/helpers/database-safety.js';

assert.ok(readDatabaseTestConfig().integrationEnabled);
assert.ok(process.env.ASTRAK_CLAMSCAN && process.env.ASTRAK_CLAM_DATABASE_DIR);
const directory = await mkdtemp(join(tmpdir(), 'astrak-worker-smoke-'));
process.env.ASTRAK_ATTACHMENT_QUARANTINE_DIR = directory;
const db = new PrismaClient();
const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async () => {},
  logger: pino({ level: 'silent' }) });
const worker = spawn(process.execPath, ['--import', 'tsx', 'scripts/run-attachment-scanner.ts'], {
  env: { ...process.env, ASTRAK_SCAN_DATABASE_URL: process.env.DATABASE_URL },
  stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true,
});
try {
  const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
  assert.equal(login.status, 200);
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const response = await request(app).post('/api/v1/attachments').set('Cookie', cookie)
    .set('X-CSRF-Token', login.body.data.csrfToken)
    .field('ownerType', 'EQUIPMENT').field('ownerId', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')
    .attach('file', Buffer.from('code,verifiedHours\nlocal-worker,100\n'), { filename: 'worker.csv', contentType: 'text/csv' });
  assert.equal(response.status, 201);
  assert.equal(response.body.data.scanStatus, 'QUARANTINED');
  const id = response.body.data.id;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if ((await db.attachment.findUniqueOrThrow({ where: { id } })).scanStatus === 'CLEAN') break;
    await setTimeout(1000);
  }
  assert.equal((await db.attachment.findUniqueOrThrow({ where: { id } })).scanStatus, 'CLEAN');
  const download = await request(app).get('/api/v1/attachments/' + id + '/download').set('Cookie', cookie);
  assert.equal(download.status, 200);
  assert.equal(await db.auditEvent.count({ where: { resourceId: id, action: 'ATTACHMENT_SCAN_COMPLETED' } }), 1);
  console.log('Automatic attachment worker passed: QUARANTINED → CLEAN, authorized download and audit event.');
} finally {
  if (worker.exitCode === null) {
    const stopped = once(worker, 'exit');
    worker.kill('SIGTERM');
    await stopped;
  }
  await db.$disconnect();
  for (const file of await readdir(directory)) await unlink(join(directory, file));
  await rmdir(directory);
}
