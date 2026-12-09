import { NextResponse } from "next/server"
import { timingSafeEqual } from "crypto"

const CATS = ["Skincare", "Maquillaje", "Labiales"] as const
const PIELES = ["Todo tipo de piel", "Piel seca", "Piel grasa", "Piel mixta", "Piel sensible", "Piel madura"]

function autorizado(req: Request) {
  const secret = process.env.ADMIN_PANEL_SECRET ?? ""
  const given = req.headers.get("x-admin-secret") ?? ""
  if (!secret || given.length !== secret.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret))
}

const SYSTEM = `Eres el editor de catálogo de NÓMADA, marca de alta cosmética cruelty-free en México. Estética: elegante, sobria, cálida, sin exageraciones ni emojis ni mayúsculas gritonas.
Devuelve SOLO un JSON válido con estas claves:
- "Nombre": nombre comercial corto y elegante en español (máx. 6 palabras).
- "Beneficio": 3 a 4 líneas cortas separadas por "\n", cada una un beneficio concreto. No inventes ingredientes ni certificaciones.
- "categoria": exactamente uno de ${CATS.join(", ")}.
- "tipo_piel": uno de ${PIELES.join(", ")}.
Sin texto fuera del JSON.`

type Campos = { Nombre: string; Beneficio: string; categoria: string; tipo_piel: string }

function base(id: string): Campos {
  return {
    Nombre: id ? `Producto NÓMADA ${id}` : "Producto NÓMADA",
    Beneficio: "Cuidado diario de alta calidad\nFórmula cruelty-free\nAcabado elegante y natural",
    categoria: "Skincare",
    tipo_piel: "Todo tipo de piel",
  }
}

function parse(raw: string, id: string): Campos {
  const b = base(id)
  try {
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, unknown>
    const cat = CATS.find((c) => c.toLowerCase() === String(j.categoria ?? "").trim().toLowerCase())
    return {
      Nombre: String(j.Nombre ?? "").trim() || b.Nombre,
      Beneficio: String(j.Beneficio ?? "").trim() || b.Beneficio,
      categoria: cat ?? b.categoria,
      tipo_piel: String(j.tipo_piel ?? "").trim() || b.tipo_piel,
    }
  } catch {
    return b
  }
}

async function ia(prompt: string): Promise<string | null> {
  const a = process.env.ANTHROPIC_API_KEY
  const o = process.env.OPENAI_API_KEY
  if (a) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": a, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: "claude-haiku-4-5", max_tokens: 500, system: SYSTEM, messages: [{ role: "user", content: prompt }] }),
    })
    if (!r.ok) return null
    const j = await r.json()
    return j?.content?.[0]?.text ?? null
  }
  if (o) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${o}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }],
      }),
    })
    if (!r.ok) return null
    const j = await r.json()
    return j?.choices?.[0]?.message?.content ?? null
  }
  return null
}

export async function POST(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })

  const id = String(b.id_producto_proveedor ?? "").trim().slice(0, 80)
  const costo = Number(b.costo_origen)
  const Precio = Number.isFinite(costo) && String(b.costo_origen ?? "") !== "" ? Math.round((costo + 120) * 1.8) : null

  const prompt = `Producto de proveedor ID: ${id || "—"}. Costo de origen: ${Number.isFinite(costo) ? costo : "—"} MXN. Stock: ${String(b.Stock ?? "—")}.
Imagen principal: ${String(b.imagen_url ?? "—").slice(0, 300)}
Galería: ${String(b.galeria_imagenes ?? "—").slice(0, 600)}
Redacta la ficha del producto.`

  let campos: Campos
  let usoIA = false
  try {
    const raw = await ia(prompt)
    usoIA = raw != null
    campos = raw ? parse(raw, id) : base(id)
  } catch {
    campos = base(id)
  }
  return NextResponse.json({ ...campos, Precio, usoIA })
}
