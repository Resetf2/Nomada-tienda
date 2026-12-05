"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"

type ProductoLite = { id: string; Nombre: string; Precio: number | string; imagen_url: string | null }
type Msg = { role: "user" | "assistant"; content: string; productIds?: string[] }

const mxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })

const SALUDO: Msg = {
  role: "assistant",
  content: "Hola, soy tu asesor de belleza NÓMADA. Cuéntame tu tipo de piel o lo que buscas y te recomiendo lo ideal de nuestra colección.",
}

export default function AsesorBelleza<T extends ProductoLite>({
  products,
  hidden,
  onAdd,
  onOpen,
}: {
  products: T[]
  hidden?: boolean
  onAdd: (product: T) => void
  onOpen: (product: T) => void
}) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([SALUDO])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" })
  }, [messages, loading, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const text = input.trim()
    if (!text || loading) return
    const next: Msg[] = [...messages, { role: "user", content: text }]
    setMessages(next)
    setInput("")
    setLoading(true)
    try {
      const res = await fetch("/api/asesor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(1).slice(-12).map(({ role, content }) => ({ role, content })),
        }),
      })
      const data = (await res.json()) as { reply?: string; productIds?: string[]; error?: string }
      setMessages((m) => [
        ...m,
        res.ok && data.reply
          ? { role: "assistant", content: data.reply, productIds: data.productIds ?? [] }
          : { role: "assistant", content: data.error ?? "No pude responder ahora. Intenta de nuevo." },
      ])
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "Sin conexión con el asesor. Intenta de nuevo." }])
    } finally {
      setLoading(false)
    }
  }

  if (hidden) return null

  return (
    <div className="fixed bottom-5 right-5 z-[9000] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <div
          role="dialog"
          aria-label="Asesor de belleza NÓMADA"
          className="flex h-[min(560px,calc(100vh-7rem))] w-[calc(100vw-2.5rem)] max-w-[380px] flex-col border border-[#B89768]/40 bg-[#FAF8F6] shadow-[0_24px_60px_-20px_rgba(17,17,17,0.35)]"
        >
          <div className="flex items-center justify-between border-b border-[#111111]/10 px-5 py-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">Asesor virtual</p>
              <p className="[font-family:var(--font-cormorant),Georgia,serif] text-xl text-[#111111]">
                Belleza NÓMADA<span className="text-[#B89768]">.</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar asesor"
              className="text-lg text-[#111111]/50 transition-colors hover:text-[#111111]"
            >
              ✕
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
            {messages.map((m, i) => {
              const recs = (m.productIds ?? [])
                .map((id) => products.find((p) => p.id === id))
                .filter((p): p is T => !!p)
              return (
                <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                  <div
                    className={
                      m.role === "user"
                        ? "max-w-[85%] bg-[#111111] px-4 py-2.5 text-[14px] leading-relaxed text-white"
                        : "max-w-[92%] whitespace-pre-line text-[14px] leading-relaxed text-[#111111]/80"
                    }
                  >
                    {m.content}
                  </div>
                  {recs.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {recs.map((p) => (
                        <div key={p.id} className="flex items-center gap-3 border border-[#111111]/10 bg-white p-2">
                          {p.imagen_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.imagen_url} alt={p.Nombre} className="h-12 w-12 object-cover" />
                          )}
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                onOpen(p)
                                setOpen(false)
                              }}
                              className="block truncate text-left text-[13px] text-[#111111] hover:text-[#B89768]"
                            >
                              {p.Nombre}
                            </button>
                            <p className="text-[12px] text-[#111111]/55">{mxn.format(Number(p.Precio) || 0)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onAdd(p)
                              setAdded(p.id)
                              setTimeout(() => setAdded((a) => (a === p.id ? null : a)), 1600)
                            }}
                            className="shrink-0 bg-[#111111] px-3 py-2 text-[10px] uppercase tracking-[0.18em] text-white transition-colors hover:bg-[#8B1E24]"
                          >
                            {added === p.id ? "Añadido" : "Añadir"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            {loading && <p className="text-[13px] italic text-[#111111]/45">El asesor está escribiendo…</p>}
          </div>

          <form onSubmit={send} className="flex gap-2 border-t border-[#111111]/10 p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder="Ej. Tengo piel grasa, ¿qué me recomiendas?"
              className="min-w-0 flex-1 border border-[#111111]/15 bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#B89768]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-[#111111] px-4 text-[10px] uppercase tracking-[0.2em] text-white transition-colors hover:bg-[#B89768] disabled:opacity-40"
            >
              Enviar
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Cerrar asesor de belleza" : "Abrir asesor de belleza"}
        aria-expanded={open}
        className="flex h-14 items-center gap-2 rounded-full border border-[#B89768]/60 bg-[#111111] px-5 text-[10px] uppercase tracking-[0.22em] text-[#FAF8F6] shadow-[0_12px_30px_-10px_rgba(17,17,17,0.5)] transition-all duration-500 hover:bg-[#1c1c1c]"
      >
        <span className="text-[#B89768]">✦</span>
        <span className="hidden sm:inline">{open ? "Cerrar" : "Asesor"}</span>
      </button>
    </div>
  )
}
