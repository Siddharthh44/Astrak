import { apiClient } from './client';
export const notificationsApi = {
  getNotifications: (params={}) => apiClient.get('/notifications',{params}),
  getUnreadCount: () => apiClient.get('/notifications/count'),
  markRead: id => apiClient.post(`/notifications/${id}/read`,{}),
  markAllRead: () => apiClient.post('/notifications/read-all',{}),
};
