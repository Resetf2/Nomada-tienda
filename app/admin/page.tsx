"use client"

import { useState } from "react"

type P = Record<string, unknown>
const CAMPOS = [
  "Nombre", "Beneficio", "Precio", "Stock", "categoria", "orden", "tipo_piel",
  "id_producto_proveedor", "costo_origen", "imagen_url", "galeria_imagenes",
] as const
const vacio = () => Object.fromEntries(CAMPOS.map((c) => [c, ""])) as Record<string, string>
const INICIALES = ["id_producto_proveedor", "Stock", "costo_origen"]
const LARGOS = ["Beneficio", "galeria_imagenes"]

export default function AdminPage() {
  const [secret, setSecret] = useState("")
  const [lista, setLista] = useState<P[]>([])
  const [form, setForm] = useState<Record<string, string>>(vacio())
  const [id, setId] = useState("")
  const [msg, setMsg] = useState("")
  const [listo, setListo] = useState(false)

  const headers = { "Content-Type": "application/json", "x-admin-secret": secret }

  async function cargar() {
    const r = await fetch("/api/admin/productos", { headers })
    const j = await r.json()
    if (!r.ok) return setMsg(j.error ?? "Error")
    setLista(j.productos)
    setMsg(`${j.productos.length} productos`)
  }

  async function guardar() {
    const r = await fetch("/api/admin/productos", { method: "POST", headers, body: JSON.stringify({ ...form, id }) })
    const j = await r.json()
    if (!r.ok) return setMsg(j.error ?? "Error")
    setMsg("Guardado ✓")
    setForm(vacio())
    setId("")
    setListo(false)
    cargar()
  }

  function editar(p: P) {
    const f = vacio()
    for (const c of CAMPOS) {
      const v = p[c]
      f[c] = Array.isArray(v) ? v.join("\n") : v == null ? "" : String(v)
    }
    setForm(f)
    setId(String(p.id))
    setListo(true)
  }

  async function autocompletar() {
    setMsg("Generando…")
    const r = await fetch("/api/admin/autocompletar", { method: "POST", headers, body: JSON.stringify(form) })
    const j = await r.json()
    if (!r.ok) return setMsg(j.error ?? "Error")
    setForm((f) => ({
      ...f,
      Nombre: j.Nombre,
      Beneficio: j.Beneficio,
      categoria: j.categoria,
      tipo_piel: j.tipo_piel,
      Precio: j.Precio != null ? String(j.Precio) : f.Precio,
    }))
    setListo(true)
    setMsg(j.usoIA ? "Autocompletado con IA ✓" : "Sin API key: campos base generados")
  }

  function sugerir() {
    const c = Number(form.costo_origen)
    if (!Number.isFinite(c) || form.costo_origen === "") return setMsg("Ingresa costo_origen")
    setForm({ ...form, Precio: String(Math.round((c + 120) * 1.8)) })
  }

  const mostrar = listo || !!id
  const inp = "mt-1 w-full border border-black/20 px-3 py-2 text-sm"

  return (
    <main className="mx-auto max-w-3xl p-6 text-[#111]">
      <h1 className="text-xl font-medium">Panel de productos</h1>
      <div className="mt-4 flex gap-2">
        <input type="password" placeholder="Clave de acceso" value={secret} onChange={(e) => setSecret(e.target.value)} className={inp} />
        <button onClick={cargar} className="bg-black px-4 text-sm text-white">Entrar</button>
      </div>
      <p className="mt-2 text-sm text-black/60">{msg}</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {CAMPOS.filter((c) => mostrar || INICIALES.includes(c)).map((c) => (
          <label key={c} className={`text-xs uppercase tracking-wide ${LARGOS.includes(c) ? "sm:col-span-2" : ""}`}>
            {c}
            {LARGOS.includes(c) ? (
              <textarea rows={3} className={inp} value={form[c]} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
            ) : (
              <input className={inp} value={form[c]} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
            )}
            {c === "costo_origen" && (
              <button type="button" onClick={sugerir} className="mt-1 text-[11px] underline">
                Calcular precio sugerido (costo + 120) × 1.8
              </button>
            )}
          </label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        {!mostrar && <button onClick={autocompletar} className="bg-black px-4 py-2 text-sm text-white">Crear con IA</button>}
        {mostrar && <button onClick={guardar} className="bg-black px-4 py-2 text-sm text-white">{id ? "Actualizar" : "Crear"}</button>}
        {mostrar && <button onClick={() => { setId(""); setForm(vacio()); setListo(false) }} className="border px-4 py-2 text-sm">Nuevo</button>}
      </div>

      <ul className="mt-8 divide-y divide-black/10 text-sm">
        {lista.map((p) => (
          <li key={String(p.id)} className="flex justify-between py-2">
            <span>{String(p.Nombre)} · ${String(p.Precio)} · {String(p.categoria ?? "")}</span>
            <button onClick={() => editar(p)} className="underline">Editar</button>
          </li>
        ))}
      </ul>
    </main>
  )
}
