import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("E-School database connection is not configured. Check the Supabase URL and public API key in the deployment environment.");
  }

  return createBrowserClient<Database, "eschool", Database["eschool"]>(supabaseUrl, supabaseKey, {
    db: { schema: "eschool" }
  });
}
