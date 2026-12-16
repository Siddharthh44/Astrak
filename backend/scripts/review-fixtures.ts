import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { HumanRole, PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { businessDate } from '../src/maintenance/schedule.js';

export const compactDemo = process.argv.includes('--compact');
export const namespace = compactDemo ? 'Astrak academic demonstration 2026' : 'Astrak infrastructure demonstration v1';
const identifier = (key: string) => {
  const hash = createHash('sha256').update(`${namespace}:${key}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

const cities = [
  ['BLM', 'Bengaluru Metro Infrastructure Development', 'Bengaluru, Karnataka', 'Hebbal Viaduct', 'Yelahanka Station Box'],
  ['MCI', 'Mumbai Coastal Infrastructure Package', 'Mumbai, Maharashtra', 'Worli Approach Ramp', 'Haji Ali Reclamation Yard'],
  ['CCT', 'Chennai Commercial Tower Development', 'Chennai, Tamil Nadu', 'Guindy Tower A', 'Guindy Podium and Basement'],
  ['HLP', 'Hyderabad Industrial Logistics Park', 'Hyderabad, Telangana', 'Shamshabad Warehouse Precinct', 'Airport Link Grade Separator'],
  ['PHE', 'Pune Highway Expansion Project', 'Pune, Maharashtra', 'Khed Interchange', 'Chakan Pavement and Drainage'],
  ['VPI', 'Visakhapatnam Port Infrastructure Development', 'Visakhapatnam, Andhra Pradesh', 'Outer Harbour Berth', 'Gajuwaka Stacking Yard'],
] as const;

const fleet = [
  ['EXC', 'Tracked excavator', 'Caterpillar', '320', 'bucketM3', 1.2],
  ['BHL', 'Backhoe loader', 'JCB', '3DX', 'loaderBucketM3', 1.0],
  ['TCR', 'Tower crane', 'Liebherr', '125 EC-B 6', 'ratedTonnes', 6],
  ['MCR', 'Mobile crane', 'SANY', 'STC500', 'ratedTonnes', 50],
  ['WLD', 'Wheel loader', 'Volvo CE', 'L120H', 'bucketM3', 3.4],
  ['BDZ', 'Crawler dozer', 'Komatsu', 'D65EX-18', 'powerKw', 162],
  ['MGR', 'Motor grader', 'Caterpillar', '140 GC', 'bladeM', 3.7],
  ['VCR', 'Vibratory compactor', 'JCB', 'VM115', 'operatingMassTonnes', 11],
  ['CPM', 'Truck-mounted concrete pump', 'Putzmeister', 'BSF 36-4', 'boomReachM', 36],
  ['FLT', 'Counterbalance forklift', 'Toyota', '8FG25', 'ratedTonnes', 2.5],
] as const;

export const projects = (compactDemo ? cities.slice(0, 3) : cities).map(([code, name, location, first, second]) => ({
  project: { id: identifier(code), code: compactDemo ? `DEMO-${code}` : `PRJ-${code}-RV`, name: compactDemo ? `Demo · ${name}` : name, location, status: 'ACTIVE' as const, description: `${namespace}. Fictional project for review.` },
  sites: [first, second].map((name, index) => ({ id: identifier(`${code}/site/${index}`), projectId: identifier(code), code: `SITE-${code}-${index + 1}${compactDemo ? 'D' : 'R'}`, name, location, status: 'ACTIVE' as const })),
}));

const activeFleet = compactDemo ? fleet.slice(0, 6) : fleet;
export const categories = activeFleet.map(([code, name]) => ({ id: identifier(code), code: `${compactDemo ? 'DEMO' : 'FLEET'}-${code}`, name, description: namespace }));

function account(key: string, fullName: string, role: HumanRole, projectIndexes: number[], siteScoped = false) {
  return { key, id: identifier(key), fullName, role, email: `${compactDemo ? key.replace(/^review-/, 'demo-') : key}@astrak.example.test`, projectIndexes, siteScoped };
}
const primaryProjects = [0, 1, 2];
const allProjects = projects.map((_, index) => index);
export const admins = [account('review-admin', 'Ananya Kulkarni', 'ADMINISTRATOR', []), account('review-admin-2', 'Rohan Iyer', 'ADMINISTRATOR', [])];
export const directors = [account('review-director', 'Vikram Rao', 'PROJECT_DIRECTOR', primaryProjects), account('review-director-2', 'Meera Srinivasan', 'PROJECT_DIRECTOR', [3, 4, 5])];
export const managers = ['Karan Menon', 'Neha Deshpande', 'Arjun Subramanian', 'Sana Reddy', 'Rahul Patil', 'Aditi Naidu'].map((name, index) => account(`review-manager${index ? `-${index + 1}` : ''}`, name, 'PROJECT_MANAGER', compactDemo ? allProjects : [index]));
export const supervisors = ['Kavya Shetty', 'Sameer Joshi', 'Divya Krishnan', 'Irfan Khan', 'Pooja Bhosale', 'Naveen Varma'].map((name, index) => account(`review-supervisor${index ? `-${index + 1}` : ''}`, name, 'SITE_SUPERVISOR', compactDemo ? allProjects : [index], true));
export const engineers = [account('review-engineer', 'Aditya Prasad', 'MAINTENANCE_ENGINEER', primaryProjects), account('review-engineer-2', 'Priya Nair', 'MAINTENANCE_ENGINEER', [3, 4, 5]), account('review-engineer-3', 'Nikhil Dutta', 'MAINTENANCE_ENGINEER', allProjects)];
export const management = account('review-management', 'Ishita Sen', 'MANAGEMENT', allProjects);
export const accounts = compactDemo
  ? [admins[0], directors[0], managers[0], supervisors[0], engineers[0], engineers[2], management]
  : [...admins, ...directors, ...managers, ...supervisors, ...engineers, management];
export const managerFor = (projectIndex: number) => managers[compactDemo ? 0 : projectIndex];
export const supervisorFor = (projectIndex: number) => supervisors[compactDemo ? 0 : projectIndex];
export const historicalReadingsPerAsset = compactDemo ? 3 : 10;
export type DemoAccount = typeof accounts[number];

export function dateFrom(anchor: string, dayOffset: number, hour = 0) {
  const date = new Date(`${anchor}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayOffset);
  date.setUTCHours(hour);
  return date;
}

export const equipment = projects.flatMap(({ project, sites }, projectIndex) => Array.from({ length: 10 }, (_, slot) => {
  const index = projectIndex * 10 + slot;
  const categoryIndex = (projectIndex * 3 + Math.floor(slot / 2)) % activeFleet.length;
  const [code, type, manufacturer, model, unit, capacity] = activeFleet[categoryIndex];
  const equipmentCode = `${compactDemo ? 'DEMO-EQ' : 'EQ'}-${code}-${index + 101}`;
  const baseline = 900 + index * 67;
  const workingHours = [217, 250, 291, 94, 222, 338, 151, 78, 235, 104][slot];
  return { project, site: sites[Math.floor(slot / 2) % 2], projectIndex, index, slot, baseline, workingHours, data: {
    id: identifier(equipmentCode), equipmentCode, name: `${manufacturer} ${model} ${type.toLowerCase()}`,
    type, categoryId: categories[categoryIndex].id, manufacturer, make: manufacturer, model,
    serialNumber: `${compactDemo ? 'ASDEMO' : 'ASRV'}-${code}-${9401 + index * 17}`, assetTag: `CIV-${compactDemo ? 'DEMO' : 'RV'}-${index + 2401}`,
    ownershipType: index % 4 === 0 ? 'HIRED' : 'OWNED', capacity: { [unit]: capacity },
    specifications: { [unit]: capacity }, currentProjectId: project.id, currentSiteId: null,
    currentStatus: slot === 9 && !compactDemo ? 'IDLE' : 'AVAILABLE', latestVerifiedHours: baseline + workingHours,
    lastMaintenanceHours: baseline, maintenanceIntervalHours: 250, responsibleDepartment: 'Plant and Machinery', remarks: namespace,
  } };
}));

export function inspectionDocument(asset: typeof equipment[number]) {
  const fileName = `Astrak-Review-${asset.data.equipmentCode}-Inspection.csv`;
  const content = ['Record class,Asset,Inspection item,Recorded observation',
    `Synthetic demonstration,${asset.data.equipmentCode},Asset plate,${asset.data.manufacturer} ${asset.data.model}`,
    `Synthetic demonstration,${asset.data.equipmentCode},Service register,Illustrative accumulated hours ${asset.baseline + asset.workingHours}`,
    `Synthetic demonstration,${asset.data.equipmentCode},Handover checklist,Compare the signed plant register with the meter display before dispatch`,
    `Synthetic demonstration,${asset.data.equipmentCode},Document scope,Fictional inspection checklist for ${asset.site.name}`].join('\r\n');
  return { fileName, content };
}

export async function demoCredentials(create = false): Promise<{ anchor: string; passwords: Record<string, string> }> {
  const directory = resolve('tmp');
  const path = resolve(directory, compactDemo ? 'astrak-demo-credentials.local.json' : 'astrak-review-credentials.local.json');
  try { return JSON.parse(await readFile(path, 'utf8')); } catch (error) {
    if (!create || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const data = { anchor: businessDate(), passwords: Object.fromEntries(accounts.map(user => [user.email, randomBytes(30).toString('base64url')])) };
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
  return data;
}

/** Import a coherent synthetic meter ledger. Historical rows carry generated dates, real scope, and no fabricated audit events. */
export async function provisionFoundation(db: PrismaClient, anchor: string, passwords: Record<string, string>) {
  const root = await db.project.findUnique({ where: { id: projects[0].project.id } });
  if (root) {
    const [users, assets] = await Promise.all([db.user.count({ where: { id: { in: accounts.map(row => row.id) } } }), db.equipment.count({ where: { id: { in: equipment.map(row => row.data.id) } } })]);
    if (users !== accounts.length || assets !== equipment.length) throw new Error('Existing review foundation is incomplete. Restore or repair before reseeding.');
    return;
  }
  const users = await Promise.all(accounts.map(async ({ id, email, fullName, role }) => ({
    id, email, fullName, role, status: 'ACTIVE' as const, passwordHash: await argon2.hash(passwords[email], { type: argon2.argon2id }),
  })));
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1889074311, 15502)`;
    if (await tx.project.findUnique({ where: { id: projects[0].project.id } })) return;
    await tx.user.createMany({ data: users });
    await tx.project.createMany({ data: projects.map(({ project }, index) => ({ ...project, startDate: dateFrom(anchor, -260 + index * 9), expectedEndDate: dateFrom(anchor, 420 + index * 35) })) });
    await tx.site.createMany({ data: projects.flatMap(({ sites }) => sites) });
    await tx.userProject.createMany({ data: accounts.flatMap(user => user.projectIndexes.map(index => ({ userId: user.id, projectId: projects[index].project.id }))) });
    await tx.userSite.createMany({ data: accounts.filter(user => user.siteScoped).flatMap(user => user.projectIndexes.flatMap(index => projects[index].sites.map(site => ({ userId: user.id, siteId: site.id })))) });
    await tx.equipmentCategory.createMany({ data: categories });
    await tx.equipment.createMany({ data: equipment.map(({ data, index }) => ({ ...data, acquiredOn: dateFrom(anchor, -450 - index * 29) })) });
    await tx.maintenanceSchedule.createMany({ data: equipment.map(({ data }) => ({ id: identifier(`schedule/${data.id}`), equipmentId: data.id, intervalHours: 250, upcomingHours: 50, effectiveFrom: dateFrom(anchor, -160), configuredById: admins[0].id })) });
    await tx.hourReading.createMany({ data: equipment.flatMap(({ data, project, site, baseline, workingHours, index, projectIndex }) => {
      let previous = baseline;
      return Array.from({ length: historicalReadingsPerAsset }, (_, reading) => {
        const jitter = reading === historicalReadingsPerAsset - 1 ? 0 : ((index * 13 + reading * 5) % 7) - 3;
        const hours = baseline + Math.round(workingHours * ((reading + 1) / historicalReadingsPerAsset)) + jitter;
        const recent = reading >= 7;
        const readAt = dateFrom(anchor, compactDemo ? -24 + reading * 9 : recent ? -24 + (reading - 7) * 9 : -145 + reading * 17 + index % 3, 11);
        const previousAcceptedHours = previous;
        previous = hours;
        return { id: identifier(`hour/${index}/${reading}`), equipmentId: data.id, readAt, previousAcceptedHours, submittedHours: hours,
          deltaHours: hours - previousAcceptedHours, projectId: project.id, siteId: site.id,
          submittedById: supervisorFor(projectIndex).id, verifiedById: engineers[projectIndex < 3 ? 0 : 1].id,
          status: 'VERIFIED' as const, source: 'IMPORTED' as const, idempotencyKey: `review-v1-ledger-${index}-${reading}`,
          remarks: `${namespace}. Historical shift-register meter sample.`, createdAt: new Date(readAt.getTime() + 3_600_000) };
      });
    }) });
  }, { timeout: 60_000 });
}
