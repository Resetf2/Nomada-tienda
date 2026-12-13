import type { SupabaseClient } from "@supabase/supabase-js"
import { enviarWhatsAppEvento } from "@/lib/whatsapp-plantillas"

export type EventoNotificacion = "pagado" | "en_preparacion" | "guia" | "entregado"

export type PedidoNotif = {
  id: string | number
  proveedor?: string | null
  cliente_nombre?: string | null
  cliente_email?: string | null
  cliente_telefono?: string | null
  cliente_telefono_10?: string | null
  total?: number | string | null
  paqueteria?: string | null
  numero_guia?: string | null
  url_rastreo?: string | null
  orden_proveedor_id?: string | null
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const TIENDA = "https://nomada-tienda.vercel.app"
const REMITENTE = "hola@nomada.mx"

const mxn = (v: unknown) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(v) || 0)

function contenido(evento: EventoNotificacion, p: PedidoNotif) {
  const folio = String(p.id)
  const rastreo = `${TIENDA}/rastreo?pedido=${folio}`
  switch (evento) {
    case "pagado":
      return {
        asunto: `Tu pedido NÓMADA. #${folio} está confirmado`,
        texto:
          `Tu pedido NÓMADA. #${folio} está confirmado. Total: ${mxn(p.total)}. Es una Edición Importada: ` +
          `viaja directo de origen a tu puerta, entrega estimada de 8 a 15 días hábiles. Sigue tu pedido en ${rastreo}.`,
      }
    case "en_preparacion":
      return {
        asunto: `Tu pedido NÓMADA. #${folio} está en preparación`,
        texto: `Tu pedido NÓMADA. #${folio} ya está en preparación en origen. Te avisaremos en cuanto tenga guía de envío. Sigue tu pedido en ${rastreo}.`,
      }
    case "guia":
      return {
        asunto: `Tu pedido NÓMADA. #${folio} va en camino`,
        texto: `Tu pedido NÓMADA. #${folio} va en camino por ${p.paqueteria}. Guía ${p.numero_guia}: ${p.url_rastreo || rastreo}.`,
      }
    case "entregado":
      return {
        asunto: `Tu pedido NÓMADA. #${folio} fue entregado`,
        texto: `Tu pedido NÓMADA. #${folio} fue entregado. Gracias por elegir alta cosmética con calma.`,
      }
  }
}

/** Reserva (pedido, evento, canal) en `notificaciones`. false = ya existía (no reenviar). */
async function reservar(
  supabase: SupabaseClient,
  pedidoId: string,
  evento: EventoNotificacion,
  canal: "email" | "whatsapp",
  destinatario: string,
) {
  const { error } = await supabase.from("notificaciones").insert({ pedido_id: pedidoId, evento, canal, destinatario })
  if (!error) return true
  if (error.code !== "23505") console.error("notificaciones: no se pudo reservar:", error.code)
  return false
}

const liberar = (supabase: SupabaseClient, pedidoId: string, evento: EventoNotificacion, canal: string) =>
  supabase.from("notificaciones").delete().eq("pedido_id", pedidoId).eq("evento", evento).eq("canal", canal)

/**
 * Avisa al cliente UNA vez por (pedido, evento, canal). Solo proveedor CJ.
 * Registro anti-duplicados en la tabla `notificaciones` (nunca en historial_envio).
 * Correo: POST a NOTIF_EMAIL_WEBHOOK_URL (módulo de correo de Make). WhatsApp: solo si hay plantillas activas.
 */
export async function notificarEvento(supabase: SupabaseClient, pedido: PedidoNotif, evento: EventoNotificacion) {
  if (pedido.proveedor !== "CJ") return
  const pedidoId = String(pedido.id)
  if (evento === "guia" && (!pedido.paqueteria?.trim() || !pedido.numero_guia?.trim())) return
  if (evento === "en_preparacion" && !pedido.orden_proveedor_id?.trim()) return
  const c = contenido(evento, pedido)

  // Correo
  const url = process.env.NOTIF_EMAIL_WEBHOOK_URL
  const email = String(pedido.cliente_email ?? "").trim()
  if (url && EMAIL_OK.test(email) && (await reservar(supabase, pedidoId, evento, "email", email))) {
    try {
      const secret = process.env.NOTIF_EMAIL_WEBHOOK_SECRET
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(secret ? { "x-notif-secret": secret } : {}) },
        body: JSON.stringify({
          evento,
          pedido_id: pedidoId,
          remitente: process.env.NOTIF_EMAIL_FROM || REMITENTE,
          cliente_email: email,
          cliente_nombre: pedido.cliente_nombre ?? "",
          asunto: c.asunto,
          texto: c.texto,
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch (error) {
      console.error("Correo de notificación falló:", evento, error instanceof Error ? error.message : error)
      await liberar(supabase, pedidoId, evento, "email") // permite reintento
    }
  }

  // WhatsApp (solo estructura: inactivo hasta que Joseph configure token, número y plantillas)
  const tel10 = String(pedido.cliente_telefono_10 ?? pedido.cliente_telefono ?? "").replace(/\D/g, "").slice(-10)
  if (tel10.length === 10 && process.env.WHATSAPP_NOTIF_ACTIVAS === "1") {
    const wa = await reservar(supabase, pedidoId, evento, "whatsapp", `52${tel10}`)
    if (wa) {
      const waId = await enviarWhatsAppEvento(`52${tel10}`, evento, {
        folio: pedidoId,
        total: mxn(pedido.total),
        paqueteria: pedido.paqueteria ?? "",
        numero_guia: pedido.numero_guia ?? "",
        url: pedido.url_rastreo || `${TIENDA}/rastreo?pedido=${pedidoId}`,
      })
      if (waId) await supabase.from("notificaciones").update({ wa_id: waId }).eq("pedido_id", pedidoId).eq("evento", evento).eq("canal", "whatsapp")
      else await liberar(supabase, pedidoId, evento, "whatsapp")
    }
  }
}
