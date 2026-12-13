"use client"

import Link from "next/link"
import { useEffect, useState, type FormEvent } from "react"
import { supabase } from "@/lib/supabase"
import { proveedorDe } from "@/lib/proveedor"

const SESSION_KEY = "nomada_kit_mensual_sesion"
const PRECIO_KIT = 799
const mxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })

const INCLUYE = [
  "3 a 4 piezas de belleza y skincare, curadas cada mes",
  "Selección distinta cada mes: la caja rota con la curaduría",
  "Envío incluido, directo a tu puerta",
  "Cancelación simple cuando quieras",
]

type Form = { name: string; email: string; phone: string; address: string }
type Pieza = { Nombre: string; Precio: number }
const VACIO: Form = { name: "", email: "", phone: "", address: "" }

export default function KitMensualPage() {
  const [form, setForm] = useState<Form>(VACIO)
  const [piezas, setPiezas] = useState<Pieza[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [listo, setListo] = useState(false)

  // Sesión propia del kit: no toca el carrito normal.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY)
      if (saved) setForm({ ...VACIO, ...(JSON.parse(saved).form ?? {}) })
    } catch {}
    setListo(true)
  }, [])
  useEffect(() => {
    if (!listo) return
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ kit: "mensual", precio: PRECIO_KIT, form }))
    } catch {}
  }, [form, listo])

  // Ejemplo real de piezas CJ activas (Stock > 0 y Precio > 0) para comparar el ahorro.
  useEffect(() => {
    let cancelled = false
    supabase
      .from("productos")
      .select("Nombre, Precio, Stock, id_producto_proveedor")
      .gt("Stock", 0)
      .gt("Precio", 0)
      .order("orden", { ascending: true })
      .limit(40)
      .then(({ data }) => {
        if (cancelled || !data) return
        const cj = (data as Record<string, unknown>[])
          .filter((r) => proveedorDe(r.id_producto_proveedor) === "CJ")
          .slice(0, 4)
          .map((r) => ({ Nombre: String(r.Nombre), Precio: Number(r.Precio) }))
        setPiezas(cj)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const suma = piezas.reduce((s, p) => s + p.Precio, 0)
  const ahorro = suma - PRECIO_KIT

  const set = (k: keyof Form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: k === "phone" ? e.target.value.replace(/\D/g, "").slice(0, 10) : e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSending(true)
    setError("")
    try {
      const res = await fetch("/api/kit-mensual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customer: form }),
      })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error || "No se pudo iniciar el pago.")
      window.location.href = data.url
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar el pago.")
      setSending(false)
    }
  }

  const input =
    "mt-2 w-full border border-[#D6C7B2] bg-[#FAF8F6] px-4 py-3 text-[15px] text-[#111111] outline-none transition-colors duration-500 ease-out focus:border-[#B89768]"
  const label = "block text-[11px] uppercase tracking-[0.22em] text-[#111111]/60"

  return (
    <main className="min-h-screen bg-[#F5F2EC] text-[#111111]">
      <header className="border-b border-[#E6DFD5]">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-6">
          <Link href="/" className="[font-family:var(--font-cormorant),Georgia,serif] text-2xl tracking-[0.2em]">
            NÓMADA<span className="text-[#B89768]">.</span>
          </Link>
          <Link href="/" className="text-[11px] uppercase tracking-[0.22em] text-[#111111]/60 transition-colors duration-500 hover:text-[#B89768]">
            ← Volver a la tienda
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] gap-14 px-6 py-16 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <section>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Suscripción mensual</p>
          <h1 className="mt-4 [font-family:var(--font-cormorant),Georgia,serif] text-5xl font-normal leading-tight">
            Kit Mensual NÓMADA<span className="text-[#B89768]">.</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#111111]/70">
            Una curaduría de belleza y skincare que llega directo a ti cada mes. Descubre piezas nuevas sin buscar, y cancela cuando quieras.
          </p>

          <div className="mt-10 border border-[#D6C7B2] bg-[#FAF8F6] p-8">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Qué incluye la caja</p>
            <ul className="mt-5 space-y-3">
              {INCLUYE.map((t) => (
                <li key={t} className="flex gap-3 text-[15px] leading-relaxed text-[#111111]/80">
                  <span aria-hidden="true" className="text-[#B89768]">✦</span>
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-8 border-t border-[#E6DFD5] pt-6 [font-family:var(--font-cormorant),Georgia,serif] text-3xl">
              {mxn.format(PRECIO_KIT)} MXN al mes
              <span className="ml-3 text-[13px] uppercase tracking-[0.2em] text-[#111111]/50">envío incluido</span>
            </p>
          </div>

          {piezas.length > 0 && (
            <div className="mt-6 border border-[#E6DFD5] p-8">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Ejemplo de selección · precio individual</p>
              <ul className="mt-4 space-y-2 text-[14px] text-[#111111]/75">
                {piezas.map((p) => (
                  <li key={p.Nombre} className="flex justify-between gap-4">
                    <span>{p.Nombre}</span>
                    <span>{mxn.format(p.Precio)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 flex justify-between border-t border-[#E6DFD5] pt-4 text-[14px]">
                <span>Suma individual</span>
                <s className="text-[#111111]/45">{mxn.format(suma)}</s>
              </p>
              {ahorro > 0 && (
                <p className="mt-2 flex justify-between text-[14px]">
                  <span>Ahorro con el kit</span>
                  <span className="text-[#8A6F45]">{mxn.format(ahorro)}</span>
                </p>
              )}
              <p className="mt-3 text-[12px] text-[#111111]/45">La selección real cambia cada mes.</p>
            </div>
          )}
        </section>

        <section>
          <form onSubmit={submit} className="border border-[#D6C7B2] bg-[#FAF8F6] p-8">
            <h2 className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl font-normal">Inicia tu suscripción</h2>
            <p className="mt-2 text-[13px] text-[#111111]/55">Resumen: Kit Mensual NÓMADA · {mxn.format(PRECIO_KIT)} MXN/mes</p>
            <div className="mt-6 space-y-5">
              <label className={label}>Nombre completo
                <input required value={form.name} onChange={set("name")} autoComplete="name" className={input} />
              </label>
              <label className={label}>Correo
                <input required type="email" value={form.email} onChange={set("email")} autoComplete="email" className={input} />
              </label>
              <label className={label}>Teléfono (10 dígitos)
                <input required inputMode="numeric" value={form.phone} onChange={set("phone")} autoComplete="tel-national" className={input} />
              </label>
              <label className={label}>Dirección de envío
                <textarea required rows={3} value={form.address} onChange={set("address")} autoComplete="street-address" className={input} />
              </label>
            </div>
            {error && <p role="alert" className="mt-4 text-[13px] text-[#8B1E24]">{error}</p>}
            <button
              type="submit"
              disabled={sending}
              className="mt-8 w-full bg-[#111111] px-7 py-4 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 ease-out hover:bg-[#8B1E24] disabled:opacity-50"
            >
              {sending ? "Redirigiendo al pago…" : "Suscribirme al Kit Mensual"}
            </button>
            <p className="mt-4 text-center text-[12px] text-[#111111]/45">Pago seguro con Stripe · cancela cuando quieras</p>
          </form>
        </section>
      </div>
    </main>
  )
}
