import React from 'react';
import { Badge } from '@/components/shadcn/badge';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';

const GENERIC_LABELS = {
  ...EQUIPMENT_STATUS_LABELS,
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  APPROVED: 'Approved',
  PARTIALLY_FULFILLED: 'Partially Fulfilled',
  FULFILLED: 'Fulfilled',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  SCHEDULED: 'Scheduled',
  DISPATCHED: 'Dispatched',
  DEPLOYED: 'Deployed',
  RELEASE_REQUESTED: 'Release Requested',
  RELEASED: 'Released',
  REQUESTED: 'Requested',
  RECEIVED: 'Received',
  PENDING: 'Pending',
  VERIFIED: 'Verified',
  CORRECTED: 'Corrected',
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  AWAITING_VERIFICATION: 'Awaiting Verification',
  COMPLETED: 'Completed',
  CLOSED: 'Closed',
  CLEAN: 'Clean',
  QUARANTINED: 'Quarantined',
  SUCCEEDED: 'Succeeded',
  FAILED: 'Failed',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  LOW: 'Low',
  NORMAL: 'Normal',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
  CRITICAL: 'Critical',
  UNREAD: 'Unread',
  READ: 'Read',
};

const TONE_MAP = {
  AVAILABLE: 'success',
  APPROVED: 'success',
  FULFILLED: 'success',
  VERIFIED: 'success',
  COMPLETED: 'success',
  CLOSED: 'neutral',
  CLEAN: 'success',
  SUCCEEDED: 'success',
  ACTIVE: 'success',
  RECEIVED: 'success',
  RELEASED: 'success',

  IN_USE: 'info',
  DEPLOYED: 'info',
  DISPATCHED: 'info',
  SCHEDULED: 'info',
  ALLOCATED: 'info',
  IN_PROGRESS: 'info',
  SUBMITTED: 'info',
  UNREAD: 'info',

  IDLE: 'warning',
  PENDING: 'warning',
  UNDER_REVIEW: 'warning',
  AWAITING_VERIFICATION: 'warning',
  RELEASE_REQUESTED: 'warning',
  PARTIALLY_FULFILLED: 'warning',
  UNDER_PREVENTIVE_MAINTENANCE: 'warning',
  AWAITING_PARTS: 'warning',
  UNDER_INSPECTION: 'warning',
  QUARANTINED: 'warning',
  HIGH: 'warning',
  UPCOMING: 'warning',
  DUE: 'warning',
  OVERDUE: 'danger',

  UNDER_REPAIR: 'danger',
  REJECTED: 'danger',
  FAILED: 'danger',
  URGENT: 'danger',
  CRITICAL: 'danger',
  CANCELLED: 'neutral',
  DECOMMISSIONED: 'neutral',
  DRAFT: 'neutral',
  READ: 'neutral',
  INACTIVE: 'neutral',
  LOW: 'neutral',
  NORMAL: 'neutral',
};

export function formatEnumLabel(value) {
  if (!value) return '—';
  if (GENERIC_LABELS[value]) return GENERIC_LABELS[value];
  return String(value)
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function StatusBadge({ status }) {
  if (!status) return null;
  const label = formatEnumLabel(status);
  const tone = TONE_MAP[status] || 'neutral';
  return (
    <Badge variant="outline" className={`status-badge status-badge--${tone} ${status}`} title={label}>
      <span className="status-badge-dot" />
      {label}
    </Badge>
  );
}
