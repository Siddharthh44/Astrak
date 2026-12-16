import { z } from 'zod';
import { HUMAN_ROLES, PERMISSION_KEYS } from '../auth/policy.js';

export const uuidSchema = z.string().uuid();
export const loginSchema = z.object({ email: z.string().email().max(320), password: z.string().min(1) }).strict();
export const projectIdParams = z.object({ projectId: uuidSchema }).strict();
export const siteIdParams = z.object({ siteId: uuidSchema }).strict();

export const projectCreateSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  description: z.string().nullable().optional(),
  location: z.string().trim().min(1).max(500).nullable().optional(),
  startDate: z.string().date().nullable().optional(),
  expectedEndDate: z.string().date().nullable().optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional(),
  managerIds: z.array(uuidSchema).max(500).optional(),
  remarks: z.string().nullable().optional(),
}).strict();
export const projectUpdateSchema = z.object({
  code: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().nullable().optional(),
  location: z.string().trim().min(1).max(500).nullable().optional(),
  startDate: z.string().date().nullable().optional(),
  expectedEndDate: z.string().date().nullable().optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional(),
  managerIds: z.array(uuidSchema).max(500).optional(),
  remarks: z.string().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const siteCreateSchema = z.object({
  projectId: uuidSchema.optional(),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  location: z.string().trim().min(1).max(500).nullable().optional(),
  supervisorIds: z.array(uuidSchema).max(500).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional(),
}).strict();
export const siteUpdateSchema = z.object({
  code: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  location: z.string().trim().min(1).max(500).nullable().optional(),
  supervisorIds: z.array(uuidSchema).max(500).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const readingIdParams = z.object({ readingId: uuidSchema }).strict();
export const equipmentIdParams = z.object({ equipmentId: uuidSchema }).strict();
export const equipmentStatuses = ['AVAILABLE', 'ALLOCATED', 'IN_USE', 'IDLE', 'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE', 'AWAITING_DEPLOYMENT', 'DECOMMISSIONED', 'IN_TRANSPORT'] as const;
export const equipmentStatusSchema = z.enum(equipmentStatuses);
export const maintenanceAlertLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'OVERDUE']);
export const equipmentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(200).optional(),
  status: equipmentStatusSchema.optional(),
  type: z.string().trim().max(80).optional(),
  ownershipType: z.enum(['OWNED', 'LEASED', 'HIRED']).optional(),
  categoryId: uuidSchema.optional(),
  projectId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  maintenanceLevel: maintenanceAlertLevelSchema.optional(),
  excludeDecommissioned: z.literal('true').optional().transform(value => value === 'true'),
  readingHistory: z.literal('true').optional().transform(value => value === 'true'),
  equipmentId: uuidSchema.optional(),
  availableToday: z.literal('true').optional().transform(value => value === 'true'),
  deployedToday: z.literal('true').optional().transform(value => value === 'true'),
  availableFrom: z.string().date().optional(),
  availableThrough: z.string().date().optional(),
  sort: z.enum(['equipmentCode', 'name', 'currentStatus', 'createdAt', 'updatedAt']).default('equipmentCode'),
  order: z.enum(['asc', 'desc']).default('asc'),
}).strict();
export const equipmentCreateSchema = z.object({
  equipmentCode: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  categoryId: uuidSchema.nullable().optional(),
  type: z.string().trim().min(1).max(80).optional(),
  manufacturer: z.string().trim().min(1).max(200).nullable().optional(),
  make: z.string().trim().min(1).max(200).nullable().optional(),
  model: z.string().trim().min(1).max(200).nullable().optional(),
  serialNumber: z.string().trim().min(1).max(120).nullable().optional(),
  assetTag: z.string().trim().min(1).max(120).nullable().optional(),
  ownershipType: z.string().trim().min(1).max(40).nullable().optional(),
  capacity: z.record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()])).nullable().optional(),
  specifications: z.record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()])).nullable().optional(),
  acquiredOn: z.string().date().nullable().optional(),
  currentStatus: equipmentStatusSchema.default('AVAILABLE'),
  currentProjectId: uuidSchema.nullable().optional(),
  currentSiteId: uuidSchema.nullable().optional(),
  maintenanceIntervalHours: z.number().finite().positive().max(100000).optional(),
  responsibleDepartment: z.string().trim().min(1).max(200).nullable().optional(),
  remarks: z.string().nullable().optional(),
}).strict();
export const equipmentPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  categoryId: uuidSchema.nullable().optional(),
  type: z.string().trim().min(1).max(80).optional(),
  manufacturer: z.string().trim().min(1).max(200).nullable().optional(),
  make: z.string().trim().min(1).max(200).nullable().optional(),
  model: z.string().trim().min(1).max(200).nullable().optional(),
  serialNumber: z.string().trim().min(1).max(120).nullable().optional(),
  assetTag: z.string().trim().min(1).max(120).nullable().optional(),
  ownershipType: z.string().trim().min(1).max(40).nullable().optional(),
  capacity: z.record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()])).nullable().optional(),
  specifications: z.record(z.string(), z.union([z.string(), z.number().finite(), z.boolean(), z.null()])).nullable().optional(),
  acquiredOn: z.string().date().nullable().optional(),
  currentProjectId: uuidSchema.nullable().optional(),
  currentSiteId: uuidSchema.nullable().optional(),
  maintenanceIntervalHours: z.number().finite().positive().max(100000).optional(),
  responsibleDepartment: z.string().trim().min(1).max(200).nullable().optional(),
  remarks: z.string().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.string().min(1).max(80).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const projectQuerySchema = pageQuerySchema.extend({ q: z.string().optional(), status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional() });
export const siteQuerySchema = pageQuerySchema.extend({ q: z.string().trim().max(200).optional(), projectId: uuidSchema.optional(), status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional() });
export const nestedSiteQuerySchema = pageQuerySchema.extend({ q: z.string().trim().max(200).optional(), status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional() });
export const readingListQuerySchema = pageQuerySchema.extend({
  view: z.enum(['correction-candidates', 'corrections']).optional(),
  status: z.enum(['SUBMITTED', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED', 'SUPERSEDED']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
export const workOrderIdParams = z.object({ workOrderId: uuidSchema }).strict();
export const workOrderTaskParams = z.object({ workOrderId: uuidSchema, taskId: uuidSchema }).strict();
export const workOrderListQuerySchema = pageQuerySchema.extend({
  equipmentId: uuidSchema.optional(),
  projectId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  status: z.enum(['DRAFT', 'OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION', 'COMPLETED', 'CANCELLED']).optional(),
  type: z.enum(['PREVENTIVE', 'INSPECTION', 'CORRECTIVE', 'REPAIR']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
export const workOrderCreateSchema = z.object({
  equipmentId: uuidSchema,
  type: z.enum(['PREVENTIVE', 'INSPECTION', 'CORRECTIVE', 'REPAIR']),
  reason: z.string().trim().min(1).max(4000),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  safetyHold: z.boolean().default(false),
  remarks: z.string().max(4000).nullable().optional(),
}).strict();
export const workOrderPatchSchema = z.object({
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  reason: z.string().trim().min(1).max(4000).optional(),
  remarks: z.string().max(4000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const workOrderTaskCreateSchema = z.object({
  description: z.string().trim().min(1).max(2000),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED']).optional(),
}).strict();
export const workOrderTaskPatchSchema = z.object({
  description: z.string().trim().min(1).max(2000).optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED']).optional(),
  finding: z.string().max(4000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const workOrderStartSchema = z.object({ startedAt: z.string().datetime({ offset: true }).optional() }).strict();
export const workOrderCompletionSchema = z.object({
  completedAt: z.string().datetime({ offset: true }).optional(),
  maintenanceHours: z.number().finite().min(0),
  workPerformed: z.string().trim().min(1).max(8000),
  parts: z.array(z.object({ name: z.string().trim().min(1).max(200), quantity: z.number().finite().min(0), unit: z.string().max(80).nullable().optional() }).strict()).max(500).optional(),
  technician: z.string().max(200).nullable().optional(),
  downtimeHours: z.number().finite().min(0).nullable().optional(),
  nextMaintenanceThreshold: z.number().finite().min(0).nullable().optional(),
  remarks: z.string().max(4000).nullable().optional(),
}).strict();
export const workOrderVerificationSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('VERIFY'), reason: z.string().max(4000).nullable().optional() }).strict(),
  z.object({ decision: z.literal('REJECT'), reason: z.string().trim().min(1).max(4000) }).strict(),
]);
export const readingCreateSchema = z.object({
  readAt: z.string().datetime({ offset: true }),
  submittedHours: z.number().finite().min(0),
  projectId: uuidSchema.nullable().optional(),
  siteId: uuidSchema.nullable().optional(),
  source: z.enum(['MANUAL', 'IMPORTED', 'TELEMETRY']),
  remarks: z.string().nullable().optional(),
  idempotencyKey: z.string().min(1).max(120),
}).strict();
export const verifyReadingSchema = z.object({ decision: z.enum(['VERIFY', 'REJECT']), reason: z.string().nullable().optional() }).strict();

export const equipmentStatusTransitionSchema = z.object({
  toStatus: equipmentStatusSchema,
  reason: z.string().trim().min(1).max(4000),
  expectedVersion: z.number().int().positive(),
}).strict();

export const equipmentDecommissionSchema = z.object({
  effectiveAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(1).max(4000),
  confirmationCode: z.string().trim().min(1).max(80),
}).strict();

export const permissionKeySchema = z.enum(PERMISSION_KEYS);
export const humanRoleSchema = z.enum(HUMAN_ROLES);

// Phase 4 additional schemas
export const maintenanceOverviewQuerySchema = z.object({
  projectId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  level: z.enum(['LOW', 'MEDIUM', 'HIGH', 'OVERDUE']).optional(),
  dueFrom: z.string().date().optional(),
  dueThrough: z.string().date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['upcomingAtOrBelowHours', 'nextThreshold']).default('upcomingAtOrBelowHours'),
  order: z.enum(['asc', 'desc']).default('asc'),
}).strict();

export const meterEventParams = z.object({ equipmentId: uuidSchema }).strict();
export const meterEventCreateSchema = z.object({
  kind: z.enum(['RESET', 'REPLACEMENT']),
  occurredAt: z.string().datetime({ offset: true }),
  oldMeterValue: z.number().finite().min(0),
  newMeterValue: z.number().finite().min(0),
  reason: z.string().trim().min(1).max(4000),
  evidenceAttachmentIds: z.array(uuidSchema).max(100).optional(),
}).strict();

export const hourReadingIdParams = z.object({ readingId: uuidSchema }).strict();
export const readingCorrectionSchema = z.object({
  correctedHours: z.number().finite().min(0),
  reason: z.string().trim().min(1).max(4000),
  readAt: z.string().datetime({ offset: true }).optional(),
}).strict();

export const repairStatuses = ['REPORTED', 'AWAITING_INSPECTION', 'DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'AWAITING_VERIFICATION', 'COMPLETED', 'RETURNED_TO_SERVICE', 'CANCELLED'] as const;
export const repairStatusSchema = z.enum(repairStatuses);
export const severitySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export const breakdownIdParams = z.object({ breakdownId: uuidSchema }).strict();
export const breakdownListQuerySchema = pageQuerySchema.extend({
  status: repairStatusSchema.optional(),
  severity: severitySchema.optional(),
});
export const breakdownCreateSchema = z.object({
  equipmentId: uuidSchema,
  reportedAt: z.string().datetime({ offset: true }).optional(),
  projectId: uuidSchema.nullable().optional(),
  siteId: uuidSchema.nullable().optional(),
  description: z.string().trim().min(1).max(4000),
  severity: severitySchema,
  reportedHours: z.number().finite().min(0).nullable().optional(),
  safetyImplications: z.string().max(4000).nullable().optional(),
  immediateAction: z.string().max(4000).nullable().optional(),
}).strict();
export const breakdownStatusSchema = z.object({
  status: repairStatusSchema,
  reason: z.string().trim().min(1).max(4000),
  expectedVersion: z.number().int().min(1),
}).strict();
export const breakdownReturnToServiceSchema = z.object({
  returnedAt: z.string().datetime({ offset: true }),
  condition: z.string().trim().min(1).max(4000),
  reason: z.string().trim().min(1).max(4000),
}).strict();
