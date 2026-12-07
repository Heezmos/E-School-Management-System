# E-School tenant authorization and RLS test plan

**Status:** Test specification; execute only after the E-School baseline is implemented in an isolated test database.  
**Target:** `eschool` schema, Supabase Auth retained in `auth`.

## 1. Test principals

Create synthetic accounts and fixtures only:

- Platform super-admin (database-controlled platform role).
- School A administrator.
- School A teacher assigned to Class A1 / Subject A.
- School A parent linked to Student A1.
- School A student A1.
- School B administrator, teacher, parent and student equivalents.
- Authenticated user with no E-School role.
- Anonymous caller.

Never use real student or staff data in these tests.

## 2. Non-negotiable tenant invariants

1. Every school-owned row belongs to exactly one school.
2. A school user cannot read, insert, update, or delete another school's rows by changing UUIDs, request bodies, URL parameters, embedded relation IDs, or filter values.
3. Child records cannot reference a parent object from another school, even when the caller has valid access to one of the two schools.
4. User membership is resolved from a trusted Auth identity and a database-controlled active membership row.
5. Role assignment and platform super-admin status cannot be self-granted through user-editable metadata or ordinary application requests.
6. Service-role endpoints enforce caller authorization explicitly because service-role access bypasses RLS.
7. UPDATE policies include both `USING` and `WITH CHECK`; no user can move a row to a different school.
8. Parent and student access is relationship-scoped, not simply school-wide.
9. Teacher access is assignment-scoped for marks, attendance, remarks and class resources.
10. Audit records are append-only from application roles and critical writes fail closed if audit evidence is required.

## 3. Expected access matrix

This matrix is the target product contract inferred from the portal workflows. Exact create/update permissions must be confirmed against business rules before writing policies.

| Data domain | Super admin | School admin | Teacher | Parent | Student |
|---|---|---|---|---|---|
| Platform settings | Manage | Read only for approved analytics keys | Read pass-mark and attendance thresholds only | Read pass-mark and attendance thresholds only | No |
| School profile / lifecycle | Manage | Manage own school settings only | No | No | No |
| School memberships | Manage | Manage own school roles within assignable-role limits | No | No | No |
| Academic years / terms / levels | Manage | Manage own school | Read own school | Read relevant school calendar | Read relevant school calendar |
| Classes / subjects | Manage | Manage own school | Read assigned classes/subjects | Read linked student's class context | Read own class context |
| Students | Manage | Manage own school | Read assigned students | Read linked children only | Read self only |
| Guardians / links | Manage | Manage own school | Read only if teaching workflow requires | Read self/link context | No |
| Teachers / assignments | Manage | Manage own school | Read own assignment context | Read teacher names for linked child if needed | Read teacher names for own class if needed |
| Assessments / categories | Manage | Manage own school | Create/manage assigned subjects/classes per workflow | Read linked child's published results only | Read own published results only |
| Scores / subject results | Manage | Manage own school | Write assigned students/subjects; read assigned scope | Read linked children, published only | Read self, published only |
| Report cards | Manage | Manage own school | Contribute assigned results/remarks only | Read linked children, published only | Read self, published only |
| Attendance | Manage | Manage own school | Record/read assigned classes | Read linked children only | Read self only |
| Timetable / calendar | Manage | Manage own school | Read assigned timetable | Read relevant child timetable/calendar | Read own timetable/calendar |
| Announcements | Manage | Manage own school | Publish only if school grants it; read audience | Read addressed audience | Read addressed audience |
| Notifications | Platform support | Own-school oversight only if necessary | Own inbox | Own inbox | Own inbox |
| Support tickets | Platform support | Own-school tickets | Own tickets | Own tickets | Own tickets |
| Subscription plans | Manage | Read available plans | No | No | No |
| School subscriptions/payments | Manage | Read own school billing; restricted payment operations | No | No | No |
| Audit logs | Platform security access | Own-school read, if authorized | No | No | No |

## 4. Table-by-table RLS policy families

Apply RLS to every table in the exposed `eschool` schema. Do not rely on client-side filters.

- **Platform-scoped:** `subscription_plans`, `platform_settings`, `school_applications`. No anonymous table access by default. Public school applications should use a narrowly scoped server-side endpoint or function with input validation and rate limiting.
- **School-scoped administration:** `schools`, `academic_years`, `terms`, `class_levels`, `classes`, `subjects`, `grading_scales`, `grade_bands`, `school_calendar_events`, `school_subscriptions`, `subscription_payments`. School administrators are limited to their own school; platform operations are separately authorized.
- **School-scoped records with role-specific access:** `students`, `student_enrollments`, `guardians`, `student_guardians`, `teachers`, `teacher_assignments`, `class_timetable_entries`, `assessment_categories`, `assessments`, `student_scores`, `student_subject_results`, `report_cards`, `report_card_subjects`, `attendance_sessions`, `attendance_records`, `teacher_remarks`, `announcements`, `announcement_notifications`. These require relationship and/or assignment checks in addition to `school_id`.
- **Restricted support and audit:** `support_tickets`, `support_ticket_messages`, `audit_logs`. Access is requester/assigned-support/authorized-school-admin scoped; audit inserts should be mediated and updates/deletes denied to app roles.
- **Identity mapping:** `profiles`, `user_school_roles`. Users can read/update only permitted own profile fields; role writes are tightly controlled and cannot be self-assigned.

For any SECURITY DEFINER helper used by RLS, keep it outside exposed schemas, use a fixed safe `search_path`, explicitly validate `auth.uid()`, revoke default PUBLIC execute, grant only the required roles, and test the function independently. Prefer invoker-security functions when possible.

## 5. Mandatory negative tests

### Tenant boundary
- School A admin selects School B school, student, class, teacher, payment and subscription IDs.
- School A teacher requests School B assessment, student score, attendance session and remarks.
- Parent A requests Student B records by swapping student IDs in route parameters and query filters.
- Student A attempts to read another student's report card, scores, attendance, notifications and remarks.
- School A inserts a score whose assessment belongs to School B.
- School A links a School B guardian to a School A student and vice versa.
- School A creates attendance records using a session from School B.
- Any UPDATE changes `school_id` or a referenced parent FK to another tenant.

Expected: deny with a permission/constraint error or return no rows, with no partial write.

### Role boundary
- A student attempts to insert/update `user_school_roles` to become a school admin.
- A caller changes `user_metadata` or request JSON to claim super-admin.
- A school admin attempts to assign `super_admin` or another school admin role.
- A teacher attempts to manage subscriptions, platform settings, school lifecycle or other users.
- A school admin attempts to view another school's audit or billing history.

Expected: deny; role metadata supplied by the caller has no authority.

### Service-role endpoint boundary
For every route using `createAdminClient()`, test:
- No Auth session.
- Authenticated but no active role.
- Wrong role.
- Valid role in a different school.
- Multiple active school memberships.
- Supplied school ID differs from the caller's membership.
- A downstream database write fails after Auth user creation.
- Audit insert fails after a business mutation.
- Duplicate/replayed requests.

Expected: authorization is checked before privileged operations; no cross-tenant action; partial onboarding is cleaned up or completed transactionally; critical audit failures are visible and do not produce false success.

### Anonymous endpoint boundary
- Invalid JSON, oversized body, invalid email, duplicate application, repeated high-volume submission.
- Toggle application setting off and confirm the endpoint rejects requests.
- Race two identical submissions.

Expected: bounded input, controlled errors, rate limits, and database-enforced duplicate prevention.

## 6. Positive tests

- Each role sees only the intended rows for its own school/relationships.
- A teacher can record attendance and scores only for assigned classes/subjects.
- A parent can see all and only linked children, with publication-state restrictions.
- A student can see all and only their own published academic records.
- School admins can manage the intended school data but cannot mutate platform-owned settings/plans.
- Super-admin functions work through trusted role assignment and are audited.
- School subscriptions and payment records are visible only to platform billing administrators and the corresponding school billing administrators.
- Notification read-state changes affect only the signed-in user's notification rows.

## 7. Migration and release gates

Do not enable Data API exposure or deploy the schema until all are true:

- Fresh database migration replay succeeds from an empty database.
- Schema diff matches the reviewed specification.
- Every table has RLS enabled.
- Every exposed table has explicit minimum grants and tested policies.
- No unintended `anon` or `authenticated` execution of SECURITY DEFINER functions.
- All cross-school negative tests pass.
- All role and service-role endpoint tests pass.
- Foreign-key constraints enforce same-school parent/child consistency.
- Type generation succeeds and application type-check/build pass.
- Supabase security and performance issue checks have been reviewed.
- No DVL Connect, EziGo, Ecofarms or Management Hub objects were altered.
- Vercel environment variables point to the confirmed E-School target; service-role secret is server-only.

## 8. Current readiness

The `eschool` namespace is currently empty and not exposed to browser roles. The test plan is ready for implementation, but cannot be executed until the table schema, policies and application schema targeting exist. No production user data is required or permitted for these tests.


## 9. Newly identified endpoint validation tests

Add these tests to the integration suite once the baseline is available:

### Calendar and timetable
- School A administrator submits a class ID, subject ID, teacher ID, academic-year ID or term ID belonging to School B.
- A class from School A is paired with an academic year from another school or a different year within School A.
- A term from a different academic year is paired with the timetable entry or calendar event.
- A timetable entry uses an inactive class or subject.
- A lesson has an invalid day number, invalid time string, or end time not after start time.
- A calendar event has an invalid start/end date range.
- A class-specific calendar event is requested by a parent/student not linked to that class.

Expected: reject before writing; database composite foreign keys and check constraints independently prevent invalid relationships if a privileged route bypasses application validation.

### Teacher lifecycle
- Teacher invitation creates both `status = active` and `employment_status = active`.
- Teacher portal access checks the application eligibility field; school HR views check employment lifecycle.
- Changing employment status does not accidentally re-enable a disabled user membership or profile.
- Disabled membership cannot use service-role routes even if the teacher row remains active.

Expected: role/membership authorization remains authoritative; the two teacher status fields have distinct documented meanings.


## 10. Announcement delivery and security-event tests

- A teacher can publish only to a class with an active teacher assignment.
- A teacher class announcement targeting students and parents creates notifications only for active enrolled students and linked guardians; it does not notify unrelated teachers or administrators.
- A school-admin announcement with a role audience notifies only users with those active roles in that school.
- A class announcement with a selected role audience notifies only the matching class-linked role holders.
- Recipient-resolution query failure does not publish an announcement with a silently incomplete recipient list.
- Notification insert or audit insert failure does not return a successful publish response; rollback/transaction status is verified.
- A user cannot read or update another user's notification by substituting notification IDs.
- An anonymous caller cannot flood `login_failed` security events beyond configured rate limits or submit unbounded email/user-agent payloads.

Expected: recipient sets are correct, tenant boundaries hold, notification failures fail closed, and public security telemetry is rate-limited.


## 11. Platform super-admin role resolution

- A platform super-admin with no school membership can access platform pages.
- A platform super-admin with one or more school memberships still resolves to the platform super-admin role and is not blocked by the school-user multi-school selection guard.
- A non-super-admin user with active memberships in more than one school remains blocked until the school-selection workflow exists.
- A user cannot obtain platform super-admin status through user metadata or request-body role fields.

Expected: platform-level authority is sourced only from the trusted active role record; school membership ambiguity applies only to non-platform users.


## 12. School subscription entitlement failure tests

- Active school with no subscription row follows the explicitly approved no-subscription product state.
- Active school with active/trial/past-due subscription inside its end/grace window can operate.
- Suspended, expired, cancelled, or overdue subscription is restricted.
- Simulated subscription lookup error must not be treated as an absent subscription and must not grant access.
- Simulated school lookup error must fail closed.

Expected: only an explicit valid school/subscription state permits operational access; backend lookup failures never grant access by omission.


## 13. Failed-login rate limiter

- Send 8 failed-login event requests from the same trusted client IP inside 15 minutes; each request should be accepted only up to the configured limit.
- Send the next request; expect HTTP 429 and a `Retry-After` header.
- Send requests concurrently from the same IP; the atomic counter must not allow more than the configured limit.
- Send requests from two distinct source IPs; counters must be independent.
- Submit malformed JSON, a body larger than 2 KiB, and an invalid/missing source IP; expect bounded 4xx/503 responses and no audit-log write.
- Simulate limiter RPC failure or missing function; expect fail-closed HTTP 503, never fallback to an unbounded audit insert.
- Verify the limiter table cannot be selected/inserted/updated by `anon` or `authenticated`; verify only the service-role RPC can consume a bucket.
- Verify raw IP values are not stored in the limiter table and that the HMAC key is never exposed to browser bundles.
- In the deployed Vercel environment, verify `x-forwarded-for` is set by the trusted platform proxy and cannot be spoofed by a caller-supplied header.

Expected: no more than eight unauthenticated failed-login events per source IP in a 15-minute window, with atomic enforcement across serverless instances.


## 14. Result generation and report-card lifecycle

- Generate results where one student is missing a score for one assessment; expect rejection before any subject result or report card is written.
- Generate results where the active grading scale cannot map a calculated percentage; expect rejection before writes.
- Generate results when any existing report card in the target class/term is already published; expect rejection before subject-result writes.
- Force an error when reading enrollments, assessments, scores, grading scale, grade bands, or existing report cards; expect a server error and no success response.
- Force a subject-result insert/update failure; expect a server error and no success response.
- Force a report-card update/insert, subject-row delete/insert, or audit insert failure; expect a server error with a reconciliation message, never a success response.
- Race two report-card approve/publish requests from the same initial state; only one conditional status transition should succeed.
- Force report-card audit insertion to fail after a status transition; expect an explicit error and reconciliation requirement, not success.
- Attempt to regenerate a published report card; expect HTTP 409 and no mutation.

**Current implementation limitation:** the API checks write errors and preflights incomplete score sets/published cards, but result generation and status/audit writes are not yet one database transaction. Production release remains blocked until those multi-row operations are moved into reviewed transaction-backed database functions and tested for rollback.


### Public school application endpoint
- Submit three applications from the same trusted source IP within one hour; accept only up to the configured limit.
- Submit a fourth request; expect HTTP 429 and `Retry-After: 3600`.
- Send concurrent submissions from the same source IP; the shared atomic limiter must enforce the cap across instances.
- Confirm failed-login and public-application counters are separate even when they share an IP.
- Confirm missing/invalid proxy IP or limiter RPC failure returns HTTP 503 and no application is inserted.
- Verify request-size and per-field limits remain enforced before database writes.
- Race duplicate applications to validate the eventual database idempotency/duplicate constraint; this remains a release blocker until implemented.


## 15. Privileged school operations

- Force each prerequisite lookup (teacher, assignment, school, year, class, subject, term, enrolment, capacity) to fail; expect an explicit server error and no mutation.
- Attempt to create a teacher assignment with a foreign-school teacher, class, subject, year or term; expect rejection.
- Attempt to assign inactive teachers, classes or subjects; expect rejection.
- Race duplicate active teacher assignments; the final database unique constraint must prevent duplicates.
- Attempt to enrol a student in a class from a different school or academic year; expect rejection.
- Force previous-enrolment closure, new-enrolment insert and audit writes to fail in turn; verify compensation and reconciliation responses.
- Attempt to exceed class capacity concurrently; final capacity enforcement must be database-transactional.
- Attempt to set an invalid academic-year/term date range or invalid status; expect rejection.
- Force school setup, teacher assessment, teacher score and attendance audit inserts to fail; verify no endpoint returns success and all documented rollback/reconciliation paths are exercised.
- Attempt duplicate student IDs, out-of-range scores, oversized score/attendance payloads, and incomplete attendance lists; expect bounded validation errors.
- Race teacher assessment submit and school-admin approve/publish transitions; only valid conditional state transitions should succeed.

**Remaining release requirement:** implement database-backed transaction functions for operations that span multiple rows or require atomic business-write-plus-audit behavior. Application compensation is not equivalent to a database transaction.


## 16. Platform administration, billing and support

- Attempt school application approval/rejection concurrently; only one pending-state transition should succeed.
- Force school creation, application status update, and audit writes to fail at each stage; verify school cleanup or explicit reconciliation response.
- Attempt duplicate school codes/slugs; database uniqueness must reject collisions.
- Attempt subscription plan creation with invalid currency, billing cycle, negative pricing, invalid limits or oversized text; expect rejection.
- Race subscription plan availability and subscription status changes; conditional updates must detect stale state.
- Force subscription payment lookup/insert/audit failures; no false success response.
- Attempt to disable a platform super-admin; expect rejection. Disable/enable an ordinary user and force profile/role/audit writes to fail; verify rollback and role-state restoration.
- Reset a user password and confirm unrelated Auth user metadata is preserved and the change-required flag is set.
- Force support ticket status, priority, reply and audit writes to fail; verify compensating rollback or explicit reconciliation.
- Submit invalid platform settings values, unknown keys, invalid reminder-day arrays and oversized payloads; expect rejection.
- Force one settings update in a multi-setting request to fail and verify previous settings are restored; force audit or reminder-refresh failure and verify the documented rollback/reconciliation response.


## 17. Student, guardian and academic write paths

- Attempt student creation with another school's membership, invalid dates, oversized names/numbers and duplicate student numbers; expect rejection and no partial row.
- Create, update and delete guardian links; force each lookup, primary-guardian update, insert/delete and audit write to fail; verify prior primary state is restored or a reconciliation response is returned.
- Race two primary-guardian assignments for the same student; the final database constraint must prevent more than one primary relationship.
- Attempt calendar/timetable writes with foreign-school references, mismatched years/terms, invalid dates/times and overlapping entries; expect rejection and database constraints to enforce the invariants.
- Force calendar/timetable create/delete audit failures; verify rollback/restoration.
- Attempt teacher remarks for another class/student, wrong term, inactive teacher or inactive assignment; expect rejection.
- Force teacher remark audit failure; verify the new remark is removed or reconciliation is required.


## 18. Academic structure and school administrator lifecycle

- Attempt subject/class creation with invalid year/class-level ownership, invalid capacity and duplicate code/name values; expect validation and database uniqueness enforcement.
- Force subject/class create, toggle and audit failures; verify rollback or explicit reconciliation.
- Attempt platform school update as a school administrator; expect 403. As Super Admin, race school status/profile changes; conditional updates must detect stale state.
- Force school update audit failure; verify previous profile/status is restored.
- Attempt school administrator changes for a user not assigned to that school; expect 404 and no Auth mutation.
- Attempt temporary passwords below 12 characters or above 256; expect rejection.
- Change administrator email/name/password and verify unrelated Auth metadata is preserved.
- Deactivate an administrator assignment and verify the membership row remains for historical traceability, the Auth identity remains, and the user loses school-admin access.
- Force role/Auth/audit updates to fail; verify role restoration where possible and explicit reconciliation where Auth changes cannot be safely reversed.


## 19. School support workflow

- Attempt to read/reply to another school's support ticket; expect no cross-school access.
- Submit empty/oversized subject, description or reply; expect rejection.
- Force ticket creation, message insertion, ticket status update and audit writes to fail; verify rollback or explicit reconciliation.
- Race school reply and platform status updates; conditional state checks must detect stale status.
- Confirm ticket identifiers remain unique under concurrent creation.


## 20. Forced password-change and recovery

- Sign in with a temporary account whose Auth user_metadata has must_change_password=true; verify the user is redirected to the change-password page and cannot access role portals.
- Submit passwords shorter than 12 characters and longer than 128; expect rejection.
- Complete a valid password change; verify the password is updated, existing metadata is preserved, and must_change_password becomes false.
- Verify the user can then resolve their role and enter the correct portal without a stale redirect.
- Complete password recovery; verify password_recovered is accepted only for the authenticated recovery user and is recorded.
- Submit password_recovered without an authenticated user; expect 401 and no audit row.


- After configuring the Supabase Auth password policy, call the Auth API directly (bypassing the E-School UI and route) with a password shorter than 12 characters; confirm the project-level policy rejects it.


## 21. Results generation and report-card lifecycle

- Attempt generation with missing scores, invalid assessment weights, uncovered grade percentages and missing grading bands; expect rejection before any write.
- Attempt to regenerate when any report card or subject result already exists for the selected class/year/term; expect 409 and no mutation.
- Inject failures at each subject-result insert, report-card insert, report-card-subject insert and final audit insert; verify dependency-ordered cleanup removes every row created by that attempt.
- Run two concurrent generation requests; database uniqueness/transaction controls must prevent duplicate results and cards. The application-only duplicate pre-check is not sufficient.
- Race approval/publication status updates; exactly one conditional transition should succeed.
- Force report-card audit failure; verify previous status and approval/publication timestamps are restored.
- Force student-enrollment audit failure; verify enrollment status, promotion status, completion date and update timestamp are restored.


## 22. School application audit and failed-login rate limiting

- Force the Super Admin school-application insert audit to fail; verify the newly created application is deleted, or an explicit reconciliation error is returned if cleanup fails.
- Force school application approval/rejection audit writes to fail; verify the application and school rows are restored/removed in the documented order.
- Submit more than eight failed-login security events from the same Vercel client IP within 15 minutes; expect HTTP 429 and Retry-After.
- Submit events from separate client IPs; verify buckets are independent and only HMAC identifiers, not raw IP addresses, are stored.
- Remove the rate-limit table/function or its service-role privileges in a test environment; verify the endpoint fails closed with HTTP 503 rather than accepting unlimited events.
- Verify that spoofed client-supplied forwarding headers cannot bypass the edge platform's trusted client-IP handling.

## 23. Server-only membership resolution

- Authenticate as a user with one active school membership; verify getPrimaryRole resolves only memberships matching the Auth-verified user ID.
- Attempt to pass another user's ID through request parameters/body; verify it cannot affect role resolution.
- Verify unauthenticated requests cannot reach the role resolver's privileged membership query.
- Verify browser anon and authenticated roles still have no eschool schema USAGE or table privileges.
- Verify a school role lookup database error fails closed and never falls back to request-supplied role/school values.
- Verify the privileged Supabase admin client cannot be imported into any client component or browser bundle.
## 24. Server-side data access and tenant filters

- Verify all server-rendered dashboards use the server-only admin client and are inaccessible without the appropriate getPrimaryRole check.
- For each school-admin, teacher, parent and student page/API, change the authenticated actor's school/user IDs and attempt cross-school/cross-user reads; verify explicit query filters prevent disclosure.
- Verify platform-wide page queries are reachable only by a verified super_admin.
- Confirm the privileged admin client cannot be imported into any client component or browser bundle and the service-role secret is absent from all NEXT_PUBLIC variables.
- Verify the browser publishable client performs Auth operations only and receives no direct eschool table access while anon/authenticated schema USAGE remains revoked.
- Verify the public homepage routes signed-in users through the canonical role resolver, including super-admin priority, multi-school guard and forced-password-change redirect; it must not choose an arbitrary membership with limit(1).

## 25. Teacher score and assessment workflow rollback

- Submit a score batch that updates both existing and new student scores; force the audit insert to fail and verify the exact previous batch is restored, including removal of newly inserted score rows.
- Force score-batch cleanup or restoration to fail; verify the API returns an explicit reconciliation error and never reports success.
- Race two score submissions for the same assessment/student; unique keys and transaction-backed writes must prevent lost updates.
- Force assessment approve/return/publish audit writes to fail; verify prior status, approved_at, approved_by and published_at values are restored.
- Race assessment status transitions; only one conditional state transition may succeed.
## 26. Teacher assessment submission and school profile

- Force the teacher assessment submission audit insert to fail; verify the prior status and submitted/approved/published timestamps are restored.
- Force the school profile update audit insert to fail; verify email, phone, address, city and country return to their exact previous values.
- Force each restoration operation to fail; verify explicit reconciliation errors and no false success response.
- Force the public school-application audit insert to fail after application creation; verify the application is deleted, or an explicit reconciliation error is returned if deletion fails.

- Force platform-settings update or audit failure; verify both value and original updated_by/updated_at metadata are restored. Verify settings are removed if they did not exist before the attempted update.

- Force a guardian-link PATCH to fail after clearing the prior primary relationship; verify both the edited link's original is_primary value and every previous primary guardian state are restored.

## 27. Platform password-reset audit intent/outcome

- Force the password-reset intent audit insert to fail; verify the Auth password is not changed.
- Force Auth to reject the reset; verify a failed-outcome audit event is written.
- Force the completion audit insert to fail after Auth succeeds; verify the request-intent event remains and the API returns an explicit reconciliation error.
- Confirm no password or temporary password value is written into audit metadata.
- Force teacher-assignment create audit failure; verify the newly created assignment is removed. Force status-change or soft-deactivation audit failure; verify the exact prior status and updated_at are restored.

## 28. Subscription payment audit intent and outcome

- Force the payment intent audit insert to fail; verify no payment row is created.
- Force the payment insert to fail after intent logging; verify a failed-outcome event is recorded.
- Force the completion audit insert to fail after payment insert; verify the payment remains intact, the intent audit event remains, and the API returns payment_id and attempt_id with a reconciliation error.
- Verify amount, currency, payment date, subscription, payment status and attempt identifier are traceable without storing secrets.
## 29. Account profile update

- Attempt to update another user's profile by supplying a different user ID; the route must ignore request-supplied IDs and use only the Auth-verified ID.
- Submit oversized, malformed, empty-name and overlength profile values; expect rejection.
- Force audit insertion to fail after profile update; verify first name, last name, phone and updated_at are restored exactly.