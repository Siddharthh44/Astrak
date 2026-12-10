import { apiClient } from './client';


export const dashboardApi = {
  /**
   * GET /api/v1/dashboard
   * Returns role-specific dashboard metrics and KPIs.
   */
  async getDashboard() {
    return apiClient.get('/dashboard');
  },
};
