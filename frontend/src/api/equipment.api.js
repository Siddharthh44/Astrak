import { apiClient, USE_MOCK, mockApiResponse } from './client';
import { mockEquipment } from '../mocks/equipment.mock';

export const equipmentApi = {
  /**
   * GET /api/v1/equipment
   * Returns paginated collection with meta: { page, pageSize, total, totalPages }
   */
  async getEquipmentList(params = {}) {
    if (USE_MOCK) {
      let filtered = [...mockEquipment];
      if (params.status) {
        filtered = filtered.filter((eq) => eq.currentStatus === params.status);
      }
      if (params.search) {
        const q = params.search.toLowerCase();
        filtered = filtered.filter(
          (eq) =>
            eq.equipmentCode.toLowerCase().includes(q) ||
            eq.name.toLowerCase().includes(q) ||
            eq.type.toLowerCase().includes(q)
        );
      }
      return mockApiResponse(filtered, {
        page: 1,
        pageSize: 25,
        total: filtered.length,
        totalPages: 1,
      });
    }

    return apiClient.get('/equipment', { params });
  },

  /**
   * GET /api/v1/equipment/{equipmentId}
   */
  async getEquipmentById(id) {
    if (USE_MOCK) {
      const eq = mockEquipment.find((e) => e.id === id);
      if (!eq) throw new Error('Equipment not found');
      return mockApiResponse(eq);
    }

    return apiClient.get(`/equipment/${id}`);
  },
};
