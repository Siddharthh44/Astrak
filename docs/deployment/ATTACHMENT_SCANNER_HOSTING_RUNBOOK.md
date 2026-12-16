# Attachment scanner hosting runbook

The scanner entry point is `backend/scripts/run-attachment-scanner.ts`. It claims one quarantined attachment, verifies its byte count and SHA-256, scans it with ClamAV, and records a verdict and audit event in one bounded transaction. A timeout, digest mismatch, storage failure, stale signature database, or ClamAV error leaves the file quarantined. The loop retries without making the file downloadable.

## Image and service configuration

Build `backend/Dockerfile.attachment-scanner` with `backend` as the build context. `backend/attachment-scanner.compose.yaml` provides one persistent Linux service with restart-on-failure, a 45-second graceful stop window, a read-only root filesystem, no Linux capabilities, a 1 GiB memory limit, a 1.5 CPU limit, a 128-process limit, and persistent signature storage. Configure the host to send `SIGTERM` before its shutdown deadline. `tini` forwards termination to Node, whose abort signal stops the worker and releases its transaction. Container health checks require both the scanner process and a readable ClamAV signature database.

The container updates signatures with a foreground `freshclam` process every four hours. Its entry point forwards termination to both children and waits for them. The worker rejects a signature database older than two days. Keep the ClamAV database on persistent, encrypted storage if the host replaces container disks. Allow outbound HTTPS to the configured private Blob endpoint and PostgreSQL endpoint plus ClamAV signature mirrors. Do not expose a listener or mount the Docker socket.

Set these values in the host's secret manager and inject them only into the worker process:

| Variable | Configuration |
| --- | --- |
| `ASTRAK_SCAN_DATABASE_URL` | TLS connection for the dedicated `astrak_review_scanner` identity on the approved `astrak_review` Neon branch. Use `sslmode=verify-full` when the host supports it. |
| `ASTRAK_SCAN_BLOB_TOKEN` | Private Blob token for the isolated review store. The worker code only reads quarantined `attachments/<UUID>` objects, but Blob token permissions may also allow writes or deletion. Keep the store dedicated to review and expose this token only to the scanner process. |
| `ASTRAK_CLAMSCAN` | `/usr/bin/clamscan` in the supplied image. |
| `ASTRAK_CLAM_DATABASE_DIR` | `/var/lib/clamav` in the supplied image. |

Do not set the local test-only quarantine directory in hosted configuration. The worker validates the database hostname, database, role, Neon project and branch at startup. It exits if those values do not match the approved review target.

## Database identity preparation

Create or rotate the dedicated login through the approved review environment's secret-management workflow. Do not put its password in SQL history, this repository, deployment logs, or chat. Grant no schema ownership, DDL, migration, or general application-table permissions. The following is a draft privilege boundary for review by the database owner. It is not applied by this runbook:

```sql
GRANT CONNECT ON DATABASE astrak_review TO astrak_review_scanner;
GRANT USAGE ON SCHEMA public TO astrak_review_scanner;
GRANT SELECT (id, storage_key, sha256, size_bytes, scan_status, deleted_at, created_at),
      UPDATE (scan_status)
  ON TABLE public.attachments TO astrak_review_scanner;
GRANT SELECT ON TABLE public.audit_events TO astrak_review_scanner;
GRANT INSERT (id, actor_type, action, resource_type, resource_id, occurred_at,
              before, after, reason, outcome, request_id, metadata)
  ON TABLE public.audit_events TO astrak_review_scanner;
```

Before granting access, run the worker's integration suite against a disposable database using this exact role and these exact privileges. Prisma may require additional returned columns for `UPDATE` or `INSERT`. If its generated statements do, narrow the worker's database operation with reviewed database functions before expanding privileges. Do not grant table-wide `UPDATE`, audit `UPDATE` or `DELETE`, access to migrations, or an administrator role to make the integration pass. The approved Neon review identity and scanner role are not currently available to this workspace, so these privileges have not been granted or tested remotely.

## Startup, health, and logs

1. Build the image from the reviewed branch and scan the image for vulnerable packages in the host's normal release process.
2. Provision the dedicated database identity and private Blob read credential in the isolated review environment. Confirm their target identifiers without printing secret values.
3. Start the container with restart-on-failure enabled. `freshclam` initializes and updates its local signature database. Scans remain quarantined while signatures are missing or too old.
4. Confirm the health check passes and that the process reports sanitized JSON lines with an event, bounded verdict or error category, retry flag and timestamp. Logs must not include Blob URLs, database URLs, credentials, attachment identifiers, file bytes, names or user-supplied content.
5. Upload a disposable attachment using the supported review application. Confirm it first remains quarantined, then changes to `CLEAN` only after an actual scanner verdict, and download only after the supported application permits it. Also verify an EICAR fixture remains rejected and unavailable.
6. Stop the process with `SIGTERM`. Confirm its transaction closes, restart policy starts it again, and the worker resumes remaining quarantined items.

The loopback PostgreSQL and local ClamAV integration establish worker behavior only. No continuous hosted scanner, remote role grant, private Blob identity, or hosted attachment scan has been established by this runbook.
