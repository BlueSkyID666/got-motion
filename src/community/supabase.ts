import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Vite exposes env vars prefixed with VITE_ on import.meta.env at build time.
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();

export const isCommunityConfigured =
  SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the shared Supabase client. Throws if community hosting is not
 * configured (i.e. .env is missing or incomplete). Callers should check
 * isCommunityConfigured first when they want to render an "offline" UI
 * instead of crashing.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isCommunityConfigured) {
    throw new Error(
      "Community hosting is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.",
    );
  }
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
