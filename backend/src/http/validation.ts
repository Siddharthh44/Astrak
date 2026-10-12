import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { badRequest } from './errors.js';

export function validate<T>(target: 'body' | 'params' | 'query', schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[target]);
    if (!parsed.success) {
      next(badRequest(parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code.toUpperCase(), message: issue.message }))));
      return;
    }
    res.locals.validated ??= {};
    res.locals.validated[target] = parsed.data;
    next();
  };
}
