// Configuration validation only. The following Prisma command is deliberately separate from builds.
const raw = process.env.DIRECT_URL;
let url;
try { url = new URL(raw ?? ''); } catch { throw new Error('DIRECT_URL is required for hosted migrations.'); }
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname === '/' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.includes('-pooler.') || url.searchParams.has('host') || url.searchParams.has('hostaddr') || !['require','verify-ca','verify-full'].includes(url.searchParams.get('sslmode') ?? '')) {
  throw new Error('Hosted migrations require a non-loopback, direct PostgreSQL URL with explicit TLS.');
}
