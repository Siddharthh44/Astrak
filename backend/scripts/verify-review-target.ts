import { connectReview, migrationEvidence, review } from './review-target.js';

const connection = await connectReview(process.argv.includes('--migration') ? 'migrator' : 'runtime');
try {
  const migrations = await migrationEvidence(connection.db);
  console.log(JSON.stringify({ project: review.project, branch: review.branch, endpoint: review.endpoint, ...connection.identity, migrations }, null, 2));
  const acceptable = ['verified', 'verified by schema replay', ...(process.argv.includes('--migration') ? ['pending'] : [])];
  if (migrations.some(migration => !acceptable.includes(migration.result))) process.exitCode = 1;
} finally { await connection.db.$disconnect(); }
