import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const audit = new URL('../../docs/audit/', import.meta.url);
const matrixUrl = new URL('FRONTEND_INTERACTION_MATRIX.md', audit);
const ledgerUrl = new URL('FRONTEND_REMAINING_LEDGER.json', audit);
const matrix = await readFile(matrixUrl, 'utf8');
const [intro, afterInventory] = matrix.split('## JSX control inventory with individual verification');
const [inventory, afterDetails] = afterInventory.split('## Executed and partially executed controls');
const [details, appendix] = afterDetails.split('## Nested tab declarations');
const parse = (line) => line.trim().slice(1, -1).split('|').map((cell) => cell.trim());
const inventoryRows = new Map(inventory.split('\n').filter((line) => /^\| UI-\d{3} \|/.test(line)).map((line) => {
  const row = parse(line);
  assert.equal(row.length, 8, row[0]);
  return [row[0], row];
}));
const recordedDetails = new Map(details.split('\n').filter((line) => /^\| UI-\d{3} \|/.test(line)).map((line) => {
  const row = parse(line);
  return [row[0], row];
}));
const unresolved = new Set(['FAILED', 'NOT_TESTED']);
const existing = await readFile(ledgerUrl, 'utf8').then(JSON.parse).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
});
const controls = existing?.controls ?? [];
const known = new Set(controls.map(({ uiId }) => uiId));
for (const row of inventoryRows.values()) {
  if (known.has(row[0]) || !unresolved.has(row[6])) continue;
  const [uiId, usageContext, source, controlType, label, binding, finalClassification] = row;
  const evidence = recordedDetails.get(uiId);
  controls.push({
    uiId, sourceComponent: source.match(/^\[([^\]]+)\]/)?.[1] ?? source,
    usageContext, controlType, label: evidence?.[1] ?? label,
    role: evidence?.[2] ?? null, requiredResourceState: evidence?.[3] ?? null, requiredFixture: null,
    expectedBehavior: evidence?.[5] ?? binding, executedTest: evidence?.[10] ?? null,
    observedResult: evidence?.[6] ?? null, apiEvidence: evidence?.[7] ?? null,
    databaseEvidence: evidence?.[8] ?? null, synchronizationEvidence: evidence?.[9] ?? null,
    deploymentRevision: evidence?.[4] ?? null, finalClassification,
  });
}

const evidencePath = process.argv[2];
if (evidencePath) {
  const evidence = JSON.parse(await readFile(evidencePath, 'utf8'));
  for (const result of evidence) {
    const control = controls.find(({ uiId }) => uiId === result.uiId);
    assert.ok(control && unresolved.has(control.finalClassification), `Control is missing or already accepted: ${result.uiId}`);
    for (const key of ['role', 'requiredResourceState', 'requiredFixture', 'expectedBehavior', 'executedTest', 'observedResult', 'deploymentRevision']) {
      assert.ok(result[key], `${result.uiId} needs ${key}`);
    }
    assert.ok(['PASS_BROWSER', 'EXPECTED_PERMISSION_RESTRICTION', 'EXPECTED_STATE_RESTRICTION', 'FAILED', 'NOT_TESTED'].includes(result.finalClassification));
    Object.assign(control, result);
  }
}

const tally = {};
for (const [id, row] of inventoryRows) {
  const item = controls.find(({ uiId }) => uiId === id);
  if (item?.executedTest && item.requiredFixture) {
    row[6] = item.finalClassification;
    row[7] = '[Execution details](#executed-and-partially-executed-controls)';
    recordedDetails.set(id, [
      id, item.label, item.role, `${item.requiredResourceState}. Fixture: ${item.requiredFixture}`, item.deploymentRevision,
      item.expectedBehavior, item.observedResult, item.apiEvidence, item.databaseEvidence, item.synchronizationEvidence, item.executedTest,
    ]);
  }
  tally[row[6]] = (tally[row[6]] ?? 0) + 1;
}
const remaining = controls.filter((item) => unresolved.has(item.finalClassification)).length;
const originalQueue = existing?.originalQueue ?? controls.length;
const summarize = { declarations: inventoryRows.size, originalQueue, addedToQueue: controls.length - originalQueue, remaining, acceptedFromQueue: controls.length - remaining, classifications: tally };
await writeFile(ledgerUrl, JSON.stringify({ ...summarize, controls }, null, 2) + '\n');
if (evidencePath) {
  const table = (rows) => [...rows.values()]
    .map((row) => '| ' + row.map((cell) => (cell ?? '—').replaceAll('|', '&#124;').replaceAll(/\r?\n/g, ' ')).join(' | ') + ' |')
    .join('\n') + '\n\n';
  const heading = intro.replace(/^- ([A-Z_]+): \d+$/gm, (_, name) => `- ${name}: ${tally[name] ?? 0}`);
  await writeFile(matrixUrl, heading + '## JSX control inventory with individual verification' + inventory.split(/\| UI-\d{3} \|/)[0] + table(inventoryRows)
    + '## Executed and partially executed controls' + details.split(/\| UI-\d{3} \|/)[0] + table(new Map([...recordedDetails].sort()))
    + '## Nested tab declarations' + appendix);
}
console.log(JSON.stringify(summarize));
