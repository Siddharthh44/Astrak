/** Bootstrap only synthetic identities and scope in the explicitly selected review database. */
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const raw = process.env.DIRECT_URL;
const url = new URL(raw ?? '');
if (url.hostname !== 'ep-bitter-rice-b3dn3my3.c-4.ap-southeast-1.aws.neon.tech' || url.pathname !== '/astrak_review' || decodeURIComponent(url.username) !== 'astrak_review_migrator' || url.searchParams.get('sslmode') !== 'require' || url.searchParams.has('host') || url.searchParams.has('hostaddr')) throw new Error('Review target guard failed.');
const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
const roles = [
  ['admin@example.test', 'Astrak Synthetic Administrator', 'ADMINISTRATOR'],
  ['director@example.test', 'Astrak Synthetic Director', 'PROJECT_DIRECTOR'],
  ['manager@example.test', 'Astrak Synthetic Project Manager', 'PROJECT_MANAGER'],
  ['supervisor@example.test', 'Astrak Synthetic Site Supervisor', 'SITE_SUPERVISOR'],
  ['engineer@example.test', 'Astrak Synthetic Maintenance Engineer', 'MAINTENANCE_ENGINEER'],
  ['management@example.test', 'Astrak Synthetic Management', 'MANAGEMENT'],
] as const;
try {
  const [identity] = await prisma.$queryRaw<Array<{ database: string }>>`SELECT current_database() AS database`;
  if (identity?.database !== 'astrak_review') throw new Error('Connected database identity mismatch.');
  const existing = await prisma.user.count();
  if (existing) throw new Error('Review bootstrap requires no existing users; existing credentials are never changed.');
  const hashes = await Promise.all(roles.map(async ([, , role]) => {
    const password = process.env[`ASTRAK_REVIEW_PASSWORD_${role}`];
    if (!password || password.length < 20) throw new Error(`A private review bootstrap password is required for ${role}.`);
    return argon2.hash(password);
  }));
  await prisma.$transaction(async (tx) => {
    const project = await tx.project.create({ data: { code: 'SYNTH-REVIEW', name: 'Synthetic Review Project', status: 'ACTIVE' } });
    const site = await tx.site.create({ data: { projectId: project.id, code: 'SYNTH-REVIEW-SITE', name: 'Synthetic Review Site', status: 'ACTIVE' } });
    for (const [index, [email, fullName, role]] of roles.entries()) {
      const user = await tx.user.create({ data: { email, fullName, role, passwordHash: hashes[index], status: 'ACTIVE' } });
      await tx.userProject.create({ data: { userId: user.id, projectId: project.id } });
      if (role === 'SITE_SUPERVISOR' || role === 'MAINTENANCE_ENGINEER') await tx.userSite.create({ data: { userId: user.id, siteId: site.id } });
    }
  });
  console.log('Created six synthetic accounts and one synthetic project/site scope.');
} finally { await prisma.$disconnect(); }
