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
};

export function calculateMaintenanceSummary(equipment: EquipmentRecord, upcomingAtOrBelowHours = 50, maintenanceInProgress = false): MaintenanceSummary {
  const current = equipment.latestVerifiedHours;
  const baseline = equipment.lastMaintenanceHours;
  const interval = equipment.maintenanceIntervalHours > 0 ? equipment.maintenanceIntervalHours : 250;
  if (current === null || baseline === null) {
    return { currentVerifiedHours: current, lastMaintenanceHours: baseline, intervalHours: interval, hoursSinceMaintenance: null, hoursUntilNextMaintenance: null, nextThreshold: null, alertLevel: null, maintenanceInProgress };
  }
  const nextThreshold = baseline + interval;
  const since = current - baseline;
  const until = nextThreshold - current;
  const alertLevel = until < 0 ? 'OVERDUE' : until === 0 ? 'DUE' : until <= upcomingAtOrBelowHours ? 'UPCOMING' : 'NORMAL';
  return { currentVerifiedHours: current, lastMaintenanceHours: baseline, intervalHours: interval, hoursSinceMaintenance: since, hoursUntilNextMaintenance: until, nextThreshold, alertLevel, maintenanceInProgress };
}
