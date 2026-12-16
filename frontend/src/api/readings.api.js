import { apiClient } from './client';

export const readingsApi = {
  correctReading(id, data) {
    return apiClient.post(`/hour-readings/${id}/corrections`, data);
  },

  recordMeterEvent(equipmentId, data) {
    return apiClient.post(`/equipment/${equipmentId}/meter-events`, data);
  },

  /**
   * GET /api/v1/equipment/{equipmentId}/hour-readings
   */
  async getReadings(equipmentId, params = {}) {


    return apiClient.get(`/equipment/${equipmentId}/hour-readings`, { params });
  },

  /**
   * POST /api/v1/equipment/{equipmentId}/hour-readings
   */
  async submitReading(equipmentId, data) {


    const payload = {
      readAt: data.readAt,
      submittedHours: Number(data.submittedHours),
      projectId: data.projectId ?? undefined,
      siteId: data.siteId ?? undefined,
      source: data.source || 'MANUAL',
      remarks: data.remarks || null,
      idempotencyKey: data.idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `idemp-${Date.now()}`),
    };

    return apiClient.post(`/equipment/${equipmentId}/hour-readings`, payload);
  },

  /**
   * POST /api/v1/hour-readings/{readingId}/verify
   */
  async verifyReading(readingId, decision, reason = null) {


    return apiClient.post(`/hour-readings/${readingId}/verify`, {
      decision,
      reason: reason ?? null,
    });
  },
};
