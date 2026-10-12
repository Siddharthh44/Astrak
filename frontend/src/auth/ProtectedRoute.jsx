import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';

export function ProtectedRoute({ children, requiredPermission, requiredRole }) {
  const { isAuthenticated, isLoading, user, hasPermission } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' }}>Loading Astrak...</div>
          <p style={{ fontSize: '0.875rem' }}>Validating session security and permissions</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && user.role !== requiredRole) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', maxWidth: '600px', margin: '4rem auto' }} className="card">
        <h2 style={{ color: 'var(--color-priority-urgent)', marginBottom: '1rem' }}>403 — Access Denied</h2>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1.5rem' }}>
          Your current role (<strong>{user.role}</strong>) does not have authorization to view this section.
        </p>
        <button className="btn btn-primary" onClick={() => window.history.back()}>
          Return to Permitted Section
        </button>
      </div>
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', maxWidth: '600px', margin: '4rem auto' }} className="card">
        <h2 style={{ color: 'var(--color-priority-urgent)', marginBottom: '1rem' }}>403 — Insufficient Permissions</h2>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1.5rem' }}>
          This operation requires the permission <code>{requiredPermission}</code>, which is not granted in your effective access scope.
        </p>
        <button className="btn btn-primary" onClick={() => window.history.back()}>
          Return to Permitted Section
        </button>
      </div>
    );
  }

  return children;
}
