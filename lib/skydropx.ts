const BASE = "https://pro.skydropx.com/api/v1"

// API v1: weight mínimo 1 (kg), dimensiones enteras (cm)
const PAQUETE = { weight: 1, length: 20, width: 15, height: 10 }
// Carta porte SAT y tipo de empaque (4G = caja de cartón); configurables por env
const CARTA_PORTE = process.env.SKYDROPX_CARTA_PORTE ?? "53131600"
const TIPO_PAQUETE = process.env.SKYDROPX_TIPO_PAQUETE ?? "4G"

const log = (etapa: string, data: unknown) =>
  console.log("SKYDROPX_RESPUESTA:", etapa, JSON.stringify(data, null, 2))

export type PedidoEnvio = {
  cliente_nombre?: string | null
  cliente_email?: string | null
  cliente_telefono?: string | null
  direccion_envio?: string | null
}

export type GuiaSkydropx = {
  paqueteria: string
  numero_guia: string
  url_rastreo: string | null
  url_etiqueta_pdf: string | null
}

type Json = Record<string, unknown>

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function obtenerTokenSkydropx(): Promise<string> {
  const res = await fetch(`${BASE}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.SKYDROPX_CLIENT_ID,
      client_secret: process.env.SKYDROPX_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  })
  const data = (await res.json().catch(() => ({}))) as Json
  if (!res.ok || typeof data.access_token !== "string") {
    log(`ERROR oauth ${res.status}`, data)
    throw new Error(`Skydropx OAuth ${res.status}: ${JSON.stringify(data)}`)
  }
  return data.access_token
}

async function api(token: string, path: string, init?: RequestInit): Promise<Json> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  })
  const data = (await res.json().catch(() => ({}))) as Json
  if (!res.ok) {
    log(`ERROR ${init?.method ?? "GET"} ${path} ${res.status}`, { request: init?.body, response: data })
    throw new Error(`Skydropx ${path} ${res.status}: ${JSON.stringify(data)}`)
  }
  log(`OK ${init?.method ?? "GET"} ${path} ${res.status}`, data)
  return data
}

/** Parsea "Calle 1 Int. 2, Col. X, Municipio, Estado, C.P. 12345, México, Ref: ..." */
function parseDireccion(raw: string) {
  const partes = raw.split(",").map((p) => p.trim())
  const cp = raw.match(/C\.?P\.?\s*(\d{5})/i)?.[1] ?? raw.match(/\b\d{5}\b/)?.[0] ?? ""
  const colonia = partes.find((p) => /^col\.?\s/i.test(p))?.replace(/^col\.?\s*/i, "") ?? ""
  const iCol = partes.findIndex((p) => /^col\.?\s/i.test(p))
  const municipio = iCol >= 0 ? partes[iCol + 1] ?? "" : ""
  const estado = iCol >= 0 ? partes[iCol + 2] ?? "" : ""
  const referencia = partes.find((p) => /^ref:/i.test(p))?.replace(/^ref:\s*/i, "") ?? ""
  return { calle: partes[0] ?? "", colonia, municipio, estado, cp, referencia }
}

function telefono10(raw: string | null | undefined) {
  return (raw ?? "").replace(/\D/g, "").slice(-10)
}

function origen() {
  return {
    country_code: "MX",
    postal_code: process.env.ORIGEN_CP ?? "",
    area_level1: process.env.ORIGEN_ESTADO ?? "",
    area_level2: process.env.ORIGEN_CIUDAD ?? "",
    area_level3: process.env.ORIGEN_COLONIA ?? "",
    street1: (process.env.ORIGEN_CALLE ?? "").slice(0, 45),
    name: (process.env.ORIGEN_NOMBRE ?? "NÓMADA").slice(0, 30),
    company: (process.env.ORIGEN_NOMBRE ?? "NÓMADA").slice(0, 60),
    phone: telefono10(process.env.ORIGEN_TELEFONO),
    email: process.env.ORIGEN_EMAIL ?? "",
    reference: "Remitente",
  }
}

type Rate = { id?: string; success?: boolean; total?: string | number; provider_name?: string }

export async function crearGuiaSkydropx(pedido: PedidoEnvio): Promise<GuiaSkydropx> {
  const d = parseDireccion(pedido.direccion_envio ?? "")
  if (!d.cp) throw new Error("direccion_envio sin código postal.")

  const token = await obtenerTokenSkydropx()
  const from = origen()
  const to = {
    country_code: "MX",
    postal_code: d.cp,
    area_level1: d.estado,
    area_level2: d.municipio,
    area_level3: d.colonia,
    street1: d.calle.slice(0, 45),
    name: (pedido.cliente_nombre ?? "Cliente").slice(0, 30),
    company: (pedido.cliente_nombre ?? "Cliente").slice(0, 60),
    phone: telefono10(pedido.cliente_telefono),
    email: pedido.cliente_email ?? "",
    reference: (d.referencia || "Sin referencia").slice(0, 40),
  }

  // 1) Cotizar
  const pick = (a: Json) => ({
    country_code: a.country_code,
    postal_code: a.postal_code,
    area_level1: a.area_level1,
    area_level2: a.area_level2,
    area_level3: a.area_level3,
  })
  let cot = await api(token, "/quotations", {
    method: "POST",
    body: JSON.stringify({
      quotation: { address_from: pick(from), address_to: pick(to), parcels: [PAQUETE] },
    }),
  })
  const cotId = String(cot.id ?? "")
  for (let i = 0; i < 6 && !cot.is_completed; i++) {
    await sleep(1000)
    cot = await api(token, `/quotations/${cotId}`)
  }
  const rates = ((cot.rates as Rate[]) ?? []).filter((r) => r.success && r.id)
  if (!rates.length) throw new Error(`Skydropx sin tarifas: ${JSON.stringify(cot)}`)
  const rate = rates.sort((a, b) => Number(a.total) - Number(b.total))[0]

  // 2) Crear envío con la tarifa más barata
  const ship = await api(token, "/shipments", {
    method: "POST",
    body: JSON.stringify({
      shipment: {
        rate_id: rate.id,
        address_from: { ...from, reference: from.reference.slice(0, 30) },
        address_to: to,
        packages: [
          { package_number: "1", package_protected: false, consignment_note: CARTA_PORTE, package_type: TIPO_PAQUETE },
        ],
      },
    }),
  })
  const shipId = String((ship.data as Json | undefined)?.id ?? ship.id ?? "")
  if (!shipId) throw new Error(`Skydropx no devolvió id de envío: ${JSON.stringify(ship)}`)

  // 3) Esperar guía (la generación es asíncrona)
  let detalle = ship
  for (let i = 0; i < 10; i++) {
    const pkg = extraerPaquete(detalle)
    if (pkg?.tracking_number) {
      const guia = {
        paqueteria: String(pkg.carrier ?? rate.provider_name ?? "Skydropx"),
        numero_guia: String(pkg.tracking_number),
        url_rastreo: (pkg.tracking_url_provider as string) ?? null,
        url_etiqueta_pdf: (pkg.label_url as string) ?? null,
      }
      log("GUIA_GENERADA", guia)
      return guia
    }
    const attrs = ((detalle.data as Json | undefined)?.attributes as Json | undefined) ?? {}
    if (attrs.workflow_status === "failed" || attrs.error_detail) {
      log("ERROR envío fallido", attrs)
      throw new Error(`Skydropx envío ${shipId} falló: ${JSON.stringify(attrs.error_detail ?? attrs)}`)
    }
    await sleep(1500)
    detalle = await api(token, `/shipments/${shipId}`)
  }
  log("ERROR sin guía tras esperar", detalle)
  throw new Error(`Skydropx no devolvió guía para el envío ${shipId}.`)
}

function extraerPaquete(res: Json): Json | null {
  const included = (res.included as Json[] | undefined) ?? []
  const pkg = included.find((x) => x.type === "package")
  const attrs = (pkg?.attributes as Json | undefined) ?? null
  const shipAttrs = ((res.data as Json | undefined)?.attributes as Json | undefined) ?? {}
  const tracking = attrs?.tracking_number ?? shipAttrs.master_tracking_number
  if (!tracking) return null
  return { ...(attrs ?? {}), tracking_number: tracking, carrier: shipAttrs.carrier_name }
}
