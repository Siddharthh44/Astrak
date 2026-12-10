import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production') throw new Error('Synthetic QA provisioning is disabled in production.');
const seedPassword = process.env.ASTRAK_SEED_PASSWORD;
if (!seedPassword || seedPassword.length < 12) throw new Error('Set ASTRAK_SEED_PASSWORD to a synthetic development password of at least 12 characters.');

const db = new PrismaClient();
const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const qaAccounts = [
  ['qa-director@example.test', 'Astrak QA Director', 'PROJECT_DIRECTOR'],
  ['qa-manager@example.test', 'Astrak QA Manager', 'PROJECT_MANAGER'],
  ['qa-supervisor@example.test', 'Astrak QA Supervisor', 'SITE_SUPERVISOR'],
  ['qa-engineer@example.test', 'Astrak QA Engineer', 'MAINTENANCE_ENGINEER'],
] as const;

try {
  const project = await db.project.findUnique({ where: { id: projectId } });
  const site = await db.site.findUnique({ where: { id: siteId } });
  if (!project || !site) {
    throw new Error('Synthetic project SYNTH-001 or site SYNTH-S1 not found. Aborting QA provisioning.');
  }

  const passwordHash = await argon2.hash(seedPassword);
  const createdOrUpdated: string[] = [];

  for (const [email, fullName, role] of qaAccounts) {
    const user = await db.user.upsert({
      where: { email },
      update: { passwordHash, status: 'ACTIVE', role, fullName },
      create: { email, fullName, passwordHash, role, status: 'ACTIVE' },
    });
    createdOrUpdated.push(`${email} (${role})`);

    await db.userProject.upsert({
      where: { userId_projectId: { userId: user.id, projectId } },
      update: {},
      create: { userId: user.id, projectId },
    });

    if (role === 'SITE_SUPERVISOR' || role === 'MAINTENANCE_ENGINEER') {
      await db.userSite.upsert({
        where: { userId_siteId: { userId: user.id, siteId } },
        update: {},
        create: { userId: user.id, siteId },
      });
    }
  }

  console.info('Successfully provisioned QA accounts:', createdOrUpdated);
} finally {
  await db.$disconnect();
}
