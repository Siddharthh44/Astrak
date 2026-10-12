import { apiClient, USE_MOCK, mockApiResponse } from './client';
import { mockProjects } from '../mocks/projects.mock';
import { mockSites } from '../mocks/sites.mock';

export const projectsApi = {
  async getProjects(params = {}) {
    if (USE_MOCK) {
      return mockApiResponse(mockProjects, {
        page: 1,
        pageSize: 25,
        total: mockProjects.length,
        totalPages: 1,
      });
    }
    return apiClient.get('/projects', { params });
  },

  async getSites(params = {}) {
    if (USE_MOCK) {
      return mockApiResponse(mockSites, {
        page: 1,
        pageSize: 25,
        total: mockSites.length,
        totalPages: 1,
      });
    }
    return apiClient.get('/sites', { params });
  },
};
