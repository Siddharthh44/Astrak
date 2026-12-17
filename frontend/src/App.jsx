import { HistoricalImports } from './pages/admin/HistoricalImports';
import { AttachmentPanel } from './components/ui/AttachmentPanel';
import { AcceptInvitationPage } from './pages/auth/AcceptInvitationPage';
import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';

import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';

import { LoginPage } from './pages/auth/LoginPage';
import { EquipmentListPage } from './pages/equipment/EquipmentListPage';
import { ProjectListPage } from './pages/projects/ProjectListPage';
import { SiteListPage } from './pages/sites/SiteListPage';
import { RequirementsAllocationsPage } from './pages/requirements-allocations/RequirementsAllocationsPage';
import { MovementListPage } from './pages/movements/MovementListPage';
import { OperatingHourListPage } from './pages/operating-hours/OperatingHourListPage';
import { MaintenanceListPage } from './pages/maintenance/MaintenanceListPage';
import { RepairListPage } from './pages/repairs/RepairListPage';
import { AIAssistantPage } from './pages/ai/AIAssistantPage';
import { LiveUsersPage } from './pages/admin/LiveUsersPage';
import { LiveAuditPage } from './pages/admin/LiveAuditPage';
import { LiveNotificationsPage } from './pages/notifications/LiveNotificationsPage';
import { ProfilePage } from './pages/profile/ProfilePage';

import { PERMISSIONS } from './auth/permissions';
import { apiClient } from './api/client';
import { synchronizeQueries } from './api/query-sync.js';

const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then(({ DashboardPage }) => ({ default: DashboardPage })));
const LiveReportsPage = lazy(() => import('./pages/reports/LiveReportsPage').then(({ LiveReportsPage }) => ({ default: LiveReportsPage })));
const LiveAnalyticsPage = lazy(() => import('./pages/analytics/LiveAnalyticsPage').then(({ LiveAnalyticsPage }) => ({ default: LiveAnalyticsPage })));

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
synchronizeQueries(apiClient, queryClient);

function RequirementsRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('tab', 'requirements');
  return <Navigate to={`/allocations?${params.toString()}`} replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Auth Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/accept-invitation" element={<AcceptInvitationPage />} />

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
              <Route path="requirements" element={<RequirementsRedirect />} />
              <Route path="allocations" element={<ProtectedRoute requiredAnyPermission={[PERMISSIONS.REQUIREMENTS_READ, PERMISSIONS.ALLOCATIONS_READ]}><RequirementsAllocationsPage /></ProtectedRoute>} />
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
