import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import mock datasets
import { mockEquipment } from '../src/mocks/equipment.mock.js';
import { mockProjects } from '../src/mocks/projects.mock.js';
import { mockSites } from '../src/mocks/sites.mock.js';
import { mockUsers } from '../src/mocks/users.mock.js';
import { mockNotifications } from '../src/mocks/notifications.mock.js';

console.log('====================================');
console.log('VERIFYING MOCK DATA AGAINST OPENAPI SCHEMAS');
console.log('====================================\n');

// 1. Equipment Schema Check
console.log('1. Equipment Schema Check');
const eqSample = mockEquipment[0];
const requiredEqFields = [
  'id', 'equipmentCode', 'name', 'categoryId', 'type',
  'ownershipType', 'currentStatus', 'currentLocation',
  'latestVerifiedHours', 'lastMaintenanceHours',
  'nextMaintenanceThreshold', 'maintenanceIntervalHours'
];
const missingEq = requiredEqFields.filter(f => eqSample[f] === undefined);
console.log('   Required equipment fields checked:', requiredEqFields.length);
console.log('   Missing equipment fields:', missingEq.length === 0 ? 'NONE (PASSED)' : missingEq);

const validEqStatuses = [
  'AVAILABLE', 'ALLOCATED', 'IN_USE', 'IDLE',
  'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE',
  'AWAITING_DEPLOYMENT', 'DECOMMISSIONED', 'IN_TRANSPORT'
];
const allEqStatusesValid = mockEquipment.every(e => validEqStatuses.includes(e.currentStatus));
console.log('   All equipment statuses match OpenAPI EquipmentStatus enum:', allEqStatusesValid);

// 2. Project Schema Check
console.log('\n2. Project Schema Check');
const projSample = mockProjects[0];
const requiredProjFields = ['id', 'code', 'name', 'status'];
const missingProj = requiredProjFields.filter(f => projSample[f] === undefined);
console.log('   Missing project fields:', missingProj.length === 0 ? 'NONE (PASSED)' : missingProj);

// 3. User Schema Check
console.log('\n3. User Schema Check');
const userSample = mockUsers[0];
const requiredUserFields = ['id', 'fullName', 'email', 'role', 'status', 'permissions'];
const missingUser = requiredUserFields.filter(f => userSample[f] === undefined);
console.log('   Missing user fields:', missingUser.length === 0 ? 'NONE (PASSED)' : missingUser);

// 4. Notification Schema Check
console.log('\n4. Notification Schema Check');
const notifSample = mockNotifications[0];
const requiredNotifFields = ['id', 'title', 'message', 'severity', 'status'];
const missingNotif = requiredNotifFields.filter(f => notifSample[f] === undefined);
console.log('   Missing notification fields:', missingNotif.length === 0 ? 'NONE (PASSED)' : missingNotif);

// 5. Envelope Structure Check
console.log('\n5. API Client Response Envelope Check');
const clientPath = path.join(__dirname, '..', 'src', 'api', 'client.js');
const clientContent = fs.readFileSync(clientPath, 'utf8');
const hasDataMeta = clientContent.includes('requestId: `req_mock_') && clientContent.includes('meta:');
console.log('   Standard envelope { data, meta: { requestId, ... } } implemented:', hasDataMeta);
