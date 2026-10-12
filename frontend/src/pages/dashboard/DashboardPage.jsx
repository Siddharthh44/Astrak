import React, { useState, useEffect } from 'react';
import { useAuth } from '../../auth/useAuth';
import { dashboardApi } from '../../api/dashboard.api';
import { ROLE_LABELS, HUMAN_ROLES } from '../../utils/constants';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { NavLink } from 'react-router-dom';
import {
  TrendingUp,
  AlertTriangle,
  Clock,
  CheckCircle,
  Truck,
  ArrowRight,
  ShieldCheck,
  Bot,
} from 'lucide-react';

export function DashboardPage() {
  const { user, role } = useAuth();
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    dashboardApi.getDashboard(role).then((res) => {
      if (isMounted) {
        setDashboardData(res.data?.data);
        setLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [role]);

  if (loading || !dashboardData) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
        Loading role dashboard metrics...
      </div>
    );
  }

  return (
    <div>
      {/* Top Banner & Scope */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {dashboardData.title}
            </h1>
          </div>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Active Persona: <strong>{user?.fullName}</strong> ({ROLE_LABELS[role]})
            {dashboardData.projectScope && <span> • Scope: {dashboardData.projectScope}</span>}
            {dashboardData.siteScope && <span> • Site: {dashboardData.siteScope}</span>}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <NavLink to="/equipment" className="btn btn-secondary btn-sm">
            <Truck size={14} />
            <span>Equipment Master</span>
          </NavLink>
          <NavLink to="/maintenance" className="btn btn-primary btn-sm">
            <Clock size={14} />
            <span>250h Preventive Status</span>
          </NavLink>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid-cols-4" style={{ marginBottom: '1.5rem' }}>
        {dashboardData.kpis?.map((kpi) => (
          <div key={kpi.id} className="kpi-card">
            <div className="kpi-title">{kpi.title}</div>
            <div className="kpi-value">{kpi.value}</div>
            <div className="kpi-subtext">
              <span>{kpi.subtext}</span>
              {kpi.trend && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.25rem', fontWeight: 600, color: 'var(--color-primary)' }}>
                  <TrendingUp size={12} />
                  <span>{kpi.trend}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Role-Specific Sections */}
      {role === HUMAN_ROLES.PROJECT_DIRECTOR && (
        <div className="grid-cols-2" style={{ marginBottom: '1.5rem' }}>
          {/* Status Breakdown */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Fleet Operational Status Breakdown</h2>
              <NavLink to="/equipment" className="btn btn-ghost btn-sm">
                View All <ArrowRight size={14} />
              </NavLink>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {Object.entries(dashboardData.statusBreakdown || {}).map(([st, count]) => (
                <div
                  key={st}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.5rem 0.75rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--color-surface-hover)',
                  }}
                >
                  <StatusBadge status={st} />
                  <span style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{count} unit(s)</span>
                </div>
              ))}
            </div>
          </div>

          {/* Actionable Alerts & 250h PM Monitoring */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">250h Maintenance & Idle Alerts</h2>
              <NavLink to="/notifications" className="btn btn-ghost btn-sm">
                Alerts Center <ArrowRight size={14} />
              </NavLink>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {dashboardData.actionableAlerts?.map((alert) => (
                <div
                  key={alert.id}
                  style={{
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md)',
                    borderLeft: `4px solid ${
                      alert.severity === 'HIGH'
                        ? 'var(--color-priority-urgent)'
                        : alert.severity === 'MEDIUM'
                        ? 'var(--color-priority-high)'
                        : 'var(--color-priority-normal)'
                    }`,
                    backgroundColor: 'var(--color-surface-hover)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8125rem' }}>{alert.equipmentCode}</span>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                      Severity: {alert.severity}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>{alert.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Administrator System Health Details */}
      {role === HUMAN_ROLES.ADMINISTRATOR && dashboardData.systemHealth && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-header">
            <h2 className="card-title">Enterprise System Health & Invariants</h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--color-status-available-text)', fontWeight: 600 }}>
              ● All Subsystems Operational
            </span>
          </div>
          <div className="grid-cols-4">
            <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>API Base & Protocol</div>
              <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>/api/v1 (RESTful)</div>
            </div>
            <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Session Security</div>
              <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>{dashboardData.systemHealth.sessionSecurity}</div>
            </div>
            <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Database Layer</div>
              <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>{dashboardData.systemHealth.database}</div>
            </div>
            <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Daily Backup</div>
              <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>Scheduled 03:00 UTC</div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Access Operational Bar */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>Astrak Core Workflow Integrity</div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.125rem' }}>
              Visibility → Requirement Planning → Deployment → Utilization → Movement Tracking → Maintenance Monitoring → Redeployment
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <NavLink to="/ai-assistant" className="btn btn-secondary btn-sm">
              <Bot size={14} />
              <span>Ask AI Assistant</span>
            </NavLink>
            <NavLink to="/reports" className="btn btn-secondary btn-sm">
              <span>Generate Audit Report</span>
            </NavLink>
          </div>
        </div>
      </div>
    </div>
  );
}
