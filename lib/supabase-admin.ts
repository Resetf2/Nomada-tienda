import { createClient } from "@supabase/supabase-js"

// Solo servidor: usa SUPABASE_SERVICE_ROLE_KEY (omite RLS). Nunca importar en componentes cliente.
export function getSupabaseAdmin() {
  if (typeof window !== "undefined") throw new Error("supabase-admin solo puede usarse en el servidor.")
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/rest\/v1\/?$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.")
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
