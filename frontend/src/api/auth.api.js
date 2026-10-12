import { apiClient, USE_MOCK, mockApiResponse, setCsrfToken } from './client';
import { mockUsers } from '../mocks/users.mock';

export const authApi = {
  /**
   * Login with email and password.
   * On live backend: POST /api/v1/auth/login sets HttpOnly session cookie and returns { data: { user, csrfToken, expiresAt } }
   */
  async login(email, password) {
    if (USE_MOCK) {
      const user = mockUsers.find((u) => u.email.toLowerCase() === email.toLowerCase()) || mockUsers[1]; // Default to Project Director for demo
      const mockCsrf = `csrf_${Date.now()}`;
      setCsrfToken(mockCsrf);
      return mockApiResponse({
        user,
        csrfToken: mockCsrf,
        expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      });
    }

    const response = await apiClient.post('/auth/login', { email, password });
    if (response.data?.data?.csrfToken) {
      setCsrfToken(response.data.data.csrfToken);
    }
    return response;
  },

  /**
   * Session bootstrap: GET /api/v1/auth/session
   * Checks current session cookie and returns user, effective permissions, scope, and csrfToken.
   */
  async getSession() {
    if (USE_MOCK) {
      // Pick stored user or default to Project Director
      const storedUserId = localStorage.getItem('astrak_demo_user_id') || 'u-director-01';
      const user = mockUsers.find((u) => u.id === storedUserId) || mockUsers[1];
      const mockCsrf = `csrf_${Date.now()}`;
      setCsrfToken(mockCsrf);
      return mockApiResponse({
        user,
        permissions: user.permissions,
        scope: {
          projectIds: user.projectIds,
          siteIds: user.siteIds,
        },
        csrfToken: mockCsrf,
        expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      });
    }

    const response = await apiClient.get('/auth/session');
    if (response.data?.data?.csrfToken) {
      setCsrfToken(response.data.data.csrfToken);
    }
    return response;
  },

  /**
   * Logout: POST /api/v1/auth/logout
   */
  async logout() {
    if (USE_MOCK) {
      setCsrfToken(null);
      return mockApiResponse({ success: true });
    }
    const response = await apiClient.post('/auth/logout');
    setCsrfToken(null);
    return response;
  },

  /**
   * Switch active user for demo/evaluation purposes across all 6 canonical roles.
   */
  async switchDemoRole(userId) {
    if (USE_MOCK) {
      const user = mockUsers.find((u) => u.id === userId) || mockUsers[0];
      localStorage.setItem('astrak_demo_user_id', user.id);
      return mockApiResponse({
        user,
        permissions: user.permissions,
        scope: {
          projectIds: user.projectIds,
          siteIds: user.siteIds,
        },
        csrfToken: `csrf_${Date.now()}`,
        expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      });
    }
    // On real backend, role changes are handled via admin endpoints
    return this.getSession();
  },
};
