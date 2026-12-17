const equipment = [
  'equipment', 'equipment-detail', 'equipment-timeline', 'equipment-availability', 'fleet-categories',
  'allocation-equipment', 'movement-equipment', 'repair-equipment', 'analytics-fleet', 'scoped-equipment',
];
const maintenance = ['maintenance-schedule', 'maintenance-overview', 'maintenance-orders', 'work-order-detail', 'maintenance-summary', 'scoped-work-orders'];
const allocations = ['allocations', 'equipment-availability', 'equipment-timeline'];
const requirements = ['requirements', 'requirement-link', 'scoped-requirements'];
const projects = ['scoped-projects', 'scoped-sites', 'registry', 'allocation-projects', 'allocation-sites', 'allocation-all-sites',
  'requirements-projects', 'requirements-sites', 'requirements-all-sites', 'movement-projects', 'movement-sites', 'analytics-projects'];
const operational = ['dashboard', 'analytics', 'reports', 'notifications'];
const audit = ['audit', 'audit-detail'];

export function affectedQueryRoots(method, url, body) {
  const path = url?.split('?')[0].replace(/^\/api\/v1/, '') || '';
  if (method === 'get' && /^\/imports\/jobs\/[^/]+$/.test(path) && body?.status === 'COMPLETED') {
    return [...new Set([...equipment, ...maintenance, ...projects, ...operational, ...audit, 'hour-readings'])];
  }
  if (!['post', 'patch', 'put', 'delete'].includes(method)) return [];
  const resource = path.split('/')[1];
  let roots;
  switch (resource) {
    case 'equipment':
    case 'hour-readings':
    case 'reading-corrections':
      roots = [...equipment, ...maintenance, ...operational, 'hour-readings'];
      if (/\/hour-readings$/.test(path)) roots = ['hour-readings', 'dashboard', 'reports', 'notifications'];
      break;
    case 'equipment-categories':
      roots = ['categories', ...equipment, ...requirements, ...operational];
      break;
    case 'projects':
    case 'sites':
      roots = [...projects, ...equipment, ...requirements, ...allocations, 'movements', ...operational];
      break;
    case 'requirements':
      if (path.endsWith('/allocation-recommendations')) return ['ai-history', ...audit];
      roots = [...requirements, ...operational];
      break;
    case 'allocations':
      roots = [...allocations, ...requirements, ...equipment, 'movements', ...operational];
      break;
    case 'movements':
      roots = ['movements', 'scoped-movements', ...allocations, ...equipment, ...operational];
      break;
    case 'work-orders':
    case 'breakdowns':
      roots = ['breakdowns', 'scoped-breakdowns', ...maintenance, ...equipment, ...operational];
      break;
    case 'notifications':
      return ['notifications'];
    case 'attachments':
      roots = ['attachments', 'equipment-timeline'];
      break;
    case 'users':
    case 'me':
      roots = ['admin', ...projects, 'dashboard'];
      break;
    case 'auth':
      if (!path.startsWith('/auth/invitations')) return [];
      roots = ['invitations', 'admin', ...projects];
      break;
    case 'ai':
      return ['ai-history', ...audit];
    default:
      return [];
  }
  return [...new Set([...roots, ...audit])];
}

export function synchronizeQueries(client, queryClient) {
  const seenImports = new WeakSet();
  client.interceptors.response.use((response) => {
    const { method, url } = response.config;
    const data = response.data?.data;
    const roots = affectedQueryRoots(method, url, data);
    if (roots.length && method === 'get') {
      const job = queryClient.getQueryCache().find({ queryKey: ['import-job', data.id], exact: true });
      if (job) {
        if (seenImports.has(job)) return response;
        seenImports.add(job);
      }
    }
    if (roots.length) {
      const affected = new Set(roots);
      void queryClient.invalidateQueries({ predicate: ({ queryKey }) => affected.has(queryKey[0]) });
    }
    return response;
  });
}
