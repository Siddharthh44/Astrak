import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { assertPhase9DemoDatabaseUrl, phase9Demo, validatePhase9DemoData } from './phase9-demo-data.js';

if (process.env.NODE_ENV === 'production') throw new Error('Synthetic seed data is disabled in production.');
const seedPassword = process.env.ASTRAK_SEED_PASSWORD;
if (!seedPassword || seedPassword.length < 12) throw new Error('Set ASTRAK_SEED_PASSWORD to a synthetic development password of at least 12 characters.');

const phase9DemoRequested = process.env.ASTRAK_PHASE9_DEMO_SEED === 'true';
if (phase9DemoRequested) {
  assertPhase9DemoDatabaseUrl(process.env.DATABASE_URL);
  validatePhase9DemoData();
}

const db = new PrismaClient();
const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const equipmentId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const roles = [
  ['admin@example.test', 'Astrak Synthetic Administrator', 'ADMINISTRATOR'],
  ['director@example.test', 'Astrak Synthetic Director', 'PROJECT_DIRECTOR'],
  ['manager@example.test', 'Astrak Synthetic Project Manager', 'PROJECT_MANAGER'],
  ['supervisor@example.test', 'Astrak Synthetic Site Supervisor', 'SITE_SUPERVISOR'],
  ['engineer@example.test', 'Astrak Synthetic Maintenance Engineer', 'MAINTENANCE_ENGINEER'],
  ['management@example.test', 'Astrak Synthetic Management', 'MANAGEMENT'],
] as const;

try {
  const passwordHash = await argon2.hash(seedPassword);
  await db.project.upsert({ where: { id: projectId }, update: {}, create: { id: projectId, code: 'SYNTH-001', name: 'Synthetic Demonstration Project', status: 'ACTIVE' } });
  await db.site.upsert({ where: { id: siteId }, update: {}, create: { id: siteId, projectId, code: 'SYNTH-S1', name: 'Synthetic Demonstration Site', status: 'ACTIVE' } });
  for (const [email, fullName, role] of roles) {
    const item = await db.user.upsert({ where: { email }, update: { passwordHash, status: 'ACTIVE' }, create: { email, fullName, passwordHash, role, status: 'ACTIVE' } });
    await db.userProject.upsert({ where: { userId_projectId: { userId: item.id, projectId } }, update: {}, create: { userId: item.id, projectId } });
    if (role === 'SITE_SUPERVISOR' || role === 'MAINTENANCE_ENGINEER') {
      await db.userSite.upsert({ where: { userId_siteId: { userId: item.id, siteId } }, update: {}, create: { userId: item.id, siteId } });
    }
  }
  await db.equipment.upsert({ where: { id: equipmentId }, update: {}, create: { id: equipmentId, equipmentCode: 'SYNTH-EQ-001', name: 'Synthetic Excavator', currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'IN_USE', latestVerifiedHours: 1847, lastMaintenanceHours: 1650, maintenanceIntervalHours: 250 } });
  if (phase9DemoRequested) {
    await db.$transaction(async (tx) => {
      const demo = phase9Demo;
      await tx.project.upsert({ where: { id: demo.project.id }, update: {}, create: { id: demo.project.id, code: demo.project.code, name: demo.project.name, status: 'ACTIVE' } });
      await tx.site.upsert({ where: { id: demo.site.id }, update: {}, create: { id: demo.site.id, projectId: demo.project.id, code: demo.site.code, name: demo.site.name, status: 'ACTIVE' } });
      const people = new Map((await tx.user.findMany({ where: { email: { in: roles.map(([email]) => email) } }, select: { id: true, email: true } })).map((row) => [row.email, row.id]));
      const person = (email: string) => { const id = people.get(email); if (!id) throw new Error(`Missing synthetic account ${email}.`); return id; };
      for (const email of ['admin@example.test', 'director@example.test', 'manager@example.test', 'supervisor@example.test', 'engineer@example.test']) {
        const userId = person(email);
        await tx.userProject.upsert({ where: { userId_projectId: { userId, projectId: demo.project.id } }, update: {}, create: { userId, projectId: demo.project.id } });
      }
      for (const email of ['supervisor@example.test', 'engineer@example.test']) {
        const userId = person(email);
        await tx.userSite.upsert({ where: { userId_siteId: { userId, siteId: demo.site.id } }, update: {}, create: { userId, siteId: demo.site.id } });
      }
      for (const category of demo.categories) {
        await tx.equipmentCategory.upsert({ where: { id: category.id }, update: {}, create: { ...category, active: true } });
      }
      const categoryId = (code: string) => { const category = demo.categories.find((row) => row.code === code); if (!category) throw new Error(`Missing synthetic category ${code}.`); return category.id; };
      const scope = (location: 'original' | 'riverside') => location === 'original' ? { projectId, siteId } : { projectId: demo.project.id, siteId: demo.site.id };
      for (const [index, item] of demo.equipment.entries()) {
        const location = scope(item.location);
        await tx.equipment.upsert({ where: { id: item.id }, update: {}, create: { id: item.id, equipmentCode: item.equipmentCode, name: item.name, categoryId: categoryId(item.categoryCode), type: item.type, ownershipType: item.ownershipType, specifications: item.specifications, currentStatus: item.status, currentProjectId: location.projectId, currentSiteId: location.siteId, latestVerifiedHours: item.hours, lastMaintenanceHours: 0, maintenanceIntervalHours: 250 } });
        const readingId = `90000000-0000-4000-8000-00000000005${index + 1}`;
        await tx.hourReading.upsert({ where: { id: readingId }, update: {}, create: { id: readingId, equipmentId: item.id, readAt: new Date('2026-12-01T08:00:00Z'), previousAcceptedHours: null, submittedHours: item.hours, deltaHours: null, projectId: location.projectId, siteId: location.siteId, submittedById: person('supervisor@example.test'), verifiedById: person('engineer@example.test'), status: 'VERIFIED', source: 'MANUAL', idempotencyKey: `phase9-demo-${item.equipmentCode}` } });
      }
      for (const item of demo.requirements) {
        const location = scope(item.project);
        await tx.requirement.upsert({ where: { id: item.id }, update: {}, create: { id: item.id, projectId: location.projectId, siteId: location.siteId, categoryId: categoryId(item.categoryCode), equipmentType: item.type, specifications: item.specifications, quantity: item.quantity, requiredFrom: new Date(item.from), requiredThrough: new Date(item.through), priority: item.kind === 'pending' ? 'NORMAL' : 'HIGH', requestedById: person('manager@example.test'), justification: `Synthetic ${item.kind} equipment requirement`, status: item.status, availableQuantity: item.kind === 'fulfilled' ? 1 : item.kind === 'approved' ? 0 : null, shortfallQuantity: item.kind === 'fulfilled' ? 0 : item.kind === 'approved' ? 1 : null } });
      }
      for (const item of demo.allocations) {
        const location = scope(item.project);
        const equipment = demo.equipment.find((row) => row.equipmentCode === item.equipmentCode)!;
        await tx.allocation.upsert({ where: { id: item.id }, update: {}, create: { id: item.id, equipmentId: equipment.id, requirementId: item.status === 'DEPLOYED' ? demo.requirements.find((row) => row.kind === 'fulfilled')!.id : null, projectId: location.projectId, siteId: location.siteId, requestedById: person('manager@example.test'), approvedById: person('director@example.test'), decidedById: person('director@example.test'), decidedAt: new Date('2026-11-03T10:00:00Z'), decisionReason: 'Synthetic demonstration approval', responsibleUserIds: [person('supervisor@example.test')], allocationDate: new Date(item.planned), plannedDeploymentDate: new Date(item.planned), expectedReleaseDate: new Date(item.release), status: item.status, reason: 'Synthetic demonstration deployment' } });
      }
      await tx.movement.upsert({ where: { id: demo.movement.id }, update: {}, create: { id: demo.movement.id, equipmentId: demo.equipment.find((row) => row.equipmentCode === demo.movement.equipmentCode)!.id, allocationId: demo.movement.allocationId, fromLocation: { kind: 'SITE', projectId, siteId, label: null }, toLocation: { kind: 'SITE', projectId: demo.project.id, siteId: demo.site.id, label: null }, requestedAt: new Date('2026-11-03T11:00:00Z'), movementAt: new Date(demo.movement.dispatchedAt), reason: 'Synthetic inter-project transfer for approved allocation', requestedById: person('manager@example.test'), approvedById: person('director@example.test'), dispatchedAt: new Date(demo.movement.dispatchedAt), receivedAt: new Date(demo.movement.receivedAt), status: 'RECEIVED' } });
    });
    console.info('Phase 9 synthetic demo records prepared in the explicitly selected isolated local demo database.');
  }
  console.info('Synthetic Astrak development data seeded. Seed account emails use example.test; credentials come only from ASTRAK_SEED_PASSWORD.');
} finally {
  await db.$disconnect();
}
