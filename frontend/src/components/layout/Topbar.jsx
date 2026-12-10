import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { ROLE_LABELS } from '../../utils/constants';
import { notificationsApi } from '../../api/notifications.api';
import { Menu, Sun, Moon, Bell, LogOut, ChevronRight } from 'lucide-react';

const ROUTE_TITLES = {
  '/dashboard': 'Dashboard',
  '/notifications': 'Notifications',
  '/equipment': 'Equipment Master',
  '/projects': 'Projects',
  '/sites': 'Sites & Yards',
  '/attachments': 'Attachments',
  '/requirements': 'Requirements',
  '/allocations': 'Allocations',
  '/movements': 'Movement Logs',
  '/operating-hours': 'Operating Hours',
  '/maintenance': 'Preventive Maintenance',
  '/repairs': 'Breakdowns & Repairs',
  '/reports': 'Reports & Export',
  '/analytics': 'Utilization Analytics',
  '/ai-assistant': 'AI Operations Assistant',
  '/admin/users': 'User & Role Access',
  '/admin/imports': 'Historical Imports',
  '/admin/audit': 'Audit Trail',
  '/profile': 'My Profile',
};

export function Topbar({ onToggleMobile }) {
  const { user, role, theme, toggleTheme, logout, hasPermission } = useAuth();
  const location = useLocation();
  const { data: unreadResponse, isError: unreadError } = useQuery({
    queryKey: ['notifications', 'count'],
    queryFn: () => notificationsApi.getUnreadCount(),
    enabled: hasPermission('notifications.read'),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const unreadCount = unreadResponse?.data?.data?.unreadCount ?? 0;
  const pageTitle = ROUTE_TITLES[location.pathname] || 'Operations';
  const initials = (user?.fullName || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          className="btn-icon mobile-menu-btn"
          onClick={onToggleMobile}
          title="Toggle Navigation"
          aria-label="Toggle Navigation"
        >
          <Menu size={20} />
        </button>

        <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
          <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Astrak</span>
          <ChevronRight size={14} style={{ color: 'var(--color-text-muted)' }} />
          <span style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>{pageTitle}</span>
        </nav>

        <span className="env-pill" title="Demonstration environment using isolated review database">
          Demo Environment
        </span>
      </div>

      <div className="topbar-right">
        <button
          className="btn-icon"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        {hasPermission('notifications.read') && (
          <NavLink
            to="/notifications"
            className="btn-icon"
            style={{ position: 'relative' }}
            title={unreadError ? 'Notification count unavailable' : 'Notifications'}
            aria-label="Notifications"
          >
            <Bell size={18} />
            {(unreadCount > 0 || unreadError) && (
              <span
                style={{
                  position: 'absolute',
                  top: '2px',
                  right: '2px',
                  backgroundColor: 'var(--color-primary)',
                  color: '#fff',
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  borderRadius: '9999px',
                  minWidth: '16px',
                  height: '16px',
                  padding: '0 4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {unreadError ? '?' : unreadCount}
              </span>
            )}
          </NavLink>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginLeft: '0.5rem', paddingLeft: '0.75rem', borderLeft: '1px solid var(--color-border)' }}>
          <NavLink
            to="/profile"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '9999px',
              background: 'var(--color-primary)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.75rem',
              fontWeight: 700,
              textDecoration: 'none',
            }}
            title={user?.fullName || 'Profile'}
          >
            {initials}
          </NavLink>
          <div style={{ textAlign: 'left', lineHeight: 1.25 }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>{user?.fullName}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-secondary)' }}>{ROLE_LABELS[role] || role}</div>
          </div>
          <button
            className="btn-icon"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
