import { createHash, randomUUID } from 'node:crypto';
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
import { createEquipmentRouter } from './equipment/routes.js';
import { createReadingsRouter } from './readings/routes.js';
import { createWorkOrderRouter } from './maintenance/routes.js';
import { createScheduleRouter } from './maintenance/schedule-routes.js';
import { createDashboardRouter } from './dashboard/routes.js';
import { createAllocationRouter } from './allocations/routes.js';
import { createMovementRouter } from './movements/routes.js';
import { createCategoryRouter } from './equipment/category-routes.js';
import { createAttachmentRouter } from './attachments/routes.js';
import { createImportRouter } from './imports/routes.js';
import { createAnalyticsRouter } from './analytics/routes.js';
import { createNotificationRouter } from './notifications/routes.js';
import { createAdminReadRouter } from './admin/read-routes.js';
import { createInvitationRouter } from './admin/invitation-routes.js';
import { createReportRouter } from './reports/routes.js';
import { createRequirementRouter } from './requirements/routes.js';
import { createAIRouter } from './ai/routes.js';
import type { AIProvider } from './ai/contracts.js';
import type { PrismaClient } from '@prisma/client';
import type { WorkOrderRepository } from './maintenance/repository.js';
import { ApiError } from './http/errors.js';
import { createSchedulerRouter } from './notifications/scheduler-router.js';
import './http/types.js';
import { PostgresRateLimitStore } from './http/postgres-rate-limit-store.js';
import type { QuarantineStorage } from './attachments/storage.js';
import type { ReportExportStorage } from './reports/storage.js';

const pinoHttp = pinoHttpModule as unknown as (options: Record<string, unknown>) => express.RequestHandler;

export type AppDependencies = { repository: AstrakRepository; workOrders?: WorkOrderRepository; db?: PrismaClient; databaseReady: () => Promise<void>; logger?: pino.Logger; aiProviders?: readonly AIProvider[]; attachmentStorage?: QuarantineStorage; reportStorage?: ReportExportStorage };

export function createApp({ repository, workOrders, db, databaseReady, logger = pino({ level: env.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers.set-cookie'] }), aiProviders = [], attachmentStorage, reportStorage }: AppDependencies) {
  if (env.NODE_ENV === 'production' && !db) throw new Error('Production requires a shared database-backed rate limiter.');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  });
  app.use(pinoHttp({ logger, genReqId: (req: any) => (req as express.Request).requestId, customProps: (req: any) => ({ requestId: (req as express.Request).requestId }),
    serializers: { req: (req: any) => ({ id: req.id, method: req.method, url: String(req.url ?? '').split('?')[0] }), res: (res: any) => ({ statusCode: res.statusCode }) },
  }));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  const deploymentOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
  app.use(cors({
    origin(origin, callback) {
      if (!origin || origin === deploymentOrigin || env.APP_ORIGINS.includes(origin)) return callback(null, true);
      return callback(new ApiError(403, 'FORBIDDEN', 'Origin is not permitted by CORS policy.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
  }));
  app.use(express.json({ limit: '1mb', strict: true }));
  app.use(cookieParser());
  app.use('/api/v1', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  const sessionOrIpKey = (req: express.Request) => {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (typeof token === 'string' && token.length > 0) {
      return `sess:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
    }
    return `ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`;
  };
  const makeLimiter = (
    bucket: string,
    windowMs: number,
    limit: number | ((req: express.Request) => number),
    message: string,
    opts?: { keyGenerator?: (req: express.Request) => string; skipSuccessfulRequests?: boolean; skip?: (req: express.Request) => boolean },
  ) => rateLimit({
    ...(env.NODE_ENV === 'production' && db ? { store: new PostgresRateLimitStore(db, bucket, windowMs) } : {}),
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: opts?.keyGenerator ?? sessionOrIpKey,
    skipSuccessfulRequests: opts?.skipSuccessfulRequests ?? false,
    skip: opts?.skip,
    handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message, requestId: req.requestId } }),
  });

  const sessionLimiter = makeLimiter('session', 60_000, 120, 'Too many session verification requests.');
  const loginLimiter = makeLimiter('login', env.RATE_LIMIT_WINDOW_MS, env.AUTH_RATE_LIMIT_MAX, 'Too many failed login attempts.', {
    keyGenerator: (req) => `${ipKeyGenerator(req.ip || '127.0.0.1')}:${String((req.body as any)?.email ?? '').trim().toLowerCase()}`,
    skipSuccessfulRequests: true,
  });
  const passwordLimiter = makeLimiter('password', env.RATE_LIMIT_WINDOW_MS, 5, 'Too many password change attempts.');
  const invitationLimiter = makeLimiter('invitations', env.RATE_LIMIT_WINDOW_MS, 10, 'Too many invitation requests.');
  const notificationLimiter = makeLimiter('notifications', 60_000, 60, 'Too many notification requests.');
  const attachmentUploadLimiter = makeLimiter('attachments', env.RATE_LIMIT_WINDOW_MS, 20, 'Too many attachment upload requests.', {
    skip: (req) => req.method !== 'POST',
  });
  const generalLimiter = makeLimiter(
    'general',
    env.RATE_LIMIT_WINDOW_MS,
    (req) => (req.cookies?.[env.SESSION_COOKIE_NAME] ? env.RATE_LIMIT_MAX : env.UNAUTH_RATE_LIMIT_MAX),
    'Too many API requests.',
    {
      skip: (req) =>
        req.path === '/auth/session' ||
        req.path === '/auth/login' ||
        req.path === '/auth/password/change' ||
        req.path === '/auth/invitations/accept' ||
        req.path.startsWith('/invitations') ||
        req.path.startsWith('/notifications') ||
        req.path.startsWith('/ai'),
    },
  );

  app.use('/api/v1/auth/session', sessionLimiter);
  app.use('/api/v1/auth/login', loginLimiter);
  app.use('/api/v1/auth/password/change', passwordLimiter);
  app.use('/api/v1/auth/invitations/accept', invitationLimiter);
  app.use('/api/v1/invitations', invitationLimiter);
  app.use('/api/v1/notifications', notificationLimiter);
  app.use('/api/v1/attachments', attachmentUploadLimiter);
  app.use('/api/v1', generalLimiter);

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
  if (db) api.use(createInvitationRouter(repository, db));
  if (db && env.OUTBOX_SCHEDULER_ENABLED === 'true') api.use(createSchedulerRouter(db, { token: env.OUTBOX_SCHEDULER_TOKEN, maxEvents: env.OUTBOX_SCHEDULER_MAX_EVENTS, maxDurationMs: env.OUTBOX_SCHEDULER_MAX_DURATION_MS, reportStorage }));
  if (db) api.use(createAIRouter(repository, db, workOrders, aiProviders));
  api.use(createProjectRouter(repository));
  api.use(createEquipmentRouter(repository));
  api.use(createReadingsRouter(repository));
  api.use(createDashboardRouter(repository));
  if (db) api.use(createAllocationRouter(repository, db));
  if (db) api.use(createMovementRouter(repository, db));
  if (db) api.use(createCategoryRouter(repository, db));
  if (db) api.use(createAttachmentRouter(repository, db, workOrders, attachmentStorage));
  if (db) api.use(createImportRouter(repository, db, env.OUTBOX_SCHEDULER_ENABLED === 'true'));
  if (db) api.use(createAnalyticsRouter(repository, db));
  if (db) api.use(createScheduleRouter(repository, db));
  if (db) api.use(createRequirementRouter(repository, db));
  if (db) api.use(createNotificationRouter(repository, db));
  if (db) api.use(createAdminReadRouter(repository, db));
  if (db) api.use(createReportRouter(repository, db, reportStorage));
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
    // Database errors can embed query arguments or credentials in their message.
    const databaseCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^P\d{4}$/.test(error.code) ? error.code : undefined;
    req.log?.error({ errorType: error instanceof Error ? error.constructor.name : 'UnknownError', databaseCode }, 'Unhandled API error');
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.', requestId: req.requestId } });
  };
  app.use(errors);
  return app;
}
