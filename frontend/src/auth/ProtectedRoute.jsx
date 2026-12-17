import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';
import { protectedRouteDecision } from './session-state.js';

export function ProtectedRoute({ children, requiredPermission, requiredAnyPermission }) {
  const { isAuthenticated, isLoading, sessionUnavailable, sessionRetryAfter, permissions, reloadSession } = useAuth();
  const [countdown, setCountdown] = useState(sessionRetryAfter || 0);

  useEffect(() => {
    setCountdown(sessionRetryAfter || 0);
  }, [sessionRetryAfter]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);
  const location = useLocation();
  const decision = protectedRouteDecision({ isAuthenticated, isLoading, sessionUnavailable, permissions }, requiredPermission, requiredAnyPermission);

  if (decision === 'loading') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' }}>Loading Astrak...</div>
          <p style={{ fontSize: '0.875rem' }}>Validating session security and permissions</p>
        </div>
      </div>
    );
  }

  if (decision === 'unavailable') {
    if (sessionRetryAfter > 0) {
      return (
        <div className="card" role="alert" style={{ maxWidth: 600, margin: '4rem auto', padding: '2rem' }}>
          <h2>Too many requests</h2>
          <p>Session verification is temporarily rate-limited. Your sign-in state has not been changed.</p>
          {countdown > 0 ? (
            <p style={{ color: 'var(--color-text-secondary)' }}>Please wait {countdown}s before retrying.</p>
          ) : null}
          <button className="btn btn-primary" disabled={countdown > 0} onClick={reloadSession}>
            {countdown > 0 ? `Retry in ${countdown}s` : 'Retry'}
          </button>
        </div>
      );
    }
    return <div className="card" role="alert" style={{ maxWidth: 600, margin: '4rem auto', padding: '2rem' }}><h2>Session service unavailable</h2><p>The session could not be checked. Your sign-in state has not been changed.</p><button className="btn btn-primary" onClick={reloadSession}>Retry</button></div>;
  }

  if (decision === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (decision === 'forbidden') {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', maxWidth: '600px', margin: '4rem auto' }} className="card">
        <h2 style={{ color: 'var(--color-priority-urgent)', marginBottom: '1rem' }}>403 — Insufficient Permissions</h2>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1.5rem' }}>
          This operation requires the permission <code>{requiredPermission || requiredAnyPermission?.join(' or ')}</code>, which is not granted in your effective access scope.
        </p>
        <Link className="btn btn-primary" to="/dashboard" replace>Return to Dashboard</Link>
      </div>
    );
  }

  return children;
}
