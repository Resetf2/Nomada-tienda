import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"

function getSupabase() {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
  const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, "")
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Faltan las variables de Supabase en el servidor.")
  }

  return createClient(supabaseUrl, supabaseKey)
}

function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey || !secretKey.startsWith("sk_")) {
    throw new Error("Falta STRIPE_SECRET_KEY.")
  }

  return new Stripe(secretKey)
}

/** Solo digitos; 10 -> 521+10; si ya es 521 + 13 digitos, se deja. */
function formatMexicoWhatsApp(raw: string) {
  const digits = raw.replace(/\D/g, "")
  if (digits.length === 10) return `521${digits}`
  if (digits.length === 13 && digits.startsWith("521")) return digits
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
    if (webhookSecret) {
      event = stripe.webhooks.constructEvent(payload, signature ?? "", webhookSecret)
    } else if (process.env.NODE_ENV === "production") {
      console.error("Falta STRIPE_WEBHOOK_SECRET: webhook rechazado.")
      return Response.json({ error: "Webhook no configurado." }, { status: 500 })
    } else {
      event = JSON.parse(payload) as Stripe.Event
      console.warn(
        "Webhook sin STRIPE_WEBHOOK_SECRET: el evento se parseo sin verificacion.",
      )
    }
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

  const supabase = getSupabase()
  const { data: pedido, error: updateError } = await supabase
    .from("pedidos")
    .update({ estado: "pagado" })
    .eq("id", pedidoId)
    .select("cliente_telefono")
    .single()

  if (updateError) {
    console.error("Error al marcar pedido como pagado:", updateError)
    return Response.json(
      { error: "No se pudo actualizar el pedido." },
      { status: 500 },
    )
  }

  try {
    const rawPhone =
      metadata.cliente_telefono ||
      (typeof pedido?.cliente_telefono === "string"
        ? pedido.cliente_telefono
        : "") ||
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

  return Response.json({ received: true })
}
