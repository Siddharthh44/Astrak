import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import { readPageResponse } from './response.js';

const endpoints = {
  'scoped-projects': '/projects',
  'scoped-sites': '/sites',
  'scoped-equipment': '/equipment',
  'scoped-work-orders': '/work-orders',
  'scoped-breakdowns': '/breakdowns',
  'scoped-movements': '/movements',
  'scoped-requirements': '/requirements',
};

export function useScopedOptions(resource, enabled = true, params = {}) {
  return useQuery({
    queryKey: [resource, params],
    enabled,
    queryFn: async ({ signal }) => {
      const rows = [];
      let page = 1;
      let totalPages;
      do {
        const response = await apiClient.get(endpoints[resource], { params: { page, pageSize: 100, ...params }, signal });
        const { items, meta } = readPageResponse(response);
        rows.push(...items);
        totalPages = meta?.totalPages || 1;
        page += 1;
      } while (page <= totalPages);
      return rows;
    },
  });
}
