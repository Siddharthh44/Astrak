import { createHash, randomUUID } from 'node:crypto';
import Busboy from 'busboy';
import { parse } from 'csv-parse/sync';
import { Prisma, type PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission, requireRole } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { ApiError, conflict, notFound } from '../http/errors.js';
import { validate } from '../http/validation.js';

const entityTypes = ['EQUIPMENT', 'PROJECT', 'SITE', 'OPERATING_HOUR_READING'] as const;
export type EntityType = typeof entityTypes[number];
type SourceRow = { row: number; values: Record<string, string> };
type ValidationError = { row: number; field: string; code: string; message: string };
type Report = { validationId: string; entityType: EntityType; sourceDigest: string; status: 'VALID' | 'INVALID'; rowCount: number; validRows: number; invalidRows: number; warnings: { row: number; code: string; message: string }[]; errors: ValidationError[]; expiresAt: string };
type Spool = { report: Report; rows: SourceRow[] };
const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 10_000;
const TTL_MS = 30 * 60 * 1000;
const requiredHeaders: Record<EntityType, string[]> = {
  PROJECT: ['code', 'name'], SITE: ['projectCode', 'code', 'name'],
  EQUIPMENT: ['equipmentCode', 'name', 'ownershipType'],
  OPERATING_HOUR_READING: ['equipmentCode', 'readAt', 'submittedHours'],
};
const allowedHeaders: Record<EntityType, string[]> = {
  PROJECT: ['code', 'name', 'description', 'location', 'startDate', 'expectedEndDate', 'status', 'remarks'],
  SITE: ['projectCode', 'code', 'name', 'location', 'status'],
  EQUIPMENT: ['equipmentCode', 'name', 'type', 'manufacturer', 'make', 'model', 'serialNumber', 'assetTag', 'ownershipType', 'acquiredOn', 'responsibleDepartment', 'remarks'],
  OPERATING_HOUR_READING: ['equipmentCode', 'readAt', 'submittedHours', 'projectCode', 'siteCode', 'remarks'],
};

function digest(bytes: Buffer | string): string { return createHash('sha256').update(bytes).digest('hex'); }
async function saveSpool(db: PrismaClient, ownerId: string, spool: Spool): Promise<void> {
  await cleanupExpiredImportValidations(db);
  await db.importValidation.create({ data: { id: spool.report.validationId, ownerId, expiresAt: new Date(spool.report.expiresAt), payload: spool as unknown as Prisma.InputJsonValue } });
}
export async function cleanupExpiredImportValidations(db: PrismaClient, limit = 100, onlyIds?: string[]): Promise<number> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Invalid cleanup limit.');
  if (onlyIds && (!onlyIds.length || onlyIds.some((id) => !z.string().uuid().safeParse(id).success))) throw new Error('Invalid cleanup IDs.');
  const restricted = onlyIds ? Prisma.sql`AND id::text IN (${Prisma.join(onlyIds)})` : Prisma.empty;
  return db.$executeRaw(Prisma.sql`DELETE FROM import_validations WHERE id IN (SELECT id FROM import_validations WHERE expires_at < CURRENT_TIMESTAMP ${restricted} ORDER BY expires_at,id FOR UPDATE SKIP LOCKED LIMIT ${limit})`);
}
async function loadSpool(db: Prisma.TransactionClient, ownerId: string, id: string): Promise<Spool> {
  await db.$queryRaw`SELECT id FROM import_validations WHERE id=${id}::uuid FOR UPDATE`;
  const row = await db.importValidation.findUnique({ where: { id } });
  if (!row || row.ownerId !== ownerId) throw notFound();
  if (row.expiresAt <= new Date()) throw conflict('IMPORT_VALIDATION_EXPIRED', 'Import validation has expired.');
  return row.payload as unknown as Spool;
}
async function readUpload(req: import('express').Request): Promise<{ entityType: EntityType; bytes: Buffer }> {
  if (!req.is('multipart/form-data')) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'CSV multipart upload is required.');
  if (Number(req.get('content-length') ?? 0) > MAX_CSV_BYTES + 64 * 1024) throw new ApiError(413, 'FILE_TOO_LARGE', 'CSV exceeds the import limit.');
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try { parser = Busboy({ headers: req.headers, limits: { files: 1, fields: 1, parts: 3, fileSize: MAX_CSV_BYTES, fieldSize: 64 } }); }
    catch { reject(new ApiError(400, 'VALIDATION_ERROR', 'Malformed multipart upload.')); return; }
    let entityType = '';
    let fileSeen = false;
    let truncated = false;
    let bad = false;
    const chunks: Buffer[] = [];
    parser.on('field', (name, value) => { if (name !== 'entityType' || entityType) bad = true; else entityType = value; });
    parser.on('file', (name, file, info) => {
      if (name !== 'file' || fileSeen || info.mimeType !== 'text/csv' || !(info.filename ?? '').toLowerCase().endsWith('.csv')) bad = true;
      fileSeen = true;
      file.on('data', (chunk: Buffer) => chunks.push(chunk));
      file.on('limit', () => { truncated = true; });
      file.on('error', () => { bad = true; });
    });
    for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit'] as const) parser.on(event, () => { bad = true; });
    parser.on('error', () => reject(new ApiError(400, 'VALIDATION_ERROR', 'Malformed multipart upload.')));
    req.once('aborted', () => reject(new ApiError(400, 'VALIDATION_ERROR', 'Upload interrupted.')));
    parser.on('close', () => {
      if (truncated) { reject(new ApiError(413, 'FILE_TOO_LARGE', 'CSV exceeds the import limit.')); return; }
      if (bad || !fileSeen || !entityTypes.includes(entityType as EntityType)) { reject(new ApiError(400, 'VALIDATION_ERROR', 'Invalid import upload.')); return; }
      resolve({ entityType: entityType as EntityType, bytes: Buffer.concat(chunks) });
    });
    req.pipe(parser);
  });
}

function parseRows(bytes: Buffer, type: EntityType): SourceRow[] {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); }
  catch { throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'CSV must be UTF-8 text.'); }
  if (!text || text.includes('\0')) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'CSV content is invalid.');
  let records: string[][];
  try { records = parse(text, { skip_empty_lines: true, relax_quotes: false, bom: true }) as string[][]; }
  catch { throw new ApiError(400, 'VALIDATION_ERROR', 'CSV syntax is invalid.'); }
  if (!records.length) throw new ApiError(400, 'VALIDATION_ERROR', 'CSV header is missing.');
  const headers = records[0]!.map((x) => x.trim());
  if (new Set(headers).size !== headers.length || requiredHeaders[type].some((h) => !headers.includes(h)) || headers.some((h) => !allowedHeaders[type].includes(h))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'CSV headers do not match the selected entity type.');
  }
  if (records.length - 1 > MAX_ROWS) throw new ApiError(413, 'FILE_TOO_LARGE', 'CSV has too many rows.');
  return records.slice(1).map((values, index) => {
    if (values.length !== headers.length) throw new ApiError(400, 'VALIDATION_ERROR', `CSV column count differs at row ${index + 2}.`);
    return { row: index + 2, values: Object.fromEntries(headers.map((header, i) => [header, values[i]!.trim()])) };
  });
}

function validateRows(rows: SourceRow[], type: EntityType): ValidationError[] {
  const errors: ValidationError[] = [];
  const seen = new Set<string>();
  const seenSerials = new Set<string>();
  const seenTags = new Set<string>();
  const add = (row: number, field: string, code: string, message: string) => errors.push({ row, field, code, message });
  for (const { row, values } of rows) {
    for (const field of requiredHeaders[type]) if (!values[field]) add(row, field, 'REQUIRED', `${field} is required.`);
    for (const [field, value] of Object.entries(values)) if (value.length > 2000) add(row, field, 'TOO_LONG', `${field} is too long.`);
    const key = type === 'SITE' ? `${values.projectCode}:${values.code}` : type === 'OPERATING_HOUR_READING' ? `${values.equipmentCode}:${values.readAt}` : (values.code ?? values.equipmentCode ?? '');
    if (seen.has(key)) add(row, 'code', 'DUPLICATE_SOURCE', 'The source contains a duplicate key.');
    seen.add(key);
    if (type === 'EQUIPMENT' && values.ownershipType && !['OWNED', 'LEASED', 'HIRED'].includes(values.ownershipType)) add(row, 'ownershipType', 'INVALID_ENUM', 'Unknown ownership type.');
    if (type === 'PROJECT' && values.status && !['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].includes(values.status)) add(row, 'status', 'INVALID_ENUM', 'Unknown project status.');
    if (type === 'SITE' && values.status && !['ACTIVE', 'INACTIVE', 'CLOSED'].includes(values.status)) add(row, 'status', 'INVALID_ENUM', 'Unknown site status.');
    const limits: Record<string, number> = { code: type === 'EQUIPMENT' ? 80 : 40, equipmentCode: 80, projectCode: 40, siteCode: 40, name: 200, type: 80, ownershipType: 40, serialNumber: 120, assetTag: 120 };
    for (const [field, max] of Object.entries(limits)) if (values[field] && values[field].length > max) add(row, field, 'TOO_LONG', `${field} exceeds ${max} characters.`);
    for (const field of ['startDate', 'expectedEndDate', 'acquiredOn']) if (values[field]) {
      const parsed = new Date(`${values[field]}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values[field]) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== values[field]) add(row, field, 'INVALID_DATE', 'Expected a valid YYYY-MM-DD date.');
    }
    if (type === 'EQUIPMENT') {
      if (values.serialNumber) { if (seenSerials.has(values.serialNumber)) add(row, 'serialNumber', 'DUPLICATE_SOURCE', 'Serial number is repeated in source.'); seenSerials.add(values.serialNumber); }
      if (values.assetTag) { if (seenTags.has(values.assetTag)) add(row, 'assetTag', 'DUPLICATE_SOURCE', 'Asset tag is repeated in source.'); seenTags.add(values.assetTag); }
    }
    if (type === 'OPERATING_HOUR_READING') {
      if (values.readAt && !Number.isFinite(Date.parse(values.readAt))) add(row, 'readAt', 'INVALID_DATE', 'Expected a timestamp.');
      if (values.submittedHours && (!Number.isFinite(Number(values.submittedHours)) || Number(values.submittedHours) < 0)) add(row, 'submittedHours', 'INVALID_NUMBER', 'Expected nonnegative hours.');
    }
  }
  return errors;
}

async function validateReferences(db: PrismaClient, rows: SourceRow[], type: EntityType): Promise<ValidationError[]> {
  const errors: ValidationError[] = [];
  const add = (row: number, field: string, code: string, message: string) => errors.push({ row, field, code, message });
  if (type === 'PROJECT') {
    const codes = rows.map((x) => x.values.code).filter((x): x is string => !!x);
    const existing = new Set((await db.project.findMany({ where: { code: { in: codes } }, select: { code: true } })).map((x) => x.code));
    for (const source of rows) if (existing.has(source.values.code ?? '')) add(source.row, 'code', 'ALREADY_EXISTS', 'Project code already exists.');
  } else if (type === 'SITE') {
    const projectCodes = [...new Set(rows.map((x) => x.values.projectCode).filter((x): x is string => !!x))];
    const projects = await db.project.findMany({ where: { code: { in: projectCodes } }, select: { id: true, code: true } });
    const projectByCode = new Map(projects.map((x) => [x.code, x.id]));
    const sites = await db.site.findMany({ where: { projectId: { in: projects.map((x) => x.id) } }, select: { projectId: true, code: true } });
    const existing = new Set(sites.map((x) => `${x.projectId}:${x.code}`));
    for (const source of rows) {
      const projectId = projectByCode.get(source.values.projectCode ?? '');
      if (!projectId) add(source.row, 'projectCode', 'REFERENCE_MISSING', 'Project code does not exist.');
      else if (existing.has(`${projectId}:${source.values.code}`)) add(source.row, 'code', 'ALREADY_EXISTS', 'Site code already exists in project.');
    }
  } else if (type === 'EQUIPMENT') {
    const codes = rows.map((x) => x.values.equipmentCode).filter((x): x is string => !!x);
    const serials = rows.map((x) => x.values.serialNumber).filter((x): x is string => !!x);
    const tags = rows.map((x) => x.values.assetTag).filter((x): x is string => !!x);
    const existing = await db.equipment.findMany({ where: { OR: [{ equipmentCode: { in: codes } }, { serialNumber: { in: serials } }, { assetTag: { in: tags } }] }, select: { equipmentCode: true, serialNumber: true, assetTag: true } });
    const existingCodes = new Set(existing.map((x) => x.equipmentCode));
    const existingSerials = new Set(existing.map((x) => x.serialNumber));
    const existingTags = new Set(existing.map((x) => x.assetTag));
    for (const source of rows) {
      if (existingCodes.has(source.values.equipmentCode ?? '')) add(source.row, 'equipmentCode', 'ALREADY_EXISTS', 'Equipment code already exists.');
      if (source.values.serialNumber && existingSerials.has(source.values.serialNumber)) add(source.row, 'serialNumber', 'ALREADY_EXISTS', 'Serial number already exists.');
      if (source.values.assetTag && existingTags.has(source.values.assetTag)) add(source.row, 'assetTag', 'ALREADY_EXISTS', 'Asset tag already exists.');
    }
  } else {
    const equipmentCodes = [...new Set(rows.map((x) => x.values.equipmentCode).filter((x): x is string => !!x))];
    const knownEquipment = new Set((await db.equipment.findMany({ where: { equipmentCode: { in: equipmentCodes } }, select: { equipmentCode: true } })).map((x) => x.equipmentCode));
    const projectCodes = [...new Set(rows.map((x) => x.values.projectCode).filter((x): x is string => !!x))];
    const projects = await db.project.findMany({ where: { code: { in: projectCodes } }, select: { id: true, code: true } });
    const projectByCode = new Map(projects.map((x) => [x.code, x.id]));
    const siteCodes = [...new Set(rows.map((x) => x.values.siteCode).filter((x): x is string => !!x))];
    const sites = await db.site.findMany({ where: { projectId: { in: projects.map((x) => x.id) }, code: { in: siteCodes } }, select: { projectId: true, code: true } });
    const knownSites = new Set(sites.map((x) => `${x.projectId}:${x.code}`));
    for (const source of rows) {
      const v = source.values;
      if (v.equipmentCode && !knownEquipment.has(v.equipmentCode)) add(source.row, 'equipmentCode', 'REFERENCE_MISSING', 'Equipment code does not exist.');
      if (v.projectCode && !projectByCode.has(v.projectCode)) add(source.row, 'projectCode', 'REFERENCE_MISSING', 'Project code does not exist.');
      if (v.siteCode && (!v.projectCode || !knownSites.has(`${projectByCode.get(v.projectCode)}:${v.siteCode}`))) add(source.row, 'siteCode', 'REFERENCE_MISSING', 'Site code does not exist in project.');
    }
  }
  return errors;
}

const idParams = z.object({ validationId: z.string().uuid() }).strict();
const jobParams = z.object({ jobId: z.string().uuid() }).strict();
const commitBody = z.object({ sourceDigest: z.string().regex(/^[a-f0-9]{64}$/), idempotencyKey: z.string().trim().min(1).max(128) }).strict();
function jobDto(row: any) {
  return { id: row.id, validationId: row.validationId, entityType: row.entityType, status: row.status,
    createdAt: row.createdAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
    importedRows: row.importedRows, rejectedRows: row.rejectedRows };
}

export function createImportRouter(repository: AstrakRepository, db: PrismaClient, hostedWorkerEnabled = false) {
  const router = Router();
  const auth = requireAuth(repository);
  const admin = [auth, requireRole('ADMINISTRATOR'), requirePermission('settings.manage')] as const;
  router.post('/imports/validate', ...admin, requireCsrf, async (req, res) => {
    const upload = await readUpload(req);
    const rows = parseRows(upload.bytes, upload.entityType);
    const errors = [...validateRows(rows, upload.entityType), ...await validateReferences(db, rows, upload.entityType)];
    const invalidRows = new Set(errors.map((error) => error.row)).size;
    const report: Report = { validationId: randomUUID(), entityType: upload.entityType, sourceDigest: digest(upload.bytes),
      status: errors.length ? 'INVALID' : 'VALID', rowCount: rows.length, validRows: rows.length - invalidRows,
      invalidRows, warnings: [], errors, expiresAt: new Date(Date.now() + TTL_MS).toISOString() };
    await saveSpool(db, req.actor!.id, { report, rows });
    res.json({ data: report, meta: { requestId: req.requestId } });
  });
  router.post('/imports/:validationId/commit', ...admin, requireCsrf, validate('params', idParams), validate('body', commitBody), async (req, res) => {
    if (process.env.VERCEL && !hostedWorkerEnabled) throw new ApiError(503, 'IMPORT_WORKER_UNAVAILABLE', 'Historical import processing is unavailable on this host.');
    const { validationId } = res.locals.validated.params as z.infer<typeof idParams>;
    const input = res.locals.validated.body as z.infer<typeof commitBody>;
    const prior = await (db as any).importBatch.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (prior) {
      if (prior.sourceDigest !== input.sourceDigest) throw conflict('IMPORT_IDEMPOTENCY_CONFLICT', 'Idempotency key was used with a different source.');
      res.status(202).json({ data: jobDto(prior), meta: { requestId: req.requestId } });
      return;
    }
    const actor = req.actor!;
    let job: any;
    try { job = await db.$transaction(async (tx) => {
      await authorizeMutation(tx, actor, 'settings.manage', ['ADMINISTRATOR']);
      const spool = await loadSpool(tx, actor.id, validationId);
      if (spool.report.status !== 'VALID' || spool.report.sourceDigest !== input.sourceDigest) throw conflict('IMPORT_VALIDATION_MISMATCH', 'Import validation or source digest does not match.');
      const batches = (tx as any).importBatch;
      const existing = await batches.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) {
        if (existing.sourceDigest !== input.sourceDigest) throw conflict('IMPORT_IDEMPOTENCY_CONFLICT', 'Idempotency key was used with a different source.');
        return existing;
      }
      const batch = await batches.create({ data: { validationId, entityType: spool.report.entityType, sourceDigest: input.sourceDigest,
        idempotencyKey: input.idempotencyKey, status: 'QUEUED', validationReport: spool.report as any, importedById: actor.id,
        committedAt: new Date(), importedRows: 0, rejectedRows: 0 } });
      for (const source of spool.rows) {
        await (tx as any).importRow.create({ data: { batchId: batch.id, sourceRowNumber: source.row, sourceValues: source.values,
          sourceDigest: digest(JSON.stringify(source.values)), outcome: 'PENDING' } });
      }
      await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'HISTORICAL_IMPORT_QUEUED', resourceType: 'IMPORT_BATCH', resourceId: batch.id,
        requestId: req.requestId, outcome: 'SUCCESS', after: { entityType: spool.report.entityType, sourceDigest: input.sourceDigest, rowCount: spool.rows.length } } });
      return batch;
    }, { timeout: 120_000 }); }
    catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const replay = await db.importBatch.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (!replay) throw conflict('IMPORT_TARGET_CONFLICT', 'An imported record already exists.');
      if (replay.sourceDigest !== input.sourceDigest) throw conflict('IMPORT_IDEMPOTENCY_CONFLICT', 'Idempotency key was used with a different source.');
      job = replay;
    }
    res.status(202).json({ data: jobDto(job), meta: { requestId: req.requestId } });
  });
  router.get('/imports/jobs/:jobId', ...admin, validate('params', jobParams), async (req, res) => {
    const row = await (db as any).importBatch.findUnique({ where: { id: res.locals.validated.params.jobId } });
    if (!row) throw notFound();
    res.json({ data: jobDto(row), meta: { requestId: req.requestId } });
  });
  return router;
}

export async function importRow(tx: Prisma.TransactionClient, type: EntityType, values: Record<string, string>, actorId: string, batchId: string, row: number): Promise<string> {
  if (type === 'PROJECT') {
    if (await tx.project.findUnique({ where: { code: values.code! } })) throw conflict('IMPORT_TARGET_CONFLICT', `Project code already exists at source row ${row}.`);
    const created = await tx.project.create({ data: { code: values.code!, name: values.name!, description: values.description || null,
      location: values.location || null, startDate: values.startDate ? new Date(values.startDate) : null,
      expectedEndDate: values.expectedEndDate ? new Date(values.expectedEndDate) : null, status: (values.status || 'PLANNED') as any,
      remarks: values.remarks || null } });
    return created.id;
  }
  if (type === 'SITE') {
    const project = await tx.project.findUnique({ where: { code: values.projectCode! } });
    if (!project) throw conflict('IMPORT_REFERENCE_MISSING', `Project code is missing at source row ${row}.`);
    if (await tx.site.findUnique({ where: { projectId_code: { projectId: project.id, code: values.code! } } })) throw conflict('IMPORT_TARGET_CONFLICT', `Site code already exists at source row ${row}.`);
    const created = await tx.site.create({ data: { projectId: project.id, code: values.code!, name: values.name!, location: values.location || null,
      status: (values.status || 'ACTIVE') as any } });
    return created.id;
  }
  if (type === 'EQUIPMENT') {
    if (await tx.equipment.findUnique({ where: { equipmentCode: values.equipmentCode! } })) throw conflict('IMPORT_TARGET_CONFLICT', `Equipment code already exists at source row ${row}.`);
    const created = await tx.equipment.create({ data: { equipmentCode: values.equipmentCode!, name: values.name!, type: values.type || null,
      ownershipType: values.ownershipType!, manufacturer: values.manufacturer || null, make: values.make || null,
      model: values.model || null, serialNumber: values.serialNumber || null, assetTag: values.assetTag || null,
      acquiredOn: values.acquiredOn ? new Date(values.acquiredOn) : null, responsibleDepartment: values.responsibleDepartment || null,
      remarks: values.remarks || `Imported from batch ${batchId}.` } });
    return created.id;
  }
  const equipment = await tx.equipment.findUnique({ where: { equipmentCode: values.equipmentCode! } });
  if (!equipment) throw conflict('IMPORT_REFERENCE_MISSING', `Equipment code is missing at source row ${row}.`);
  const project = values.projectCode ? await tx.project.findUnique({ where: { code: values.projectCode } }) : null;
  if (values.projectCode && !project) throw conflict('IMPORT_REFERENCE_MISSING', `Project code is missing at source row ${row}.`);
  const site = values.siteCode && project ? await tx.site.findUnique({ where: { projectId_code: { projectId: project.id, code: values.siteCode } } }) : null;
  if (values.siteCode && !site) throw conflict('IMPORT_REFERENCE_MISSING', `Site code is missing at source row ${row}.`);
  const created = await tx.hourReading.create({ data: { equipmentId: equipment.id, readAt: new Date(values.readAt!), submittedHours: new Prisma.Decimal(values.submittedHours!),
    projectId: project?.id ?? null, siteId: site?.id ?? null, submittedById: actorId, status: 'SUBMITTED', source: 'IMPORTED',
    idempotencyKey: `import:${batchId}:${row}`, remarks: values.remarks || null } });
  return created.id;
}
