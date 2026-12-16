import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validation.js';
import type { PrismaClient } from '@prisma/client';
import type { WorkOrderRepository } from '../maintenance/repository.js';
import type { AIProvider, AIRequest, AITask } from './contracts.js';
import { AIService, type AIHistoryQuery, type AISettingsUpdate } from './service.js';
import { allowedToolsByTask } from './tools.js';
import { env } from '../config/env.js';
import { PostgresRateLimitStore } from '../http/postgres-rate-limit-store.js';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);
const timestamp = z.string().datetime({ offset: true });
const assistantRequest = z.object({ question: z.string().trim().min(1).max(4000), projectId: uuid.optional(), siteId: uuid.optional(), conversationId: uuid.nullable().optional(), providerRequired: z.boolean().optional() }).strict();
const summaryRequest = z.object({
  period: z.object({ from: date, through: date }).strict(),
  projectIds: z.array(uuid).max(20).optional(), siteIds: z.array(uuid).max(20).optional(),
}).strict().refine((value) => value.period.from <= value.period.through);
const idleRequest = z.object({ projectId: uuid.optional(), siteId: uuid.optional(), asOf: timestamp.optional(), minIdleDays: z.number().int().min(0).max(36500).optional() }).strict().default({});
const maintenanceSummaryRequest = z.object({ workOrderId: uuid.optional(), attachmentIds: z.array(uuid).max(20).optional(), question: z.string().trim().min(1).max(4000).optional() }).strict().default({});
const dataQualityRequest = z.object({ projectId: uuid.optional(), siteId: uuid.optional(), equipmentId: uuid.optional() }).strict().default({});
const allocationRecommendationRequest = z.object({ candidateLimit: z.number().int().min(1).max(20).default(10), preferences: z.record(z.string().max(80), z.unknown()).optional() }).strict().default({ candidateLimit: 10 });
const historyQuery = z.object({
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  task: z.string().trim().min(1).max(80).optional(), from: date.optional(), to: date.optional(),
  status: z.enum(['COMPLETED','INSUFFICIENT_DATA','PROVIDERS_UNAVAILABLE','REJECTED_BY_VALIDATION']).optional(),
  sort: z.enum(['createdAt','task','status']).default('createdAt'), order: z.enum(['asc','desc']).default('desc'),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const settingsUpdate = z.object({
  enabled: z.boolean(), primaryProvider: z.string().trim().min(1).max(120), fallbackOrder: z.array(z.string().trim().min(1).max(120)).max(10),
  timeoutMs: z.number().int().min(100).max(60_000), maxRetries: z.number().int().min(0).max(2),
  circuitBreaker: z.object({ failureThreshold: z.number().int().min(1).max(10), openSeconds: z.number().int().min(1).max(3600) }).strict().default({ failureThreshold: 3, openSeconds: 30 }),
  features: z.record(z.string().min(1).max(80), z.boolean()).default({}),
}).strict();
const equipmentParams = z.object({ equipmentId: uuid }).strict();
const requirementParams = z.object({ requirementId: uuid }).strict();
const interactionParams = z.object({ interactionId: uuid }).strict();

function cancellation(req: any, res: any) {
  const controller = new AbortController();
  const onAborted = () => controller.abort();
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  req.once('aborted', onAborted); res.once('close', onClose);
  return { signal: controller.signal, dispose: () => { req.removeListener('aborted', onAborted); res.removeListener('close', onClose); } };
}

function requestQuestion(task: AITask, question: string, actorId: string, context: Record<string, unknown>, allowedToolNames: readonly string[], signal: AbortSignal): AIRequest {
  return { task, question, actorId, context, allowedToolNames, signal };
}

function executeAI(service: AIService, task: AITask, question: string, context: Record<string, unknown>, allowed: readonly string[], req: any, res: any) {
  const abort = cancellation(req, res);
  return service.run(requestQuestion(task, question, req.actor!.id, context, allowed, abort.signal), req.requestId)
    .then((answer) => res.json({ data: answer, meta: { requestId: req.requestId } }))
    .finally(abort.dispose);
}

export function createAIRouter(repository: AstrakRepository, db: PrismaClient, workOrders?: WorkOrderRepository, providers: readonly AIProvider[] = []) {
  const router = Router();
  const auth = requireAuth(repository);
  const service = new AIService({ repository, db, workOrders, providers });
  const aiLimiter = rateLimit({
    ...(env.NODE_ENV === 'production' ? { store: new PostgresRateLimitStore(db, 'ai', env.AI_RATE_LIMIT_WINDOW_MS) } : {}),
    windowMs: env.AI_RATE_LIMIT_WINDOW_MS,
    limit: env.AI_RATE_LIMIT_MAX,
    keyGenerator: (req) => `actor:${req.actor?.id ?? 'anonymous'}`,
    standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many AI requests.', requestId: req.requestId } }),
  });

  router.post('/ai/operations-assistant', auth, requirePermission('ai.use'), requireCsrf, aiLimiter, validate('body', assistantRequest), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof assistantRequest>;
    const question = input.question;
    const verificationQueue = /\bwork orders?\b/i.test(question) && /\bverif\w*/i.test(question);
    const maintenanceStatus = /\boverdue\b/i.test(question) && /\b(maintenance|service|assets)\b/i.test(question) ? 'OVERDUE'
      : /\b(approaching|upcoming)\b/i.test(question) && /\b(maintenance|service)\b/i.test(question) ? 'UPCOMING' : undefined;
    const context = { projectId: input.projectId, siteId: input.siteId, maintenanceStatus, providerRequired: input.providerRequired === true };
    const tools = verificationQueue ? ['maintenance.verification-queue']
      : maintenanceStatus ? ['maintenance.search'] : allowedToolsByTask['operations-assistant'];
    return executeAI(service, 'operations-assistant', question, context, tools, req, res);
  });
  router.get('/equipment/:equipmentId/ai-insights', auth, requirePermission('ai.use'), requirePermission('equipment.read'), aiLimiter, validate('params', equipmentParams), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as z.infer<typeof equipmentParams>;
    return executeAI(service, 'equipment-insights', 'Summarize the current scoped equipment record and verified operational facts.', { equipmentId }, allowedToolsByTask['equipment-insights'], req, res);
  });
  router.get('/equipment/:equipmentId/maintenance-risk', auth, requirePermission('ai.use'), requirePermission('maintenance.read'), aiLimiter, validate('params', equipmentParams), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as z.infer<typeof equipmentParams>;
    return executeAI(service, 'maintenance-risk', 'Assess maintenance risk using verified operating-hour history and the deterministic maintenance calculation. State insufficient data when required facts are absent.', { equipmentId }, allowedToolsByTask['maintenance-risk'], req, res);
  });
  router.post('/requirements/:requirementId/allocation-recommendations', auth, requirePermission('ai.use'), requirePermission('requirements.read'), requirePermission('equipment.read'), requirePermission('allocations.read'), requirePermission('maintenance.read'), requireCsrf, aiLimiter, validate('params', requirementParams), validate('body', allocationRecommendationRequest), async (req, res) => {
    const { requirementId } = res.locals.validated.params as z.infer<typeof requirementParams>;
    const input = res.locals.validated.body as z.infer<typeof allocationRecommendationRequest>;
    return executeAI(service, 'allocation-recommendation', 'Rank only the server-verified candidates for this requirement. A recommendation is not an allocation approval.', { requirementId, candidateLimit: input.candidateLimit, preferences: input.preferences ?? {} }, allowedToolsByTask['allocation-recommendation'], req, res);
  });
  router.post('/ai/management-summaries', auth, requirePermission('ai.use'), requireCsrf, aiLimiter, validate('body', summaryRequest), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof summaryRequest>;
    const context = { from: input.period.from, through: input.period.through, projectIds: input.projectIds ?? [], siteIds: input.siteIds ?? [] };
    return executeAI(service, 'management-summary', 'Summarize actual authorized operational metrics for the reporting period. Distinguish current status facts from date-filtered verified readings.', context, allowedToolsByTask['management-summary'], req, res);
  });
  router.post('/ai/idle-redeployment', auth, requirePermission('ai.use'), requireCsrf, aiLimiter, validate('body', idleRequest), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof idleRequest>;
    const context = { projectId: input.projectId, siteId: input.siteId, asOf: input.asOf ?? null, minIdleDays: input.minIdleDays ?? null };
    return executeAI(service, 'idle-redeployment', 'Check whether scoped equipment can be considered for idle redeployment. Do not name candidates as idle unless movement and current deployment evidence verifies the idle interval.', context, allowedToolsByTask['idle-redeployment'], req, res);
  });
  router.post('/ai/maintenance-summaries', auth, requirePermission('ai.use'), requirePermission('maintenance.read'), requireCsrf, aiLimiter, validate('body', maintenanceSummaryRequest), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof maintenanceSummaryRequest>;
    if ((input.attachmentIds ?? []).length) throw new ApiError(501, 'UNSUPPORTED_FEATURE', 'Attachment storage and scanned-content retrieval are not available.');
    if (!input.workOrderId) throw new ApiError(422, 'AI_SOURCE_REQUIRED', 'Provide an authorized workOrderId to summarize.');
    const taskQuestion = input.question ?? 'Summarize the authorized work-order state and task completion evidence.';
    const context = { workOrderId: input.workOrderId };
    return executeAI(service, 'maintenance-summary', taskQuestion, context, allowedToolsByTask['maintenance-summary'], req, res);
  });
  router.post('/ai/data-quality-insights', auth, requirePermission('ai.use'), requireCsrf, aiLimiter, validate('body', dataQualityRequest), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof dataQualityRequest>;
    return executeAI(service, 'data-quality', 'Identify deterministic, reviewable equipment data gaps in the requested authorized scope. Report flags as review items, not confirmed errors.', { ...input }, allowedToolsByTask['data-quality'], req, res);
  });
  router.get('/ai/provider-status', auth, requirePermission('ai.use'), validate('query', z.object({}).strict()), async (_req, res) => {
    const data = await service.providerHealth();
    res.json({ data, meta: { requestId: _req.requestId } });
  });
  router.get('/ai/interactions', auth, requirePermission('ai.use'), validate('query', historyQuery), async (req, res) => {
    const input = res.locals.validated.query as AIHistoryQuery;
    const result = await service.listInteractions(req.actor!.id, input);
    res.json({ data: result.rows, meta: { requestId: req.requestId, page: input.page, pageSize: input.pageSize, total: result.total, totalPages: result.total ? Math.ceil(result.total / input.pageSize) : 0 } });
  });
  router.get('/ai/interactions/:interactionId', auth, requirePermission('ai.use'), validate('params', interactionParams), async (req, res) => {
    const { interactionId } = res.locals.validated.params as z.infer<typeof interactionParams>;
    const data = await service.getInteraction(req.actor!.id, interactionId);
    res.json({ data, meta: { requestId: req.requestId } });
  });
  router.get('/settings/ai', auth, requirePermission('ai.configure'), async (_req, res) => {
    res.json({ data: await service.readSettings(), meta: { requestId: _req.requestId } });
  });
  router.patch('/settings/ai', auth, requirePermission('ai.configure'), requireCsrf, aiLimiter, validate('body', settingsUpdate), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof settingsUpdate>;
    const saved: AISettingsUpdate = { ...input, features: input.features };
    const data = await service.updateSettings(req.actor!.id, req.requestId, saved);
    res.json({ data, meta: { requestId: req.requestId } });
  });
  return router;
}

export const aiApiSchemas = { assistantRequest, summaryRequest, idleRequest, maintenanceSummaryRequest, dataQualityRequest, allocationRecommendationRequest, historyQuery, settingsUpdate };
