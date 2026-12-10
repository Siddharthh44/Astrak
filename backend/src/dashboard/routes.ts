import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requirePermission } from '../auth/middleware.js';

export function createDashboardRouter(repository: AstrakRepository) {
  const router = Router();
  const auth = requireAuth(repository);

  router.get('/dashboard', auth, requirePermission('equipment.read'), async (req, res) => {
    const dashboard = await repository.getDashboard(req.actor!);
    res.json({ data: dashboard, meta: { requestId: req.requestId } });
  });

  return router;
}
