import { apiClient, USE_MOCK, mockApiResponse } from './client';
import { mockNotifications } from '../mocks/notifications.mock';

export const notificationsApi = {
  async getNotifications(params = {}) {
    if (USE_MOCK) {
      return mockApiResponse(mockNotifications, {
        page: 1,
        pageSize: 25,
        total: mockNotifications.length,
        totalPages: 1,
      });
    }
    return apiClient.get('/notifications', { params });
  },

  async getUnreadCount() {
    if (USE_MOCK) {
      const unreadCount = mockNotifications.filter((n) => n.status === 'UNREAD').length;
      return mockApiResponse({ unreadCount });
    }
    return apiClient.get('/notifications/count');
  },
};
