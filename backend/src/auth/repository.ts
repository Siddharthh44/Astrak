import type { HumanRole, PermissionKey } from './policy.js';

export type SessionUser = {
  id: string;
  fullName: string;
  email: string;
  role: HumanRole;
  status: string;
  passwordHash: string;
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
  status: 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
  source: 'MANUAL' | 'IMPORTED' | 'TELEMETRY';
  remarks: string | null;
  createdAt: Date;
};

export type ProjectRecord = {
  id: string; code: string; name: string; description: string | null; location: string | null;
  startDate: Date | null; expectedEndDate: Date | null; managerIds: string[]; status: string; remarks: string | null;
  createdAt: Date; updatedAt: Date;
};
export type SiteRecord = { id: string; projectId: string; code: string; name: string; location: string | null; supervisorIds: string[]; status: string; createdAt: Date; updatedAt: Date };
export type EquipmentRecord = { id: string; currentProjectId: string | null; currentSiteId: string | null; latestVerifiedHours: number | null; lastMaintenanceHours: number | null; maintenanceIntervalHours: number };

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
  listSites(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, projectId: string | undefined, page: number, pageSize: number, status?: string, sort?: string, order?: 'asc' | 'desc'): Promise<{ rows: SiteRecord[]; total: number }>;
  findEquipmentInScope(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentRecord | null>;
  listReadings(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters?: { status?: string; from?: Date; to?: Date }, sort?: string, order?: 'asc' | 'desc'): Promise<{ rows: ReadingRecord[]; total: number }>;
  findProjectInScope(projectId: string, actor: { role: HumanRole; projectIds: string[] }): Promise<ProjectRecord | null>;
  createReading(input: { equipmentId: string; readAt: Date; submittedHours: number; projectId: string | null; siteId: string | null; submittedById: string; source: ReadingRecord['source']; remarks: string | null; idempotencyKey: string; requestId: string }): Promise<ReadingRecord>;
  findReadingInScope(id: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<ReadingRecord | null>;
  verifyReading(id: string, verifierId: string, decision: 'VERIFY' | 'REJECT', actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, reason: string | null, requestId: string): Promise<ReadingRecord>;
}
