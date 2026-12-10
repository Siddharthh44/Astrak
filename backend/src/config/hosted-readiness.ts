/** Serverless deployments must never use ephemeral local private storage. */
export function assertHostedInfrastructureReady(): void {
  if (process.env.ASTRAK_ATTACHMENT_QUARANTINE_DIR || process.env.ASTRAK_REPORT_EXPORT_DIR) {
    throw new Error('Local file storage is unavailable in serverless hosting.');
  }
}
