/** Fixed synthetic fixtures for an explicitly approved, isolated Phase 9 demo database. */
export const phase9Demo = {
  project: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', code: 'SYNTH-002', name: 'Synthetic Riverside Project' },
  site: { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', code: 'SYNTH-S2', name: 'Synthetic Riverside Site' },
  categories: [
    { id: '90000000-0000-4000-8000-000000000001', code: 'EARTHMOVING', name: 'Earthmoving' },
    { id: '90000000-0000-4000-8000-000000000002', code: 'TRANSPORT', name: 'Transport' },
    { id: '90000000-0000-4000-8000-000000000003', code: 'LIFTING', name: 'Lifting' },
  ],
  equipment: [
    { id: '90000000-0000-4000-8000-000000000011', equipmentCode: 'SYNTH-P9-EXC', name: 'Synthetic Excavator 2', categoryCode: 'EARTHMOVING', type: 'Excavator', ownershipType: 'OWNED', specifications: { bucketCubicMetres: 1.5 }, hours: 210, status: 'AVAILABLE', location: 'original' },
    { id: '90000000-0000-4000-8000-000000000012', equipmentCode: 'SYNTH-P9-TRK', name: 'Synthetic Dump Truck', categoryCode: 'TRANSPORT', type: 'Dump Truck', ownershipType: 'LEASED', specifications: { payloadTonnes: 18 }, hours: 170, status: 'AVAILABLE', location: 'original' },
    { id: '90000000-0000-4000-8000-000000000013', equipmentCode: 'SYNTH-P9-CRN', name: 'Synthetic Mobile Crane', categoryCode: 'LIFTING', type: 'Crane', ownershipType: 'HIRED', specifications: { capacityTonnes: 50 }, hours: 110, status: 'IN_USE', location: 'riverside' },
    { id: '90000000-0000-4000-8000-000000000014', equipmentCode: 'SYNTH-P9-LDR', name: 'Synthetic Wheel Loader', categoryCode: 'EARTHMOVING', type: 'Loader', ownershipType: 'OWNED', specifications: { bucketCubicMetres: 2 }, hours: 270, status: 'AVAILABLE', location: 'original' },
  ],
  requirements: [
    { id: '90000000-0000-4000-8000-000000000021', kind: 'pending', categoryCode: 'EARTHMOVING', type: 'Excavator', specifications: { bucketCubicMetres: 1.5 }, status: 'SUBMITTED', quantity: 1, project: 'original', from: '2027-01-15', through: '2027-01-20' },
    { id: '90000000-0000-4000-8000-000000000022', kind: 'approved', categoryCode: 'TRANSPORT', type: 'Dump Truck', specifications: { payloadTonnes: 18 }, status: 'APPROVED', quantity: 1, project: 'original', from: '2027-02-01', through: '2027-02-10' },
    { id: '90000000-0000-4000-8000-000000000023', kind: 'fulfilled', categoryCode: 'LIFTING', type: 'Crane', specifications: { capacityTonnes: 50 }, status: 'FULFILLED', quantity: 1, project: 'riverside', from: '2026-11-05', through: '2027-03-31' },
  ],
  allocations: [
    { id: '90000000-0000-4000-8000-000000000031', equipmentCode: 'SYNTH-P9-TRK', status: 'APPROVED', project: 'original', planned: '2027-02-01', release: '2027-02-10' },
    { id: '90000000-0000-4000-8000-000000000032', equipmentCode: 'SYNTH-P9-CRN', status: 'DEPLOYED', project: 'riverside', planned: '2026-11-05', release: '2027-03-31' },
  ],
  movement: { id: '90000000-0000-4000-8000-000000000041', equipmentCode: 'SYNTH-P9-CRN', allocationId: '90000000-0000-4000-8000-000000000032', dispatchedAt: '2026-11-04T08:00:00Z', receivedAt: '2026-11-05T08:00:00Z' },
} as const;

export function validatePhase9DemoData(data: typeof phase9Demo = phase9Demo): void {
  const ids = [data.project.id, data.site.id, ...data.categories.map((row) => row.id), ...data.equipment.map((row) => row.id), ...data.requirements.map((row) => row.id), ...data.allocations.map((row) => row.id), data.movement.id];
  if (new Set(ids).size !== ids.length) throw new Error('Phase 9 demo IDs must be unique.');
  const categories = new Set(data.categories.map((row) => row.code));
  const equipment = new Map<string, (typeof data.equipment)[number]>(data.equipment.map((row) => [row.equipmentCode, row]));
  if (categories.size !== data.categories.length || equipment.size !== data.equipment.length) throw new Error('Phase 9 demo category and equipment codes must be unique.');
  for (const row of data.equipment) {
    if (!categories.has(row.categoryCode) || row.hours < 0 || (row.status === 'IN_USE') !== (row.location === 'riverside')) throw new Error(`Invalid demo equipment ${row.equipmentCode}.`);
  }
  for (const row of data.requirements) {
    if (!categories.has(row.categoryCode) || row.from > row.through || row.quantity < 1) throw new Error(`Invalid demo requirement ${row.id}.`);
  }
  for (const row of data.allocations) {
    const item = equipment.get(row.equipmentCode);
    if (!item || row.planned > row.release || (row.status === 'DEPLOYED') !== (item.status === 'IN_USE') || row.project !== item.location) throw new Error(`Invalid demo allocation ${row.id}.`);
  }
  const moved = equipment.get(data.movement.equipmentCode);
  const deployed = data.allocations.find((row) => row.status === 'DEPLOYED');
  const fulfilled = data.requirements.find((row) => row.kind === 'fulfilled');
  if (!moved || !deployed || !fulfilled || moved.status !== 'IN_USE' || data.movement.allocationId !== deployed.id || data.movement.dispatchedAt >= data.movement.receivedAt || data.movement.receivedAt.slice(0, 10) !== deployed.planned || fulfilled.categoryCode !== moved.categoryCode || fulfilled.type !== moved.type || JSON.stringify(fulfilled.specifications) !== JSON.stringify(moved.specifications)) throw new Error('Invalid demo movement and fulfilled requirement relationship.');
}

export function assertPhase9DemoDatabaseUrl(rawUrl: string | undefined): void {
  let target: URL;
  try { target = new URL(rawUrl ?? ''); } catch { throw new Error('Phase 9 demo seed requires an explicit isolated local database URL.'); }
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1' || target.port !== '5433' || decodeURIComponent(target.pathname.replace(/^\/+/, '')) !== 'astrak_phase9_demo') {
    throw new Error('Phase 9 demo seed is restricted to 127.0.0.1:5433/astrak_phase9_demo.');
  }
}
