import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import type { AstrakRepository } from './repository.js';
import { effectivePermissions, type PermissionKey } from './policy.js';
import { sha256, safeHashEquals } from './crypto.js';
import { forbidden, unauthenticated } from '../http/errors.js';

export function requireAuth(repository: AstrakRepository): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[env.SESSION_COOKIE_NAME];
      if (typeof token !== 'string' || token.length < 32) throw unauthenticated();
      const idHash = sha256(token);
      const session = await repository.findSession(idHash);
      const now = new Date();
      if (!session || session.revokedAt || session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) throw unauthenticated();
      const user = await repository.findUserById(session.userId);
      if (!user || user.status !== 'ACTIVE') throw unauthenticated();
      const idleExpiry = new Date(Math.min(now.getTime() + env.SESSION_IDLE_MINUTES * 60_000, session.absoluteExpiresAt.getTime()));
      if (!(await repository.touchSession(idHash, now, idleExpiry))) throw unauthenticated();
      req.sessionIdHash = idHash;
      req.sessionCsrfHash = session.csrfHash;
      req.actor = {
        id: user.id,
        role: user.role,
        status: user.status,
        permissions: effectivePermissions(user.role, user.grants),
        projectIds: user.projectIds,
        siteIds: user.siteIds,
      };
      next();
    } catch (error) { next(error); }
  };
}

export const requireCsrf: RequestHandler = (req, _res, next) => {
  const token = req.get('X-CSRF-Token');
  if (!token || !req.sessionCsrfHash || !safeHashEquals(token, req.sessionCsrfHash)) {
    next(forbidden('CSRF token is missing or invalid.'));
    return;
  }
  next();
};

export function requirePermission(permission: PermissionKey): RequestHandler {
  return (req, _res, next) => {
    if (!req.actor) return next(unauthenticated());
    if (!req.actor.permissions.includes(permission)) return next(forbidden());
    next();
  };
}

export function requireRole(...roles: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.actor) return next(unauthenticated());
    if (!roles.includes(req.actor.role)) return next(forbidden());
    next();
  };
};
