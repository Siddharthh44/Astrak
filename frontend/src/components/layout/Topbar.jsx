import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { ROLE_LABELS } from '../../utils/constants';
import { notificationsApi } from '../../api/notifications.api';
import {
  Menu,
  Sun,
  Moon,
  Bell,
  LogOut,
} from 'lucide-react';

export function Topbar({ onToggleMobile }) {
  const { user, role, theme, toggleTheme, logout, hasPermission } = useAuth();
  const { data: unreadResponse, isError: unreadError } = useQuery({ queryKey: ['notifications', 'count'], queryFn: () => notificationsApi.getUnreadCount(), enabled: hasPermission('notifications.read'), staleTime: 60_000, refetchInterval: 60_000 });
  const unreadCount = unreadResponse?.data?.data?.unreadCount ?? 0;
  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          className="btn-icon mobile-menu-btn"
          onClick={onToggleMobile}
          style={{ display: 'none' }}
          title="Toggle Navigation"
        >
          <Menu size={20} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
            Cemindia Projects Limited
          </span>
          <span style={{ color: 'var(--color-border)' }}>|</span>
          <span style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
            Plant & Equipment Operations
          </span>
        </div>
      </div>

      <div className="topbar-right">
        {/* Theme Toggle */}
        <button
          className="btn-icon"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        {/* Notifications Bell */}
        <NavLink
          to="/notifications"
          className="btn-icon"
          style={{ position: 'relative' }}
          title={unreadError ? 'Notification count unavailable' : 'Notifications'}
        >
          <Bell size={18} />
          {(unreadCount > 0 || unreadError) && (
            <span
              style={{
                position: 'absolute',
                top: '4px',
                right: '4px',
                backgroundColor: 'var(--color-priority-urgent)',
                color: '#fff',
                fontSize: '0.65rem',
                fontWeight: 700,
                borderRadius: '50%',
                width: '16px',
                height: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {unreadError ? '?' : unreadCount}
            </span>
          )}
        </NavLink>

        {/* User Info & Logout */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: '0.5rem' }}>
          <div style={{ textAlign: 'right', display: 'none', md: 'block' }}>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>{user?.fullName}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{ROLE_LABELS[role]}</div>
          </div>
          <button
            className="btn-icon"
            onClick={logout}
            title="Log Out Session"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
