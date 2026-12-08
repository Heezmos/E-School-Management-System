# E-School to DVL Management Hub reporting

## Status
The E-School database has an append-only reporting outbox in the `eschool` schema. Database triggers queue operational events when schools, students, enrollments, fee invoices, fee payments, and school subscriptions are created or changed. The outbox is private to the service role.

The dispatcher is `POST /api/internal/reporting/dispatch`. It sends up to 20 queued events to the Management Hub receiver and uses exponential retry delays after failures. Its bearer-header parser is covered by the server-side authentication check.

## Required server-only environment variables
- `DVL_MANAGEMENT_HUB_EVENTS_URL`: the Management Hub's `/api/integrations/events` URL
- `DVL_INGEST_TOKEN_E_SCHOOL`: the E-School-specific bearer token provisioned in the Management Hub
- `DVL_REPORTING_CRON_SECRET`: a separate secret protecting the E-School dispatch endpoint

Do not expose these values through `NEXT_PUBLIC_*`, commit them, or log them.

## Event handling and finance controls
- Student events contain internal record IDs and operational status only; no student names, contact details, dates of birth, or grades are sent.
- Fee invoices are receivables, not proof of payment.
- Fee payments represent school fee collections and are explicitly labelled as school collections, not DVL revenue.
- School subscription amounts are contract values, not cash received.
- DVL subscription revenue must not be recognised until an actual payment ledger with verified status, amount, currency, reference, and timestamp is confirmed.
- The Management Hub event inbox is evidence only. It does not automatically post revenue, expenses, or profit.

## Event types\nThe E-School outbox emits `school.created`, `student.created`, `student.enrolled`, `student.enrollment.updated`, `invoice.issued`, `payment.succeeded`, `subscription.changed`, `subscription.payment.recorded`, and `subscription.payment.refunded`. The Management Hub source allowlist is aligned to these event types.\n\n## Delivery
Invoke the dispatcher with a server-side scheduler using:
`POST /api/internal/reporting/dispatch`
and header:
`Authorization: Bearer <DVL_REPORTING_CRON_SECRET>`

The scheduler must call the endpoint repeatedly (for example every 5–10 minutes). The route is not publicly callable without the secret. Delivery is idempotent at the Hub inbox through the source event ID.

## Current integration state\nThe database triggers and event allowlist are installed, but the E-School source is intentionally inactive in the Management Hub until matching source credentials are provisioned in both deployments. No live events have been delivered yet. The Vercel connection currently exposes no linked projects, so environment variables and deployment scheduling cannot yet be configured through the connected account.\n\n## Verification checklist
1. Configure the three secrets in the E-School deployment environment.
2. Configure the matching E-School token in the Management Hub server environment.
3. Confirm the Hub source registry is active and its token hash matches the token.
4. Create a controlled test record in a non-production/test school.
5. Confirm an outbox row appears, then dispatch it.
6. Confirm a single matching Hub inbox row arrives and duplicate retries do not create another row.
7. Verify failed events retry and remain visible as delivery failures.
8. Only after source payment reconciliation is implemented should any E-School-related value enter the executive financial ledger.
