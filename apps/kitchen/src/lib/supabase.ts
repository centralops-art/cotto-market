import { createSupabaseClient } from "@cotto/shared";

/** One browser client for the whole app. The session lives in localStorage
 * (supabase-js default) and every query runs as the signed-in vendor, so RLS
 * and column grants decide what they can read and change, exactly as in the
 * mobile app. Never add the service-role key here. */
export const supabase = createSupabaseClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
);
