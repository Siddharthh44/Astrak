import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requirePermission } from '../auth/middleware.js';
import { badRequest, notFound } from '../http/errors.js';
import { nestedSiteQuerySchema, projectIdParams, projectQuerySchema, siteQuerySchema } from '../http/schemas.js';
import { validate } from '../http/validation.js';

const iso = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
function projectDto(project: any) {
  return { ...project, startDate: iso(project.startDate), expectedEndDate: iso(project.expectedEndDate), createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString(), remarks: project.remarks ?? null, description: project.description ?? null, location: project.location ?? null };
}
function siteDto(site: any) {
  return { ...site, createdAt: site.createdAt.toISOString(), updatedAt: site.updatedAt.toISOString(), location: site.location ?? null };
}
function pageMeta(requestId: string, page: number, pageSize: number, total: number) {
  return { requestId, page, pageSize, total, totalPages: total === 0 ? 0 : Math.ceil(total / pageSize) };
}
function assertSort(sort: string | undefined, allowed: readonly string[]) {
  if (sort && !allowed.includes(sort)) throw badRequest([{ field: 'sort', code: 'INVALID_SORT_FIELD', message: `Sort must be one of: ${allowed.join(', ')}.` }]);
}

export function createProjectRouter(repository: AstrakRepository) {
  const router = Router();
  const auth = requireAuth(repository);
  router.get('/projects', auth, requirePermission('projects.read'), validate('query', projectQuerySchema), async (req, res) => {
    const { page, pageSize, q, status, sort, order } = res.locals.validated.query as { page: number; pageSize: number; q?: string; status?: string; sort?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['code', 'name', 'status', 'startDate', 'expectedEndDate', 'createdAt']);
    const result = await repository.listProjects(req.actor!, page, pageSize, { q, status }, sort, order);
    res.json({ data: result.rows.map(projectDto), meta: pageMeta(req.requestId, page, pageSize, result.total) });
  });
  router.get('/projects/:projectId', auth, requirePermission('projects.read'), validate('params', projectIdParams), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const project = await repository.findProjectInScope(projectId, req.actor!);
    if (!project) throw notFound();
    res.json({ data: projectDto(project), meta: { requestId: req.requestId } });
  });
  router.get('/projects/:projectId/sites', auth, requirePermission('sites.read'), validate('params', projectIdParams), validate('query', nestedSiteQuerySchema), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const { page, pageSize, status, sort, order } = res.locals.validated.query as { page: number; pageSize: number; status?: string; sort?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['code', 'name', 'status', 'createdAt']);
    const project = await repository.findProjectInScope(projectId, req.actor!);
    if (!project) throw notFound();
    const result = await repository.listSites(req.actor!, projectId, page, pageSize, status, sort, order);
    res.json({ data: result.rows.map(siteDto), meta: pageMeta(req.requestId, page, pageSize, result.total) });
  });
  router.get('/sites', auth, requirePermission('sites.read'), validate('query', siteQuerySchema), async (req, res) => {
    const { projectId, page, pageSize, status, sort, order } = res.locals.validated.query as { projectId?: string; page: number; pageSize: number; status?: string; sort?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['code', 'name', 'status', 'createdAt']);
    const result = await repository.listSites(req.actor!, projectId, page, pageSize, status, sort, order);
    res.json({ data: result.rows.map(siteDto), meta: pageMeta(req.requestId, page, pageSize, result.total) });
  });
  return router;
}
