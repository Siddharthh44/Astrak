import { apiClient } from './client';



export const projectsApi = {
  async getProjects(params = {}) {

    return apiClient.get('/projects', { params });
  },

  async getSites(params = {}) {

    return apiClient.get('/sites', { params });
  },
};
