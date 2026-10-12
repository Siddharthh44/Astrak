import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';

import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';

import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { EquipmentListPage } from './pages/equipment/EquipmentListPage';
import { ProjectListPage } from './pages/projects/ProjectListPage';
import { SiteListPage } from './pages/sites/SiteListPage';
import { AllocationListPage } from './pages/allocations/AllocationListPage';
import { MovementListPage } from './pages/movements/MovementListPage';
import { OperatingHourListPage } from './pages/operating-hours/OperatingHourListPage';
import { MaintenanceListPage } from './pages/maintenance/MaintenanceListPage';
import { RepairListPage } from './pages/repairs/RepairListPage';
import { RequirementListPage } from './pages/requirements/RequirementListPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { AnalyticsPage } from './pages/analytics/AnalyticsPage';
import { AIAssistantPage } from './pages/ai/AIAssistantPage';
import { UserManagementPage } from './pages/admin/UserManagementPage';
import { AuditLogPage } from './pages/admin/AuditLogPage';
import { NotificationsPage } from './pages/notifications/NotificationsPage';
import { ProfilePage } from './pages/profile/ProfilePage';

import { HUMAN_ROLES } from './utils/constants';
import { PERMISSIONS } from './auth/permissions';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Auth Routes */}
            <Route path="/login" element={<LoginPage />} />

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
              <Route path="equipment" element={<EquipmentListPage />} />
              <Route path="projects" element={<ProjectListPage />} />
              <Route path="sites" element={<SiteListPage />} />

              {/* Operations */}
              <Route path="requirements" element={<RequirementListPage />} />
              <Route path="allocations" element={<AllocationListPage />} />
              <Route path="movements" element={<MovementListPage />} />
              <Route path="operating-hours" element={<OperatingHourListPage />} />

              {/* Maintenance & Service */}
              <Route path="maintenance" element={<MaintenanceListPage />} />
              <Route path="repairs" element={<RepairListPage />} />

              {/* Intelligence & Reporting */}
              <Route path="reports" element={<ReportsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="ai-assistant" element={<AIAssistantPage />} />

              {/* Administration */}
              <Route
                path="admin/users"
                element={
                  <ProtectedRoute requiredRole={HUMAN_ROLES.ADMINISTRATOR}>
                    <UserManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/audit"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.AUDIT_READ}>
                    <AuditLogPage />
                  </ProtectedRoute>
                }
              />

              {/* User Center */}
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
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
