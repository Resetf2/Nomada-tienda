"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react"
import { supabase } from "@/lib/supabase"

const links = [
  { label: "Inicio", href: "#" },
  { label: "Colección", href: "#coleccion" },
  { label: "Atelier", href: "#atelier" },
  { label: "Rastrear pedido", href: "/rastreo" },
  { label: "Contacto", href: "#footer" },
]

const filters = ["Todos", "Labiales", "Rostro", "Ojos", "Skincare"] as const

type Producto = {
  id: string
  Nombre: string
  Beneficio: string | null
  Precio: number | string
  imagen_url: string | null
  Stock: number | null
}

type CartItem = {
  id: string
  name: string
  price: number
  image: string | null
  quantity: number
}

type Filter = (typeof filters)[number]

const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
})

const toneSwatches = [
  { name: "Rojo rubí", color: "#8B1E24" },
  { name: "Nude rosado", color: "#D4A5A5" },
  { name: "Terracota", color: "#A65A3A" },
]

function productId(product: Producto) {
  if (product.id) return product.id
  return `${product.Nombre}::${product.Precio}::${product.imagen_url ?? ""}`
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "")
}

function matchesFilter(product: Producto, filter: Filter) {
  if (filter === "Todos") return true
  const haystack = `${product.Nombre} ${product.Beneficio ?? ""}`.toLowerCase()
  const map: Record<Exclude<Filter, "Todos">, string[]> = {
    Labiales: ["labial", "lipstick", "lip", "gloss", "rouge"],
    Rostro: ["rostro", "base", "blush", "contour", "powder", "polvo", "highlighter"],
    Ojos: ["ojo", "sombra", "mascara", "máscara", "liner", "ceja"],
    Skincare: ["piel", "sérum", "serum", "crema", "limpiador", "hidrat", "skincare", "ácido", "acido"],
  }
  return map[filter].some((keyword) => haystack.includes(keyword))
}

function Reveal({
  children,
  className = "",
  delay = 0,
  as: Tag = "div",
}: {
  children: React.ReactNode
  className?: string
  delay?: number
  as?: "div" | "li" | "section"
}) {
  const ref = useRef<HTMLElement | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.12 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <Tag
      ref={ref as never}
      style={{ "--reveal-delay": `${delay}ms` } as React.CSSProperties}
      className={`reveal ${visible ? "is-visible" : ""} ${className}`}
    >
      {children}
    </Tag>
  )
}

function Navbar({
  cartCount,
  setIsCartOpen,
}: {
  cartCount: number
  setIsCartOpen: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const active = "Inicio"

  return (
    <header className="sticky top-0 z-40 border-b border-[#111111]/10 bg-[#FAF8F6]/92 backdrop-blur-md">
      <nav
        aria-label="Navegación principal"
        className="mx-auto grid h-[4.25rem] max-w-[1200px] grid-cols-[auto_1fr_auto] items-center gap-4 px-6"
      >
        <a
          href="#"
          className="shrink-0 [font-family:var(--font-playfair),Georgia,serif] text-[1.35rem] font-medium tracking-[0.22em] text-[#111111] uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
        >
          Nómada<span className="text-[#B89768]">.</span>
        </a>

        <ul className="hidden items-center justify-center gap-10 md:flex">
          {links.map((link) => {
            const isActive = link.label === active
            return (
              <li key={link.label}>
                <a
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative py-1 text-[11px] uppercase tracking-[0.22em] transition-all duration-500 lux-ease hover:text-[#111111] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                    isActive ? "text-[#111111]" : "text-[#111111]/55"
                  }`}
                >
                  {link.label}
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 left-0 h-px w-full origin-left bg-[#B89768] transition-transform duration-300 group-hover:scale-x-100 ${
                      isActive ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </a>
              </li>
            )
          })}
        </ul>

        <div className="flex shrink-0 items-center gap-1 justify-self-end">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label={`Bolsa de compras, ${cartCount} ${cartCount === 1 ? "producto" : "productos"}`}
            className="relative z-10 grid size-10 cursor-pointer place-items-center text-[#111111] transition-all duration-500 lux-ease hover:text-[#B89768] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
            {cartCount > 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-[2px] top-1 grid h-[17px] min-w-[17px] place-items-center bg-[#8B1E24] px-1 text-[10px] font-medium text-white"
              >
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={open}
            aria-controls="mobileMenu"
            className="grid size-10 place-items-center text-[#111111] md:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
              <path d="M4 8h16M4 16h16" />
            </svg>
          </button>
        </div>
      </nav>

      <div
        id="mobileMenu"
        className={`${open ? "block" : "hidden"} border-t border-[#111111]/10 px-6 pb-4 pt-2 md:hidden`}
      >
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            aria-current={link.label === active ? "page" : undefined}
            className="block border-b border-[#111111]/10 py-3 text-[12px] uppercase tracking-[0.22em] text-[#111111] last:border-b-0"
          >
            {link.label}
          </a>
        ))}
      </div>
    </header>
  )
}

type CheckoutForm = {
  name: string
  email: string
  phone: string
  cp: string
  estado: string
  municipio: string
  colonia: string
  calle: string
  numExt: string
  numInt: string
  referencias: string
}

const emptyCheckoutForm: CheckoutForm = {
  name: "",
  email: "",
  phone: "",
  cp: "",
  estado: "",
  municipio: "",
  colonia: "",
  calle: "",
  numExt: "",
  numInt: "",
  referencias: "",
}

const OTRA_COLONIA = "__otra__"
const inputClass =
  "mt-2 w-full border border-[#111111]/15 bg-transparent px-3 py-3 text-sm text-[#111111] outline-none transition-all duration-500 lux-ease focus:border-[#111111]"
const labelClass = "text-[10px] uppercase tracking-[0.22em] text-[#B89768]"

function CartDrawer({
  open,
  items,
  onClose: onCloseNow,
  onIncrease,
  onDecrease,
  onRemove,
}: {
  open: boolean
  items: CartItem[]
  onClose: () => void
  onIncrease: (id: string) => void
  onDecrease: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [closing, setClosing] = useState(false)
  const [step, setStep] = useState<"cart" | "checkout">("cart")
  const [form, setForm] = useState<CheckoutForm>(emptyCheckoutForm)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [colonias, setColonias] = useState<string[]>([])
  const [coloniaOtra, setColoniaOtra] = useState(false)
  const [cpStatus, setCpStatus] = useState<"idle" | "loading" | "ok" | "error">("idle")
  const [calles, setCalles] = useState<string[]>([])

  const onClose = useCallback(() => {
    setClosing(true)
    window.setTimeout(onCloseNow, 380)
  }, [onCloseNow])

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open, onClose])

  function handleCpChange(value: string) {
    const cp = digitsOnly(value).slice(0, 5)
    setForm((c) => ({ ...c, cp, ...(cp.length < 5 ? { estado: "", municipio: "", colonia: "" } : {}) }))
    if (cp.length < 5) {
      setColonias([])
      setColoniaOtra(false)
      setCpStatus("idle")
      return
    }
    setCpStatus("loading")
    fetch(`/api/cp-mexico?cp=${cp}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          estado?: string
          municipio?: string
          colonias?: string[]
        }
        if (!res.ok) throw new Error()
        setColonias(data.colonias ?? [])
        setColoniaOtra(!data.colonias?.length)
        setForm((c) =>
          c.cp !== cp
            ? c
            : { ...c, estado: data.estado ?? "", municipio: data.municipio ?? "", colonia: "" },
        )
        setCpStatus("ok")
      })
      .catch(() => {
        setColonias([])
        setColoniaOtra(true)
        setCpStatus("error")
      })
  }

  useEffect(() => {
    const q = form.calle.trim()
    if (q.length < 3) return
    const timer = setTimeout(() => {
      fetch(`/api/calles?q=${encodeURIComponent(q)}&cp=${form.cp}`)
        .then((res) => res.json())
        .then((data: { calles?: string[] }) => setCalles(data.calles ?? []))
        .catch(() => setCalles([]))
    }, 450)
    return () => clearTimeout(timer)
  }, [form.calle, form.cp])

  async function handleCheckoutSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCheckoutError(null)

    const phoneDigits = digitsOnly(form.phone)
    if (phoneDigits.length !== 10) {
      setCheckoutError("El teléfono debe tener exactamente 10 dígitos.")
      return
    }

    if (!/^\d{5}$/.test(form.cp) || form.cp === "00000") {
      setCheckoutError("Ingresa un código postal mexicano de 5 dígitos.")
      return
    }
    if (!form.estado.trim() || !form.municipio.trim() || !form.colonia.trim()) {
      setCheckoutError("Completa estado, municipio y colonia.")
      return
    }

    const direccion = [
      `${form.calle.trim()} ${form.numExt.trim()}${form.numInt.trim() ? ` Int. ${form.numInt.trim()}` : ""}`,
      `Col. ${form.colonia.trim()}`,
      `${form.municipio.trim()}, ${form.estado.trim()}`,
      `C.P. ${form.cp}`,
      "México",
      form.referencias.trim() ? `Ref: ${form.referencias.trim()}` : "",
    ]
      .filter(Boolean)
      .join(", ")

    setCheckoutLoading(true)

    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: {
            name: form.name.trim(),
            email: form.email.trim(),
            phone: phoneDigits,
            address: direccion,
          },
          items: items.map((item) => ({
            id: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity,
            image: item.image,
          })),
        }),
      })

      const data = (await response.json()) as { url?: string; error?: string }

      if (!response.ok || !data.url) {
        throw new Error(data.error || "No se pudo iniciar el pago.")
      }

      window.location.href = data.url
    } catch (error) {
      setCheckoutError(
        error instanceof Error
          ? error.message
          : "No se pudo iniciar el pago. Intenta de nuevo.",
      )
      setCheckoutLoading(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[9999] flex justify-end">
      <button
        type="button"
        aria-label="Cerrar bolsa"
        onClick={onClose}
        className={`absolute inset-0 bg-[#111111]/50 ${closing ? "overlay-out" : "overlay-in"}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className={`relative z-10 flex h-full w-full max-w-md flex-col ${closing ? "drawer-out" : "drawer-in"} border-l border-[#111111]/15 bg-white shadow-[-20px_0_50px_rgba(17,17,17,0.25)]`}
      >
        <div className="flex items-center justify-between border-b border-[#111111]/10 px-6 py-5">
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
              {step === "cart" ? "Bolsa" : "Envío"}
            </p>
            <h2
              id="cart-title"
              className="mt-1 [font-family:var(--font-playfair),Georgia,serif] text-2xl text-[#111111]"
            >
              {step === "cart" ? "Tu selección" : "Datos de envío"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bolsa"
            className="grid size-10 place-items-center text-[#111111] transition-all duration-500 lux-ease hover:text-[#B89768] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {step === "checkout" ? (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-5">
              <p className="text-sm leading-relaxed text-[#111111]/60">
                Completa tus datos para continuar al pago seguro.
              </p>

              <label className="block">
                <span className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
                  Nombre completo
                </span>
                <input
                  required
                  name="name"
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  className="mt-2 w-full border border-[#111111]/15 bg-transparent px-3 py-3 text-sm text-[#111111] outline-none transition-all duration-500 lux-ease focus:border-[#111111]"
                  autoComplete="name"
                />
              </label>

              <label className="block">
                <span className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
                  Correo electrónico
                </span>
                <input
                  required
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                  className="mt-2 w-full border border-[#111111]/15 bg-transparent px-3 py-3 text-sm text-[#111111] outline-none transition-all duration-500 lux-ease focus:border-[#111111]"
                  autoComplete="email"
                />
              </label>

              <label className="block">
                <span className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
                  Teléfono
                </span>
                <input
                  required
                  type="tel"
                  name="phone"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  maxLength={10}
                  title="Ingresa 10 dígitos"
                  value={form.phone}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      phone: digitsOnly(event.target.value).slice(0, 10),
                    }))
                  }
                  className="mt-2 w-full border border-[#111111]/15 bg-transparent px-3 py-3 text-sm text-[#111111] outline-none transition-all duration-500 lux-ease focus:border-[#111111]"
                  autoComplete="tel"
                />
              </label>

              <p className="pt-2 text-[10px] uppercase tracking-[0.22em] text-[#111111]/45">
                Dirección de envío · solo México
              </p>

              <label className="block">
                <span className={labelClass}>Código postal</span>
                <input
                  required
                  name="cp"
                  inputMode="numeric"
                  pattern="[0-9]{5}"
                  maxLength={5}
                  title="5 dígitos"
                  value={form.cp}
                  onChange={(event) => handleCpChange(event.target.value)}
                  className={inputClass}
                  autoComplete="postal-code"
                />
                {cpStatus === "loading" && (
                  <span className="mt-1 block text-xs text-[#111111]/50">Buscando…</span>
                )}
                {cpStatus === "error" && (
                  <span className="mt-1 block text-xs text-[#8B1E24]">
                    No encontramos el CP; completa los datos manualmente.
                  </span>
                )}
              </label>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className={labelClass}>Estado</span>
                  <input
                    required
                    name="estado"
                    value={form.estado}
                    onChange={(event) => setForm((c) => ({ ...c, estado: event.target.value }))}
                    className={inputClass}
                    autoComplete="address-level1"
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Municipio / Alcaldía</span>
                  <input
                    required
                    name="municipio"
                    value={form.municipio}
                    onChange={(event) => setForm((c) => ({ ...c, municipio: event.target.value }))}
                    className={inputClass}
                    autoComplete="address-level2"
                  />
                </label>
              </div>

              <label className="block">
                <span className={labelClass}>Colonia</span>
                {colonias.length > 0 && (
                  <select
                    value={coloniaOtra ? OTRA_COLONIA : form.colonia}
                    onChange={(event) => {
                      const v = event.target.value
                      setColoniaOtra(v === OTRA_COLONIA)
                      setForm((c) => ({ ...c, colonia: v === OTRA_COLONIA ? "" : v }))
                    }}
                    className={inputClass}
                    required={!coloniaOtra}
                  >
                    <option value="">Selecciona tu colonia</option>
                    {colonias.map((colonia) => (
                      <option key={colonia} value={colonia}>
                        {colonia}
                      </option>
                    ))}
                    <option value={OTRA_COLONIA}>Otra (escribir)</option>
                  </select>
                )}
                {(colonias.length === 0 || coloniaOtra) && (
                  <input
                    required
                    name="colonia"
                    placeholder="Escribe tu colonia"
                    value={form.colonia}
                    onChange={(event) => setForm((c) => ({ ...c, colonia: event.target.value }))}
                    className={inputClass}
                  />
                )}
              </label>

              <label className="block">
                <span className={labelClass}>Calle</span>
                <input
                  required
                  name="calle"
                  list="calles-sugeridas"
                  value={form.calle}
                  onChange={(event) => setForm((c) => ({ ...c, calle: event.target.value }))}
                  className={inputClass}
                  autoComplete="address-line1"
                />
                <datalist id="calles-sugeridas">
                  {calles.map((calle) => (
                    <option key={calle} value={calle} />
                  ))}
                </datalist>
              </label>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className={labelClass}>Núm. exterior</span>
                  <input
                    required
                    name="numExt"
                    value={form.numExt}
                    onChange={(event) => setForm((c) => ({ ...c, numExt: event.target.value }))}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Núm. interior</span>
                  <input
                    name="numInt"
                    value={form.numInt}
                    onChange={(event) => setForm((c) => ({ ...c, numInt: event.target.value }))}
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="block">
                <span className={labelClass}>Referencias</span>
                <textarea
                  name="referencias"
                  rows={2}
                  value={form.referencias}
                  onChange={(event) => setForm((c) => ({ ...c, referencias: event.target.value }))}
                  className={`${inputClass} resize-none`}
                />
              </label>

              {checkoutError && (
                <p className="border border-[#8B1E24]/30 bg-[#8B1E24]/5 px-3 py-3 text-sm leading-relaxed text-[#8B1E24]" role="alert">
                  {checkoutError}
                </p>
              )}
            </form>
          ) : items.length === 0 ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
              <p className="[font-family:var(--font-playfair),Georgia,serif] text-xl text-[#111111]">
                Tu bolsa está vacía
              </p>
              <p className="mt-3 max-w-[220px] text-sm leading-relaxed text-[#111111]/55">
                Explora la colección y añade piezas de alta cosmética.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-8 border border-[#111111] px-6 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 lux-ease hover:border-[#B89768] hover:text-[#B89768]"
              >
                Seguir explorando
              </button>
            </div>
          ) : (
            <ul className="space-y-6">
              {items.map((item) => (
                <li key={item.id} className="flex gap-4 border-b border-[#111111]/8 pb-6 last:border-b-0">
                  <div className="size-24 shrink-0 overflow-hidden bg-[#ECE7E1]">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full bg-[#E5DFD7]" />
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="[font-family:var(--font-playfair),Georgia,serif] text-lg leading-snug text-[#111111]">
                        {item.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        aria-label={`Quitar ${item.name}`}
                        className="text-[10px] uppercase tracking-[0.2em] text-[#111111]/45 transition-all duration-500 lux-ease hover:text-[#8B1E24]"
                      >
                        Quitar
                      </button>
                    </div>

                    <p className="mt-2 text-[12px] uppercase tracking-[0.2em] text-[#111111]">
                      {mxn.format(item.price)} MXN
                    </p>

                    <div className="mt-auto flex items-center justify-between pt-4">
                      <div className="inline-flex items-center border border-[#111111]/15">
                        <button
                          type="button"
                          onClick={() => onDecrease(item.id)}
                          aria-label={`Reducir cantidad de ${item.name}`}
                          className="grid size-9 place-items-center text-[#111111] transition-all duration-500 lux-ease hover:bg-[#111111] hover:text-white"
                        >
                          −
                        </button>
                        <span className="min-w-10 text-center text-[12px] tracking-[0.15em] text-[#111111]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onIncrease(item.id)}
                          aria-label={`Aumentar cantidad de ${item.name}`}
                          className="grid size-9 place-items-center text-[#111111] transition-all duration-500 lux-ease hover:bg-[#111111] hover:text-white"
                        >
                          +
                        </button>
                      </div>
                      <p className="text-[12px] uppercase tracking-[0.15em] text-[#111111]/70">
                        {mxn.format(item.price * item.quantity)} MXN
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-[#111111]/10 px-6 py-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
                {itemCount} {itemCount === 1 ? "pieza" : "piezas"}
              </p>
              <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-[#111111]/55">
                Subtotal
              </p>
            </div>
            <p className="[font-family:var(--font-playfair),Georgia,serif] text-2xl text-[#111111]">
              {mxn.format(subtotal)} MXN
            </p>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-[#111111]/50">
            Envío cortesía en compras desde $999 MXN.
          </p>

          {step === "checkout" ? (
            <div className="mt-5 space-y-3">
              <button
                type="submit"
                form="checkout-form"
                disabled={checkoutLoading || items.length === 0}
                className="w-full bg-[#111111] px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24] disabled:cursor-not-allowed disabled:bg-[#111111]/25 disabled:hover:bg-[#111111]/25"
              >
                {checkoutLoading ? "Redirigiendo…" : "Proceder al pago"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("cart")
                  setCheckoutError(null)
                }}
                disabled={checkoutLoading}
                className="w-full border border-[#111111]/20 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 lux-ease hover:border-[#B89768] hover:text-[#B89768]"
              >
                Volver a la bolsa
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => {
                setCheckoutError(null)
                setStep("checkout")
              }}
              className="mt-5 w-full bg-[#111111] px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24] disabled:cursor-not-allowed disabled:bg-[#111111]/25 disabled:hover:bg-[#111111]/25"
            >
              Finalizar pedido
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}

function mapProducto(row: Record<string, unknown>): Producto {
  const stockValue = row.Stock == null ? null : Number(row.Stock)
  return {
    id: String(row.id ?? ""),
    Nombre: String(row.Nombre ?? ""),
    Beneficio: row.Beneficio == null ? null : String(row.Beneficio),
    Precio: row.Precio as number | string,
    imagen_url: row.imagen_url == null ? null : String(row.imagen_url),
    Stock: stockValue != null && Number.isFinite(stockValue) ? stockValue : null,
  }
}

export default function Home() {
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [products, setProducts] = useState<Producto[]>([])
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [filter, setFilter] = useState<Filter>("Todos")
  const [addedProductId, setAddedProductId] = useState<string | null>(null)
  const addedTimerRef = useRef<number | null>(null)

  const [cartSession, setCartSession] = useState(0)
  const [showSuccess, setShowSuccess] = useState(false)
  const [pedidoId, setPedidoId] = useState("")
  const [idCopied, setIdCopied] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get("exito") !== "true") return
    setCartItems([])
    setPedidoId(params.get("pedido_id") ?? "")
    setShowSuccess(true)
    params.delete("exito")
    params.delete("pedido_id")
    const qs = params.toString()
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash,
    )
  }, [])

  // Cambiar la key reinicia el paso y los errores del panel al cerrarlo.
  const closeCart = useCallback(() => {
    setIsCartOpen(false)
    setCartSession((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    supabase
      .from("productos")
      .select("id, Nombre, Beneficio, Precio, imagen_url, Stock")
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          console.error("Error de Supabase al leer productos:", error)
          setStatus("error")
          return
        }
        const rows = (data ?? []) as Record<string, unknown>[]
        setProducts(rows.map(mapProducto))
        setStatus("ready")
      })

    return () => {
      cancelled = true
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current)
      }
    }
  }, [])

  const visibleProducts = useMemo(
    () => products.filter((product) => matchesFilter(product, filter)),
    [products, filter],
  )

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  )

  const addToCart = useCallback((product: Producto) => {
    const id = productId(product)
    const price = Number(product.Precio)

    setCartItems((items) => {
      const existing = items.find((item) => item.id === id)
      if (existing) {
        return items.map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + 1 } : item,
        )
      }
      return [
        ...items,
        {
          id,
          name: product.Nombre,
          price: Number.isFinite(price) ? price : 0,
          image: product.imagen_url,
          quantity: 1,
        },
      ]
    })

    setAddedProductId(id)
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current)
    }
    addedTimerRef.current = window.setTimeout(() => {
      setAddedProductId(null)
      addedTimerRef.current = null
    }, 1500)
  }, [])

  const increaseItem = useCallback((id: string) => {
    setCartItems((items) =>
      items.map((item) =>
        item.id === id ? { ...item, quantity: item.quantity + 1 } : item,
      ),
    )
  }, [])

  const decreaseItem = useCallback((id: string) => {
    setCartItems((items) =>
      items
        .map((item) =>
          item.id === id ? { ...item, quantity: item.quantity - 1 } : item,
        )
        .filter((item) => item.quantity > 0),
    )
  }, [])

  const removeItem = useCallback((id: string) => {
    setCartItems((items) => items.filter((item) => item.id !== id))
  }, [])

  return (
    <div className="min-h-screen bg-[#FAF8F6] text-[#111111]">
      <div className="bg-[#111111] px-4 py-2.5 text-center text-[10px] font-medium uppercase tracking-[0.22em] text-white sm:text-[11px]">
        Envío cortesía en compras desde $999 MXN · Alta cosmética cruelty-free
      </div>

      <Navbar cartCount={cartCount} setIsCartOpen={setIsCartOpen} />

      <main>
        <section className="border-b border-[#111111]/10">
          <div className="mx-auto grid max-w-[1200px] lg:grid-cols-2">
            <div className="animate-fade-up flex flex-col justify-center px-6 py-16 sm:px-10 sm:py-24 lg:pr-16">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                Colección Haute Beauté
              </p>
              <h1 className="mt-6 max-w-xl [font-family:var(--font-playfair),Georgia,serif] text-4xl leading-[1.12] text-[#111111] sm:text-5xl lg:text-[3.35rem]">
                El lujo del color en cada trazo: labiales, rostro y rituales de alta pigmentación
              </h1>
              <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[#111111]/70">
                Fórmulas editoriales con pigmentos puros, texturas sedosas y un acabado
                que sostiene el gesto del día a la noche.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <a
                  href="#coleccion"
                  className="inline-flex items-center justify-center bg-[#111111] px-7 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  Explorar Colección
                </a>
                <a
                  href="#coleccion"
                  className="inline-flex items-center justify-center border border-[#111111] px-7 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 lux-ease hover:border-[#B89768] hover:text-[#B89768] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  Tonos Icónicos
                </a>
              </div>
            </div>

            <div className="relative min-h-[420px] overflow-hidden bg-[#111111] lg:min-h-[640px]">
              <img
                src="https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1400&q=80"
                alt="Composición editorial de labiales y maquillaje de lujo"
                className="animate-soft-zoom absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111111]/45 via-transparent to-transparent" />
              <div className="absolute bottom-8 left-6 right-6 sm:left-auto sm:right-8 sm:max-w-xs">
                <div className="border border-[#B89768]/60 bg-[#FAF8F6]/92 px-5 py-4 backdrop-blur-sm">
                  <p className="text-[10px] uppercase tracking-[0.22em] text-[#8B1E24]">
                    Firma Nómada
                  </p>
                  <p className="mt-2 [font-family:var(--font-playfair),Georgia,serif] text-lg leading-snug text-[#111111]">
                    Fórmulas de Larga Duración · Acabado Satinado &amp; Mate
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="coleccion" className="mx-auto max-w-[1200px] px-6 py-24 sm:py-32">
          <Reveal className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                Escaparate
              </p>
              <h2 className="mt-3 [font-family:var(--font-playfair),Georgia,serif] text-3xl text-[#111111] sm:text-4xl">
                Piezas de alta cosmética
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Filtrar productos"
              className="flex flex-wrap gap-x-6 gap-y-2 border-b border-[#111111]/10 pb-1"
            >
              {filters.map((item) => {
                const isActive = filter === item
                return (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(item)}
                    className={`pb-2 text-[11px] uppercase tracking-[0.22em] transition-all duration-500 lux-ease focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                      isActive
                        ? "border-b border-[#8B1E24] text-[#111111]"
                        : "text-[#111111]/45 hover:text-[#111111]"
                    }`}
                  >
                    {item}
                  </button>
                )
              })}
            </div>
          </Reveal>

          {status === "loading" && (
            <p className="mt-14 text-sm tracking-wide text-[#111111]/70">
              Cargando colección…
            </p>
          )}

          {status === "error" && (
            <p className="mt-14 text-sm tracking-wide text-[#8B1E24]">
              No se pudieron cargar los productos.
            </p>
          )}

          {status === "ready" && products.length === 0 && (
            <p className="mt-14 text-sm tracking-wide text-[#111111]/70">
              Todavía no hay productos en la tabla.
            </p>
          )}

          {status === "ready" && products.length > 0 && visibleProducts.length === 0 && (
            <p className="mt-14 text-sm tracking-wide text-[#111111]/70">
              No hay piezas en esta categoría por ahora.
            </p>
          )}

          {status === "ready" && visibleProducts.length > 0 && (
            <ul className="mt-14 grid grid-cols-1 gap-x-7 gap-y-14 sm:grid-cols-2 lg:grid-cols-4">
              {visibleProducts.map((product, index) => {
                const price = Number(product.Precio)
                const id = productId(product)
                const justAdded = addedProductId === id
                return (
                  <Reveal as="li" delay={(index % 4) * 90} key={`${product.Nombre}-${index}`} className="group flex flex-col transition-transform duration-500 lux-ease hover:-translate-y-1">
                    <div className="relative overflow-hidden bg-[#ECE7E1]">
                      {product.imagen_url ? (
                        <img
                          src={product.imagen_url}
                          alt={product.Nombre}
                          className="aspect-[4/5] w-full object-cover transition-transform duration-[900ms] lux-ease group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="aspect-[4/5] w-full bg-[#E5DFD7]" />
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2" aria-label="Tonos disponibles">
                      {toneSwatches.map((swatch) => (
                        <span
                          key={swatch.name}
                          title={swatch.name}
                          className="size-3 rounded-full border border-[#111111]/15"
                          style={{ backgroundColor: swatch.color }}
                        />
                      ))}
                    </div>

                    <div className="mt-4">
                      <h3 className="[font-family:var(--font-playfair),Georgia,serif] text-xl leading-snug text-[#111111]">
                        {product.Nombre}
                      </h3>
                      {product.Beneficio && (
                        <p className="mt-2 text-[13px] leading-relaxed text-[#111111]/60">
                          {product.Beneficio}
                        </p>
                      )}
                      <p className="mt-3 text-[12px] uppercase tracking-[0.2em] text-[#111111]">
                        {mxn.format(Number.isFinite(price) ? price : 0)} MXN
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      aria-live="polite"
                      className={`mt-5 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.22em] transition-all duration-500 lux-ease focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                        justAdded
                          ? "bg-[#B89768] text-white"
                          : "bg-[#111111] text-white hover:bg-[#8B1E24]"
                      }`}
                    >
                      {justAdded ? "AÑADIDO ✓" : "Añadir a la bolsa"}
                    </button>
                  </Reveal>
                )
              })}
            </ul>
          )}
        </section>

        <section id="atelier" className="bg-[#111111] text-[#FAF8F6]">
          <Reveal className="mx-auto max-w-[1200px] px-6 py-24 sm:py-32">
            <div className="max-w-2xl">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                El Atelier Nómada
              </p>
              <h2 className="mt-4 [font-family:var(--font-playfair),Georgia,serif] text-3xl leading-tight sm:text-4xl">
                Cosmética pensada como un gesto de autor
              </h2>
              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-[#FAF8F6]/70">
                Cada fórmula se calibra para pigmento, confort y luz. Un atelier donde
                el color se comporta como lujo silencioso.
              </p>
            </div>

            <ul className="mt-14 grid gap-10 border-t border-[#FAF8F6]/15 pt-12 sm:grid-cols-3">
              {[
                {
                  title: "Pigmentos Puros",
                  copy: "Concentración cromática intensa, sin perder suavidad sobre la piel.",
                },
                {
                  title: "Texturas Sensoriales",
                  copy: "Deslizamiento sedoso, acabados satinados y mates de larga vestibilidad.",
                },
                {
                  title: "Empaques Recargables",
                  copy: "Diseño editorial que se conserva y se recarga, temporada tras temporada.",
                },
              ].map((item) => (
                <li key={item.title}>
                  <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                    Sello
                  </p>
                  <h3 className="mt-3 [font-family:var(--font-playfair),Georgia,serif] text-2xl text-[#FAF8F6]">{item.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#FAF8F6]/65">{item.copy}</p>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>
      </main>

      <footer id="footer" className="border-t border-[#111111]/10 bg-[#FAF8F6]">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-6 py-16 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <p className="[font-family:var(--font-playfair),Georgia,serif] text-2xl tracking-[0.18em] text-[#111111] uppercase">
              Nómada<span className="text-[#B89768]">.</span>
            </p>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#111111]/65">
              Alta cosmética para el gesto diario: labiales, rostro y rituales con
              presencia editorial.
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Maison</p>
            <ul className="mt-4 space-y-3 text-sm text-[#111111]/70">
              <li>
                <a href="#coleccion" className="hover:text-[#111111]">
                  Colección
                </a>
              </li>
              <li>
                <a href="#atelier" className="hover:text-[#111111]">
                  Atelier
                </a>
              </li>
              <li>
                <a href="/rastreo" className="hover:text-[#111111]">
                  Rastrear pedido
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#111111]">
                  Atención personalizada
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Servicio</p>
            <ul className="mt-4 space-y-3 text-sm text-[#111111]/70">
              <li>Envíos a todo México</li>
              <li>Devoluciones en 15 días</li>
              <li>hola@nomada.beauty</li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#111111]/10 px-6 py-5 text-center text-[10px] uppercase tracking-[0.22em] text-[#111111]/45">
          © 2026 Nómada. · Alta cosmética cruelty-free
        </div>
      </footer>

      {showSuccess && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#111111]/60 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="success-title"
            className="w-full max-w-md border border-[#B89768]/60 bg-[#FAF8F6] px-8 py-12 text-center"
          >
            <p className="text-[10px] uppercase tracking-[0.22em] text-[#B89768]">
              Pago confirmado
            </p>
            <h2
              id="success-title"
              className="mt-4 [font-family:var(--font-playfair),Georgia,serif] text-3xl leading-tight text-[#111111]"
            >
              Gracias por elegir Nómada<span className="text-[#B89768]">.</span>
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-[#111111]/65">
              Tu pedido está en preparación. Te avisaremos por WhatsApp cuando salga hacia ti.
            </p>
            {pedidoId && (
              <div className="mt-6 flex items-center justify-center gap-3 border-y border-[#111111]/10 py-4">
                <p className="[font-family:var(--font-playfair),Georgia,serif] text-xl text-[#111111]">
                  Pedido #{pedidoId}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(pedidoId)
                    setIdCopied(true)
                    setTimeout(() => setIdCopied(false), 1800)
                  }}
                  className="border border-[#111111]/20 px-3 py-1 text-[10px] uppercase tracking-[0.2em] transition-all duration-500 lux-ease hover:border-[#111111]"
                >
                  {idCopied ? "Copiado" : "Copiar"}
                </button>
              </div>
            )}
            <div className="mt-9 flex flex-col gap-3">
              <a
                href={pedidoId ? `/rastreo?pedido=${encodeURIComponent(pedidoId)}` : "/rastreo"}
                className="bg-[#111111] px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24]"
              >
                Rastrear mi pedido
              </a>
              <button
                type="button"
                onClick={() => setShowSuccess(false)}
                className="border border-[#111111]/20 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 lux-ease hover:border-[#B89768] hover:text-[#B89768]"
              >
                Seguir explorando
              </button>
            </div>
          </div>
        </div>
      )}

      <CartDrawer
        key={cartSession}
        open={isCartOpen}
        items={cartItems}
        onClose={closeCart}
        onIncrease={increaseItem}
        onDecrease={decreaseItem}
        onRemove={removeItem}
      />
    </div>
  )
}
