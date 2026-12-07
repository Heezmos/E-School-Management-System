# E-School database specification — source audit

**Status:** Architecture and dependency specification; not yet an executable baseline  
**Audit date:** 7 December 2026  
**Repository:** `Heezmos/E-School-Management-System`, branch `main`  
**Target namespace:** `eschool` in Supabase project `DVL Projects` (`dadjxxjqqprzlroltpra`)

## 1. Purpose and safety boundary

This document converts the currently accessible application source into a database-object inventory and implementation contract. It is not a schema dump and must not be treated as a ready-to-run SQL migration.

The previous E-School Supabase project reference in `.env.example` is `ialobcshxbesmncngixx`; it is not visible in the currently connected Supabase account. The original production schema, migration history, RLS policies, data, storage configuration and backups have therefore not been verified. No claim is made that the former database has been recovered.

The current shared DVL Supabase project already contains DVL Connect, EziGo and Ecofarms objects. A read-only inventory confirmed that none of the 38 E-School application table names listed below currently exists in `public`. The `eschool` namespace exists and is empty. Do not create E-School objects in `public`, rename shared objects, or modify other venture schemas.

## 2. Application database contract

### 2.1 Identity and tenant foundation

| Object | Responsibility | Required design |
|---|---|---|
| `profiles` | App-facing profile details linked to Auth user | Primary key must map to `auth.users.id`; no password or secret material |
| `schools` | Tenant root and school lifecycle | Stable UUID; lifecycle/status; school identity/contact settings |
| `user_school_roles` | User-to-school role membership | FK to Auth user and school; constrained role enum/check; active state; tenant scope |
| `school_applications` | Public onboarding requests | Pending/reviewed lifecycle; duplicate and abuse controls |
| `platform_settings` | Platform-wide settings | Strict key/value contract; super-admin-only write path |
| `audit_logs` | Append-only business/security audit | Actor, tenant, action, entity, before/after values, reason and timestamp |

Role values currently encoded by the application: `super_admin`, `school_admin`, `teacher`, `parent`, `student`. Do not authorize using user-editable Auth `user_metadata`. The current `must_change_password` flag is stored in user metadata and is a workflow gate only, not an authorization claim.

### 2.2 Academic structure and school operations

| Object | Responsibility | Tenant key / dependencies |
|---|---|---|
| `academic_years` | School academic-year periods | `school_id`; school-scoped date range |
| `terms` | Terms within an academic year | `school_id`, `academic_year_id` |
| `class_levels` | School grade/form levels | `school_id` |
| `classes` | Class groups | `school_id`, `academic_year_id`, `class_level_id` |
| `subjects` | Curriculum subjects | `school_id` |
| `students` | Student identity and admission profile | `school_id`, optional `profile_id` |
| `student_enrollments` | Student placement by year/class | `school_id`, `student_id`, `academic_year_id`, `class_id` |
| `guardians` | Parent/guardian identity | `school_id`, optional `profile_id` |
| `student_guardians` | Student/guardian relationship | `school_id`, `student_id`, `guardian_id` |
| `teachers` | Teacher identity and employment | `school_id`, optional `profile_id` |
| `teacher_assignments` | Teacher/class/subject assignment | `school_id`, `teacher_id`, `class_id`, `subject_id`, `academic_year_id`, optional `term_id` |
| `class_timetable_entries` | Timetable slots | `school_id`, class/subject/teacher and time fields |
| `school_calendar_events` | School calendar events | `school_id`; event date range and audience |

### 2.3 Assessment, results, attendance

| Object | Responsibility | Tenant key / dependencies |
|---|---|---|
| `assessment_categories` | Assessment type/category | `school_id` |
| `assessments` | Assessment definitions | `school_id`, class/subject/year/term and category |
| `student_scores` | Student assessment marks | `school_id`, `assessment_id`, `student_id` |
| `grading_scales` | Named grading scale | `school_id` |
| `grade_bands` | Score-to-grade bands | `school_id`, `grading_scale_id` |
| `student_subject_results` | Aggregated subject result | `school_id`, student/subject/year/term |
| `report_cards` | Generated student term report | `school_id`, student/year/term/class |
| `report_card_subjects` | Subject rows on report card | `school_id`, `report_card_id`, subject |
| `attendance_sessions` | Class attendance event per date | `school_id`, year/term/class/date |
| `attendance_records` | Student attendance per session | `school_id`, `attendance_session_id`, `student_id` |
| `teacher_remarks` | Teacher observations on students | `school_id`, student, teacher and academic period |

### 2.4 Communications, support and subscriptions

| Object | Responsibility | Tenant key / dependencies |
|---|---|---|
| `announcements` | School/role/class communications | `school_id`; author and audience |
| `announcement_notifications` | Recipient inbox/read state | `school_id`, recipient and announcement |
| `support_tickets` | Support request records | Tenant and requester context; explicit platform-vs-school scope |
| `support_ticket_messages` | Ticket conversation | FK to ticket; inherit ticket tenant scope |
| `subscription_plans` | Platform-defined plans | Platform-owned; not tenant-editable |
| `school_subscriptions` | School subscription lifecycle | `school_id`, plan, status and date fields |
| `subscription_payments` | Subscription payment history | `school_id`, subscription and payment reference |

**Database function:** `refresh_assessment_reminders()`, called from the Super Admin settings route. Its signature, behaviour, side effects and execute grants must be recovered before it is recreated.

The list contains 38 table dependencies and one function dependency, derived from API routes, server-rendered page loaders and the existing hardening migration. It does not assert the complete column-level schema.

## 3. Source-level query coverage

The audit inspected the 36 API route files and all role portal page loaders, plus the shared Supabase/auth libraries. Important route-to-data dependencies include:

- School setup and academic structure: `schools`, `academic_years`, `terms`, `class_levels`, `classes`, `subjects`.
- Student enrolment and guardian links: `students`, `student_enrollments`, `guardians`, `student_guardians`.
- Teacher operations: `teachers`, `teacher_assignments`, `assessments`, `student_scores`, `attendance_sessions`, `attendance_records`, `teacher_remarks`.
- Results generation: `grading_scales`, `grade_bands`, `student_subject_results`, `report_cards`, `report_card_subjects`.
- Super-admin operations: schools, applications, roles, subscriptions, payments, support, settings and audit.
- Parent/student portals: enrolments, timetable, calendar, announcements, attendance, report cards and remarks.

The application also has browser-side and server-side paths that query the same database objects. Any schema migration must update both classes of caller, generated types, embedded relationship selects and all joins consistently.

## 4. Existing code contracts that must be corrected or preserved

### Preserve
- Supabase Auth remains in the managed `auth` schema.
- Browser and SSR clients use the publishable key and cookie-backed Auth sessions.
- The service-role key is server-only and must never be put in a `NEXT_PUBLIC_` variable.
- The current app's multi-school guard must not be removed; a deliberate school-selection workflow is needed before multi-school memberships can be supported.
- School data access must always be tenant-scoped using a verified active membership.

### Correct before production use
1. `app/api/admin/users/invite/route.ts` selects the caller's active role with `limit(1)`, without deterministic school selection. This can select an unintended membership for multi-role/multi-school users.
2. That route creates the Auth user and then performs multiple independent database writes. It ignores the profile-upsert and audit-insert errors and attempts cleanup only after later failures. Onboarding needs an atomic server-side transaction/RPC or a compensating workflow with checked results and reliable cleanup.
3. The school-admin invitation path must verify the requested school is exactly the caller's authorized school. Super-admin invitation must verify the selected school exists and is active/eligible.
4. Every service-role route must independently authenticate and authorize the caller before using privileged access. Service-role access bypasses RLS; it is not a substitute for tenant authorization.
5. `lib/school-access.ts` uses service-role reads. All call paths must first establish a trusted user and school membership; the school ID must never be trusted solely because it was supplied by the browser.
6. Public school applications need rate limiting, request-size limits, duplicate protection that cannot be raced, and narrowly scoped privileged operations.
7. Check every critical audit insert result; do not report a successful mutation if the audit record failed where auditability is mandatory.
8. Review the account metadata password-change flag as a workflow indicator only. Do not turn user-editable metadata into an authorization mechanism.

## 5. Integrity rules explicitly implied by committed hardening SQL

The existing hardening migration proposes the following uniqueness rules. They must be checked against real data and final business rules before adoption:

- One active `user_school_roles` row per `(user_id, school_id, role)`.
- One `student_guardians` relationship per `(school_id, student_id, guardian_id)`.
- One active enrolment per `(school_id, student_id, academic_year_id)`.
- One score per `(school_id, assessment_id, student_id)`.
- One report card per `(school_id, student_id, academic_year_id, term_id, class_id)`.
- One attendance session per `(school_id, academic_year_id, term_id, class_id, attendance_date)`.
- One attendance record per `(attendance_session_id, student_id)`.

These unique indexes are not a substitute for foreign keys or tenant-safe composite references. For example, a score's assessment and student must belong to the same school; an attendance record's student must belong to the same school as its attendance session. Enforce these invariants in the database, not only in UI filtering.

## 6. Proposed tenancy and access model

- Every school-owned table has a non-null `school_id`, except child tables where the design intentionally inherits tenant ownership through a parent FK and the database enforces that relationship.
- Use composite unique keys and composite foreign keys where needed to prevent cross-school references (e.g. `(school_id, student_id)` and `(school_id, class_id)`).
- Store memberships in `eschool.user_school_roles`; roles are constrained to the five supported role names.
- Use RLS policies that join verified membership records using `(select auth.uid())`. A generic `TO authenticated` policy without a tenant predicate is insufficient.
- UPDATE policies require both `USING` and `WITH CHECK` so users cannot move records across tenants.
- A super-admin bypass, if required, must use a database-controlled role assignment that ordinary users cannot set themselves. Do not trust `user_metadata` or request-body role strings.
- Service-role functions and routes must enforce the same authorization explicitly because service-role requests bypass RLS.
- Private implementation helpers should live in a non-exposed schema. Keep `eschool` out of Data API exposed schemas until grants, RLS, views and function permissions are reviewed as a single release.
- Any view exposed through the Data API must use security-invoker behaviour where supported or remain inaccessible to browser roles.
- Every function must have explicit execute grants. Review SECURITY DEFINER functions individually; use invoker security unless there is a documented, tested need for elevated execution.
- Keep audit storage append-only through database-enforced controls. Review the old event triggers before adopting; do not attach unreviewed triggers to Supabase-managed `auth` tables.

## 7. Important distinction: the app currently targets `public`

The code uses default Supabase queries such as `.from("students")`, `.from("user_school_roles")` and `.from("schools")`. These resolve to the default schema. The planned `eschool` namespace will not work until every caller is updated to explicitly use `.schema("eschool")` or a deliberately configured client schema.

This is a coordinated application migration, not merely a DDL change. A compatibility layer that leaves the E-School data in `public` would undermine the chosen schema isolation. Do not silently fall back to `public` for missing tables.

## 8. Migration work plan

1. Recover the original E-School project's schema-only dump, migration history and backup status if the old project can be restored. Prefer recovery over guessing.
2. Complete the column-level audit of every query: selected columns, filter/order columns, insert/update payload keys, relationship joins and RPC signatures.
3. Design exact SQL types, defaults, nullability, constraints, FKs, composite tenant keys, indexes, triggers and enums.
4. Build a fresh-install migration set for `eschool` only, with private helper schema where needed. Do not alter existing DVL venture objects.
5. Add RLS and grants in the same migration set as the tables. Keep Data API exposure disabled until the policies are verified.
6. Test with at least two schools and users in each role. Include negative tests for cross-school reads, inserts, updates, deletes, ID substitution, role escalation and multi-school membership.
7. Test all service-role routes with unauthorized, wrong-school, missing-membership and multi-membership callers.
8. Generate TypeScript database types from the tested schema and update all clients, pages, APIs, embedded joins and RPC calls.
9. Run lint/type-check/build, migration replay from an empty database, security advisors and integration tests.
10. Only after all checks pass, configure Data API exposure and deploy the application with the confirmed project URL and publishable key. The service-role key remains a server-only Vercel secret.

## 9. Explicit non-goals

- Do not create a new paid Supabase project or change billing without approval.
- Do not modify DVL Connect, EziGo, Ecofarms or DVL Management Hub schemas.
- Do not copy the previous E-School hardening migrations verbatim.
- Do not claim the old E-School data was restored.
- Do not enable the Data API for `eschool` while it is empty or lacks reviewed RLS.
- Do not deploy a half-migrated application.

## 10. Verification snapshot

Read-only checks against `DVL Projects` (`dadjxxjqqprzlroltpra`) confirm:

- `eschool` schema exists.
- `eschool` contains zero tables.
- `service_role` has schema USAGE; `anon` and `authenticated` do not.
- None of the 38 E-School application table names exists in `public`.
- Existing DVL venture schemas/tables are present and must remain untouched.
- No E-School application migration has been deployed to this project.

**Conclusion:** the schema boundary is safely prepared, but a reliable E-School backend requires a recovered or fully reconstructed column-level schema and a coordinated app refactor. This document is the specification checkpoint for that work; it is not a completion claim.


## 11. Shared Supabase project checks (read-only, 7 December 2026)

The connected project list contains four projects; the former configured E-School
reference `ialobcshxbesmncngixx` is not among them. No inactive project was
reactivated and no billing or project settings were changed.

The migration history for `DVL Projects` includes exactly these E-School
namespace-preparation migrations:
- `20261206203207_eschool_schema_boundary`
- `20261207085537_eschool_server_access_boundary`
- `20261207101337_eschool_server_schema_access`

The remaining migration history belongs to other DVL systems. No E-School
application table migration is recorded.

Supabase health checks reported no health findings. Shared-project security
checks did report existing SECURITY DEFINER execute-permission findings in
DVL Connect and public EziGo/Farmers Connect functions, plus disabled leaked
password protection. Performance checks reported a duplicate EziGo tours
index and multiple permissive policies in DVL Connect and EziGo. These
findings do not belong to the new empty `eschool` namespace. They were not
changed as part of E-School work to avoid unintended effects on other DVL
ventures; each requires an owner-scoped review and regression test.

The E-School build must not weaken or override those unrelated project
controls. Its own tables, policies and functions must be independently
audited after the baseline is deployed.


## 12. Implementation contract clarification (7 December 2026)

### 12.1 PostgREST schema exposure and authenticated SSR access

The application currently uses cookie-backed Supabase SSR clients for page loaders and role-specific data access. A custom schema is not usable through those clients merely because it exists in PostgreSQL: PostgREST must include it in its exposed-schema configuration, the calling database role must have schema USAGE and object privileges, and table RLS must permit only the intended rows.

The release design is therefore:

1. Keep eschool out of the Data API exposed-schema list while the schema is empty or policies are incomplete.
2. When the reviewed baseline and RLS policies are ready, expose eschool in the Supabase Data API settings.
3. Grant USAGE on eschool to authenticated and service_role, but not anon.
4. Grant authenticated only the minimum table/sequence/function privileges needed by the application. Every exposed table must have RLS enabled before any table grants are made.
5. Keep service-role credentials server-only. Server routes using service role must perform explicit user, role and school authorization because service role bypasses RLS.
6. Keep schema ownership and DDL privileges with the database owner; the service role does not need schema CREATE.
7. Set all clients to explicitly target .schema("eschool"); do not use default-schema fallback.

This resolves an important compatibility point: authenticated SSR/browser clients cannot continue querying E-School data if they are denied schema USAGE. The intended boundary is authenticated access constrained by RLS, not blanket denial of all authenticated access.

Supabase's current custom-schema guidance requires both API exposure and grants; its Data API guidance distinguishes object grants from row-level policies. The schema exposure step must be coordinated with the SQL grants and RLS release, not performed alone.

### 12.2 Verified live privilege snapshot

Read-only SQL checks against DVL Projects on 7 December 2026 returned:

| Check | Result |
|---|---|
| eschool table count | 0 |
| anon schema USAGE | false |
| authenticated schema USAGE | false |
| service_role schema USAGE | true |
| service_role schema CREATE | false |
| Public-schema collisions for all 38 E-School table names | None |
| Manual pgrst.db_schemas role override | Not present in inspected role configuration |

No grant, role setting, exposed-schema setting or table was changed during these checks. The dashboard's current Data API exposed-schema list still needs to be confirmed before the release configuration is prepared.

### 12.3 Current repository configuration drift

The current main head inspected for this pass is e6af109ef1bda7943e5656d255b2a32464aaa16c (7 December 2026). Its SSR client now reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the environment, but .env.example still points to the unavailable historical project reference ialobcshxbesmncngixx, and SUPABASE_SERVICE_ROLE_KEY remains blank. Do not copy these old environment values into the replacement deployment.

The repository currently declares only dev, build and start scripts; no test or lint script is declared in package.json. Release verification must therefore add explicit automated database/RLS tests and ensure type-check/build checks are actually run, rather than treating a successful build as a security test.

### 12.4 Shared-project security findings remain out of scope

The connected Supabase security advisor currently reports SECURITY DEFINER execution warnings in existing DVL Connect, EziGo and Farmers Connect functions, plus disabled leaked-password protection. These findings are outside the empty eschool namespace. They are recorded as shared-project risks and must not be silently changed as part of E-School reconstruction.


## 13. Confirmed field-level API contract samples (7 December 2026)

A focused source pass over the current main-branch API routes confirms the following fields are directly read or written. These are confirmed application references, not a complete column definition; optionality, SQL types, defaults, indexes and all page-level fields still require the full audit.

| Table | Confirmed fields referenced by API code |
|---|---|
| schools | id, name, school_code, email, phone, address, city, country, status, updated_at |
| school_applications | id, school_name, school_code, contact_name, contact_email, contact_phone, address, city, country, notes, status, reviewed_by, reviewed_at, updated_at |
| profiles | id, first_name, last_name, email, phone, is_active, updated_at |
| user_school_roles | user_id, school_id, role, is_active, created_at |
| platform_settings | setting_key, value, updated_by, updated_at |
| audit_logs | school_id, user_id, action, entity_type, entity_id, old_values, new_values, reason, metadata |
| subscription_plans | id, name, code, description, billing_cycle, price, setup_fee, trial_days, grace_period_days, features, currency, max_students, max_teachers, is_active |
| school_subscriptions | id, school_id, plan_id, status, starts_at, ends_at, amount, currency, notes, created_by |
| subscription_payments | id, school_subscription_id, school_id, amount, currency, payment_date, payment_method, reference, period_start, period_end, status, notes, recorded_by |
| academic_years | id, school_id, start_date, end_date, is_current, status |
| terms | id, school_id, academic_year_id, start_date, end_date |
| class_levels | id, school_id |
| classes | id, school_id, academic_year_id, class_level_id, name, code, capacity, status |
| subjects | id, school_id, name, code, description, status |
| student_enrollments | id, school_id, student_id, academic_year_id, class_id, enrollment_status, promotion_status, completed_at |
| student_guardians | id, school_id, student_id, guardian_id, relationship, is_primary, can_receive_notifications |
| teacher_assignments | id, school_id, teacher_id, academic_year_id, term_id, class_id, subject_id, assignment_type, status |
| assessments | id, school_id, academic_year_id, term_id, class_id, subject_id, teacher_id, assessment_category_id, title, description, maximum_score, weight_percentage, assessment_date, status, submitted_at, approved_at, approved_by, published_at |
| student_scores | school_id, assessment_id, student_id, weighted_score |
| grading_scales | id, school_id, status, is_default |
| grade_bands | id, grading_scale_id, letter_grade, min_score, max_score |
| attendance_sessions | id, school_id, academic_year_id, term_id, class_id, attendance_date, recorded_by, status |
| attendance_records | school_id, attendance_session_id, student_id, status |
| teacher_remarks | id, school_id, student_id, teacher_id, academic_year_id, term_id, class_id, subject_id, remark_type, remark, visibility |
| announcements | id, school_id, created_by, title, message, audience_scope, audience_roles, class_id, priority, status, publish_at, expires_at |
| announcement_notifications | id, announcement_id, user_id, read_at, created_at |
| school_calendar_events | id, school_id, academic_year_id, term_id, title, description, event_type, starts_at, ends_at, class_id, created_by, status |
| class_timetable_entries | id, school_id, academic_year_id, term_id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room, created_by, status |
| support_tickets | id, school_id, status, priority |
| support_ticket_messages | ticket_id, sender_id, message, is_internal |

### 13.1 Source-derived constraints and unresolved details

- Several write paths use service-role clients and depend on server-side school checks before inserts/updates. The database must still enforce same-school foreign-key relationships; API checks alone are insufficient.
- The teacher score route upserts on the conflict target assessment_id,student_id. The intended unique constraint must be compatible with this upsert while also preventing cross-school references. A composite key may require changing the route's onConflict target.
- The school application endpoint is public and uses privileged access; a unique index or transaction-level deduplication is needed to close the race between duplicate check and insert.
- Notification rows currently receive announcement_id and user_id from the publisher. The final schema must decide whether school_id is stored redundantly or derived through the announcement relation, and RLS must scope recipients to the signed-in user.
- Subscription changes and payment writes are multi-step operations. The final implementation should use transactional database functions for state transitions and audit writes where partial completion would create inconsistent billing records.
- The API calls refresh_assessment_reminders() after updating reminder settings. Its implementation, return type, side effects and privilege model remain unverified.

Do not treat this table as the final DDL. It is a field-reference checkpoint to guide the remaining source audit and migration design.


## 14. Additional portal/RLS contract findings

The school-admin analytics page, teacher portal analytics and parent progress-analytics page read the global platform_settings keys pass_mark and attendance_risk_threshold. The RLS design must therefore provide narrowly scoped, read-only access to these two non-secret settings for authenticated school administrators, teachers and parents, while keeping all platform-setting writes restricted to super-admin operations. Do not grant broad platform_settings access to every authenticated user merely to satisfy these two reads; preferably expose a restricted view or a narrowly scoped read function.

The parent portal's guardian lookup has been corrected in consolidated draft PR #6 to load the guardian ID plus the linked profile's canonical name, email, phone and active status. It no longer assumes duplicate identity/contact/status columns exist on the guardians table.

Consolidated draft PR #6 corrects the student score upsert conflict target to include school_id, matching the composite uniqueness rule proposed by the existing integrity migration. The eschool baseline must implement the same unique key and the route must be integration-tested before release.

These corrections are consolidated in draft PR #6 and remain unmerged pending integration testing. No production database or deployment has been changed.


## 15. Application client schema targeting

The E-School Supabase client factories are now configured in the release-preparation branch with the default PostgREST schema set to eschool for all three client types:

- Browser client: publishable key, authenticated user session, eschool default schema.
- Server/SSR client: publishable key, cookie-backed Auth session, eschool default schema.
- Admin client: server-only service-role key, eschool default schema.

This central client configuration means existing .from() and .rpc() calls resolve to eschool without scattering per-query schema overrides across the 80 inspected TypeScript/TSX source files. Supabase Auth remains managed under auth and its auth.admin methods are not redirected by the PostgREST database schema option.

**This application change must not be deployed before the database release.** Before deployment, the eschool schema must be added to Supabase Data API exposed schemas, authenticated and service_role must receive the reviewed minimum object grants, anon must remain without access, and every exposed table must have RLS policies tested. The shared-project current privilege snapshot intentionally does not yet grant authenticated schema USAGE.

Supabase documentation confirms the supported JavaScript client option is db.schema and that custom schemas require both API exposure and SQL grants. No Data API setting or database grant has been changed in this work.


## 16. Additional page-level field references and verification tooling

A second portal-page pass adds these field references to the column contract:

- students: profile_id, date_of_birth, gender, created_at, school_id, status.
- academic_years: name, start_date, end_date, is_current, status.
- terms: name, sequence_number, start_date, end_date, status.
- class_levels: name, code, sequence_number.
- classes: name, code, capacity, academic_year_id, class_level_id, status.
- teachers: profile_id, teacher_number, employment_status, specialization, status.
- guardians: profile_id, occupation, address.
- teacher_assignments: assignment_type, teacher_id, academic_year_id, term_id, class_id, subject_id, status.
- assessment_categories: name, default_weight, academic_year_id, term_id, status.
- student_scores: raw_score, percentage_score, weighted_score, teacher_remark, entered_by, updated_at.
- report_cards: overall_percentage, overall_grade, class_position, attendance_percentage, promotion_status, general_remark, status, published_at, created_at.
- report_card_subjects: percentage, grade, position, teacher_remark.
- attendance_records: status, remark, created_at.
- platform_settings: category, label, description, setting_key, value, updated_at.

A source inconsistency was found and addressed in the consolidated draft PR: the teacher dashboard filtered assessments by teacher_assignment_id, while the assessment creation and teacher assessment workflows use teacher_id. The dashboard now filters by teacher_id and school_id. The baseline should use teacher_id as the canonical ownership reference unless a deliberate, fully populated assignment FK is introduced and the application is migrated consistently.

### Verification tooling gap

The inspected repository has no package lockfile, no CI workflow under .github/workflows, and package.json currently defines only dev, build and start scripts. This means there is no reproducible dependency install or automated build/test gate in the current repository. Before production release, pin dependencies and commit the appropriate lockfile, add a type-check command and CI workflow, and implement automated database/RLS integration tests. Do not interpret source review or a successful Vercel deployment as proof of tenant isolation.


## 17. Privileged onboarding hardening

The consolidated release-preparation branch now also corrects the administrator invitation route:

- It loads all active memberships instead of selecting an arbitrary role with `limit(1)`.
- School administrators are denied if their active school scope is ambiguous; they cannot choose a different school through request JSON.
- Super-admin access is resolved from the authenticated membership table, not caller-supplied metadata, and the selected school is checked for active status.
- Malformed JSON is handled as a client error.
- Profile, role, teacher/guardian/student and audit writes are all checked. Previously the profile-upsert and audit-insert errors were ignored.
- If any database write fails after Auth user creation, the route removes any partially created student, teacher, guardian, role and profile rows in dependency order, then attempts to delete the Auth user. Every compensation result is checked; if cleanup fails, it returns a support-reconciliation error instead of silently claiming success.
- Date and enum-like input values are normalized from untrusted request data.

This is a compensating workflow, not a fully atomic transaction: Auth Admin API calls cannot participate in a Postgres transaction. The longer-term preferred design is a carefully permissioned onboarding RPC plus a controlled Auth provisioning workflow or durable onboarding state machine. The current code must be integration-tested against the completed schema before it is released.


## 18. Legacy migration review — not safe to replay as the new baseline

The two SQL files currently committed under `supabase/migrations/` were read in full. They are post-foundation hardening migrations, not a fresh-install schema:

- `20260827_strengthen_immutable_audit_ledger.sql` creates `public.audit_ledger`, assumes `public.audit_logs` and several existing audit columns, attaches triggers to Supabase-managed `auth.users` and `auth.audit_log_entries`, and creates database-wide event triggers protecting objects in `public`. It also defines multiple SECURITY DEFINER functions and grants that require a separate privilege review.
- `20260828_access_integrity_constraints.sql` conditionally creates indexes on tables in `public` and assumes the underlying E-School tables and columns already exist.

Neither file creates the missing 38-table application foundation. Neither file is safe to apply verbatim to the new `eschool` namespace. In particular, moving the audit trigger logic into the shared DVL database without reviewing the global event triggers and Auth-table triggers would create cross-project operational risk.

The connected `DVL Projects` migration history does not contain these two legacy migration versions. Their presence in GitHub is not proof that they were applied to the inaccessible former E-School project. Do not infer historical production state from these files.

### Required migration structure for reconstruction

The new migration series should be authored independently and split into reviewable stages:

1. Schema-local types, core school tenancy, profiles and memberships.
2. Academic structure, student/guardian/teacher records and composite same-school FKs.
3. Assessment, scoring, grading, report-card and attendance records.
4. Announcements, notification inbox, support and billing records.
5. Private authorization helpers, append-only audit design and transactional RPCs.
6. RLS, grants, indexes, triggers and narrowly scoped function permissions.
7. Test fixtures and automated negative/positive authorization checks.

Do not create any of these migrations from assumptions alone. Each stage must be reconciled against the full source contract, then replayed against an isolated empty test database before applying to the shared project.


The teacher score submission route also now checks the audit insert result. A failed audit write is surfaced as an explicit server error rather than silently returning success. The score upsert itself may already have committed, so the response tells the caller not to blindly resubmit and to request reconciliation; the upsert key makes a controlled retry idempotent for the same assessment/student pair.


## 20. Reconciliation of main-branch and release-branch schema targeting

Section 7 describes the current `main` branch at the time of the initial audit: its Supabase client factories used the default PostgREST schema. The consolidated release-preparation PR now changes all three client factories (browser, cookie-backed SSR and server admin) to set `db.schema = "eschool"` centrally. Existing `.from()` and `.rpc()` calls therefore resolve to the E-School schema when that PR is eventually merged and deployed; a per-query rewrite is not required.

This central default-schema change is intentionally held in draft. It must be released together with the completed `eschool` tables, API exposure, grants and RLS policies. Merging or deploying it before the database foundation would redirect every existing E-School query away from the current schema and cause widespread failures.

Supabase Auth operations such as `auth.getUser()` and `auth.admin.createUser()` remain Auth API operations; the PostgREST `db.schema` setting only selects the default schema for database API queries and RPC calls.


## 21. Initial CI gate added (not yet executed)

The release-preparation branch now contains:

- `npm run typecheck` → `tsc --noEmit`.
- `.github/workflows/ci.yml` to install dependencies, run TypeScript verification and run the Next.js production build.
- Dummy Supabase environment values for build-time validation only; no real credentials are committed.

This is a transitional CI workflow because the repository still has no committed package lockfile. It currently uses `npm install`, not reproducible `npm ci`. The workflow has now passed once on the tested application commit noted in Section 24. It still uses `npm install`, not reproducible `npm ci`, because no lockfile is committed. Before production release, commit a reviewed lockfile, switch CI to `npm ci`, then require the workflow to pass on the final release commit.


## 22. Subscription lifecycle route hardening

The Super Admin subscription endpoint has been corrected in the release-preparation branch:

- It validates the request body, school, active plan, billing dates, status, amount and currency before changing any existing subscription.
- It checks reads and writes that were previously ignored.
- It captures the existing active subscription states before replacement. If insertion of the new subscription fails after cancellation, it attempts to restore the previous statuses and reports an explicit reconciliation error if restoration fails.
- It checks audit-log writes after create and status changes; an audit failure is reported instead of silently returning success.

This is still a compensating workflow, not a single database transaction. The final database baseline should provide a narrowly permissioned transactional RPC that locks the school subscription state, cancels/replaces the current subscription, writes the audit event and commits atomically. Until that RPC and its role tests exist, the endpoint must remain behind the draft release gate.


## 23. Public school application endpoint hardening and remaining abuse controls

The public application route now rejects malformed JSON, caps the request body, validates field lengths and email format, and checks errors when reading the application-enabled setting and duplicate-submission query. This prevents infrastructure/database read failures from being mistaken for an open application window or a clean duplicate check.

The current duplicate check is still a read-then-insert sequence and is vulnerable to simultaneous duplicate submissions. It is not a rate limiter. The completed baseline must add a database-atomic submission operation (transaction/RPC with an advisory lock or idempotency key) and a bounded rate-limit mechanism. If request fingerprints are stored, persist only a privacy-preserving hash with a short retention period, not raw IP addresses. The public route must not be considered abuse-resistant until those controls and concurrency tests are in place.


## 24. First CI findings and corrective pass

The first GitHub Actions type-check exposed pre-existing compile errors and one introduced contract mismatch. The following corrections are now included in this branch:

- Parent profile display now reads identity/contact fields through `guardians -> profiles`, rather than selecting non-existent guardian identity columns or dropping fields still used by the UI.
- Report-card creation selects both `id` and `status`, matching the inferred result type used by the generation flow.
- Student portal pages normalize nested PostgREST relationship values that TypeScript currently infers as arrays.
- School setup form payload typing now permits its boolean `is_current` value.
- Supabase middleware cookie updates now have an explicit cookie type.

The original CI run failed at the TypeScript step and therefore did not execute the build. After the corrective pass, GitHub Actions run `47803589281` completed successfully on commit `ba784ea42834b86b5a7eb895ee5b88054a16cc`: dependency installation, TypeScript type-check and Next.js production build all passed. Subsequent changes to this branch after that tested commit have been documentation-only; no application source changed after the successful run.


## 25. Result generation requires a database transaction

The current result-generation route performs a multi-stage operation: it reads published assessments and scores, calculates subject results, updates/inserts student subject result rows, updates/inserts report cards, deletes and recreates report-card subject rows, and finally writes an audit event. Several intermediate writes currently ignore returned errors. A failure midway can therefore leave a partially generated class result set.

Do not release result generation against the reconstructed database until it is moved to one transactional database function or an equivalent transaction boundary. The function must:

1. Verify the authenticated school administrator's active school membership (or accept a trusted server-authorized context only through a server-only function permission).
2. Lock the target class/year/term result-generation scope to prevent concurrent duplicate runs.
3. Verify published assessments, complete score coverage, weight totals and active grading scale.
4. Reject any already-published report card before writing any result rows.
5. Upsert subject results and report cards, replace report-card subject rows, and append the audit event atomically.
6. Return a deterministic summary of generated students and subjects; on any failure, roll back the entire operation.

This route is a known release blocker. Application-side sequential writes are not an acceptable substitute for a database transaction for bulk academic record generation.


## 17. Expanded API write contracts and integrity requirements (7 December 2026)

This pass reviewed the complete query/write lines in the onboarding, school setup, result generation, teacher score, teacher attendance, announcement, public application and subscription routes. The following fields are additional confirmed write payloads or relationship dependencies. They must be included in the exact column/type specification before DDL is drafted.

### 17.1 Identity and onboarding

- `profiles`: `id`, `first_name`, `last_name`, `email`, `phone`, `is_active`, `updated_at`.
- `teachers`: `school_id`, `profile_id`, `teacher_number`, `employment_status`, `hire_date`, `specialization`.
- `guardians`: `school_id`, `profile_id`, `occupation`, `address`.
- `students`: `school_id`, `profile_id`, `student_number`, `admission_number`, `first_name`, `middle_name`, `last_name`, `date_of_birth`, `gender`, `admission_date`, `status`.
- `user_school_roles`: `user_id`, `school_id`, `role`, `is_active`.

The invitation workflow currently creates the Auth user and then separately writes membership, profile, role-specific teacher/guardian/student rows and an audit row. It does not consistently check every profile/audit write error. This is a release blocker: the rebuilt backend should use one transaction-backed onboarding RPC or a durable idempotent saga with explicit compensation, and it must never return success if required profile, membership or audit writes fail.

### 17.2 Academic setup and result generation

- `schools`: setup reads and updates `email`, `phone`, `address`, `city`, `country`; school creation also writes `name`, `slug`, `school_code`, `status`.
- `academic_years`: `school_id`, `name`, `start_date`, `end_date`, `is_current`, `status`. Creating a current year first clears the current flag on other years in that school.
- `terms`: `school_id`, `academic_year_id`, `name`, `sequence_number`, `start_date`, `end_date`, `status`.
- `class_levels`: `school_id`, `name`, `code`, `sequence_number`.
- `student_subject_results`: generator reads and writes `school_id`, `student_id`, `academic_year_id`, `term_id`, `class_id`, `subject_id`, `percentage`, `grade_band_id` and the other result fields from the generator payload.
- `report_cards`: generator uses `school_id`, `student_id`, `academic_year_id`, `term_id`, `class_id`, `overall_percentage`, `overall_grade`, `status`, `generated_at`, `approved_at`, `approved_by`, `published_at`, `updated_at`.
- `report_card_subjects`: `report_card_id`, `subject_id`, `percentage`, `grade`.

Result generation currently performs many sequential writes, deletes old report-card subject rows and updates/inserts result rows without one encompassing transaction. It may leave a partial result set if a later operation fails. The baseline must be paired with a transaction-backed result-generation function or an equivalent atomic server operation, with published report cards immutable except through a controlled correction process.

### 17.3 Teacher operations

- `assessments`: teacher score route reads `id`, `class_id`, `academic_year_id`, `maximum_score`, `weight_percentage`, `status`, scoped by `school_id` and `teacher_id`.
- `student_scores`: writes `school_id`, `assessment_id`, `student_id`, `raw_score`, `percentage_score`, `weighted_score`, `teacher_remark`, `entered_by`, `updated_at`.
- `teacher_assignments`: attendance route checks `id`, `academic_year_id`, `term_id`, `class_id`, scoped by `school_id`, `teacher_id`, `status`.
- `attendance_sessions`: `school_id`, `academic_year_id`, `term_id`, `class_id`, `attendance_date`, `recorded_by`, `status`.
- `attendance_records`: `school_id`, `attendance_session_id`, `student_id`, `status`, plus optional remark/created timestamp fields referenced by portal loaders.

The existing integrity migration defines score uniqueness on `(school_id, assessment_id, student_id)`. The score upsert must use that exact conflict target. The main-branch route currently uses the narrower old target; consolidated draft PR #6 updates it, but the database unique index must be recreated in `eschool` before deployment.

Attendance session creation and attendance-record insertion are also currently separate writes with compensating delete. The rebuilt implementation should make session and records atomic, and database constraints must enforce that every record's student and session belong to the same school.

### 17.4 Announcements and subscriptions

- `announcements`: `school_id`, `created_by`, `title`, `message`, `audience_scope`, `audience_roles`, `class_id`, `priority`, `status`, `publish_at`, `expires_at`.
- `announcement_notifications`: `announcement_id`, `user_id`, and portal-read fields `read_at`, `created_at`. The school tenant is currently derived through the announcement relation; a redundant `school_id` should be added only if composite FKs and consistency enforcement are implemented.
- `school_applications`: `school_name`, `school_code`, `contact_name`, `contact_email`, `contact_phone`, `address`, `city`, `country`, `notes`, `status`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`.
- `subscription_plans`: `name`, `code`, `description`, `billing_cycle`, `price`, `setup_fee`, `trial_days`, `grace_period_days`, `features`, `currency`, `max_students`, `max_teachers`, `is_active`, `updated_at`.
- `school_subscriptions`: `school_id`, `plan_id`, `status`, `starts_at`, `ends_at`, `amount`, `currency`, `notes`, `created_by`, `updated_at`.
- `subscription_payments`: `school_subscription_id`, `school_id`, `amount`, `currency`, `payment_date`, `payment_method`, `reference`, `period_start`, `period_end`, `status`, `notes`, `recorded_by`.

Public school application submission currently performs a read-before-insert duplicate check (same school name/contact email in the prior 24 hours). That is race-prone and has no database uniqueness/idempotency enforcement. Add a database-backed idempotency/deduplication strategy and rate limiting before exposing this route. Subscription assignment currently cancels previous active subscriptions and inserts the replacement in separate writes; this must become a transaction to prevent a school ending with no active subscription after partial failure.

### 17.5 Database integrity baseline

At minimum, the schema must encode same-tenant composite relationships, not only independent UUID foreign keys. Examples:

- `(school_id, student_id)` parent keys for students.
- `(school_id, class_id)`, `(school_id, teacher_id)`, `(school_id, subject_id)`, and `(school_id, academic_year_id)` composite parent keys where child records reference those entities.
- Composite foreign keys from scores to assessments and students, attendance records to sessions and students, report-card subjects to report cards, and student/guardian links to both tenant-owned parents.
- Uniqueness for active memberships, student/year enrolment, student/assessment scores, report card per student/class/year/term, attendance session per class/year/term/date, and attendance record per session/student.
- Check constraints for role names, lifecycle states, grade bands, score ranges, billing cycles, currency codes and date/time intervals.

Do not create the executable baseline from these field samples alone. Every remaining page query, embedded relationship select, write payload, enum/check value and RPC must be reconciled first.


## 18. Remaining API route contract pass (7 December 2026)

Additional full route inspection confirms the following fields and access relationships.

### 18.1 School and academic administration

- `subjects`: `school_id`, `name`, `code`, `description`, `status`.
- `classes`: `school_id`, `academic_year_id`, `class_level_id`, `name`, `code`, `capacity`, `status`.
- `student_enrollments`: `school_id`, `student_id`, `academic_year_id`, `class_id`, `enrollment_status`, `promotion_status`, `completed_at`.
- `teacher_assignments`: `school_id`, `teacher_id`, `academic_year_id`, `term_id`, `class_id`, `subject_id`, `assignment_type`, `status`.
- `school_calendar_events`: `school_id`, `academic_year_id`, `term_id`, `title`, `description`, `event_type`, `starts_at`, `ends_at`, `class_id`, `created_by`, `status`.
- `class_timetable_entries`: `school_id`, `academic_year_id`, `term_id`, `class_id`, `subject_id`, `teacher_id`, `day_of_week`, `start_time`, `end_time`, `room`, `created_by`, `status`.

The timetable route currently inserts client-supplied class, subject, teacher, year and term IDs without validating all of their same-school relationships before insert. The database must enforce these relationships using composite foreign keys; server-side validation should be added before release as well.

### 18.2 Support and notifications

- `support_tickets`: `school_id`, `created_by`, `ticket_number`, `subject`, `category`, `priority`, `description`, `status`, `last_response_at`, `updated_at`.
- `support_ticket_messages`: `ticket_id`, `sender_id`, `sender_role`, `message`, `is_internal`, plus created timestamp.
- `announcement_notifications`: portal inbox selects `id`, `read_at`, `created_at` and joins announcement `id`, `title`, `message`, `priority`, `status`, `publish_at`, `expires_at`. Read-state updates are constrained to the current user.
- `audit_logs`: routes write `school_id`, `user_id`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`, `reason`, `metadata`.

Ticket messages inherit tenant scope from the ticket. Enforce that relationship in RLS and, where practical, in composite foreign keys. A user must not be able to create an internal message by setting `is_internal` or `sender_role` in an ordinary school-user request.

### 18.3 Platform settings and RPC

The Super Admin settings endpoint updates `platform_settings.value`, `updated_by`, `updated_at` for a fixed allow-list of keys. It calls `refresh_assessment_reminders()` when the `assessment_reminder_days` setting changes.

The exact function definition is not present in the accessible source migrations or the currently connected database. Do not create a guessed stub. Either recover its original definition and side effects or redesign the reminder workflow explicitly before releasing this endpoint. All other platform settings reads/writes must be restricted by role and by setting key; non-admin analytics reads should use a dedicated safe view or function.

### 18.4 Data-model inconsistency requiring resolution

The invitation route creates a teacher row with `employment_status = 'active'`, while teacher attendance and assessment status routes test `teachers.status = 'active'`. The page loaders also reference teacher status. The canonical model must choose one lifecycle field or define clear separate semantics, then update all reads and writes consistently. Do not assume both fields exist merely to silence queries.

Similarly, school applications use `rejected` as a review outcome, while earlier status samples and notes have also used `declined`. Choose one enum/check value and migrate every UI, API and report to it.

### 18.5 Atomicity and data integrity blockers confirmed

- Guardian linking clears the current primary guardian and then inserts/updates another relationship in separate operations. Use a transaction and a partial unique index for one primary guardian per student.
- Enrolment promotion completes an existing active enrolment and creates a new one in separate writes. Make promotion atomic and enforce one active enrolment per student/year.
- Teacher assignment checks for duplicates before insert; enforce a unique active assignment key in the database.
- School application approval creates the school and then updates the application separately. Move both operations into one transaction-backed function.
- Report generation and subscription changes have already been identified as multi-step workflows and must be atomic.
- Support ticket replies insert the message and then update ticket status separately. Use a transaction for the message/status update and audit event.
- Critical audit inserts are ignored in several routes. Decide which business operations require mandatory audit evidence and fail closed or transactionally record the audit for those operations.

These are not merely column-name issues; they are consistency and security requirements that must shape the database API before production use.


## 19. School-admin page relationship contract (7 December 2026)

Page-level embedded selects confirm the following relationship graph and fields:

- `students` → `student_enrollments` → `academic_years` and `classes`; student list uses `student_number`, `admission_number`, `first_name`, `last_name`, `status`, `created_at`.
- `teachers` → `profiles`; assignment rows embed `teachers`, `academic_years`, `terms`, `classes`, `subjects`.
- `guardians` → `profiles`; `student_guardians` embeds guardians and students, and reads `relationship`, `is_primary`, `can_receive_notifications`.
- `classes` → `academic_years` and `class_levels`; class UI reads `code`, `capacity`, `status`.
- `assessments` → `classes`, `subjects`, `teachers` → `profiles`, and `student_scores`. Assessment review uses `created_at`, `assessment_date`, `maximum_score`, `weight_percentage`, `status`.
- `attendance_sessions` → `classes`, `terms`, and `attendance_records`; attendance review reads per-record `status`.
- `report_cards` → `students`, `classes`, `terms`; report-card review reads `overall_percentage`, `overall_grade`, `class_position`, `status`, `created_at`.

These embedded joins require actual foreign keys with unambiguous relationship names. When a tenant-owned table references another tenant-owned table, create composite tenant foreign keys and index both the referenced and referencing columns. Do not rely on Supabase relationship inference from UUID columns alone if it can produce ambiguous or cross-school relationships.

The current schema specification now includes the API write fields and these page relationship fields, but a final complete column matrix still requires a final pass across the remaining Super Admin, teacher, parent and student page loaders, plus the support and analytics pages.


## 20. Remaining portal read contracts (7 December 2026)

The teacher, parent, student, Super Admin and analytics loaders add these confirmed field requirements and embedded relationships.

### Teacher portal
- `teacher_assignments` embeds `classes(name)` and `subjects(name)`; it reads assignment year/term/class/subject IDs and active status.
- `student_enrollments` embeds `students(first_name,last_name,student_number)` for assigned classes.
- `school_calendar_events` embeds `classes(name)`.
- `class_timetable_entries` embeds classes, subjects and teachers → profiles.
- `announcements` embeds classes; `announcement_notifications` embeds announcements.
- `teacher_remarks` embeds students.
- Teacher analytics reads `assessments`, `student_scores.percentage_score`, `attendance_records` joined to attendance sessions, and the two approved platform settings.
- Assessment authoring reads `assessment_categories(name,default_weight,academic_year_id,term_id)`.

### Parent and student portals
- Parent portal resolves guardian through `guardians.profile_id`, links via `student_guardians`, and reads linked student `id`, `first_name`, `last_name`, `student_number`.
- Parent report cards include `overall_percentage`, `overall_grade`, `class_position`, `attendance_percentage`, `promotion_status`, `general_remark`, `status`, `published_at`, `created_at`, academic year, term, class and subject breakdowns.
- Student portal resolves the student by `students.profile_id` and reads identity fields, active enrolment, class/year, teacher assignments, subjects, assessments and own student scores.
- Student assessment rows require `raw_score`, `percentage_score`, `weighted_score`, `teacher_remark`; only published assessments and the signed-in student's own score may be visible.
- Parent/student timetable and calendar queries require audience filtering so a class-specific event does not leak to unrelated families or students.

### Super Admin and platform analytics
- School directory reads `schools` identity, contact, status and created timestamp.
- Applications directory reads application contact and review state.
- Subscription directory joins schools and subscription plans; plans expose full configuration to Super Admin only.
- Platform-user directory joins `user_school_roles` to profiles and schools.
- Audit viewer joins audit actors to profiles and schools.
- Platform analytics aggregates schools, memberships, students, teachers, classes, assessments, attendance, subscriptions, payments, scores, report cards, subjects, terms and academic years.
- Support dashboard joins `support_tickets` with `support_ticket_messages`.

### Additional confirmed columns
- `students`: `profile_id`, `student_number`, `admission_number`, `first_name`, `middle_name`, `last_name`, `date_of_birth`, `gender`, `admission_date`, `status`, `created_at`.
- `teachers`: `profile_id`, `teacher_number`, `status`, `employment_status`, `specialization`, `created_at`.
- `guardians`: `profile_id`, `first_name`, `last_name`, `phone`, `email`, `status`, `occupation`, `address`, `created_at`.
- `report_cards`: `attendance_percentage`, `promotion_status`, `general_remark`, `class_position`, `published_at`.
- `student_scores`: `percentage_score` is required by analytics and student views in addition to raw and weighted scores.
- `audit_logs`: Super Admin viewer also requires `created_at` and profile/school relationship joins.

**Remaining caveat:** the exact complete schema still needs the final support and super-admin page reads, the full parent report-card branches, all reusable client-side mutation payloads, and a check of generated types or the original database dump. Do not mark the column matrix complete yet.


## 21. Supabase platform change relevant to the release (verified 7 December 2026)

Supabase's 28 April 2026 breaking-change notice states that by 30 October 2026 the default for all projects is that new tables are no longer automatically exposed to the Data API. New tables require explicit grants to become reachable. This reinforces the E-School release requirement: do not rely on implicit grants or assume that adding `eschool` to Exposed Schemas alone enables the app.

The official Supabase custom-schema guide requires:
1. Add `eschool` to Project Settings → Data API → Exposed schemas.
2. Grant schema USAGE to the intended API roles.
3. Grant the minimum object privileges needed on tables, routines and sequences.
4. Use `db: { schema: "eschool" }` or per-query `.schema("eschool")` in supabase-js.

The official API security guide makes clear that grants determine whether a role can reach an object and RLS determines which rows it can access. These must be designed and deployed together. For this application, do not copy the broad example grants from the general guide: the approved target is no anon access and minimum authenticated/service-role privileges after policy tests.

References:
- https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- https://supabase.com/docs/guides/api/using-custom-schemas
- https://supabase.com/docs/guides/api/securing-your-api


## 22. Release-preparation fixes added after the route audit

The consolidated draft PR now also hardens two school-admin write routes:

- Timetable creation validates that the selected academic year, class, subject, optional term and optional teacher belong to the caller's school; it checks that the class belongs to the selected year, the term belongs to the same year, the class and subject are active, and the day/time range is valid before inserting.
- Calendar-event creation validates optional year, term and class references against the caller's school, checks term/class alignment to the selected year, and rejects invalid event date ranges.

These route validations are defence in depth only. The final database still must enforce the same-school composite foreign keys and date/time checks so privileged or future code paths cannot bypass them.

The teacher invitation path now initializes both teacher status fields to active. Their intended meanings in the baseline are:
- `status`: application access/eligibility state used by teacher portal workflows.
- `employment_status`: employment lifecycle state used by school administration and staffing views.

The schema should constrain these fields independently and the UI/API must not treat one as a substitute for the other.


## 23. Announcement delivery and security-event findings

### Announcement delivery
The announcement recipient resolver now fails closed when any required recipient lookup fails instead of silently returning an incomplete recipient list. Class-scoped recipient resolution also honours the requested role list, so a teacher's student/parent announcement is not also delivered to teachers and school administrators unless those roles are explicitly included.

Both teacher and school-admin announcement routes now:
- validate title/message and future expiry date;
- validate class ownership for school-admin class announcements;
- check recipient-resolution errors;
- check notification insert errors;
- record a corresponding audit event;
- attempt rollback rather than returning false success when notification or audit writes fail.

This is still compensating logic, not a substitute for a transaction. The database release should provide a transaction-backed announcement publication function that creates the announcement, resolves recipients, inserts notifications and writes audit evidence atomically.

### Notification tenant model
The current write payload for `announcement_notifications` contains `announcement_id` and `user_id`, not a `school_id`. The preferred baseline is therefore to derive tenant scope through the referenced announcement, with an FK to the announcement and a unique key on `(announcement_id, user_id)`. RLS must require the current user to be the notification recipient and must ensure the referenced announcement is visible to that user. Do not add a mandatory redundant `school_id` unless all inserts, composite FKs and RLS policies are updated consistently.

### Public security-event route
The unauthenticated `login_failed` security-event endpoint writes through the service-role client and accepts an email value for attribution. It currently has no application-level rate limit. Before release, constrain payload size and email length, apply rate limiting (edge/WAF or a dedicated private database mechanism), and ensure public events cannot flood the append-only audit log. Authenticated security events must continue to derive identity from the Auth session, never from caller-supplied user IDs or email.


## 24. E-School → DVL Management Hub integration alignment

The earlier Management Hub integration PR #2 originally targeted E-School billing tables in `public`. This conflicts with the selected `eschool` schema boundary. The integration branch has now been updated to:

- capture changes from `eschool.school_subscriptions` and `eschool.subscription_payments`;
- store the event outbox in `eschool.eschool_dvl_event_outbox`;
- expose only a service-role-executable claim function;
- revoke outbox table privileges from `PUBLIC`, `anon` and `authenticated`;
- configure the Edge Function Supabase client to target `eschool`.

PR #2 has been converted to draft. It must not be merged, migrated or deployed until the E-School baseline exists and the event capture/replay tests pass. It exports only platform subscription/payment facts and does not create Management Hub ledger entries.


## 25. Access resolution and subscription fail-closed corrections

The consolidated draft now corrects two additional access-control edge cases:

- `getPrimaryRole()` no longer blocks a trusted platform `super_admin` because that user also has multiple school memberships. The multi-school selection guard remains in force for non-super-admin users.
- `requireSchoolOperational()` now distinguishes a genuine "no subscription record" result from a database lookup error. A missing subscription remains an explicit allowed state under the existing product behaviour; a failed subscription query now fails closed instead of silently allowing school operations.

These checks still require integration tests using synthetic accounts and injected query failures before the PR can be merged.


## 26. Legacy project access verification

A fresh read-only Supabase project-detail request for the historical project reference `ialobcshxbesmncngixx` returned a permission error. This confirms that the connected Supabase identity cannot inspect or recover that project through the current integration. It does not prove that the former project was deleted. The baseline must therefore continue to be treated as a reconstruction from accessible source evidence until an authorized schema dump or backup is supplied.


## 27. Public failed-login event protection (7 December 2026)

The unauthenticated `login_failed` security-event endpoint is protected by a database-backed fixed-window limiter. The implementation adds `eschool.api_rate_limits` and the SECURITY INVOKER function `eschool.consume_api_rate_limit(text,integer,integer)`.

- Default policy: 8 failed-login event writes per source IP per 15-minute window.
- The server computes an HMAC-SHA256 bucket key using the server-only Supabase service-role secret; raw IP addresses are not persisted in the limiter table.
- The limiter operation is atomic through a single PostgreSQL upsert, so concurrent serverless requests share the same counter.
- The limiter table has RLS enabled; direct table privileges are revoked from `PUBLIC`, `anon` and `authenticated`, and explicitly granted only to `service_role`. The function is SECURITY INVOKER, and EXECUTE is revoked from all browser roles and granted only to `service_role`.
- Invalid/missing source IP, missing limiter function, or limiter database errors fail closed with a service error; over-limit requests return HTTP 429.
- Request bodies are capped at 2 KiB. Authenticated event identity is derived from Supabase Auth, not caller-supplied email or user IDs.

The migration is committed to the backend feature branch but has **not** been applied to the shared Supabase project. It depends on the already-created `eschool` schema and must be included in the reviewed baseline/migration replay. The `eschool` schema must be added to the Data API exposed-schema list for server-side RPC use while preserving zero schema/table/function access for `anon` and `authenticated` until their complete RLS/grant design is approved.


## 28. Public school application abuse protection

The public school application endpoint now consumes a separate HMAC bucket through the same private `eschool.consume_api_rate_limit` function:

- 3 submissions per source IP per 60-minute window.
- Bucket namespace is `public-school-application`, separate from failed-login events.
- The request body remains capped at 16 KiB and each field has a maximum length.
- Missing source IP, missing secret or limiter database failure returns HTTP 503; excess submissions return HTTP 429.
- The limiter stores only HMAC bucket keys and periodically removes buckets idle for more than 30 days.

The endpoint still performs a read-before-insert duplicate check. That check is not race-proof by itself. The final baseline must add a database-enforced duplicate/idempotency strategy after the business rule for repeat applications is confirmed. The Vercel proxy's source-IP header behavior must be verified before production.


## 29. Additional privileged-route hardening

The current feature branch adds explicit database-error handling and audit-result checks to these routes:

- School setup: uses the shared role resolver, validates request size and date ranges, checks reads/writes/audits, and attempts rollback for failed year/term/level creation.
- Student enrolment: validates all school-owned references and lookup errors, checks class capacity query errors, and compensates if replacing an active enrolment fails.
- Teacher assignments: validates teacher/year/class/subject/term references and lookup errors, checks audit writes, uses conditional status updates, and treats DELETE as a soft deactivation to preserve historical references.
- Teacher assessment creation/submission: validates assignment and term ownership, scoring configuration, active enrolments and score counts; status transitions are conditional and audit errors are surfaced.
- Teacher score submission: bounds payload size and row count, rejects duplicate student IDs and invalid score values, checks enrolment lookup errors and audit errors.
- Teacher attendance: bounds payload size and row count, validates complete class attendance, checks all prerequisite reads and writes, and compensates on record/audit failures.

These are defensive application checks, not a replacement for database transactions, same-school composite foreign keys, unique constraints or RLS. In particular, audit failures after score, assessment or status writes are reported explicitly but require a transaction-backed function for atomic rollback.


## 30. Platform administration and billing route hardening

Additional changes now cover platform-level privileged operations:

- School application approval/rejection uses conditional pending-state transitions to prevent double review, validates contact details, and checks school cleanup/audit failures.
- Direct school creation validates fields and records an audit event.
- Subscription plan creation and availability changes validate currency, cycle, pricing and limits; audit outcomes are checked and availability updates are conditional.
- Subscription payment recording validates currency/date/period, checks subscription lookup errors and surfaces audit failures with the created payment identifier.
- Subscription status updates now use a conditional status transition to detect concurrent changes.
- Support ticket status/priority/reply actions check lookups and writes, record audit events, and attempt compensation if audit persistence fails.
- Platform user enable/disable checks role/profile lookups, restores profile/role state on partial failure, and checks audit outcomes. Password resets preserve existing Auth user metadata and require a 12–256 character temporary password.
- Platform settings validate category-specific types and bounds, check existing settings, compensate on partial updates, refresh assessment reminders when configured, and audit the final change.

These changes still do not make multi-table operations transactionally atomic. The final database baseline must provide transactional functions for user lifecycle, school approval, subscription replacement, support replies and platform settings where strict atomicity is required.


### Vercel source-IP header verification

Vercel's current Request Headers documentation identifies `x-forwarded-for` as the public client IP and states that Vercel overwrites this header to prevent IP spoofing. This supports the limiter when requests reach the deployment directly through Vercel. If a separate reverse proxy is later placed in front of Vercel, re-verify its trusted-proxy configuration because Vercel documents that it does not forward arbitrary external client-IP values by default.

Reference: https://vercel.com/docs/headers/request-headers


## 31. Student, guardian and timetable/remarks write controls

The current branch additionally hardens these operations:

- Student creation uses the shared school-admin role resolver, bounds request size and identity fields, validates date values, records an audit event and rolls back the student row if audit persistence fails.
- Guardian relationship create/update/delete verifies school ownership, checks lookup/write errors, preserves prior primary-guardian state during compensation, and audits the relationship lifecycle.
- Calendar event and timetable entry create/delete now write audit evidence and attempt rollback/restoration when audit writes fail. Existing school/year/term/class and date/time validation remains in place.
- Teacher remarks verify active teacher, assignment, term and active student enrolment, bound remark length and check the audit write; failed audit triggers removal of the newly created remark.

These operations still need same-school composite foreign keys, uniqueness constraints (including one primary guardian per student where that is the business rule), transaction-backed writes and synthetic multi-school integration tests.


## 32. Academic structure and platform school administration

- Academic subject/class creation and activation changes now use the shared school-admin role resolver, validate school/year/class-level ownership, check read/write failures and audit outcomes, and compensate for audit failure.
- Platform school profile/status changes now validate input, use a conditional update to detect concurrent changes, write an audit event, and attempt restoration if audit persistence fails.
- School administrator account updates verify role membership and Auth identity, preserve existing user metadata when setting the password-change flag, and check audit outcomes. Administrator removal is a soft deactivation of the school role; the Auth identity is retained to preserve identity and audit traceability.

These endpoints still require database uniqueness constraints for school code/slug and composite same-school foreign keys, plus transactional functions for fully atomic changes.


## 33. School support workflow

School support ticket creation and school-admin replies now validate bounded inputs, verify ticket ownership through the authenticated school context, check read/write failures, record audit events and compensate for failed audit writes. Ticket identifiers use random UUID-derived suffixes rather than a short Math.random token. Category and priority remain bounded strings to preserve configured values until the canonical enum/catalogue is verified.


## 34. Forced password-change lifecycle

The shared role resolver redirects users with the workflow-only Auth metadata flag `must_change_password=true` to the password-change page. The password-change UI now requires at least 12 characters, preserves existing user metadata, clears the flag after a successful change, and emits an authenticated `password_changed` or `password_recovered` security event. The security-event endpoint now accepts the recovery event only for an authenticated user. The account password API also clears the flag and enforces the same minimum.

The metadata flag is not an authorization claim and must never be used in RLS or privileged access decisions.


## 35. Build reproducibility and dependency lock

The repository currently has no committed package lockfile. The CI workflow therefore uses `npm install` and describes this as transitional; it runs TypeScript and production build checks but does not execute automated integration tests. A local attempt to generate a lockfile could not reach the npm registry and no lockfile was fabricated.

Before production release:
- Generate and commit `package-lock.json` from the canonical repository environment.
- Replace CI `npm install` with `npm ci`.
- Pin dependency versions and review the resolved dependency tree for security advisories.
- Add automated tests for the database-backed functions and route-level tenant isolation; the current RLS test plan is a required test specification, not evidence that tests have already run.

## 36. Consolidated current-state reconciliation (7 December 2026)

This section supersedes earlier route-audit observations where subsequent sections/commits corrected the application code.

### Completed in the current draft branch
- The invitation route now checks required profile, membership, role-specific and audit writes and attempts dependency-ordered compensation if Auth provisioning is followed by a database failure.
- Timetable and calendar routes now validate school/year/term/class references and date/time inputs before writes; create/delete operations check audit writes and attempt rollback/restoration.
- Announcement publishing now checks recipient resolution, notification insertion and audit insertion, with compensating cleanup.
- Student creation, student enrolment, guardian links, teacher assignments, teacher remarks, attendance, teacher scores, teacher assessments, report-card transitions, school setup, academic structure, school support, platform schools, school applications, subscription plans/payments/status, platform users and platform settings now have additional input validation, explicit database error handling, audit checks and/or conditional state transitions.
- Teacher assignment and school-administrator membership removal now preserve rows as inactive rather than hard-deleting historical membership/assignment records.
- First-login password changes now enforce the 12-character minimum, preserve Auth metadata and clear the must_change_password workflow flag. Password recovery security events are accepted only for authenticated users.
- The API code uses a database-backed rate-limit RPC for public failed-login security-event submissions and the public school application endpoint (three applications per source IP per hour). The separate Super Admin application-management endpoint is authenticated and does not use this public limiter. The migration and RPC are committed but not active in the shared database.

### Verified release state
- Canonical backend PR: #6, branch fix/eschool-backend-contract-alignment, still draft.
- Latest tested head at this checkpoint: 83d6d09d73bcab643be6d6bee11f51bff71a9351; GitHub Actions verify completed successfully, including TypeScript type-check and Next.js production build.
- The CI workflow is a build/typecheck gate only; no automated database integration or RLS tests currently run.
- The current shared DVL Projects database still has zero tables and zero routines in eschool. No application baseline or rate-limit migration has been applied. Existing DVL schemas/data were not modified.
- service_role has eschool schema USAGE; anon and authenticated do not. The Data API exposed-schema configuration has not been changed.
- The rate-limit RPC requires eschool to be exposed to PostgREST for server-side service-role RPC calls. That exposure must be coordinated with reviewed grants and RLS; do not enable broad browser access as a shortcut.
- The historical E-School database remains inaccessible to the connected Supabase identity; the 38-table model is still a reconstruction from repository source.
- Vercel documents that it overwrites x-forwarded-for with the public client IP for direct Vercel traffic. This supports the limiter on direct Vercel requests; a later external reverse proxy would require a new trusted-proxy review.
- The repository still has no package lockfile. CI uses npm install; a lockfile must be generated in the canonical repository environment and CI changed to npm ci before production.

### Still blocking production
1. Complete the exact 38-table DDL: columns/types/defaults, enums/check constraints, indexes, triggers, composite same-school foreign keys, storage and realtime requirements.
2. Recover or deliberately redesign refresh_assessment_reminders(); do not invent a stub.
3. Build transaction-backed database functions for result generation, announcement publication, attendance session+records, enrolment promotion/capacity, primary guardian changes, school application approval, subscription replacement/payment audit, support replies and platform settings/audit.
4. Apply reviewed grants and RLS to every exposed table; test positive and negative access with synthetic users from multiple schools and each role.
5. Replay the complete migration series against an isolated empty database, run SQL/advisor checks, and only then apply it to the shared project.
6. Add executable integration tests, lock dependencies and use npm ci.
7. Verify the preview and production environment variables, schema exposure and server-only service-role secret before deployment.

No production release, PR merge or database migration is authorized by this status note.

**Auth configuration requirement:** set the Supabase Auth minimum password length to 12 (and the chosen password-strength policy) at the project level before release. The UI and server route checks are defence in depth; they do not replace Auth's server-side password policy for clients that call the Auth API directly.


## 37. Shared Supabase project security-advisor boundary

A fresh Supabase advisor scan of the shared DVL Projects project reported existing findings in the pre-existing `public`, `dvl_connect` and `dvl_connect_private` schemas, including SECURITY DEFINER RPCs executable by browser roles and leaked-password protection disabled at the shared Auth-project level. These findings are not E-School objects and this backend branch does not alter them.

Do not bulk-revoke grants, rewrite shared functions, or change the project-wide Auth password policy as part of E-School migration without an owner-approved cross-venture impact review. Before production, the DVL platform owner should review the exposed functions individually, confirm intended public RPCs and add explicit least-privilege grants. E-School must keep all privileged operations server-only and must not inherit permissive grants from other schemas.


## 38. Results generation and report-card status hardening

The term-results API now refuses to overwrite any existing report cards or subject results for the selected class/year/term. It inserts result rows and report cards as new records, tracks every inserted identifier, and attempts dependency-ordered cleanup if a later result/card/subject/audit write fails. This prevents a failed run from silently leaving a partially regenerated set in the normal failure path. It is still compensating application logic, not a database transaction; concurrent generation remains blocked by the required unique constraints and transaction-backed RPC before production.

Report-card approval/publication now uses a conditional status update to detect concurrent transitions, checks the audit insert, and attempts to restore the exact previous status timestamps if audit persistence fails. Student-enrollment status updates similarly restore the prior status, promotion status, completion date and update timestamp when audit logging fails.

## 39. Server-only role resolution and zero browser-schema access

The shared Supabase role resolver previously queried user_school_roles through the authenticated SSR client. That conflicts with the chosen schema boundary where authenticated and anon have no eschool schema USAGE. The role resolver now first verifies the user with Supabase Auth, then resolves only that verified user's active memberships through the privileged server-side client. The privileged client is marked with Next.js server-only to prevent accidental client-bundle imports.

This is an intentional server-side trust boundary: never accept a user ID from request input for this lookup; always use the ID returned by auth.getUser(). All browser access to school data remains denied until an explicit least-privilege browser data-access design and RLS policy set is reviewed. Server routes/pages using the service role must enforce school/role scope in application logic and have dedicated authorization tests.
## 40. Server-rendered data-access migration

Server-rendered dashboard pages and the remaining database-backed API handlers now use the protected server-only admin client instead of the authenticated SSR Data API client. This includes school, teacher, student, parent and platform dashboards, account-profile reads, announcement inbox/read actions, platform settings, calendar, timetable and school-support operations. Authenticated SSR clients remain only where needed to call Supabase Auth (session verification and password operations); the public landing page also verifies the Auth session before resolving a role through the server-only membership lookup.

Because the admin client bypasses RLS, every page/API query must enforce the verified actor's school and/or user scope in its query predicates after getPrimaryRole or auth.getUser. Platform-wide queries are allowed only after the super_admin role check. This is a deliberate server-only data plane; do not expose the service key or admin client to client components. The browser Supabase client is for Auth flows only until a separately reviewed browser data-access/RLS contract is introduced.

## 41. Repository migration-history reconciliation

The three E-School schema-boundary versions already recorded in the shared Supabase migration history were missing from the Git repository. Idempotent SQL files have now been added under their matching remote versions/names:
- 20261206203207 — eschool_schema_boundary
- 20261207085537 — eschool_server_access_boundary
- 20261207101337 — eschool_server_schema_access

These are reconstructed, idempotent definitions aligned to the verified live state (schema exists; browser roles have no schema/object access; service_role has USAGE but not CREATE). They are not represented as byte-for-byte recovery of the original migration SQL. They are committed to the feature branch so local migration history can be reconciled with the remote history. The later rate-limit migration remains unapplied.


## 42. Legacy migration isolation

The two pre-existing 2026-08 SQL files were targeting the old public-schema E-School foundation. One assumes public audit tables/functions and Auth triggers already exist; the other adds indexes conditionally to public tables. Neither version is present in the current shared Supabase migration history, and neither is a valid fresh-install E-School baseline for the current eschool namespace.

They have been preserved verbatim under supabase/legacy-migrations/ and removed from the active supabase/migrations chain. This prevents a clean migration replay from attempting obsolete public-schema changes before the new baseline exists. They remain historical reference material only and have not been applied or executed against the shared DVL project.

## 43. Assessment score submission and review rollback

Teacher score submission now snapshots the previous score rows for the target assessment/student batch before upsert. If the required audit insert fails, the route removes the attempted batch and restores the previous rows; any cleanup/restore failure is returned as a reconciliation error. Assessment approval, return and publication now snapshot the previous status and timestamps, use conditional status updates, check audit persistence and attempt restoration if audit logging fails.

These remain compensating multi-statement operations. A transaction-backed RPC is still required to make score batch writes plus audit insertion fully atomic and safe under concurrent submissions.
## 44. Teacher assessment submission and school-profile rollback

Teacher assessment submission now restores the prior status and submission/approval/publication timestamps if the required audit insert fails. School profile updates similarly restore the exact prior email, phone, address, city and country values when audit persistence fails.
Public school application submissions are now recorded in the audit ledger after insert. If audit persistence fails, the new application is deleted; incomplete cleanup is surfaced as a reconciliation error. Public submissions remain rate-limited by the database-backed HMAC bucket.

The CI workflow now runs scripts/verify-migration-chain.mjs before type-check/build. It asserts that the three remote schema-boundary versions and rate-limit migration are present in order, version prefixes are unique, and the archived legacy public-schema migrations have not been reintroduced into the active chain.


## 45. Shared-project migration ownership warning

The connected Supabase project contains many existing DVL venture migrations (Ecofarms, EziGo and DVL Connect) that are not represented in this E-School repository. Restoring the three E-School boundary files aligns those specific versions only; it does not make this repository a complete migration source for the shared project.

Do not run `supabase db push`, `supabase migration repair`, or a full migration replay from this repository against the shared DVL project. That could create false drift or omit other ventures' schema history. Before any shared-project migration, consolidate the full project migration history into its canonical repository or use a verified isolated database and a carefully scoped E-School-only migration procedure. The rate-limit migration and future baseline must remain unapplied until this is resolved.

## 46. Auth password-reset audit intent

Platform password reset is an external Supabase Auth mutation and cannot be rolled back to the prior password. The route now writes an immutable reset-request audit event before calling Auth, refuses to attempt the reset if that intent event cannot be recorded, then writes a separate completed/failed outcome event. If the completion event fails, the prior intent event remains as evidence and the API explicitly requires reconciliation rather than implying a fully audited success.
Teacher assignment creation now removes the newly inserted assignment if its audit insert fails. Assignment status changes and soft deactivation now restore the previous status and updated_at when audit persistence fails; historical assignments remain soft-deactivated on successful removal.

## 47. Subscription payment audit intent

Subscription payments are financial facts and are not deleted as a compensating response to audit failure. The route now writes an immutable payment-recording intent before inserting the payment, then writes a separate completed/failed outcome event. If the completion event fails, the payment remains recorded and the intent event remains as evidence; the API returns the payment/attempt identifiers for reconciliation. A transaction-backed payment-plus-audit RPC remains mandatory before production.
## 48. Account profile updates

Authenticated profile edits now enforce bounded JSON input, read the current profile by the Auth-verified user ID, record old/new values in the audit log, and restore the exact previous profile fields/timestamp if audit persistence fails.