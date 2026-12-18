import { getSupabaseAdmin } from "@/lib/supabase-admin"

// Límite por IP (en memoria): 15 intentos/minuto contra enumeración de pedidos.
const intentos = new Map<string, { n: number; t: number }>()

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"
  const ahora = Date.now()
  const h = intentos.get(ip)
  if (!h || ahora - h.t > 60_000) intentos.set(ip, { n: 1, t: ahora })
  else if (++h.n > 15) {
    return Response.json({ error: "Demasiados intentos. Espera un minuto." }, { status: 429 })
  }
  const { id, metodo, email, telefono } = (await request.json().catch(() => ({}))) as {
    id?: string
    metodo?: "email" | "telefono"
    email?: string
    telefono?: string
  }
  const porTelefono = metodo === "telefono"
  const tel10 = String(telefono ?? "").replace(/\D/g, "").slice(-10)
  if (!id?.trim() || (porTelefono ? tel10.length !== 10 : !email?.trim())) {
    return Response.json(
      { error: "Ingresa número de pedido y correo o celular de 10 dígitos." },
      { status: 400 },
    )
  }

  let supabase: ReturnType<typeof getSupabaseAdmin>
  try {
    supabase = getSupabaseAdmin()
  } catch (error) {
    console.error("Rastreo, Supabase no configurado:", error)
    return Response.json({ error: "Servicio no disponible. Intenta más tarde." }, { status: 503 })
  }

  const { data, error } = await supabase
    .from("pedidos")
    .select(
      "id, cliente_email, cliente_telefono, estado, total, paqueteria, numero_guia, url_rastreo, historial_envio",
    )
    .eq("id", id.trim())
    .maybeSingle()

  const limpiar = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toLowerCase()
  const telRegistrado = String(data?.cliente_telefono ?? "").replace(/\D/g, "").slice(-10)
  const match =
    !error &&
    !!data &&
    (porTelefono
      ? telRegistrado.length === 10 && telRegistrado === tel10
      : limpiar(data.cliente_email) !== "" && limpiar(data.cliente_email) === limpiar(email))
  if (!match) {
    return Response.json(
      { error: "El número de pedido o el correo/teléfono ingresado no coincide con los datos de compra." },
      { status: 401 },
    )
  }

  const { cliente_email: _omitEmail, cliente_telefono: _omitTel, ...pedido } = data
  void _omitEmail
  void _omitTel
  return Response.json({ pedido })
}
