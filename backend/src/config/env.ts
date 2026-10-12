import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  SESSION_COOKIE_NAME: z.string().default('astrak_session'),
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().positive().default(12),
  SESSION_COOKIE_SECURE: z.string().default('false').transform((v) => v === 'true'),
  SESSION_COOKIE_DOMAIN: z.string().optional().default(''),
  APP_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(3).default(0),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(12).default(12),
  AI_ENABLED: z.string().default('false').transform((v) => v === 'true'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  AI_APPROVED_PROVIDER_ALIASES: z.string().default(''),
  AI_FALLBACK_ORDER: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const messages = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n${messages.join('\n')}`);
}

const value = parsed.data;
if (value.NODE_ENV === 'production' && !value.SESSION_COOKIE_SECURE) {
  throw new Error('SESSION_COOKIE_SECURE must be true in production.');
}
export const env = {
  ...value,
  APP_ORIGINS: value.APP_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  AI_APPROVED_PROVIDER_ALIASES: value.AI_APPROVED_PROVIDER_ALIASES.split(',').map((alias) => alias.trim()).filter(Boolean),
  AI_FALLBACK_ORDER: value.AI_FALLBACK_ORDER.split(',').map((alias) => alias.trim()).filter(Boolean),
};
