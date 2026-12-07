-- Isolated, database-backed rate limit for public and security-event API endpoints.
-- The bucket key is an HMAC generated server-side; raw IP addresses are not stored.

create table if not exists eschool.api_rate_limits (
  bucket_key text primary key check (bucket_key ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_api_rate_limits_updated_at on eschool.api_rate_limits(updated_at);

alter table eschool.api_rate_limits enable row level security;
revoke all on table eschool.api_rate_limits from public, anon, authenticated, service_role;
grant select, insert, update, delete on table eschool.api_rate_limits to service_role;

create or replace function eschool.consume_api_rate_limit(
  p_bucket_key text,
  p_limit integer default 8,
  p_window_seconds integer default 900
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, eschool, pg_temp
as $$
declare
  allowed boolean;
begin
  if p_bucket_key is null or p_limit is null or p_window_seconds is null or p_bucket_key !~ '^[a-f0-9]{64}$'
     or p_limit < 1 or p_limit > 100
     or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid rate-limit parameters';
  end if;

  if random() < 0.01 then
    delete from eschool.api_rate_limits where updated_at < clock_timestamp() - interval '30 days';
  end if;

  insert into eschool.api_rate_limits
    (bucket_key, window_started_at, request_count, updated_at)
  values (p_bucket_key, clock_timestamp(), 1, clock_timestamp())
  on conflict (bucket_key) do update
    set window_started_at = case
          when eschool.api_rate_limits.window_started_at
               <= clock_timestamp() - make_interval(secs => p_window_seconds)
          then clock_timestamp()
          else eschool.api_rate_limits.window_started_at
        end,
        request_count = case
          when eschool.api_rate_limits.window_started_at
               <= clock_timestamp() - make_interval(secs => p_window_seconds)
          then 1
          else least(eschool.api_rate_limits.request_count + 1, p_limit + 1)
        end,
        updated_at = clock_timestamp()
  returning request_count <= p_limit into allowed;

  return allowed;
end;
$$;

revoke all on function eschool.consume_api_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function eschool.consume_api_rate_limit(text, integer, integer) to service_role;
