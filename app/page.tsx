"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react"
import { createPortal } from "react-dom"
import { supabase } from "@/lib/supabase"
import AsesorBelleza from "@/components/AsesorBelleza"
import { MENSAJE_CARRITO_MIXTO, MENSAJE_NO_DISPONIBLE, proveedorDe, type Proveedor } from "@/lib/proveedor"

const links = [
  { label: "Colección", href: "#coleccion" },
  { label: "Mayoreo", href: "#mayoreo" },
  { label: "Rastrear Pedido", href: "/rastreo" },
]

type Producto = {
  id: string
  Nombre: string
  Beneficio: string | null
  Precio: number | string
  imagen_url: string | null
  Stock: number | null
  categoria: string | null
  orden: number | null
  galeria_imagenes: string[]
  tipo_piel: string | null
  proveedor: Proveedor | null
  es_oferta_semanal: boolean
  precio_oferta: number | null
  variantes: Variante[]
}

/** Variante CJ ("Color / Tono"). Vive en productos.variantes (jsonb); vacío = producto sin variantes. */
type Variante = {
  variant_id: string
  sku: string
  etiqueta: string
  color_hex: string | null
  imagen_url: string | null
  galeria_imagenes: string[]
  /** null = sin dato de stock propio (se vende con el stock del producto). */
  stock: number | null
}

const sinStock = (v: Variante) => v.stock !== null && v.stock <= 0
type CartItem = {
  id: string
  /** Clave de línea del carrito: `id` o `id#variant_id`. Items antiguos sin lineId usan `id`. */
  lineId?: string
  name: string
  price: number
  image: string | null
  quantity: number
  proveedor: Proveedor | null
  variant_id?: string
  sku?: string
  etiqueta?: string
}

const lineOf = (item: CartItem) => item.lineId ?? item.id

const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
})

/** Precio vigente: la oferta solo cuenta si es menor al de lista (el servidor revalida el piso rentable). */
function precioFinal(p: Producto) {
  const lista = Number(p.Precio)
  return p.precio_oferta != null && p.precio_oferta < lista ? p.precio_oferta : lista
}
function descuentoPct(p: Producto) {
  const lista = Number(p.Precio)
  return p.precio_oferta != null && p.precio_oferta < lista ? Math.round((1 - p.precio_oferta / lista) * 100) : 0
}

function productId(product: Producto) {
  if (product.id) return product.id
  return `${product.Nombre}::${product.Precio}::${product.imagen_url ?? ""}`
}

/** Registra vista/clic en servidor; una vez por pestaña y producto. Nunca bloquea la UI. */
function trackProducto(id: string, tipo: "vista" | "clic") {
  try {
    const k = `m_${tipo}_${id}`
    if (sessionStorage.getItem(k)) return
    sessionStorage.setItem(k, "1")
    void fetch("/api/metricas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, tipo }),
      keepalive: true,
    }).catch(() => {})
  } catch {}
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "")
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

function getDeviceId() {
  let id = localStorage.getItem("nomada_device")
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem("nomada_device", id)
  }
  return id
}

type CuentaPedido = { id: string; fecha: string | null; estado: string; total: number; productos: string }

function CuentaModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<"login" | "registro">("login")
  const [telefono, setTelefono] = useState("")
  const [password, setPassword] = useState("")
  const [nombre, setNombre] = useState("")
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<{ nombre: string | null; telefono: string } | null>(null)
  const [pedidos, setPedidos] = useState<CuentaPedido[] | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [bienvenida, setBienvenida] = useState(false)

  const cargar = useCallback(async (t: string) => {
    const r = await fetch("/api/cuenta/pedidos", { headers: { Authorization: `Bearer ${t}` } })
    if (r.status === 401) {
      localStorage.removeItem("nomada_cuenta")
      setToken(null)
      setUser(null)
      return
    }
    const d = await r.json()
    if (!r.ok) return setError(d.error ?? "No se pudo leer tu historial.")
    setUser({ nombre: d.nombre, telefono: d.telefono })
    setPedidos(d.pedidos)
  }, [])

  useEffect(() => {
    const t = localStorage.getItem("nomada_cuenta")
    if (t) {
      setToken(t)
      void cargar(t)
    }
  }, [cargar])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError("")
    setBusy(true)
    try {
      const r = await fetch(`/api/cuenta/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telefono, password, nombre, deviceId: getDeviceId() }),
      })
      const d = await r.json()
      if (!r.ok) return setError(d.error ?? "Ocurrió un error.")
      localStorage.setItem("nomada_cuenta", d.token)
      setToken(d.token)
      setPassword("")
      if (mode === "registro") setBienvenida(true)
      await cargar(d.token)
    } catch {
      setError("No se pudo conectar. Intenta de nuevo.")
    } finally {
      setBusy(false)
    }
  }

  const salir = () => {
    localStorage.removeItem("nomada_cuenta")
    setToken(null)
    setUser(null)
    setPedidos(null)
  }

  const input = "mt-2 w-full border border-[#111111]/25 bg-transparent px-3 py-3 text-sm normal-case tracking-normal text-[#111111]"
  const label = "block text-[11px] uppercase tracking-[0.22em] text-[#B89768]"
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mi cuenta"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto bg-[#FAF8F6] p-8 text-[#111111]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl">
            {user ? `Hola${user.nombre ? `, ${user.nombre}` : ""}` : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
          </h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="text-xl leading-none text-[#111111]/60 hover:text-[#111111]">✕</button>
        </div>

        {bienvenida && user ? (
          <div className="mt-6">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Bienvenida a NÓMADA.</p>
            <p className="mt-4 text-[15px] leading-relaxed text-[#111111]/75">
              Gracias por unirte a nuestra casa. Tu cuenta ya está vinculada a tu WhatsApp ({user.telefono}); desde aquí podrás seguir cada compra y volver a lo que más te gustó.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={onClose} className="bg-[#111111] px-6 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 hover:bg-[#8B1E24]">
                Explorar NÓMADA.
              </button>
              <button type="button" onClick={() => setBienvenida(false)} className="border-b border-[#111111] px-2 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 hover:border-[#B89768] hover:text-[#B89768]">
                Ver mi cuenta / compras
              </button>
            </div>
          </div>
        ) : user ? (
          <div className="mt-6">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Historial de compras</p>
            {pedidos === null ? (
              <p className="mt-4 text-sm text-[#111111]/60">Cargando…</p>
            ) : pedidos.length === 0 ? (
              <p className="mt-4 text-sm text-[#111111]/60">Aún no tienes compras con este número.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[#111111]/10 border-y border-[#111111]/10">
                {pedidos.map((p) => (
                  <li key={p.id} className="py-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="font-medium">Pedido #{p.id.length > 8 ? p.id.slice(0, 8) : p.id}</span>
                      <span>{mxn.format(p.total)} MXN</span>
                    </div>
                    <div className="mt-1 flex justify-between gap-3 text-[#111111]/60">
                      <span>{p.fecha ? new Date(p.fecha).toLocaleDateString("es-MX") : "—"}</span>
                      <span className="uppercase tracking-[0.12em]">{p.estado}</span>
                    </div>
                    {p.productos && <p className="mt-1 text-[#111111]/60">{p.productos}</p>}
                    <a href="/rastreo" className="mt-1 inline-block text-[11px] uppercase tracking-[0.22em] text-[#B89768] hover:underline">Rastrear</a>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="mt-3 text-sm text-[#8B1E24]">{error}</p>}
            <button type="button" onClick={salir} className="mt-6 text-[11px] uppercase tracking-[0.22em] text-[#111111]/60 hover:text-[#111111]">
              Cerrar sesión
            </button>
          </div>
        ) : token ? (
          <p className="mt-6 text-sm text-[#111111]/60">Cargando…</p>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-5">
            {mode === "registro" && (
              <label className={label}>
                Nombre (opcional)
                <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" className={input} />
              </label>
            )}
            <label className={label}>
              Número de WhatsApp (10 dígitos)
              <input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value.replace(/\D/g, "").slice(0, 10))}
                inputMode="numeric"
                autoComplete="tel-national"
                required
                className={input}
              />
            </label>
            <label className={label}>
              Contraseña
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={mode === "registro" ? 6 : undefined}
                autoComplete={mode === "registro" ? "new-password" : "current-password"}
                required
                className={input}
              />
            </label>
            {error && <p className="text-sm text-[#8B1E24]">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full bg-[#111111] px-7 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 hover:bg-[#8B1E24] disabled:opacity-50"
            >
              {busy ? "…" : mode === "login" ? "ENTRAR" : "CREAR CUENTA"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "registro" : "login")
                setError("")
              }}
              className="block text-[11px] uppercase tracking-[0.22em] text-[#111111]/60 hover:text-[#111111]"
            >
              {mode === "login" ? "¿No tienes cuenta? Regístrate" : "¿Ya tienes cuenta? Inicia sesión"}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  )
}

function Navbar({
  cartCount,
  setIsCartOpen,
  categoria,
  setCategoria,
  bg,
}: {
  cartCount: number
  setIsCartOpen: (open: boolean) => void
  categoria: string
  setCategoria: (c: string) => void
  bg: string
}) {
  const pickCat = (c: string) => {
    setCategoria(c)
    setOpen(false)
    document.getElementById("coleccion")?.scrollIntoView({ behavior: "smooth" })
  }
  const catBar = (
    <div role="group" aria-label="Categoría" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 py-2.5">
      {CATEGORIAS.map((c) => (
        <button
          key={c.name}
          type="button"
          onClick={() => pickCat(c.name)}
          aria-pressed={c.name === categoria}
          className={`border-b pb-0.5 text-[10.5px] uppercase tracking-[0.22em] transition-all duration-500 lux-ease ${
            c.name === categoria ? "text-[#111111]" : "border-transparent text-[#111111]/60 hover:text-[#111111]"
          }`}
          style={c.name === categoria ? { borderColor: c.accent } : undefined}
        >
          {c.name}
        </button>
      ))}
    </div>
  )
  const [open, setOpen] = useState(false)
  const [cuentaOpen, setCuentaOpen] = useState(false)
  const active = ""

  return (
    <header
      className="sticky top-0 z-40 border-b border-[#111111]/10 backdrop-blur-md transition-colors duration-1000 ease-out"
      style={{ backgroundColor: `${bg}D9` }}
    >
      <nav
        aria-label="Navegación principal"
        className="mx-auto grid h-[4.25rem] max-w-[1200px] grid-cols-[auto_1fr_auto] items-center gap-4 px-6"
      >
        <a
          href="#"
          className="shrink-0 [font-family:var(--font-cormorant),Georgia,serif] text-[1.75rem] font-medium tracking-[0.2em] text-[#111111] uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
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
            onClick={() => setCuentaOpen(true)}
            className="mr-3 hidden text-[11px] uppercase tracking-[0.22em] text-[#111111]/55 transition-all duration-500 lux-ease hover:text-[#111111] md:block"
          >
            Mi cuenta
          </button>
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
                className="pointer-events-none absolute right-[2px] top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#B89768] px-1 text-[10px] font-medium text-white"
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

      <div className="hidden border-t border-[#111111]/10 md:block">{catBar}</div>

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
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setCuentaOpen(true)
          }}
          className="block w-full border-b border-[#111111]/10 py-3 text-left text-[12px] uppercase tracking-[0.22em] text-[#111111]"
        >
          Mi cuenta
        </button>
        <div className="pt-2">{catBar}</div>
      </div>
      {cuentaOpen && <CuentaModal onClose={() => setCuentaOpen(false)} />}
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
  const hayCJ = items.some((i) => i.proveedor === "CJ")
  const soloCJ = items.length > 0 && items.every((i) => i.proveedor === "CJ")
  const esMixto = items.length > 0 && !soloCJ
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
            ...(item.variant_id ? { variant_id: item.variant_id } : {}),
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
              className="mt-1 [font-family:var(--font-cormorant),Georgia,serif] text-2xl text-[#111111]"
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
              <ul aria-label="Resumen del pedido" className="space-y-2 border border-[#111111]/10 bg-[#FAF8F6] p-4">
                {items.map((item) => (
                  <li key={lineOf(item)} className="flex justify-between gap-3 text-[12px] text-[#111111]/80">
                    <span className="min-w-0">
                      {item.quantity}× {item.name}
                      {item.etiqueta ? (
                        <span className="block text-[11px] text-[#111111]/55">
                          Tono: {item.etiqueta}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0">{mxn.format(item.price * item.quantity)}</span>
                  </li>
                ))}
                <li className="flex justify-between border-t border-[#111111]/10 pt-2 text-[12px] font-medium text-[#111111]">
                  <span>Subtotal</span>
                  <span>{mxn.format(subtotal)} MXN</span>
                </li>
                <li className="flex justify-between text-[12px] text-[#111111]/70">
                  <span>Envío</span>
                  <span>Sin cargo adicional</span>
                </li>
                <li className="flex justify-between border-t border-[#111111]/10 pt-2 text-[13px] font-medium text-[#111111]">
                  <span>Total a pagar</span>
                  <span>{mxn.format(subtotal)} MXN</span>
                </li>
              </ul>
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
              <p className="[font-family:var(--font-cormorant),Georgia,serif] text-xl text-[#111111]">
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
                <li key={lineOf(item)} className="flex gap-4 border-b border-[#111111]/8 pb-6 last:border-b-0">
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
                      <h3 className="[font-family:var(--font-cormorant),Georgia,serif] text-lg leading-snug text-[#111111]">
                        {item.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onRemove(lineOf(item))}
                        aria-label={`Quitar ${item.name}`}
                        className="text-[10px] uppercase tracking-[0.2em] text-[#111111]/45 transition-all duration-500 lux-ease hover:text-[#8B1E24]"
                      >
                        Quitar
                      </button>
                    </div>

                    {item.etiqueta && (
                      <p className="mt-1 text-[11px] tracking-[0.12em] text-[#111111]/60">
                        Tono: {item.etiqueta}
                      </p>
                    )}
                    <p className="mt-2 text-[12px] uppercase tracking-[0.2em] text-[#111111]">
                      {mxn.format(item.price)} MXN
                    </p>

                    <div className="mt-auto flex items-center justify-between pt-4">
                      <div className="inline-flex items-center border border-[#111111]/15">
                        <button
                          type="button"
                          onClick={() => onDecrease(lineOf(item))}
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
                          onClick={() => onIncrease(lineOf(item))}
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
            <p className="[font-family:var(--font-cormorant),Georgia,serif] text-2xl text-[#111111]">
              {mxn.format(subtotal)} MXN
            </p>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-[#111111]/50">
            Envío sin cargo adicional.
          </p>
          {soloCJ ? (
            <p className="mt-3 border-t border-[#B89768]/30 pt-3 text-[12px] italic leading-relaxed text-[#B89768]">
              Edición Importada · Despacho Directo de Origen — Piezas exclusivas seleccionadas de nuestras casas aliadas en EE. UU. y Asia, enviadas directamente desde origen.
            </p>
          ) : null}
          {esMixto ? (
            <p role="alert" className="mt-3 text-[12px] leading-relaxed text-[#8B1E24]">
              {hayCJ ? MENSAJE_CARRITO_MIXTO : MENSAJE_NO_DISPONIBLE}
            </p>
          ) : null}

          {step === "checkout" ? (
            <div className="mt-5 space-y-3">
              <button
                type="submit"
                form="checkout-form"
                disabled={checkoutLoading || items.length === 0 || esMixto}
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
              disabled={items.length === 0 || esMixto}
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

function parseGallery(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean)
      }
    } catch {
      return [value.trim()]
    }
  }
  return []
}

function galleryOf(product: Producto) {
  if (product.galeria_imagenes.length > 0) return product.galeria_imagenes
  return product.imagen_url ? [product.imagen_url] : []
}

/** Fotos de la variante; si aún no tiene, cae a la galería del producto (sin repetidos). */
function galleryOfVariante(product: Producto, v: Variante | null) {
  const base = galleryOf(product)
  if (!v) return base
  const propias = [v.imagen_url, ...v.galeria_imagenes].filter((u): u is string => Boolean(u))
  if (propias.length === 0) return base
  const unicas = [...new Set(propias)]
  return unicas.length >= 3 ? unicas : [...unicas, ...base.filter((u) => !unicas.includes(u))]
}

function parseVariantes(value: unknown): Variante[] {
  let raw: unknown = value
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(raw)) return []
  const out: Variante[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const o = item as Record<string, unknown>
    if (o.activo === false) continue
    const variant_id = String(o.variant_id ?? "").trim()
    const etiqueta = String(o.etiqueta ?? "").trim()
    if (!variant_id || !etiqueta) continue
    out.push({
      variant_id,
      sku: String(o.sku ?? "").trim(),
      etiqueta,
      color_hex: typeof o.color_hex === "string" && o.color_hex.trim() ? o.color_hex.trim() : null,
      imagen_url: typeof o.imagen_url === "string" && o.imagen_url.trim() ? o.imagen_url.trim() : null,
      galeria_imagenes: parseGallery(o.galeria_imagenes),
      stock: o.stock == null || o.stock === "" || !Number.isFinite(Number(o.stock)) ? null : Number(o.stock),
    })
  }
  return out
}

function mapProducto(row: Record<string, unknown>): Producto {
  const stockValue = row.Stock == null ? null : Number(row.Stock)
  const ordenValue = row.orden == null ? null : Number(row.orden)
  return {
    id: String(row.id ?? ""),
    Nombre: String(row.Nombre ?? ""),
    Beneficio: row.Beneficio == null ? null : String(row.Beneficio),
    Precio: row.Precio as number | string,
    imagen_url: row.imagen_url == null ? null : String(row.imagen_url),
    Stock: stockValue != null && Number.isFinite(stockValue) ? stockValue : null,
    categoria: row.categoria == null ? null : String(row.categoria),
    orden: ordenValue != null && Number.isFinite(ordenValue) ? ordenValue : null,
    galeria_imagenes: parseGallery(row.galeria_imagenes),
    tipo_piel: row.tipo_piel == null ? null : String(row.tipo_piel),
    proveedor: proveedorDe(row.id_producto_proveedor),
    es_oferta_semanal: row.es_oferta_semanal === true,
    precio_oferta: row.precio_oferta == null || !(Number(row.precio_oferta) > 0) ? null : Number(row.precio_oferta),
    variantes: parseVariantes(row.variantes),
  }
}

const CATEGORIAS = [
  { name: "Todos", bg: "#FAF8F6", accent: "#C5A87E" },
  { name: "Maquillaje", bg: "#F6ECE3", accent: "#B88A5A" },
  { name: "Labiales", bg: "#F9EBEF", accent: "#9E4752" },
  { name: "Skincare", bg: "#EAF2EE", accent: "#5E7D6E" },
  { name: "Cuidado Corporal", bg: "#F3ECE4", accent: "#A67B5B" },
  { name: "Sets y Accesorios", bg: "#ECEAF3", accent: "#6D6385" },
] as const

const normCat = (v: string | null) =>
  (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

function ProductDetail({
  product,
  products,
  added,
  onBack,
  onOpen,
  onAdd,
}: {
  product: Producto
  products: Producto[]
  added: boolean
  onBack: () => void
  onOpen: (product: Producto) => void
  onAdd: (product: Producto, variante?: Variante) => void
}) {
  const [varianteId, setVarianteId] = useState<string | null>(
    product.variantes.find((v) => !sinStock(v))?.variant_id ?? null,
  )
  const variante = product.variantes.find((v) => v.variant_id === varianteId) ?? null
  const images = galleryOfVariante(product, variante)
  const [index, setIndex] = useState(0)
  const [noSquare, setNoSquare] = useState<Record<string, boolean>>({})
  const price = Number(product.Precio)

  useEffect(() => {
    setIndex(0)
  }, [product])

  // Precarga la portada de cada tono para que el cambio de variante sea instantáneo.
  useEffect(() => {
    const imgs = product.variantes
      .map((v) => v.imagen_url ?? v.galeria_imagenes[0])
      .filter((u): u is string => Boolean(u))
      .map((u) => {
        const im = new Image()
        im.decoding = "async"
        im.src = u
        return im
      })
    return () => {
      imgs.length = 0
    }
  }, [product.variantes])

  const siblings = products.filter(
    (item) =>
      productId(item) !== productId(product) &&
      normCat(item.categoria) === normCat(product.categoria),
  )
  const ritual = siblings.slice(0, 3)
  const related = siblings.slice(3, 8)
  const current = images[index] ?? null

  return (
    <div className="mt-12">
      <button
        type="button"
        onClick={onBack}
        className="text-[12px] uppercase tracking-[0.22em] text-[#111111]/70 transition-all duration-500 lux-ease hover:text-[#111111]"
      >
        ← Volver a la colección
      </button>

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          {/* Las fotos CJ son cuadradas (1:1): caja cuadrada y fondo blanco, sin recorte lateral ni franjas beige. */}
          <div className="relative aspect-square overflow-hidden bg-white">
            {current ? (
              <img
                src={current}
                alt={product.Nombre}
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                  const flag = h > 0 && Math.abs(w / h - 1) > 0.05
                  setNoSquare((m) => (m[current] === flag ? m : { ...m, [current]: flag }))
                }}
                className={`h-full w-full ${noSquare[current] ? "object-contain" : "object-cover"}`}
              />
            ) : (
              <div className="h-full w-full bg-[#E5DFD7]" />
            )}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Foto anterior"
                  onClick={() => setIndex((i) => (i - 1 + images.length) % images.length)}
                  className="absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center bg-[#FAF8F6]/90 text-[#111111]"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Foto siguiente"
                  onClick={() => setIndex((i) => (i + 1) % images.length)}
                  className="absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center bg-[#FAF8F6]/90 text-[#111111]"
                >
                  →
                </button>
              </>
            )}
          </div>
          {variante && !variante.imagen_url && variante.galeria_imagenes.length === 0 && (
            <p className="mt-3 text-[11px] tracking-[0.08em] text-[#111111]/50">
              Foto de referencia del producto: el tono {variante.etiqueta} aún no tiene foto propia.
            </p>
          )}
          {images.length > 1 && (
            <div className="mt-4 flex gap-3 overflow-x-auto">
              {images.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  aria-label={`Miniatura ${i + 1}`}
                  onClick={() => setIndex(i)}
                  className={`size-16 shrink-0 overflow-hidden border ${i === index ? "border-[#111111]" : "border-transparent"}`}
                >
                  <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          {product.categoria && (
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">{product.categoria}</p>
          )}
          <h2 className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-4xl leading-tight text-[#111111] sm:text-5xl">
            {product.Nombre}
          </h2>
          <p className="mt-5 text-[13px] uppercase tracking-[0.2em] text-[#111111]">
            {descuentoPct(product) > 0 ? (
              <>
                <span className="mr-3 text-[#111111]/45 line-through">
                  {mxn.format(Number.isFinite(price) ? price : 0)}
                </span>
                <span className="text-[#8B1E24]">{mxn.format(precioFinal(product))} MXN</span>
                <span className="ml-3 text-[11px] text-[#8B1E24]">-{descuentoPct(product)}%</span>
              </>
            ) : (
              <>{mxn.format(Number.isFinite(price) ? price : 0)} MXN</>
            )}
          </p>

          {product.variantes.length > 0 && (
            <div className="mt-8" role="radiogroup" aria-label="Color / Tono">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                Color / Tono{variante ? ` · ${variante.etiqueta}` : " · elige uno"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {product.variantes.map((v) => {
                  const agotada = sinStock(v)
                  const activa = !agotada && v.variant_id === varianteId
                  return (
                    <button
                      key={v.variant_id}
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      disabled={agotada}
                      aria-disabled={agotada}
                      title={agotada ? "Agotado" : undefined}
                      onClick={() => {
                        if (agotada) return
                        setVarianteId(v.variant_id)
                        setIndex(0)
                      }}
                      className={`flex items-center gap-2 border px-3 py-2 text-[12px] tracking-[0.08em] transition-all duration-300 ${
                        agotada
                          ? "cursor-not-allowed border-[#111111]/10 text-[#111111]/35 line-through"
                          : activa
                            ? "border-[#111111] bg-[#111111] text-white"
                            : "border-[#111111]/20 text-[#111111] hover:border-[#B89768]"
                      }`}
                    >
                      {v.imagen_url || v.color_hex ? (
                        <span
                          className="size-4 shrink-0 overflow-hidden rounded-full border border-white/40"
                          style={v.color_hex ? { backgroundColor: v.color_hex } : undefined}
                        >
                          {!v.color_hex && v.imagen_url ? (
                            <img src={v.imagen_url} alt="" className="h-full w-full object-cover" />
                          ) : null}
                        </span>
                      ) : (
                        <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-dashed border-current opacity-40" />
                      )}
                      {v.etiqueta}
                      {agotada ? <span className="sr-only"> (agotado)</span> : null}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="mt-10">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Beneficios</p>
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#111111]/75">
              {(product.Beneficio || "Fórmula editorial de pigmento puro y textura sedosa.").replaceAll("|", "\n")}
            </p>
          </div>

          <div className="mt-8 border border-[#B89768]/40 bg-[#FAF8F6] px-5 py-5">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
              Recomendación por tipo de piel
            </p>
            <p className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-2xl leading-snug text-[#111111]">
              {product.tipo_piel || "Todos los tipos de piel"}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[#111111]/60">
              Elegida para lograr el mejor efecto sobre este tipo de piel.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onAdd(product, variante ?? undefined)}
            disabled={product.variantes.length > 0 && (!variante || sinStock(variante))}
            aria-live="polite"
            className={`mt-8 w-full px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease disabled:cursor-not-allowed disabled:opacity-50 ${
              added ? "bg-[#B89768]" : "bg-[#111111] hover:bg-[#8B1E24]"
            }`}
          >
            {added
              ? "AÑADIDO ✓"
              : product.variantes.length > 0 && !variante
                ? "ELIGE UN TONO"
                : "AGREGAR AL CARRITO"}
          </button>
        </div>
      </div>

      {ritual.length > 0 && (
        <section className="mt-20 border-t border-[#111111]/10 pt-12">
          <h3 className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl text-[#111111]">
            Completa tu ritual · Hacen juego
          </h3>
          <ul className="mt-8 grid gap-8 sm:grid-cols-3">
            {ritual.map((item) => (
              <li key={productId(item)}>
                <button type="button" onClick={() => onOpen(item)} className="w-full text-left">
                  <div className="aspect-[3/4] overflow-hidden bg-[#ECE7E1]">
                    {item.imagen_url ? (
                      <img src={item.imagen_url} alt={item.Nombre} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full bg-[#E5DFD7]" />
                    )}
                  </div>
                  <p className="mt-4 [font-family:var(--font-cormorant),Georgia,serif] text-2xl text-[#111111]">
                    {item.Nombre}
                  </p>
                  <p className="mt-2 text-[12px] uppercase tracking-[0.2em]">
                    {mxn.format(Number(item.Precio) || 0)} MXN
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {related.length > 0 && (
        <section className="mt-16 border-t border-[#111111]/10 pt-12">
          <h3 className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl text-[#111111]">
            Productos relacionados
          </h3>
          <ul className="mt-8 flex gap-4 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:overflow-visible">
            {related.map((item) => (
              <li key={productId(item)} className="w-[68%] shrink-0 sm:w-[42%] lg:w-auto">
                <button type="button" onClick={() => onOpen(item)} className="w-full text-left">
                  <div className="aspect-[3/4] overflow-hidden bg-[#ECE7E1]">
                    {item.imagen_url ? (
                      <img src={item.imagen_url} alt={item.Nombre} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full bg-[#E5DFD7]" />
                    )}
                  </div>
                  <p className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-xl leading-snug text-[#111111]">
                    {item.Nombre}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const MAYOREO_TIERS = [
  { min: 10, off: 0.18 },
  { min: 15, off: 0.25 },
  { min: 25, off: 0.32 },
  { min: 35, off: 0.38 },
  { min: 50, off: 0.45 },
  { min: 100, off: 0.52 },
]
const MAYOREO_MIN = MAYOREO_TIERS[0].min

function envioLote(qty: number) {
  if (qty <= 15) return 150
  if (qty <= 35) return 220
  if (qty <= 50) return 320
  return 450
}

type CostosMap = Record<string, { origen: number | null; envio: number | null }>

function Mayoreo({ products, costos }: { products: Producto[]; costos: CostosMap }) {
  const [id, setId] = useState("")
  const [qty, setQty] = useState(10)
  const [loteItems, setLoteItems] = useState<{ id: string; piezas: number }[]>([])
  const p = products.find((x) => x.id === id) ?? products[0]

  const addItem = () => {
    if (!p) return
    setLoteItems((prev) =>
      prev.some((i) => i.id === p.id)
        ? prev.map((i) => (i.id === p.id ? { ...i, piezas: i.piezas + qty } : i))
        : [...prev, { id: p.id, piezas: qty }],
    )
  }
  const bump = (pid: string, d: number) =>
    setLoteItems((prev) =>
      prev.map((i) => (i.id === pid ? { ...i, piezas: Math.max(1, i.piezas + d) } : i)),
    )
  const remove = (pid: string) => setLoteItems((prev) => prev.filter((i) => i.id !== pid))

  const lines = loteItems.flatMap((i) => {
    const prod = products.find((x) => x.id === i.id)
    if (!prod) return []
    const precio = Number(prod.Precio) || 0
    const origen = costos[prod.id]?.origen
    return [{ id: i.id, nombre: prod.Nombre, piezas: i.piezas, precio, costo: origen || precio * 0.35 }]
  })
  const totalPiezas = lines.reduce((s, l) => s + l.piezas, 0)
  const tier = [...MAYOREO_TIERS].reverse().find((t) => totalPiezas >= t.min)
  const isMayoreo = totalPiezas >= MAYOREO_MIN
  const subtotalMenudeo = lines.reduce((s, l) => s + l.precio * l.piezas, 0)
  const costoTotalLote =
    lines.reduce((s, l) => s + l.costo * l.piezas, 0) + (isMayoreo ? envioLote(totalPiezas) : 0)
  // piso protegido: ≥5% neto libre tras envío y comisión (~4.2%)
  const pisoLote = costoTotalLote / 0.95 / 0.958
  const descuentoTramo = tier?.off ?? 0
  const totalLote = isMayoreo
    ? Math.min(
        subtotalMenudeo,
        Math.max(Math.round(subtotalMenudeo * (1 - descuentoTramo)), Math.ceil(pisoLote)),
      )
    : subtotalMenudeo
  const ahorro = subtotalMenudeo - totalLote
  // factor efectivo (tramo ajustado al piso) prorrateado por línea; la última absorbe el redondeo
  const factor = subtotalMenudeo > 0 ? totalLote / subtotalMenudeo : 1
  let acumulado = 0
  const priced = lines.map((l, idx) => {
    const sinRedondeo = Math.round(l.precio * l.piezas * Math.min(1, factor) * 100) / 100
    const totalLinea =
      idx === lines.length - 1 ? Math.round((totalLote - acumulado) * 100) / 100 : sinRedondeo
    acumulado += totalLinea
    return { ...l, totalLinea, unitFinal: totalLinea / l.piezas }
  })
  const wa = process.env.NEXT_PUBLIC_WHATSAPP_MAYOREO
  const msg = lines.length
    ? `Hola NÓMADA, quiero cotizar este lote de mayoreo:\n${priced
        .map((l) => `• ${l.piezas}x ${l.nombre} (${mxn.format(l.unitFinal)} c/u = ${mxn.format(l.totalLinea)})`)
        .join("\n")}\nTotal de piezas: ${totalPiezas}\nSubtotal menudeo: ${mxn.format(subtotalMenudeo)}\nAhorro: ${mxn.format(ahorro)}\nTotal cotizado: ${mxn.format(totalLote)} MXN`
    : ""
  const btn =
    "border border-[#FAF8F6]/25 px-3 py-1 text-sm text-[#FAF8F6] transition-colors hover:border-[#B89768] hover:text-[#B89768]"
  return (
    <section id="mayoreo" className="bg-[#111111] text-[#FAF8F6]">
      <Reveal className="mx-auto max-w-[1200px] px-6 py-24 sm:py-32">
        <div className="max-w-2xl">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Mayoreo Nómada</p>
          <h2 className="mt-4 [font-family:var(--font-cormorant),Georgia,serif] text-4xl leading-tight sm:text-5xl">
            Más piezas, mejor precio
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-[#FAF8F6]/65">
            Arma un lote mixto con varios productos: el descuento se calcula sobre el total de piezas. Antes de {MAYOREO_MIN} piezas aplica precio individual.
          </p>
        </div>
        <ul className="mt-12 grid grid-cols-2 gap-6 border-t border-[#FAF8F6]/15 pt-10 md:grid-cols-6">
          {MAYOREO_TIERS.map((t) => (
            <li key={t.min}>
              <p className="[font-family:var(--font-cormorant),Georgia,serif] text-4xl text-[#B89768]">hasta {Math.round(t.off * 100)}%</p>
              <p className="mt-2 text-sm text-[#FAF8F6]/65">{t.min === 100 ? "100+" : `desde ${t.min}`} piezas</p>
            </li>
          ))}
        </ul>
        {p && (
          <div className="mt-10 border border-[#FAF8F6]/15 p-6">
            <div className="grid gap-6 md:grid-cols-[1fr_140px_auto] md:items-end">
              <label className="block text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                Producto
                <select
                  value={p.id}
                  onChange={(e) => setId(e.target.value)}
                  className="mt-2 w-full border border-[#FAF8F6]/25 bg-[#111111] px-3 py-3 text-sm normal-case tracking-normal text-[#FAF8F6]"
                >
                  {products.map((x) => (
                    <option key={x.id} value={x.id}>{x.Nombre}</option>
                  ))}
                </select>
              </label>
              <label className="block text-[11px] uppercase tracking-[0.22em] text-[#B89768]">
                Piezas
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                  className="mt-2 w-full border border-[#FAF8F6]/25 bg-transparent px-3 py-3 text-sm text-[#FAF8F6]"
                />
              </label>
              <button
                type="button"
                onClick={addItem}
                className="border border-[#B89768] px-5 py-3 text-[11px] uppercase tracking-[0.22em] text-[#B89768] transition-colors duration-500 hover:bg-[#B89768] hover:text-[#111111]"
              >
                AGREGAR AL LOTE
              </button>
            </div>
            {lines.length > 0 && (
              <ul className="mt-8 divide-y divide-[#FAF8F6]/10 border-t border-[#FAF8F6]/15">
                {priced.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">{l.nombre}</span>
                    <span className="text-[#FAF8F6]/65">
                      {mxn.format(l.unitFinal)} c/u
                      {l.unitFinal < l.precio - 0.005 && (
                        <s className="ml-2 text-[#FAF8F6]/35">{mxn.format(l.precio)}</s>
                      )}
                    </span>
                    <span className="flex items-center gap-2">
                      <button type="button" aria-label="Quitar una pieza" onClick={() => bump(l.id, -1)} className={btn}>−</button>
                      <span className="w-8 text-center">{l.piezas}</span>
                      <button type="button" aria-label="Agregar una pieza" onClick={() => bump(l.id, 1)} className={btn}>+</button>
                      <button type="button" aria-label="Eliminar del lote" onClick={() => remove(l.id)} className={btn}>✕</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 border-t border-[#FAF8F6]/15 pt-6">
              <p className="text-sm text-[#FAF8F6]/65">
                {totalPiezas} {totalPiezas === 1 ? "pieza" : "piezas"} en el lote
                {lines.length === 0
                  ? " · agrega productos para cotizar"
                  : isMayoreo
                    ? ` · ahorras ${mxn.format(ahorro)} (−${subtotalMenudeo > 0 ? ((ahorro / subtotalMenudeo) * 100).toFixed(1) : "0.0"}%)`
                    : ` · precio individual/menudeo; el mayoreo inicia en ${MAYOREO_MIN} piezas`}
              </p>
              <p className="mt-1 [font-family:var(--font-cormorant),Georgia,serif] text-3xl text-[#FAF8F6]">
                {mxn.format(totalLote)} MXN
              </p>
              {wa && lines.length > 0 ? (
                <a
                  href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-block border border-[#B89768] px-5 py-3 text-[11px] uppercase tracking-[0.22em] text-[#B89768] transition-colors duration-500 hover:bg-[#B89768] hover:text-[#111111]"
                >
                  COTIZAR LOTE
                </a>
              ) : null}
            </div>
          </div>
        )}
      </Reveal>
    </section>
  )
}

const KIT_INCLUYE = [
  "3 a 4 piezas de belleza y skincare, curadas cada mes",
  "Selección distinta cada mes: la caja rota con la curaduría",
  "Envío incluido, directo a tu puerta",
  "Cancelación simple cuando quieras",
]

function KitMensual() {
  return (
    <section id="kit-mensual" className="border-t border-[#111111]/10 bg-[#F4EFE9]">
      <Reveal className="mx-auto grid max-w-[1200px] gap-12 px-6 py-24 sm:py-32 lg:grid-cols-2 lg:gap-20">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Suscripción mensual</p>
          <h2 className="mt-4 [font-family:var(--font-cormorant),Georgia,serif] text-4xl leading-tight text-[#111111] sm:text-5xl">
            Kit Mensual NÓMADA<span className="text-[#B89768]">.</span>
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#111111]/70">
            Una curaduría de belleza y skincare que llega directo a ti cada mes. Descubre piezas nuevas sin buscar, y cancela cuando quieras.
          </p>
          <a
            href="/kit-mensual"
            className="mt-10 inline-flex items-center justify-center bg-[#111111] px-7 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24]"
          >
            SUSCRIBIRME AL KIT MENSUAL
          </a>
        </div>
        <div className="border border-[#B89768]/40 bg-[#FAF8F6] p-8">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Qué incluye la caja</p>
          <ul className="mt-5 space-y-3">
            {KIT_INCLUYE.map((t) => (
              <li key={t} className="flex gap-3 text-[15px] leading-relaxed text-[#111111]/80">
                <span aria-hidden="true" className="text-[#B89768]">✦</span>
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-8 border-t border-[#111111]/10 pt-6 [font-family:var(--font-cormorant),Georgia,serif] text-2xl text-[#111111]">
            $799 MXN al mes · envío incluido
          </p>
        </div>
      </Reveal>
    </section>
  )
}

function OfertasCarrusel({
  ofertas,
  addedId,
  onAdd,
  onDetail,
  bg,
  accent,
}: {
  bg: string
  accent: string
  ofertas: Producto[]
  addedId: string | null
  onAdd: (p: Producto) => void
  onDetail: (p: Producto) => void
}) {
  const [index, setIndex] = useState(0)
  const [perView, setPerView] = useState(1)
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    const calc = () => setPerView(window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1)
    calc()
    window.addEventListener("resize", calc)
    return () => window.removeEventListener("resize", calc)
  }, [])

  const max = Math.max(0, ofertas.length - perView)
  const pos = Math.min(index, max)
  const go = (d: number) => setIndex(Math.min(max, Math.max(0, pos + d)))
  if (ofertas.length === 0) return null

  const arrow =
    "grid size-11 place-items-center border border-[#D6C7B2] text-[#111111] transition-all duration-500 ease-out hover:border-[#B89768] hover:text-[#B89768] disabled:cursor-not-allowed disabled:opacity-30"
  return (
    <section
      id="ofertas"
      className="border-b transition-colors duration-700 ease-out"
      style={{ backgroundColor: bg, borderColor: accent }}
    >
      <div className="mx-auto max-w-[1200px] px-6 py-20 sm:py-28">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Ofertas</p>
            <h2 className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-4xl text-[#111111] sm:text-5xl">
              Ofertas de la semana
            </h2>
          </div>
          <div className="flex gap-2">
            <button type="button" aria-label="Ofertas anteriores" onClick={() => go(-1)} disabled={pos === 0} className={arrow}>←</button>
            <button type="button" aria-label="Más ofertas" onClick={() => go(1)} disabled={pos >= max} className={arrow}>→</button>
          </div>
        </div>

        <div
          className="mt-10 overflow-hidden"
          onTouchStart={(e) => {
            touchX.current = e.touches[0].clientX
          }}
          onTouchEnd={(e) => {
            if (touchX.current == null) return
            const dx = e.changedTouches[0].clientX - touchX.current
            touchX.current = null
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
          }}
        >
          <ul
            className="flex transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(-${(pos * 100) / perView}%)` }}
          >
            {ofertas.map((p) => {
              const id = productId(p)
              const precio = precioFinal(p)
              return (
                <li key={id} className="group shrink-0 px-3" style={{ width: `${100 / perView}%` }}>
                  <button
                    type="button"
                    onClick={() => onDetail(p)}
                    className="relative block aspect-[3/4] w-full overflow-hidden border border-[#E6DFD5] bg-[#FAF8F6]"
                  >
                    {p.imagen_url && (
                      <img
                        src={p.imagen_url}
                        alt={p.Nombre}
                        className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-105"
                      />
                    )}
                    {!p.imagen_url && (
                      <span className="absolute inset-0 grid place-items-center [font-family:var(--font-cormorant),Georgia,serif] text-2xl tracking-[0.3em] text-[#B89768]">NÓMADA</span>
                    )}
                    <span className="absolute left-3 top-3 border border-[#D6C7B2] bg-[#FAF8F6]/90 px-2.5 py-1 text-[10px] uppercase tracking-[0.22em] text-[#8A6F45]">−{descuentoPct(p)}%</span>
                  </button>
                  <h3 className="mt-5 [font-family:var(--font-cormorant),Georgia,serif] text-2xl font-normal leading-snug text-[#111111]">{p.Nombre}</h3>
                  <p className="mt-3 flex items-baseline gap-3">
                    <s className="text-[13px] text-[#111111]/40">{mxn.format(Number(p.Precio))}</s>
                    <span className="text-[13px] uppercase tracking-[0.2em] text-[#111111]">{mxn.format(precio)} MXN</span>
                  </p>
                  <div className="mt-5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onDetail(p)}
                      className="flex-1 border border-[#D6C7B2] px-3 py-3 text-[11px] uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 ease-out hover:border-[#B89768] hover:text-[#B89768]"
                    >
                      Ver detalle
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdd(p)}
                      aria-live="polite"
                      className={`flex-1 px-3 py-3 text-[11px] uppercase tracking-[0.22em] text-white transition-all duration-500 ${
                        addedId === id ? "bg-[#B89768]" : "bg-[#111111] hover:bg-[#8B1E24]"
                      }`}
                    >
                      {addedId === id ? "AÑADIDO ✓" : "Agregar"}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="mt-8 flex justify-center gap-2" role="group" aria-label="Posición">
          {Array.from({ length: max + 1 }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ir a la posición ${i + 1}`}
              aria-current={i === pos}
              onClick={() => setIndex(i)}
              className={`h-1.5 transition-all duration-700 ${i === pos ? "w-8 bg-[#B89768]" : "w-3 bg-[#111111]/20"}`}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

export default function Home() {
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [products, setProducts] = useState<Producto[]>([])
  const [costos, setCostos] = useState<CostosMap>({})
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [categoria, setCategoria] = useState<string>("Todos")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addedProductId, setAddedProductId] = useState<string | null>(null)
  const addedTimerRef = useRef<number | null>(null)

  const [cartSession, setCartSession] = useState(0)
  const [showSuccess, setShowSuccess] = useState(false)
  const [pedidoId, setPedidoId] = useState("")
  const [idCopied, setIdCopied] = useState(false)

  useEffect(() => {
    if (!selectedId) return
    document.getElementById("coleccion")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [selectedId])

  const abrirProducto = (id: string) => {
    trackProducto(id, "clic")
    setSelectedId(id)
  }

  useEffect(() => {
    if (selectedId) trackProducto(selectedId, "vista")
  }, [selectedId])

  const selectCategoria = (c: string) => {
    setCategoria(c)
    setSelectedId(null)
    document.getElementById("coleccion")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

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
    const parseCostos = (rows: Record<string, unknown>[]) => {
      const m: CostosMap = {}
      for (const r of rows) {
        const o = r.costo_origen == null ? NaN : Number(r.costo_origen)
        const e = r.costo_envio == null ? NaN : Number(r.costo_envio)
        m[String(r.id)] = { origen: Number.isFinite(o) ? o : null, envio: Number.isFinite(e) ? e : null }
      }
      return m
    }
    // Consulta aparte: si costo_envio no existe, reintenta sin él sin romper el catálogo.
    supabase
      .from("productos")
      .select("id, costo_origen, costo_envio")
      .then(async ({ data, error }) => {
        let rows = data as Record<string, unknown>[] | null
        if (error) {
          const r2 = await supabase.from("productos").select("id, costo_origen")
          rows = r2.data as Record<string, unknown>[] | null
        }
        if (!cancelled && rows) setCostos(parseCostos(rows))
      })

    const BASE = "id, Nombre, Beneficio, Precio, imagen_url, Stock, categoria, orden, galeria_imagenes, tipo_piel"
    // Si una columna opcional (oferta/proveedor) no es legible, reintenta sin ella.
    const intentos = [
      `${BASE}, variantes, id_producto_proveedor, es_oferta_semanal, precio_oferta`,
      `${BASE}, id_producto_proveedor, es_oferta_semanal, precio_oferta`,
      `${BASE}, id_producto_proveedor, es_oferta_semanal`,
      `${BASE}, id_producto_proveedor`,
      BASE,
    ]
    ;(async () => {
      let data: Record<string, unknown>[] | null = null
      let error: unknown = null
      for (const cols of intentos) {
        const res = await supabase
          .from("productos")
          .select(cols)
          .order("orden", { ascending: true })
          .order("id", { ascending: true })
        data = res.data as unknown as Record<string, unknown>[] | null
        error = res.error
        if (!error) break
      }
      if (cancelled) return
      if (error) {
        console.error("Error de Supabase al leer productos:", error)
        setStatus("error")
        return
      }
      // Solo se lista lo comprable: CJ, Stock > 0, Precio > 0 e imagen (Dropi, agotados o sin foto quedan ocultos).
      setProducts(
        (data ?? [])
          .map(mapProducto)
          .filter(
            (p) =>
              p.proveedor === "CJ" &&
              (p.Stock ?? 0) > 0 &&
              Number(p.Precio) > 0 &&
              Boolean(p.imagen_url?.trim()),
          ),
      )
      setStatus("ready")
    })()

    return () => {
      cancelled = true
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current)
      }
    }
  }, [])

  const selectedProduct = products.find((product) => productId(product) === selectedId) ?? null
  const activeCat = CATEGORIAS.find((c) => c.name === categoria) ?? CATEGORIAS[0]
  const visibleProducts = useMemo(
    () =>
      categoria === "Todos"
        ? products
        : products.filter((p) => normCat(p.categoria) === normCat(categoria)),
    [products, categoria],
  )

  const elegibles = useMemo(
    () =>
      products.filter(
        (p) => p.proveedor === "CJ" && (p.Stock ?? 0) > 0 && Number(p.Precio) > 0,
      ),
    [products],
  )
  // Solo productos marcados es_oferta_semanal con precio_oferta real; sin descuentos inventados.
  const ofertasTodas = useMemo(
    () => elegibles.filter((p) => p.es_oferta_semanal && descuentoPct(p) > 0),
    [elegibles],
  )
  const ofertas = useMemo(() => ofertasTodas.slice(0, 5), [ofertasTodas])
  // Prioriza una oferta de la categoría activa; si no hay, la oferta semanal general.
  const oferta =
    (categoria !== "Todos"
      ? ofertasTodas.find((p) => normCat(p.categoria) === normCat(categoria))
      : null) ??
    ofertasTodas[0] ??
    null

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  )

  const addToCart = useCallback((product: Producto, variante?: Variante) => {
    const id = productId(product)
    // Producto con variantes y sin tono elegido (tarjeta, oferta, Asesor): abre el detalle para elegir.
    if (product.variantes.length > 0 && !variante) {
      setSelectedId(id)
      return
    }
    if (variante && sinStock(variante)) return
    const lineId = variante ? `${id}#${variante.variant_id}` : id
    const price = precioFinal(product)

    setCartItems((items) => {
      const existing = items.find((item) => lineOf(item) === lineId)
      if (existing) {
        return items.map((item) =>
          lineOf(item) === lineId ? { ...item, quantity: item.quantity + 1 } : item,
        )
      }
      return [
        ...items,
        {
          id,
          lineId,
          name: product.Nombre,
          price: Number.isFinite(price) ? price : 0,
          image: variante?.imagen_url ?? product.imagen_url,
          quantity: 1,
          proveedor: product.proveedor,
          ...(variante ? { variant_id: variante.variant_id, etiqueta: variante.etiqueta } : {}),
        },
      ]
    })

    setIsCartOpen(true)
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
        lineOf(item) === id ? { ...item, quantity: item.quantity + 1 } : item,
      ),
    )
  }, [])

  const decreaseItem = useCallback((id: string) => {
    setCartItems((items) =>
      items
        .map((item) =>
          lineOf(item) === id ? { ...item, quantity: item.quantity - 1 } : item,
        )
        .filter((item) => item.quantity > 0),
    )
  }, [])

  const removeItem = useCallback((id: string) => {
    setCartItems((items) => items.filter((item) => lineOf(item) !== id))
  }, [])

  return (
    <div
      className="min-h-screen text-[#111111] transition-colors duration-700 ease-out"
      style={{ backgroundColor: activeCat.bg }}
    >
      <Navbar
        cartCount={cartCount}
        setIsCartOpen={setIsCartOpen}
        categoria={categoria}
        setCategoria={selectCategoria}
        bg={activeCat.bg}
      />

      <main>
        <section className="border-b border-[#111111]/10">
          <div className="mx-auto grid min-h-[80vh] max-w-[1200px] items-center gap-12 px-6 py-16 lg:grid-cols-2 lg:py-24">
            <div className="animate-fade-up">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">COLECCIÓN NÓMADA</p>
              <h1 className="mt-6 max-w-xl [font-family:var(--font-cormorant),Georgia,serif] text-5xl leading-[1.05] text-[#111111] md:text-6xl">
                El arte del color que permanece.
              </h1>
              <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[#111111]/70">
                Selección curada de belleza y skincare, enviada directo desde origen.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <a
                  href="#coleccion"
                  className="inline-flex items-center justify-center bg-[#111111] px-7 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease hover:bg-[#8B1E24]"
                >
                  EXPLORAR COLECCIÓN
                </a>
              </div>
            </div>

            {oferta && (
              <div className="mx-auto w-full max-w-md lg:ml-auto lg:max-w-sm">
                <div
                  className="border p-5 transition-colors duration-700 ease-out"
                  style={{ backgroundColor: activeCat.bg, borderColor: activeCat.accent }}
                >
                  <div className="relative">
                    <button
                      type="button"
                      aria-label={`Ver detalle de ${oferta.Nombre}`}
                      onClick={() => abrirProducto(productId(oferta))}
                      className="block w-full cursor-pointer text-left"
                    >
                      {oferta.imagen_url ? (
                        <img
                          src={oferta.imagen_url}
                          alt={oferta.Nombre}
                          className="aspect-square w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-square w-full items-center justify-center bg-[#F5F2EC] [font-family:var(--font-cormorant),Georgia,serif] text-3xl tracking-[0.3em] text-[#B89768]">
                          NÓMADA
                        </div>
                      )}
                    </button>
                    <span className="pointer-events-none absolute left-3 top-3 border border-[#D6C7B2] bg-[#FAF8F6]/90 px-3 py-1.5 text-[10px] font-normal uppercase tracking-[0.22em] text-[#8A6F45]">
                      Oferta de la semana · −{descuentoPct(oferta)}%
                    </span>
                  </div>
                  <h2 onClick={() => abrirProducto(productId(oferta))} className="mt-5 cursor-pointer [font-family:var(--font-cormorant),Georgia,serif] text-2xl font-normal leading-tight text-[#111111]">
                    {oferta.Nombre.replace(/\s*N[ÓO]MADA\s*$/i, "").trim()}
                  </h2>
                  <p className="mt-2 flex items-baseline gap-3">
                    <s className="text-[14px] text-[#111111]/40">{mxn.format(Number(oferta.Precio))} MXN</s>
                    <span className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl text-[#111111]">
                      {mxn.format(precioFinal(oferta))} MXN
                    </span>
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => addToCart(oferta)}
                      aria-live="polite"
                      className={`inline-flex items-center justify-center px-5 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-500 lux-ease ${
                        addedProductId === productId(oferta) ? "bg-[#B89768]" : "bg-[#111111] hover:bg-[#8B1E24]"
                      }`}
                    >
                      {addedProductId === productId(oferta) ? "AÑADIDO ✓" : "AGREGAR AL CARRITO"}
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirProducto(productId(oferta))}
                      className="inline-flex items-center justify-center border-b border-[#111111] px-1 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#111111] transition-all duration-500 lux-ease hover:border-[#B89768] hover:text-[#B89768]"
                    >
                      VER DETALLE
                    </button>
                  </div>
                  {ofertas.length > 1 && (
                    <p className="mt-4 border-t border-[#E6DFD5] pt-3 text-[11px] uppercase tracking-[0.18em] text-[#111111]/45">
                      +{ofertas.length - 1} ofertas más · ver carrusel abajo
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        <OfertasCarrusel
          ofertas={ofertas}
          addedId={addedProductId}
          onAdd={addToCart}
          onDetail={(p) => abrirProducto(productId(p))}
          bg={activeCat.bg}
          accent={activeCat.accent}
        />

        <div className="overflow-hidden bg-[#111111] py-3.5" aria-label="Beneficios de la marca">
          <div className="marquee-track flex w-max whitespace-nowrap text-[11px] uppercase tracking-[0.22em] text-[#FAF8F6]">
            {[0, 1].map((n) => (
              <span key={n} className="px-6" aria-hidden={n === 1}>
                ENVÍO SIN CARGO ADICIONAL &nbsp;✦&nbsp; ALTA COSMÉTICA CURADA &nbsp;✦&nbsp; PIGMENTOS DE LARGA DURACIÓN &nbsp;✦&nbsp; FORMULADO PARA TODO TONO DE PIEL &nbsp;✦&nbsp;
              </span>
            ))}
          </div>
        </div>

        <section id="coleccion" className="mx-auto max-w-[1200px] px-6 py-24 sm:py-32">
          <Reveal className="text-center">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">SELECCIÓN CURADA</p>
            <h2 className="mt-3 [font-family:var(--font-cormorant),Georgia,serif] text-4xl text-[#111111] sm:text-5xl">
              La Colección NÓMADA
            </h2>
          </Reveal>

          <nav aria-label="Categoría" className="mt-12 flex flex-col items-center gap-4">
            <span className="text-[11px] uppercase tracking-[0.22em] text-[#111111]/50">Categoría</span>
            <div className="flex flex-wrap justify-center gap-x-8 gap-y-3">
              {CATEGORIAS.map((c) => {
                const active = c.name === categoria
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => selectCategoria(c.name)}
                    aria-pressed={active}
                    className={`border-b pb-1 text-[12px] uppercase tracking-[0.22em] transition-all duration-500 lux-ease ${
                      active ? "text-[#111111]" : "border-transparent text-[#111111]/50 hover:text-[#111111]"
                    }`}
                    style={active ? { borderColor: c.accent } : undefined}
                  >
                    {c.name}
                  </button>
                )
              })}
            </div>
          </nav>

          {status === "loading" && (
            <p className="mt-14 text-center text-sm tracking-wide text-[#111111]/70">Cargando colección…</p>
          )}
          {status === "error" && (
            <p className="mt-14 text-center text-sm tracking-wide text-[#8B1E24]">No se pudieron cargar los productos.</p>
          )}
          {status === "ready" && products.length === 0 && (
            <p className="mt-14 text-center text-sm tracking-wide text-[#111111]/70">Todavía no hay productos en la tabla.</p>
          )}

          {selectedProduct && (
            <ProductDetail
              key={productId(selectedProduct)}
              product={selectedProduct}
              products={products}
              added={addedProductId === productId(selectedProduct)}
              onBack={() => setSelectedId(null)}
              onOpen={(item) => abrirProducto(productId(item))}
              onAdd={addToCart}
            />
          )}

          {!selectedProduct && status === "ready" && products.length > 0 && visibleProducts.length === 0 && (
            <p className="mt-14 text-center text-sm tracking-wide text-[#111111]/70">Pronto habrá productos en esta categoría.</p>
          )}

          {!selectedProduct && status === "ready" && visibleProducts.length > 0 && (
            <ul className="mt-16 grid grid-cols-1 gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-4">
              {visibleProducts.map((product, index) => {
                const price = Number(product.Precio)
                const id = productId(product)
                const justAdded = addedProductId === id
                return (
                  <Reveal as="li" delay={(index % 4) * 90} key={`${product.Nombre}-${index}`} className="group flex flex-col">
                    <div className="relative">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-4 opacity-0 blur-3xl transition-opacity duration-700 group-hover:opacity-[0.07]"
                      style={{ backgroundColor: activeCat.accent }}
                    />
                    <button
                      type="button"
                      onClick={() => abrirProducto(id)}
                      className="relative block aspect-[3/4] w-full overflow-hidden bg-[#ECE7E1] text-left"
                    >
                      {product.imagen_url ? (
                        <img
                          src={product.imagen_url}
                          alt={product.Nombre}
                          className="h-full w-full object-cover transition-transform duration-700 lux-ease group-hover:scale-105"
                        />
                      ) : (
                        <div className="h-full w-full bg-[#E5DFD7]" />
                      )}
                    </button>
                    </div>

                    <div className="mt-5 flex-1">
                      <h3 className="[font-family:var(--font-cormorant),Georgia,serif] text-2xl leading-snug text-[#111111]">
                        <button type="button" onClick={() => abrirProducto(id)} className="text-left">
                          {product.Nombre}
                        </button>
                      </h3>
                      {product.Beneficio && (
                        <p className="mt-2 text-[13px] leading-relaxed text-[#8A8178]">{product.Beneficio}</p>
                      )}
                      <p className="mt-4 text-[12px] uppercase tracking-[0.2em] text-[#111111]">
                        {descuentoPct(product) > 0 && (
                          <s className="mr-2 text-[#111111]/45">{mxn.format(price)}</s>
                        )}
                        {mxn.format(precioFinal(product) || 0)} MXN
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      aria-live="polite"
                      className={`mt-5 w-full px-4 py-3.5 text-[11px] font-medium uppercase tracking-[0.22em] transition-all duration-500 lux-ease ${
                        justAdded ? "bg-[#B89768] text-white" : "bg-[#111111] text-white hover:bg-[#8B1E24]"
                      }`}
                    >
                      {justAdded ? "AÑADIDO ✓" : "AÑADIR A LA BOLSA"}
                    </button>
                  </Reveal>
                )
              })}
            </ul>
          )}
        </section>

        <KitMensual />

        <Mayoreo products={products} costos={costos} />
      </main>

      <footer id="footer" className="border-t border-[#111111]/10 bg-[#FAF8F6]">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-6 py-16 md:grid-cols-3">
          <div>
            <p className="[font-family:var(--font-cormorant),Georgia,serif] text-3xl tracking-[0.18em] text-[#111111] uppercase">
              Nómada<span className="text-[#B89768]">.</span>
            </p>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#111111]/65">
              Alta cosmética y maquillaje editorial, curada y de pigmento puro.
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Enlaces</p>
            <ul className="mt-4 space-y-3 text-sm text-[#111111]/70">
              <li><a href="#coleccion" className="hover:text-[#111111]">Colección</a></li>
              <li><a href="#mayoreo" className="hover:text-[#111111]">Mayoreo</a></li>
              <li><a href="/rastreo" className="hover:text-[#111111]">Rastrear pedido</a></li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#B89768]">Pago seguro</p>
            <p className="mt-4 text-sm leading-relaxed text-[#111111]/70">
              Pagos cifrados procesados por{" "}
              <span className="font-semibold tracking-wide text-[#111111]">stripe</span>.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 border border-[#111111]/15 px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-[#111111]/70">
              🔒 Pago seguro · Stripe
            </p>
          </div>
        </div>
        <div className="border-t border-[#111111]/10 px-6 py-5 text-center text-[10px] uppercase tracking-[0.22em] text-[#111111]/45">
          © 2026 Nómada. · Alta cosmética curada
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
              className="mt-4 [font-family:var(--font-cormorant),Georgia,serif] text-3xl leading-tight text-[#111111]"
            >
              Gracias por elegir Nómada<span className="text-[#B89768]">.</span>
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-[#111111]/65">
              Tu pedido está en preparación. Te avisaremos por WhatsApp cuando salga hacia ti.
            </p>
            {pedidoId && (
              <div className="mt-6 flex items-center justify-center gap-3 border-y border-[#111111]/10 py-4">
                <p className="[font-family:var(--font-cormorant),Georgia,serif] text-xl text-[#111111]">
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

      <AsesorBelleza
        products={products}
        hidden={isCartOpen || showSuccess}
        onAdd={addToCart}
        onOpen={(p) => {
          abrirProducto(productId(p))
          document.getElementById("coleccion")?.scrollIntoView({ behavior: "smooth" })
        }}
      />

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
