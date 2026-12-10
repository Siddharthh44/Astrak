# Supporting frontend modules

Astrak uses the existing React app and `/api/v1` Axios client. Session cookies, in-memory CSRF tokens, effective permissions and backend project/site scope apply. Components show server errors and unavailable states; they do not manufacture data.

## Notifications and dashboard

`pages/notifications/LiveNotificationsPage.jsx` polls the scoped list and invokes the individual and bulk read endpoints. `components/layout/Topbar.jsx` polls the unread-count endpoint. Notification settings remain unavailable pending backend policy. `pages/dashboard/DashboardPage.jsx` reads `/dashboard` and renders server KPIs and status distributions; missing data is unavailable.

## Reports and analytics

`pages/reports/LiveReportsPage.jsx` previews `/reports` with type, inclusive business-date and project/site filters. It requests CSV, XLSX or PDF through `/report-exports`. HTTP 200 is a file; HTTP 202 contains a job ID. `api/jobs.js` distinguishes these responses and polls queued/running jobs. A completed job is downloaded through the authorized `/report-exports/{id}/download` endpoint. Worker and storage configuration are backend dependencies; queued jobs may remain queued if the worker is not running. Jobs are held in the current page session.

`pages/analytics/LiveAnalyticsPage.jsx` calls `/analytics/utilization`, `/idle`, `/availability`, and `/demand` with the documented filters. Backend nulls and unavailable reasons are retained; in particular, utilization cannot be inferred without serviceable schedules, and historic availability may be unavailable.

## Historical imports

The administrator-only Historical Imports navigation opens `pages/admin/HistoricalImports.jsx`. It submits a CSV and entity type to `/imports/validate`, displays the server report and permits committing a valid result using its digest and a stable idempotency key. `/imports/jobs/{id}` is polled after commit. Commit writes operational data and requires an available import worker; validation alone does not import rows. Validation expires. Job IDs and the idempotency key are held in the current page session.

## Users, invitations and audit

`pages/admin/LiveUsersPage.jsx` manages user name, role, status and project/site assignments. `AccessTools.jsx` lists, creates, revokes and regenerates invitations and displays a one-time manual-delivery token; it does not send email. `pages/auth/AcceptInvitationPage.jsx` redeems a token. Permission overrides use `PUT /users/{id}/permissions` and replace the entire override set, revoking sessions. The read API exposes effective permissions, not the existing override set, so the form requires an administrator to specify the complete intended set. Backend checks prevent prohibited administrative grants and enforce assignment and last-admin rules.

`pages/admin/LiveAuditPage.jsx` filters scoped audit events and loads selected event details. Date-only filters are converted to inclusive Asia/Kolkata timestamp bounds. Scope and disclosure of audit metadata are enforced by the server.

## Attachments

`components/ui/AttachmentPanel.jsx` is available from the Attachments navigation and the equipment screen. It uploads a file with a parent type and ID, fetches metadata by attachment ID and requests a download only when the server reports `CLEAN`. Parent permissions and scope are checked by the backend. Uploads are quarantined and a real scan is required before download. The backend does not provide a general attachment list endpoint, so users must retain the ID returned on upload.

## AI

`pages/ai/AIAssistantPage.jsx` calls the operations assistant and displays the actual response or error, reads provider status when `ai.configure` is granted, and lists and fetches permitted interaction history. A disabled, unconfigured, or unreachable provider remains unavailable. History is subject to server retention and resource visibility; prompts and transcripts are not persisted. AI output does not approve an operational action.

## Verification limits

Frontend tests exercise the API error/session helpers and export job response handling; production build checks compile the application. These are not authenticated end-to-end tests. Import/export processing, storage, provider availability, quarantine scanning and live permission enforcement require a configured backend and were not established by those static checks. Historical import and export polling are session-local; reopening a prior job by ID is not currently exposed. Attachment removal and a complete override editor backed by existing override records are not exposed.
