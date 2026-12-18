import { timingSafeEqual } from "node:crypto"
import { getSupabaseAdmin } from "@/lib/supabase-admin"
import { notificarEvento } from "@/lib/notificaciones"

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
  // Estados de Skydropx
  created: { db: "en_preparacion", msg: "Tu guía fue generada." },
  picked_up: { db: "en_transito", msg: "La paquetería recogió tu pedido." },
  in_transit: { db: "en_transito", msg: "Tu pedido va en camino." },
  last_mile: { db: "en_transito", msg: "Tu pedido está en ruta de entrega." },
  delivered: { db: "entregado", msg: "Tu pedido fue entregado. ¡Disfrútalo!" },
  exception: { db: "en_transito", msg: "Hubo una incidencia con tu envío; la estamos revisando." },
}

/** Normaliza payload propio o de Skydropx ({ data: { attributes } } / { tracking_number, status }). */
function normalizar(raw: Record<string, unknown>): Body {
  const data = (raw.data as Record<string, unknown> | undefined) ?? undefined
  const a = { ...raw, ...((data?.attributes as Record<string, unknown>) ?? data ?? {}) }
  const str = (v: unknown) => (v == null || v === "" ? undefined : String(v))
  return {
    pedido_id: str(a.pedido_id),
    estado: str(a.estado ?? a.status),
    paqueteria: str(a.paqueteria ?? a.carrier_name ?? a.carrier),
    numero_guia: str(a.numero_guia ?? a.tracking_number),
    url_rastreo: str(a.url_rastreo ?? a.tracking_url_provider ?? a.tracking_url),
    evento_descripcion: str(a.evento_descripcion ?? a.description ?? a.status_description),
  }
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const ESTADO_LEGIBLE: Record<string, string> = {
  pagado: "Pedido pagado",
  preparacion: "En preparación",
  en_preparacion: "En preparación",
  en_transito: "En camino",
  entregado: "Entregado",
}

/** Texto UTF-8 limpio: NFC, sin controles/saltos (Meta rechaza \n y \t en parámetros). */
function limpio(v: unknown, max = 300) {
  return String(v ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001F\u007F�]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max)
}

function whatsappNumber(raw: string) {
  const d = raw.replace(/\D/g, "").slice(-10)
  return d.length === 10 ? `52${d}` : ""
}

async function sendWhatsAppTemplate(to: string, params: string[]) {
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_ID
  if (!token || !phoneId || token.startsWith("PEGA_AQUI") || !to) return
  const send = (template: Record<string, unknown>) =>
    fetch(`https://graph.facebook.com/v22.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template }),
    })

  let res = await send({
    name: "actualizacion_envio",
    language: { code: "es_MX" },
    components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }],
  })
  if (!res.ok) {
    console.log("META_TRACKING_RESULT:", res.status, await res.text())
    // Plantilla aún no aprobada: fallback a hello_world.
    res = await send({ name: "hello_world", language: { code: "en_US" } })
  }
  console.log("META_TRACKING_RESULT:", res.status, await res.text())
}

export async function POST(request: Request) {
  const secret = process.env.TRACKING_WEBHOOK_SECRET
  if (!secret) {
    return Response.json({ error: "Webhook no configurado." }, { status: 500 })
  }
  if (!safeEqual(request.headers.get("x-tracking-secret") ?? "", secret)) {
    return Response.json({ error: "No autorizado." }, { status: 401 })
  }

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const body = raw ? normalizar(raw) : null
  if (!body?.pedido_id && !body?.numero_guia) {
    return Response.json({ error: "Falta numero_guia o pedido_id." }, { status: 400 })
  }

  const estado = body.estado ? ESTADOS[body.estado.toLowerCase().trim()] : undefined
  // Estado desconocido: se registra en historial sin cambiar `estado`.

  let supabase: ReturnType<typeof getSupabaseAdmin>
  try {
    supabase = getSupabaseAdmin()
  } catch (error) {
    console.error("Tracking webhook, Supabase no configurado:", error)
    return Response.json({ error: "Servicio no disponible." }, { status: 503 })
  }

  const COLS = "id, proveedor, total, estado, cliente_nombre, cliente_email, cliente_telefono, cliente_telefono_10, historial_envio, paqueteria, numero_guia, url_rastreo"
  const leer = (cols: string) => {
    const q = supabase.from("pedidos").select(cols)
    return (body.numero_guia ? q.eq("numero_guia", body.numero_guia) : q.eq("id", body.pedido_id!)).maybeSingle()
  }
  // orden_proveedor_id es opcional (lo llena Make): si la columna no existe, se lee sin ella.
  let lectura = await leer(`${COLS}, orden_proveedor_id`)
  if (lectura.error) lectura = await leer(COLS)
  const { error: readError } = lectura
  const pedido = lectura.data as unknown as Record<string, string | number | null | unknown[]> | null
  if (readError || !pedido) {
    return Response.json({ error: "Pedido no encontrado." }, { status: 404 })
  }

  const descripcion = (body.evento_descripcion ?? estado?.msg ?? "Actualización de envío").slice(0, 300)
  const historial: unknown[] = Array.isArray(pedido.historial_envio) ? pedido.historial_envio : []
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

  // Avisos una sola vez por pedido y evento (tabla `notificaciones`); solo CJ.
  try {
    const final = {
      id: pedido.id as string | number,
      proveedor: pedido.proveedor as string | null,
      total: pedido.total as number | null,
      cliente_nombre: pedido.cliente_nombre as string | null,
      cliente_email: pedido.cliente_email as string | null,
      cliente_telefono: pedido.cliente_telefono as string | null,
      cliente_telefono_10: pedido.cliente_telefono_10 as string | null,
      orden_proveedor_id: (pedido.orden_proveedor_id as string | null | undefined) ?? null,
      paqueteria: (update.paqueteria as string | undefined) ?? (pedido.paqueteria as string | null),
      numero_guia: (update.numero_guia as string | undefined) ?? (pedido.numero_guia as string | null),
      url_rastreo: (update.url_rastreo as string | undefined) ?? (pedido.url_rastreo as string | null),
    }
    const nuevo = estado?.db
    if (nuevo === "pagado") await notificarEvento(supabase, final, "pagado")
    if ((nuevo === "preparacion" || nuevo === "en_preparacion") && final.orden_proveedor_id) {
      await notificarEvento(supabase, final, "en_preparacion")
    }
    if (final.paqueteria && final.numero_guia) await notificarEvento(supabase, final, "guia")
    if (nuevo === "entregado") await notificarEvento(supabase, final, "entregado")
  } catch (error) {
    console.error("Avisos al cliente no bloquearon el tracking webhook:", error)
  }

  try {
    const estadoLegible = limpio(
      ESTADO_LEGIBLE[estado?.db ?? ""] ?? estado?.msg ?? "Actualización de envío",
      60,
    )
    await sendWhatsAppTemplate(whatsappNumber(String(pedido.cliente_telefono ?? "")), [
      String(pedido.id),
      estadoLegible,
      limpio(body.evento_descripcion) || "Tu paquete avanzó en su ruta",
      "https://nomada-tienda.vercel.app/rastreo?pedido=" + pedido.id,
    ])
  } catch (error) {
    console.error("WhatsApp no bloqueó el tracking webhook:", error)
  }

  return Response.json({ ok: true })
}
