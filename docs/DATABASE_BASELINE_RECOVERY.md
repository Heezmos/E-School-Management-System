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
- New application backend applied additively to `eschool`; no existing venture tables were altered.
- E-School application migrations recorded in the connected DVL Projects database; the source repository is being brought into migration-file parity.
- Production data changed: no existing school or venture records were overwritten.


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

The namespace now contains the initial E-School schema, compatibility objects and role-based RLS policies. The schema is exposed to PostgREST for application access only after grants and table policies were installed. Server, browser and admin Supabase clients now explicitly target `eschool`. This is an initial integration foundation, not a production acceptance test: remaining role-specific pages, service-role routes, tenant integrity constraints and end-to-end workflows still require validation.

EduBridge is planned as a future module within E-School, not a separate
venture or an independently provisioned database.

## Implementation audit: schema and authorization compatibility (7 December 2026)

The current app uses default-schema queries throughout its server, API and
browser-side data paths. It therefore still expects its E-School tables in
`public`. Moving the data objects to `eschool` requires a coordinated code
migration: server and browser clients, joins, generated database types, RPC
calls, page loaders, APIs and tests all need explicit schema targeting.

The service-role client bypasses RLS and is used in multiple admin and teacher
routes. The invitation endpoint currently selects one active role using
`limit(1)` without an explicit school-selection process, creates the Auth
user and then performs several independent writes, and ignores some profile
and audit write errors. The public application endpoint uses privileged
access without login (by design) and requires rate limiting, duplicate-race
protection and narrow operation scope. The school-operational gate also uses
service-role reads, so its callers must authenticate and authorize before the
privileged lookup.

The audit hardening migration creates SECURITY DEFINER functions and event
triggers, including triggers on Supabase-managed Auth tables. It requires a
separate review of ownership, fixed search paths, function execute grants,
extension schema and Auth trigger side effects. The integrity migration
assumes existing public tables and only adds conditional indexes. Neither
migration is a fresh-install baseline.

## Database specification

A detailed source-derived object inventory, tenant key proposal, integrity
rules, service-role review and migration work plan are recorded in
`docs/ESCOOL_DATABASE_SPECIFICATION.md`. That document is the working
specification checkpoint; it is not executable SQL and does not claim the
original production schema has been recovered.

## Latest live database verification

Checks against the connected `DVL Projects` Supabase project
(`dadjxxjqqprzlroltpra`) confirm:

- `eschool` contains the initial schools, roles, academic, student, teacher, guardian, attendance, assessment, fee, subscription, communication and audit tables.
- `authenticated` and `service_role` have schema USAGE; the E-School schema is included in the PostgREST schema configuration.
- Row-level security is enabled on all current E-School tables, with explicit policies for school membership and role-based operations.
- Compatibility objects were added for the current app's profiles, school codes, academic-period date fields, teacher assignments, student enrollments, assessment categories, scores and subscription lookups.
- Existing DVL Connect, EziGo and Ecofarms tables remain in their original schemas and were not changed by the E-School migrations.

The Supabase security checks also surfaced existing SECURITY DEFINER function
warnings in DVL Connect and other public DVL venture functions, plus a warning
that leaked-password protection is disabled. These are shared-project findings,
not E-School schema objects. They have not been modified in this work because
changing them could affect existing ventures and requires a separate scoped
review.

**Current boundary:** the isolated E-School backend and application client routing are implemented. The code is committed to `main`, but the repository has no linked Vercel project available through the connected Vercel team, and the required deployment environment variables have not been verified. Therefore no successful build or production deployment is being claimed. Continue with source-to-schema reconciliation, role-specific API fixes and deployment setup before launch.
