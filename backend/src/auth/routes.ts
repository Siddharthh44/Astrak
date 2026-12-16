import { Router } from 'express';
import argon2 from 'argon2';
import { env } from '../config/env.js';
import type { AstrakRepository, SessionUser } from './repository.js';
import { randomToken, sessionCsrfToken, sha256 } from './crypto.js';
import { effectivePermissions } from './policy.js';
import { loginSchema } from '../http/schemas.js';
import { validate } from '../http/validation.js';
import { requireAuth, requireCsrf } from './middleware.js';
import { unauthenticated } from '../http/errors.js';
import { normalizeEmail } from './corporate-policy.js';

const dummyHash = '$argon2id$v=19$m=65536,t=3,p=1$b6k7lPJ2kdJ0IL2DsAV3Wg$nJLwWVkDGHkTSJuVEEJwE6166uCYoTH8XzO3awEZPTU';
function userResponse(user: SessionUser) {
  return {
    id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status,
    projectIds: user.projectIds, siteIds: user.siteIds, permissions: effectivePermissions(user.role, user.grants),
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null, createdAt: user.createdAt.toISOString(), updatedAt: user.updatedAt.toISOString(),
  };
}
function cookieOptions(absoluteExpiresAt?: Date) {
  return {
    httpOnly: true,
    secure: env.SESSION_COOKIE_SECURE,
    sameSite: 'lax',
    domain: env.SESSION_COOKIE_DOMAIN || undefined,
    path: '/api/v1',
    expires: absoluteExpiresAt,
  } as const;
}

export function createAuthRouter(repository: AstrakRepository) {
  const router = Router();
  const auth = requireAuth(repository);

  router.post('/login', validate('body', loginSchema), async (req, res) => {
    const body = req.body as { email: string; password: string };
    const user = await repository.findUserByEmail(normalizeEmail(body.email));
    const valid = await argon2.verify(user?.passwordHash ?? dummyHash, body.password).catch(() => false);
    if (!user || !valid || user.status !== 'ACTIVE' || (user.authMode ?? 'LOCAL') !== 'LOCAL') throw unauthenticated();

    const now = new Date();
    const absoluteExpiresAt = new Date(now.getTime() + env.SESSION_ABSOLUTE_HOURS * 60 * 60_000);
    const sessionId = randomToken();
    const csrfToken = sessionCsrfToken(sessionId);
    const session = {
      idHash: sha256(sessionId), csrfHash: sha256(csrfToken), userId: user.id,
      createdAt: now, lastSeenAt: now,
      idleExpiresAt: new Date(Math.min(now.getTime() + env.SESSION_IDLE_MINUTES * 60_000, absoluteExpiresAt.getTime())),
      absoluteExpiresAt, revokedAt: null,
    };
    await repository.createSession(session);
    await repository.updateLastLogin(user.id, now);
    res.cookie(env.SESSION_COOKIE_NAME, sessionId, cookieOptions(absoluteExpiresAt));
    res.json({ data: { user: userResponse({ ...user, lastLoginAt: now }), csrfToken, expiresAt: session.idleExpiresAt.toISOString() }, meta: { requestId: req.requestId } });
  });

  router.get('/session', auth, async (req, res) => {
    const actor = req.actor!;
    const user = await repository.findUserById(actor.id);
    if (!user) throw unauthenticated();
    const session = await repository.findSession(req.sessionIdHash!);
    if (!session) throw unauthenticated();
    // Every tab sharing this cookie needs the same synchronizer token. Upgrade old sessions on bootstrap.
    const csrfToken = sessionCsrfToken(req.cookies[env.SESSION_COOKIE_NAME]);
    const csrfHash = sha256(csrfToken);
    if (session.csrfHash !== csrfHash) await repository.rotateCsrfToken(req.sessionIdHash!, csrfHash);
    const expiresAt = new Date(Math.min(Date.now() + env.SESSION_IDLE_MINUTES * 60_000, session.absoluteExpiresAt.getTime()));
    res.json({ data: { user: userResponse(user), permissions: actor.permissions, scope: { projectIds: actor.projectIds, siteIds: actor.siteIds }, csrfToken, expiresAt: expiresAt.toISOString() }, meta: { requestId: req.requestId } });
  });

  router.post('/logout', auth, requireCsrf, async (req, res) => {
    await repository.revokeSession(req.sessionIdHash!, new Date());
    res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
    res.status(204).end();
  });
  return router;
}
