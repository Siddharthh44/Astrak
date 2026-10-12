import { HUMAN_ROLES } from '../utils/constants.js';

export const mockRoleDashboards = {
  [HUMAN_ROLES.ADMINISTRATOR]: {
    role: HUMAN_ROLES.ADMINISTRATOR,
    title: 'Super Administrator System Health & Access Dashboard',
    kpis: [
      { id: 'total-users', title: 'Active System Users', value: 24, subtext: 'Across 6 canonical roles', trend: '+2 this month' },
      { id: 'active-projects', title: 'Monitored Projects', value: 3, subtext: 'Active infrastructure packages', trend: 'Stable' },
      { id: 'data-quality-flags', title: 'Data Quality Audits', value: 1, subtext: '1 meter-replacement pending sign-off', trend: 'Needs review' },
      { id: 'ai-health', title: 'AI Orchestrator', value: 'HEALTHY', subtext: 'Primary provider online (fallback ready)', trend: '99.8% uptime' },
    ],
    systemHealth: {
      apiStatus: 'HEALTHY',
      database: 'PostgreSQL Active',
      sessionSecurity: 'Cookie HttpOnly / CSRF Active',
      lastBackupAt: '2026-10-11T03:00:00Z',
    },
  },

  [HUMAN_ROLES.PROJECT_DIRECTOR]: {
    role: HUMAN_ROLES.PROJECT_DIRECTOR,
    title: 'Fleet-Wide Equipment & Deployment Dashboard',
    kpis: [
      { id: 'fleet-total', title: 'Total Equipment Fleet', value: 5, subtext: '4 owned, 1 leased, 1 hired', trend: '+1 acquired' },
      { id: 'deployed-active', title: 'Currently Deployed', value: 3, subtext: 'In use across active sites', trend: '60% fleet deployed' },
      { id: 'available-pool', title: 'Available in Central Pool', value: 1, subtext: 'Ready for allocation', trend: '1 unit ready' },
      { id: 'pm-alerts', title: '250h Preventive Maintenance', value: 2, subtext: '1 overdue, 1 upcoming (≤50h)', trend: 'Immediate action required' },
    ],
    statusBreakdown: {
      AVAILABLE: 1,
      IN_USE: 1,
      UNDER_PREVENTIVE_MAINTENANCE: 1,
      IDLE: 1,
      UNDER_REPAIR: 1,
    },
    actionableAlerts: [
      { id: 'alert-1', equipmentCode: 'CPL-EQ-PIL-003', text: 'Bauer BG 28 has exceeded 250h threshold (3,755h). PM work order in progress.', severity: 'HIGH' },
      { id: 'alert-2', equipmentCode: 'CPL-EQ-CRN-001', text: 'Liebherr Crawler Crane has 15 operating hours remaining before 250h maintenance threshold (1,485/1,500h).', severity: 'MEDIUM' },
      { id: 'alert-3', equipmentCode: 'CPL-EQ-WLD-004', text: 'Komatsu WA380 has been idle for 8 days at Dairy Circle UG Station.', severity: 'LOW' },
    ],
  },

  [HUMAN_ROLES.PROJECT_MANAGER]: {
    role: HUMAN_ROLES.PROJECT_MANAGER,
    title: 'Project Equipment Allocation & Utilization Dashboard',
    projectScope: 'Bengaluru Metro Line 4 Extension',
    kpis: [
      { id: 'assigned-equipment', title: 'Allocated Equipment Units', value: 3, subtext: 'Assigned to Project Metro-01', trend: 'All active' },
      { id: 'open-requirements', title: 'Pending Equipment Requirements', value: 2, subtext: '1 awaiting review, 1 draft', trend: 'Demand pending' },
      { id: 'site-utilization', title: 'Average Weekly Operating Hours', value: '44.5 hrs', subtext: 'Based on verified meter readings', trend: '+3.2h vs target' },
      { id: 'maintenance-holds', title: 'Equipment Under Maintenance Hold', value: 1, subtext: 'Piling Rig BG-28 on site', trend: 'Expected clearance Oct 13' },
    ],
  },

  [HUMAN_ROLES.SITE_SUPERVISOR]: {
    role: HUMAN_ROLES.SITE_SUPERVISOR,
    title: 'Site Operations & Daily Equipment Register',
    siteScope: 'Dairy Circle Underground Station',
    kpis: [
      { id: 'site-equipment', title: 'Equipment Units On Site', value: 2, subtext: '1 In Use, 1 Idle', trend: 'Verified' },
      { id: 'readings-due', title: 'Hour Reading Entry Due', value: 1, subtext: 'Shift meter reading pending verification', trend: 'Submit today' },
      { id: 'breakdown-reports', title: 'Active Breakdown Reports', value: 0, subtext: 'No active safety defects on site', trend: 'All clear' },
      { id: 'approaching-pm', title: 'Approaching PM (<50h)', value: 1, subtext: 'Crane CRN-001 (15h remaining)', trend: 'Monitor reading' },
    ],
  },

  [HUMAN_ROLES.MAINTENANCE_ENGINEER]: {
    role: HUMAN_ROLES.MAINTENANCE_ENGINEER,
    title: 'Preventive Maintenance & Repair Management Dashboard',
    kpis: [
      { id: 'due-overdue', title: '250h PM Threshold Alerts', value: 2, subtext: '1 Overdue (3,755h), 1 Upcoming (15h left)', trend: 'High Priority' },
      { id: 'active-work-orders', title: 'Active Work Orders', value: 1, subtext: 'WO-PM-042 in progress', trend: 'Scheduled' },
      { id: 'under-repair', title: 'Equipment Under Repair', value: 1, subtext: 'Tipper TIP-005 awaiting seal kit', trend: 'Diagnosis complete' },
      { id: 'pending-verifications', title: 'Readings Awaiting Verification', value: 2, subtext: 'Submitted by site supervisors', trend: 'Review & Verify' },
    ],
  },

  [HUMAN_ROLES.MANAGEMENT]: {
    role: HUMAN_ROLES.MANAGEMENT,
    title: 'Senior Management Fleet Utilization & Strategic Overview',
    kpis: [
      { id: 'fleet-utilization', title: 'Fleet Serviceable Utilization', value: '72.4%', subtext: 'Verified hours / scheduled serviceable hours', trend: '+4.1% MoM' },
      { id: 'idle-count', title: 'Verified Idle Units', value: 1, subtext: 'Candidate for redeployment', trend: 'Opportunity' },
      { id: 'maintenance-availability', title: 'Fleet Availability Rate', value: '80.0%', subtext: '4 out of 5 operational / deployable', trend: 'Target ≥ 85%' },
      { id: 'demand-coverage', title: 'Equipment Demand Coverage', value: '88%', subtext: 'Project requirement fulfillment', trend: 'Healthy' },
    ],
  },
};
