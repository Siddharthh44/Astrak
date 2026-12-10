import type { Prisma } from '@prisma/client';

export type AttachmentOwnerType = 'EQUIPMENT' | 'WORK_ORDER' | 'BREAKDOWN' | 'MOVEMENT' | 'REQUIREMENT';
type Db = Prisma.TransactionClient;
const retentionMs = 365 * 24 * 60 * 60 * 1000;

/** A missing owner is not treated as closed: orphaned attachments remain inaccessible. */
export async function ownerClosure(db: Db, type: AttachmentOwnerType, id: string): Promise<{ exists: boolean; closedAt: Date | null }> {
  switch (type) {
    case 'EQUIPMENT': {
      const row = await db.equipment.findUnique({ where: { id }, select: { currentStatus: true, updatedAt: true } });
      return { exists: !!row, closedAt: row?.currentStatus === 'DECOMMISSIONED' ? row.updatedAt : null };
    }
    case 'WORK_ORDER': {
      const row = await db.workOrder.findUnique({ where: { id }, select: { status: true, completedAt: true, updatedAt: true } });
      return { exists: !!row, closedAt: row && ['COMPLETED', 'CANCELLED'].includes(row.status) ? row.completedAt ?? row.updatedAt : null };
    }
    case 'BREAKDOWN': {
      const row = await db.breakdown.findUnique({ where: { id }, select: { status: true, returnedToServiceAt: true, updatedAt: true } });
      return { exists: !!row, closedAt: row && ['COMPLETED', 'RETURNED_TO_SERVICE', 'CANCELLED'].includes(row.status) ? row.returnedToServiceAt ?? row.updatedAt : null };
    }
    case 'MOVEMENT': {
      const row = await db.movement.findUnique({ where: { id }, select: { status: true, receivedAt: true, updatedAt: true } });
      return { exists: !!row, closedAt: row && ['RECEIVED', 'CANCELLED'].includes(row.status) ? row.receivedAt ?? row.updatedAt : null };
    }
    case 'REQUIREMENT': {
      const row = await db.requirement.findUnique({ where: { id }, select: { status: true, updatedAt: true } });
      return { exists: !!row, closedAt: row && ['FULFILLED', 'REJECTED', 'CANCELLED'].includes(row.status) ? row.updatedAt : null };
    }
  }
}

export function retentionDeadline(closedAt: Date | null, legalHold: boolean): Date | null {
  return closedAt && !legalHold ? new Date(closedAt.getTime() + retentionMs) : null;
}

/** Idempotent reconciliation; the audit event records every changed retention deadline. */
export async function reconcileRetention(db: Db, row: {
  id: string; ownerType: string; ownerId: string; legalHold: boolean; retentionUntil: Date | null;
}, requestId: string): Promise<Date | null> {
  const closure = await ownerClosure(db, row.ownerType as AttachmentOwnerType, row.ownerId);
  if (!closure.exists) return row.retentionUntil;
  const deadline = retentionDeadline(closure.closedAt, row.legalHold);
  if (deadline?.getTime() === row.retentionUntil?.getTime() || (!deadline && !row.retentionUntil)) return row.retentionUntil;
  await db.attachment.update({ where: { id: row.id }, data: { retentionUntil: deadline } });
  await db.auditEvent.create({ data: {
    actorType: 'SYSTEM', action: 'ATTACHMENT_RETENTION_RECONCILED', resourceType: 'ATTACHMENT', resourceId: row.id,
    requestId, outcome: 'SUCCESS', before: { retentionUntil: row.retentionUntil?.toISOString() ?? null },
    after: { retentionUntil: deadline?.toISOString() ?? null, legalHold: row.legalHold },
  } });
  return deadline;
}
