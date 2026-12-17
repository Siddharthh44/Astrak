import { apiClient } from './client';

const CREATE_FIELDS = [
  'equipmentCode',
  'name',
  'categoryId',
  'type',
  'manufacturer',
  'make',
  'model',
  'serialNumber',
  'assetTag',
  'ownershipType',
  'capacity',
  'specifications',
  'acquiredOn',
  'currentStatus',
  'currentProjectId',
  'currentSiteId',
  'maintenanceIntervalHours',
  'responsibleDepartment',
  'remarks',
];

const PATCH_FIELDS = CREATE_FIELDS.filter((field) => field !== 'equipmentCode' && field !== 'currentStatus');

function pickFields(data = {}, fields) {
  return Object.fromEntries(
    fields.map((field) => [field, data[field]]).filter(([, value]) => value !== undefined)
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

    return apiClient.post('/equipment', pickFields(data, CREATE_FIELDS));
  },

  async updateEquipment(id, data) {

    return apiClient.patch(`/equipment/${id}`, pickFields(data, PATCH_FIELDS));
  },
};
