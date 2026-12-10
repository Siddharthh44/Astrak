import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Actor } from '../src/http/types.js';
import type { AIProvider, AIProviderRequest, AITool, ScopedRecord } from '../src/ai/contracts.js';
import { AICancelledError, AIConcurrencyLimitError, AIOperationRejectedError, AIOrchestrator } from '../src/ai/orchestrator.js';

const actor: Actor = {
  id: '11111111-1111-4111-8111-111111111111', role: 'PROJECT_DIRECTOR', status: 'ACTIVE',
  permissions: ['ai.use', 'equipment.read'], projectIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'], siteIds: [],
};
const equipment: ScopedRecord = {
  type: 'EQUIPMENT', id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', facts: { status: 'AVAILABLE' },
};
const output = (overrides: Record<string, unknown> = {}) => ({
  status: 'COMPLETED', answer: 'The scoped equipment is available.', recommendations: [],
  visualizations: [], missingInformation: [], uncertainty: null, ...overrides,
});

function tool(execute = async () => [equipment]): AITool {
  return {
    name: 'equipment.search', description: 'Search scoped equipment.', inputSchema: z.object({}).strict(),
    providerSchema: { type: 'object', properties: {}, additionalProperties: false },
    requiredPermissions: ['equipment.read'], allowedTasks: ['operations-assistant'], readOnly: true,
    maxResultBytes: 10_000, timeoutMs: 500,
    execute: async () => execute(),
  };
}

function provider(alias: string, complete: AIProvider['complete'], capabilities = { structuredOutput: true, toolCalling: true, streaming: false }): AIProvider {
  return { alias, complete, capabilities };
}

function options(providers: AIProvider[], overrides: Partial<ConstructorParameters<typeof AIOrchestrator>[0]> = {}) {
  return {
    enabled: true, primaryAlias: providers[0]?.alias ?? null, fallbackOrder: providers.slice(1).map((item) => item.alias),
    approvedAliases: providers.map((item) => item.alias), timeoutMs: 500, requestTimeoutMs: 2_000, maxRetries: 0,
    failureThreshold: 3, circuitOpenSeconds: 30, maxToolCalls: 2, maxIterations: 2,
    maxRequestChars: 1_000, maxContextChars: 2_000, maxResponseChars: 1_000,
    maxConcurrentPerUser: 1, providers, tools: [tool()],
    refreshActor: async () => actor, verifyRecords: async () => undefined,
    ...overrides,
  };
}

const ask = (overrides: Record<string, unknown> = {}) => ({
  task: 'operations-assistant' as const, question: 'Summarize the scoped equipment.', actorId: actor.id,
  allowedToolNames: ['equipment.search'], ...overrides,
});
const findEquipment = { kind: 'tool_calls', calls: [{ name: 'equipment.search', arguments: {} }] };

describe('AI orchestration safety', () => {
  it('rejects fabricated recommendation references after real scoped tool data is loaded', async () => {
    const providerCall = vi.fn(async (_request: AIProviderRequest, _signal: AbortSignal) => {
      if (providerCall.mock.calls.length === 1) return findEquipment;
      return { kind: 'final', output: output({ recommendations: [{
        recordRef: { type: 'EQUIPMENT', id: '99999999-9999-4999-8999-999999999999' }, rank: 1,
        reason: 'Fabricated equipment.', supportingFacts: [{ label: 'Status', value: 'AVAILABLE', sourceRef: { type: 'EQUIPMENT', id: equipment.id! } }], constraints: [], confidence: null,
      }] }) };
    });
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', providerCall)]));
    await expect(orchestrator.run(ask())).rejects.toBeInstanceOf(AIOperationRejectedError);
  });

  it('rejects visualization values that are absent from verified tool facts', async () => {
    let iteration = 0;
    const complete = async () => {
      iteration += 1;
      return iteration === 1 ? findEquipment : { kind: 'final', output: output({ visualizations: [{
        kind: 'TABLE', title: 'Equipment status', columns: [{ key: 'status', label: 'Status', unit: null }], rows: [{ status: 'DECOMMISSIONED' }],
      }] }) };
    };
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', complete)]));
    await expect(orchestrator.run(ask())).rejects.toBeInstanceOf(AIOperationRejectedError);
  });

  it('does not accept an uncalibrated confidence score', async () => {
    let iteration = 0;
    const complete = async () => {
      iteration += 1;
      return iteration === 1 ? findEquipment : { kind: 'final', output: output({ recommendations: [{
        recordRef: { type: 'EQUIPMENT', id: equipment.id }, rank: 1, reason: 'Available.',
        supportingFacts: [{ label: 'Status', value: 'AVAILABLE', sourceRef: { type: 'EQUIPMENT', id: equipment.id } }],
        constraints: [], confidence: 0.9,
      }] }) };
    };
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', complete)]));
    await expect(orchestrator.run(ask())).rejects.toBeInstanceOf(AIOperationRejectedError);
  });

  it('does not call a provider when caller-controlled context exceeds the request budget', async () => {
    const complete = vi.fn(async () => findEquipment);
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', complete)], { maxContextChars: 100 }));
    await expect(orchestrator.run(ask({ context: { preferences: 'x'.repeat(200) } }))).rejects.toBeInstanceOf(AIOperationRejectedError);
    expect(complete).not.toHaveBeenCalled();
  });

  it('rejects idle redeployment recommendations while movement evidence is unavailable', async () => {
    let iteration = 0;
    const complete = async () => {
      iteration += 1;
      return iteration === 1 ? findEquipment : { kind: 'final', output: output() };
    };
    const idleTool: AITool = { ...tool(), allowedTasks: ['idle-redeployment'] };
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', complete)], {
      tools: [idleTool], maxIterations: 2,
    }));
    await expect(orchestrator.run(ask({ task: 'idle-redeployment' }))).rejects.toBeInstanceOf(AIOperationRejectedError);
  });

  it('applies the per-user in-flight limit and releases it after cancellation', async () => {
    let started!: () => void;
    const pending = new Promise<unknown>((resolve) => { started = () => resolve(findEquipment); });
    const complete = vi.fn(async () => pending);
    const orchestrator = new AIOrchestrator(options([provider('synthetic-unit', complete)], { maxIterations: 2 }));
    const controller = new AbortController();
    const first = orchestrator.run(ask({ signal: controller.signal }));
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    await expect(orchestrator.run(ask())).rejects.toBeInstanceOf(AIConcurrencyLimitError);
    controller.abort();
    await expect(first).rejects.toBeInstanceOf(AICancelledError);
    started();
  });
});
