import { createClient } from "@supabase/supabase-js"

export async function POST(request: Request) {
  const { id, email } = (await request.json().catch(() => ({}))) as {
    id?: string
    email?: string
  }
  if (!id?.trim() || !email?.trim()) {
    return Response.json({ error: "Ingresa número de pedido y correo." }, { status: 400 })
  }

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/rest\/v1\/?$/, "")
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
  const supabase = createClient(url, key)

  const { data, error } = await supabase
    .from("pedidos")
    .select("id, cliente_email, estado, total, paqueteria, numero_guia, url_rastreo, historial_envio")
    .eq("id", id.trim())
    .maybeSingle()

  const match =
    !error && data && String(data.cliente_email).toLowerCase() === email.trim().toLowerCase()
  if (!match) {
    return Response.json(
      { error: "No encontramos un pedido con esos datos." },
      { status: 404 },
    )
  }

  const { cliente_email: _omit, ...pedido } = data
  void _omit
  return Response.json({ pedido })
}
