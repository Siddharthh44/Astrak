import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { ROLE_LABELS, HUMAN_ROLES } from '../../utils/constants';
import { mockUsers } from '../../mocks/users.mock';
import { notificationsApi } from '../../api/notifications.api';
import {
  Menu,
  Sun,
  Moon,
  Bell,
  LogOut,
  ChevronDown,
  UserCheck,
} from 'lucide-react';

export function Topbar({ onToggleMobile }) {
  const { user, role, theme, toggleTheme, logout, switchDemoRole } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [isRoleMenuOpen, setIsRoleMenuOpen] = useState(false);

  useEffect(() => {
    notificationsApi.getUnreadCount().then((res) => {
      setUnreadCount(res.data?.data?.unreadCount || 0);
    });
  }, []);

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
        {/* Quick Role Switcher for Phase F1 Evaluation */}
        <div style={{ position: 'relative' }}>
          <button
            className="btn btn-secondary btn-sm"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderColor: 'var(--color-primary-border)' }}
            onClick={() => setIsRoleMenuOpen((prev) => !prev)}
            title="Switch demo persona to test role-specific dashboards & permissions"
          >
            <UserCheck size={14} style={{ color: 'var(--color-primary)' }} />
            <span style={{ fontWeight: 600 }}>{ROLE_LABELS[role] || role}</span>
            <ChevronDown size={14} />
          </button>

          {isRoleMenuOpen && (
            <div
              className="card"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: '0.5rem',
                minWidth: '260px',
                padding: '0.5rem',
                zIndex: 50,
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', padding: '0.5rem' }}>
                SWITCH EVALUATION ROLE (ALL 6 PRESERVED)
              </div>
              {mockUsers.map((u) => (
                <button
                  key={u.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: 'var(--radius-md)',
                    textAlign: 'left',
                    backgroundColor: u.role === role ? 'var(--color-primary-light)' : 'transparent',
                    color: u.role === role ? 'var(--color-primary)' : 'var(--color-text-primary)',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    switchDemoRole(u.id);
                    setIsRoleMenuOpen(false);
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{ROLE_LABELS[u.role]}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {u.fullName} ({u.email})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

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
          title="Notifications & 250h Alerts"
        >
          <Bell size={18} />
          {unreadCount > 0 && (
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
              {unreadCount}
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
