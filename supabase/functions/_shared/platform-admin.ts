import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.43.4"

/** Checks the private platform-admin registry using the service-role client.
 * Call only after authenticating the request user; failures deny access.
 */
export async function isPlatformAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("is_platform_admin_for_user", { p_user_id: userId })
  if (error) {
    console.error("Platform-admin registry lookup failed", error.message)
    return false
  }
  return data === true
}
