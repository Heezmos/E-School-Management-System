# E-School to DVL Management Hub reporting

## Status
The E-School database has an append-only reporting outbox in the `eschool` schema. Database triggers queue operational events when schools, students, enrollments, fee invoices, fee payments, and school subscriptions are created or changed. The outbox is private to the service role.

The E-School database now dispatches events itself using Supabase Cron (`pg_cron`) every five minutes and `pg_net` HTTP delivery. It sends up to 20 queued events per run, tracks asynchronous HTTP responses, and retries failures with backoff. The application dispatcher remains available for controlled/manual operations but is not required for scheduled delivery.

## Required server-only Vault secrets
Store two secrets in E-School Supabase Vault (not GitHub or client environment variables):
- `dvl_management_hub_events_url`: `https://ixympztcuhbxvgzfgckh.supabase.co/functions/v1/dvl-integration-events`
- `dvl_ingest_token_e_school`: the E-School-specific source token; it is sent in `x-dvl-source-token`, and only its SHA-256 hash is stored in the Hub source registry
- `dvl_management_hub_publishable_key`: the Hub Supabase project's publishable API key used in the `apikey` and `Authorization` gateway headers

Do not expose these values through `NEXT_PUBLIC_*`, commit them, or log them.

## Event handling and finance controls
- Student events contain internal record IDs and operational status only; no student names, contact details, dates of birth, or grades are sent.
- Fee invoices are receivables, not proof of payment.
- Fee payments represent school fee collections and are explicitly labelled as school collections, not DVL revenue.
- School subscription amounts are contract values, not cash received.
- DVL subscription revenue must not be recognised until an actual payment ledger with verified status, amount, currency, reference, and timestamp is confirmed.
- The Management Hub event inbox is evidence only. It does not automatically post revenue, expenses, or profit.

## Event types\nThe E-School outbox emits `school.created`, `student.created`, `student.enrolled`, `student.enrollment.updated`, `invoice.issued`, `payment.succeeded`, `subscription.changed`, `subscription.payment.recorded`, and `subscription.payment.refunded`. The Management Hub source allowlist is aligned to these event types.\n\n## Delivery
Supabase Cron runs `eschool.dispatch_dvl_reporting_events()` every five minutes. It reads endpoint and token from Supabase Vault, sends a bounded batch through `pg_net`, and records delivery or retry state. Delivery is idempotent at the Hub inbox through the source event ID. The job safely remains idle until all three Vault secrets are configured.

## Current integration state\nThe database triggers, event allowlist and five-minute Supabase Cron job are installed and active. The E-School source is active in the Hub. Two controlled health-check events have been accepted by the Hub Edge Function and recorded in the Hub inbox; both corresponding E-School outbox rows are marked delivered. These are connectivity tests, not real school or financial transactions. The first scheduled Cron execution also completed successfully. This delivery does not depend on Vercel Cron or a Vercel deployment.\n\n## Verification checklist
1. Keep the three E-School Vault secrets server-side and rotate them if exposed.
2. Confirm the Hub source registry remains active and its token hash matches the source token.
3. Monitor scheduled runs, outbox delivery status and Hub inbox receipts.
4. Validate real school, student, invoice, fee-payment and subscription-payment events with controlled test data.
5. Confirm duplicate retries do not create duplicate Hub inbox rows.
6. Verify failed events retry and remain visible as delivery failures.
7. Only after source payment reconciliation is implemented should any E-School-related value enter the executive financial ledger.
