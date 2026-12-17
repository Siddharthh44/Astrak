# 12 — Important code walkthrough

The snippets below are short excerpts copied from the checked-in source. They are illustrative; read adjacent code before describing full behavior. File paths are repository-relative.

## 1. React bootstrap — `frontend/src/main.jsx`

```jsx
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

Mounts the app in the DOM and enables development checks. Ask: why a component tree?

## 2. Axios cookie client — `frontend/src/api/client.js`

```js
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});
```

Carries same-site/cross-site configured cookies per CORS policy. Ask: why not localStorage token? Session cookie is HttpOnly.

## 3. CSRF request interceptor — same file

```js
if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && getCsrfToken()) {
  config.headers['X-CSRF-Token'] = getCsrfToken();
}
```

Adds CSRF material to mutation requests. The server remains authoritative.

## 4. Session hash lookup — `backend/src/auth/middleware.ts`

```ts
const token = req.cookies?.[env.SESSION_COOKIE_NAME];
if (typeof token !== 'string' || token.length < 32) throw unauthenticated();
const idHash = sha256(token);
const session = await repository.findSession(idHash);
```

Rejects missing/malformed cookie and looks up only the hash. Ask: what is authentication?

## 5. Session state validation — same file

```ts
if (!session || session.revokedAt || session.idleExpiresAt <= now || session.absoluteExpiresAt <= now)
  throw unauthenticated();
```

Revocation and both expiry limits are server-side checks.

## 6. CSRF validation — same file

```ts
const token = req.get('X-CSRF-Token');
if (!token || !req.sessionCsrfHash || !safeHashEquals(token, req.sessionCsrfHash)) {
  next(forbidden('CSRF token is missing or invalid.'));
  return;
}
```

Constant-safe hash comparison helper rejects missing/mismatch. Ask: why CSRF if cookie is secure?

## 7. Permission middleware — same file

```ts
if (!req.actor.permissions.includes(permission)) return next(forbidden());
next();
```

Checks effective permission after authentication. Scope checks are separate.

## 8. Input validation — `backend/src/http/validation.ts`

Representative pattern: parse the selected `body`, `params`, or `query` against a Zod schema, replace input with parsed data, and pass validation errors into standard middleware. This gives runtime assurance; TypeScript alone cannot validate HTTP JSON.

## 9. Reading route — `backend/src/readings/routes.ts`

```ts
router.post('/equipment/:equipmentId/hour-readings', auth,
  requirePermission('readings.submit'), requireCsrf,
  validate('params', equipmentIdParams), validate('body', readingCreateSchema), ...);
```

Shows ordered middleware responsibilities: identity, permission, mutation protection, route/body validation, then handler. Follow handler for repository checks.

## 10. Maintenance formula — `backend/src/readings/maintenance.ts`

```ts
const nextThreshold = baseline + interval;
const since = current - baseline;
const until = nextThreshold - current;
const alertLevel = until < 0 ? 'OVERDUE' : until === 0 ? 'DUE'
  : until <= upcomingAtOrBelowHours ? 'UPCOMING' : 'NORMAL';
```

Simple deterministic threshold calculation. Earlier code returns null alert fields if verified hours or baseline is absent.

## 11. Requirement route registration — `backend/src/app.ts`

```ts
if (db) api.use(createRequirementRouter(repository, db));
```

Feature router is mounted only when DB dependency exists. Look at `requirements/routes.ts` to explain specific action checks.

## 12. Database transaction pattern — allocation/movement routes

Use `backend/src/allocations/routes.ts` and `backend/src/movements/routes.ts` to walk the actual `$transaction` call, lock/version check, state update and audit/outbox write. Do not substitute an invented snippet: narrate only the exact selected handler in the current checkout. The movement router demonstrates state-action routes and validates each action.

## 13. Outbox insert — `backend/src/notifications/outbox.ts`

```ts
await tx.notificationOutbox.createMany({
  data: recipients.map(recipientId => ({
    idempotencyKey: `${event.key}:${recipientId}`,
    recipientId,
    kind: event.kind,
    // event fields...
  })),
  skipDuplicates: true,
});
```

Uses per-recipient idempotency and is called with the transaction client. Ask: what if the worker crashes?

## 14. Worker claim lock — same file

```ts
SELECT id FROM notification_outbox
WHERE processed_at IS NULL AND attempts < 8 AND next_attempt_at <= now()
ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1
```

Competing workers skip rows already claimed in a transaction; bounded attempts prevent endless retry.

## 15. Outbox retry policy — same file

```ts
export const OUTBOX_MAX_ATTEMPTS = 8;
export const retryDelayMs = (attempt: number) =>
  Math.min(60_000 * 2 ** Math.max(0, Math.min(attempt - 1, 6)), 3_600_000);
```

Exponential delay is capped. This is in-app outbox processing, not email delivery.

## 16. AI trust boundary — `docs/architecture/AI_ORCHESTRATION.md`

The diagram and prose show authenticated route → permission policy → bounded orchestrator → allowlisted read-only tools → existing scoped repository → structured output/source validation. Provider edge is conditional. Explain why the model never receives SQL or a DB client.

## 17. Vercel entry — `backend/api/index.ts`

```ts
assertHostedInfrastructureReady();
const app = createApp({
  repository: new PrismaAstrakRepository(prisma),
  workOrders: new PrismaWorkOrderRepository(prisma),
  db: prisma,
  databaseReady: () => assertSchemaCompatible(prisma),
});
```

Hosted readiness fails closed before exporting function app; dependencies are composed at boundary.

## 18. Serverless worker guard — same file

```ts
if (env.OUTBOX_WORKER_ENABLED !== 'false') {
  throw new Error('Serverless API instances must keep OUTBOX_WORKER_ENABLED=false.');
}
```

Prevents treating short-lived request instances as persistent workers.

## 19. Local server and shutdown — `backend/src/server.ts`

```ts
const server = app.listen(env.PORT, () => {
  console.info(`Astrak API listening on port ${env.PORT}`);
});
```

Local Node service opens listener; shutdown closes it, stops worker and disconnects Prisma. Contrast with Vercel export.

## 20. Frontend data layer

`frontend/src/api/dashboard.api.js` wraps dashboard endpoints; `frontend/src/pages/dashboard/DashboardPage.jsx` uses query hooks and state components. Show how query key, loading/error/empty state and invalidation work in current file before presenting a code excerpt. This is a good example of why API clients are separated from view components.

## 21. Prisma relations

`backend/prisma/schema.prisma`, `Site` includes project relation and unique project/code constraint; `HourReading` uses equipment/project/site/user relations and unique equipment/source/idempotency key. Draw a foreign key and explain referential integrity.

## 22. Test evidence

`backend/test/phase7b-contention.integration.test.ts`, `phase6-event-atomicity.integration.test.ts`, `notification-outbox.test.ts` and `phase9-large-export.integration.test.ts` are code evidence for specific invariants. Read test assertions and fixture setup before saying exactly what was tested.

## Suggested walkthrough order

Start from browser API call, show middleware chain, show a transactional business handler, show the relevant Prisma relation, and end at a test that asserts the invariant. Avoid reading large files aloud; explain one responsibility per snippet.
