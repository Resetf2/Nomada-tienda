import { getSupabaseAdmin } from "@/lib/supabase-admin"

// Límite simple por IP (en memoria): 60 eventos/minuto.
const hits = new Map<string, { n: number; t: number }>()

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"
  const now = Date.now()
  const h = hits.get(ip)
  if (!h || now - h.t > 60_000) hits.set(ip, { n: 1, t: now })
  else if (++h.n > 60) return Response.json({ ok: false }, { status: 429 })

  let body: { id?: unknown; tipo?: unknown }
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false }, { status: 400 })
  }
  const id = typeof body.id === "string" ? body.id.trim() : ""
  const tipo = body.tipo
  if (!id || id.length > 64 || (tipo !== "vista" && tipo !== "clic")) {
    return Response.json({ ok: false }, { status: 400 })
  }
  try {
    const { error } = await getSupabaseAdmin().rpc("incrementar_metrica_producto", { p_id: id, p_tipo: tipo })
    if (error) throw error
  } catch (e) {
    console.error("metricas:", e instanceof Error ? e.message : e)
    return Response.json({ ok: false }, { status: 500 })
  }
  return Response.json({ ok: true })
}
