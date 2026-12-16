import Busboy from 'busboy';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import type { WorkOrderRepository } from '../maintenance/repository.js';
import type { Actor } from '../http/types.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { effectivePermissions, type PermissionKey } from '../auth/policy.js';
import { ApiError, forbidden, notFound } from '../http/errors.js';
import { validate } from '../http/validation.js';
import { inScope, whereScope } from '../requirements/routes.js';
import { ATTACHMENT_MAX_BYTES, localQuarantineStorage, safeAttachmentName, validatedMedia, type QuarantineStorage } from './storage.js';
import { ownerClosure, reconcileRetention, retentionDeadline } from './retention.js';

const ownerTypes = ['EQUIPMENT', 'WORK_ORDER', 'BREAKDOWN', 'MOVEMENT', 'REQUIREMENT'] as const;
type OwnerType = typeof ownerTypes[number];
const ownerPermission: Record<OwnerType, PermissionKey> = {
  EQUIPMENT: 'equipment.read', WORK_ORDER: 'maintenance.read', BREAKDOWN: 'repairs.read',
  MOVEMENT: 'movements.read', REQUIREMENT: 'requirements.read',
};
const attachmentParams = z.object({ attachmentId: z.string().uuid() }).strict();
const deletionBody = z.object({ reason: z.string().trim().min(1).max(4000) }).strict();
const listQuery = z.object({ ownerType: z.enum(ownerTypes), ownerId: z.string().uuid() }).strict();
const fieldsSchema = z.object({ ownerType: z.enum(ownerTypes), ownerId: z.string().uuid() }).strict();
type Uploaded = { ownerType: OwnerType; ownerId: string; fileName: string; mediaType: string; bytes: Buffer };
type AttachmentRow = { id: string; ownerType: string; ownerId: string; storageKey: string; fileName: string; mediaType: string; sizeBytes: number; sha256: string; scanStatus: string; retentionUntil: Date | null; legalHold: boolean; uploadedById: string; createdAt: Date; deletedAt: Date | null };

function publicMetadata(row: AttachmentRow) {
  return {
    id: row.id, ownerType: row.ownerType, ownerId: row.ownerId, fileName: row.fileName,
    mediaType: row.mediaType, sizeBytes: row.sizeBytes, scanStatus: row.scanStatus,
    retentionUntil: row.retentionUntil?.toISOString() ?? null,
    uploadedById: row.uploadedById, createdAt: row.createdAt.toISOString(),
  };
}

async function parseMultipart(req: import('express').Request): Promise<Uploaded> {
  if (!req.is('multipart/form-data')) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use multipart/form-data for attachments.');
  const contentLength = Number(req.get('content-length') ?? 0);
  if (contentLength > ATTACHMENT_MAX_BYTES + 64 * 1024) throw new ApiError(413, 'FILE_TOO_LARGE', 'Attachment exceeds the allowed size.');
  return new Promise<Uploaded>((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({ headers: req.headers, limits: { files: 1, fields: 2, parts: 4, fileSize: ATTACHMENT_MAX_BYTES, fieldSize: 100, headerPairs: 50 } });
    } catch { reject(new ApiError(400, 'VALIDATION_ERROR', 'Malformed multipart request.')); return; }
    const fields: Record<string, string> = {};
    let fileName = '';
    let mediaType = '';
    let fileSeen = false;
    let truncated = false;
    let failure: Error | null = null;
    const chunks: Buffer[] = [];
    let size = 0;
    parser.on('field', (name, value, info) => {
      if (info.valueTruncated || info.nameTruncated || !(name === 'ownerType' || name === 'ownerId') || fields[name] !== undefined) failure = new ApiError(400, 'VALIDATION_ERROR', 'Invalid attachment fields.');
      else fields[name] = value;
    });
    parser.on('file', (name, file, info) => {
      if (name !== 'file' || fileSeen) failure = new ApiError(400, 'VALIDATION_ERROR', 'Exactly one file is required.');
      fileSeen = true;
      fileName = info.filename ?? '';
      mediaType = info.mimeType;
      file.on('data', (chunk: Buffer) => { size += chunk.length; if (size <= ATTACHMENT_MAX_BYTES) chunks.push(chunk); });
      file.on('limit', () => { truncated = true; });
      file.on('error', () => { failure = new ApiError(400, 'VALIDATION_ERROR', 'Attachment stream failed.'); });
    });
    parser.on('filesLimit', () => { failure = new ApiError(400, 'VALIDATION_ERROR', 'Exactly one file is required.'); });
    parser.on('fieldsLimit', () => { failure = new ApiError(400, 'VALIDATION_ERROR', 'Too many attachment fields.'); });
    parser.on('partsLimit', () => { failure = new ApiError(400, 'VALIDATION_ERROR', 'Too many multipart parts.'); });
    parser.on('error', () => { reject(new ApiError(400, 'VALIDATION_ERROR', 'Malformed multipart request.')); });
    req.once('aborted', () => reject(new ApiError(400, 'VALIDATION_ERROR', 'Upload was interrupted.')));
    parser.on('close', () => {
      if (failure) { reject(failure); return; }
      if (truncated) { reject(new ApiError(413, 'FILE_TOO_LARGE', 'Attachment exceeds the allowed size.')); return; }
      if (!fileSeen) { reject(new ApiError(400, 'VALIDATION_ERROR', 'Exactly one file is required.')); return; }
      const parsed = fieldsSchema.safeParse(fields);
      if (!parsed.success) { reject(new ApiError(400, 'VALIDATION_ERROR', 'Attachment owner is invalid.')); return; }
      try {
        const sanitized = safeAttachmentName(fileName);
        const bytes = Buffer.concat(chunks, size);
        const validated = validatedMedia(sanitized, mediaType, bytes);
        resolve({ ...parsed.data, fileName: sanitized, mediaType: validated, bytes });
      } catch (error) { reject(error); }
    });
    req.pipe(parser);
  });
}

async function currentActor(repository: AstrakRepository, actorId: string): Promise<Actor> {
  const user = await repository.findUserById(actorId);
  if (!user || user.status !== 'ACTIVE') throw forbidden();
  return { id: user.id, role: user.role, status: user.status, permissions: effectivePermissions(user.role, user.grants), projectIds: user.projectIds, siteIds: user.siteIds };
}

async function ownerVisible(db: PrismaClient | any, actor: Actor, type: OwnerType, id: string): Promise<boolean> {
  if (!actor.permissions.includes(ownerPermission[type])) return false;
  if (type === 'EQUIPMENT') {
    const row = await db.equipment.findUnique({ where: { id }, select: { currentProjectId: true, currentSiteId: true } });
    return Boolean(row && (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || row.currentProjectId && inScope(actor, row.currentProjectId, row.currentSiteId)));
  }
  if (type === 'WORK_ORDER') {
    const row = await db.workOrder.findUnique({ where: { id }, select: { projectId: true, siteId: true } });
    return Boolean(row && (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || row.projectId && inScope(actor, row.projectId, row.siteId)));
  }
  if (type === 'BREAKDOWN') {
    const row = await db.breakdown.findUnique({ where: { id }, select: { projectId: true, siteId: true } });
    return Boolean(row && (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || row.projectId && inScope(actor, row.projectId, row.siteId)));
  }
  if (type === 'REQUIREMENT') return Boolean(await db.requirement.findFirst({ where: { AND: [whereScope(actor), { id }] }, select: { id: true } }));
  const movement = await db.movement.findUnique({ where: { id }, select: { equipmentId: true, fromLocation: true, toLocation: true } });
  if (!movement) return false;
  const currentEquipment = await db.equipment.findUnique({ where: { id: movement.equipmentId }, select: { currentProjectId: true, currentSiteId: true } });
  if (!currentEquipment) return false;
  if (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR') return true;
  if (!currentEquipment.currentProjectId || !inScope(actor, currentEquipment.currentProjectId, currentEquipment.currentSiteId)) return false;
  return [movement.fromLocation, movement.toLocation].some((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const location = raw as { projectId?: unknown; siteId?: unknown };
    return typeof location.projectId === 'string' && inScope(actor, location.projectId, typeof location.siteId === 'string' ? location.siteId : null);
  });
}

export function createAttachmentRouter(repository: AstrakRepository, db: PrismaClient, _workOrders?: WorkOrderRepository, storage?: QuarantineStorage) {
  const router = Router();
  const auth = requireAuth(repository);
  router.get('/attachments', auth, requirePermission('attachments.read'), async (req, res) => {
    const actor = await currentActor(repository, req.actor!.id);
    const filters = Object.keys(req.query).length ? listQuery.safeParse(req.query) : null;
    if (filters && !filters.success) throw new ApiError(400, 'VALIDATION_ERROR', 'Supply a valid attachment owner type and ID.');
    const owner = filters?.data;
    if (owner && !await ownerVisible(db, actor, owner.ownerType, owner.ownerId)) throw notFound();
    const rows = await db.attachment.findMany({
      where: { deletedAt: null, ...owner },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }) as AttachmentRow[];
    const visible: ReturnType<typeof publicMetadata>[] = [];
    for (const row of rows) {
      if (owner || await ownerVisible(db, actor, row.ownerType as OwnerType, row.ownerId)) {
        visible.push(publicMetadata(row));
      }
    }
    res.json({ data: visible, meta: { requestId: req.requestId, total: visible.length } });
  });
  router.post('/attachments', auth, requirePermission('attachments.upload'), requireCsrf, async (req, res) => {
    const file = await parseMultipart(req);
    const actor = await currentActor(repository, req.actor!.id);
    if (!actor.permissions.includes('attachments.upload') || !await ownerVisible(db, actor, file.ownerType, file.ownerId)) throw notFound();
    const quarantine = storage ?? localQuarantineStorage();
    const stored = await quarantine.put(file.bytes);
    try {
      const row = await db.$transaction(async (tx) => {
        await authorizeMutation(tx, actor, 'attachments.upload');
        if (!await ownerVisible(tx, actor, file.ownerType, file.ownerId)) throw notFound();
        const closure = await ownerClosure(tx, file.ownerType, file.ownerId);
        if (!closure.exists) throw notFound();
        const created = await (tx as any).attachment.create({ data: {
          ownerType: file.ownerType, ownerId: file.ownerId, storageKey: stored.key,
          fileName: file.fileName, mediaType: file.mediaType, sizeBytes: file.bytes.length,
          sha256: stored.sha256, scanStatus: 'QUARANTINED', uploadedById: actor.id,
          retentionUntil: retentionDeadline(closure.closedAt, false),
        } });
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'ATTACHMENT_UPLOADED', resourceType: 'ATTACHMENT', resourceId: created.id,
          requestId: req.requestId, outcome: 'SUCCESS', after: { ownerType: file.ownerType, ownerId: file.ownerId, scanStatus: 'QUARANTINED', sizeBytes: file.bytes.length },
        } });
        return created as AttachmentRow;
      });
      res.status(201).json({ data: publicMetadata(row), meta: { requestId: req.requestId } });
    } catch (error) { await quarantine.remove(stored.key).catch(() => undefined); throw error; }
  });
  router.get('/attachments/:attachmentId', auth, requirePermission('attachments.read'), validate('params', attachmentParams), async (req, res) => {
    const actor = await currentActor(repository, req.actor!.id);
    const row = await db.$transaction(async (tx) => {
      const found = await tx.attachment.findUnique({ where: { id: res.locals.validated.params.attachmentId } }) as AttachmentRow | null;
      if (!found || found.deletedAt || !await ownerVisible(tx, actor, found.ownerType as OwnerType, found.ownerId)) throw notFound();
      found.retentionUntil = await reconcileRetention(tx, found, req.requestId);
      return found;
    });
    res.json({ data: publicMetadata(row), meta: { requestId: req.requestId } });
  });
  router.get('/attachments/:attachmentId/download', auth, requirePermission('attachments.read'), validate('params', attachmentParams), async (req, res) => {
    const actor = await currentActor(repository, req.actor!.id);
    const row = await db.$transaction(async (tx) => {
      const found = await tx.attachment.findUnique({ where: { id: res.locals.validated.params.attachmentId } }) as AttachmentRow | null;
      if (!found || found.deletedAt || !await ownerVisible(tx, actor, found.ownerType as OwnerType, found.ownerId)) throw notFound();
      found.retentionUntil = await reconcileRetention(tx, found, req.requestId);
      return found;
    });
    if (row.scanStatus !== 'CLEAN') throw new ApiError(409, 'ATTACHMENT_NOT_CLEAN', 'Attachment is quarantined or rejected.');
    const bytes = await (storage ?? localQuarantineStorage()).get(row.storageKey);
    if (bytes.length !== row.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== row.sha256) {
      throw new ApiError(409, 'ATTACHMENT_INTEGRITY_FAILED', 'Attachment content failed its integrity check.');
    }
    res.setHeader('Content-Type', row.mediaType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(bytes);
  });
  router.delete('/attachments/:attachmentId', auth, requirePermission('attachments.upload'), requireCsrf, validate('params', attachmentParams), validate('body', deletionBody), async (req, res) => {
    const actor = req.actor!;
    const { attachmentId } = res.locals.validated.params as z.infer<typeof attachmentParams>;
    const { reason } = res.locals.validated.body as z.infer<typeof deletionBody>;
    await db.$transaction(async (tx) => {
      await authorizeMutation(tx, actor, 'attachments.upload');
      const row = await (tx as any).attachment.findUnique({ where: { id: attachmentId } }) as AttachmentRow | null;
      if (!row || row.deletedAt || !await ownerVisible(tx, actor, row.ownerType as OwnerType, row.ownerId)) throw notFound();
      row.retentionUntil = await reconcileRetention(tx, row, req.requestId);
      if (row.uploadedById !== actor.id && actor.role !== 'ADMINISTRATOR') throw forbidden();
      if (row.legalHold) throw new ApiError(409, 'LEGAL_HOLD_ACTIVE', 'Attachment is under legal hold.');
      await (tx as any).attachment.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
      await tx.auditEvent.create({ data: {
        actorId: actor.id, actorType: 'USER', action: 'ATTACHMENT_SOFT_DELETED', resourceType: 'ATTACHMENT', resourceId: row.id,
        requestId: req.requestId, outcome: 'SUCCESS', reason,
        before: { ownerType: row.ownerType, ownerId: row.ownerId, scanStatus: row.scanStatus }, after: { deleted: true },
      } });
    });
    res.status(204).send();
  });
  return router;
}
