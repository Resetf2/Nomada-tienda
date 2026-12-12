import { getSupabaseAdmin } from "@/lib/supabase-admin"
import { createToken, normalizaTelefono, verifyPassword } from "@/lib/cuenta-auth"

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const telefono10 = normalizaTelefono(body.telefono)
    const password = String(body.password ?? "")
    const invalido = Response.json({ error: "Número o contraseña incorrectos." }, { status: 401 })
    if (!telefono10 || !password) return invalido

    const { data, error } = await getSupabaseAdmin()
      .from("cuentas_clientes")
      .select("nombre, password_hash, salt")
      .eq("telefono_10", telefono10)
      .maybeSingle()
    if (error) {
      console.error("cuenta/login:", error)
      return Response.json({ error: "No se pudo iniciar sesión." }, { status: 500 })
    }
    if (!data || !verifyPassword(password, data.salt, data.password_hash)) return invalido
    return Response.json({ token: createToken(telefono10, data.nombre), telefono: telefono10, nombre: data.nombre })
  } catch (e) {
    console.error("cuenta/login:", e)
    return Response.json({ error: "No se pudo iniciar sesión." }, { status: 500 })
  }
}
