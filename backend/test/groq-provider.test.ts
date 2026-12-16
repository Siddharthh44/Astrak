import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIProviderError } from '../src/ai/contracts.js';
import type { AIProviderRequest } from '../src/ai/contracts.js';
import { createGroqProvider, GroqProvider } from '../src/ai/providers/groq.js';
import { createAITools } from '../src/ai/tools.js';

const request = {
  task: 'operations-assistant' as const,
  question: 'Which assets are available?',
  context: {}, policy: 'Use authorized evidence only.', records: [], iteration: 1,
  tools: [{ name: 'equipment.search', description: 'Search authorized equipment.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } }],
};

afterEach(() => vi.unstubAllGlobals());

describe('Groq provider adapter', () => {
  it('uses server facts for ranked candidates and rejects a code outside the eligible records', async () => {
    const candidateId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const rankedRequest: AIProviderRequest = {
      ...request, task: 'allocation-recommendation', iteration: 2,
      records: [{
        id: candidateId, type: 'EQUIPMENT',
        facts: {
          equipmentCode: 'EQ-001', name: 'Synthetic excavator', status: 'AVAILABLE', location: 'Plant yard',
          verifiedHours: 320, remainingServiceHours: 180, maintenanceStatus: 'NORMAL', availableForRequestedPeriod: true,
        },
      }],
    };
    const reply = (equipmentCode: string) => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        status: 'COMPLETED', answer: 'One asset matches.', missingInformation: [], uncertainty: null,
        rankedCandidates: [{ equipmentCode, reason: 'The service allowance covers the expected duty.' }],
      }) } }],
    }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(reply('EQ-001')).mockResolvedValueOnce(reply('EQ-999')));
    const provider = new GroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-20b' });
    await expect(provider.complete(rankedRequest, new AbortController().signal)).resolves.toMatchObject({
      kind: 'final', output: { recommendations: [{
        recordRef: { type: 'EQUIPMENT', id: candidateId }, rank: 1,
        supportingFacts: expect.arrayContaining([{ label: 'Verified hours', value: 320, sourceRef: { type: 'EQUIPMENT', id: candidateId } }]),
      }] },
    });
    await expect(provider.complete(rankedRequest, new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('is absent without server credentials', () => {
    expect(createGroqProvider({ apiKey: '', model: 'openai/gpt-oss-20b' })).toBeNull();
  });

  it('sends bounded compatible requests and parses tool calls', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body));
      expect(sent.model).toBe('openai/gpt-oss-20b');
      expect(sent.tools[0].function.name).toBe('equipment.search');
      expect(sent.tool_choice).toBe('required');
      expect(sent.response_format).toBeUndefined();
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-key');
      const argumentsJson = JSON.stringify({ limit: 5 });
      return new Response(JSON.stringify({
        choices: [{ message: { tool_calls: [{ type: 'function', function: { name: 'equipment.search', arguments: argumentsJson } }] } }],
        usage: { prompt_tokens: 12, completion_tokens: 3 },
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const provider = new GroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-20b' });
    await expect(provider.complete(request, new AbortController().signal)).resolves.toEqual({ kind: 'tool_calls', calls: [{ name: 'equipment.search', arguments: { limit: 5 } }] });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('maps authentication and rate-limit responses to safe provider errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 })).mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'retry-after': '2' } })));
    const provider = new GroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-20b' });
    await expect(provider.complete(request, new AbortController().signal)).rejects.toMatchObject<Partial<AIProviderError>>({ code: 'INVALID_CREDENTIALS', retryable: false });
    await expect(provider.complete(request, new AbortController().signal)).rejects.toMatchObject<Partial<AIProviderError>>({ code: 'RATE_LIMITED', retryable: true, retryAfterMs: 2000 });
  });

  it('distinguishes invalid tool arguments from unrelated provider HTTP 400 responses', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: {
        type: 'invalid_request_error', code: 'tool_use_failed',
        message: 'maintenance.search parameters have an invalid UUID',
        failed_generation: '{"projectId":"Synthetic Test Project"}',
      } }), { status: 400 }))
      .mockResolvedValueOnce(new Response('{"error":{"code":"invalid_value"}}', { status: 400 })));
    const provider = new GroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-20b' });
    await expect(provider.complete(request, new AbortController().signal)).rejects.toMatchObject({ code: 'TOOL_VALIDATION_FAILED', retryable: false });
    await expect(provider.complete(request, new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_REQUEST', retryable: false });
    const maintenanceSearch = createAITools({} as Parameters<typeof createAITools>[0]).find((tool) => tool.name === 'maintenance.search')!;
    const projectName = 'Synthetic Test Project';
    expect(maintenanceSearch.inputSchema.safeParse({ projectId: projectName }).success).toBe(false);
    expect(maintenanceSearch.inputSchema.safeParse({ projectName, status: 'OVERDUE' }).success).toBe(true);
    expect(maintenanceSearch.providerSchema.properties).toMatchObject({
      projectId: { type: 'string', format: 'uuid' }, projectName: { type: 'string' },
    });
  });

  it('parses only the expected final envelope and rejects malformed JSON', async () => {
    const provider = new GroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-20b' });
    const response = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 5, completion_tokens: 7 } }), { status: 200 });
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body));
      expect(sent.response_format).toMatchObject({ type: 'json_schema', json_schema: { strict: true } });
      expect(sent.tools).toBeUndefined();
      return response('{"status":"INSUFFICIENT_DATA","answer":null,"missingInformation":[],"uncertainty":null}');
    });
    vi.stubGlobal('fetch', fetchMock);
    const finalRequest = { ...request, iteration: 2 };
    await expect(provider.complete(finalRequest, new AbortController().signal)).resolves.toMatchObject({ kind: 'final', usage: { inputTokens: 5, outputTokens: 7 } });
    fetchMock.mockResolvedValueOnce(response('not-json'));
    await expect(provider.complete(finalRequest, new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE', retryable: false });
  });
});
