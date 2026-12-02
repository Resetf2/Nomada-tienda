import { timingSafeEqual } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

type Body = {
  pedido_id?: string | number
  estado?: string
  paqueteria?: string
  numero_guia?: string
  url_rastreo?: string
  evento_descripcion?: string
}

const ESTADOS: Record<string, { db: string; msg: string }> = {
  pagado: { db: "pagado", msg: "Tu pago fue confirmado." },
  preparacion: { db: "preparacion", msg: "Estamos preparando tu pedido." },
  en_preparacion: { db: "preparacion", msg: "Estamos preparando tu pedido." },
  en_transito: { db: "en_transito", msg: "Tu pedido va en camino." },
  en_camino: { db: "en_transito", msg: "Tu pedido va en camino." },
  entregado: { db: "entregado", msg: "Tu pedido fue entregado. ¡Disfrútalo!" },
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function whatsappNumber(raw: string) {
  const d = raw.replace(/\D/g, "")
  return d.length === 10 ? `52${d}` : d
}

async function sendWhatsApp(to: string, body: string) {
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_ID
  if (!token || !phoneId || token.startsWith("PEGA_AQUI") || !to) return
  const res = await fetch(`https://graph.facebook.com/v22.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } }),
  })
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${await res.text()}`)
}

export async function POST(request: Request) {
  const secret = process.env.TRACKING_WEBHOOK_SECRET
  if (!secret) {
    return Response.json({ error: "Webhook no configurado." }, { status: 500 })
  }
  if (!safeEqual(request.headers.get("x-tracking-secret") ?? "", secret)) {
    return Response.json({ error: "No autorizado." }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as Body | null
  if (!body?.pedido_id) {
    return Response.json({ error: "Falta pedido_id." }, { status: 400 })
  }

  const estado = body.estado ? ESTADOS[body.estado.toLowerCase().trim()] : undefined
  if (body.estado && !estado) {
    return Response.json({ error: "Estado no válido." }, { status: 400 })
  }

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/rest\/v1\/?$/, "")
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
  const supabase = createClient(url, key)

  const { data: pedido, error: readError } = await supabase
    .from("pedidos")
    .select("id, cliente_nombre, cliente_telefono, historial_envio, paqueteria, numero_guia, url_rastreo")
    .eq("id", body.pedido_id)
    .maybeSingle()
  if (readError || !pedido) {
    return Response.json({ error: "Pedido no encontrado." }, { status: 404 })
  }

  const descripcion = (body.evento_descripcion ?? estado?.msg ?? "Actualización de envío").slice(0, 300)
  const historial = Array.isArray(pedido.historial_envio) ? pedido.historial_envio : []
  const update: Record<string, unknown> = {
    historial_envio: [
      ...historial,
      { fecha: new Date().toISOString(), estado: estado?.db ?? null, descripcion },
    ],
  }
  if (estado) update.estado = estado.db
  if (body.paqueteria) update.paqueteria = String(body.paqueteria).slice(0, 80)
  if (body.numero_guia) update.numero_guia = String(body.numero_guia).slice(0, 80)
  if (body.url_rastreo) {
    if (!/^https?:\/\//i.test(body.url_rastreo)) {
      return Response.json({ error: "url_rastreo inválida." }, { status: 400 })
    }
    update.url_rastreo = body.url_rastreo.slice(0, 500)
  }

  const { error: updateError } = await supabase
    .from("pedidos")
    .update(update)
    .eq("id", pedido.id)
  if (updateError) {
    console.error("Tracking webhook, error Supabase:", updateError)
    return Response.json({ error: "No se pudo actualizar el pedido." }, { status: 500 })
  }

  try {
    const guia = (update.numero_guia ?? pedido.numero_guia) as string | null
    const paq = (update.paqueteria ?? pedido.paqueteria) as string | null
    const link = (update.url_rastreo ?? pedido.url_rastreo) as string | null
    const text =
      `Nómada · Pedido #${pedido.id}\nHola ${pedido.cliente_nombre ?? ""}, ${descripcion}` +
      (guia ? `\nGuía${paq ? ` ${paq}` : ""}: ${guia}` : "") +
      (link ? `\nRastreo: ${link}` : "")
    await sendWhatsApp(whatsappNumber(String(pedido.cliente_telefono ?? "")), text)
  } catch (error) {
    console.error("WhatsApp no bloqueó el tracking webhook:", error)
  }

  return Response.json({ ok: true })
}
