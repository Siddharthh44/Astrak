import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production') throw new Error('Synthetic seed data is disabled in production.');
const seedPassword = process.env.ASTRAK_SEED_PASSWORD;
if (!seedPassword || seedPassword.length < 12) throw new Error('Set ASTRAK_SEED_PASSWORD to a synthetic development password of at least 12 characters.');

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
  console.info('Synthetic Astrak development data seeded. Seed account emails use example.test; credentials come only from ASTRAK_SEED_PASSWORD.');
} finally {
  await db.$disconnect();
}
