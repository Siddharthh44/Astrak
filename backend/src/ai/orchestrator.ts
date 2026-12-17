import { z } from 'zod';
import { env } from '../config/env.js';
import { ApiError, forbidden, notFound } from '../http/errors.js';
import type { Actor } from '../http/types.js';
import type { AITool, AIProvider, AIRequest, AIResult, ScopedRecord } from './contracts.js';
import { AIProviderError, AI_SYSTEM_POLICY } from './contracts.js';

const scalar = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const aiRecordType = z.enum(['EQUIPMENT', 'HOUR_READING', 'WORK_ORDER', 'REQUIREMENT']);
const tableVisualizationSchema = z.object({
  kind: z.literal('TABLE'), title: z.string().max(160),
  columns: z.array(z.object({ key: z.string().max(80), label: z.string().max(160), unit: z.string().max(40).nullable() }).strict()).max(20),
  rows: z.array(z.record(z.string().max(80), scalar)).max(100),
}).strict();
const chartVisualizationSchema = z.object({
  kind: z.literal('CHART'), title: z.string().max(160), chartType: z.enum(['BAR', 'LINE', 'DONUT']), xKey: z.string().max(80),
  series: z.array(z.object({ key: z.string().max(80), label: z.string().max(160), unit: z.string().max(40).nullable(), points: z.array(z.object({ x: z.union([z.string().max(160), z.number().finite()]), y: z.number().finite() }).strict()).max(100) }).strict()).max(20),
}).strict();
export const aiResultSchema = z.object({
  status: z.enum(['COMPLETED', 'INSUFFICIENT_DATA']),
  answer: z.string().max(env.AI_MAX_RESPONSE_CHARS).nullable(),
  recommendations: z.array(z.object({
    recordRef: z.object({ type: aiRecordType, id: z.string().uuid() }).strict(),
    rank: z.number().int().positive(), reason: z.string().max(1000),
    supportingFacts: z.array(z.object({
      label: z.string().max(160).optional(), value: scalar.optional(),
      sourceRef: z.object({ type: aiRecordType, id: z.string().uuid() }).strict(),
    }).strict()).min(1).max(20),
    constraints: z.array(z.string().max(500)).max(30), confidence: z.null(),
  }).strict()).max(100),
  visualizations: z.array(z.union([tableVisualizationSchema, chartVisualizationSchema])).max(8),
  missingInformation: z.array(z.string().max(500)).max(30),
  uncertainty: z.string().max(1000).nullable(),
}).strict();

/** A visualization cell must retain its fact key and stay with its source record. */
export function visualizationsGrounded(visualizations: z.infer<typeof aiResultSchema>['visualizations'], records: readonly ScopedRecord[]): boolean {
  const contains = (record: ScopedRecord, key: string, value: string | number | boolean | null) =>
    Object.prototype.hasOwnProperty.call(record.facts, key) && record.facts[key] === value;
  for (const visualization of visualizations) {
    if (visualization.kind === 'TABLE') {
      const columns = new Set(visualization.columns.map((column) => column.key));
      if (!columns.size || columns.size !== visualization.columns.length || visualization.columns.some((column) => !records.some((record) => Object.prototype.hasOwnProperty.call(record.facts, column.key)))) return false;
      for (const row of visualization.rows) {
        const cells = Object.entries(row);
        if (!cells.length || cells.some(([key]) => !columns.has(key)) || !records.some((record) => cells.every(([key, value]) => contains(record, key, value)))) return false;
      }
    } else {
      if (!records.some((record) => Object.prototype.hasOwnProperty.call(record.facts, visualization.xKey))) return false;
      const seriesKeys = new Set(visualization.series.map((series) => series.key));
      if (!seriesKeys.size || seriesKeys.size !== visualization.series.length) return false;
      for (const series of visualization.series) {
        if (!records.some((record) => Object.prototype.hasOwnProperty.call(record.facts, series.key))) return false;
        if (series.points.some((point) => !records.some((record) => contains(record, visualization.xKey, point.x) && contains(record, series.key, point.y)))) return false;
      }
    }
  }
  return true;
}

const providerTurnSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tool_calls'), calls: z.array(z.object({ name: z.string().min(1).max(120), arguments: z.unknown() }).strict()).min(1).max(12) }).strict(),
  z.object({ kind: z.literal('final'), output: z.unknown(), usage: z.object({ inputTokens: z.number().int().nonnegative().optional(), outputTokens: z.number().int().nonnegative().optional() }).strict().optional() }).strict(),
]);

export class AIProvidersUnavailableError extends Error {
  constructor(readonly failureCode = 'PROVIDER_NOT_CONFIGURED') {
    super('Configured AI providers are unavailable.');
    this.name = 'AIProvidersUnavailableError';
  }
}
export class AICancelledError extends Error {
  constructor() { super('AI request was cancelled.'); this.name = 'AICancelledError'; }
}
export class AIOperationRejectedError extends Error {
  constructor() { super('The AI response or requested tool was rejected by validation.'); this.name = 'AIOperationRejectedError'; }
}
export class AIConcurrencyLimitError extends Error {
  constructor() { super('An AI request is already running for this account.'); this.name = 'AIConcurrencyLimitError'; }
}

export type AIProviderHealth = {
  alias: string;
  model: string | null;
  status: 'OPERATIONAL' | 'HEALTHY' | 'AI_DISABLED' | 'API_KEY_MISSING' | 'PROVIDER_NOT_CONFIGURED' | 'INVALID_CREDENTIALS' | 'UNSUPPORTED_MODEL' | 'PROVIDER_UNAVAILABLE' | 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'DEGRADED' | 'CIRCUIT_OPEN' | 'DISABLED' | 'UNCONFIGURED' | 'UNKNOWN';
  isPrimary: boolean;
  fallbackOrder: number | null;
  latencyMs: number | null;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
};

export type AIOrchestratorOptions = {
  enabled: boolean;
  primaryAlias: string | null;
  fallbackOrder: readonly string[];
  approvedAliases: readonly string[];
  timeoutMs: number;
  requestTimeoutMs?: number;
  maxRetries: number;
  failureThreshold: number;
  circuitOpenSeconds: number;
  maxToolCalls?: number;
  maxIterations?: number;
  maxRequestChars?: number;
  maxContextChars?: number;
  maxResponseChars?: number;
  maxConcurrentPerUser?: number;
  providers: readonly AIProvider[];
  tools: readonly AITool[];
  refreshActor(actorId: string): Promise<Actor>;
  verifyRecords(actorId: string, records: readonly ScopedRecord[]): Promise<void>;
};

type RunResult = { result: AIResult; providerAlias: string; model: string | null; fallbackUsed: boolean; toolNames: string[]; records: ScopedRecord[]; usage: { inputTokens?: number; outputTokens?: number } | null };
type ProviderHealthState = { failures: number; openUntil: number; lastSuccessAt: string | null; lastErrorCode: string | null; latencyMs: number | null };

function refKey(type: string, id: string) { return `${type.toUpperCase()}:${id.toLowerCase()}`; }
function contextKey(record: ScopedRecord) { return record.id ? refKey(record.type, record.id) : `${record.type.toUpperCase()}:_AGGREGATE`; }
function jsonLength(value: unknown) { try { return Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch { return Number.MAX_SAFE_INTEGER; } }

function constrainToolArguments(name: string, raw: unknown, context: Readonly<Record<string, unknown>>) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const args = { ...(raw as Record<string, unknown>) };
  const pinnedKey = name === 'maintenance.work-order-summary' ? 'workOrderId'
    : name === 'requirements.allocation-candidates' ? 'requirementId'
      : name === 'data-quality.equipment-gaps' ? 'equipmentId'
      : ['equipment.detail', 'equipment.availability', 'maintenance.status', 'readings.verified-history'].includes(name) ? 'equipmentId' : null;
  if (pinnedKey && typeof context[pinnedKey] === 'string') {
    const pinned = context[pinnedKey] as string;
    if (args[pinnedKey] !== undefined && args[pinnedKey] !== pinned) throw notFound();
    args[pinnedKey] = pinned;
  }
  if (['equipment.search', 'data-quality.equipment-gaps'].includes(name)) {
    for (const key of ['projectId', 'siteId'] as const) {
      if (typeof context[key] === 'string') {
        if (args[key] !== undefined && args[key] !== context[key]) throw notFound();
        args[key] = context[key];
      }
    }
    for (const key of ['projectIds', 'siteIds'] as const) {
      if (Array.isArray(context[key])) {
        const allowed = context[key] as unknown[];
        const supplied = args[key];
        if (Array.isArray(supplied) && supplied.some((item) => !allowed.includes(item))) throw notFound();
        if (typeof args[key === 'projectIds' ? 'projectId' : 'siteId'] === 'string' && !allowed.includes(args[key === 'projectIds' ? 'projectId' : 'siteId'])) throw notFound();
        args[key] = Array.isArray(supplied) ? supplied : allowed;
      }
    }
  }
  if (name === 'readings.verified-history') {
    for (const key of ['from', 'through'] as const) if (typeof context[key] === 'string') {
      if (args[key] !== undefined && args[key] !== context[key]) throw notFound();
      args[key] = context[key];
    }
  }
  return args;
}

function linkedAbort(parent: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  const onAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) onAbort();
  else parent?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  return { controller, dispose: () => { clearTimeout(timer); parent?.removeEventListener('abort', onAbort); } };
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new AIProviderError('UPSTREAM_TIMEOUT', true));
  return new Promise<T>((resolve, reject) => {
    const aborted = () => { signal.removeEventListener('abort', aborted); reject(new AIProviderError('UPSTREAM_TIMEOUT', true)); };
    signal.addEventListener('abort', aborted, { once: true });
    promise.then(
      (value) => { signal.removeEventListener('abort', aborted); resolve(value); },
      (error) => { signal.removeEventListener('abort', aborted); reject(error); },
    );
  });
}

function waitFor(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AICancelledError());
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); signal.removeEventListener('abort', onAbort); reject(new AICancelledError()); };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** All providers receive already-authorized data and a server-built read-only tool set. */
export class AIOrchestrator {
  private readonly approved: ReadonlySet<string>;
  private readonly aliases: readonly string[];
  private readonly providerByAlias: ReadonlyMap<string, AIProvider>;
  private readonly health = new Map<string, ProviderHealthState>();
  private readonly inFlightByActor = new Map<string, number>();

  constructor(private readonly options: AIOrchestratorOptions) {
    this.approved = new Set(options.approvedAliases);
    const primary = options.primaryAlias ? [options.primaryAlias] : [];
    this.aliases = [...primary, ...options.fallbackOrder.filter((alias) => alias !== options.primaryAlias)];
    if (new Set(this.aliases).size !== this.aliases.length) throw new Error('AI provider order contains duplicate aliases.');
    for (const alias of this.aliases) if (!this.approved.has(alias)) throw new Error('AI provider order contains an unapproved alias.');
    const providers = new Map<string, AIProvider>();
    for (const provider of options.providers) {
      if (!this.approved.has(provider.alias) || providers.has(provider.alias)) throw new Error('AI provider registry contains an unapproved or duplicate alias.');
      providers.set(provider.alias, provider);
      this.health.set(provider.alias, { failures: 0, openUntil: 0, lastSuccessAt: null, lastErrorCode: null, latencyMs: null });
    }
    this.providerByAlias = providers;
    for (const tool of options.tools) if (!tool.readOnly) throw new Error('Only read-only AI tools may be registered.');
  }

  providerHealth(now = new Date()): AIProviderHealth[] {
    const nowMs = now.getTime();
    return this.aliases.map((alias, index) => {
      const state = this.health.get(alias);
      const configured = this.providerByAlias.has(alias);
      let status: AIProviderHealth['status'] = !this.options.enabled ? 'DISABLED' : configured ? 'UNKNOWN' : 'UNCONFIGURED';
      if (configured && state?.openUntil && state.openUntil > nowMs) status = 'CIRCUIT_OPEN';
      else if (configured && state?.failures) status = 'DEGRADED';
      else if (configured && state?.lastSuccessAt) status = 'HEALTHY';
      return { alias, model: this.providerByAlias.get(alias)?.model ?? null, status, isPrimary: index === 0, fallbackOrder: index === 0 ? null : index, latencyMs: state?.latencyMs ?? null, lastSuccessAt: state?.lastSuccessAt ?? null, lastErrorCode: state?.lastErrorCode ?? null };
    });
  }

  async run(request: AIRequest): Promise<RunResult> {
    const requestLimit = this.options.maxRequestChars ?? env.AI_MAX_REQUEST_CHARS;
    if (request.question.length > requestLimit || jsonLength(request.context ?? {}) > (this.options.maxContextChars ?? env.AI_MAX_CONTEXT_CHARS)) throw new AIOperationRejectedError();
    if (!this.options.enabled || this.aliases.length === 0) throw new AIProvidersUnavailableError();
    if (request.signal?.aborted) throw new AICancelledError();

    const current = await this.options.refreshActor(request.actorId);
    if (current.status !== 'ACTIVE' || !current.permissions.includes('ai.use')) throw forbidden();
    const maxConcurrent = this.options.maxConcurrentPerUser ?? env.AI_MAX_CONCURRENT_PER_USER;
    const inFlight = this.inFlightByActor.get(request.actorId) ?? 0;
    if (inFlight >= maxConcurrent) throw new AIConcurrencyLimitError();
    this.inFlightByActor.set(request.actorId, inFlight + 1);

    const requestSignal = linkedAbort(request.signal, this.options.requestTimeoutMs ?? env.AI_REQUEST_TIMEOUT_MS);
    try {
      const aliases = this.aliases.filter((alias) => this.providerByAlias.has(alias));
      if (aliases.length === 0) throw new AIProvidersUnavailableError();
      let invalidProviderOutput = false;
      let failureCode = 'PROVIDER_NOT_CONFIGURED';
      for (const alias of aliases) {
        if (requestSignal.controller.signal.aborted) throw new AICancelledError();
        const provider = this.providerByAlias.get(alias)!;
        const state = this.health.get(alias)!;
        if (state.openUntil > Date.now()) {
          failureCode = 'CIRCUIT_OPEN';
          continue;
        }
        if (!provider.capabilities.structuredOutput) {
          state.lastErrorCode = 'UNSUPPORTED_CAPABILITY';
          failureCode = state.lastErrorCode;
          continue;
        }
        const started = Date.now();
        try {
          const result = await this.runProvider(provider, request, requestSignal.controller.signal);
          state.failures = 0; state.openUntil = 0; state.lastSuccessAt = new Date().toISOString(); state.lastErrorCode = null; state.latencyMs = Date.now() - started;
          return { ...result, providerAlias: alias, model: provider.model ?? null, fallbackUsed: this.aliases[0] !== alias };
        } catch (error) {
          if (error instanceof ApiError || error instanceof AICancelledError || error instanceof AIOperationRejectedError) throw error;
          if (error instanceof AIProviderError && error.code === 'INVALID_RESPONSE') invalidProviderOutput = true;
          state.failures += 1;
          state.lastErrorCode = error instanceof AIProviderError ? error.code : 'UNKNOWN';
          failureCode = state.lastErrorCode;
          state.latencyMs = Date.now() - started;
          if (state.failures >= this.options.failureThreshold) state.openUntil = Date.now() + this.options.circuitOpenSeconds * 1000;
          if (error instanceof AIProviderError && error.retryable) {
            for (let attempt = 0; attempt < this.options.maxRetries; attempt += 1) {
              if (requestSignal.controller.signal.aborted) throw new AICancelledError();
              const retryDelay = Math.min(error.retryAfterMs ?? 250 * (2 ** attempt), 1_000);
              await waitFor(retryDelay, requestSignal.controller.signal);
              try {
                const retried = await this.runProvider(provider, request, requestSignal.controller.signal);
                state.failures = 0; state.openUntil = 0; state.lastSuccessAt = new Date().toISOString(); state.lastErrorCode = null; state.latencyMs = Date.now() - started;
                return { ...retried, providerAlias: alias, model: provider.model ?? null, fallbackUsed: this.aliases[0] !== alias };
              } catch (retryError) {
                if (retryError instanceof ApiError || retryError instanceof AICancelledError || retryError instanceof AIOperationRejectedError) throw retryError;
                if (retryError instanceof AIProviderError && retryError.code === 'INVALID_RESPONSE') invalidProviderOutput = true;
                state.lastErrorCode = retryError instanceof AIProviderError ? retryError.code : 'UNKNOWN';
                failureCode = state.lastErrorCode;
                state.failures += 1;
                if (state.failures >= this.options.failureThreshold) state.openUntil = Date.now() + this.options.circuitOpenSeconds * 1000;
                if (!(retryError instanceof AIProviderError) || !retryError.retryable) break;
              }
            }
          }
        }
      }
      if (invalidProviderOutput) throw new AIOperationRejectedError();
      throw new AIProvidersUnavailableError(failureCode);
    } finally {
      requestSignal.dispose();
      const remaining = Math.max(0, (this.inFlightByActor.get(request.actorId) ?? 1) - 1);
      if (remaining) this.inFlightByActor.set(request.actorId, remaining);
      else this.inFlightByActor.delete(request.actorId);
    }
  }

  private async runProvider(provider: AIProvider, request: AIRequest, signal: AbortSignal): Promise<Omit<RunResult, 'providerAlias' | 'model' | 'fallbackUsed'>> {
    const records = new Map<string, ScopedRecord>();
    const usedToolNames: string[] = [];
    let usage: RunResult['usage'] = null;
    const maxCalls = this.options.maxToolCalls ?? env.AI_MAX_TOOL_CALLS;
    const maxIterations = this.options.maxIterations ?? env.AI_MAX_ITERATIONS;
    const maxContextChars = this.options.maxContextChars ?? env.AI_MAX_CONTEXT_CHARS;
    const maxResponseChars = this.options.maxResponseChars ?? env.AI_MAX_RESPONSE_CHARS;
    let toolCallCount = 0;

    for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
      if (signal.aborted) throw new AICancelledError();
      const actor = await this.options.refreshActor(request.actorId);
      if (actor.status !== 'ACTIVE' || !actor.permissions.includes('ai.use')) throw forbidden();
      const taskTools = this.options.tools.filter((tool) => request.allowedToolNames.includes(tool.name) && tool.allowedTasks.includes(request.task) && tool.requiredPermissions.every((permission) => actor.permissions.includes(permission)));
      const toolSchemas = taskTools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.providerSchema }));
      const visibleRecords = [...records.values()];
      await this.options.verifyRecords(request.actorId, visibleRecords);
      const providerRequest = { task: request.task, question: request.question, context: request.context ?? {}, policy: AI_SYSTEM_POLICY, records: visibleRecords, tools: toolSchemas, iteration };
      if (request.question.length + jsonLength(request.context ?? {}) + jsonLength(visibleRecords) + jsonLength(toolSchemas) > maxContextChars) throw new AIOperationRejectedError();

      const timeout = linkedAbort(signal, this.options.timeoutMs);
      let raw: unknown;
      try {
        raw = await withAbort(provider.complete(providerRequest, timeout.controller.signal), timeout.controller.signal);
      } catch (error) {
        if (signal.aborted) throw new AICancelledError();
        if (error instanceof AIProviderError) throw error;
        throw new AIProviderError('UPSTREAM_UNAVAILABLE', true);
      } finally { timeout.dispose(); }
      if (jsonLength(raw) > maxResponseChars * 2) throw new AIProviderError('INVALID_RESPONSE', false);
      const turn = providerTurnSchema.safeParse(raw);
      if (!turn.success) throw new AIProviderError('INVALID_RESPONSE', false);

      if (turn.data.kind === 'tool_calls') {
        if (!provider.capabilities.toolCalling) throw new AIProviderError('UNSUPPORTED_CAPABILITY', false);
        if (iteration === maxIterations || toolCallCount + turn.data.calls.length > maxCalls) throw new AIProviderError('INVALID_RESPONSE', false);
        for (const call of turn.data.calls) {
          const tool = taskTools.find((candidate) => candidate.name === call.name);
          if (!tool) throw new AIProviderError('INVALID_RESPONSE', false);
          const parsed = tool.inputSchema.safeParse(constrainToolArguments(tool.name, call.arguments, request.context ?? {}));
          if (!parsed.success) throw new AIProviderError('INVALID_RESPONSE', false);
          const freshActor = await this.options.refreshActor(request.actorId);
          if (freshActor.status !== 'ACTIVE' || !freshActor.permissions.includes('ai.use') || tool.requiredPermissions.some((permission) => !freshActor.permissions.includes(permission))) throw forbidden();
          const toolTimeout = linkedAbort(signal, Math.min(tool.timeoutMs, this.options.timeoutMs));
          try {
            const result = await withAbort(tool.execute(parsed.data, request.actorId, toolTimeout.controller.signal, request.context ?? {}), toolTimeout.controller.signal);
            if (jsonLength(result) > tool.maxResultBytes) throw new AIProviderError('INVALID_RESPONSE', false);
            for (const record of result) {
              const key = contextKey(record);
              if (records.has(key)) records.set(key, { ...records.get(key)!, facts: { ...records.get(key)!.facts, ...record.facts } });
              else records.set(key, record);
            }
            usedToolNames.push(tool.name); toolCallCount += 1;
          } catch (error) {
            if (signal.aborted) throw new AICancelledError();
            if (error instanceof ApiError || error instanceof AICancelledError || error instanceof AIOperationRejectedError) throw error;
            throw error instanceof AIProviderError ? error : new AIProviderError('UPSTREAM_UNAVAILABLE', true);
          } finally { toolTimeout.dispose(); }
          if (jsonLength([...records.values()]) > maxContextChars) throw new AIProviderError('INVALID_RESPONSE', false);
        }
        continue;
      }

      usage = turn.data.usage ?? null;
      if (jsonLength(turn.data.output) > maxResponseChars * 2) throw new AIProviderError('INVALID_RESPONSE', false);
      const parsedResult = aiResultSchema.safeParse(turn.data.output);
      if (!parsedResult.success) throw new AIProviderError('INVALID_RESPONSE', false);
      if (request.task === 'idle-redeployment' && (parsedResult.data.status !== 'INSUFFICIENT_DATA' || parsedResult.data.recommendations.length > 0)) throw new AIProviderError('INVALID_RESPONSE', false);
      const known = new Set([...records.values()].filter((record) => record.id !== null).map((record) => refKey(record.type, record.id!)));
      if (!visualizationsGrounded(parsedResult.data.visualizations, [...records.values()])) throw new AIProviderError('INVALID_RESPONSE', false);
      for (const recommendation of parsedResult.data.recommendations) {
        if (!known.has(refKey(recommendation.recordRef.type, recommendation.recordRef.id))) throw new AIProviderError('INVALID_RESPONSE', false);
        if (request.task === 'allocation-recommendation' && recommendation.recordRef.type !== 'EQUIPMENT') throw new AIProviderError('INVALID_RESPONSE', false);
        if (['equipment-insights','maintenance-risk'].includes(request.task) && recommendation.recordRef.type !== 'EQUIPMENT') throw new AIProviderError('INVALID_RESPONSE', false);
        for (const fact of recommendation.supportingFacts) {
          if (fact.sourceRef && !known.has(refKey(fact.sourceRef.type, fact.sourceRef.id))) throw new AIProviderError('INVALID_RESPONSE', false);
          if (fact.value !== undefined) {
            const source = records.get(refKey(fact.sourceRef.type, fact.sourceRef.id));
            if (!source || !Object.values(source.facts).some((value) => value === fact.value)) throw new AIProviderError('INVALID_RESPONSE', false);
          }
        }
      }
      const finalActor = await this.options.refreshActor(request.actorId);
      if (finalActor.status !== 'ACTIVE' || !finalActor.permissions.includes('ai.use')) throw forbidden();
      await this.options.verifyRecords(request.actorId, [...records.values()]);
      if (toolCallCount === 0) throw new AIProviderError('INVALID_RESPONSE', false);
      return { result: parsedResult.data, toolNames: [...new Set(usedToolNames)], records: [...records.values()], usage };
    }
    throw new AIProviderError('INVALID_RESPONSE', false);
  }
}
