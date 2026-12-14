import {validateDeploymentEnvironment} from './deployment-policy.js';
import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  OUTBOX_WORKER_ENABLED: z.enum(['true','false']).default('false'),
  OUTBOX_SCHEDULER_ENABLED: z.enum(['true','false']).default('false'),
  CRON_SECRET: z.string().default(''),
  OUTBOX_SCHEDULER_TOKEN: z.string().default('').transform((value) => value || process.env.CRON_SECRET || ''),
  OUTBOX_SCHEDULER_MAX_EVENTS: z.coerce.number().int().min(1).max(100).default(20),
  OUTBOX_SCHEDULER_MAX_DURATION_MS: z.coerce.number().int().min(100).max(30_000).default(10_000),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().optional(),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive().optional(),
  DB_POOL_TIMEOUT_SECONDS: z.coerce.number().int().positive().optional(),
  DB_CONNECT_TIMEOUT_SECONDS: z.coerce.number().int().positive().optional(),
  SESSION_COOKIE_NAME: z.string().default('astrak_session'),
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().positive().default(12),
  SESSION_COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SESSION_COOKIE_DOMAIN: z.string().optional().default(''),
  APP_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(3).default(1),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),
  UNAUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(12).default(12),
  AUTH_MODE: z.enum(['LOCAL','CORPORATE_SSO']).default('LOCAL'),
  CORPORATE_AUTH_ENABLED: z.enum(['true','false']).default('false'),
  CORPORATE_EMAIL_DOMAINS: z.string().default(''),
  OIDC_ISSUER: z.string().default(''),
  OIDC_CLIENT_ID: z.string().default(''),
  OIDC_CLIENT_SECRET: z.string().default(''),
  OIDC_REDIRECT_URI: z.string().default(''),
  OIDC_ALLOWED_TENANT_IDS: z.string().default(''),
  INVITATION_EXPIRY_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  AI_ENABLED: z.enum(['true','false']).default('false').transform((v) => v === 'true'),
  GROQ_API_KEY: z.string().default(''),
  GROQ_MODEL: z.string().trim().min(1).max(120).default('openai/gpt-oss-20b'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(10_000),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(30_000),
  AI_APPROVED_PROVIDER_ALIASES: z.string().default('groq'),
  AI_FALLBACK_ORDER: z.string().default('groq'),
  AI_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(12).default(4),
  AI_MAX_ITERATIONS: z.coerce.number().int().min(1).max(8).default(3),
  AI_MAX_REQUEST_CHARS: z.coerce.number().int().min(100).max(10_000).default(4_000),
  AI_MAX_CONTEXT_CHARS: z.coerce.number().int().min(1_000).max(50_000).default(12_000),
  AI_MAX_RESPONSE_CHARS: z.coerce.number().int().min(100).max(12_000).default(6_000),
  AI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
  AI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(120).default(10),
  AI_MAX_CONCURRENT_PER_USER: z.coerce.number().int().min(1).max(4).default(1),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const messages = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n${messages.join('\n')}`);
}

const value = parsed.data;
if (value.OUTBOX_SCHEDULER_ENABLED === 'true' && value.OUTBOX_SCHEDULER_TOKEN.length < 32) {
  throw new Error('OUTBOX_SCHEDULER_TOKEN must contain at least 32 characters when scheduler invocation is enabled.');
}
validateDeploymentEnvironment(value);
if (value.CORPORATE_AUTH_ENABLED === 'true' || value.AUTH_MODE === 'CORPORATE_SSO') {
  throw new Error('Corporate SSO is unavailable until an approved provider adapter and trusted configuration are installed.');
}
if (value.NODE_ENV === 'production' && !value.SESSION_COOKIE_SECURE) {
  throw new Error('SESSION_COOKIE_SECURE must be true in production.');
}
const approvedAliases = value.AI_APPROVED_PROVIDER_ALIASES.split(',').map((alias) => alias.trim()).filter(Boolean);
const fallbackOrder = value.AI_FALLBACK_ORDER.split(',').map((alias) => alias.trim()).filter(Boolean);
const aliasPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
if ([...approvedAliases, ...fallbackOrder].some((alias) => !aliasPattern.test(alias)) || new Set(approvedAliases).size !== approvedAliases.length || new Set(fallbackOrder).size !== fallbackOrder.length || fallbackOrder.some((alias) => !approvedAliases.includes(alias))) {
  throw new Error('AI provider aliases must be unique and every fallback alias must be approved.');
}
export const env = {
  ...value,
  APP_ORIGINS: value.APP_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  AI_APPROVED_PROVIDER_ALIASES: approvedAliases,
  AI_FALLBACK_ORDER: fallbackOrder,
};
