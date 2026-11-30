// The cloud is optional at build time (docs/PRD-cloud.md section 2): without these
// two variables the app builds and runs with no cloud features at all.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Only the publishable key belongs here. It is public by design; the secret key never is. */
export function createCloudClient(
  url: string | undefined = import.meta.env.VITE_SUPABASE_URL as string | undefined,
  key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
): SupabaseClient | null {
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true },
  });
}
