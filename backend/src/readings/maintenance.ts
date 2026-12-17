import type { EquipmentRecord } from '../auth/repository.js';

export type MaintenanceSummary = {
  currentVerifiedHours: number | null;
  lastMaintenanceHours: number | null;
  intervalHours: number;
  hoursSinceMaintenance: number | null;
  hoursUntilNextMaintenance: number | null;
  nextThreshold: number | null;
  alertLevel: 'NORMAL' | 'UPCOMING' | 'DUE' | 'OVERDUE' | null;
  maintenanceInProgress: boolean;
  upcomingAtOrBelowHours: number | null;
};

type MaintenanceMeter = Pick<EquipmentRecord, 'latestVerifiedHours' | 'lastMaintenanceHours' | 'maintenanceIntervalHours' | 'upcomingAtOrBelowHours'>;

export function calculateMaintenanceSummary<T extends MaintenanceMeter>(equipment: T, upcomingAtOrBelowHours = equipment.upcomingAtOrBelowHours ?? 50, maintenanceInProgress = false): MaintenanceSummary {
  const interval = equipment.maintenanceIntervalHours > 0 ? equipment.maintenanceIntervalHours : 250;
  if (equipment.latestVerifiedHours === null || equipment.lastMaintenanceHours === null) {
    return {
      currentVerifiedHours: equipment.latestVerifiedHours, lastMaintenanceHours: equipment.lastMaintenanceHours,
      intervalHours: interval, hoursSinceMaintenance: null, hoursUntilNextMaintenance: null, nextThreshold: null,
      alertLevel: null, maintenanceInProgress, upcomingAtOrBelowHours
    };
  }
  const current = equipment.latestVerifiedHours;
  const baseline = equipment.lastMaintenanceHours;
  const nextThreshold = baseline + interval;
  const since = current - baseline;
  const until = nextThreshold - current;
  const alertLevel = until < 0 ? 'OVERDUE' : until === 0 ? 'DUE' : until <= upcomingAtOrBelowHours ? 'UPCOMING' : 'NORMAL';
  return { currentVerifiedHours: current, lastMaintenanceHours: baseline, intervalHours: interval, hoursSinceMaintenance: since, hoursUntilNextMaintenance: until, nextThreshold, alertLevel, maintenanceInProgress, upcomingAtOrBelowHours };
}
