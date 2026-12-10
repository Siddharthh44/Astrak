import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { effectivePermissions } from '../auth/policy.js';
import type { Actor } from '../http/types.js';
import { ApiError, forbidden, notFound } from '../http/errors.js';
import type { WorkOrderRepository } from '../maintenance/repository.js';
import { env } from '../config/env.js';
import { whereScope } from '../requirements/routes.js';
import type { AIProvider, AIRequest, AITask, AIStatus, ScopedRecord } from './contracts.js';
import { AICancelledError, AIConcurrencyLimitError, AIOrchestrator, AIOperationRejectedError, AIProvidersUnavailableError, type AIProviderHealth } from './orchestrator.js';
import { createAITools, allowedToolsByTask } from './tools.js';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_PER_OWNER = 100;
const MAX_OVERSIGHT_HISTORY_SCAN = 501;
const FEATURE_KEYS = new Set(['operationsAssistant','managementSummaries','idleRedeployment','maintenanceSummaries','dataQualityInsights','allocationRecommendations','equipmentInsights','maintenanceRisk']);
const FEATURE_BY_TASK: Record<AITask, string> = {
  'operations-assistant': 'operationsAssistant', 'management-summary': 'managementSummaries',
  'maintenance-risk': 'maintenanceRisk', 'idle-redeployment': 'idleRedeployment',
  'data-quality': 'dataQualityInsights', 'allocation-recommendation': 'allocationRecommendations',
  'maintenance-summary': 'maintenanceSummaries', 'equipment-insights': 'equipmentInsights',
};

export type AISettingsValue = {
  enabled: boolean;
  primaryProvider: string | null;
  fallbackOrder: string[];
  timeoutMs: number;
  maxRetries: number;
  circuitBreaker: { failureThreshold: number; openSeconds: number };
  features: Record<string, boolean>;
};
export type AISettingsUpdate = Omit<AISettingsValue, 'primaryProvider'> & { primaryProvider: string };
export type AIHistoryQuery = { page: number; pageSize: number; task?: string; status?: AIStatus; from?: string; to?: string; sort: 'createdAt' | 'task' | 'status'; order: 'asc' | 'desc' };
export type AIAnswer = {
  interactionId: string;
  status: AIStatus;
  answer: string | null;
  recommendations: unknown[];
  visualizations: unknown[];
  dataFreshAt: string | null;
  missingInformation: string[];
  uncertainty: string | null;
  provider: { alias: string | null; fallbackUsed: boolean };
};
type InteractionReference = { type: string; id: string };
type InteractionLike = { requestedById: string; inputRecordRefs: unknown };

function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function parseStrings(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []; }
function parseFeatures(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => FEATURE_KEYS.has(key) && typeof item === 'boolean')) as Record<string, boolean>;
}
function parseCircuitBreaker(value: unknown) {
  if (!isRecord(value)) return { failureThreshold: 3, openSeconds: 30 };
  const failureThreshold = Number(value.failureThreshold);
  const openSeconds = Number(value.openSeconds);
  return {
    failureThreshold: Number.isInteger(failureThreshold) && failureThreshold >= 1 && failureThreshold <= 10 ? failureThreshold : 3,
    openSeconds: Number.isInteger(openSeconds) && openSeconds >= 1 && openSeconds <= 3600 ? openSeconds : 30,
  };
}
function dateStart(value: string) { return new Date(`${value}T00:00:00+05:30`); }
function dateEndExclusive(value: string) { return new Date(dateStart(value).getTime() + 24 * 60 * 60 * 1000); }
function toDateRange(from?: string, to?: string) {
  return from || to ? { createdAt: { ...(from ? { gte: dateStart(from) } : {}), ...(to ? { lt: dateEndExclusive(to) } : {}) } } : {};
}
function interactionDto(row: any) {
  return {
    id: row.id, requestedById: row.requestedById, task: row.task, status: row.status,
    providerAlias: row.providerAlias, fallbackUsed: row.fallbackUsed,
    startedAt: row.startedAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
    latencyMs: row.latencyMs, inputRecordRefs: Array.isArray(row.inputRecordRefs) ? row.inputRecordRefs : [],
    output: row.output ?? null, uncertainty: row.uncertainty ?? null,
    validationIssues: row.validationIssues ?? [], createdAt: row.createdAt.toISOString(),
  };
}

export class AIService {
  private readonly tools;
  private cachedOrchestrator: { key: string; value: AIOrchestrator } | null = null;

  constructor(
    private readonly deps: { db: PrismaClient; repository: AstrakRepository; workOrders?: WorkOrderRepository; providers?: readonly AIProvider[] },
  ) {
    this.tools = createAITools(deps);
  }

  private async currentActor(actorId: string): Promise<Actor> {
    const user = await this.deps.repository.findUserById(actorId);
    if (!user || user.status !== 'ACTIVE') throw forbidden();
    return { id: user.id, role: user.role, status: user.status, permissions: effectivePermissions(user.role, user.grants), projectIds: user.projectIds, siteIds: user.siteIds };
  }

  private async savedSettings(): Promise<AISettingsValue> {
    const row = await this.deps.db.aiSettings.findUnique({ where: { id: 'default' } });
    const wasUpdated = Boolean(row?.updatedById);
    const fallbackOrder = wasUpdated ? parseStrings(row?.fallbackOrder) : env.AI_FALLBACK_ORDER;
    const primaryProvider = row?.primaryProvider ?? fallbackOrder[0] ?? null;
    return {
      enabled: row?.enabled ?? false,
      primaryProvider,
      fallbackOrder,
      timeoutMs: row?.timeoutMs ?? env.AI_TIMEOUT_MS,
      maxRetries: row?.maxRetries ?? 0,
      circuitBreaker: parseCircuitBreaker(row?.circuitBreaker),
      features: parseFeatures(row?.features),
    };
  }

  async readSettings(): Promise<AISettingsValue> {
    const saved = await this.savedSettings();
    const approved = new Set(env.AI_APPROVED_PROVIDER_ALIASES);
    const primaryProvider = saved.primaryProvider && approved.has(saved.primaryProvider) ? saved.primaryProvider : null;
    const fallbackOrder = saved.fallbackOrder.filter((alias) => approved.has(alias));
    const providerAliases = new Set((this.deps.providers ?? []).map((provider) => provider.alias));
    const configured = Boolean(primaryProvider && providerAliases.has(primaryProvider) && fallbackOrder.every((alias) => providerAliases.has(alias)));
    return { ...saved, enabled: saved.enabled && env.AI_ENABLED && configured, primaryProvider, fallbackOrder };
  }

  async updateSettings(actorId: string, requestId: string, update: AISettingsUpdate): Promise<AISettingsValue> {
    const actor = await this.currentActor(actorId);
    if (!actor.permissions.includes('ai.configure')) throw forbidden();
    const approved = new Set(env.AI_APPROVED_PROVIDER_ALIASES);
    if (!approved.has(update.primaryProvider) || update.fallbackOrder.some((alias) => !approved.has(alias)) || new Set(update.fallbackOrder).size !== update.fallbackOrder.length || update.fallbackOrder.includes(update.primaryProvider)) {
      throw new ApiError(422, 'AI_CONFIGURATION_REJECTED', 'Provider aliases must be distinct members of the server allowlist.');
    }
    if (update.timeoutMs < 100 || update.timeoutMs > 60_000 || update.maxRetries > 2 || update.circuitBreaker.failureThreshold > 10 || update.circuitBreaker.openSeconds > 3600) {
      throw new ApiError(422, 'AI_CONFIGURATION_REJECTED', 'AI safety settings exceed the supported bounds.');
    }
    if (Object.keys(update.features).some((key) => !FEATURE_KEYS.has(key))) throw new ApiError(422, 'AI_CONFIGURATION_REJECTED', 'One or more AI feature keys are not supported.');
    const providers = new Set((this.deps.providers ?? []).map((provider) => provider.alias));
    if (update.enabled && (!env.AI_ENABLED || !providers.has(update.primaryProvider) || update.fallbackOrder.some((alias) => !providers.has(alias)))) {
      throw new ApiError(422, 'AI_CONFIGURATION_REJECTED', 'AI cannot be enabled until deployment configuration and an approved provider adapter are present.');
    }

    await this.deps.db.$transaction(async (tx) => {
      const before = await tx.aiSettings.findUnique({ where: { id: 'default' } });
      await tx.aiSettings.upsert({
        where: { id: 'default' },
        create: {
          id: 'default', enabled: update.enabled, primaryProvider: update.primaryProvider,
          fallbackOrder: update.fallbackOrder, timeoutMs: update.timeoutMs, maxRetries: update.maxRetries,
          circuitBreaker: update.circuitBreaker, features: update.features, updatedById: actorId,
        },
        update: {
          enabled: update.enabled, primaryProvider: update.primaryProvider,
          fallbackOrder: update.fallbackOrder, timeoutMs: update.timeoutMs, maxRetries: update.maxRetries,
          circuitBreaker: update.circuitBreaker, features: update.features, updatedById: actorId,
        },
      });
      await tx.auditEvent.create({ data: {
        actorId, actorType: 'USER', action: 'ai.settings.update', resourceType: 'AI_SETTINGS', requestId,
        before: before ? { enabled: before.enabled, primaryProvider: before.primaryProvider, fallbackOrder: before.fallbackOrder, timeoutMs: before.timeoutMs, maxRetries: before.maxRetries } : Prisma.JsonNull,
        after: { enabled: update.enabled, primaryProvider: update.primaryProvider, fallbackOrder: update.fallbackOrder, timeoutMs: update.timeoutMs, maxRetries: update.maxRetries },
        outcome: 'SUCCESS', metadata: { features: Object.keys(update.features), circuitBreaker: update.circuitBreaker },
      } });
    });
    this.cachedOrchestrator = null;
    return this.readSettings();
  }

  private async orchestrator(): Promise<AIOrchestrator> {
    const saved = await this.savedSettings();
    const approved = new Set(env.AI_APPROVED_PROVIDER_ALIASES);
    const primaryAlias = saved.primaryProvider && approved.has(saved.primaryProvider) ? saved.primaryProvider : null;
    const fallbackOrder = saved.fallbackOrder.filter((alias) => approved.has(alias));
    const enabled = saved.enabled && env.AI_ENABLED;
    const key = JSON.stringify({ enabled, primaryAlias, fallbackOrder, timeout: saved.timeoutMs, retries: saved.maxRetries, breaker: saved.circuitBreaker, features: saved.features });
    if (this.cachedOrchestrator?.key === key) return this.cachedOrchestrator.value;
    const value = new AIOrchestrator({
      enabled, primaryAlias, fallbackOrder, approvedAliases: env.AI_APPROVED_PROVIDER_ALIASES,
      timeoutMs: saved.timeoutMs, requestTimeoutMs: env.AI_REQUEST_TIMEOUT_MS, maxRetries: saved.maxRetries,
      failureThreshold: saved.circuitBreaker.failureThreshold, circuitOpenSeconds: saved.circuitBreaker.openSeconds,
      maxToolCalls: env.AI_MAX_TOOL_CALLS, maxIterations: env.AI_MAX_ITERATIONS,
      maxRequestChars: env.AI_MAX_REQUEST_CHARS, maxContextChars: env.AI_MAX_CONTEXT_CHARS,
      maxResponseChars: env.AI_MAX_RESPONSE_CHARS, maxConcurrentPerUser: env.AI_MAX_CONCURRENT_PER_USER,
      providers: this.deps.providers ?? [], tools: this.tools,
      refreshActor: async (actorId) => this.currentActor(actorId),
      verifyRecords: (actorId, records) => this.verifyRecords(actorId, records),
    });
    this.cachedOrchestrator = { key, value };
    return value;
  }

  async providerHealth(): Promise<{ checkedAt: string; providers: AIProviderHealth[] }> {
    const settings = await this.readSettings();
    const orchestrator = await this.orchestrator();
    return { checkedAt: new Date().toISOString(), providers: orchestrator.providerHealth().map((provider) => ({ ...provider, status: settings.enabled ? provider.status : provider.status === 'UNCONFIGURED' ? 'UNCONFIGURED' : 'DISABLED' })) };
  }

  private async verifyRecords(actorId: string, records: readonly ScopedRecord[]) {
    const actor = await this.currentActor(actorId);
    if (!actor.permissions.includes('ai.use')) throw forbidden();
    for (const source of records) {
      if (source.id === null) continue;
      let visible = false;
      if (source.type === 'EQUIPMENT' && actor.permissions.includes('equipment.read')) visible = Boolean(await this.deps.repository.findEquipmentInScope(source.id, actor));
      else if (source.type === 'HOUR_READING' && actor.permissions.includes('readings.read')) visible = Boolean(await this.deps.repository.findReadingInScope(source.id, actor));
      else if (source.type === 'WORK_ORDER' && actor.permissions.includes('maintenance.read') && this.deps.workOrders) visible = Boolean(await this.deps.workOrders.findDetail(actor, source.id));
      else if (source.type === 'REQUIREMENT' && actor.permissions.includes('requirements.read')) visible = Boolean(await this.deps.db.requirement.findFirst({ where: { AND: [whereScope(actor), { id: source.id }] }, select: { id: true } }));
      if (!visible) throw forbidden();
    }
  }

  private async persistInteraction(args: {
    actorId: string; requestId: string; task: AITask; startedAt: Date; status: AIStatus;
    providerAlias?: string | null; fallbackUsed?: boolean; answer?: AIAnswer | null; records?: readonly ScopedRecord[];
    latencyMs: number; validationIssues?: string[]; toolNames?: string[]; usage?: { inputTokens?: number; outputTokens?: number } | null;
  }) {
    const id = randomUUID();
    const completedAt = new Date();
    const references: InteractionReference[] = (args.records ?? []).filter((item): item is ScopedRecord & { id: string } => item.id !== null).map((item) => ({ type: item.type, id: item.id }));
    const output = args.answer ? {
      status: args.answer.status, answer: args.answer.answer, recommendations: args.answer.recommendations,
      visualizations: args.answer.visualizations, dataFreshAt: args.answer.dataFreshAt,
      missingInformation: args.answer.missingInformation, provider: args.answer.provider,
    } as Prisma.InputJsonValue : Prisma.JsonNull;
    await this.deps.db.$transaction(async (tx) => {
      await tx.aiInteraction.deleteMany({ where: { requestedById: args.actorId, expiresAt: { lte: completedAt } } });
      const overflow = await tx.aiInteraction.findMany({ where: { requestedById: args.actorId, expiresAt: { gt: completedAt } }, orderBy: { createdAt: 'desc' }, skip: MAX_HISTORY_PER_OWNER - 1, select: { id: true } });
      if (overflow.length) await tx.aiInteraction.deleteMany({ where: { id: { in: overflow.map((row) => row.id) } } });
      await tx.aiInteraction.create({ data: {
        id, requestedById: args.actorId, task: args.task, status: args.status, providerAlias: args.providerAlias ?? null,
        fallbackUsed: args.fallbackUsed ?? false, startedAt: args.startedAt, completedAt, latencyMs: args.latencyMs,
        inputRecordRefs: references as unknown as Prisma.InputJsonValue, output, uncertainty: args.answer?.uncertainty ?? null,
        validationIssues: args.validationIssues ?? [], requestId: args.requestId,
        expiresAt: new Date(completedAt.getTime() + RETENTION_MS),
      } });
      await tx.auditEvent.create({ data: {
        actorId: args.actorId, actorType: 'USER', action: 'ai.interaction', resourceType: 'AI_INTERACTION', resourceId: id,
        requestId: args.requestId, outcome: args.status,
        after: { status: args.status, providerAlias: args.providerAlias ?? null, fallbackUsed: args.fallbackUsed ?? false },
        metadata: {
          task: args.task, toolNames: [...new Set(args.toolNames ?? [])], latencyMs: args.latencyMs,
          ...(args.usage ? { inputTokens: args.usage.inputTokens ?? null, outputTokens: args.usage.outputTokens ?? null } : {}),
          validationIssues: args.validationIssues ?? [],
        },
      } });
    });
    return id;
  }

  async run(request: AIRequest, requestId: string): Promise<AIAnswer> {
    const startedAt = new Date();
    let result;
    try {
      const config = await this.savedSettings();
      if (config.features[FEATURE_BY_TASK[request.task]] === false) throw new ApiError(503, 'AI_FEATURE_DISABLED', 'This AI capability is disabled by the administrator.');
      result = await (await this.orchestrator()).run(request);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'AI_FEATURE_DISABLED') throw error;
      if (error instanceof AIConcurrencyLimitError) throw new ApiError(429, 'RATE_LIMITED', 'An AI request is already running for this account.');
      const status: AIStatus = error instanceof AIProvidersUnavailableError ? 'PROVIDERS_UNAVAILABLE' : 'REJECTED_BY_VALIDATION';
      const validationIssues = error instanceof AIProvidersUnavailableError ? [] : [error instanceof AICancelledError ? 'REQUEST_CANCELLED' : 'AI_REQUEST_REJECTED'];
      if (error instanceof AIProvidersUnavailableError || error instanceof AICancelledError || error instanceof AIOperationRejectedError || error instanceof ApiError) {
        await this.persistInteraction({ actorId: request.actorId, requestId, task: request.task, startedAt, status, latencyMs: Date.now() - startedAt.getTime(), validationIssues });
      }
      if (error instanceof AIProvidersUnavailableError) throw new ApiError(503, 'AI_PROVIDERS_UNAVAILABLE', 'AI assistance is temporarily unavailable.');
      if (error instanceof AIOperationRejectedError) throw new ApiError(422, 'AI_OUTPUT_REJECTED', 'The AI response did not pass safety and grounding validation.');
      if (error instanceof AICancelledError) throw new ApiError(499, 'REQUEST_CANCELLED', 'The request was cancelled.');
      if (error instanceof ApiError) throw error;
      throw error;
    }
    const interactionId = await this.persistInteraction({
      actorId: request.actorId, requestId, task: request.task, startedAt, status: result.result.status,
      providerAlias: result.providerAlias, fallbackUsed: result.fallbackUsed, records: result.records,
      latencyMs: Date.now() - startedAt.getTime(), toolNames: result.toolNames, usage: result.usage,
      answer: {
        interactionId: '', ...result.result, dataFreshAt: new Date().toISOString(),
        provider: { alias: result.providerAlias, fallbackUsed: result.fallbackUsed },
      },
    });
    return {
      interactionId, ...result.result, dataFreshAt: new Date().toISOString(),
      provider: { alias: result.providerAlias, fallbackUsed: result.fallbackUsed },
    };
  }

  async listInteractions(actorId: string, query: AIHistoryQuery) {
    const actor = await this.currentActor(actorId);
    if (!actor.permissions.includes('ai.use')) throw forbidden();
    const oversight = actor.role === 'ADMINISTRATOR' && actor.permissions.includes('audit.read');
    const cutoff = new Date(Date.now() - RETENTION_MS);
    const from = query.from ? dateStart(query.from) : cutoff;
    const createdAt: Prisma.DateTimeFilter<'AiInteraction'> = { gte: from > cutoff ? from : cutoff, ...(query.to ? { lt: dateEndExclusive(query.to) } : {}) };
    const where: Prisma.AiInteractionWhereInput = { expiresAt: { gt: new Date() }, createdAt, ...(query.task ? { task: query.task } : {}), ...(query.status ? { status: query.status } : {}), ...(!oversight ? { requestedById: actorId } : {}) };
    const rows = await this.deps.db.aiInteraction.findMany({ where, orderBy: { createdAt: 'desc' }, take: oversight ? MAX_OVERSIGHT_HISTORY_SCAN : MAX_HISTORY_PER_OWNER });
    if (oversight && rows.length >= MAX_OVERSIGHT_HISTORY_SCAN) throw new ApiError(503, 'AI_HISTORY_UNAVAILABLE', 'The interaction history requires a narrower retention window.');
    const visible = [];
    for (const row of rows) if (await this.canReadInteraction(actor, row)) visible.push(row);
    visible.sort((a, b) => {
      const av = query.sort === 'task' ? a.task : query.sort === 'status' ? a.status : a.createdAt.getTime();
      const bv = query.sort === 'task' ? b.task : query.sort === 'status' ? b.status : b.createdAt.getTime();
      const comparison = av < bv ? -1 : av > bv ? 1 : a.id.localeCompare(b.id);
      return query.order === 'asc' ? comparison : -comparison;
    });
    const start = (query.page - 1) * query.pageSize;
    return { rows: visible.slice(start, start + query.pageSize).map(interactionDto), total: visible.length };
  }

  async getInteraction(actorId: string, interactionId: string) {
    const actor = await this.currentActor(actorId);
    if (!actor.permissions.includes('ai.use')) throw forbidden();
    const row = await this.deps.db.aiInteraction.findFirst({ where: { id: interactionId, expiresAt: { gt: new Date() } } });
    if (!row || !await this.canReadInteraction(actor, row)) throw notFound();
    return interactionDto(row);
  }

  private async canReadInteraction(actor: Actor, row: InteractionLike) {
    if (row.requestedById !== actor.id && !(actor.role === 'ADMINISTRATOR' && actor.permissions.includes('audit.read'))) return false;
    const parsed = z.array(z.object({ type: z.string().min(1).max(80), id: z.string().uuid() }).strict()).max(100).safeParse(row.inputRecordRefs);
    if (!parsed.success) return false;
    for (const ref of parsed.data) {
      try { await this.verifyRecords(actor.id, [{ type: ref.type, id: ref.id, facts: {} }]); }
      catch { return false; }
    }
    return true;
  }
}
