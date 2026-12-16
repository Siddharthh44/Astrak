import React, { createContext, useState, useEffect, useCallback, useMemo } from 'react';
import { authApi } from '../api/auth.api';
import { clearCsrfToken } from '../api/client';
import { hasPermission as checkPermission } from './permissions';
import { classifySessionFailure, clearUserQueryData, clearUserSession, resolveSessionBootstrap } from './session-state.js';
import { useQueryClient } from '@tanstack/react-query';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [scope, setScope] = useState({ projectIds: [], siteIds: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [sessionRetryAfter, setSessionRetryAfter] = useState(0);
  const [theme, setTheme] = useState(() => localStorage.getItem('astrak_theme') || 'light');

  // Apply theme to document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('astrak_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Bootstrap session from session cookie
  const loadSession = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await authApi.getSession();
      const sessionData = resolveSessionBootstrap(res.data?.data);
      setSessionUnavailable(false);
        setSessionRetryAfter(0);
      if (sessionData.authenticated) {
        setUser(sessionData.user);
        setPermissions(sessionData.permissions);
        setScope(sessionData.scope);
      } else {
        setUser(null);
        setPermissions([]);
        setScope({ projectIds: [], siteIds: [] });
      }
    } catch (err) {
      if (classifySessionFailure(err) === 'unauthenticated') {
        setSessionRetryAfter(0);
        clearUserSession({ queryClient, setUser, setPermissions, setScope, setSessionUnavailable });
      } else {
        const status = err?.response?.status;
        if (status === 429) {
          const raw = err?.response?.headers?.['retry-after'];
          const parsed = Number.parseInt(raw, 10);
          setSessionRetryAfter(Number.isFinite(parsed) && parsed > 0 ? parsed : 60);
        } else {
          setSessionRetryAfter(0);
        }
        setSessionUnavailable(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [queryClient]);

  useEffect(() => {
    loadSession();
    const handleUnauthorized = () => {
      clearCsrfToken();
      clearUserSession({ queryClient, setUser, setPermissions, setScope, setSessionUnavailable });
    };
    window.addEventListener('astrak:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('astrak:unauthorized', handleUnauthorized);
  }, [loadSession, queryClient]);

  const login = useCallback(async (email, password) => {
    setIsLoading(true);
    try {
      const response = await authApi.login(email.trim(), password);
      const userRecord = response.data?.data?.user;
      if (userRecord) {
        const data = resolveSessionBootstrap({ user: userRecord, permissions: userRecord.permissions, scope: userRecord });
        clearUserQueryData(queryClient);
        setSessionUnavailable(false);
        setSessionRetryAfter(0);
        setUser(data.user);
        setPermissions(data.permissions || []);
        setScope(data.scope || { projectIds: [], siteIds: [] });
        return { success: true, user: data.user };
      }
      return { success: false, error: 'Invalid response from server' };
    } catch (err) {
      return {
        success: false,
        error: err.response?.data?.error?.message || err.message || 'Login failed',
        status: err.response?.status || null,
      };
    } finally {
      setIsLoading(false);
    }
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      clearCsrfToken();
      clearUserSession({ queryClient, setUser, setPermissions, setScope, setSessionUnavailable });
    }
  }, [queryClient]);

  const hasPermission = useCallback(
    (key) => {
      return checkPermission(permissions, key);
    },
    [permissions]
  );
  const updateSessionName = useCallback((fullName) => {
    setUser((current) => current ? { ...current, fullName } : current);
  }, []);

  const value = useMemo(
    () => ({
      user,
      role: user?.role ?? null,
      permissions,
      scope,
      isAuthenticated: !!user,
      isLoading,
      sessionUnavailable,
      sessionRetryAfter,
      theme,
      toggleTheme,
      login,
      logout,
      hasPermission,
      updateSessionName,
      reloadSession: loadSession,
    }),
    [user, permissions, scope, isLoading, sessionUnavailable, sessionRetryAfter, theme, toggleTheme, login, logout, hasPermission, updateSessionName, loadSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
