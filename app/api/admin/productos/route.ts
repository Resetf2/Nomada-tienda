import { NextResponse } from "next/server"
import { timingSafeEqual } from "crypto"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

function autorizado(req: Request) {
  const secret = process.env.ADMIN_PANEL_SECRET ?? ""
  const given = req.headers.get("x-admin-secret") ?? ""
  if (!secret || given.length !== secret.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret))
}

const num = (v: unknown) => {
  if (v === "" || v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const txt = (v: unknown) => {
  const s = String(v ?? "").trim()
  return s || null
}

export async function GET(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  const { data, error } = await getSupabaseAdmin()
    .from("productos")
    .select("*")
    .order("orden", { ascending: true })
    .order("id", { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ productos: data })
}

export async function POST(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || !txt(b.Nombre)) return NextResponse.json({ error: "Nombre requerido" }, { status: 400 })

  const galeria = String(b.galeria_imagenes ?? "")
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const row = {
    Nombre: txt(b.Nombre),
    Beneficio: txt(b.Beneficio),
    Precio: num(b.Precio),
    Stock: num(b.Stock),
    categoria: txt(b.categoria),
    orden: num(b.orden),
    tipo_piel: txt(b.tipo_piel),
    id_producto_proveedor: txt(b.id_producto_proveedor),
    costo_origen: num(b.costo_origen),
    imagen_url: txt(b.imagen_url),
    galeria_imagenes: galeria,
  }

  const db = getSupabaseAdmin()
  const id = txt(b.id)
  const q = id ? db.from("productos").update(row).eq("id", id) : db.from("productos").insert(row)
  const { data, error } = await q.select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ producto: data })
}
