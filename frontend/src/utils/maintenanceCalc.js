import { MAINTENANCE_ALERT_LEVEL, DEFAULT_MAINTENANCE_INTERVAL_HOURS } from './constants';

/**
 * Deterministic maintenance display helper.
 * Derived from MaintenanceSummary as specified in docs/api-contract.md and docs/implementation_plan.md.
 * Authoritative calculations and threshold alerts are generated and stored by the backend.
 *
 * @param {Object} summary - MaintenanceSummary object from API or mock
 * @returns {Object} { alertLevel, progressPercent, hoursRemaining, hoursSince }
 */
export function getMaintenanceDisplay(summary) {
  if (!summary || summary.currentVerifiedHours == null || summary.hoursUntilNextMaintenance == null) {
    return {
      alertLevel: summary?.alertLevel ?? null,
      progressPercent: null,
      hoursRemaining: null,
      hoursSince: null,
    };
  }

  const interval = summary.intervalHours || DEFAULT_MAINTENANCE_INTERVAL_HOURS;
  const progressPercent = interval > 0 && summary.hoursSinceMaintenance != null
    ? Math.min(100, Math.max(0, (summary.hoursSinceMaintenance / interval) * 100))
    : null;

  return {
    alertLevel: summary.alertLevel,
    progressPercent: progressPercent !== null ? Math.round(progressPercent) : null,
    hoursRemaining: summary.hoursUntilNextMaintenance,
    hoursSince: summary.hoursSinceMaintenance,
    intervalHours: interval,
    nextThreshold: summary.nextThreshold,
  };
}

/**
 * Helper to calculate local preview values if raw readings are provided.
 */
export function calculateCycle(currentReading, lastMaintenanceReading, interval = DEFAULT_MAINTENANCE_INTERVAL_HOURS) {
  if (currentReading == null || lastMaintenanceReading == null) {
    return { hoursSince: null, hoursUntil: null, level: null };
  }

  const hoursSince = currentReading - lastMaintenanceReading;
  const hoursUntil = interval - hoursSince;

  let level = MAINTENANCE_ALERT_LEVEL.NORMAL;
  if (hoursUntil < 0) {
    level = MAINTENANCE_ALERT_LEVEL.OVERDUE;
  } else if (hoursUntil === 0) {
    level = MAINTENANCE_ALERT_LEVEL.DUE;
  } else if (hoursUntil <= 50) {
    level = MAINTENANCE_ALERT_LEVEL.UPCOMING;
  }

  return { hoursSince, hoursUntil, level };
}
