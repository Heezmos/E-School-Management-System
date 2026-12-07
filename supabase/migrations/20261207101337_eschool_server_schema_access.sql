-- Permit the privileged server-side client to resolve E-School objects.
-- Do not grant CREATE: schema ownership and migrations remain administrative.
grant usage on schema eschool to service_role;
revoke create on schema eschool from service_role;
