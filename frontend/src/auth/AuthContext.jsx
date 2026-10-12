import React, { createContext, useState, useEffect, useCallback, useMemo } from 'react';
import { authApi } from '../api/auth.api';
import { hasPermission as checkPermission } from './permissions';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [scope, setScope] = useState({ projectIds: [], siteIds: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [theme, setTheme] = useState(() => localStorage.getItem('astrak_theme') || 'light');

  // Apply theme to document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('astrak_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Bootstrap session from session cookie or mock
  const loadSession = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await authApi.getSession();
      const sessionData = res.data?.data;
      if (sessionData?.user) {
        setUser(sessionData.user);
        setPermissions(sessionData.permissions || sessionData.user.permissions || []);
        setScope(sessionData.scope || { projectIds: sessionData.user.projectIds, siteIds: sessionData.user.siteIds });
      } else {
        setUser(null);
        setPermissions([]);
        setScope({ projectIds: [], siteIds: [] });
      }
    } catch (err) {
      console.warn('[Astrak] No active session:', err.message);
      setUser(null);
      setPermissions([]);
      setScope({ projectIds: [], siteIds: [] });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = useCallback(async (email, password) => {
    setIsLoading(true);
    try {
      const res = await authApi.login(email, password);
      const data = res.data?.data;
      if (data?.user) {
        setUser(data.user);
        setPermissions(data.user.permissions || []);
        setScope({ projectIds: data.user.projectIds || [], siteIds: data.user.siteIds || [] });
        return { success: true, user: data.user };
      }
      return { success: false, error: 'Invalid response from server' };
    } catch (err) {
      return {
        success: false,
        error: err.response?.data?.error?.message || err.message || 'Login failed',
      };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setUser(null);
      setPermissions([]);
      setScope({ projectIds: [], siteIds: [] });
    }
  }, []);

  const switchDemoRole = useCallback(async (userId) => {
    setIsLoading(true);
    try {
      const res = await authApi.switchDemoRole(userId);
      const data = res.data?.data;
      if (data?.user) {
        setUser(data.user);
        setPermissions(data.permissions || data.user.permissions || []);
        setScope(data.scope || { projectIds: data.user.projectIds, siteIds: data.user.siteIds });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const hasPermission = useCallback(
    (key) => {
      return checkPermission(permissions, key);
    },
    [permissions]
  );

  const value = useMemo(
    () => ({
      user,
      role: user?.role ?? null,
      permissions,
      scope,
      isAuthenticated: !!user,
      isLoading,
      theme,
      toggleTheme,
      login,
      logout,
      switchDemoRole,
      hasPermission,
      reloadSession: loadSession,
    }),
    [user, permissions, scope, isLoading, theme, toggleTheme, login, logout, switchDemoRole, hasPermission, loadSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
