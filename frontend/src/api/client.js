import axios from 'axios';
import { API_BASE_URL } from '../utils/constants';
import { clearCsrfToken, getCsrfToken, setCsrfToken } from './csrf-store.js';
export { getApiError } from './errors.js';
export { clearCsrfToken, getCsrfToken, setCsrfToken } from './csrf-store.js';

// Axios client with server-side session cookies (withCredentials) and /api/v1 base path
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor: Attach X-CSRF-Token header to state-changing requests
apiClient.interceptors.request.use((config) => {
  const method = config.method ? config.method.toUpperCase() : 'GET';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && getCsrfToken()) {
    config.headers['X-CSRF-Token'] = getCsrfToken();
  }
  return config;
});

// Interceptor: Handle 401 unauthenticated and 403 authorization responses
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      if (error.response.status === 401) {
        clearCsrfToken();
        if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
          window.dispatchEvent(new CustomEvent('astrak:unauthorized'));
        }
      }
    }
    return Promise.reject(error);
  }
);
