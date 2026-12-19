import { precioEfectivo } from "@/lib/oferta"
import { getSupabaseAdmin } from "@/lib/supabase-admin"
import Stripe from "stripe"
import { MENSAJE_NO_DISPONIBLE, proveedorDe } from "@/lib/proveedor"

type CheckoutItem = {
  id: string
  name: string
  price: number
  quantity: number
  image?: string | null
  /** Variante CJ opcional (Color / Tono). Se valida contra productos.variantes; los pedidos sin ella no cambian. */
  variant_id?: string
  sku?: string
}

type VarianteDB = { variant_id: string; sku: string; etiqueta: string; imagen_url: string | null }

function variantesDe(row: Record<string, unknown> | undefined): VarianteDB[] {
  let raw: unknown = row?.variantes
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(raw)) return []
  return raw.flatMap((v) => {
    if (!v || typeof v !== "object") return []
    const o = v as Record<string, unknown>
    if (o.activo === false || !o.variant_id || !o.etiqueta) return []
    return [
      {
        variant_id: String(o.variant_id),
        sku: String(o.sku ?? ""),
        etiqueta: String(o.etiqueta),
        imagen_url: typeof o.imagen_url === "string" && o.imagen_url ? o.imagen_url : null,
      },
    ]
  })
}

type CheckoutBody = {
  customer: {
    name: string
    email: string
    phone: string
    address: string
  }
  items: CheckoutItem[]
}


function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey || !secretKey.startsWith("sk_")) {
    throw new Error(
      "Falta STRIPE_SECRET_KEY. Agrega tu clave sk_test en .env.local y reinicia el servidor.",
    )
  }

  return new Stripe(secretKey)
}

function truncateMetadata(value: string, max = 500) {
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}…`
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "")
}

/** WhatsApp México: 521 + 10 dígitos. */
function formatMexicoWhatsApp(raw: string) {
  const digits = digitsOnly(raw)
  if (digits.length === 10) return `521${digits}`
  if (digits.length === 12 && digits.startsWith("52")) return `521${digits.slice(2)}`
  if (digits.length === 13 && digits.startsWith("521")) return digits
  return digits
}

function formatMxn(total: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(total)
}

async function sendWhatsAppText(to: string, body: string) {
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_ID

  if (!token || !phoneId || token.startsWith("PEGA_AQUI")) {
    console.warn(
      "WhatsApp no configurado: revisa WHATSAPP_TOKEN y WHATSAPP_PHONE_ID.",
    )
    return
  }

  const response = await fetch(
    `https://graph.facebook.com/v22.0/${phoneId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    },
  )

  if (!response.ok) {
    const details = await response.text()
    throw new Error(`WhatsApp API ${response.status}: ${details}`)
  }
}

async function notifyWhatsAppOrder(params: {
  customerName: string
  customerPhone: string
  productos: string
  total: number
  pedidoId: string
  address: string
}) {
  const message =
    `Nuevo pedido Nómada #${params.pedidoId}\n` +
    `Cliente: ${params.customerName}\n` +
    `Tel: ${params.customerPhone}\n` +
    `Productos: ${params.productos}\n` +
    `Total: ${formatMxn(params.total)}\n` +
    `Envío: ${params.address}`

  const recipients = new Set<string>()
  const customerTo = formatMexicoWhatsApp(params.customerPhone)
  if (customerTo) recipients.add(customerTo)

  const adminRaw = process.env.MI_WHATSAPP_ADMIN ?? ""
  const adminTo = formatMexicoWhatsApp(adminRaw)
  if (adminTo) recipients.add(adminTo)

  const results = await Promise.allSettled(
    [...recipients].map((to) => sendWhatsAppText(to, message)),
  )
  for (const result of results) {
    if (result.status === "rejected") console.error(result.reason)
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CheckoutBody
    const { customer, items } = body

    if (
      !customer?.name?.trim() ||
      !customer?.email?.trim() ||
      !customer?.phone?.trim() ||
      !customer?.address?.trim()
    ) {
      return Response.json(
        { error: "Completa nombre, correo, teléfono y dirección de envío." },
        { status: 400 },
      )
    }

    const phoneDigits = digitsOnly(customer.phone)
    if (phoneDigits.length !== 10) {
      return Response.json(
        { error: "El teléfono debe tener exactamente 10 dígitos." },
        { status: 400 },
      )
    }

    if (!Array.isArray(items) || items.length === 0) {
      return Response.json(
        { error: "Tu bolsa está vacía. Agrega productos antes de pagar." },
        { status: 400 },
      )
    }

    // Nombre y precio salen de Supabase: los del navegador son manipulables.
    const supabase = getSupabaseAdmin()
    const ids = items.map((item) => item.id)
    // Con columnas de oferta; si la migración aún no existe, reintenta sin ellas (sin descuentos).
    let catalog: Record<string, unknown>[] | null = null
    let catalogError: unknown = null
    // Columnas opcionales (variantes / oferta): si una migración aún no existe, reintenta sin ellas.
    const selects = [
      "id, Nombre, Precio, imagen_url, id_producto_proveedor, Stock, precio_oferta, costo_origen, variantes",
      "id, Nombre, Precio, imagen_url, id_producto_proveedor, Stock, precio_oferta, costo_origen",
      "id, Nombre, Precio, imagen_url, id_producto_proveedor, Stock",
    ]
    for (const cols of selects) {
      const res = await supabase.from("productos").select(cols).in("id", ids)
      catalog = res.data as unknown as Record<string, unknown>[] | null
      catalogError = res.error
      if (!catalogError) break
    }

    if (catalogError) {
      console.error("Error al validar productos en Supabase:", catalogError)
      return Response.json(
        { error: "No se pudieron validar los productos. Intenta de nuevo." },
        { status: 500 },
      )
    }

    const byId = new Map((catalog ?? []).map((row) => [String(row.id), row]))
    let varianteInvalida = false
    const normalizedItems = items.map((item) => {
      const row = byId.get(String(item.id))
      const base = String(row?.Nombre ?? "")
      let variante: VarianteDB | undefined
      if (item.variant_id) {
        variante = variantesDe(row).find((v) => v.variant_id === String(item.variant_id))
        if (!variante) varianteInvalida = true
      }
      return {
        id: String(item.id),
        name: variante ? `${base} — ${variante.etiqueta}` : base,
        price: row ? precioEfectivo(row) : NaN,
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        image: variante?.imagen_url ?? (row?.imagen_url ? String(row.imagen_url) : null),
        ...(variante ? { variant_id: variante.variant_id, sku: variante.sku, etiqueta: variante.etiqueta } : {}),
      }
    })

    if (varianteInvalida) {
      return Response.json(
        { error: "El tono elegido ya no está disponible. Quita ese producto y vuelve a elegirlo." },
        { status: 400 },
      )
    }

    if (
      normalizedItems.some(
        (item) => !item.name || !Number.isFinite(item.price) || item.price <= 0,
      )
    ) {
      return Response.json(
        { error: "Hay productos con precio inválido en la bolsa." },
        { status: 400 },
      )
    }

    // Solo se vende catálogo CJ: cualquier ítem no CJ (o mezcla) se rechaza.
    const todosCJ = items.every(
      (item) => proveedorDe(byId.get(String(item.id))?.id_producto_proveedor) === "CJ",
    )
    if (!todosCJ) {
      return Response.json({ error: MENSAJE_NO_DISPONIBLE }, { status: 400 })
    }
    // Sin stock: no se vende.
    if (items.some((item) => !(Number(byId.get(String(item.id))?.Stock) > 0))) {
      return Response.json({ error: MENSAJE_NO_DISPONIBLE }, { status: 400 })
    }
    const proveedor = "CJ"

    const total = normalizedItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    )

    const clienteNombre = customer.name.trim()
    const clienteEmail = customer.email.trim()
    const clienteTelefono = phoneDigits
    const direccionEnvio = customer.address.trim()
    const productosResumen = normalizedItems
      .map((item) => `${item.quantity}x ${item.name}`)
      .join(", ")

    const pedidoRow = {
      cliente_nombre: clienteNombre,
      cliente_email: clienteEmail,
      cliente_telefono: clienteTelefono,
      direccion_envio: direccionEnvio,
      productos: normalizedItems,
      total,
      estado: "pendiente",
      proveedor,
    }
    let { data: pedido, error: orderError } = await supabase
      .from("pedidos")
      .insert({ ...pedidoRow, cliente_telefono_10: clienteTelefono.replace(/\D/g, "").slice(-10) })
      .select("id")
      .single()
    if (orderError) {
      // Si la columna cliente_telefono_10 aún no existe (migración pendiente), guarda sin ella.
      ;({ data: pedido, error: orderError } = await supabase.from("pedidos").insert(pedidoRow).select("id").single())
    }

    if (orderError || !pedido?.id) {
      console.error("Error al guardar pedido en Supabase:", orderError)
      return Response.json(
        { error: "No se pudo registrar el pedido. Intenta de nuevo." },
        { status: 500 },
      )
    }

    try {
      await notifyWhatsAppOrder({
        customerName: clienteNombre,
        customerPhone: clienteTelefono,
        productos: productosResumen,
        total,
        pedidoId: String(pedido.id),
        address: direccionEnvio,
      })
    } catch (whatsappError) {
      console.error(
        "WhatsApp no bloqueó el checkout:",
        whatsappError instanceof Error ? whatsappError.message : whatsappError,
      )
    }

    const stripe = getStripe()
    const origin = new URL(request.url).origin

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: clienteEmail,
      line_items: normalizedItems.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: "mxn",
          unit_amount: Math.round(item.price * 100),
          product_data: {
            name: item.name,
            ...(item.image ? { images: [item.image] } : {}),
          },
        },
      })),
      success_url: `${origin}/?exito=true&pedido_id=${encodeURIComponent(String(pedido.id))}`,
      cancel_url: `${origin}/?pago=cancelado`,
      metadata: {
        pedido_id: String(pedido.id),
        cliente_nombre: truncateMetadata(clienteNombre),
        cliente_telefono: truncateMetadata(clienteTelefono),
        productos: truncateMetadata(productosResumen),
        total: String(total),
      },
    })

    if (!session.url) {
      return Response.json(
        { error: "Stripe no devolvió una URL de pago." },
        { status: 500 },
      )
    }

    return Response.json({ url: session.url })
  } catch (error) {
    console.error("Error en /api/checkout:", error)
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo iniciar el pago. Intenta de nuevo."
    return Response.json({ error: message }, { status: 500 })
  }
}
