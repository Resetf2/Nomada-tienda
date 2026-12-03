"use client"

import { useEffect, useState, type FormEvent } from "react"
import { supabase } from "@/lib/supabase"

type Evento = { fecha: string; estado?: string | null; descripcion: string }

type Pedido = {
  id: string | number
  estado: string
  paqueteria: string | null
  numero_guia: string | null
  url_rastreo: string | null
  historial_envio: Evento[] | null
}

const etapas = ["Pedido pagado", "En preparación", "En camino / En tránsito", "Entregado"]

function etapaActual(estado: string) {
  switch (estado) {
    case "pagado":
      return 1
    case "preparacion":
    case "en_preparacion":
      return 2
    case "en_transito":
      return 3
    case "entregado":
      return 4
    default:
      return 0
  }
}

const inputClass =
  "mt-2 w-full border border-[#111111]/15 bg-transparent px-3 py-3 text-sm text-[#111111] outline-none transition-colors focus:border-[#111111]"
const labelClass = "text-[10px] uppercase tracking-[0.25em] text-[#B89768]"

export default function RastreoPage() {
  const [id, setId] = useState("")
  const [metodo, setMetodo] = useState<"email" | "telefono">("email")
  const [email, setEmail] = useState("")
  const [telefono, setTelefono] = useState("")
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const pedidoId = pedido ? String(pedido.id) : null

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("pedido")
    if (q) setId(q)
  }, [])

  useEffect(() => {
    if (!pedidoId) return
    const channel = supabase
      .channel(`pedido-${pedidoId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "pedidos", filter: `id=eq.${pedidoId}` },
        (payload) => {
          const row = payload.new as Partial<Pedido>
          setPedido((current) =>
            current
              ? {
                  ...current,
                  estado: row.estado ?? current.estado,
                  paqueteria: row.paqueteria ?? current.paqueteria,
                  numero_guia: row.numero_guia ?? current.numero_guia,
                  url_rastreo: row.url_rastreo ?? current.url_rastreo,
                  historial_envio: row.historial_envio ?? current.historial_envio,
                }
              : current,
          )
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [pedidoId])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setPedido(null)
    setLoading(true)
    try {
      const res = await fetch("/api/rastreo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          metodo === "email"
            ? { id: id.trim(), metodo, email: email.trim() }
            : { id: id.trim(), metodo, telefono: telefono.replace(/\D/g, "") },
        ),
      })
      const data = (await res.json()) as { pedido?: Pedido; error?: string }
      if (!res.ok || !data.pedido) throw new Error(data.error || "No se pudo consultar.")
      setPedido(data.pedido)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo consultar.")
    } finally {
      setLoading(false)
    }
  }

  async function copyGuia() {
    if (!pedido?.numero_guia) return
    await navigator.clipboard.writeText(pedido.numero_guia)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const etapa = pedido ? etapaActual(pedido.estado) : 0
  const historial = [...(pedido?.historial_envio ?? [])].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime(),
  )

  return (
    <div className="min-h-screen bg-[#FAF8F6] text-[#111111]">
      <header className="border-b border-[#111111]/10">
        <nav
          aria-label="Navegación principal"
          className="mx-auto flex h-[4.25rem] max-w-[1200px] items-center justify-between px-6"
        >
          <a
            href="/"
            className="[font-family:var(--font-cormorant),Georgia,serif] text-[1.35rem] font-medium tracking-[0.22em] uppercase"
          >
            Nómada<span className="text-[#B89768]">.</span>
          </a>
          <ul className="flex items-center gap-6 text-[11px] uppercase tracking-[0.25em]">
            <li>
              <a href="/#coleccion" className="text-[#111111]/55 hover:text-[#111111]">
                Colección
              </a>
            </li>
            <li>
              <a href="/rastreo" aria-current="page" className="border-b border-[#B89768]">
                Rastrear pedido
              </a>
            </li>
          </ul>
        </nav>
      </header>

      <main className="mx-auto max-w-[720px] px-6 py-16">
        <p className={labelClass}>Seguimiento</p>
        <h1 className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-4xl">
          Rastrear pedido
        </h1>

        <form onSubmit={handleSubmit} className="mt-10 space-y-5">
          <label className="block">
            <span className={labelClass}>Número de pedido</span>
            <input required value={id} onChange={(e) => setId(e.target.value)} className={inputClass} />
          </label>
          <div>
            <div role="tablist" aria-label="Verificar con" className="flex gap-6 border-b border-[#111111]/10">
              {(
                [
                  ["email", "Correo electrónico"],
                  ["telefono", "Número de celular"],
                ] as const
              ).map(([valor, texto]) => (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={metodo === valor}
                  onClick={() => setMetodo(valor)}
                  className={`-mb-px cursor-pointer border-b pb-2 text-[10px] uppercase tracking-[0.25em] transition-colors ${
                    metodo === valor
                      ? "border-[#B89768] text-[#111111]"
                      : "border-transparent text-[#111111]/45 hover:text-[#111111]"
                  }`}
                >
                  {texto}
                </button>
              ))}
            </div>
            {metodo === "email" ? (
              <label className="mt-4 block">
                <span className={labelClass}>Correo electrónico</span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  autoComplete="email"
                />
              </label>
            ) : (
              <label className="mt-4 block">
                <span className={labelClass}>Celular (10 dígitos)</span>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  pattern="\d{10}"
                  maxLength={10}
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  className={inputClass}
                  autoComplete="tel-national"
                />
              </label>
            )}
          </div>
          {error && (
            <p role="alert" className="border border-[#8B1E24]/30 bg-[#8B1E24]/5 px-3 py-3 text-sm text-[#8B1E24]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer bg-[#111111] px-6 py-4 text-[11px] uppercase tracking-[0.25em] text-white transition-colors hover:bg-[#8B1E24] disabled:opacity-50"
          >
            {loading ? "Consultando…" : "Consultar"}
          </button>
        </form>

        {pedido && (
          <section className="mt-14" aria-live="polite">
            <p className={labelClass}>Pedido #{String(pedido.id)}</p>

            <ol className="mt-6 grid grid-cols-4 gap-2">
              {etapas.map((nombre, i) => {
                const done = etapa >= i + 1
                return (
                  <li key={nombre} className="text-center">
                    <div className={`h-[3px] ${done ? "bg-[#B89768]" : "bg-[#111111]/10"}`} />
                    <span
                      className={`mt-3 grid size-7 mx-auto place-items-center border text-[11px] ${
                        done ? "border-[#B89768] bg-[#B89768] text-white" : "border-[#111111]/20 text-[#111111]/40"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <p className={`mt-2 text-[11px] leading-snug ${done ? "text-[#111111]" : "text-[#111111]/45"}`}>
                      {nombre}
                    </p>
                  </li>
                )
              })}
            </ol>

            <dl className="mt-10 space-y-4 border-t border-[#111111]/10 pt-6 text-sm">
              <div>
                <dt className={labelClass}>Paquetería</dt>
                <dd className="mt-1">{pedido.paqueteria || "Pendiente de asignar"}</dd>
              </div>
              <div>
                <dt className={labelClass}>Número de guía</dt>
                <dd className="mt-1 flex items-center gap-3">
                  {pedido.numero_guia ? (
                    <>
                      <span className="font-mono">{pedido.numero_guia}</span>
                      <button
                        type="button"
                        onClick={copyGuia}
                        className="cursor-pointer border border-[#111111]/20 px-3 py-1 text-[10px] uppercase tracking-[0.2em] hover:border-[#111111]"
                      >
                        {copied ? "Copiado" : "Copiar"}
                      </button>
                    </>
                  ) : (
                    "Aún sin guía"
                  )}
                </dd>
              </div>
              {pedido.url_rastreo && (
                <div>
                  <dt className={labelClass}>Rastreo de la paquetería</dt>
                  <dd className="mt-1">
                    <a
                      href={pedido.url_rastreo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-[#B89768] underline-offset-4"
                    >
                      Abrir seguimiento
                    </a>
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-10 border-t border-[#111111]/10 pt-6">
              <p className={labelClass}>Historial de envío</p>
              {historial.length === 0 ? (
                <p className="mt-3 text-sm text-[#111111]/55">Sin movimientos todavía.</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {historial.map((e, i) => (
                    <li key={`${e.fecha}-${i}`} className="border-l border-[#B89768] pl-4 text-sm">
                      <p className="text-[11px] uppercase tracking-[0.15em] text-[#111111]/50">
                        {new Date(e.fecha).toLocaleString("es-MX")}
                      </p>
                      <p className="mt-1">{e.descripcion}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
