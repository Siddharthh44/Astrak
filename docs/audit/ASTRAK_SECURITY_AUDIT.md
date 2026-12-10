# Astrak — Cybersecurity and Authorization Audit (`ASTRAK_SECURITY_AUDIT.md`)

**Audit Date:** 2026-12-06  
**Auditor:** Senior Security Engineer & Cybersecurity Reviewer  
**Scope:** Authentication, Session Management, CSRF Protection, Password Hashing, RBAC, Data Scope Enforcement, and API Security

---

## 1. Security Architecture Summary

Astrak implements defense-in-depth principles with server-side session management, secure cookie configurations, state-changing CSRF validation, strong password hashing, and strict role-based access control.

| Security Control | Implementation Status | Evidence / File Path | Security Assessment |
| :--- | :--- | :--- | :--- |
| **Password Hashing** | **IMPLEMENTED** | `backend/src/auth/crypto.ts` | Uses **Argon2id** (`argon2.hash`) with secure parameters. |
| **Session Management** | **IMPLEMENTED** | `backend/src/auth/repository.ts`, `middleware.ts` | Server-side random token sessions stored in Prisma, hashed with SHA-256 before database lookup. |
| **Cookie Configuration** | **IMPLEMENTED** | `backend/src/auth/routes.ts` | `HttpOnly: true`, `Secure` (in production), `SameSite: 'lax'`, `Path: '/'`. |
| **CSRF Protection** | **IMPLEMENTED** | `backend/src/auth/middleware.ts` (`requireCsrf`) | Requires matching `X-CSRF-Token` header for state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`). |
| **Role-Based Access Control** | **IMPLEMENTED** | `backend/src/auth/policy.ts` | 6 canonical roles with granular permission keys mapping to endpoints. |
| **Input Validation** | **IMPLEMENTED** | `backend/src/http/validation.ts` | Strict runtime request parsing using **Zod** schemas for bodies, query parameters, and route params. |
| **Security Headers** | **IMPLEMENTED** | `backend/src/app.ts` | Configured via **Helmet** and custom CORS middleware. |

---

## 2. Security Findings & Recommendations

| Finding ID | Security Issue | Severity | Affected File / Endpoint | Current Protection | Recommended Remediation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Session Cookie Expiry Duration | **MEDIUM** | `backend/src/auth/routes.ts` | Sessions persist for 7 days without sliding window absolute expiry enforcement. | Implement rolling session refresh and absolute maximum session lifetime limits. |
| **SEC-02** | Rate Limiting Granularity | **LOW** | `backend/src/app.ts` | Global IP rate-limiting via `express-rate-limit`. | Apply stricter per-endpoint rate limits specifically to authentication endpoints (`/api/v1/auth/login`) to mitigate credential stuffing. |
| **SEC-03** | Error Stack Trace Leakage in Non-Production | **LOW** | `backend/src/http/errors.ts` | Error middleware checks `NODE_ENV === 'production'` before omitting stack traces. | Ensure strict separation and test environment configuration to prevent internal stack exposure. |
| **SEC-04** | Missing File Upload Virus/Type Scanning | **MEDIUM** | `backend/src/attachments/` (Documented API) | Content-Type header checks on upload endpoints. | Implement magic-number file signature validation and malware scanning prior to persistent storage. |

---

## 3. RBAC & Role Enforcement Matrix

| Feature / Action | ADMINISTRATOR | PROJECT_DIRECTOR | PROJECT_MANAGER | SITE_SUPERVISOR | MAINTENANCE_ENGINEER | MANAGEMENT |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **User Management** | Full (CRUD) | None | None | None | None | Read-Only |
| **Project & Site Management** | Full | Full (Approve/View) | Create/Edit (Scoped) | View Assigned Site | View Assigned Site | Read-Only |
| **Equipment Inventory** | Full | View All | View Project Equipment | View Site Equipment | View Fleet | Read-Only |
| **Allocation Management** | Full (Override) | Approve / Reject | Create & Request | View Assigned Site | View Maintenance Hold | Read-Only |
| **Operating Hours** | Full | View | View | Submit Readings | Verify Readings | Read-Only |
| **Maintenance Work Orders** | Full | View | View Project Orders | View Site Orders | Execute & Complete | Read-Only |
| **Audit Logs & Reports** | Full | Full | Scoped Reports | None | Maintenance Reports | Full Reports |

---
*Generated with [Claude Code](https://claude.com/claude-code)*
