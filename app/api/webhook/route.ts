import { notificarEventoUnaVez } from "@/lib/notificaciones"
import { getSupabaseAdmin } from "@/lib/supabase-admin"
import Stripe from "stripe"
import { crearGuiaSkydropx } from "@/lib/skydropx"


function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey || !secretKey.startsWith("sk_")) {
    throw new Error("Falta STRIPE_SECRET_KEY.")
  }

  return new Stripe(secretKey)
}

/** Solo digitos; 10 -> 52+10 (12 digitos). */
function formatMexicoWhatsApp(raw: string) {
  const digits = raw.replace(/\D/g, "")
  if (digits.length === 10) return `52${digits}`
  return digits
}

async function sendHelloWorldWhatsApp(telefonoFinal: string) {
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_ID

  if (!token || !phoneId || token.startsWith("PEGA_AQUI")) {
    console.warn(
      "WhatsApp no configurado: revisa WHATSAPP_TOKEN y WHATSAPP_PHONE_ID.",
    )
    return
  }

  const res = await fetch(
    `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: telefonoFinal,
        type: "template",
        template: {
          name: "hello_world",
          language: { code: "en_US" },
        },
      }),
    },
  )

  console.log("META_RESULT:", res.status, await res.text())
}

export async function POST(request: Request) {
  const stripe = getStripe()
  const signature = request.headers.get("stripe-signature")
  const payload = await request.text()
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

  let event: Stripe.Event

  try {
    if (!webhookSecret) {
      console.error("Falta STRIPE_WEBHOOK_SECRET: webhook rechazado.")
      return Response.json({ error: "Webhook no configurado." }, { status: 500 })
    }
    event = stripe.webhooks.constructEvent(payload, signature ?? "", webhookSecret)
  } catch (error) {
    console.error("Firma de webhook invalida:", error)
    return Response.json({ error: "Webhook invalido." }, { status: 400 })
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    return Response.json({ received: true })
  }

  const session = event.data.object as Stripe.Checkout.Session
  // Pagos diferidos (p. ej. OXXO) completan la sesion antes de cobrarse.
  if (session.payment_status === "unpaid") {
    return Response.json({ received: true })
  }
  const metadata = session.metadata ?? {}
  const pedidoId = metadata.pedido_id

  if (!pedidoId) {
    console.error("checkout.session.completed sin pedido_id en metadata")
    return Response.json({ error: "Falta pedido_id." }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()
  const { data: pedido, error: updateError } = await supabase
    .from("pedidos")
    .update({ estado: "pagado" })
    .eq("id", pedidoId)
    .select("cliente_nombre, cliente_email, cliente_telefono, direccion_envio, numero_guia, historial_envio")
    .single()

  if (updateError) {
    console.error("Error al marcar pedido como pagado:", updateError)
    return Response.json(
      { error: "No se pudo actualizar el pedido." },
      { status: 500 },
    )
  }

  // Correo "pagado" (una vez por pedido); no bloquea la respuesta 200 a Stripe.
  try {
    if (pedido) {
      const previo = Array.isArray(pedido.historial_envio) ? pedido.historial_envio : []
      const r = await notificarEventoUnaVez(
        supabase,
        { id: pedidoId, cliente_nombre: pedido.cliente_nombre, cliente_email: pedido.cliente_email },
        "pagado",
        previo,
      )
      // Conserva la marca para que el update de la guía (abajo) no la pise.
      pedido.historial_envio = r.historial
    }
  } catch (emailError) {
    console.error("Correo de pago no bloqueó el webhook:", emailError)
  }

  try {
    const rawPhone =
      (typeof pedido?.cliente_telefono === "string"
        ? pedido.cliente_telefono
        : "") ||
      metadata.cliente_telefono ||
      ""

    const telefonoFinal = formatMexicoWhatsApp(rawPhone)

    if (!telefonoFinal) {
      console.warn("Pedido pagado sin telefono valido para WhatsApp:", pedidoId)
    } else {
      await sendHelloWorldWhatsApp(telefonoFinal)
    }
  } catch (whatsappError) {
    console.error("WhatsApp no bloqueo el webhook:", whatsappError)
  }

  // Evita guias duplicadas si Stripe reenvia el evento.
  if (pedido && !pedido.numero_guia) {
    try {
      const guia = await crearGuiaSkydropx(pedido)
      const historial = Array.isArray(pedido.historial_envio) ? pedido.historial_envio : []
      const { error } = await supabase
        .from("pedidos")
        .update({
          paqueteria: guia.paqueteria,
          numero_guia: guia.numero_guia,
          url_rastreo: guia.url_rastreo,
          estado: "en_preparacion",
          historial_envio: [
            ...historial,
            {
              fecha: new Date().toISOString(),
              estado: "en_preparacion",
              descripcion: `Guía ${guia.paqueteria} ${guia.numero_guia} generada.`,
            },
          ],
        })
        .eq("id", pedidoId)
      if (error) throw error
    } catch (err) {
      console.error("SKYDROPX_ERROR:", err)
    }
  }

  return Response.json({ received: true })
}
