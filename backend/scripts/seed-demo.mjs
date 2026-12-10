import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // 1. Update Projects to realistic demonstration names
  const projectUpdates = [
    { id: '00000002-0000-4000-8000-000000000001', code: 'PRJ-MTR-01', name: 'Metro Corridor Phase II' },
    { id: '00000002-0000-4000-8000-000000000002', code: 'PRJ-BRG-02', name: 'River Bridge Expansion' },
    { id: '00000002-0000-4000-8000-000000000003', code: 'PRJ-IND-03', name: 'Industrial Logistics Park' },
    { id: '00000002-0000-4000-8000-000000000004', code: 'PRJ-HWY-04', name: 'Highway Widening Section B' },
    { id: '00000002-0000-4000-8000-000000000005', code: 'PRJ-WTP-05', name: 'Municipal Water Treatment Plant' },
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', code: 'PRJ-PRT-06', name: 'Port Terminal Civil Works' },
  ];
  for (const p of projectUpdates) {
    await prisma.project.updateMany({ where: { id: p.id }, data: { code: p.code, name: p.name } });
  }

  // 2. Update Sites to realistic demonstration names
  const siteUpdates = [
    { id: '00000003-0000-4000-8000-000000000001', code: 'SITE-MTR-A', name: 'Metro Pier North' },
    { id: '00000003-0000-4000-8000-000000000002', code: 'SITE-BRG-A', name: 'Riverbank Pier East' },
    { id: '00000003-0000-4000-8000-000000000003', code: 'SITE-IND-A', name: 'Logistics Yard West' },
    { id: '00000003-0000-4000-8000-000000000004', code: 'SITE-HWY-A', name: 'Highway Chainage 14' },
    { id: '00000003-0000-4000-8000-000000000005', code: 'SITE-WTP-A', name: 'Treatment Basin 2' },
    { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', code: 'SITE-PRT-A', name: 'Terminal Berth 3' },
  ];
  for (const s of siteUpdates) {
    await prisma.site.updateMany({ where: { id: s.id }, data: { code: s.code, name: s.name } });
  }

  // 3. Upsert Equipment Categories
  const categories = [
    { code: 'EARTHMOVING', name: 'Earthmoving', description: 'Excavators, loaders, and dump trucks' },
    { code: 'LIFTING', name: 'Lifting & Hoisting', description: 'Mobile cranes and forklifts' },
    { code: 'COMPACTION', name: 'Compaction', description: 'Vibratory rollers and soil compactors' },
    { code: 'POWER', name: 'Power Generation & Air', description: 'Diesel generators and air compressors' },
    { code: 'CONCRETE', name: 'Concrete & Paving', description: 'Concrete mixers and batching units' },
  ];
  const catMap = {};
  for (const c of categories) {
    const existing = await prisma.equipmentCategory.findUnique({ where: { code: c.code } });
    const row = existing ?? (await prisma.equipmentCategory.create({ data: c }));
    catMap[c.code] = row.id;
  }

  // 4. Update all 10 Equipment records to realistic demonstration assets
  const eqUpdates = [
    { matchCode: 'SYN-EQ-001', code: 'EQ-EXC-001', name: 'Hydraulic Crawler Excavator', type: 'Excavator', manufacturer: 'Komatsu', model: 'PC210LC-10', cat: 'EARTHMOVING', lastMaint: 0, hrs: 120 },
    { matchCode: 'SYN-EQ-002', code: 'EQ-WHL-001', name: 'Wheel Loader', type: 'Loader', manufacturer: 'Caterpillar', model: '950GC', cat: 'EARTHMOVING', lastMaint: 250, hrs: 480 },
    { matchCode: 'SYN-EQ-003', code: 'EQ-CRN-001', name: 'Mobile Hydraulic Crane', type: 'Crane', manufacturer: 'Liebherr', model: 'LTM 1050-3.1', cat: 'LIFTING', lastMaint: 500, hrs: 760 },
    { matchCode: 'SYN-EQ-004', code: 'EQ-RLR-001', name: 'Vibratory Soil Compactor', type: 'Compactor', manufacturer: 'BOMAG', model: 'BW 211 D-5', cat: 'COMPACTION', lastMaint: 750, hrs: 1010 },
    { matchCode: 'SYN-EQ-005', code: 'EQ-GEN-001', name: '125 kVA Diesel Generator', type: 'Generator', manufacturer: 'Cummins', model: 'C125D5', cat: 'POWER', lastMaint: 250, hrs: 325 },
    { matchCode: 'SYN-SCHEDULE-6e25fe2c', code: 'EQ-DMP-001', name: 'Articulated Dump Truck', type: 'Dump Truck', manufacturer: 'Volvo', model: 'A30G', cat: 'EARTHMOVING', lastMaint: 250, hrs: 433 },
    { matchCode: 'SYN-NOTIFY-bdd1873e', code: 'EQ-BHL-001', name: 'Backhoe Loader', type: 'Backhoe', manufacturer: 'JCB', model: '3DX Super', cat: 'EARTHMOVING', lastMaint: 0, hrs: 270 },
    { matchCode: 'SYNTH-EQ-001', code: 'EQ-CPR-001', name: 'Portable Air Compressor', type: 'Compressor', manufacturer: 'Atlas Copco', model: 'XAS 185', cat: 'POWER', lastMaint: 1500, hrs: 1847 },
    { matchCode: 'SYN-LIFECYCLE-c53eaf27', code: 'EQ-CMX-001', name: 'Concrete Mixer', type: 'Mixer', manufacturer: 'Schwing Stetter', model: 'AM 6 SH', cat: 'CONCRETE', lastMaint: 0, hrs: 110 },
    { matchCode: 'SYN-VERIFY-001', code: 'EQ-FLT-001', name: 'Forklift', type: 'Forklift', manufacturer: 'Toyota', model: '8FD30', cat: 'LIFTING', lastMaint: 0, hrs: 95 },
  ];

  for (const e of eqUpdates) {
    await prisma.equipment.updateMany({
      where: { equipmentCode: { in: [e.matchCode, e.code] } },
      data: {
        equipmentCode: e.code,
        name: e.name,
        type: e.type,
        manufacturer: e.manufacturer,
        make: e.manufacturer,
        model: e.model,
        categoryId: catMap[e.cat],
        lastMaintenanceHours: e.lastMaint,
        latestVerifiedHours: e.hrs,
        maintenanceIntervalHours: 250,
      },
    });
  }

  console.log('Demo cleanup & equipment/project/site/category seeding complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
