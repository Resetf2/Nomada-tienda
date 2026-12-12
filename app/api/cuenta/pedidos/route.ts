import { getSupabaseAdmin } from "@/lib/supabase-admin"
import { readToken } from "@/lib/cuenta-auth"

async function handle(request: Request, bodyToken?: unknown) {
  try {
    const sesion = readToken(request, bodyToken)
    if (!sesion) return Response.json({ error: "Sesión inválida o vencida." }, { status: 401 })
    const t = sesion.telefono10 // solo dígitos: seguro para el filtro
    const supabase = getSupabaseAdmin()
    let res = await supabase
      .from("pedidos")
      .select("*")
      .or(`cliente_telefono_10.eq.${t},cliente_telefono.like.%${t}`)
      .order("id", { ascending: false })
      .limit(50)
    if (res.error) {
      // Si aún no existe cliente_telefono_10, busca solo por cliente_telefono.
      res = await supabase.from("pedidos").select("*").like("cliente_telefono", `%${t}`).order("id", { ascending: false }).limit(50)
    }
    if (res.error) {
      console.error("cuenta/pedidos:", res.error)
      return Response.json({ error: "No se pudo leer tu historial." }, { status: 500 })
    }
    const pedidos = (res.data ?? []).map((p: Record<string, unknown>) => ({
      id: String(p.id),
      fecha: (p.created_at as string | undefined) ?? null,
      estado: String(p.estado ?? ""),
      total: Number(p.total) || 0,
      productos: Array.isArray(p.productos)
        ? (p.productos as { name?: string; quantity?: number }[]).map((i) => `${i.quantity ?? 1}x ${i.name ?? ""}`).join(", ")
        : "",
    }))
    return Response.json({ nombre: sesion.nombre, telefono: t, pedidos })
  } catch (e) {
    console.error("cuenta/pedidos:", e)
    return Response.json({ error: "No se pudo leer tu historial." }, { status: 500 })
  }
}

export const GET = (request: Request) => handle(request)
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  return handle(request, body?.token)
}
