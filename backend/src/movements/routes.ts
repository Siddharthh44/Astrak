import { Router } from 'express';
import { Prisma, PrismaClient, type Movement, type WorkOrderStatus } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import type { Actor } from '../http/types.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { validate } from '../http/validation.js';
import { badRequest, conflict, forbidden, notFound } from '../http/errors.js';
import { enqueueNotifications, scopedRecipients } from '../notifications/outbox.js';

const uuid = z.string().uuid();
const timestamp = z.string().datetime({ offset: true });
const location = z.object({
  kind: z.enum(['SITE', 'POOL', 'STORAGE', 'REPAIR_FACILITY', 'OTHER']),
  projectId: uuid.nullable(), siteId: uuid.nullable(), label: z.string().trim().max(200).nullable(),
}).strict();
type Location = z.infer<typeof location>;
const create = z.object({
  equipmentId: uuid, from: location, to: location, movementAt: timestamp.nullable().optional(),
  reason: z.string().trim().min(1).max(4000), notes: z.string().trim().max(4000).nullable().optional(),
}).strict();
const params = z.object({ movementId: uuid }).strict();
const action = z.object({ expectedVersion: z.number().int().positive(), approvedAt: timestamp.optional(), dispatchedAt: timestamp.optional(), receivedAt: timestamp.optional(), reason: z.string().trim().min(1).max(4000).nullable().optional(), notes: z.string().trim().max(4000).nullable().optional(), condition: z.string().trim().max(4000).nullable().optional(), remarks: z.string().trim().max(4000).nullable().optional() }).strict();
const approve = action.pick({ expectedVersion: true, approvedAt: true, reason: true });
const dispatch = action.pick({ expectedVersion: true, dispatchedAt: true, notes: true });
const receive = action.pick({ expectedVersion: true, receivedAt: true, condition: true, remarks: true });
const cancel = action.pick({ expectedVersion: true, reason: true }).extend({ reason: z.string().trim().min(1).max(4000) });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);
const movementStatuses = ['REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED'] as const;
const search = z.string().trim().max(200).optional();
const query = z.object({
  q: search,
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  equipmentId: uuid.optional(), fromSiteId: uuid.optional(), toSiteId: uuid.optional(),
  status: z.enum(movementStatuses).optional(),
  from: day.optional(), to: day.optional(),
  sort: z.enum(['createdAt', 'requestedAt', 'movementAt', 'status']).default('createdAt'), order: z.enum(['asc', 'desc']).default('desc'),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);

function inScope(actor: Actor, location: Location): boolean {
  if (actor.role === 'ADMINISTRATOR') return true;
  if (!location.projectId || !actor.projectIds.includes(location.projectId)) return false;
  if (actor.role === 'SITE_SUPERVISOR') return Boolean(location.siteId && actor.siteIds.includes(location.siteId));
  return !location.siteId || actor.siteIds.length === 0 || actor.siteIds.includes(location.siteId);
}

function assertScope(actor: Actor, loc: Location) { if (!inScope(actor, loc)) throw notFound(); }
function asLocation(value: unknown): Location {
  const result = location.safeParse(value);
  if (!result.success) throw notFound();
  return result.data;
}
function snapshotMatches(equipment: { currentProjectId: string | null; currentSiteId: string | null }, from: Location): boolean {
  return equipment.currentProjectId === from.projectId && equipment.currentSiteId === from.siteId && (from.kind === 'SITE') === Boolean(from.siteId);
}
async function validateLocation(tx: Prisma.TransactionClient, loc: Location) {
  if ((loc.kind === 'SITE') !== Boolean(loc.siteId) || (loc.siteId && !loc.projectId)) throw badRequest([{ field: 'location', code: 'INVALID_REFERENCE', message: 'Site locations require a project and site.' }]);
  if (loc.projectId && !await tx.project.findUnique({ where: { id: loc.projectId }, select: { id: true } })) throw notFound();
  if (loc.siteId && !await tx.site.findFirst({ where: { id: loc.siteId, projectId: loc.projectId! }, select: { id: true } })) throw notFound();
}
function dto(row: any) {
  return { ...row, from: row.fromLocation, to: row.toLocation, fromLocation: undefined, toLocation: undefined,
    requestedAt: row.requestedAt.toISOString(), movementAt: row.movementAt?.toISOString() ?? null,
    dispatchedAt: row.dispatchedAt?.toISOString() ?? null, receivedAt: row.receivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
const activeStatuses = ['REQUESTED', 'APPROVED', 'IN_TRANSIT'];
const movableStatuses = ['AVAILABLE', 'IDLE'];
const safetyHoldStatuses: WorkOrderStatus[] = ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'];
const activeAllocations = ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'];

function literalPattern(value: string) {
  return [...value].map(character => ['%', '_', '\\'].includes(character) ? '\\' + character : character).join('');
}

async function movementSearch(db: PrismaClient, text: string): Promise<Prisma.MovementWhereInput> {
  const searchText = literalPattern(text);
  const contains = { contains: searchText, mode: 'insensitive' as const };
  const where = { OR: [{ code: contains }, { name: contains }] };
  const [projects, sites] = await Promise.all([
    db.project.findMany({ where, select: { id: true } }),
    db.site.findMany({ where, select: { id: true } }),
  ]);
  const locationMatches = (['fromLocation', 'toLocation'] as const).flatMap(field => [
    ...projects.map(({ id }) => ({ [field]: { path: ['projectId'], equals: id } })),
    ...sites.map(({ id }) => ({ [field]: { path: ['siteId'], equals: id } })),
    { [field]: { path: ['label'], string_contains: searchText, mode: 'insensitive' } },
    { [field]: { path: ['kind'], string_contains: literalPattern(text.replace(/\s+/g, '_')), mode: 'insensitive' } },
  ] as Prisma.MovementWhereInput[]);
  const normalized = text.toUpperCase().replace(/[\s-]+/g, '_');
  return { OR: [
    { equipment: { OR: [{ equipmentCode: contains }, { name: contains }] } },
    { status: { in: movementStatuses.filter(status => status.includes(normalized)) } },
    ...locationMatches,
  ] };
}

const movementEquipment = { equipmentCode: true, name: true } satisfies Prisma.EquipmentSelect;

async function movementListDtos(db: PrismaClient, rows: (Movement & { equipment: { equipmentCode: string; name: string } })[]) {
  if (!rows.length) return [];
  const locations = rows.flatMap(row => [asLocation(row.fromLocation), asLocation(row.toLocation)]);
  const projectIds = [...new Set(locations.flatMap(loc => loc.projectId ? [loc.projectId] : []))];
  const siteIds = [...new Set(locations.flatMap(loc => loc.siteId ? [loc.siteId] : []))];
  const [projects, sites] = await Promise.all([
    projectIds.length ? db.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, name: true } }) : [],
    siteIds.length ? db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, name: true } }) : [],
  ]);
  const projectNames = new Map(projects.map(row => [row.id, row.name]));
  const siteNames = new Map(sites.map(row => [row.id, row.name]));
  const format = (loc: Location) => ({
    ...loc,
    projectName: loc.projectId ? projectNames.get(loc.projectId) ?? null : null,
    siteName: loc.siteId ? siteNames.get(loc.siteId) ?? null : null,
  });
  return rows.map(row => ({
    ...dto(row),
    from: format(asLocation(row.fromLocation)),
    to: format(asLocation(row.toLocation)),
  }));
}

async function notify(tx: Prisma.TransactionClient, row: any, actorId: string, actionName: string) {
  const from = asLocation(row.fromLocation), to = asLocation(row.toLocation);
  const ids = new Set<string>();
  for (const loc of [from, to]) {
    const recipients = await scopedRecipients(tx, loc.projectId, loc.siteId, { ids: [row.requestedById, row.approvedById].filter((id): id is string => Boolean(id)), permission: 'movements.read', excludeId: actorId });
    for (const id of recipients) ids.add(id);
  }
  await enqueueNotifications(tx, { key: `movement:${row.id}:${actionName}:${row.version}`, recipients: [...ids], kind: `MOVEMENT_${row.status}`,
    title: `Movement ${row.status.toLowerCase().replaceAll('_', ' ')}`, message: 'An equipment movement has changed.', resourceType: 'MOVEMENT', resourceId: row.id, suggestedAction: 'View movement' });
}

export function createMovementRouter(repository: AstrakRepository, db: PrismaClient) {
  const router = Router(), auth = requireAuth(repository);
  router.get('/movements', auth, requirePermission('movements.read'), validate('query', query), async (req, res) => {
    const actor = req.actor!, q = res.locals.validated.query as z.infer<typeof query>;
    const visible: Prisma.MovementWhereInput[] = [];
    if (actor.role !== 'ADMINISTRATOR') {
      const locs: Prisma.MovementWhereInput[] = [];
      for (const field of ['fromLocation', 'toLocation'] as const) {
        for (const projectId of actor.projectIds) {
          const project: Prisma.MovementWhereInput = { [field]: { path: ['projectId'], equals: projectId } };
          if (actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length) {
            for (const siteId of actor.siteIds) locs.push({ AND: [project, { [field]: { path: ['siteId'], equals: siteId } }] });
          } else locs.push(project);
        }
      }
      visible.push({ OR: locs });
    }
    const filters: Prisma.MovementWhereInput[] = [...visible];
    if (q.equipmentId) filters.push({ equipmentId: q.equipmentId });
    if (q.status) filters.push({ status: q.status });
    if (q.fromSiteId) filters.push({ fromLocation: { path: ['siteId'], equals: q.fromSiteId } });
    if (q.toSiteId) filters.push({ toLocation: { path: ['siteId'], equals: q.toSiteId } });
    if (q.from || q.to) filters.push({ requestedAt: { ...(q.from ? { gte: new Date(`${q.from}T00:00:00+05:30`) } : {}), ...(q.to ? { lt: new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000) } : {}) } });
    if (q.q) filters.push(await movementSearch(db, q.q));
    const where: Prisma.MovementWhereInput = { AND: filters };
    const [rows, total] = await db.$transaction([db.movement.findMany({ where, orderBy: [{ [q.sort]: q.order }, { id: q.order }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { equipment: { select: movementEquipment } } }), db.movement.count({ where })]);
    res.json({ data: await movementListDtos(db, rows), meta: { requestId: req.requestId, page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } });
  });
  router.get('/movements/equipment-options', auth, requirePermission('movements.request'), requirePermission('equipment.read'),
    validate('query', z.object({ q: search }).strict()), async (req, res) => {
      const actor = req.actor!;
      const q = res.locals.validated.query.q as string | undefined;
      const pattern = `%${literalPattern(q || '')}%`;
      const projectScope = actor.role === 'ADMINISTRATOR' ? Prisma.empty : actor.projectIds.length
        ? Prisma.sql`AND e.current_project_id IN (${Prisma.join(actor.projectIds.map(id => Prisma.sql`${id}::uuid`))})`
        : Prisma.sql`AND false`;
      const restrictedSites = actor.role !== 'ADMINISTRATOR' && (actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0);
      const siteScope = !restrictedSites ? Prisma.empty : actor.siteIds.length
        ? Prisma.sql`AND (e.current_site_id IN (${Prisma.join(actor.siteIds.map(id => Prisma.sql`${id}::uuid`))})
          OR (${actor.role !== 'SITE_SUPERVISOR'} AND e.current_site_id IS NULL))`
        : Prisma.sql`AND false`;
      const rows = await db.$queryRaw<object[]>`
        SELECT e.id, e.equipment_code AS "equipmentCode", e.name, e.current_project_id AS "currentProjectId",
          e.current_site_id AS "currentSiteId", p.name AS "projectName", s.name AS "siteName"
        FROM equipment e
        LEFT JOIN projects p ON p.id = e.current_project_id
        LEFT JOIN sites s ON s.id = e.current_site_id
        WHERE e.current_status IN (${Prisma.join(movableStatuses)})
          ${projectScope} ${siteScope}
          AND (e.equipment_code ILIKE ${pattern} OR e.name ILIKE ${pattern})
          AND NOT EXISTS (SELECT 1 FROM allocations a WHERE a.equipment_id = e.id AND a.status IN (${Prisma.join(activeAllocations)}))
          AND NOT EXISTS (SELECT 1 FROM movements m WHERE m.equipment_id = e.id AND m.status IN (${Prisma.join(activeStatuses)}))
          AND NOT EXISTS (SELECT 1 FROM work_orders w WHERE w.equipment_id = e.id AND w.safety_hold AND w.status::text IN (${Prisma.join(safetyHoldStatuses)}))
        ORDER BY e.equipment_code, e.id LIMIT 21`;
      res.json({ data: rows.slice(0, 20), meta: { requestId: req.requestId, hasMore: rows.length > 20 } });
    });
  router.get('/movements/:movementId', auth, requirePermission('movements.read'), validate('params', params), async (req, res) => {
    const row = await db.movement.findUnique({ where: { id: res.locals.validated.params.movementId }, include: { equipment: { select: movementEquipment } } });
    if (!row || ![row.fromLocation, row.toLocation].some((loc) => inScope(req.actor!, asLocation(loc)))) throw notFound();
    const [data] = await movementListDtos(db, [row]);
    res.json({ data, meta: { requestId: req.requestId } });
  });
  router.post('/movements', auth, requirePermission('movements.request'), requireCsrf, validate('body', create), async (req, res) => {
    const x = res.locals.validated.body as z.infer<typeof create>, actor = req.actor!;
    const row = await db.$transaction(async (tx) => {
      await authorizeMutation(tx, actor, 'movements.request');
      await tx.$queryRaw`SELECT id FROM equipment WHERE id=${x.equipmentId}::uuid FOR UPDATE`;
      const equipment = await tx.equipment.findUnique({ where: { id: x.equipmentId } });
      if (!equipment) throw notFound();
      if (!snapshotMatches(equipment, x.from)) throw conflict('LOCATION_CHANGED', 'Equipment location changed; refresh and retry.');
      assertScope(actor, x.from); assertScope(actor, x.to);
      await validateLocation(tx, x.from); await validateLocation(tx, x.to);
      if (x.from.projectId === x.to.projectId && x.from.siteId === x.to.siteId) throw badRequest([{ field: 'to', code: 'SAME_LOCATION', message: 'Destination must differ from the current location.' }]);
      if (!movableStatuses.includes(equipment.currentStatus)) throw conflict('EQUIPMENT_UNAVAILABLE', 'Equipment is unavailable for transfer.');
      if (await tx.allocation.count({ where: { equipmentId: x.equipmentId, status: { in: activeAllocations } } })) throw conflict('ALLOCATION_ACTIVE', 'Complete the allocation workflow before an independent transfer.');
      if (await tx.movement.count({ where: { equipmentId: x.equipmentId, status: { in: activeStatuses } } })) throw conflict('MOVEMENT_ACTIVE', 'An equipment movement is already active.');
      if (await tx.workOrder.count({ where: { equipmentId: x.equipmentId, safetyHold: true, status: { in: safetyHoldStatuses } } })) throw conflict('SAFETY_HOLD_ACTIVE', 'Equipment has an open safety hold.');
      const movementAt = x.movementAt ? new Date(x.movementAt) : null;
      if (movementAt && movementAt > new Date()) throw badRequest([{ field: 'movementAt', code: 'INVALID_DATE', message: 'Movement date cannot be in the future.' }]);
      const created = await tx.movement.create({ data: { equipmentId: x.equipmentId, allocationId: null, fromLocation: x.from as Prisma.InputJsonValue, toLocation: x.to as Prisma.InputJsonValue, requestedAt: new Date(), movementAt, reason: x.reason, requestedById: actor.id, status: 'REQUESTED', notes: x.notes ?? null } });
      await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'movement.create', resourceType: 'MOVEMENT', resourceId: created.id, requestId: req.requestId, outcome: 'SUCCESS', after: { status: created.status, equipmentId: created.equipmentId } } });
      await notify(tx, created, actor.id, 'create');
      return created;
    });
    res.status(201).json({ data: dto(row), meta: { requestId: req.requestId } });
  });

  const handlers = [
    { name: 'approve', permission: 'movements.approve' as const, schema: approve, from: 'REQUESTED', to: 'APPROVED' },
    { name: 'dispatch', permission: 'movements.dispatch' as const, schema: dispatch, from: 'APPROVED', to: 'IN_TRANSIT' },
    { name: 'receive', permission: 'movements.receive' as const, schema: receive, from: 'IN_TRANSIT', to: 'RECEIVED' },
    { name: 'cancel', permission: 'movements.request' as const, schema: cancel, from: 'REQUESTED', to: 'CANCELLED' },
  ] as const;
  for (const config of handlers) router.post(`/movements/:movementId/${config.name}`, auth, requirePermission(config.permission), requireCsrf, validate('params', params), validate('body', config.schema), async (req, res) => {
    const actor = req.actor!, id = res.locals.validated.params.movementId as string, input = res.locals.validated.body as z.infer<typeof action>;
    const row = await db.$transaction(async (tx) => {
      await authorizeMutation(tx, actor, config.permission);
      const initial = await tx.movement.findUnique({ where: { id } });
      if (!initial) throw notFound();
      if (initial.allocationId) throw conflict('ALLOCATION_OWNED_MOVEMENT', 'The linked allocation controls this movement.');
      const from = asLocation(initial.fromLocation), to = asLocation(initial.toLocation);
      if (config.name === 'receive') assertScope(actor, to);
      else assertScope(actor, from);
      if (config.name === 'cancel' && actor.id !== initial.requestedById && !actor.permissions.includes('movements.approve')) throw forbidden();
      if (config.name === 'approve' && actor.id === initial.requestedById) throw forbidden();
      await tx.$queryRaw`SELECT id FROM equipment WHERE id=${initial.equipmentId}::uuid FOR UPDATE`;
      const current = await tx.movement.findUniqueOrThrow({ where: { id } });
      if (current.version !== input.expectedVersion) throw conflict('VERSION_CONFLICT', 'Movement changed; refresh and retry.');
      if (current.status !== config.from) throw conflict('INVALID_TRANSITION', 'Movement is not in the required state.');
      const equipment = await tx.equipment.findUniqueOrThrow({ where: { id: current.equipmentId } });
      const at = config.name === 'approve' ? input.approvedAt : config.name === 'dispatch' ? input.dispatchedAt : input.receivedAt;
      const when = at ? new Date(at) : new Date();
      if (when > new Date()) throw badRequest([{ field: 'timestamp', code: 'INVALID_DATE', message: 'Action time cannot be in the future.' }]);
      if (config.name !== 'cancel' && when < current.requestedAt) throw badRequest([{ field: 'timestamp', code: 'INVALID_DATE', message: 'Action time cannot precede the movement request.' }]);
      if (!snapshotMatches(equipment, from)) throw conflict('LOCATION_CHANGED', 'Equipment location changed; refresh and retry.');
      if (config.name === 'dispatch') {
        if (!movableStatuses.includes(equipment.currentStatus)) throw conflict('EQUIPMENT_UNAVAILABLE', 'Equipment is unavailable for dispatch.');
        if (await tx.workOrder.count({ where: { equipmentId: current.equipmentId, safetyHold: true, status: { in: safetyHoldStatuses } } })) throw conflict('SAFETY_HOLD_ACTIVE', 'Equipment has an open safety hold.');
        await tx.equipment.update({ where: { id: current.equipmentId }, data: { currentStatus: 'IN_TRANSPORT' } });
      }
      if (config.name === 'receive') {
        if (equipment.currentStatus !== 'IN_TRANSPORT') throw conflict('INVALID_TRANSITION', 'Equipment is not in transit.');
        if (current.dispatchedAt && when < current.dispatchedAt) throw badRequest([{ field: 'receivedAt', code: 'INVALID_DATE', message: 'Receipt cannot precede dispatch.' }]);
        await validateLocation(tx, to);
        await tx.equipment.update({ where: { id: current.equipmentId }, data: { currentProjectId: to.projectId, currentSiteId: to.siteId, currentStatus: 'AVAILABLE' } });
      }
      const data: Prisma.MovementUncheckedUpdateInput = { status: config.to, version: { increment: 1 } };
      if (config.name === 'approve') { data.approvedById = actor.id; }
      if (config.name === 'dispatch') {
        data.dispatchedAt = when;
        if (input.notes) data.notes = [current.notes, input.notes].filter(Boolean).join('\n');
      }
      if (config.name === 'receive') {
        data.receivedAt = when;
        const receiptNotes = [input.condition ? `Condition: ${input.condition}` : null, input.remarks ? `Receipt: ${input.remarks}` : null].filter(Boolean);
        if (receiptNotes.length) data.notes = [current.notes, ...receiptNotes].filter(Boolean).join('\n');
      }
      if (config.name === 'cancel') { data.notes = `${current.notes ?? ''}${current.notes ? '\n' : ''}Cancellation: ${input.reason}`; }
      const updated = await tx.movement.update({ where: { id }, data });
      await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: `movement.${config.name}`, resourceType: 'MOVEMENT', resourceId: id, reason: input.reason ?? null, outcome: 'SUCCESS', requestId: req.requestId, before: { status: current.status, version: current.version }, after: { status: updated.status, version: updated.version, ...(config.name === 'approve' ? { approvedAt: when.toISOString() } : {}), ...(config.name === 'receive' ? { condition: input.condition ?? null, remarks: input.remarks ?? null } : {}) } } });
      await notify(tx, updated, actor.id, config.name);
      return updated;
    });
    res.json({ data: dto(row), meta: { requestId: req.requestId } });
  });
  return router;
}

export const movementSchemas = { create, approve, dispatch, receive, cancel, query };
