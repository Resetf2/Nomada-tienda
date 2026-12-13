// Fase 2 · WhatsApp Cloud API: estructura de plantillas utility es_MX (aprobar en Meta).
// Se activa solo con WHATSAPP_NOTIF_ACTIVAS=1 + WHATSAPP_TOKEN + WHATSAPP_PHONE_ID (número verificado),
// que Joseph agrega manualmente en el entorno. Sin ellos no envía nada. Nunca guardar claves en archivos.
import type { EventoNotificacion } from "@/lib/notificaciones"

type Datos = { folio: string; total: string; paqueteria: string; numero_guia: string; url: string }

// Nombre de plantilla en Meta + orden de variables {{1}}, {{2}}…
export const PLANTILLAS_WHATSAPP: Record<EventoNotificacion, { nombre: string; variables: (d: Datos) => string[] } | null> = {
  pagado: { nombre: "nomada_confirmacion", variables: (d) => [d.folio, d.total, d.url] },
  en_preparacion: null, // sin plantilla en Fase 2 (solo confirmación, envío y entrega)
  guia: { nombre: "nomada_envio", variables: (d) => [d.folio, d.paqueteria, d.numero_guia, d.url] },
  entregado: { nombre: "nomada_entrega", variables: (d) => [d.folio] },
}

const limpio = (v: string) => v.normalize("NFC").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 300)

/** Devuelve el wa_id del mensaje, o null si no se envió. */
export async function enviarWhatsAppEvento(to: string, evento: EventoNotificacion, datos: Datos): Promise<string | null> {
  const plantilla = PLANTILLAS_WHATSAPP[evento]
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_ID
  if (!plantilla || !token || !phoneId || token.startsWith("PEGA_AQUI")) return null
  try {
    const res = await fetch(`https://graph.facebook.com/v22.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: plantilla.nombre,
          language: { code: "es_MX" },
          components: [{ type: "body", parameters: plantilla.variables(datos).map((t) => ({ type: "text", text: limpio(t) })) }],
        },
      }),
    })
    if (!res.ok) {
      console.error("WhatsApp notificación falló:", evento, res.status)
      return null
    }
    const json = (await res.json()) as { messages?: { id?: string }[] }
    return json.messages?.[0]?.id ?? null
  } catch (error) {
    console.error("WhatsApp notificación no bloqueó el flujo:", error)
    return null
  }
}
