import "server-only";
import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Supabase server environment is not fully configured.");
  }

  return createClient(
    supabaseUrl,
    serviceKey,
    {
      db: { schema: "eschool" },
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    }
  );
}
