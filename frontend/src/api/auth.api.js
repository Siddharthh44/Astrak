import { apiClient, setCsrfToken, clearCsrfToken } from './client';


// Session bootstrap rotates the CSRF token; share concurrent requests so
// development StrictMode cannot leave the client holding an obsolete token.
let pendingSession;

export const authApi = {
  /**
   * Login with email and password.
   * On live backend: POST /api/v1/auth/login sets HttpOnly session cookie and returns { data: { user, csrfToken, expiresAt } }
   */
  async login(email, password) {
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
    if (!pendingSession) {
      pendingSession = apiClient.get('/auth/session').then((response) => {
        if (response.data?.data?.csrfToken) setCsrfToken(response.data.data.csrfToken);
        return response;
      }).finally(() => { pendingSession = undefined; });
    }
    return pendingSession;
  },

  /**
   * Logout: POST /api/v1/auth/logout
   */
  async logout() {
    try { return await apiClient.post('/auth/logout'); }
    finally { clearCsrfToken(); }
  },
  getProfile() { return apiClient.get('/me'); },
  updateProfile(payload) { return apiClient.patch('/me', payload); },
  changePassword(payload) { return apiClient.post('/auth/password/change', payload); },
};
