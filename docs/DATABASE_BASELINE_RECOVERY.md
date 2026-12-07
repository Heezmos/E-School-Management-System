# E-School database baseline recovery

## Purpose

This note records the database dependencies visible in the current application
source and explains why the committed migrations must not be treated as a
complete fresh-install schema. It is a recovery inventory, not a migration and
not permission to modify a live database.

## Repository and backend observations

- Application: Next.js 15, React 19, TypeScript, Supabase Auth/Postgres.
- Current configured Supabase project reference in `.env.example`:
  `ialobcshxbesmncngixx`.
- The currently connected Supabase workspace does not expose that project.
  Its current existence, ownership, migration history, backups and data status
  therefore remain unverified from this connection.
- The repository contains only two committed migrations:
  - `20260827_strengthen_immutable_audit_ledger.sql`
  - `20260828_access_integrity_constraints.sql`
- The first migration explicitly describes itself as production hardening and
  depends on pre-existing `audit_logs`, `user_school_roles`,
  `current_user_is_super_admin()`, and other database objects. It is not a
  baseline schema.
- The second migration adds indexes only when selected tables/columns already
  exist. It does not create the underlying academic schema.

**Do not apply these two migrations to a new/empty project as a substitute for
recovering the original baseline. Do not reset, truncate, or reseed the
existing project.**

## Database objects referenced by the inspected server-side application

The following inventory was extracted from the API route handlers and shared
server-side libraries on the current `main` branch. It is a source-derived
dependency list, not proof that each object exists in the live database.
Page-level client queries, views, triggers, policies, foreign keys, enum types,
and indirect dependencies may add further objects.

### Identity, tenancy and platform administration

- `profiles`
- `schools`
- `user_school_roles`
- `school_applications`
- `platform_settings`
- `audit_logs`

### School operations and academic structure

- `academic_years`
- `terms`
- `class_levels`
- `classes`
- `subjects`
- `students`
- `student_enrollments`
- `guardians`
- `student_guardians`
- `teachers`
- `teacher_assignments`
- `class_timetable_entries`
- `school_calendar_events`

### Assessment, attendance and results

- `assessment_categories`
- `assessments`
- `student_scores`
- `grading_scales`
- `grade_bands`
- `student_subject_results`
- `report_cards`
- `report_card_subjects`
- `attendance_sessions`
- `attendance_records`
- `teacher_remarks`

### Communications and support

- `announcements`
- `announcement_notifications`
- `support_tickets`
- `support_ticket_messages`

### Subscription and billing administration

- `subscription_plans`
- `school_subscriptions`
- `subscription_payments`

### Referenced database function

- `refresh_assessment_reminders()`

### Additional constraints implied by hardening migrations

The committed hardening migrations also reference:
- `student_guardians(school_id, student_id, guardian_id)`
- `student_enrollments(school_id, student_id, academic_year_id, enrollment_status)`
- `student_scores(school_id, assessment_id, student_id)`
- `report_cards(school_id, student_id, academic_year_id, term_id, class_id)`
- `attendance_sessions(school_id, academic_year_id, term_id, class_id, attendance_date)`
- `attendance_records(attendance_session_id, student_id)`
- `user_school_roles(user_id, school_id, role, is_active, created_at)`

## Recovery sequence

1. Recover access to the original Supabase project and inspect its migration
   history, schema, RLS policies, grants, functions, triggers, storage buckets,
   Auth configuration and backups.
2. Export a schema-only snapshot and preserve a verified backup before any
   proposed changes. Do not include secrets in GitHub.
3. Compare the live schema against the source-derived inventory above and the
   complete UI/client-side query inventory.
4. Recover the original baseline migration from project history, backups or
   prior repository artifacts where possible.
5. If the original baseline cannot be recovered, reconstruct a fresh-install
   migration set from verified application queries and constraints. Review
   every tenant boundary and role check before applying it anywhere.
6. Test the reconstructed migrations in a separate, empty development project.
   Validate RLS with at least two schools and multiple roles, including
   cross-school negative tests.
7. Only after evidence and approval, plan a non-destructive production
   reconciliation. Never overwrite or recreate a live project merely to make
   migration history look clean.

## Security and implementation review items

- The server-side service-role client bypasses RLS. Every route using it must
  first authenticate the caller, verify the active role, and constrain every
  lookup/write to the caller's authorized school.
- Verify role resolution for users with multiple active schools; the current
  shared helper intentionally blocks ambiguous multi-school access until a
  school-selection workflow exists.
- Review all service-role API routes for cross-tenant ID substitution, not
  just client-side filtering.
- Verify that audit writes cannot fail silently on critical mutations and that
  protected audit tables/functions are deployed consistently.
- Verify the `refresh_assessment_reminders()` function and its execution
  permissions before enabling the related platform setting.
- Confirm the production Vercel environment points to the intended Supabase
  project and uses a server-only service-role secret.

## Current status

- Source-derived server-side object inventory: recorded.
- Original Supabase project access from the current connection: unavailable.
- Original database baseline migration in this repository: missing.
- Live schema and migration history: not verified.
- New database project or migrations applied: none.
- Production data changed: none.


## Expanded application query inventory (7 December 2026)

A second pass inspected the school, super-admin, teacher, parent and student page
loaders in addition to the API handlers. It confirms that the application
directly queries the following additional areas:

- School dashboard: students, teachers, classes, guardians, academic years,
  assessments and report cards.
- School setup and timetable: academic years, terms, class levels, school
 calendar events, class timetable entries, classes, subjects and teachers.
- School users: profiles and user-school role assignments.
- Super-admin: schools, school applications, subscriptions, subscription
  plans, payments, support tickets and audit logs.
- Teacher portal: teachers, teacher assignments, classes, terms, subjects,
  assessments, student enrollments, student scores, attendance records,
  announcements, announcement notifications and teacher remarks.
- Parent portal: guardians, student-guardian links, student enrollments,
  attendance records, announcements/notifications, report cards and teacher
  remarks.
- Student portal: student enrollments, classes, assessments, scores,
  attendance records, announcements/notifications, report cards, timetable
  entries and teacher remarks.

The combined source-derived inventory currently covers 38 distinct tables
across identity/tenancy, school operations, academics, assessment/results,
attendance, communications/support and subscriptions. The application also
calls `refresh_assessment_reminders()`.

This is a stronger application dependency inventory, but it is still not a
database specification. Exact column types, defaults, foreign keys, indexes,
triggers, enum definitions, storage usage, realtime subscriptions and all
RLS predicates must be derived from the full source and verified with
role-based tests before a fresh-install baseline is approved.

## Shared-project schema decision

The replacement backend is being prepared inside the existing DVL Projects
Supabase project under a dedicated `eschool` namespace. Existing EziGo,
Ecofarms and DVL Connect schemas/tables are not to be moved or modified.

The namespace has been created with no E-School tables yet. Its API exposure
and grants remain intentionally closed pending the reviewed baseline and RLS
policies. A schema name alone is not a security boundary: the eventual design
must combine explicit grants, RLS on every exposed table, tenant-scoped
authorization, and server-only use of service-role credentials.

EduBridge is planned as a future module within E-School, not a separate
venture or an independently provisioned database.


## Implementation audit: schema and authorization compatibility (7 December 2026)

A further review of the current `main` branch inspected the shared Supabase
client factories, authentication helper, school-operational gate, student
creation route, user-invitation route and public school-application route.

### Findings that affect the `eschool` namespace plan

1. The current application queries tables using the default `public` schema.
   This includes `user_school_roles`, `schools`, `students`,
   `school_subscriptions`, `subscription_plans`, `profiles`,
   `guardians`, `teachers`, `audit_logs`, `platform_settings` and
   `school_applications`. Moving these tables into `eschool` requires an
   explicit, coordinated application refactor. Creating the schema alone will
   not reconnect the existing application.
2. The SSR client uses the publishable key and cookie-backed Supabase Auth.
   Preserve this authentication flow. The admin client uses the service-role
   key and therefore bypasses RLS; it must remain server-only.
3. The school-operational gate uses the service-role client to read school and
   subscription records. Every caller must be authenticated and authorized
   before this privileged lookup, and the school identifier must be derived
   from verified membership rather than trusted from an untrusted request.
4. The user-invitation route uses a service-role client. Its initial role
   lookup uses `limit(1)` without a deterministic school-selection process;
   this is unsafe for users with multiple active roles/schools. It also needs
   strict school-admin scope checks, transactional onboarding, and checked
   audit-write results. The current sequence can leave partially created
   records if later writes fail.
5. The public school-application route uses a service-role client without
   user authentication, which is expected for a public application endpoint,
   but it requires server-side rate limiting/abuse protection and careful
   duplicate handling. Its privileged access must be limited to the specific
   application/settings operations.
6. The student creation route uses the authenticated SSR client and derives
   `school_id` from the caller's active school-admin role. This is a better
   tenant-scoping pattern, but it still depends on correct database RLS and
   role uniqueness/selection.

### Required architecture adjustment

Do not blindly move every table into `eschool` and assume the existing app
will work. First classify objects into:
- E-School-owned tables and functions, which belong in `eschool`;
- Supabase-managed Auth objects, which remain in `auth`;
- shared platform infrastructure, if any, which must have an explicitly
  documented ownership and access contract.

Then update all Supabase queries to target the intended schema, including
server and browser clients, generated types, joins, RPC calls and tests.
Avoid adding `eschool` to the exposed Data API schemas until the full grant
and RLS matrix has been reviewed. If only server-side access is required,
prefer keeping the schema unexposed and using tightly scoped server-side
database access rather than broad browser grants.

### Migration review corrections

- `20260827_strengthen_immutable_audit_ledger.sql` is production hardening,
  not a baseline. It creates public-schema objects and references existing
  audit/auth tables, a super-admin predicate, and the `digest` function.
  It must be adapted and re-reviewed before any use in `eschool`.
- The audit migration creates SECURITY DEFINER functions and event triggers.
  Their owner, fixed search paths, execute grants, caller authorization,
  extension schema, and impact on Supabase-managed Auth tables require
  explicit review. Do not copy them mechanically into a new namespace.
- `20260828_access_integrity_constraints.sql` conditionally creates indexes
  on existing public tables. Its index names and table references must be
  reconciled with the final schema and duplicate-data checks before migration.

### Verified current database state

The connected `DVL Projects` database was queried for the `eschool` schema
using the verbose table listing. It currently returns zero tables. The
namespace remains intentionally empty; no application data tables have been
created and no application connection has been switched over.
