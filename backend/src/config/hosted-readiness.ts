/**
 * Hosting is intentionally blocked until real shared infrastructure adapters
 * and their authorization/integration tests are implemented. Environment
 * flags alone cannot assert that these controls exist.
 */
export function assertHostedInfrastructureReady(): never {
  throw new Error('Vercel startup blocked: distributed rate limits, private durable storage, and safe direct upload/download adapters are not implemented. See docs/learning/04-DEPLOYMENT_ARCHITECTURE.md.');
}
