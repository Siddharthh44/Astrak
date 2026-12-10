import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({ select: { id: true, role: true, email: true } });
  const pm = users.find((u) => u.role === 'PROJECT_MANAGER') ?? users[0];
  const director = users.find((u) => u.role === 'PROJECT_DIRECTOR') ?? users[0];
  const coordinator = users.find((u) => u.role === 'EQUIPMENT_COORDINATOR') ?? users[0];

  const projects = await prisma.project.findMany({ orderBy: { code: 'asc' } });
  const sites = await prisma.site.findMany({ orderBy: { code: 'asc' } });
  const categories = await prisma.equipmentCategory.findMany({ orderBy: { code: 'asc' } });
  const equipment = await prisma.equipment.findMany({ orderBy: { equipmentCode: 'asc' } });
  const allocations = await prisma.allocation.findMany({ take: 6 });

  if (!pm || !projects.length || !sites.length || !equipment.length) {
    console.log('Missing base records; skipping workflow seed.');
    return;
  }

  // 1. Seed Requirements if empty
  const reqCount = await prisma.requirement.count();
  if (reqCount === 0) {
    const now = new Date();
    const dayOffset = (d) => new Date(now.getTime() + d * 86400000);
    const reqData = [
      {
        projectId: projects[0].id,
        siteId: sites[0].id,
        categoryId: categories[0]?.id ?? null,
        equipmentType: 'Hydraulic Crawler Excavator',
        quantity: 1,
        requiredFrom: dayOffset(3),
        requiredThrough: dayOffset(45),
        expectedDurationDays: 42,
        priority: 'HIGH',
        justification: 'Foundation excavation for Metro Pier North',
        status: 'SUBMITTED',
        requestedById: pm.id,
        submittedAt: dayOffset(-1),
      },
      {
        projectId: projects[1 % projects.length].id,
        siteId: sites[1 % sites.length].id,
        categoryId: categories[1]?.id ?? null,
        equipmentType: 'Mobile Hydraulic Crane',
        quantity: 1,
        requiredFrom: dayOffset(5),
        requiredThrough: dayOffset(30),
        expectedDurationDays: 25,
        priority: 'URGENT',
        justification: 'Girder hoisting at Riverbank Pier East',
        status: 'UNDER_REVIEW',
        requestedById: pm.id,
        submittedAt: dayOffset(-2),
      },
      {
        projectId: projects[2 % projects.length].id,
        siteId: sites[2 % sites.length].id,
        categoryId: categories[0]?.id ?? null,
        equipmentType: 'Wheel Loader',
        quantity: 1,
        requiredFrom: dayOffset(-10),
        requiredThrough: dayOffset(20),
        expectedDurationDays: 30,
        priority: 'NORMAL',
        justification: 'Aggregate handling at Logistics Yard West',
        status: 'APPROVED',
        requestedById: pm.id,
        submittedAt: dayOffset(-12),
        reviewedById: director.id,
        reviewedAt: dayOffset(-11),
        decisionReason: 'Approved based on yard availability.',
      },
      {
        projectId: projects[3 % projects.length].id,
        siteId: sites[3 % sites.length].id,
        categoryId: categories[2]?.id ?? null,
        equipmentType: 'Vibratory Soil Compactor',
        quantity: 1,
        requiredFrom: dayOffset(-20),
        requiredThrough: dayOffset(10),
        expectedDurationDays: 30,
        priority: 'NORMAL',
        justification: 'Sub-base compaction at Highway Chainage 14',
        status: 'FULFILLED',
        requestedById: pm.id,
        submittedAt: dayOffset(-22),
        reviewedById: director.id,
        reviewedAt: dayOffset(-21),
        decisionReason: 'Approved and allocated.',
      },
      {
        projectId: projects[4 % projects.length].id,
        siteId: sites[4 % sites.length].id,
        categoryId: categories[3]?.id ?? null,
        equipmentType: '125 kVA Diesel Generator',
        quantity: 1,
        requiredFrom: dayOffset(7),
        requiredThrough: dayOffset(60),
        expectedDurationDays: 53,
        priority: 'LOW',
        justification: 'Backup power for Treatment Basin 2 dewatering pumps',
        status: 'DRAFT',
        requestedById: pm.id,
      },
      {
        projectId: projects[5 % projects.length].id,
        siteId: sites[5 % sites.length].id,
        categoryId: categories[4]?.id ?? null,
        equipmentType: 'Concrete Mixer',
        quantity: 2,
        requiredFrom: dayOffset(-5),
        requiredThrough: dayOffset(15),
        expectedDurationDays: 20,
        priority: 'NORMAL',
        justification: 'Berth 3 apron concreting',
        status: 'REJECTED',
        requestedById: pm.id,
        submittedAt: dayOffset(-7),
        reviewedById: director.id,
        reviewedAt: dayOffset(-6),
        decisionReason: 'Deferred to next quarter schedule.',
      },
    ];
    for (const r of reqData) {
      const { submittedAt: _s, reviewedById: _rb, reviewedAt: _ra, decisionReason: _dr, ...rest } = r;
      await prisma.requirement.create({ data: { specifications: {}, ...rest } });
    }
    console.log('Seeded 6 requirements.');
  }

  // 2. Seed Movements if empty
  const movCount = await prisma.movement.count();
  if (movCount === 0) {
    const now = new Date();
    const dayOffset = (d) => new Date(now.getTime() + d * 86400000);
    const movementTypes = ['DISPATCH', 'DEPLOYMENT', 'TRANSFER', 'RELEASE', 'DISPATCH', 'DEPLOYMENT'];
    for (let i = 0; i < Math.min(6, equipment.length); i++) {
      const eq = equipment[i];
      const fromSite = sites[i % sites.length];
      const toSite = sites[(i + 1) % sites.length];
      const fromProj = projects[i % projects.length];
      const toProj = projects[(i + 1) % projects.length];
      await prisma.movement.create({
        data: {
          equipment: { connect: { id: eq.id } },
          ...(allocations[i]?.id ? { allocation: { connect: { id: allocations[i].id } } } : {}),
          status: 'RECEIVED',
          fromLocation: { projectId: fromProj.id, projectName: fromProj.name, siteId: fromSite.id, siteName: fromSite.name },
          toLocation: { projectId: toProj.id, projectName: toProj.name, siteId: toSite.id, siteName: toSite.name },
          movementAt: dayOffset(-10 + i * 2),
          approvedBy: { connect: { id: coordinator.id } },
          requestedBy: { connect: { id: pm.id } },
          reason: `Operational ${movementTypes[i].toLowerCase()} for ${toProj.name}`,
          notes: `${movementTypes[i]} of ${eq.equipmentCode} (${eq.name}) to ${toSite.name}`,
        },
      });
    }
    console.log('Seeded 6 movements.');
  }

  console.log('Workflow seeding complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
