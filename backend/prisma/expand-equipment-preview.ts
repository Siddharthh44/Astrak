import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

const demoEquipmentDataset = [
  // Excavators (6)
  { equipmentCode: 'EXC-001', name: 'Caterpillar 336 Excavator', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1850, lastMaintenanceHours: 1650 },
  { equipmentCode: 'EXC-002', name: 'Komatsu PC200-8 Excavator', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1420, lastMaintenanceHours: 1250 },
  { equipmentCode: 'EXC-003', name: 'Volvo EC300E Excavator', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 950, lastMaintenanceHours: 750 },
  { equipmentCode: 'EXC-004', name: 'Hitachi Zaxis 470LCH', currentStatus: 'MAINTENANCE', maintenanceIntervalHours: 250, latestVerifiedHours: 2100, lastMaintenanceHours: 2100 },
  { equipmentCode: 'EXC-005', name: 'JCB 220LC Hydraulic Excavator', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1120, lastMaintenanceHours: 900 },
  { equipmentCode: 'EXC-006', name: 'Liebherr R926 Compact', currentStatus: 'IDLE', maintenanceIntervalHours: 250, latestVerifiedHours: 640, lastMaintenanceHours: 500 },

  // Cranes (4)
  { equipmentCode: 'CRN-001', name: 'Liebherr LTM 1100 All Terrain Crane', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 3200, lastMaintenanceHours: 3000 },
  { equipmentCode: 'CRN-002', name: 'Tadano GR-550XL Rough Terrain', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 1840, lastMaintenanceHours: 1600 },
  { equipmentCode: 'CRN-003', name: 'Manitowoc MLC300 Crawler Crane', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 4100, lastMaintenanceHours: 3850 },
  { equipmentCode: 'CRN-004', name: 'Zoomlion ZTC800V Truck Crane', currentStatus: 'MAINTENANCE', maintenanceIntervalHours: 250, latestVerifiedHours: 1250, lastMaintenanceHours: 1000 },

  // Loaders (4)
  { equipmentCode: 'LDR-001', name: 'Caterpillar 966M Wheel Loader', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1680, lastMaintenanceHours: 1500 },
  { equipmentCode: 'LDR-002', name: 'Komatsu WA470-8 Loader', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 1100, lastMaintenanceHours: 950 },
  { equipmentCode: 'LDR-003', name: 'Volvo L120H Wheel Loader', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 890, lastMaintenanceHours: 750 },
  { equipmentCode: 'LDR-004', name: 'JCB 455ZX Wheel Loader', currentStatus: 'IDLE', maintenanceIntervalHours: 250, latestVerifiedHours: 520, lastMaintenanceHours: 400 },

  // Concrete Equipment (4)
  { equipmentCode: 'CON-001', name: 'Putzmeister BSF 38-5 Truck Pump', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 2400, lastMaintenanceHours: 2150 },
  { equipmentCode: 'CON-002', name: 'Schwing S 43 SX Concrete Pump', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 1750, lastMaintenanceHours: 1500 },
  { equipmentCode: 'CON-003', name: 'Sany SYP5018TH_C Trailer Pump', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 980, lastMaintenanceHours: 750 },
  { equipmentCode: 'CON-004', name: 'Liebherr HTM 904 Concrete Mixer Truck', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 3100, lastMaintenanceHours: 2900 },

  // Generators (4)
  { equipmentCode: 'GEN-001', name: 'Cummins C500D5 Silent Generator', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 4500, lastMaintenanceHours: 4300 },
  { equipmentCode: 'GEN-002', name: 'Caterpillar XQ300 Power Generator', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 2800, lastMaintenanceHours: 2600 },
  { equipmentCode: 'GEN-003', name: 'JCB G380QS Diesel Generator', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1650, lastMaintenanceHours: 1400 },
  { equipmentCode: 'GEN-004', name: 'Perkins 150KVA Generator Unit', currentStatus: 'IDLE', maintenanceIntervalHours: 250, latestVerifiedHours: 920, lastMaintenanceHours: 750 },

  // Dump Trucks & Rollers (6)
  { equipmentCode: 'TRK-001', name: 'Volvo A45G Articulated Hauler', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 3800, lastMaintenanceHours: 3600 },
  { equipmentCode: 'TRK-002', name: 'Caterpillar 745 Articulated Truck', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 4200, lastMaintenanceHours: 4000 },
  { equipmentCode: 'TRK-003', name: 'Komatsu HM400-5 Dump Truck', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 2100, lastMaintenanceHours: 1950 },
  { equipmentCode: 'ROL-001', name: 'Hamm HD+ 110i VV Tandem Roller', currentStatus: 'IN_USE', maintenanceIntervalHours: 250, latestVerifiedHours: 1150, lastMaintenanceHours: 950 },
  { equipmentCode: 'ROL-002', name: 'Bomag BW 219 D-5 Single Drum', currentStatus: 'AVAILABLE', maintenanceIntervalHours: 250, latestVerifiedHours: 1400, lastMaintenanceHours: 1200 },
  { equipmentCode: 'ROL-003', name: 'Caterpillar CS56B Soil Compactor', currentStatus: 'MAINTENANCE', maintenanceIntervalHours: 250, latestVerifiedHours: 1850, lastMaintenanceHours: 1850 },
];

try {
  const projects = await db.project.findMany();
  const sites = await db.site.findMany();
  const existingEquipment = await db.equipment.findMany();

  console.info('=== EQUIPMENT EXPANSION DRY-RUN PREVIEW ===');
  console.info(`Existing equipment count: ${existingEquipment.length}`);
  console.info(`Proposed new equipment records to upsert: ${demoEquipmentDataset.length}`);
  console.info(`Available projects in DB: ${projects.length}`);
  console.info(`Available sites in DB: ${sites.length}`);

  console.info('\nSample proposed records (first 5):');
  demoEquipmentDataset.slice(0, 5).forEach((eq, idx) => {
    const proj = projects[idx % projects.length];
    const site = sites.find(s => s.projectId === proj?.id) || sites[0];
    console.info(`  [${idx + 1}] Code: ${eq.equipmentCode} | Name: ${eq.name} | Status: ${eq.currentStatus} | Project: ${proj?.code} | Site: ${site?.code}`);
  });

  console.info('\n[DRY RUN SUCCESS] Preview generated successfully. Waiting for explicit user approval before writing to Neon.');
} finally {
  await db.$disconnect();
}
