import {describe,it,expect} from 'vitest';
import {PERMISSION_KEYS,ROLE_PERMISSIONS,effectivePermissions,type HumanRole} from '../src/auth/policy.js';
// Independent acceptance fixture: api-contract.md §4 capability matrix and
// canonical-key list. Ambiguous defaults retained pending policy approval are
// documented in BACKEND_PHASE_5_REPORT.md. Never derive expected from policy.ts.
const keys=`users.manage settings.manage equipment.read equipment.create equipment.update equipment.decommission projects.read projects.manage sites.read sites.manage requirements.read requirements.create requirements.submit requirements.review allocations.read allocations.request allocations.approve allocations.dispatch allocations.deploy allocations.release movements.read movements.request movements.approve movements.dispatch movements.receive readings.read readings.submit readings.verify readings.correct maintenance.read maintenance.create maintenance.update maintenance.complete maintenance.verify maintenance.configure repairs.read repairs.report repairs.update repairs.return_to_service notifications.read notifications.manage reports.read reports.export audit.read attachments.read attachments.upload ai.use ai.configure`.split(' ');
const read=`projects.read sites.read equipment.read requirements.read allocations.read movements.read readings.read maintenance.read repairs.read notifications.read reports.read attachments.read ai.use`;
const expected:Record<HumanRole,string[]>={
 ADMINISTRATOR:[...keys],
 PROJECT_DIRECTOR:(read+' projects.manage sites.manage equipment.create equipment.update equipment.decommission requirements.create requirements.submit requirements.review allocations.approve allocations.dispatch allocations.deploy allocations.release movements.request movements.approve movements.dispatch movements.receive readings.correct reports.export audit.read').split(' '),
 PROJECT_MANAGER:(read+' requirements.create requirements.submit allocations.request allocations.dispatch allocations.deploy allocations.release movements.request readings.submit readings.correct repairs.report reports.export').split(' '),
 SITE_SUPERVISOR:(read+' movements.request movements.receive readings.submit repairs.report').split(' '),
 MAINTENANCE_ENGINEER:(read+' readings.submit readings.verify readings.correct maintenance.create maintenance.update maintenance.complete maintenance.verify maintenance.configure repairs.report repairs.update repairs.return_to_service reports.export').split(' '),
 MANAGEMENT:read.split(' '),
};
describe('Independently specified 288 role-permission expectations',()=>{
 it('has exactly the canonical permission catalogue',()=>expect([...PERMISSION_KEYS].sort()).toEqual([...keys].sort()));
 for(const role of Object.keys(expected) as HumanRole[])for(const key of keys)it(`${role} ${key}: ${expected[role].includes(key)}`,()=>expect((ROLE_PERMISSIONS[role] as readonly string[]).includes(key)).toBe(expected[role].includes(key)));
 it('supports explicit grants, denials and override removal',()=>{expect(effectivePermissions('MANAGEMENT',[{permission:'equipment.update',granted:true}])).toContain('equipment.update');expect(effectivePermissions('MANAGEMENT',[{permission:'equipment.read',granted:false}])).not.toContain('equipment.read');expect(effectivePermissions('MANAGEMENT',[])).not.toContain('equipment.update')});
});
