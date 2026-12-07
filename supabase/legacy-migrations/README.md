# Legacy migrations — reference only

These SQL files are preserved from the former E-School public-schema implementation.

They are intentionally outside `supabase/migrations/` and must not be run against the current shared DVL Supabase project or used as the new E-School baseline. They assume legacy `public` tables, functions and Auth triggers that are not part of the current `eschool` namespace.

Use them only as historical reference when designing equivalent, reviewed controls for the new schema.
