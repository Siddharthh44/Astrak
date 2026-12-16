import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import type { AstrakRepository } from '../auth/repository.js';
import { effectivePermissions } from '../auth/policy.js';
import type { Actor } from '../http/types.js';
import { forbidden, notFound } from '../http/errors.js';
import type { WorkOrderRepository } from '../maintenance/repository.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';
import { resolveMaintenanceSchedules } from '../maintenance/schedule.js';
import { whereScope } from '../requirements/routes.js';
import type { AITask, AITool, ScopedRecord } from './contracts.js';

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);
const equipmentStatus = z.enum(['AVAILABLE','ALLOCATED','IN_USE','IDLE','UNDER_INSPECTION','UNDER_REPAIR','UNDER_PREVENTIVE_MAINTENANCE','AWAITING_DEPLOYMENT','DECOMMISSIONED','IN_TRANSPORT']);
const equipmentSearchInput = z.object({ q: z.string().trim().max(100).optional(), status: equipmentStatus.optional(), equipmentId: uuid.optional(), projectId: uuid.optional(), siteId: uuid.optional(), projectIds: z.array(uuid).max(20).optional(), siteIds: z.array(uuid).max(20).optional(), limit: z.number().int().min(1).max(25).default(20) }).strict();
const equipmentIdInput = z.object({ equipmentId: uuid }).strict();
const availabilityInput = z.object({ equipmentId: uuid, from: day, through: day }).strict().refine((input) => input.from <= input.through);
const requirementCandidatesInput = z.object({ requirementId: uuid, candidateLimit: z.number().int().min(1).max(20).default(10) }).strict();
const workOrderInput = z.object({ workOrderId: uuid }).strict();
const maintenanceSearchInput = z.object({ status: z.enum(['UPCOMING','DUE','OVERDUE']).optional(), projectId: uuid.optional(), projectName: z.string().trim().min(1).max(200).optional(), siteId: uuid.optional(), limit: z.number().int().min(1).max(25).default(20) }).strict();
const record = (type: string, id: string | null, facts: ScopedRecord['facts']): ScopedRecord => ({ type, id, facts });
const stopIfAborted = (signal: AbortSignal) => { if (signal.aborted) throw signal.reason ?? new Error('AI tool request cancelled.'); };

const providerSchema = (required: string[], properties: Record<string, unknown>) => ({ type: 'object', required, properties, additionalProperties: false });
const idProperty = { type: 'string', format: 'uuid' };
const dateProperty = { type: 'string', format: 'date' };

function matchesContext(item: { currentProjectId?: string | null; currentSiteId?: string | null }, context: Readonly<Record<string, unknown>>) {
  if (typeof context.projectId === 'string' && item.currentProjectId !== context.projectId) throw notFound();
  if (typeof context.siteId === 'string' && item.currentSiteId !== context.siteId) throw notFound();
  if (Array.isArray(context.projectIds) && context.projectIds.length && !context.projectIds.includes(item.currentProjectId)) throw notFound();
  if (Array.isArray(context.siteIds) && context.siteIds.length && !context.siteIds.includes(item.currentSiteId)) throw notFound();
}

async function scopedEquipmentSearch(repository: AstrakRepository, actor: Actor, args: z.infer<typeof equipmentSearchInput>) {
  const projectIds = args.projectIds?.length ? args.projectIds.filter((id) => !args.projectId || id === args.projectId) : [args.projectId];
  const siteIds = args.siteIds?.length ? args.siteIds.filter((id) => !args.siteId || id === args.siteId) : [args.siteId];
  const rows = new Map<string, import('../auth/repository.js').EquipmentDto>();
  for (const projectId of projectIds) {
    for (const siteId of siteIds) {
      await Promise.all([projectId && repository.findProjectInScope(projectId, actor), siteId && repository.findSiteInScope(siteId, actor)]);
      const page = await repository.listEquipment(actor, 1, args.limit, {
        q: args.q, status: args.status, ...(projectId ? { projectId } : {}), ...(siteId ? { siteId } : {}),
      }, 'equipmentCode', 'asc');
      for (const item of page.rows) rows.set(item.id, item);
      if (rows.size >= args.limit) return [...rows.values()].slice(0, args.limit);
    }
  }
  return [...rows.values()].slice(0, args.limit);
}

export type AIToolDependencies = { repository: AstrakRepository; db: PrismaClient; workOrders?: WorkOrderRepository };

export function createAITools({ repository, db, workOrders }: AIToolDependencies): AITool[] {
  const currentActor = async (actorId: string, permissions: readonly Actor['permissions'][number][]): Promise<Actor> => {
    const user = await repository.findUserById(actorId);
    if (!user || user.status !== 'ACTIVE') throw forbidden();
    const actor: Actor = { id: user.id, role: user.role, status: user.status, permissions: effectivePermissions(user.role, user.grants), projectIds: user.projectIds, siteIds: user.siteIds };
    if (permissions.some((permission) => !actor.permissions.includes(permission))) throw forbidden();
    return actor;
  };
  const assertFiltersInScope = async (actor: Actor, projectId?: string, siteId?: string) => {
    if (projectId && !await repository.findProjectInScope(projectId, actor)) throw notFound();
    if (siteId && !await repository.findSiteInScope(siteId, actor)) throw notFound();
  };
  const base = (tool: Omit<AITool, 'readOnly' | 'maxResultBytes' | 'timeoutMs'>): AITool => ({ ...tool, readOnly: true, maxResultBytes: 24_000, timeoutMs: 10_000 });
  const tools: AITool[] = [
    base({
      name: 'maintenance.search', description: 'Find equipment in the authenticated user’s authorized scope by preventive maintenance state. Use projectName for an exact project name or code from the question. Use projectId only for a UUID already supplied in context.',
      inputSchema: maintenanceSearchInput, providerSchema: providerSchema([], { status: { type: 'string', enum: ['UPCOMING','DUE','OVERDUE'] }, projectId: idProperty, projectName: { type: 'string', minLength: 1, maxLength: 200, description: 'Exact project name or code, never a guessed ID.' }, siteId: idProperty, limit: { type: 'integer', minimum: 1, maximum: 25 } }),
      requiredPermissions: ['equipment.read', 'maintenance.read'], allowedTasks: ['operations-assistant', 'management-summary'],
      async execute(input, actorId, signal, context) {
        const args = maintenanceSearchInput.parse(input); const actor = await currentActor(actorId, ['ai.use','equipment.read','maintenance.read']);
        if (args.projectId && typeof context.projectId === 'string' && context.projectId !== args.projectId) throw notFound();
        if (args.siteId && typeof context.siteId === 'string' && context.siteId !== args.siteId) throw notFound();
        let projectId = typeof context.projectId === 'string' ? context.projectId : args.projectId;
        if (args.projectName) {
          const projectName = args.projectName.toLowerCase();
          const projects = await db.project.findMany({
            where: {
              ...(actor.role === 'ADMINISTRATOR' ? {} : { id: { in: actor.projectIds } }),
              ...(projectId ? { AND: { id: projectId } } : {}),
              OR: [{ name: { equals: projectName, mode: 'insensitive' } }, { code: { equals: projectName, mode: 'insensitive' } }],
            },
            select: { id: true }, take: 2,
          });
          if (projects.length !== 1) return [];
          projectId = projects[0]!.id;
        }
        const siteId = typeof context.siteId === 'string' ? context.siteId : args.siteId;
        await assertFiltersInScope(actor, projectId, siteId); stopIfAborted(signal);
        const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
        const restricted = actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0;
        const requestedProjects = Array.isArray(context.projectIds) ? context.projectIds.filter((id): id is string => typeof id === 'string') : [];
        const requestedSites = Array.isArray(context.siteIds) ? context.siteIds.filter((id): id is string => typeof id === 'string') : [];
        const allowedProjects = requestedProjects.length ? requestedProjects : actor.projectIds;
        const allowedSites = requestedSites.length ? requestedSites : actor.siteIds;
        if (requestedProjects.some((id) => !global && !actor.projectIds.includes(id))) throw notFound();
        for (const id of requestedSites) if (!await repository.findSiteInScope(id, actor)) throw notFound();
        const where = {
          ...(!global ? { currentProjectId: { in: allowedProjects } } : {}),
          ...(requestedProjects.length ? { currentProjectId: { in: allowedProjects } } : {}),
          ...(restricted ? { currentSiteId: { in: allowedSites } } : {}),
          ...(requestedSites.length ? { currentSiteId: { in: allowedSites } } : {}),
          ...(projectId ? { currentProjectId: projectId } : {}),
          ...(siteId ? { currentSiteId: siteId } : {}),
          currentStatus: { not: 'DECOMMISSIONED' as const }, latestVerifiedHours: { not: null }, lastMaintenanceHours: { not: null },
        };
        const status = context.maintenanceStatus ?? args.status;
        const results: ScopedRecord[] = [];
        const counts = new Map<string, number>();
        let totalMatches = 0;
        let cursor: string | undefined;
        while (true) {
          stopIfAborted(signal);
          const equipment = await db.equipment.findMany({
            where: { AND: [where, ...(cursor ? [{ equipmentCode: { gt: cursor } }] : [])] },
            select: { id: true, equipmentCode: true, name: true, currentProjectId: true, currentSiteId: true, currentStatus: true, latestVerifiedHours: true, lastMaintenanceHours: true, maintenanceIntervalHours: true },
            orderBy: { equipmentCode: 'asc' }, take: 100,
          });
          if (!equipment.length) break;
          cursor = equipment.at(-1)!.equipmentCode;
          const schedules = await resolveMaintenanceSchedules(db, equipment);
          for (const item of equipment) {
            stopIfAborted(signal);
            const schedule = schedules.get(item.id)!;
            const summary = calculateMaintenanceSummary({ id: item.id, currentProjectId: item.currentProjectId, currentSiteId: item.currentSiteId, latestVerifiedHours: Number(item.latestVerifiedHours), lastMaintenanceHours: Number(item.lastMaintenanceHours), maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours });
            if (!['UPCOMING','DUE','OVERDUE'].includes(summary.alertLevel ?? '') || (status && summary.alertLevel !== status)) continue;
            totalMatches += 1;
            if (item.currentProjectId) counts.set(item.currentProjectId, (counts.get(item.currentProjectId) ?? 0) + 1);
            if (results.length < Math.min(args.limit, 12)) results.push(record('EQUIPMENT', item.id, {
              equipmentCode: item.equipmentCode, name: item.name, projectId: item.currentProjectId, siteId: item.currentSiteId,
              maintenanceStatus: summary.alertLevel, currentVerifiedHours: summary.currentVerifiedHours, nextServiceThreshold: summary.nextThreshold,
              hoursUntilNextService: summary.hoursUntilNextMaintenance,
            }));
          }
          if (equipment.length < 100) break;
        }
        const highest = [...counts.values()].reduce((max, count) => Math.max(max, count), 0);
        const leadingIds = [...counts.entries()].filter(([, count]) => count === highest).map(([id]) => id);
        const leaders = leadingIds.length ? await db.project.findMany({ where: { id: { in: leadingIds } }, select: { name: true }, orderBy: { name: 'asc' }, take: 10 }) : [];
        return [record('MAINTENANCE_TOTALS', null, { status: typeof status === 'string' ? status : 'ALL_ALERTS', totalMatches, listedMatches: results.length,
          highestProjectCount: highest, highestProjectNames: leaders.map(({ name }) => name).join(', '), highestProjectTieCount: leadingIds.length }), ...results];
      },
    }),
    base({
      name: 'equipment.search', description: 'Find equipment within the authenticated user’s current project and site scope. Returns only basic inventory fields.',
      inputSchema: equipmentSearchInput, providerSchema: providerSchema([], { q: { type: 'string', maxLength: 100 }, status: { type: 'string', enum: ['AVAILABLE','ALLOCATED','IN_USE','IDLE','UNDER_INSPECTION','UNDER_REPAIR','UNDER_PREVENTIVE_MAINTENANCE','AWAITING_DEPLOYMENT','DECOMMISSIONED','IN_TRANSPORT'] }, equipmentId: idProperty, projectId: idProperty, siteId: idProperty, projectIds: { type: 'array', items: idProperty, maxItems: 20 }, siteIds: { type: 'array', items: idProperty, maxItems: 20 }, limit: { type: 'integer', minimum: 1, maximum: 25 } }),
      requiredPermissions: ['equipment.read'], allowedTasks: ['operations-assistant', 'management-summary', 'idle-redeployment', 'data-quality'],
      async execute(input, actorId, signal, context) {
        const args = equipmentSearchInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'equipment.read']);
        if (typeof context.projectId === 'string') {
          if (args.projectId && args.projectId !== context.projectId) throw notFound();
          args.projectId = context.projectId;
        }
        if (typeof context.siteId === 'string') {
          if (args.siteId && args.siteId !== context.siteId) throw notFound();
          args.siteId = context.siteId;
        }
        await assertFiltersInScope(actor, args.projectId, args.siteId);
        for (const id of args.projectIds ?? []) if (!await repository.findProjectInScope(id, actor)) throw notFound();
        for (const id of args.siteIds ?? []) if (!await repository.findSiteInScope(id, actor)) throw notFound();
        stopIfAborted(signal);
        let rows = await scopedEquipmentSearch(repository, actor, args);
        if (args.equipmentId) {
          const detail = await repository.findEquipmentDetail(args.equipmentId, actor);
          if (!detail) throw notFound();
          matchesContext(detail, context);
          rows = rows.filter((item) => item.id === args.equipmentId);
        }
        stopIfAborted(signal);
        return rows.map((item) => record('EQUIPMENT', item.id, {
          equipmentCode: item.equipmentCode, name: item.name, type: item.type, make: item.make, model: item.model,
          status: item.currentStatus, projectId: item.currentProjectId, siteId: item.currentSiteId,
          verifiedHours: item.latestVerifiedHours, lastMaintenanceHours: item.lastMaintenanceHours,
          maintenanceIntervalHours: item.maintenanceIntervalHours ?? null,
        }));
      },
    }),
    base({
      name: 'equipment.detail', description: 'Read one equipment detail record after applying current equipment and resource scope.',
      inputSchema: equipmentIdInput, providerSchema: providerSchema(['equipmentId'], { equipmentId: idProperty }),
      requiredPermissions: ['equipment.read'], allowedTasks: ['operations-assistant', 'equipment-insights', 'maintenance-risk', 'maintenance-summary'],
      async execute(input, actorId, signal, context) {
        const args = equipmentIdInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'equipment.read']); stopIfAborted(signal);
        const item = await repository.findEquipmentDetail(args.equipmentId, actor); if (!item) throw notFound(); matchesContext(item, context); stopIfAborted(signal);
        return [record('EQUIPMENT', item.id, {
          equipmentCode: item.equipmentCode, name: item.name, type: item.type, manufacturer: item.manufacturer,
          make: item.make, model: item.model, status: item.currentStatus, projectId: item.currentProjectId,
          siteId: item.currentSiteId, verifiedHours: item.latestVerifiedHours, lastMaintenanceHours: item.lastMaintenanceHours,
          maintenanceIntervalHours: item.maintenanceIntervalHours ?? null,
        })];
      },
    }),
    base({
      name: 'equipment.availability', description: 'Check exact date-range availability using Astrak’s current status, confirmed allocations and safety holds.',
      inputSchema: availabilityInput, providerSchema: providerSchema(['equipmentId', 'from', 'through'], { equipmentId: idProperty, from: dateProperty, through: dateProperty }),
      requiredPermissions: ['equipment.read', 'allocations.read', 'maintenance.read'], allowedTasks: ['operations-assistant', 'allocation-recommendation', 'idle-redeployment'],
      async execute(input, actorId, signal, context) {
        const args = availabilityInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'equipment.read', 'allocations.read', 'maintenance.read']); stopIfAborted(signal);
        const equipment = await repository.findEquipmentInScope(args.equipmentId, actor); if (!equipment) throw notFound(); matchesContext(equipment, context);
        const result = await repository.getEquipmentAvailability(actor, args.equipmentId, new Date(`${args.from}T00:00:00.000Z`), new Date(`${args.through}T00:00:00.000Z`)); stopIfAborted(signal);
        return [record('EQUIPMENT', args.equipmentId, {
          available: result.eligible, confirmedAvailable: result.confirmedAvailability, expectedAvailable: result.expectedAvailability,
          blockingReasons: result.blockingReasons.join('; '),
        })];
      },
    }),
    base({
      name: 'maintenance.status', description: 'Read the deterministic verified-hour maintenance calculation for one scoped equipment unit.',
      inputSchema: equipmentIdInput, providerSchema: providerSchema(['equipmentId'], { equipmentId: idProperty }),
      requiredPermissions: ['equipment.read', 'maintenance.read'], allowedTasks: ['operations-assistant', 'equipment-insights', 'maintenance-risk', 'management-summary'],
      async execute(input, actorId, signal, context) {
        const args = equipmentIdInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'equipment.read', 'maintenance.read']); stopIfAborted(signal);
        const item = await repository.findEquipmentInScope(args.equipmentId, actor); if (!item) throw notFound(); matchesContext(item, context);
        const active = workOrders ? await workOrders.listForEquipment(actor, item.id, 1, 25, 'createdAt', 'desc') : null;
        const inProgress = Boolean(active?.maintenanceInProgress);
        const summary = calculateMaintenanceSummary(item, item.upcomingAtOrBelowHours ?? 50, inProgress); stopIfAborted(signal);
        return [record('EQUIPMENT', item.id, {
          verifiedHours: summary.currentVerifiedHours, lastMaintenanceHours: summary.lastMaintenanceHours,
          intervalHours: summary.intervalHours, hoursSinceMaintenance: summary.hoursSinceMaintenance,
          hoursUntilNextMaintenance: summary.hoursUntilNextMaintenance, nextThreshold: summary.nextThreshold,
          alertLevel: summary.alertLevel, maintenanceInProgress: summary.maintenanceInProgress,
        })];
      },
    }),
    base({
      name: 'readings.verified-history', description: 'Read only verified operating-hour history for one scoped equipment unit.',
      inputSchema: z.object({ equipmentId: uuid, from: day.optional(), through: day.optional() }).strict(), providerSchema: providerSchema(['equipmentId'], { equipmentId: idProperty, from: dateProperty, through: dateProperty }),
      requiredPermissions: ['readings.read'], allowedTasks: ['operations-assistant', 'equipment-insights', 'maintenance-risk', 'management-summary'],
      async execute(input, actorId, signal, context) {
        const args = z.object({ equipmentId: uuid, from: day.optional(), through: day.optional() }).strict().parse(input); const actor = await currentActor(actorId, ['ai.use', 'readings.read', 'equipment.read']); stopIfAborted(signal);
        const equipment = await repository.findEquipmentInScope(args.equipmentId, actor); if (!equipment) throw notFound(); matchesContext(equipment, context);
        const page = await repository.listReadings(args.equipmentId, actor, 1, 25, { status: 'VERIFIED', ...(args.from ? { from: new Date(`${args.from}T00:00:00.000Z`) } : {}), ...(args.through ? { to: new Date(`${args.through}T23:59:59.999Z`) } : {}) }, 'readAt', 'desc'); stopIfAborted(signal);
        return page.rows.map((item) => record('HOUR_READING', item.id, {
          equipmentId: item.equipmentId, readAt: item.readAt.toISOString(), submittedHours: item.submittedHours,
          deltaHours: item.deltaHours, status: item.status,
        }));
      },
    }),
    base({
      name: 'requirements.allocation-candidates', description: 'Return only equipment that exactly matches recorded requirement category, type and specifications and passes the existing availability and safety-hold check. This tool never creates an allocation.',
      inputSchema: requirementCandidatesInput, providerSchema: providerSchema(['requirementId'], { requirementId: idProperty, candidateLimit: { type: 'integer', minimum: 1, maximum: 20 } }),
      requiredPermissions: ['requirements.read', 'equipment.read', 'allocations.read', 'maintenance.read'], allowedTasks: ['allocation-recommendation'],
      async execute(input, actorId, signal, context) {
        const args = requirementCandidatesInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'requirements.read', 'equipment.read', 'allocations.read', 'maintenance.read']); stopIfAborted(signal);
        const requirement = await db.requirement.findFirst({ where: { AND: [whereScope(actor), { id: args.requirementId }] } });
        if (!requirement) throw notFound();
        if (typeof context.projectId === 'string' && context.projectId !== requirement.projectId) throw notFound();
        if (typeof context.siteId === 'string' && context.siteId !== requirement.siteId) throw notFound();
        const requirementRecord = record('REQUIREMENT', requirement.id, { equipmentType: requirement.equipmentType, categoryId: requirement.categoryId, quantity: requirement.quantity, requiredFrom: requirement.requiredFrom.toISOString().slice(0, 10), requiredThrough: requirement.requiredThrough?.toISOString().slice(0, 10) ?? null, status: requirement.status, requiredCategoryKnown: Boolean(requirement.categoryId), categoryMatchingSupported: true, specificationCriteriaCount: Object.keys((requirement.specifications ?? {}) as Record<string, unknown>).length });
        const through = requirement.requiredThrough ?? (requirement.expectedDurationDays ? new Date(requirement.requiredFrom.getTime() + (requirement.expectedDurationDays - 1) * 86_400_000) : null);
        if (!through) return [requirementRecord];
        const [candidates, project, sites] = await Promise.all([
          repository.listEquipment(actor, 1, 250, {
            status: 'AVAILABLE', projectId: requirement.projectId, ...(requirement.siteId ? { siteId: requirement.siteId } : {}),
            ...(requirement.categoryId ? { categoryId: requirement.categoryId } : {}),
            ...(requirement.equipmentType ? { type: requirement.equipmentType } : {}),
          }, 'equipmentCode', 'asc'),
          db.project.findUnique({ where: { id: requirement.projectId }, select: { name: true } }),
          db.site.findMany({ where: { projectId: requirement.projectId }, select: { id: true, name: true } }),
        ]);
        const siteNames = new Map(sites.map((site) => [site.id, site.name]));
        requirementRecord.facts.candidateScanLimit = 250;
        requirementRecord.facts.candidateScanMayBePartial = candidates.total > candidates.rows.length;
        const matching = candidates.rows.filter((item) => {
          if (item.currentProjectId !== requirement.projectId || (requirement.siteId && item.currentSiteId !== requirement.siteId)) return false;
          if (requirement.categoryId && item.categoryId !== requirement.categoryId) return false;
          if (requirement.equipmentType && item.type !== requirement.equipmentType) return false;
          if (['DUE', 'OVERDUE'].includes(item.maintenanceSummary?.alertLevel ?? '')) return false;
          const expected = requirement.specifications as Record<string, unknown> | null;
          const actual = item.specifications as Record<string, unknown> | null;
          return Object.entries(expected ?? {}).every(([key, value]) => (actual ?? {})[key] === value);
        });
        const eligible: ScopedRecord[] = [requirementRecord];
        const limit = Math.min(args.candidateLimit, typeof context.candidateLimit === 'number' ? context.candidateLimit : 20);
        for (const item of matching) {
          stopIfAborted(signal);
          const availability = await repository.getEquipmentAvailability(actor, item.id, requirement.requiredFrom, through);
          if (!availability.eligible) continue;
          eligible.push(record('EQUIPMENT', item.id, {
            equipmentCode: item.equipmentCode, name: item.name, type: item.type, status: item.currentStatus,
            location: siteNames.get(item.currentSiteId ?? '') ?? project?.name ?? null,
            verifiedHours: item.latestVerifiedHours,
            remainingServiceHours: item.maintenanceSummary?.hoursUntilNextMaintenance ?? null,
            maintenanceStatus: item.maintenanceSummary?.alertLevel ?? null,
            availableForRequestedPeriod: true,
            reason: 'Exact recorded category/type/specification match; existing allocation and safety checks passed.',
          }));
          if (eligible.length - 1 >= limit) break;
        }
        stopIfAborted(signal); return eligible;
      },
    }),
    base({
      name: 'maintenance.verification-queue', description: 'Read work orders awaiting independent verification in the authorized scope.',
      inputSchema: z.object({}).strict(), providerSchema: providerSchema([], {}),
      requiredPermissions: ['maintenance.read'], allowedTasks: ['operations-assistant'],
      async execute(_input, actorId, signal, context) {
        if (!workOrders) return [];
        const actor = await currentActor(actorId, ['ai.use', 'maintenance.read']);
        const projectId = typeof context.projectId === 'string' ? context.projectId : undefined;
        const siteId = typeof context.siteId === 'string' ? context.siteId : undefined;
        await assertFiltersInScope(actor, projectId, siteId);
        stopIfAborted(signal);
        const result = await workOrders.list(actor, 1, 12, { projectId, siteId, status: 'AWAITING_VERIFICATION' }, 'createdAt', 'desc');
        return [
          record('WORK_ORDER_TOTALS', null, { totalMatches: result.total, listedMatches: result.rows.length }),
          ...result.rows.map((row) => record('WORK_ORDER', row.id, {
            equipmentId: row.equipmentId, status: row.status, type: row.type, projectId: row.projectId, siteId: row.siteId,
          })),
        ];
      },
    }),
    base({
      name: 'maintenance.work-order-summary', description: 'Read a scoped work-order state and task summary. Free-form notes and attachment contents are excluded.',
      inputSchema: workOrderInput, providerSchema: providerSchema(['workOrderId'], { workOrderId: idProperty }),
      requiredPermissions: ['maintenance.read'], allowedTasks: ['operations-assistant', 'maintenance-risk', 'maintenance-summary'],
      async execute(input, actorId, signal, context) {
        if (!workOrders) return [];
        const args = workOrderInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'maintenance.read']); stopIfAborted(signal);
        const item = await workOrders.findDetail(actor, args.workOrderId); if (!item) throw notFound(); matchesContext({ currentProjectId: item.projectId, currentSiteId: item.siteId }, context); stopIfAborted(signal);
        const equipmentId = item.equipmentId as string;
        const summary = record('WORK_ORDER', item.id, {
          equipmentId, status: item.status, type: item.type, safetyHold: item.safetyHold,
          scheduledAt: item.scheduledAt?.toISOString?.() ?? null, startedAt: item.startedAt?.toISOString?.() ?? null,
          completedAt: item.completedAt?.toISOString?.() ?? null,
          tasks: (item.tasks ?? []).slice(0, 20).map((task: any) => ({ id: task.id, status: task.status, sequence: task.sequence })),
        } as unknown as ScopedRecord['facts']);
        return [summary];
      },
    }),
    base({
      name: 'data-quality.equipment-gaps', description: 'Identify scoped equipment with missing verified-hour evidence or a recorded site/project mismatch. These are review flags, not confirmed business errors.',
      inputSchema: equipmentSearchInput, providerSchema: providerSchema([], { q: { type: 'string', maxLength: 100 }, status: { type: 'string', enum: ['AVAILABLE','ALLOCATED','IN_USE','IDLE','UNDER_INSPECTION','UNDER_REPAIR','UNDER_PREVENTIVE_MAINTENANCE','AWAITING_DEPLOYMENT','DECOMMISSIONED','IN_TRANSPORT'] }, equipmentId: idProperty, projectId: idProperty, siteId: idProperty, projectIds: { type: 'array', items: idProperty, maxItems: 20 }, siteIds: { type: 'array', items: idProperty, maxItems: 20 }, limit: { type: 'integer', minimum: 1, maximum: 25 } }),
      requiredPermissions: ['equipment.read', 'readings.read'], allowedTasks: ['data-quality'],
      async execute(input, actorId, signal, context) {
        const args = equipmentSearchInput.parse(input); const actor = await currentActor(actorId, ['ai.use', 'equipment.read', 'readings.read']);
        await assertFiltersInScope(actor, args.projectId, args.siteId);
        for (const id of args.projectIds ?? []) if (!await repository.findProjectInScope(id, actor)) throw notFound();
        for (const id of args.siteIds ?? []) if (!await repository.findSiteInScope(id, actor)) throw notFound();
        stopIfAborted(signal);
        let rows = await scopedEquipmentSearch(repository, actor, args);
        if (args.equipmentId) {
          const detail = await repository.findEquipmentDetail(args.equipmentId, actor);
          if (!detail) throw notFound();
          matchesContext(detail, context);
          rows = rows.filter((item) => item.id === args.equipmentId);
        }
        const siteIds = [...new Set(rows.map((item) => item.currentSiteId).filter((id): id is string => Boolean(id)))];
        const sites = siteIds.length ? await db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, projectId: true } }) : [];
        const siteProject = new Map(sites.map((site) => [site.id, site.projectId]));
        return rows.flatMap((item) => {
          const issues: string[] = [];
          if (item.latestVerifiedHours === null) issues.push('MISSING_VERIFIED_HOUR_BASELINE');
          if (item.currentSiteId && siteProject.get(item.currentSiteId) !== item.currentProjectId) issues.push('SITE_PROJECT_MISMATCH');
          return issues.length ? [record('EQUIPMENT', item.id, { equipmentCode: item.equipmentCode, issueCodes: issues.join(','), reviewRequired: true })] : [];
        });
      },
    }),
  ];
  return tools;
}

export const allowedToolsByTask: Record<AITask, readonly string[]> = {
  'operations-assistant': ['equipment.search', 'equipment.detail', 'equipment.availability', 'maintenance.search', 'maintenance.status', 'readings.verified-history', 'maintenance.work-order-summary'],
  'management-summary': ['equipment.search', 'maintenance.search', 'maintenance.status', 'readings.verified-history'],
  'maintenance-risk': ['equipment.detail', 'maintenance.status', 'readings.verified-history', 'maintenance.work-order-summary'],
  'idle-redeployment': ['equipment.search', 'equipment.availability'],
  'data-quality': ['data-quality.equipment-gaps'],
  'allocation-recommendation': ['requirements.allocation-candidates'],
  'maintenance-summary': ['equipment.detail', 'maintenance.work-order-summary'],
  'equipment-insights': ['equipment.detail', 'maintenance.status', 'readings.verified-history'],
};
