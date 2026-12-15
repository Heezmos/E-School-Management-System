# E-School → DVL Management Hub integration

E-School's application uses `school_subscriptions` and `subscription_payments` for the platform subscription billing workflow. This integration exports only those platform-level records. It deliberately excludes student fees, student names, guardian information, academic records, teacher information, and user identifiers.

## Components
- Migration: `20261202170000_eschool_dvl_event_outbox.sql`
- Edge Function: `dvl-event-dispatch`
- Management Hub receiver: `https://ixympztcuhbxvgzfgckh.supabase.co/functions/v1/dvl-event-ingest`

The migration creates a service-role-only transactional outbox in the `eschool` schema, captures `eschool.school_subscriptions` and `eschool.subscription_payments` changes, and provides an atomic `FOR UPDATE SKIP LOCKED` claim function. It must be applied only after the E-School baseline has created those source tables. Delivery is idempotent at the receiver using stable source event IDs. The worker sends up to 20 records per invocation and caps retries at 12.

## Event mapping
- `school_subscriptions` → `subscription.updated`
- `subscription_payments` with status `paid` → `payment.succeeded`
- `subscription_payments` with status `refunded` → `payment.refunded`
- Other payment states → `payment.updated`

These are evidence events only. They do not create DVL ledger transactions or calculate revenue/profit.

## Required server-side secrets
Configure in E-School Supabase Edge Function secrets:
- `ESCHOOL_DVL_DISPATCH_SECRET`: independent high-entropy invocation secret.
- `DVL_ESCHOOL_SOURCE_TOKEN`: independent high-entropy source token; only its SHA-256 hash is stored in Management Hub.
- `DVL_EVENT_INGEST_URL`: `https://ixympztcuhbxvgzfgckh.supabase.co/functions/v1/dvl-event-ingest`.

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the Edge Function runtime. Never put these secrets in browser-visible environment variables or source control.

## Activation sequence
1. Apply the migration to the confirmed E-School Supabase project only after the `eschool` baseline is installed and the source tables exist.
2. Deploy `dvl-event-dispatch`.
3. Register the SHA-256 hash of the source token in the Management Hub and activate the `e-school` source.
4. Configure the three secrets in E-School's Edge Function secret store.
5. Test accepted event, duplicate replay, invalid source token, and disallowed event type using synthetic non-personal data.
6. Schedule trusted server-side invocations; the worker does not self-schedule.

## Access and data protection
- Outbox RLS is enabled; anon/authenticated table access is revoked. The outbox and claim function are in `eschool`, but no browser role receives privileges on them; only the server-side service role can claim/update events.
- Only service role can claim or update events.
- No student/guardian PII or academic data is exported.
- A failed credential/event permission response places the item in `held` for review.
- No automatic posting to the Management Hub financial ledger.
