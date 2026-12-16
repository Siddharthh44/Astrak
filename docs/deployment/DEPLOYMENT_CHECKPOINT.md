# Astrak — Resumable Deployment Checkpoint

**Last Updated:** 2026-12-10T12:36:00+05:30  
**Pre-Redesign Tag:** `astrak-pre-ui-redesign` (`ccf856e`)  
**Current Branch:** `main`
**Status:** Groq and maintenance alert changes in progress; hosted activation pending server credentials and non-production database verification.

## Milestone Status
- [x] **Phase A:** Preserve working app (`astrak-pre-ui-redesign`), inspect all pages
- [x] **Phase B:** Centralized design system, reusable components, and `AppShell`/`Sidebar`/`Topbar`
- [x] **Phase C:** `EquipmentOperations` (DataTable, StatusBadge, tabbed Drawer)
- [x] **Phase D:** `MovementListPage` (DataTable, Drawer, ConfirmDialog)
- [x] **Phase E–F:** `LiveAnalyticsPage`, `LiveNotificationsPage`, `AttachmentPanel`, `AIAssistantPage`
- [x] **Phase G:** `RepairListPage`, `LiveReportsPage`, `LiveUsersPage`
- [x] **Phase H–I:** Build, tests, `UI_UX_REDESIGN_REPORT.md`, commit & push

## Groq AI and Maintenance Notifications (2026-12-10)
- [x] Added a Groq OpenAI-compatible provider adapter and registered it in local and Vercel API startup.
- [x] Selected currently supported `openai/gpt-oss-20b`; server-side environment placeholders documented.
- [x] Added scoped AI maintenance search using the shared schedule and verified-hour calculation.
- [x] Extended overdue maintenance alert details, category filtering, and Vercel reconciliation before outbox processing.
- [x] Backend TypeScript check, 15 targeted unit tests, and frontend production build passed.
- [ ] Provide Groq key through backend local env/Vercel environment and verify connectivity; no key was entered or exposed in this session.
- [ ] Configure Vercel `OUTBOX_SCHEDULER_ENABLED=true` and `CRON_SECRET` for the daily reconciliation job.
- [ ] Verify actual overdue counts and notification deliveries against an identified non-production database only; no database was accessed during this implementation.
- [ ] Resolve local Prisma query-engine DLL `EPERM`, rerun backend build, then complete hosted checks before commit/push.
- [ ] See `docs/implementation/GROQ_AI_AND_MAINTENANCE_NOTIFICATIONS_REPORT.md` for setup and evidence.
