import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import pino from 'pino';
import pinoHttpModule from 'pino-http';
import { env } from './config/env.js';
import type { AstrakRepository } from './auth/repository.js';
import { createAuthRouter } from './auth/routes.js';
import { createProjectRouter } from './projects/routes.js';
import { createReadingsRouter } from './readings/routes.js';
import { createWorkOrderRouter } from './maintenance/routes.js';
import type { WorkOrderRepository } from './maintenance/repository.js';
import { ApiError } from './http/errors.js';
import './http/types.js';

const pinoHttp = pinoHttpModule as unknown as (options: Record<string, unknown>) => express.RequestHandler;

export type AppDependencies = { repository: AstrakRepository; workOrders?: WorkOrderRepository; databaseReady: () => Promise<void>; logger?: pino.Logger };

export function createApp({ repository, workOrders, databaseReady, logger = pino({ level: env.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers.set-cookie'] }) }: AppDependencies) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  });
  app.use(pinoHttp({ logger, genReqId: (req: any) => (req as express.Request).requestId, customProps: (req: any) => ({ requestId: (req as express.Request).requestId }) }));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({
    origin(origin, callback) {
      if (!origin || env.APP_ORIGINS.includes(origin)) return callback(null, true);
      return callback(new ApiError(403, 'FORBIDDEN', 'Origin is not permitted by CORS policy.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
  }));
  app.use(express.json({ limit: '1mb', strict: true }));
  app.use(cookieParser());

  const generalLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many API requests.', requestId: req.requestId } }),
  });
  const authLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? 'unknown')}:${String((req.body as any)?.email ?? '').trim().toLowerCase()}`,
    handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts.', requestId: req.requestId } }),
  });
  app.use('/api/v1', generalLimiter);
  app.use('/api/v1/auth/login', authLimiter);

  const api = express.Router();
  api.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
  api.get('/health/ready', async (req, res) => {
    try {
      await databaseReady();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'A required dependency is unavailable.', requestId: req.requestId } });
    }
  });
  api.use('/auth', createAuthRouter(repository));
  api.use(createProjectRouter(repository));
  api.use(createReadingsRouter(repository));
  if (workOrders) api.use(createWorkOrderRouter(repository, workOrders));
  app.use('/api/v1', api);

  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.')));
  const errors: ErrorRequestHandler = (error, req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message, requestId: req.requestId, ...(error.details ? { details: error.details } : {}) } });
      return;
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'The request body is invalid JSON.', requestId: req.requestId } });
      return;
    }
    req.log?.error({ err: error }, 'Unhandled API error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.', requestId: req.requestId } });
  };
  app.use(errors);
  return app;
}
