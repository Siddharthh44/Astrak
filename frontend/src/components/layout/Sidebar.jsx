import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible';
import {
  LayoutDashboard,
  Truck,
  Briefcase,
  MapPin,
  CalendarCheck,
  ArrowLeftRight,
  Clock,
  Wrench,
  AlertTriangle,
  ClipboardList,
  Bell,
  FileText,
  BarChart3,
  Bot,
  Users,
  ShieldCheck,
  User,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

export function Sidebar({ collapsed, onToggleCollapse, isMobileOpen, onCloseMobile }) {
  const { hasPermission } = useAuth();
  const [openGroups, setOpenGroups] = useState({});

  const toggleGroup = (title) => {
    setOpenGroups((prev) => ({ ...prev, [title]: prev[title] === false }));
  };

  // Navigation definition organized by section with role/permission filters
  const navSections = [
    {
      title: 'Overview',
      items: [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { label: 'Notifications', path: '/notifications', icon: Bell, permission: PERMISSIONS.NOTIFICATIONS_READ },
      ],
    },
    {
      title: 'Fleet & Assets',
      items: [
        { label: 'Equipment Master', path: '/equipment', icon: Truck, permission: PERMISSIONS.EQUIPMENT_READ },
        { label: 'Projects', path: '/projects', icon: Briefcase, permission: PERMISSIONS.PROJECTS_READ },
        { label: 'Sites & Yards', path: '/sites', icon: MapPin, permission: PERMISSIONS.SITES_READ },
        { label: 'Attachments', path: '/attachments', icon: FileText, anyPermission: [PERMISSIONS.ATTACHMENTS_READ, PERMISSIONS.ATTACHMENTS_UPLOAD] },
      ],
    },
    {
      title: 'Operations',
      items: [
        { label: 'Requirements', path: '/requirements', icon: ClipboardList, permission: PERMISSIONS.REQUIREMENTS_READ },
        { label: 'Allocations', path: '/allocations', icon: CalendarCheck, permission: PERMISSIONS.ALLOCATIONS_READ },
        { label: 'Movement Logs', path: '/movements', icon: ArrowLeftRight, permission: PERMISSIONS.MOVEMENTS_READ },
        { label: 'Operating Hours', path: '/operating-hours', icon: Clock, permission: PERMISSIONS.READINGS_READ },
      ],
    },
    {
      title: 'Maintenance & Service',
      items: [
        { label: 'Preventive (250h)', path: '/maintenance', icon: Wrench, permission: PERMISSIONS.MAINTENANCE_READ },
        { label: 'Breakdowns & Repairs', path: '/repairs', icon: AlertTriangle, permission: PERMISSIONS.REPAIRS_READ },
      ],
    },
    {
      title: 'Intelligence & Insights',
      items: [
        { label: 'Reports & Export', path: '/reports', icon: FileText, permission: PERMISSIONS.REPORTS_READ },
        { label: 'Utilization Analytics', path: '/analytics', icon: BarChart3, permission: PERMISSIONS.REPORTS_READ },
        { label: 'AI Operations Assistant', path: '/ai-assistant', icon: Bot, permission: PERMISSIONS.AI_USE },
      ],
    },
    {
      title: 'Administration',
      items: [
        { label: 'User & Role Access', path: '/admin/users', icon: Users, permission: PERMISSIONS.USERS_MANAGE },
        { label: 'Historical Imports', path: '/admin/imports', icon: FileText, permission: PERMISSIONS.SETTINGS_MANAGE },
        { label: 'Audit Trail', path: '/admin/audit', icon: ShieldCheck, permission: PERMISSIONS.AUDIT_READ },
      ],
    },
  ];

  return (
    <aside className={`app-sidebar ${collapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : 'sidebar-desktop'}`}>
      <div className="sidebar-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <NavLink to="/dashboard" className="sidebar-brand" onClick={onCloseMobile}>
          <img src="/favicon.svg" alt="Astrak" className="brand-logo" />
          {!collapsed && <span>Astrak</span>}
        </NavLink>
        {onToggleCollapse && (
          <button
            type="button"
            className="btn-icon"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{ width: '28px', height: '28px' }}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        )}
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {navSections.map((section) => {
          const visibleItems = section.items.filter((item) => {
            if (item.permission && !hasPermission(item.permission)) return false;
            if (item.anyPermission && !item.anyPermission.some(hasPermission)) return false;
            return true;
          });

          if (visibleItems.length === 0) return null;
          const isOpen = openGroups[section.title] !== false;

          return (
            <Collapsible key={section.title} open={collapsed || isOpen} onOpenChange={() => toggleGroup(section.title)} style={{ marginBottom: '0.65rem' }}>
              {!collapsed && (
                <CollapsibleTrigger
                  type="button"
                  className="sidebar-section-title"
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    paddingRight: '0.5rem',
                  }}
                >
                  <span>{section.title}</span>
                  {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </CollapsibleTrigger>
              )}
              <CollapsibleContent>
                {visibleItems.map((item) => {
                  const IconComponent = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      aria-label={collapsed ? item.label : undefined}
                    >
                      <IconComponent className="nav-item-icon" />
                      {!collapsed && <span>{item.label}</span>}
                    </NavLink>
                  );
                })}
              </CollapsibleContent>
            </Collapsible>
          );
        })}

        <div style={{ marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--color-border)' }}>
          <NavLink to="/profile" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} onClick={onCloseMobile} aria-label={collapsed ? 'My Profile' : undefined}>
            <User className="nav-item-icon" />
            {!collapsed && <span>My Profile</span>}
          </NavLink>
        </div>
      </nav>
    </aside>
  );
}
