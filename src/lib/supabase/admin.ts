import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isServiceRoleConfigured } from "./config";

export function createAdminClient() {
  if (!isServiceRoleConfigured()) {
    return null;
  }
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
