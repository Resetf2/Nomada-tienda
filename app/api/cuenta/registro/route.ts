import { getSupabaseAdmin } from "@/lib/supabase-admin"
import { createToken, hashPassword, normalizaTelefono } from "@/lib/cuenta-auth"

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const telefono10 = normalizaTelefono(body.telefono)
    const password = String(body.password ?? "")
    const nombre = String(body.nombre ?? "").trim().slice(0, 80) || null
    if (!telefono10) return Response.json({ error: "Ingresa un número de WhatsApp de 10 dígitos." }, { status: 400 })
    if (password.length < 6) return Response.json({ error: "La contraseña debe tener al menos 6 caracteres." }, { status: 400 })

    const supabase = getSupabaseAdmin()
    const { data: existe } = await supabase.from("cuentas_clientes").select("telefono_10").eq("telefono_10", telefono10).maybeSingle()
    if (existe) return Response.json({ error: "Ya existe una cuenta con ese número. Inicia sesión." }, { status: 409 })

    const { hash, salt } = hashPassword(password)
    const { error } = await supabase
      .from("cuentas_clientes")
      .insert({ telefono_10: telefono10, nombre, password_hash: hash, salt })
    if (error) {
      if (error.code === "23505") return Response.json({ error: "Ya existe una cuenta con ese número. Inicia sesión." }, { status: 409 })
      console.error("Error al crear cuenta:", error)
      return Response.json({ error: "No se pudo crear la cuenta." }, { status: 500 })
    }
    return Response.json({ token: createToken(telefono10, nombre), telefono: telefono10, nombre })
  } catch (e) {
    console.error("cuenta/registro:", e)
    return Response.json({ error: "No se pudo crear la cuenta." }, { status: 500 })
  }
}
