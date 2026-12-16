# 08 — Viva question bank (150 questions)

Practice the short answer, then use the topic note for detail. Answers reflect repository evidence as of 10 December 2026; follow-up cues are included.

## Project fundamentals (1–15)

1. **What is Astrak?** A construction equipment operations and maintenance platform. It connects assets, demand, allocation, movement, verified use and service. *Follow-up: which workflow matters most?*
2. **Why develop it?** To address equipment lifecycle coordination. Specific client claims require a cited requirement, not inference. *Which requirement drove the MVP?*
3. **What problem does it solve?** Fragmented equipment records and disconnected operational steps are the motivating industry problem. *How was this validated?*
4. **Who are the users?** Administrator, Project Director, Project Manager, Site Supervisor, Maintenance Engineer and Management. *Who verifies hours?*
5. **What is the domain?** Construction fleet/equipment operations, not general stock counting. *Name a domain-specific rule.*
6. **How does it differ from inventory software?** It models the asset lifecycle, meter evidence, movement and service. *What records transfer?*
7. **What are the business objectives?** Visibility, accountability and maintenance coordination; these are goals, not measured outcomes. *How would you measure success?*
8. **Technical objectives?** Secure, maintainable API-backed MVP with relational integrity and scoped access. *Which control enforces scope?*
9. **What does MVP mean?** Implemented core subset, not production certification. *What is still external?*
10. **What does Astrak stand for?** No expansion is established in the reviewed evidence; do not invent an acronym. *Who named it?*
11. **Why is it an entrepreneurship project?** It applies software to an industry problem and proposes a value proposition without fabricated market claims. *Who might adopt it?*
12. **What is the target organization?** Cemindia Projects Limited per supplied project context. *Is this their production system?*
13. **Most important feature?** Connected equipment lifecycle from demand to maintenance. *Can you demonstrate it?*
14. **Real-world significance?** Traceability can support operational decisions; benefits need measurement. *Which KPI would you use?*
15. **Current status?** Locally accepted backend MVP with external-service and production-operation limits. *Name two limits.*

## Requirements and methodology (16–25)

16. **How were requirements gathered?** Project specification and traceability/planning artifacts. Do not claim interviews absent evidence. *Cite a requirement.*
17. **What is in scope?** Equipment, projects/sites, requirements, allocation, movement, hours, maintenance and reports. *Which UI is partial?*
18. **What is out of scope?** Configured AI provider, production SSO, sensors and proven production operations. *What is future work?*
19. **Why an MVP first?** Validate core workflows before expanding integrations. *How would a pilot affect priorities?*
20. **What methodology?** Iterative and incremental, evidenced by phases/reports/tests. *What feedback changed the build?*
21. **Did you use Scrum?** Formal ceremonies are not evidenced; we describe incremental work accurately. *Which Agile ideas apply?*
22. **How manage scope?** Phase reports, acceptance criteria and API/source reconciliation. *What was deferred?*
23. **What is regression testing?** Rechecking existing behavior after changes. *Give an Astrak example.*
24. **Why version control?** Review changes and provide recovery references. *Is a Git tag a DB backup?*
25. **How handle changing requirements?** Revise implementation and evidence in phases, using migrations for schema changes. *What changed late?*

## Technology (26–45)

26. **Why React?** Reusable interactive dashboard components. *Why not Angular?*
27. **Why TypeScript?** Backend static checking catches many contract mistakes; Zod still validates runtime input. *Is frontend TS?*
28. **Which code uses JS?** Frontend is predominantly JS/JSX; backend is TypeScript. *Why not migrate all?*
29. **Why Vite?** Fast dev server/HMR and production build; manifest uses Vite 6. *What is HMR?*
30. **Why Tailwind?** Utility CSS can support consistent responsive styling; manifest does not list it, so verify before claiming installed. *What CSS is present?*
31. **Why Recharts?** React-integrated charts for API-backed operational summaries. *Why can a value be null?*
32. **Why Node?** Async I/O suits APIs; exact runtime version is not pinned in supplied evidence. *What blocks its event loop?*
33. **Why Express?** Lightweight composable routing and middleware. *What must developers implement themselves?*
34. **Why not Spring?** Valid alternative, but Express matches current TypeScript/Node code; this is rationale, not historical proof. *Tradeoffs?*
35. **Why PostgreSQL?** Relational references, constraints, transactions and locks fit the domain. *Why not MongoDB?*
36. **Why not MongoDB?** Integrity across related operational entities is central; NoSQL shifts consistency work to app. *When is NoSQL suitable?*
37. **Why Prisma?** Schema-driven typed client and migrations; raw SQL is used selectively. *ORM limitation?*
38. **What is Neon?** Managed PostgreSQL platform with branches documented for hosted environments. *Why isolate review?*
39. **Why Vercel?** Deployment config/reports document frontend and function hosting. *Why not worker host?*
40. **Why Git/GitHub?** History, collaboration, review and deploy integration. *What does tag preserve?*
41. **What does Zod do?** Runtime validation of untrusted request shapes. *Why are TS types insufficient?*
42. **Why Axios?** Shared HTTP client with cookie/CSRF interceptors. *How handle 401?*
43. **Why TanStack Query?** Server-state fetching, caching and invalidation. *Does it replace local state?*
44. **Why Argon2?** Password hashing with memory-hard cost. *Why not encrypt passwords?*
45. **PostgreSQL exact version?** Local acceptance report says PostgreSQL 19; hosted version is not established. *How check hosted?*

## Architecture and API (46–60)

46. **Explain architecture.** React UI → Express API → domain logic → Prisma → PostgreSQL, with worker processes. *Where authorize?*
47. **Monolith or microservices?** Modular monolithic API with separate worker entry points. *Why not microservices?*
48. **Frontend/backend protocol?** JSON REST under `/api/v1`, session cookie and CSRF header on mutations. *Define REST.*
49. **What happens on a request?** Authenticate, authorize, scope-check, validate, apply rule, transact and respond. *Where is scope checked?*
50. **What is middleware?** Request pipeline functions for auth, permissions, CSRF, validation and rate limits. *Why order matters?*
51. **What is business logic?** Server rules enforcing operational lifecycle, such as maintenance thresholds. *Give an example.*
52. **What is an API?** Interface for components to exchange requests and responses. *What is endpoint?*
53. **What is ORM?** Maps app operations to relational data; Prisma generates typed access. *Why raw SQL?*
54. **What is API contract?** Defined endpoint request/response behavior; OpenAPI entries are not automatically implemented. *How reconcile?*
55. **How are errors returned?** Structured code/message and request ID; generic 500 avoids leaking DB details. *What does 409 mean?*
56. **How does UI reflect a mutation?** Query cache is updated/invalidated and relevant data refetched. *What if refetch fails?*
57. **How handle loading/empty/error?** Dedicated UI states; empty is distinct from unavailable. *How distinguish?*
58. **What is serverless?** Managed short-lived request compute, suitable for HTTP but not persistent loops. *Cold start?*
59. **Why separate worker?** Background jobs need independent lifecycle; API can enqueue while worker processes. *What if down?*
60. **What is CI/CD?** Automated integration/deployment pipeline; inspect actual settings before asserting details. *Name build step.*

## Database (61–75)

61. **Normalization?** Structuring data to reduce duplication; Astrak separates assets, sites, readings and work orders. *Why separate category?*
62. **Primary key?** Unique row identifier; models mostly use UUIDs, junctions can use composite keys. *Why UUID?*
63. **Foreign key?** Constraint linking records, such as a reading to equipment. *What does Restrict do?*
64. **Referential integrity?** Related records remain valid; FK constraints prevent orphaned history. *Why not cascade?*
65. **Index?** Speeds selected lookups; it costs storage/write work. *Name an Astrak index.*
66. **Transaction?** Related writes commit or rollback together. *What if an insert fails?*
67. **ACID?** Atomicity, consistency, isolation, durability; DB transactions support these. *Give atomicity example.*
68. **Migration?** Versioned schema change under Prisma migration folders. *Why additive?*
69. **Connection pooling?** Reuse bounded DB connections; serverless instances can multiply demand. *Pool exhaustion?*
70. **User-project assignment?** `UserProject` junction table models many-to-many access. *Composite key?*
71. **How site/project consistency?** Site-scoped uniqueness and composite references bind site to its project. *Why useful?*
72. **Idempotency?** Repeat request without duplicate effect; selected reading/import operations use keys. *Are all endpoints idempotent?*
73. **Prevent duplicate readings?** Unique equipment/source/idempotency key plus status/business validation. *How correct one?*
74. **Concurrent allocations?** Server-side availability and concurrency protection; cite actual route/tests, not an assumed exclusion constraint. *What if simultaneous?*
75. **Why isolate tests?** Avoid changing demo/production; guarded runner checks target identity. *What is safety gate?*

## Business workflows (76–95)

76. **Equipment requirement?** Project demand record, separate from assignment. *Who submits?*
77. **Allocation?** Reservation/use assignment of an asset against demand. *Same as movement?*
78. **Movement?** Physical transfer lifecycle such as request, dispatch and receipt. *Why receipt?*
79. **Allocation vs movement?** Operational assignment vs physical transfer; related but distinct. *Can allocated asset remain unmoved?*
80. **How choose candidates?** Category/type/specification and availability/safety checks within scope. *What excludes unsafe?*
81. **Utilization?** Use relative to available time/hours; needs reliable interval/schedule evidence. *Why null?*
82. **Identify idle assets?** Compare operation/deployment evidence to schedule; insufficient evidence means unknown. *What sensor helps?*
83. **Operating-hour reading?** Meter value with time, source, submitter and verification status. *Who verifies?*
84. **Why verify?** Ensure submitted value is accepted evidence before maintenance decisions. *Self-verification allowed?*
85. **Reading statuses?** Submitted, verified, rejected, correction requested, superseded. *Define superseded.*
86. **Meter event?** Reset or replacement record explaining discontinuity. *Why record replacement?*
87. **Preventive maintenance?** Compare verified hours to baseline plus interval. *Formula?*
88. **Why 250 hours?** Configured/default interval, not universal for every machine. *Can schedule change?*
89. **Missing hours/baseline?** Threshold remains unknown; code returns null rather than zero. *Why?*
90. **Work order?** Managed maintenance/repair record with state, tasks, parts and verification. *Who closes?*
91. **Independent verification?** Separating execution and acceptance reduces conflict; policy can prohibit self-verification. *Which risk?*
92. **Breakdown vs repair?** Incident report vs repair response lifecycle, linked operational facts. *What is severity?*
93. **Equipment release?** Allocation passes release state; due reminders can be generated. *Who confirms return?*
94. **Notifications?** Transactional outbox is processed into recipient-scoped in-app notices. *What if access changes?*
95. **Why outbox?** Durable notification intent with business change, then retry separately. *How dedupe?*

## Security (96–115)

96. **Authentication?** Verify user identity, then resolve session. *What next?*
97. **Authorization?** Check permitted action/resource after identity. *Define RBAC.*
98. **RBAC?** Role-to-permission mapping with six roles. *Can grants override?*
99. **Why six roles?** Distinct operational duties; scope further constrains records. *Why not one admin?*
100. **Password storage?** Argon2id hash, not plaintext. *Why one-way?*
101. **Why not encrypt password?** Verification does not need recoverable password; hashing reduces impact of database exposure. *What is salt?*
102. **Session?** Server-side authenticated state with hashed token lookup. *How revoke?*
103. **Sessions vs JWT?** Sessions support central revocation and fit cookie auth. *How protect cookies?*
104. **CSRF?** Forged cross-site use of browser credentials; custom token header protects mutations. *SameSite?*
105. **CORS?** Browser cross-origin policy; not authentication. *What does credentials option do?*
106. **Rate limit?** Bound request frequency; shared state needed across instances. *HTTP 429?*
107. **Least privilege?** Give only necessary permissions/scope. *How test?*
108. **Prevent privilege escalation?** Server derives permissions from user/session, not request role. *Define IDOR.*
109. **Prevent SQL injection?** Parameterized Prisma and tagged raw SQL, no string concatenation. *Does ORM validate all business data?*
110. **Audit log?** Record actor/action/resource/time for important operations. *Is external retention immutable?*
111. **Secret handling?** Environment config/secret store, never commit real values. *What if leaked?*
112. **401?** Missing/invalid authentication. *403?*
113. **429?** Rate threshold exceeded; back off. *Why session/IP key?*
114. **Attachment security?** Validation, quarantine and access checks; hosted storage/scanner pending. *Can file be CLEAN?*
115. **AI security?** Read-only allowlisted tools and fresh scope/output checks; provider disabled. *Can it approve?*

## Testing and deployment (116–135)

116. **How tested?** Unit, HTTP, PostgreSQL integration, build and contract checks; cite dated local acceptance. *Frontend E2E?*
117. **Unit test?** Isolated function/behavior check, e.g. maintenance math. *Fixture?*
118. **Integration test?** Components working together, including PostgreSQL route behavior. *Why real DB?*
119. **Regression test?** Recheck earlier behavior after changes. *How avoid pollution?*
120. **Concurrency test?** Competing operations against shared state; phase tests cover locking/contention. *Which race?*
121. **Do tests prove production readiness?** No; they cover tested paths, not all deployments, load or recovery. *What remains?*
122. **How deployed?** Vercel frontend and Node function entry are documented; check live health. *Where DB?*
123. **Why hosted DB?** Functions are transient; PostgreSQL persists shared state. *What is pooling?*
124. **Vercel entry challenge?** Express listener and ESM build differ from serverless function export. *Local vs hosted?*
125. **ESM/CommonJS incompatibility?** Distinct module loading formats; build output must match runtime. *How bundle helps?*
126. **Build-time error?** Compilation/bundling fails before app starts. *Runtime error?*
127. **Runtime error?** Deployed app fails during request, e.g. missing env/DB. *How diagnose?*
128. **Why env vars?** Secrets and environment-specific settings differ. *Commit them?*
129. **What is 429 issue?** Rate limit triggered; December change split limiters, but shared store remains needed. *Distributed fix?*
130. **Readiness endpoint?** Checks DB/schema dependencies; may return 503. *How differs from liveness?*
131. **Why queued job stalls?** Worker may be absent/unhealthy. *How monitor?*
132. **Recovery tag?** Named commit point for code rollback, not data backup. *What backs up data?*
133. **DB isolation?** Reports distinguish local regression and review/development branches. *How verify target?*
134. **What proves 531?** 531/0/0 across 53 files against guarded local PostgreSQL 19; 14 migration checksums then. *Why date?*
135. **Frontend test status?** Limited; dated report says two focused tests and build passed, newer UI edits unmeasured. *What improve?*

## AI, limits and evaluation (136–150)

136. **Why AI?** Optional assistance over authorized operational facts, not core workflow dependency. *What task?*
137. **Provider-independent orchestration?** Controlled adapter boundary; no provider is configured now. *Which provider active?*
138. **What is an LLM?** Model generating language from context; output may be wrong. *How ground it?*
139. **How AI retrieves data?** Allowlisted scoped read-only tools reuse repositories/calculations. *Can it execute SQL?*
140. **Why read-only?** Keep operational decisions and writes under human/deterministic control. *How prevent misuse?*
141. **Is predictive maintenance live?** No; current thresholds are deterministic, not ML predictions. *What data needed?*
142. **Why AI unavailable?** Provider/credentials are not approved/configured; settings default disabled. *What needed to enable?*
143. **What if provider fails?** Return unavailable; core operations continue and no mock answer is fabricated. *Circuit breaker?*
144. **Biggest technical challenge?** Adapting stateful Express/worker/storage needs to serverless deployment. *How addressed?*
145. **What did you learn?** Design for integrity, authorization and real deployment constraints; verify and report limits. *What change next time?*
146. **Production-ready?** No certification claim; worker, storage, recovery and monitoring require validation. *Release gate?*
147. **Scale to thousands?** Measure workload, index queries, pool connections and scale API/workers with observability. *First bottleneck?*
148. **Integrate sensors?** Authenticated idempotent ingestion with device identity, timestamps and meter reset handling. *Offline replay?*
149. **Integrate SSO?** Approved OIDC/SAML identity mapping to scoped Astrak users. *MFA?*
150. **Prove not mock data?** Show authenticated API/database-backed record and tests; label seeded synthetic records accurately. *What evidence is safe?*

## Difficult cross-questioning

- **Why not Excel?** Excel can work at small scale. Astrak adds scoped access, relational constraints, lifecycle checks, audit and concurrent workflow handling. We have not proven it beats every commercial product.
- **Two managers request one asset?** The API checks availability/concurrency. Show the exact route and contention test; avoid promising a specific result without the date-overlap scenario.
- **Incorrect reading?** Correction records a reason and supersession; verified values drive maintenance.
- **Why no live AI?** Provider approval/configuration is absent; unavailable is safer than a simulated answer.
- **How much is functional?** Backend local MVP passed stated acceptance; UI and hosted dependencies have separate statuses. Avoid unsupported percentages.
- **How did AI coding tools contribute?** Describe actual use and review honestly; don't conceal tools or claim unverified individual contribution.
- **Can you maintain without AI?** Yes; source, tests, migrations and contracts are versioned; core runtime does not require an AI coding assistant.
- **What if DB fails?** Readiness detects dependency failure; recovery requires configured backups and a tested procedure.
- **How benefit Cemindia?** Potential shared operational record; prove benefit with agreed pilot KPIs.
- **What did each student contribute?** Each member should add a truthful personal statement based on actual work; repository history may not establish it reliably.
