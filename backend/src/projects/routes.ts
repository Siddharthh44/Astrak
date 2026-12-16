import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { badRequest, notFound } from '../http/errors.js';
import { nestedSiteQuerySchema, projectIdParams, projectQuerySchema, projectCreateSchema, projectUpdateSchema, siteIdParams, siteQuerySchema, siteCreateSchema, siteUpdateSchema } from '../http/schemas.js';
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
  router.post('/projects', auth, requireCsrf, requirePermission('projects.manage'), validate('body', projectCreateSchema), async (req, res) => {
    const input = res.locals.validated.body as { code: string; name: string; description?: string | null; location?: string | null; startDate?: string | null; expectedEndDate?: string | null; status?: string; managerIds?: string[]; remarks?: string | null };
    const result = await repository.createProject(req.actor!, {
      code: input.code, name: input.name, description: input.description ?? null, location: input.location ?? null,
      startDate: input.startDate ? new Date(input.startDate) : null,
      expectedEndDate: input.expectedEndDate ? new Date(input.expectedEndDate) : null,
      status: input.status ?? 'PLANNED', managerIds: input.managerIds ?? [], remarks: input.remarks ?? null,
    }, req.requestId);
    res.status(201).json({ data: projectDto(result), meta: { requestId: req.requestId } });
  });
  router.get('/projects/:projectId', auth, requirePermission('projects.read'), validate('params', projectIdParams), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const project = await repository.findProjectInScope(projectId, req.actor!);
    if (!project) throw notFound();
    res.json({ data: projectDto(project), meta: { requestId: req.requestId } });
  });
  router.patch('/projects/:projectId', auth, requireCsrf, requirePermission('projects.manage'), validate('params', projectIdParams), validate('body', projectUpdateSchema), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const input = res.locals.validated.body as { code?: string; name?: string; description?: string | null; location?: string | null; startDate?: string | null; expectedEndDate?: string | null; status?: string; managerIds?: string[]; remarks?: string | null };
    const result = await repository.updateProject(req.actor!, projectId, {
      ...(input.code === undefined ? {} : { code: input.code }),
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.location === undefined ? {} : { location: input.location }),
      ...(input.startDate === undefined ? {} : { startDate: input.startDate ? new Date(input.startDate) : null }),
      ...(input.expectedEndDate === undefined ? {} : { expectedEndDate: input.expectedEndDate ? new Date(input.expectedEndDate) : null }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.managerIds === undefined ? {} : { managerIds: input.managerIds }),
      ...(input.remarks === undefined ? {} : { remarks: input.remarks }),
    }, req.requestId);
    res.json({ data: projectDto(result), meta: { requestId: req.requestId } });
  });
  router.get('/projects/:projectId/sites', auth, requirePermission('sites.read'), validate('params', projectIdParams), validate('query', nestedSiteQuerySchema), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const { page, pageSize, status, sort, order, q } = res.locals.validated.query as { page: number; pageSize: number; status?: string; sort?: string; q?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['code', 'name', 'status', 'createdAt']);
    const project = await repository.findProjectInScope(projectId, req.actor!);
    if (!project) throw notFound();
    const result = await repository.listSites(req.actor!, projectId, page, pageSize, status, sort, order, q);
    res.json({ data: result.rows.map(siteDto), meta: pageMeta(req.requestId, page, pageSize, result.total) });
  });
  router.post('/projects/:projectId/sites', auth, requireCsrf, requirePermission('sites.manage'), validate('params', projectIdParams), validate('body', siteCreateSchema), async (req, res) => {
    const { projectId } = res.locals.validated.params as { projectId: string };
    const input = res.locals.validated.body as { projectId?: string; code: string; name: string; location?: string | null; supervisorIds?: string[]; status?: string };
    const result = await repository.createSite(req.actor!, projectId, { projectId, code: input.code, name: input.name, location: input.location ?? null, supervisorIds: input.supervisorIds ?? [], status: input.status ?? 'ACTIVE' }, req.requestId);
    res.status(201).json({ data: siteDto(result), meta: { requestId: req.requestId } });
  });
  router.get('/sites', auth, requirePermission('sites.read'), validate('query', siteQuerySchema), async (req, res) => {
    const { projectId, page, pageSize, status, sort, order, q } = res.locals.validated.query as { projectId?: string; page: number; pageSize: number; status?: string; sort?: string; q?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['code', 'name', 'status', 'createdAt']);
    const result = await repository.listSites(req.actor!, projectId, page, pageSize, status, sort, order, q);
    res.json({ data: result.rows.map(siteDto), meta: pageMeta(req.requestId, page, pageSize, result.total) });
  });
  router.get('/sites/:siteId', auth, requirePermission('sites.read'), validate('params', siteIdParams), async (req, res) => {
    const { siteId } = res.locals.validated.params as { siteId: string };
    const site = await repository.findSiteInScope(siteId, req.actor!);
    if (!site) throw notFound();
    res.json({ data: siteDto(site), meta: { requestId: req.requestId } });
  });
  router.patch('/sites/:siteId', auth, requireCsrf, requirePermission('sites.manage'), validate('params', siteIdParams), validate('body', siteUpdateSchema), async (req, res) => {
    const { siteId } = res.locals.validated.params as { siteId: string };
    const input = res.locals.validated.body as { code?: string; name?: string; location?: string | null; supervisorIds?: string[]; status?: string };
    const result = await repository.updateSite(req.actor!, siteId, {
      ...(input.code === undefined ? {} : { code: input.code }),
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.location === undefined ? {} : { location: input.location }),
      ...(input.supervisorIds === undefined ? {} : { supervisorIds: input.supervisorIds }),
      ...(input.status === undefined ? {} : { status: input.status }),
    }, req.requestId);
    res.json({ data: siteDto(result), meta: { requestId: req.requestId } });
  });
  return router;
}
