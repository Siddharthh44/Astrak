import type { HumanRole, PermissionKey } from '../auth/policy.js';

export type Actor = {
  id: string;
  role: HumanRole;
  status: string;
  permissions: PermissionKey[];
  projectIds: string[];
  siteIds: string[];
};

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      actor?: Actor;
      sessionIdHash?: string;
      sessionCsrfHash?: string;
    }
  }
}
