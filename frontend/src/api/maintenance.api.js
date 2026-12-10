import { apiClient } from './client';

export const maintenanceApi = {
  /**
   * GET /api/v1/equipment/{equipmentId}/maintenance
   * Returns { data: { items: WorkOrder[], maintenanceSummary: MaintenanceSummary }, meta }
   */
  async getEquipmentMaintenance(equipmentId, params = {}) {


    return apiClient.get(`/equipment/${equipmentId}/maintenance`, { params });
  },

  /**
   * GET /api/v1/work-orders
   * Query: { page, pageSize, equipmentId, projectId, siteId, status, type, from, to, sort, order }
   */
  async getWorkOrders(params = {}) {


    return apiClient.get('/work-orders', { params });
  },

  /**
   * POST /api/v1/work-orders
   * Body must match backend workOrderCreateSchema: { equipmentId, type, reason, scheduledAt?, safetyHold?, remarks? }
   */
  async createWorkOrder(data) {


    const payload = {
      equipmentId: data.equipmentId,
      type: data.type || 'PREVENTIVE',
      reason: data.reason || data.title,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt).toISOString() : null,
      safetyHold: data.safetyHold ?? false,
      remarks: data.remarks || null,
    };

    const res = await apiClient.post('/work-orders', payload);

    // If initial tasks were provided, add them sequentially
    if (data.tasks && data.tasks.length > 0 && res.data?.data?.id) {
      const woId = res.data.data.id;
      for (const t of data.tasks) {
        try {
          await this.addTask(woId, { description: t.description || t.title });
        } catch (err) {
          throw new Error(`Work order ${woId} was created, but a task could not be added. Open it before retrying. ${err.response?.data?.error?.message || err.message}`);
        }
      }
    }

    return res;
  },

  /**
   * GET /api/v1/work-orders/{workOrderId}
   */
  async getWorkOrder(workOrderId) {


    return apiClient.get(`/work-orders/${workOrderId}`);
  },

  /**
   * PATCH /api/v1/work-orders/{workOrderId}
   */
  async updateWorkOrder(workOrderId, data) {


    const payload = {};
    if (data.scheduledAt !== undefined) payload.scheduledAt = data.scheduledAt;
    if (data.reason !== undefined) payload.reason = data.reason;
    if (data.remarks !== undefined) payload.remarks = data.remarks;

    return apiClient.patch(`/work-orders/${workOrderId}`, payload);
  },

  /**
   * POST /api/v1/work-orders/{workOrderId}/tasks
   * Body must match backend workOrderTaskCreateSchema: { description, status? }
   */
  async addTask(workOrderId, task) {


    return apiClient.post(`/work-orders/${workOrderId}/tasks`, {
      description: task.description || task.title,
      status: task.status || 'PENDING',
    });
  },

  /**
   * PATCH /api/v1/work-orders/{workOrderId}/tasks/{taskId}
   * Body must match backend workOrderTaskPatchSchema: { description?, status?, finding? }
   */
  async updateTask(workOrderId, taskId, data) {


    const payload = {};
    if (data.status) payload.status = data.status;
    if (data.description) payload.description = data.description;
    if (data.finding !== undefined) payload.finding = data.finding;

    return apiClient.patch(`/work-orders/${workOrderId}/tasks/${taskId}`, payload);
  },

  /**
   * POST /api/v1/work-orders/{workOrderId}/start
   */
  async startWorkOrder(workOrderId, startedAt = null) {


    return apiClient.post(`/work-orders/${workOrderId}/start`, {
      startedAt: startedAt || new Date().toISOString(),
    });
  },

  /**
   * POST /api/v1/work-orders/{workOrderId}/complete
   * Body must match backend workOrderCompletionSchema: { completedAt?, maintenanceHours, workPerformed, technician?, parts?, downtimeHours?, remarks? }
   */
  async completeWorkOrder(workOrderId, data) {


    const payload = {
      completedAt: data.completedAt ? new Date(data.completedAt).toISOString() : new Date().toISOString(),
      maintenanceHours: Number(data.maintenanceHours),
      workPerformed: data.workPerformed || data.actionsTaken,
      technician: data.technician || null,
      remarks: data.remarks || null,
      parts: data.parts && data.parts.length > 0 ? data.parts : undefined,
    };

    return apiClient.post(`/work-orders/${workOrderId}/complete`, payload);
  },

  /**
   * POST /api/v1/work-orders/{workOrderId}/verify
   */
  async verifyWorkOrder(workOrderId, decision, reason = null) {


    return apiClient.post(`/work-orders/${workOrderId}/verify`, {
      decision,
      reason: reason ?? null,
    });
  },
};
