import { z } from 'zod';
import { env } from '../config/env.js';
import type { AIProvider, AIRequest, AIResult } from './contracts.js';

const tableVisualizationSchema = z.object({
  kind: z.literal('TABLE'),
  title: z.string(),
  columns: z.array(z.object({ key: z.string(), label: z.string(), unit: z.string().nullable() }).strict()),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))),
}).strict();
const chartVisualizationSchema = z.object({
  kind: z.literal('CHART'),
  title: z.string(),
  chartType: z.enum(['BAR', 'LINE', 'DONUT']),
  xKey: z.string(),
  series: z.array(z.object({
    key: z.string(), label: z.string(), unit: z.string().nullable(),
    points: z.array(z.object({ x: z.union([z.string(), z.number()]), y: z.number() }).strict()),
  }).strict()),
}).strict();

const resultSchema = z.object({
  status: z.enum(['COMPLETED', 'INSUFFICIENT_DATA']),
  answer: z.string().nullable(),
  recommendations: z.array(z.object({
    recordRef: z.object({ type: z.string().min(1), id: z.string().uuid() }).strict(),
    rank: z.number().int().positive(),
    reason: z.string(),
    supportingFacts: z.array(z.object({
      label: z.string().optional(),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
      sourceRef: z.object({ type: z.string().optional(), id: z.string().uuid().optional() }).strict().optional(),
    }).strict()),
    constraints: z.array(z.string()),
    confidence: z.number().min(0).max(1).nullable(),
  }).strict()),
  visualizations: z.array(z.union([tableVisualizationSchema, chartVisualizationSchema])),
  missingInformation: z.array(z.string()),
  uncertainty: z.string().nullable(),
}).strict();

export class AIProvidersUnavailableError extends Error {
  constructor() { super('Configured AI providers are unavailable.'); this.name = 'AIProvidersUnavailableError'; }
}

export type AIOrchestratorOptions = {
  enabled?: boolean;
  approvedAliases?: readonly string[];
  fallbackOrder?: readonly string[];
  timeoutMs?: number;
  providers: readonly AIProvider[];
};

/** Provider-independent orchestration. Authorization and deterministic business rules must run before this boundary. */
export class AIOrchestrator {
  private readonly aliases: readonly string[];
  private readonly approved: ReadonlySet<string>;
  constructor(private readonly options: AIOrchestratorOptions) {
    this.approved = new Set(options.approvedAliases ?? env.AI_APPROVED_PROVIDER_ALIASES);
    this.aliases = options.fallbackOrder ?? env.AI_FALLBACK_ORDER;
    const duplicateAliases = new Set<string>();
    for (const alias of this.aliases) {
      if (!this.approved.has(alias)) throw new Error(`AI fallback alias '${alias}' is not on the approved provider allowlist.`);
      if (duplicateAliases.has(alias)) throw new Error(`AI fallback alias '${alias}' is duplicated.`);
      duplicateAliases.add(alias);
    }
    for (const provider of options.providers) {
      if (!this.approved.has(provider.alias)) throw new Error(`Provider '${provider.alias}' is not approved.`);
    }
  }

  async run(request: AIRequest): Promise<AIResult> {
    if (!(this.options.enabled ?? env.AI_ENABLED)) throw new Error('AI is disabled by configuration.');
    if (request.records.some((record) => !request.allowedRecordRefs.has(`${record.type}:${record.id}`))) throw new Error('AI input contains a record outside the authorized scope.');
    const providerByAlias = new Map(this.options.providers.map((provider) => [provider.alias, provider]));
    for (const alias of this.aliases) {
      const provider = providerByAlias.get(alias);
      if (!provider) continue;
      try {
        const timeoutMs = this.options.timeoutMs ?? env.AI_TIMEOUT_MS;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const raw = await Promise.race([
          provider.generate({ task: request.task, question: request.question, records: request.records }, timeoutMs),
          new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('AI provider timed out.')), timeoutMs); }),
        ]).finally(() => { if (timeout) clearTimeout(timeout); });
        const result = resultSchema.parse(raw);
        for (const recommendation of result.recommendations) {
          if (!request.allowedRecordRefs.has(`${recommendation.recordRef.type}:${recommendation.recordRef.id}`)) throw new Error('AI output referenced a record outside the authorized scope.');
        }
        return result;
      } catch {
        // Provider errors and schema/grounding failures are treated alike; continue in configured order.
      }
    }
    throw new AIProvidersUnavailableError();
  }
}
