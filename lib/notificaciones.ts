import type { SupabaseClient } from "@supabase/supabase-js"

export type EventoNotificacion = "pagado" | "guia"

type Pedido = {
  id: string | number
  cliente_nombre?: string | null
  cliente_email?: string | null
  paqueteria?: string | null
  numero_guia?: string | null
  url_rastreo?: string | null
  orden_proveedor_id?: string | null
}

type EntradaHistorial = { notificacion?: string }

const DESCRIPCION: Record<EventoNotificacion, string> = {
  pagado: "Notificación por correo enviada: pago confirmado.",
  guia: "Notificación por correo enviada: guía de envío.",
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Envía UNA vez por pedido el aviso del evento (pagado o guia) al webhook de correo
 * (NOTIF_EMAIL_WEBHOOK_URL, p. ej. un webhook de Make) y lo registra en historial_envio.
 * Sin URL configurada, sin correo válido o (guia) sin paquetería/número de guía: no envía ni registra.
 * Devuelve el historial actualizado (o el mismo si no se envió).
 */
export async function notificarEventoUnaVez(
  supabase: SupabaseClient,
  pedido: Pedido,
  evento: EventoNotificacion,
  historial: unknown[],
): Promise<{ enviado: boolean; historial: unknown[] }> {
  const url = process.env.NOTIF_EMAIL_WEBHOOK_URL
  const email = String(pedido.cliente_email ?? "").trim()
  const guia = String(pedido.numero_guia ?? "").trim()
  const paqueteria = String(pedido.paqueteria ?? "").trim()

  if (historial.some((h) => (h as EntradaHistorial)?.notificacion === evento)) {
    return { enviado: false, historial }
  }
  if (!url || !EMAIL_OK.test(email)) return { enviado: false, historial }
  if (evento === "guia" && (!guia || !paqueteria)) return { enviado: false, historial }

  const secret = process.env.NOTIF_EMAIL_WEBHOOK_SECRET
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(secret ? { "x-notif-secret": secret } : {}) },
      body: JSON.stringify({
        evento,
        pedido_id: String(pedido.id),
        cliente_email: email,
        cliente_nombre: pedido.cliente_nombre ?? "",
        ...(evento === "guia"
          ? {
              paqueteria,
              numero_guia: guia,
              url_rastreo: pedido.url_rastreo ?? "",
              orden_proveedor_id: pedido.orden_proveedor_id ?? "",
            }
          : {}),
        rastreo_url: `https://nomada-tienda.vercel.app/rastreo?pedido=${pedido.id}`,
      }),
    })
    if (!res.ok) {
      console.error("Notificación de correo falló:", evento, res.status)
      return { enviado: false, historial }
    }
  } catch (error) {
    console.error("Notificación de correo no bloqueó el flujo:", error)
    return { enviado: false, historial }
  }

  const nuevo = [
    ...historial,
    { fecha: new Date().toISOString(), estado: null, descripcion: DESCRIPCION[evento], notificacion: evento },
  ]
  const { error } = await supabase.from("pedidos").update({ historial_envio: nuevo }).eq("id", pedido.id)
  if (error) console.error("No se pudo registrar la notificación en historial_envio:", error)
  return { enviado: true, historial: nuevo }
}
