import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * SERVER-ONLY Supabase client that uses the service-role key.
 *
 * The service-role key bypasses Row Level Security completely — anyone holding
 * it can read and write every row in the database.
 *
 * NEVER import this file from a client component, and never from any file that
 * carries `"use client"`. It belongs in route handlers (`src/app/api/**`) and
 * server-only code. The key is read from `SUPABASE_SERVICE_ROLE_KEY`, which has
 * no `NEXT_PUBLIC_` prefix precisely so it can never reach the browser bundle.
 *
 * Returns `null` when the key isn't configured, so a deploy without it degrades
 * to a clean 503 instead of crashing the whole site.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  return createSupabaseClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
