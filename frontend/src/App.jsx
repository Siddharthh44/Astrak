import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';

import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { RouteLoading } from './components/layout/RouteLoading';
import { AppShell } from './components/layout/AppShell';

import { PERMISSIONS } from './auth/permissions';
import { apiClient } from './api/client';
import { synchronizeQueries } from './api/query-sync.js';

const HistoricalImports = lazy(() => import('./pages/admin/HistoricalImports').then((module) => ({ default: module.HistoricalImports })));
const AttachmentPanel = lazy(() => import('./components/ui/AttachmentPanel').then((module) => ({ default: module.AttachmentPanel })));
const AcceptInvitationPage = lazy(() => import('./pages/auth/AcceptInvitationPage').then((module) => ({ default: module.AcceptInvitationPage })));
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((module) => ({ default: module.LoginPage })));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const EquipmentListPage = lazy(() => import('./pages/equipment/EquipmentListPage').then((module) => ({ default: module.EquipmentListPage })));
const ProjectListPage = lazy(() => import('./pages/projects/ProjectListPage').then((module) => ({ default: module.ProjectListPage })));
const SiteListPage = lazy(() => import('./pages/sites/SiteListPage').then((module) => ({ default: module.SiteListPage })));
const LiveAllocationPage = lazy(() => import('./pages/allocations/LiveAllocationPage').then((module) => ({ default: module.LiveAllocationPage })));
const MovementListPage = lazy(() => import('./pages/movements/MovementListPage').then((module) => ({ default: module.MovementListPage })));
const OperatingHourListPage = lazy(() => import('./pages/operating-hours/OperatingHourListPage').then((module) => ({ default: module.OperatingHourListPage })));
const MaintenanceListPage = lazy(() => import('./pages/maintenance/MaintenanceListPage').then((module) => ({ default: module.MaintenanceListPage })));
const RepairListPage = lazy(() => import('./pages/repairs/RepairListPage').then((module) => ({ default: module.RepairListPage })));
const RequirementListPage = lazy(() => import('./pages/requirements/RequirementListPage').then((module) => ({ default: module.RequirementListPage })));
const LiveReportsPage = lazy(() => import('./pages/reports/LiveReportsPage').then((module) => ({ default: module.LiveReportsPage })));
const LiveAnalyticsPage = lazy(() => import('./pages/analytics/LiveAnalyticsPage').then((module) => ({ default: module.LiveAnalyticsPage })));
const AIAssistantPage = lazy(() => import('./pages/ai/AIAssistantPage').then((module) => ({ default: module.AIAssistantPage })));
const LiveUsersPage = lazy(() => import('./pages/admin/LiveUsersPage').then((module) => ({ default: module.LiveUsersPage })));
const LiveAuditPage = lazy(() => import('./pages/admin/LiveAuditPage').then((module) => ({ default: module.LiveAuditPage })));
const LiveNotificationsPage = lazy(() => import('./pages/notifications/LiveNotificationsPage').then((module) => ({ default: module.LiveNotificationsPage })));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => {
        const status = error?.response?.status;
        if (status >= 400 && status < 500) return false;
        return failureCount < 1;
      },
      staleTime: 30_000,
      gcTime: 300_000,
    },
  },
});
for (const key of ['categories', 'scoped-projects', 'scoped-sites', 'project-options', 'site-options']) {
  queryClient.setQueryDefaults([key], { staleTime: 5 * 60_000 });
}
synchronizeQueries(apiClient, queryClient);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Auth Routes */}
            <Route path="/login" element={<React.Suspense fallback={<RouteLoading />}><LoginPage /></React.Suspense>} />
            <Route path="/accept-invitation" element={<React.Suspense fallback={<RouteLoading />}><AcceptInvitationPage /></React.Suspense>} />

            {/* Protected App Routes wrapped in AppShell */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />

              {/* Fleet & Assets */}
              <Route path="equipment" element={<ProtectedRoute requiredPermission={PERMISSIONS.EQUIPMENT_READ}><EquipmentListPage /></ProtectedRoute>} />
              <Route path="projects" element={<ProtectedRoute requiredPermission={PERMISSIONS.PROJECTS_READ}><ProjectListPage /></ProtectedRoute>} />
              <Route path="sites" element={<ProtectedRoute requiredPermission={PERMISSIONS.SITES_READ}><SiteListPage /></ProtectedRoute>} />

              {/* Operations */}
              <Route path="requirements" element={<ProtectedRoute requiredPermission={PERMISSIONS.REQUIREMENTS_READ}><RequirementListPage /></ProtectedRoute>} />
              <Route path="allocations" element={<ProtectedRoute requiredPermission={PERMISSIONS.ALLOCATIONS_READ}><LiveAllocationPage /></ProtectedRoute>} />
              <Route path="movements" element={<ProtectedRoute requiredPermission={PERMISSIONS.MOVEMENTS_READ}><MovementListPage /></ProtectedRoute>} />
              <Route path="operating-hours" element={<ProtectedRoute requiredPermission={PERMISSIONS.READINGS_READ}><OperatingHourListPage /></ProtectedRoute>} />

              {/* Maintenance & Service */}
              <Route path="maintenance" element={<ProtectedRoute requiredPermission={PERMISSIONS.MAINTENANCE_READ}><MaintenanceListPage /></ProtectedRoute>} />
              <Route path="repairs" element={<ProtectedRoute requiredPermission={PERMISSIONS.REPAIRS_READ}><RepairListPage /></ProtectedRoute>} />

              {/* Intelligence & Reporting */}
              <Route path="reports" element={<ProtectedRoute requiredPermission={PERMISSIONS.REPORTS_READ}><LiveReportsPage /></ProtectedRoute>} />
              <Route path="analytics" element={<ProtectedRoute requiredPermission={PERMISSIONS.REPORTS_READ}><LiveAnalyticsPage /></ProtectedRoute>} />
              <Route path="ai-assistant" element={<ProtectedRoute requiredPermission={PERMISSIONS.AI_USE}><AIAssistantPage /></ProtectedRoute>} />

              {/* Administration */}
              <Route
                path="admin/users"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.USERS_MANAGE}>
                    <LiveUsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/audit"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.AUDIT_READ}>
                    <LiveAuditPage />
                  </ProtectedRoute>
                }
              />

              {/* User Center */}
              <Route path="notifications" element={<ProtectedRoute requiredPermission={PERMISSIONS.NOTIFICATIONS_READ}><LiveNotificationsPage /></ProtectedRoute>} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="attachments" element={<AttachmentPanel />} />
              <Route path="admin/imports" element={<ProtectedRoute requiredPermission={PERMISSIONS.SETTINGS_MANAGE}><HistoricalImports /></ProtectedRoute>} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="top-right" toastOptions={{ duration: 4000 }} />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
