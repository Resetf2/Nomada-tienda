import Stripe from "stripe"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

const PRECIO_KIT_MXN = 799

export async function POST(request: Request) {
  try {
    const { customer } = (await request.json()) as {
      customer?: { name?: string; email?: string; phone?: string; address?: string }
    }
    const name = customer?.name?.trim() ?? ""
    const email = customer?.email?.trim() ?? ""
    const address = customer?.address?.trim() ?? ""
    const phone = (customer?.phone ?? "").replace(/\D/g, "")
    if (!name || !email || !address) {
      return Response.json({ error: "Completa nombre, correo y dirección de envío." }, { status: 400 })
    }
    if (phone.length !== 10) {
      return Response.json({ error: "El teléfono debe tener exactamente 10 dígitos." }, { status: 400 })
    }

    const secretKey = process.env.STRIPE_SECRET_KEY
    if (!secretKey || !secretKey.startsWith("sk_")) {
      return Response.json({ error: "Pago no disponible por ahora." }, { status: 500 })
    }

    const supabase = getSupabaseAdmin()
    const { data: pedido, error } = await supabase
      .from("pedidos")
      .insert({
        cliente_nombre: name,
        cliente_email: email,
        cliente_telefono: phone,
        direccion_envio: address,
        productos: [{ id: "kit-mensual", name: "Kit Mensual NÓMADA", price: PRECIO_KIT_MXN, quantity: 1 }],
        total: PRECIO_KIT_MXN,
        estado: "pendiente",
        proveedor: "CJ",
      })
      .select("id")
      .single()
    if (error || !pedido?.id) {
      console.error("Error al guardar kit mensual:", error)
      return Response.json({ error: "No se pudo registrar la suscripción. Intenta de nuevo." }, { status: 500 })
    }

    const origin = new URL(request.url).origin
    const session = await new Stripe(secretKey).checkout.sessions.create({
      mode: "subscription",
      customer_email: email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "mxn",
            unit_amount: PRECIO_KIT_MXN * 100,
            recurring: { interval: "month" },
            product_data: { name: "Kit Mensual NÓMADA" },
          },
        },
      ],
      success_url: `${origin}/?exito=true&pedido_id=${encodeURIComponent(String(pedido.id))}`,
      cancel_url: `${origin}/kit-mensual?pago=cancelado`,
      metadata: { pedido_id: String(pedido.id), cliente_telefono: phone, tipo: "kit_mensual" },
    })
    if (!session.url) return Response.json({ error: "Stripe no devolvió una URL de pago." }, { status: 500 })
    return Response.json({ url: session.url })
  } catch (err) {
    console.error("Error en /api/kit-mensual:", err)
    return Response.json({ error: "No se pudo iniciar el pago. Intenta de nuevo." }, { status: 500 })
  }
}
