import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, equipment, inspectionDocument } from './review-fixtures.js';
import { expectStatus, hostedOrigin, hostedSession, runHostedJob } from './hosted-review-client.js';
import { connectReview } from './review-target.js';

const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const admin = admins[0];
const browser = await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});
const api = await hostedSession(admin, passwords);
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(45000);
let attachmentId;
let projectId;
let failed = false;
try {
  await page.goto(hostedOrigin+'/login');
  await page.locator('input[type=email]').fill(admin.email);
  await page.locator('input[type=password]').fill(passwords[admin.email]);
  await page.getByRole('button',{name:'Sign In to Astrak'}).click();
  await page.waitForURL('**/dashboard');

  const fixture = equipment[0];
  const doc = inspectionDocument(fixture);
  const bytes = Buffer.from(doc.content);
  await page.goto(hostedOrigin+'/attachments');
  await page.getByRole('combobox',{name:/^Owner record/}).selectOption(fixture.data.id);
  await page.locator('input[type=file]').setInputFiles({name:doc.fileName,mimeType:'text/csv',buffer:bytes});
  const upload = page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/v1/attachments'));
  await page.getByRole('button',{name:'Upload',exact:true}).click();
  const uploaded = await upload;
  assert.equal(uploaded.status(),201);
  const attachment = (await uploaded.json()).data;
  attachmentId = attachment.id;
  assert.equal((await db.attachment.findUniqueOrThrow({where:{id:attachmentId}})).scanStatus,'QUARANTINED');
  await expectStatus(await api.call('/attachments/'+attachmentId+'/download'),409,'Quarantined download');
  const { stdout } = await promisify(execFile)(process.execPath, ['--import','tsx','scripts/scan-review-attachments.ts'], {
    env: {...process.env, ASTRAK_REVIEW_ATTACHMENT_TEST_ID:attachmentId},
    timeout:145000,
  });
  assert.match(stdout,/Verified 1 scanned and downloadable/);
  await page.reload();
  const row = page.getByRole('row').filter({hasText:doc.fileName}).first();
  await row.getByText('CLEAN',{exact:true}).waitFor();
  const downloadEvent=page.waitForEvent('download');
  await row.getByRole('button',{name:'Download'}).click();
  const download=await downloadEvent;
  assert.equal(download.suggestedFilename(),doc.fileName);
  assert.equal(createHash('sha256').update(await readFile(await download.path())).digest('hex'),createHash('sha256').update(bytes).digest('hex'));
  console.log('Attachment browser upload, quarantine denial, approved ClamAV scan, and byte-matched download passed.');

  const code='AUDIT-'+randomUUID().slice(0,8);
  const name=code+' synthetic import';
  await page.goto(hostedOrigin+'/admin/imports');
  await page.getByRole('combobox',{name:/^Record type/}).selectOption('PROJECT');
  await page.locator('input[type=file]').setInputFiles({name:'frontend-audit.csv',mimeType:'text/csv',buffer:Buffer.from(`code,name,status\n${code},${name},PLANNED\n`)});
  await page.getByRole('button',{name:'Validate',exact:true}).click();
  await page.getByRole('button',{name:'Commit validated import'}).click();
  await page.getByRole('heading',{name:'Import job'}).waitFor();
  await runHostedJob();
  await page.getByText('COMPLETED · 1 records imported',{exact:true}).waitFor({timeout:60000});
  projectId=(await db.project.findUniqueOrThrow({where:{code}})).id;
  await page.locator('.sidebar-nav a[href="/projects"]').click();
  await page.getByRole('heading',{name,exact:true}).waitFor();
  console.log('Browser CSV validation, commit, scheduler completion, Neon readback, and project-registry update passed.');
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  try {
    if (projectId) await api.json('/projects/'+projectId,{method:'PATCH',body:{status:'CANCELLED'}});
    if (attachmentId) await expectStatus(await api.call('/attachments/'+attachmentId,{method:'DELETE',body:{reason:'Clean up the synthetic frontend audit upload.'}}),204,'Attachment fixture cleanup');
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
if(failed)process.exitCode=1;
