import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { admins, demoCredentials, projects } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { expectStatus, hostedOrigin, hostedSession } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const directory = await mkdtemp(join(tmpdir(), 'astrak-pdf-check-'));
const file = join(directory, 'review.pdf');
try {
  const { passwords } = await demoCredentials();
  const session = await hostedSession(admins[0], passwords);
  const projectId = projects[0].project.id;
  const preview = await session.json('/reports?type=EQUIPMENT_INVENTORY&pageSize=100&projectId=' + projectId);
  const exportResponse = await session.call('/report-exports', { method: 'POST', body: {
    type: 'EQUIPMENT_INVENTORY', format: 'PDF', filters: { projectId },
  } });
  await expectStatus(exportResponse, 200, 'Scoped PDF export');
  await writeFile(file, Buffer.from(await exportResponse.arrayBuffer()), { flag: 'wx', mode: 0o600 });
  const extractor = 'import sys; from pypdf import PdfReader; print("\\n".join(page.extract_text() for page in PdfReader(sys.argv[1]).pages))';
  const { stdout } = await promisify(execFile)('python', ['-X', 'utf8', '-c', extractor, file], { windowsHide: true, timeout: 30_000 });
  const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
  const pieces = normalize(stdout).split(/\bRecord (\d+)\s+/);
  assert.equal((pieces.length - 1) / 2, preview.meta.total);
  const { rows, columns } = preview.data;
  const display = (value) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  for (let index = 0; index < rows.length; index += 1) {
    assert.equal(Number(pieces[index * 2 + 1]), index + 1);
    assert.equal(pieces[index * 2 + 2]?.trim(), normalize(columns.map(({ key, label }) => `${label}: ${display(rows[index][key])}`).join(' ')));
  }
  assert.equal(rows.length, await db.equipment.count({ where: { currentProjectId: projectId } }));
  console.log(JSON.stringify({ rows: rows.length, columns: columns.length, comparedFields: rows.length * columns.length }));
} finally {
  await unlink(file).catch(() => {});
  await rmdir(directory);
  await db.$disconnect();
}
