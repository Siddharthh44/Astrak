import { apiClient } from './client';




function supportedPayload(data = {}) {
  return Object.fromEntries(
    Object.entries({
      equipmentCode: data.equipmentCode,
      name: data.name,
      categoryId: data.categoryId,
      type: data.type,
      specifications: data.specifications,
      currentStatus: data.currentStatus,
      currentProjectId: data.currentProjectId,
      currentSiteId: data.currentSiteId,
      maintenanceIntervalHours: data.maintenanceIntervalHours,
    }).filter(([, value]) => value !== undefined)
  );
}

export const equipmentApi = {
  async getEquipmentList(params = {}) {


    return apiClient.get('/equipment', {
      params: {
        page: params.page,
        pageSize: params.pageSize,
        q: params.q,
        status: params.status,
        projectId: params.projectId,
        siteId: params.siteId,
        categoryId: params.categoryId,
        excludeDecommissioned: params.excludeDecommissioned,
        readingHistory: params.readingHistory,
        equipmentId: params.equipmentId,
        availableToday: params.availableToday,
        deployedToday: params.deployedToday,
        sort: params.sort,
        order: params.order,
      },
    });
  },

  async getEquipmentById(id) {

    return apiClient.get(`/equipment/${id}`);
  },

  async createEquipment(data) {

    return apiClient.post('/equipment', supportedPayload(data));
  },

  async updateEquipment(id, data) {
    const payload = Object.fromEntries(
      Object.entries({
        name: data.name,
        categoryId: data.categoryId,
        type: data.type,
        specifications: data.specifications,
        currentProjectId: data.currentProjectId,
        currentSiteId: data.currentSiteId,
      }).filter(([, value]) => value !== undefined)
    );

    return apiClient.patch(`/equipment/${id}`, payload);
  },
};
