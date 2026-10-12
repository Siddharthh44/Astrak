import { z } from 'zod';
import { HUMAN_ROLES, PERMISSION_KEYS } from '../auth/policy.js';

export const uuidSchema = z.string().uuid();
export const loginSchema = z.object({ email: z.string().email().max(320), password: z.string().min(1) }).strict();
export const projectIdParams = z.object({ projectId: uuidSchema }).strict();
export const readingIdParams = z.object({ readingId: uuidSchema }).strict();
export const equipmentIdParams = z.object({ equipmentId: uuidSchema }).strict();
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.string().min(1).max(80).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const projectQuerySchema = pageQuerySchema.extend({ q: z.string().optional(), status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).optional() });
export const siteQuerySchema = pageQuerySchema.extend({ projectId: uuidSchema.optional(), status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional() });
export const nestedSiteQuerySchema = pageQuerySchema.extend({ status: z.enum(['ACTIVE', 'INACTIVE', 'CLOSED']).optional() });
export const readingListQuerySchema = pageQuerySchema.extend({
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

export const permissionKeySchema = z.enum(PERMISSION_KEYS);
export const humanRoleSchema = z.enum(HUMAN_ROLES);
