import { apiClient } from './client';

export const requirementsApi = {
  list(params = {}) { return apiClient.get('/requirements', { params }); },
  get(id) { return apiClient.get(`/requirements/${encodeURIComponent(id)}`); },
  create(body) { return apiClient.post('/requirements', body); },
  update(id, body) { return apiClient.patch(`/requirements/${encodeURIComponent(id)}`, body); },
  submit(id, expectedVersion) { return apiClient.post(`/requirements/${encodeURIComponent(id)}/submit`, { expectedVersion }); },
  cancel(id, expectedVersion) { return apiClient.post(`/requirements/${encodeURIComponent(id)}/cancel`, { expectedVersion }); },
  review(id, body) { return apiClient.post(`/requirements/${encodeURIComponent(id)}/review`, body); },
  availability(id) { return apiClient.get(`/requirements/${encodeURIComponent(id)}/availability`); },
};
