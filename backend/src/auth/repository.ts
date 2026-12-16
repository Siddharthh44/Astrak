import type { HumanRole, PermissionKey } from './policy.js';
import type { Actor } from '../http/types.js';

export type SessionUser = {
  authMode?: string;
  id: string;
  fullName: string;
  email: string;
  role: HumanRole;
  status: string;
  passwordHash: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  projectIds: string[];
  siteIds: string[];
  grants: { permission: string; granted: boolean }[];
};

export type SessionRecord = {
  idHash: string;
  csrfHash: string;
  userId: string;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
};

export type ReadingRecord = {
  id: string;
  equipmentId: string;
  readAt: Date;
  previousAcceptedHours: number | null;
  submittedHours: number;
  deltaHours: number | null;
  projectId: string | null;
  siteId: string | null;
  submittedById: string;
  verifiedById: string | null;
  status: 'SUBMITTED' | 'VERIFIED' | 'REJECTED' | 'CORRECTION_REQUESTED' | 'SUPERSEDED';
  source: 'MANUAL' | 'IMPORTED' | 'TELEMETRY';
  remarks: string | null;
  supersedesReadingId: string | null;
  correctionReason: string | null;
  createdAt: Date;
};

export type MeterEventRecord = {
  id: string;
  equipmentId: string;
  kind: 'RESET' | 'REPLACEMENT';
  occurredAt: Date;
  oldMeterValue: number;
  newMeterValue: number;
  reason: string;
  evidenceAttachmentIds: string[];
  recordedById: string;
  createdAt: Date;
};

export type ProjectRecord = {
  id: string; code: string; name: string; description: string | null; location: string | null;
  startDate: Date | null; expectedEndDate: Date | null; managerIds: string[]; status: string; remarks: string | null;
  createdAt: Date; updatedAt: Date;
};
export type SiteRecord = { id: string; projectId: string; code: string; name: string; location: string | null; supervisorIds: string[]; status: string; createdAt: Date; updatedAt: Date };

export type ProjectCreateInput = {
  code: string;
  name: string;
  description?: string | null;
  location?: string | null;
  startDate?: Date | null;
  expectedEndDate?: Date | null;
  status?: string;
  managerIds?: string[];
  remarks?: string | null;
};

export type ProjectUpdateInput = {
  code?: string;
  name?: string;
  description?: string | null;
  location?: string | null;
  startDate?: Date | null;
  expectedEndDate?: Date | null;
  status?: string;
  managerIds?: string[];
  remarks?: string | null;
};

export type SiteCreateInput = {
  projectId?: string;
  code: string;
  name: string;
  location?: string | null;
  supervisorIds?: string[];
  status?: string;
};

export type SiteUpdateInput = {
  code?: string;
  name?: string;
  location?: string | null;
  supervisorIds?: string[];
  status?: string;
};

export type EquipmentRecord = { id: string; currentProjectId: string | null; currentSiteId: string | null; latestVerifiedHours: number | null; lastMaintenanceHours: number | null; maintenanceIntervalHours: number; upcomingAtOrBelowHours?: number; scheduleEffectiveFrom?: string | null };

export type EquipmentDto = {
  id: string;
  equipmentCode: string;
  name: string;
  categoryId: string | null;
  type: string | null;
  manufacturer: string | null;
  make: string | null;
  model: string | null;
  serialNumber: string | null;
  assetTag: string | null;
  ownershipType: string | null;
  capacity: any | null;
  specifications: any | null;
  acquiredOn: string | null;
  currentStatus: string;
  currentProjectId: string | null;
  currentSiteId: string | null;
  latestVerifiedHours: number | null;
  lastMaintenanceHours: number | null;
  nextMaintenanceThreshold: number | null;
  maintenanceIntervalHours: number;
  responsibleDepartment: string | null;
  remarks: string | null;
  maintenanceSummary: {
    currentVerifiedHours: number | null;
    lastMaintenanceHours: number | null;
    intervalHours: number;
    hoursSinceMaintenance: number | null;
    hoursUntilNextMaintenance: number | null;
    nextThreshold: number | null;
    alertLevel: 'NORMAL' | 'UPCOMING' | 'DUE' | 'OVERDUE' | null;
    maintenanceInProgress: boolean;
  };
  createdAt: string;
  updatedAt: string;
};

export type EquipmentListFilters = {
  excludeDecommissioned?: boolean;
  readingHistory?: boolean;
  equipmentId?: string;
  availableToday?: boolean;
  deployedToday?: boolean;
  q?: string;
  status?: string;
  type?: string;
  ownershipType?: 'OWNED' | 'LEASED' | 'HIRED';
  categoryId?: string;
  projectId?: string;
  siteId?: string;
  maintenanceLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'OVERDUE';
  availableFrom?: Date;
  availableThrough?: Date;
};

export type EquipmentStatusTransitionInput = {
  toStatus: string;
  reason: string;
  expectedVersion: number;
};

export type EquipmentDecommissionInput = {
  effectiveAt: Date;
  reason: string;
  confirmationCode: string;
};

export type EquipmentAvailabilityResult = {
  eligible: boolean;
  confirmedAvailability: boolean;
  expectedAvailability: boolean;
  blockingReasons: string[];
  commitments: {
    id: string;
    equipmentId: string;
    projectId: string | null;
    siteId: string | null;
    status: string;
    plannedDeploymentDate: Date;
    expectedReleaseDate: Date | null;
  }[];
};

export type EquipmentCreateInput = {
  equipmentCode: string;
  name: string;
  categoryId?: string | null;
  type?: string | null;
  manufacturer?: string | null;
  make?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  assetTag?: string | null;
  ownershipType?: string | null;
  capacity?: any | null;
  specifications?: any | null;
  acquiredOn?: Date | null;
  currentStatus?: string;
  currentProjectId?: string | null;
  currentSiteId?: string | null;
  maintenanceIntervalHours?: number;
  responsibleDepartment?: string | null;
  remarks?: string | null;
};

export type EquipmentUpdateInput = {
  name?: string;
  categoryId?: string | null;
  type?: string | null;
  manufacturer?: string | null;
  make?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  assetTag?: string | null;
  ownershipType?: string | null;
  capacity?: any | null;
  specifications?: any | null;
  acquiredOn?: Date | null;
  currentProjectId?: string | null;
  currentSiteId?: string | null;
  maintenanceIntervalHours?: number;
  responsibleDepartment?: string | null;
  remarks?: string | null;
};

export interface AstrakRepository {
  findUserByEmail(email: string): Promise<SessionUser | null>;
  findUserById(id: string): Promise<SessionUser | null>;
  updateLastLogin(userId: string, at: Date): Promise<void>;
  createSession(session: SessionRecord): Promise<void>;
  rotateCsrfToken(idHash: string, csrfHash: string): Promise<void>;
  findSession(idHash: string): Promise<SessionRecord | null>;
  touchSession(idHash: string, lastSeenAt: Date, idleExpiresAt: Date): Promise<boolean>;
  revokeSession(idHash: string, at: Date): Promise<void>;
  listProjects(actor: { role: HumanRole; projectIds: string[] }, page: number, pageSize: number, filters?: { q?: string; status?: string }, sort?: string, order?: 'asc' | 'desc'): Promise<{ rows: ProjectRecord[]; total: number }>;
  listSites(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, projectId: string | undefined, page: number, pageSize: number, status?: string, sort?: string, order?: 'asc' | 'desc', q?: string): Promise<{ rows: SiteRecord[]; total: number }>;
  findEquipmentInScope(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentRecord | null>;
  listEquipment(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters?: EquipmentListFilters, sort?: string, order?: 'asc' | 'desc'): Promise<{ rows: EquipmentDto[]; total: number }>;
  findEquipmentDetail(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentDto | null>;
  createEquipment(actor: Actor, input: EquipmentCreateInput, requestId: string): Promise<EquipmentDto>;
  updateEquipment(actor: Actor, equipmentId: string, input: EquipmentUpdateInput, requestId: string): Promise<EquipmentDto>;
  listReadings(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters?: { status?: string; from?: Date; to?: Date; view?: 'correction-candidates' | 'corrections' }, sort?: string, order?: 'asc' | 'desc'): Promise<{ rows: ReadingRecord[]; total: number }>;
  findProjectInScope(projectId: string, actor: { role: HumanRole; projectIds: string[] }): Promise<ProjectRecord | null>;
  findSiteInScope(siteId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<SiteRecord | null>;
  createProject(actor: Actor, input: ProjectCreateInput, requestId: string): Promise<ProjectRecord>;
  updateProject(actor: Actor, projectId: string, input: ProjectUpdateInput, requestId: string): Promise<ProjectRecord>;
  createSite(actor: Actor, projectId: string, input: SiteCreateInput, requestId: string): Promise<SiteRecord>;
  updateSite(actor: Actor, siteId: string, input: SiteUpdateInput, requestId: string): Promise<SiteRecord>;
  createReading(input: { equipmentId: string; readAt: Date; submittedHours: number; projectId: string | null; siteId: string | null; submittedById: string; source: ReadingRecord['source']; remarks: string | null; idempotencyKey: string; requestId: string }): Promise<ReadingRecord>;
  findReadingInScope(id: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<ReadingRecord | null>;
  verifyReading(id: string, verifierId: string, decision: 'VERIFY' | 'REJECT', actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, reason: string | null, requestId: string): Promise<ReadingRecord>;
  correctReading(id: string, actor: Actor, input: { correctedHours: number; reason: string; readAt?: Date }, requestId: string): Promise<ReadingRecord>;
  recordMeterEvent(equipmentId: string, actor: Actor, input: { kind: 'RESET' | 'REPLACEMENT'; occurredAt: Date; oldMeterValue: number; newMeterValue: number; reason: string; evidenceAttachmentIds?: string[] }, requestId: string): Promise<MeterEventRecord>;
  getDashboard(actor: Actor): Promise<any>;
  transitionEquipmentStatus(actor: Actor, equipmentId: string, input: EquipmentStatusTransitionInput, requestId: string): Promise<EquipmentDto>;
  decommissionEquipment(actor: Actor, equipmentId: string, input: EquipmentDecommissionInput, requestId: string): Promise<EquipmentDto>;
  getEquipmentAvailability(actor: Actor, equipmentId: string, from: Date, through: Date): Promise<EquipmentAvailabilityResult>;
}
