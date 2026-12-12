import { getSupabaseAdmin } from "@/lib/supabase-admin"
import { createToken, normalizaTelefono, verifyPassword } from "@/lib/cuenta-auth"

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const telefono10 = normalizaTelefono(body.telefono)
    const password = String(body.password ?? "")
    const invalido = Response.json({ error: "Número o contraseña incorrectos." }, { status: 401 })
    if (!telefono10 || !password) return invalido

    const supabase = getSupabaseAdmin()
    const deviceId = String(body.deviceId ?? "").trim().slice(0, 100)
    const { data, error } = await supabase
      .from("cuentas_clientes")
      .select("nombre, password_hash, salt")
      .eq("telefono_10", telefono10)
      .maybeSingle()
    if (error) {
      console.error("cuenta/login:", error)
      return Response.json({ error: "No se pudo iniciar sesión." }, { status: 500 })
    }
    if (!data || !verifyPassword(password, data.salt, data.password_hash)) return invalido
    if (deviceId) {
      // Dispositivo nuevo => queda como de confianza (sin notificaciones ni autorizaciones extra).
      const { error: devError } = await supabase
        .from("dispositivos_clientes")
        .upsert(
          { telefono_10: telefono10, device_id: deviceId, last_seen: new Date().toISOString() },
          { onConflict: "telefono_10,device_id" },
        )
      if (devError) console.error("cuenta/login dispositivo:", devError)
    }
    return Response.json({ token: createToken(telefono10, data.nombre), telefono: telefono10, nombre: data.nombre })
  } catch (e) {
    console.error("cuenta/login:", e)
    return Response.json({ error: "No se pudo iniciar sesión." }, { status: 500 })
  }
}
