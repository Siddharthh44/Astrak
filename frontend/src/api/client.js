import axios from 'axios';
import { API_BASE_URL } from '../utils/constants';

/**
 * Global mock switch.
 * Set to true for Phase F1 mock prototype.
 * Set to false when connecting to the live backend service.
 */
export const USE_MOCK = true;

let currentCsrfToken = null;

export function setCsrfToken(token) {
  currentCsrfToken = token;
}

export function getCsrfToken() {
  return currentCsrfToken;
}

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
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && currentCsrfToken) {
    config.headers['X-CSRF-Token'] = currentCsrfToken;
  }
  return config;
});

// Interceptor: Handle 401 unauthenticated redirect
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // Session expired or unauthenticated; propagate error to AuthContext
      console.warn('[Astrak API] Session expired or unauthenticated (401)');
    }
    return Promise.reject(error);
  }
);

/**
 * Mock API response helper.
 * Simulates async network delay and returns standard contract envelope: { data, meta }.
 */
export async function mockApiResponse(data, meta = {}, delayMs = 150) {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        data: {
          data,
          meta: {
            requestId: `req_mock_${Date.now()}`,
            ...meta,
          },
        },
      });
    }, delayMs);
  });
}
