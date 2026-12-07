-- E-School is a server-mediated application. Browser roles must not access
-- this schema or its objects directly. Server routes use the server-only
-- service-role client after verifying the Auth user and application role.
revoke all on schema eschool from public, anon, authenticated;
revoke all on all tables in schema eschool from public, anon, authenticated;
revoke all on all sequences in schema eschool from public, anon, authenticated;
revoke all on all functions in schema eschool from public, anon, authenticated;
