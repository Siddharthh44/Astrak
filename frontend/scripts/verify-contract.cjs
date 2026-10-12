const fs = require('fs');
const path = require('path');

const constPath = path.join(__dirname, '..', 'src', 'utils', 'constants.js');
const permPath = path.join(__dirname, '..', 'src', 'auth', 'permissions.js');
const contractPath = path.join(__dirname, '..', '..', 'docs', 'api-contract.md');

const constText = fs.readFileSync(constPath, 'utf8');
const permText = fs.readFileSync(permPath, 'utf8');
const contractText = fs.readFileSync(contractPath, 'utf8');

console.log('====================================');
console.log('1. CANONICAL ROLES CHECK');
console.log('====================================');
const expectedRoles = [
  'ADMINISTRATOR',
  'PROJECT_DIRECTOR',
  'PROJECT_MANAGER',
  'SITE_SUPERVISOR',
  'MAINTENANCE_ENGINEER',
  'MANAGEMENT'
];

let rolesOk = true;
expectedRoles.forEach(r => {
  const match = constText.includes(`${r}: '${r}'`);
  console.log(`Role [${r}]: ${match ? 'EXACT MATCH' : 'FAIL'}`);
  if (!match) rolesOk = false;
});

const auditorPresent = constText.toLowerCase().includes('auditor') || permText.toLowerCase().includes('auditor');
console.log(`Auditor role absent: ${!auditorPresent ? 'PASSED (None found)' : 'FAILED (Auditor found)'}`);

console.log('\n====================================');
console.log('2. PERMISSION KEYS CHECK (docs/api-contract.md §4)');
console.log('====================================');
const expectedPerms = [
  'users.manage',
  'settings.manage',
  'equipment.read', 'equipment.create', 'equipment.update', 'equipment.decommission',
  'projects.read', 'projects.manage',
  'sites.read', 'sites.manage',
  'requirements.read', 'requirements.create', 'requirements.submit', 'requirements.review',
  'allocations.read', 'allocations.request', 'allocations.approve', 'allocations.dispatch', 'allocations.deploy', 'allocations.release',
  'movements.read', 'movements.request', 'movements.approve', 'movements.dispatch', 'movements.receive',
  'readings.read', 'readings.submit', 'readings.verify', 'readings.correct',
  'maintenance.read', 'maintenance.create', 'maintenance.update', 'maintenance.complete', 'maintenance.verify', 'maintenance.configure',
  'repairs.read', 'repairs.report', 'repairs.update', 'repairs.return_to_service',
  'notifications.read', 'notifications.manage',
  'reports.read', 'reports.export',
  'audit.read',
  'attachments.read', 'attachments.upload',
  'ai.use', 'ai.configure'
];

let permsOk = true;
expectedPerms.forEach(p => {
  const match = permText.includes(`: '${p}'`);
  if (!match) {
    console.log(`Missing permission: ${p}`);
    permsOk = false;
  }
});
console.log(`Total expected permissions: ${expectedPerms.length}`);
console.log(`All permission keys matched: ${permsOk ? 'PASSED' : 'FAILED'}`);

console.log('\n====================================');
console.log('3. SUMMARY');
console.log('====================================');
console.log(`Roles status: ${rolesOk && !auditorPresent ? 'VERIFIED' : 'FAILED'}`);
console.log(`Permissions status: ${permsOk ? 'VERIFIED' : 'FAILED'}`);
