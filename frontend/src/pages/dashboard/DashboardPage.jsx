import React from 'react';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/shadcn/chart';
import { Card } from '@/components/shadcn/card';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/useAuth';
import { dashboardApi } from '../../api/dashboard.api';
import { ROLE_LABELS, HUMAN_ROLES } from '../../utils/constants';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Skeleton, SkeletonKpiCard, SkeletonChart, SkeletonTable } from '../../components/ui/Skeleton';
import { ApiErrorState } from '../../components/ui/ApiErrorState';
import { displayMetric } from '../../api/response.js';
import { NavLink } from 'react-router-dom';
import {
  TrendingUp,
  Clock,
  Truck,
  ArrowRight,
  ShieldCheck,
  Bot,
  Users,
  Building2,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Activity,
  FileText,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';

const fleetChart = { value: { label: 'Assets', color: 'var(--color-primary)' } };

const STATUS_COLORS = {
  AVAILABLE: '#065f46',
  IN_USE: '#3730a3',
  IDLE: '#92400e',
  MAINTENANCE: '#991b1b',
  UNDER_INSPECTION: '#854d0e',
};

export function DashboardPage() {
  const { user, role, hasPermission } = useAuth();

  const { data: res, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', role],
    queryFn: () => dashboardApi.getDashboard(),
    staleTime: 30_000,
  });

  const dashboardData = res?.data?.data;

  if (isLoading) {
    return (
      <div className="content-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ width: '40%' }}>
            <Skeleton width="80%" height="1.75rem" />
            <Skeleton width="60%" height="1rem" style={{ marginTop: '0.5rem' }} />
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Skeleton width="120px" height="2.25rem" />
            <Skeleton width="140px" height="2.25rem" />
          </div>
        </div>
        <div className="grid-cols-4">
          <SkeletonKpiCard />
          <SkeletonKpiCard />
          <SkeletonKpiCard />
          <SkeletonKpiCard />
        </div>
        <div className="grid-cols-2">
          <SkeletonChart />
          <SkeletonChart />
        </div>
      </div>
    );
  }

  if (error || !dashboardData) {
    return <ApiErrorState error={error || { message: 'Dashboard response was empty.' }} onRetry={refetch} title="Dashboard unavailable" />;
  }

  // Prepare chart data from statusBreakdown
  const statusChartData = Object.entries(dashboardData.statusBreakdown || {}).map(([name, value]) => ({
    name: name.replace('_', ' '),
    value,
  }));
  const drilldowns = {
    'fleet-total': hasPermission('equipment.read') && '/equipment',
    'deployed-active': hasPermission('equipment.read') && '/equipment?deployment=today',
    'available-pool': hasPermission('equipment.read') && '/equipment?availability=today',
    'idle-fleet': hasPermission('equipment.read') && '/equipment?status=IDLE',
    'pending-allocations': hasPermission('allocations.read') && '/allocations?status=PENDING_REVIEW',
    'pm-alerts': hasPermission('maintenance.read') && '/maintenance?tab=cycles&alerts=critical',
  };

  return (
    <div className="content-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Banner & Scope */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.625rem', fontWeight: 800, color: 'var(--color-text-primary)', letterSpacing: '-0.02em' }}>
              {dashboardData.title}
            </h1>
          </div>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Active Persona: <strong>{user?.fullName}</strong> ({ROLE_LABELS[role]})
            {dashboardData.projectScope && <span> • Scope: {dashboardData.projectScope}</span>}
            {dashboardData.siteScope && <span> • Site: {dashboardData.siteScope}</span>}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <NavLink to="/equipment" className="btn btn-secondary btn-sm">
            <Truck size={14} />
            <span>Equipment Master</span>
          </NavLink>
          {hasPermission('maintenance.read') && <NavLink to="/maintenance" className="btn btn-primary btn-sm">
            <Clock size={14} />
            <span>250h Preventive Status</span>
          </NavLink>}
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid-cols-4">
        {dashboardData.kpis?.map((kpi) => (
          <Card key={kpi.id} className="kpi-card gap-0">
            <div className="kpi-title">{drilldowns[kpi.id]
              ? <NavLink to={drilldowns[kpi.id]}>{kpi.title}</NavLink>
              : kpi.title}</div>
            <div className="kpi-value">{displayMetric(kpi.value)}</div>
            <div className="kpi-subtext">
              <span>{kpi.subtext}</span>
              {kpi.trend && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.375rem', fontWeight: 600, color: 'var(--color-primary)' }}>
                  <TrendingUp size={12} />
                  <span>{kpi.trend}</span>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
      {dashboardData.allocationSummary && <div className="card"><h2>Fleet availability as of {dashboardData.allocationSummary.evaluatedOn} ({dashboardData.allocationSummary.timezone})</h2><p>Available: {dashboardData.allocationSummary.available} · Allocated: {dashboardData.allocationSummary.allocated} · Deployed: {dashboardData.allocationSummary.deployed} · Maintenance: {dashboardData.allocationSummary.maintenance} · Other unavailable: {dashboardData.allocationSummary.unavailable}</p><p>Future reservations: {dashboardData.allocationSummary.futureReserved} · Pending requests: {dashboardData.allocationSummary.pendingAllocations} · Verified idle: unavailable</p></div>}

      {/* ==========================================================================
         ROLE-SPECIFIC UNIQUE DASHBOARDS & CHARTS
         ========================================================================== */}

      {/* 1. ADMINISTRATOR DASHBOARD */}
      {role === HUMAN_ROLES.ADMINISTRATOR && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="grid-cols-2">
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Fleet Status Distribution</h2>
                <ShieldCheck size={18} style={{ color: 'var(--color-primary)' }} />
              </div>
              <div style={{ height: '260px', width: '100%' }}>
                {statusChartData.length ? <ChartContainer config={fleetChart} className="h-full w-full aspect-auto">
                  <BarChart accessibilityLayer data={statusChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="name" stroke="var(--color-text-muted)" fontSize={11} />
                    <YAxis stroke="var(--color-text-muted)" fontSize={11} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer> : <p>Fleet status data unavailable.</p>}
              </div>
            </div>

            <div className="card">
              <div className="card-header"><h2 className="card-title">System status</h2></div>
              <p>Detailed system health is unavailable on this dashboard.</p>
            </div>
          </div>
        </div>
      )}

      {/* 2. PROJECT DIRECTOR DASHBOARD */}
      {role === HUMAN_ROLES.PROJECT_DIRECTOR && (
        <div className="grid-cols-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Cross-Project Fleet Distribution</h2>
              <Building2 size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {Object.entries(dashboardData.statusBreakdown || {}).map(([st, count]) => (
                <div key={st} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.625rem 0.875rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-surface-hover)' }}>
                  <StatusBadge status={st} />
                  <span style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{count} unit(s)</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Management Decision Queue & Alerts</h2>
              <AlertTriangle size={18} style={{ color: 'var(--color-accent)' }} />
            </div>
            <NavLink to="/allocations?status=PENDING_REVIEW">{dashboardData.allocationSummary ? `${dashboardData.allocationSummary.pendingAllocations} pending allocation requests` : 'Allocation requests unavailable'}</NavLink>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '280px', overflowY: 'auto' }}>
              {dashboardData.actionableAlerts?.length === 0 ? (
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: '2rem' }}>No pending bottlenecks or urgent alerts.</p>
              ) : (
                dashboardData.actionableAlerts?.map((alert) => (
                  <div key={alert.id} style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', borderLeft: '4px solid var(--color-priority-urgent)', backgroundColor: 'var(--color-surface-hover)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.8125rem' }}>{alert.equipmentCode}</span>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-priority-urgent)' }}>{alert.severity}</span>
                    </div>
                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>{alert.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. PROJECT MANAGER DASHBOARD */}
      {role === HUMAN_ROLES.PROJECT_MANAGER && (
        <div className="grid-cols-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Assigned Projects & Allocation Status</h2>
              <Building2 size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              Managing equipment allocation, deployment requests, and availability across assigned project sites.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Active Project Scope</span>
                <span style={{ fontSize: '0.875rem', color: 'var(--color-primary)', fontWeight: 700 }}>Project Scope Enforced</span>
              </div>
              <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-hover)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Pending Allocation Requests</span>
                <span style={{ fontSize: '0.875rem', fontWeight: 700 }}>{dashboardData.allocationSummary ? `${dashboardData.allocationSummary.pendingAllocations} Pending` : 'Unavailable'}</span>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Idle & Available Equipment Pool</h2>
              <Truck size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {dashboardData.actionableAlerts?.slice(0, 4).map((alert) => (
                <div key={alert.id} style={{ padding: '0.625rem 0.875rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-surface-hover)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>{alert.equipmentCode}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{alert.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. SITE SUPERVISOR DASHBOARD */}
      {role === HUMAN_ROLES.SITE_SUPERVISOR && (
        <div className="grid-cols-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Daily Operating-Hour Submissions</h2>
              <Clock size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: '1.25rem' }}>
              Record daily meter readings for site equipment. Verified readings update official utilization metrics.
            </p>
            <NavLink to="/operating-hours" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              <span>Submit Operating Hours Register</span>
              <ArrowRight size={16} />
            </NavLink>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Site Equipment Availability</h2>
              <Truck size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {Object.entries(dashboardData.statusBreakdown || {}).map(([st, count]) => (
                <div key={st} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-surface-hover)' }}>
                  <StatusBadge status={st} />
                  <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>{count} unit(s)</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. MAINTENANCE ENGINEER DASHBOARD */}
      {role === HUMAN_ROLES.MAINTENANCE_ENGINEER && (
        <div className="grid-cols-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">250h Preventive Maintenance Due & Overdue</h2>
              <Wrench size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '280px', overflowY: 'auto' }}>
              {dashboardData.actionableAlerts?.length === 0 ? (
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: '2rem' }}>No actionable alerts returned.</p>
              ) : (
                dashboardData.actionableAlerts?.map((alert) => (
                  <div key={alert.id} style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', borderLeft: '4px solid var(--color-priority-urgent)', backgroundColor: 'var(--color-surface-hover)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.8125rem' }}>{alert.equipmentCode}</span>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-priority-urgent)' }}>{alert.severity}</span>
                    </div>
                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>{alert.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Work Order & Verification Queue</h2>
              <Clock size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', marginBottom: '1.25rem' }}>
              Manage preventive maintenance work orders, tasks, parts, and verify submitted operating hour readings.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <NavLink to="/maintenance" className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                Open Work Orders
              </NavLink>
              <NavLink to="/operating-hours" className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>
                Verify Readings
              </NavLink>
            </div>
          </div>
        </div>
      )}

      {/* 6. MANAGEMENT DASHBOARD */}
      {role === HUMAN_ROLES.MANAGEMENT && (
        <div className="grid-cols-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Fleet Status Distribution</h2>
              <TrendingUp size={18} style={{ color: 'var(--color-primary)' }} />
            </div>
            <div style={{ height: '240px', width: '100%' }}>
              {statusChartData.length ? <ChartContainer config={fleetChart} className="h-full w-full aspect-auto">
                <BarChart accessibilityLayer data={statusChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="name" stroke="var(--color-text-muted)" fontSize={11} />
                  <YAxis stroke="var(--color-text-muted)" fontSize={11} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer> : <p>Fleet status data unavailable.</p>}
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h2 className="card-title">Strategic Operational Insights</h2></div>
            <p>Deployment and maintenance insights are unavailable on this dashboard.</p>
          </div>
        </div>
      )}

      {/* Quick Access Operational Bar */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>Astrak Enterprise Workflow Integrity</div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.125rem' }}>
              Visibility → Requirement Planning → Deployment → Utilization → Movement Tracking → Maintenance Monitoring → Redeployment
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {hasPermission('ai.use') && <NavLink to="/ai-assistant" className="btn btn-secondary btn-sm">
              <Bot size={14} />
              <span>Ask AI Assistant</span>
            </NavLink>}
            {hasPermission('reports.read') && <NavLink to="/reports" className="btn btn-secondary btn-sm">
              <FileText size={14} />
              <span>Generate Audit Report</span>
            </NavLink>}
          </div>
        </div>
      </div>
    </div>
  );
}
