import axios from 'axios';

const BASE_URL = process.env.ASTRAK_INTEGRATION_BASE_URL;
const SEED_PASSWORD = process.env.ASTRAK_SEED_PASSWORD;
const FIXTURE_DATABASE = process.env.ASTRAK_INTEGRATION_DATABASE_NAME;
if (!BASE_URL || !SEED_PASSWORD || !FIXTURE_DATABASE) throw new Error('Integration target, fixture database name, and synthetic fixture password are required.');
const target = new URL(BASE_URL);
if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(target.hostname) || target.port !== '4017' || target.pathname !== '/api/v1' || target.username || target.password || !/^astrak_frontend_phase10_1_fixture_[a-z0-9_]+$/.test(FIXTURE_DATABASE)) {
  throw new Error('Integration runner only permits an explicitly named local Phase 10.1 fixture on port 4017.');
}
const EQUIPMENT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

async function runRealApiIntegrationTest() {
  console.log('====================================================');
  console.log('ASTRAK E2E REAL BACKEND API INTEGRATION TEST');
  console.log('====================================================\n');

  // Helper client with cookie jar simulation
  function createTestClient() {
    let cookie = '';
    let csrfToken = '';

    const client = axios.create({
      baseURL: BASE_URL,
      validateStatus: () => true,
    });

    client.interceptors.request.use((config) => {
      if (cookie) config.headers['Cookie'] = cookie;
      if (csrfToken && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(config.method?.toUpperCase())) {
        config.headers['X-CSRF-Token'] = csrfToken;
      }
      return config;
    });

    client.interceptors.response.use((res) => {
      const setCookie = res.headers['set-cookie'];
      if (setCookie) {
        cookie = Array.isArray(setCookie) ? setCookie[0].split(';')[0] : setCookie.split(';')[0];
      }
      if (res.data?.data?.csrfToken) {
        csrfToken = res.data.data.csrfToken;
      }
      return res;
    });

    return {
      client,
      setCsrf: (token) => { csrfToken = token; },
      getCsrf: () => csrfToken,
      getCookie: () => cookie,
    };
  }

  // 1. Health checks
  console.log('1. Checking backend health...');
  const supervisor = createTestClient();
  const liveRes = await supervisor.client.get('/health/live');
  if (liveRes.status !== 200 || liveRes.data.status !== 'ok') {
    throw new Error(`health/live failed: ${liveRes.status}`);
  }
  const readyRes = await supervisor.client.get('/health/ready');
  if (readyRes.status !== 200 || readyRes.data.status !== 'ready') {
    throw new Error(`health/ready failed: ${readyRes.status}`);
  }
  console.log('   ✓ Health live and ready OK');

  // 2. Login as Site Supervisor
  console.log('\n2. Logging in as Site Supervisor (supervisor@example.test)...');
  const loginRes = await supervisor.client.post('/auth/login', {
    email: 'supervisor@example.test',
    password: SEED_PASSWORD,
  });
  if (loginRes.status !== 200) {
    throw new Error(`Login failed with status ${loginRes.status}: ${JSON.stringify(loginRes.data)}`);
  }
  const supervisorUser = loginRes.data.data.user;
  console.log(`   ✓ Logged in: ${supervisorUser.fullName} (${supervisorUser.role})`);
  console.log('   ✓ CSRF token and session cookie received (values withheld)');

  // Profile mutations and CSRF rejection are exercised only in the guarded fixture.
  const csrfRejected = await axios.patch(`${BASE_URL}/me`, { fullName: 'Rejected Without CSRF' }, {
    headers: { Cookie: supervisor.getCookie() }, validateStatus: () => true,
  });
  if (csrfRejected.status !== 403) throw new Error(`Expected 403 when profile PATCH omits CSRF, got ${csrfRejected.status}`);
  const originalProfile = await supervisor.client.get('/me');
  const originalName = originalProfile.data.data.fullName;
  const profileChanged = await supervisor.client.patch('/me', { fullName: 'Synthetic Fixture Profile Check' });
  if (profileChanged.status !== 200 || profileChanged.data.data.fullName !== 'Synthetic Fixture Profile Check') throw new Error(`Fixture profile update failed: ${profileChanged.status}`);
  const profileRestored = await supervisor.client.patch('/me', { fullName: originalName });
  if (profileRestored.status !== 200 || profileRestored.data.data.fullName !== originalName) throw new Error(`Fixture profile restore failed: ${profileRestored.status}`);
  console.log('   ✓ Profile edit and CSRF rejection/acceptance verified');

  // 3. Session bootstrap check
  console.log('\n3. Validating session restoration (/auth/session)...');
  const sessionRes = await supervisor.client.get('/auth/session');
  if (sessionRes.status !== 200) {
    throw new Error(`Session validation failed: ${sessionRes.status}`);
  }
  console.log(`   ✓ Session active for: ${sessionRes.data.data.user.email}`);
  console.log(`   ✓ Effective permissions: ${sessionRes.data.data.permissions.length} keys`);
  console.log(`   ✓ Project scope: [${sessionRes.data.data.scope.projectIds.join(', ')}]`);
  console.log(`   ✓ Site scope: [${sessionRes.data.data.scope.siteIds.join(', ')}]`);

  // 4. Read projects
  console.log('\n4. Fetching Projects in scope (/projects)...');
  const projectsRes = await supervisor.client.get('/projects');
  if (projectsRes.status !== 200) throw new Error(`Projects fetch failed: ${projectsRes.status}`);
  console.log(`   ✓ Projects returned: ${projectsRes.data.data.length} row(s)`);
  projectsRes.data.data.forEach((p) => {
    console.log(`     - [${p.code}] ${p.name} (Status: ${p.status})`);
  });

  // 5. Read sites
  console.log('\n5. Fetching Sites in scope (/sites)...');
  const sitesRes = await supervisor.client.get('/sites');
  if (sitesRes.status !== 200) throw new Error(`Sites fetch failed: ${sitesRes.status}`);
  console.log(`   ✓ Sites returned: ${sitesRes.data.data.length} row(s)`);
  sitesRes.data.data.forEach((s) => {
    console.log(`     - [${s.code}] ${s.name} (Project: ${s.projectId})`);
  });

  // 6. Check equipment maintenance baseline
  console.log(`\n6. Reading maintenance summary for Equipment ${EQUIPMENT_ID}...`);
  const maintRes = await supervisor.client.get(`/equipment/${EQUIPMENT_ID}/maintenance`);
  if (maintRes.status !== 200) throw new Error(`Maintenance fetch failed: ${maintRes.status}`);
  const initialSummary = maintRes.data.data.maintenanceSummary;
  console.log(`   ✓ Verified Hours: ${initialSummary.currentVerifiedHours} hrs`);
  console.log(`   ✓ Last PM Baseline: ${initialSummary.lastMaintenanceHours} hrs`);
  console.log(`   ✓ Hours Until Next PM: ${initialSummary.hoursUntilNextMaintenance} hrs`);
  console.log(`   ✓ Alert Level: ${initialSummary.alertLevel}`);

  // 7. Submit operating hour reading as Site Supervisor
  const newMeterReading = (initialSummary.currentVerifiedHours || 1847) + 50; // increment hours
  console.log(`\n7. Submitting new operating-hour reading: ${newMeterReading} hrs...`);
  const readingSubmitRes = await supervisor.client.post(`/equipment/${EQUIPMENT_ID}/hour-readings`, {
    readAt: new Date().toISOString(),
    submittedHours: newMeterReading,
    source: 'MANUAL',
    remarks: 'E2E automated shift meter reading verification',
    idempotencyKey: `idemp-e2e-${Date.now()}`,
  });
  if (readingSubmitRes.status !== 201) {
    throw new Error(`Reading submission failed: ${readingSubmitRes.status} ${JSON.stringify(readingSubmitRes.data)}`);
  }
  const submittedReading = readingSubmitRes.data.data;
  console.log(`   ✓ Reading submitted with ID: ${submittedReading.id}`);
  console.log(`   ✓ Status: ${submittedReading.status}`);
  console.log(`   ✓ Delta hours: +${submittedReading.deltaHours} hrs`);

  // 8. Test Self-Verification Rule (Supervisor cannot verify own reading)
  console.log('\n8. Testing self-verification rule (Site Supervisor attempting to verify own reading)...');
  const selfVerifyRes = await supervisor.client.post(`/hour-readings/${submittedReading.id}/verify`, {
    decision: 'VERIFY',
  });
  if (selfVerifyRes.status === 403) {
    console.log(`   ✓ Self-verification correctly blocked by backend: ${selfVerifyRes.data.error.message}`);
  } else {
    throw new Error(`Expected 403 on self-verification, got ${selfVerifyRes.status}`);
  }

  // 9. Login as Maintenance Engineer
  console.log('\n9. Logging in as Maintenance Engineer (engineer@example.test)...');
  const engineer = createTestClient();
  const engLoginRes = await engineer.client.post('/auth/login', {
    email: 'engineer@example.test',
    password: SEED_PASSWORD,
  });
  if (engLoginRes.status !== 200) throw new Error(`Engineer login failed: ${engLoginRes.status}`);
  console.log(`   ✓ Logged in: ${engLoginRes.data.data.user.fullName} (${engLoginRes.data.data.user.role})`);

  // 10. Verify reading as Maintenance Engineer
  console.log(`\n10. Verifying reading ${submittedReading.id} as Maintenance Engineer...`);
  const verifyRes = await engineer.client.post(`/hour-readings/${submittedReading.id}/verify`, {
    decision: 'VERIFY',
  });
  if (verifyRes.status !== 200) {
    throw new Error(`Reading verification failed: ${verifyRes.status} ${JSON.stringify(verifyRes.data)}`);
  }
  console.log(`   ✓ Reading verified! Status is now: ${verifyRes.data.data.status}`);
  console.log(`   ✓ Verified By: ${verifyRes.data.data.verifiedById}`);

  // 11. Check that official hours updated
  console.log('\n11. Checking that official equipment hours updated...');
  const updatedMaintRes = await engineer.client.get(`/equipment/${EQUIPMENT_ID}/maintenance`);
  const updatedSummary = updatedMaintRes.data.data.maintenanceSummary;
  console.log(`   ✓ Equipment latest verified hours: ${updatedSummary.currentVerifiedHours} hrs (previously ${initialSummary.currentVerifiedHours})`);
  if (updatedSummary.currentVerifiedHours !== newMeterReading) {
    throw new Error(`Expected latestVerifiedHours to be ${newMeterReading}, got ${updatedSummary.currentVerifiedHours}`);
  }

  // 12. Create Work Order
  console.log('\n12. Creating Preventive Work Order for equipment...');
  const createWoRes = await engineer.client.post('/work-orders', {
    equipmentId: EQUIPMENT_ID,
    type: 'PREVENTIVE',
    reason: 'E2E 250-Hour PM Cycle Routine Servicing',
    scheduledAt: new Date().toISOString(),
  });
  if (createWoRes.status !== 201) {
    throw new Error(`Work order creation failed: ${createWoRes.status} ${JSON.stringify(createWoRes.data)}`);
  }
  const workOrder = createWoRes.data.data;
  console.log(`   ✓ Work Order created: ${workOrder.workOrderNumber || workOrder.id} (Status: ${workOrder.status})`);

  // 13. Add task to work order
  console.log('\n13. Adding tasks to the work order...');
  const addTaskRes1 = await engineer.client.post(`/work-orders/${workOrder.id}/tasks`, {
    description: 'Drain and refill engine oil and replace filters',
  });
  if (addTaskRes1.status !== 201) throw new Error(`Add task 1 failed: ${addTaskRes1.status}`);
  console.log(`   ✓ Task 1 added: "${addTaskRes1.data.data.description}"`);

  const addTaskRes2 = await engineer.client.post(`/work-orders/${workOrder.id}/tasks`, {
    description: 'Inspect hydraulic lines and pump pressure',
  });
  if (addTaskRes2.status !== 201) throw new Error(`Add task 2 failed: ${addTaskRes2.status}`);
  console.log(`   ✓ Task 2 added: "${addTaskRes2.data.data.description}"`);

  // 14. Start the work order
  console.log('\n14. Starting work order (SCHEDULED -> IN_PROGRESS)...');
  const startWoRes = await engineer.client.post(`/work-orders/${workOrder.id}/start`, {
    startedAt: new Date().toISOString(),
  });
  if (startWoRes.status !== 200) throw new Error(`Start work order failed: ${startWoRes.status}`);
  console.log(`   ✓ Work order status: ${startWoRes.data.data.status}`);

  // 15. Complete all tasks on work order
  console.log('\n15. Completing all work order tasks...');
  const woDetail = await engineer.client.get(`/work-orders/${workOrder.id}`);
  const allTasks = woDetail.data.data.tasks;
  for (const t of allTasks) {
    const patchRes = await engineer.client.patch(`/work-orders/${workOrder.id}/tasks/${t.id}`, {
      status: 'COMPLETED',
    });
    if (patchRes.status !== 200) throw new Error(`Task patch failed: ${patchRes.status}`);
    console.log(`   ✓ Task completed: ${t.description}`);
  }

  // 16. Test Backend Rule: Work-order maintenanceHours must equal equipment.latestVerifiedHours
  console.log('\n16. Testing completion validation rule (submitting incorrect hours: 9999)...');
  const invalidCompleteRes = await engineer.client.post(`/work-orders/${workOrder.id}/complete`, {
    completedAt: new Date().toISOString(),
    maintenanceHours: 9999,
    workPerformed: 'Attempt with wrong hours',
  });
  if (invalidCompleteRes.status === 422) {
    console.log(`   ✓ Correctly rejected with 422: ${invalidCompleteRes.data.error.message}`);
  } else {
    throw new Error(`Expected 422 on invalid hours, got ${invalidCompleteRes.status}`);
  }

  // 17. Submit valid completion with exact latest verified hours
  console.log(`\n17. Submitting valid completion with exact hours (${newMeterReading})...`);
  const validCompleteRes = await engineer.client.post(`/work-orders/${workOrder.id}/complete`, {
    completedAt: new Date().toISOString(),
    maintenanceHours: newMeterReading,
    workPerformed: 'Completed full 250h cycle inspection and filter replacement.',
    technician: 'Senior Test Engineer',
    remarks: 'Equipment verified ready for deployment.',
  });
  if (validCompleteRes.status !== 200) {
    throw new Error(`Work order completion failed: ${validCompleteRes.status} ${JSON.stringify(validCompleteRes.data)}`);
  }
  console.log(`   ✓ Work order submitted for verification! Status: ${validCompleteRes.data.data.status}`);

  // 18. Verify work order
  console.log('\n18. Verifying work order completion (AWAITING_VERIFICATION -> COMPLETED)...');
  const woVerifyRes = await engineer.client.post(`/work-orders/${workOrder.id}/verify`, {
    decision: 'VERIFY',
  });
  if (woVerifyRes.status !== 200) {
    throw new Error(`Work order verify failed: ${woVerifyRes.status} ${JSON.stringify(woVerifyRes.data)}`);
  }
  console.log(`   ✓ Work order verified! Final Status: ${woVerifyRes.data.data.status}`);

  // 19. Check that equipment baseline lastMaintenanceHours advanced
  console.log('\n19. Checking that equipment lastMaintenanceHours baseline advanced...');
  const finalMaintRes = await engineer.client.get(`/equipment/${EQUIPMENT_ID}/maintenance`);
  const finalSummary = finalMaintRes.data.data.maintenanceSummary;
  console.log(`   ✓ Equipment lastMaintenanceHours: ${finalSummary.lastMaintenanceHours} hrs (previously ${initialSummary.lastMaintenanceHours})`);
  console.log(`   ✓ Hours since maintenance: ${finalSummary.hoursSinceMaintenance} hrs`);
  console.log(`   ✓ Next threshold: ${finalSummary.nextThreshold} hrs`);
  console.log(`   ✓ Alert level: ${finalSummary.alertLevel}`);
  if (finalSummary.lastMaintenanceHours !== newMeterReading) {
    throw new Error(`Expected lastMaintenanceHours to be ${newMeterReading}, got ${finalSummary.lastMaintenanceHours}`);
  }

  // 20. Test Logout
  console.log('\n20. Testing logout with CSRF token...');
  const logoutRes = await engineer.client.post('/auth/logout');
  if (logoutRes.status !== 204) {
    throw new Error(`Logout failed: ${logoutRes.status}`);
  }
  console.log('   ✓ Logout returned 204 No Content');

  // 21. Verify session revoked
  const postLogoutSession = await engineer.client.get('/auth/session');
  if (postLogoutSession.status === 401) {
    console.log('   ✓ Session successfully revoked (401 Unauthenticated)');
  } else {
    throw new Error(`Expected 401 after logout, got ${postLogoutSession.status}`);
  }

  // Permission overrides and movement version conflicts use newly created fixture data.
  const admin = createTestClient();
  const adminLogin = await admin.client.post('/auth/login', { email: 'admin@example.test', password: SEED_PASSWORD });
  if (adminLogin.status !== 200) throw new Error(`Fixture administrator login failed: ${adminLogin.status}`);
  const projectId = (await admin.client.get('/projects')).data.data[0]?.id;
  const sourceSiteId = (await admin.client.get('/sites', { params: { projectId } })).data.data[0]?.id;
  if (!projectId || !sourceSiteId) throw new Error('Fixture project/site missing.');
  const unique = Date.now().toString(36);
  const siteRes = await admin.client.post(`/projects/${projectId}/sites`, { code: `P10-${unique}`, name: 'Phase 10.1 Conflict Fixture Site' });
  if (siteRes.status !== 201) throw new Error(`Fixture site create failed: ${siteRes.status}`);
  const equipmentRes = await admin.client.post('/equipment', {
    equipmentCode: `P10-EQ-${unique}`, name: 'Phase 10.1 Conflict Fixture Equipment', type: 'TEST',
    currentStatus: 'AVAILABLE', currentProjectId: projectId, currentSiteId: sourceSiteId,
  });
  if (equipmentRes.status !== 201) throw new Error(`Fixture equipment create failed: ${equipmentRes.status}`);
  const manager = createTestClient();
  const managerLogin = await manager.client.post('/auth/login', { email: 'manager@example.test', password: SEED_PASSWORD });
  if (managerLogin.status !== 200) throw new Error(`Fixture manager login failed: ${managerLogin.status}`);
  const movement = await manager.client.post('/movements', {
    equipmentId: equipmentRes.data.data.id,
    from: { kind: 'SITE', projectId, siteId: sourceSiteId, label: null },
    to: { kind: 'SITE', projectId, siteId: siteRes.data.data.id, label: null },
    movementAt: null, reason: 'Isolated Phase 10.1 version-conflict verification',
  });
  if (movement.status !== 201) throw new Error(`Fixture movement create failed: ${movement.status}`);
  const director = createTestClient();
  const directorLogin = await director.client.post('/auth/login', { email: 'director@example.test', password: SEED_PASSWORD });
  if (directorLogin.status !== 200) throw new Error(`Fixture director login failed: ${directorLogin.status}`);
  const movementId = movement.data.data.id;
  const approved = await director.client.post(`/movements/${movementId}/approve`, { expectedVersion: 1 });
  if (approved.status !== 200) throw new Error(`Fixture movement approval failed: ${approved.status}`);
  const staleDispatch = await director.client.post(`/movements/${movementId}/dispatch`, { expectedVersion: 1 });
  if (staleDispatch.status !== 409) throw new Error(`Expected 409 for stale movement version, got ${staleDispatch.status}`);
  const dispatched = await director.client.post(`/movements/${movementId}/dispatch`, { expectedVersion: 2 });
  if (dispatched.status !== 200) throw new Error(`Fixture movement dispatch failed: ${dispatched.status}`);
  const received = await director.client.post(`/movements/${movementId}/receive`, { expectedVersion: 3, condition: 'Ready', remarks: 'Fixture received' });
  if (received.status !== 200) throw new Error(`Fixture movement receipt failed: ${received.status}`);
  console.log('   ✓ Isolated movement stale-version conflict returned 409');

  const managerUserId = managerLogin.data.data.user.id;
  const denyReport = await admin.client.put(`/users/${managerUserId}/permissions`, {
    grants: [{ permission: 'reports.read', granted: false }], reason: 'Phase 10.1 fixture permission verification',
  });
  if (denyReport.status !== 200) throw new Error(`Fixture permission update failed: ${denyReport.status}`);
  const managerAfterChange = createTestClient();
  const changedLogin = await managerAfterChange.client.post('/auth/login', { email: 'manager@example.test', password: SEED_PASSWORD });
  if (changedLogin.status !== 200 || changedLogin.data.data.permissions.includes('reports.read')) throw new Error('Fixture permission override was not reflected in the session.');
  const restorePermission = await admin.client.put(`/users/${managerUserId}/permissions`, { grants: [], reason: 'Restore fixture default role permissions' });
  if (restorePermission.status !== 200) throw new Error(`Fixture permission restore failed: ${restorePermission.status}`);
  const managerRestored = createTestClient();
  const restoredLogin = await managerRestored.client.post('/auth/login', { email: 'manager@example.test', password: SEED_PASSWORD });
  if (restoredLogin.status !== 200 || !restoredLogin.data.data.permissions.includes('reports.read')) throw new Error('Fixture role permissions did not restore.');
  console.log('   ✓ Fixture permission override and restoration verified');

  console.log('\n====================================================');
  console.log('ALL REAL BACKEND INTEGRATION TESTS PASSED (fixture only)');
  console.log('====================================================');
}

runRealApiIntegrationTest().catch((err) => {
  console.error('\n❌ INTEGRATION TEST FAILED:', err.message);
  process.exit(1);
});
