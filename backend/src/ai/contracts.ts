export type ScopedRecord = { type: string; id: string; facts: Record<string, string | number | boolean | null> };
export type AIRequest = {
  task: 'operations-assistant' | 'management-summary' | 'maintenance-risk' | 'idle-redeployment' | 'data-quality';
  question: string;
  records: ScopedRecord[];
  allowedRecordRefs: ReadonlySet<string>;
};
export type AIRecommendation = { recordRef: { type: string; id: string }; rank: number; reason: string; supportingFacts: unknown[]; constraints: string[]; confidence: number | null };
export type AIResult = {
  status: 'COMPLETED' | 'INSUFFICIENT_DATA' | 'PROVIDERS_UNAVAILABLE' | 'REJECTED_BY_VALIDATION';
  answer: string | null;
  recommendations: AIRecommendation[];
  visualizations: unknown[];
  missingInformation: string[];
  uncertainty: string | null;
};

export interface AIProvider {
  readonly alias: string;
  generate(request: Omit<AIRequest, 'allowedRecordRefs'>, timeoutMs: number): Promise<unknown>;
}
