import { apiClient, USE_MOCK, mockApiResponse } from './client';
import { mockRoleDashboards } from '../mocks/dashboard.mock';
import { HUMAN_ROLES } from '../utils/constants';

export const dashboardApi = {
  /**
   * GET /api/v1/dashboard
   * Returns role-specific dashboard metrics and KPIs.
   */
  async getDashboard(role) {
    if (USE_MOCK) {
      const activeRole = role || HUMAN_ROLES.PROJECT_DIRECTOR;
      const data = mockRoleDashboards[activeRole] || mockRoleDashboards[HUMAN_ROLES.PROJECT_DIRECTOR];
      return mockApiResponse(data);
    }

    return apiClient.get('/dashboard');
  },
};
