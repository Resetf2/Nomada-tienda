import crypto from "crypto"

// Solo servidor.
export function normalizaTelefono(raw: unknown): string | null {
  const d = String(raw ?? "").replace(/\D/g, "").slice(-10)
  return d.length === 10 ? d : null
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex")
  return { hash, salt }
}

export function verifyPassword(password: string, salt: string, hash: string) {
  const a = Buffer.from(crypto.scryptSync(password, salt, 64).toString("hex"))
  const b = Buffer.from(hash)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function secret() {
  const s = process.env.CUENTA_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!s) throw new Error("Falta CUENTA_SESSION_SECRET (o SUPABASE_SERVICE_ROLE_KEY) en el servidor.")
  return s
}

const sign = (body: string) => crypto.createHmac("sha256", secret()).update(body).digest("base64url")

export function createToken(telefono10: string, nombre: string | null) {
  const body = Buffer.from(
    JSON.stringify({ t: telefono10, n: nombre, exp: Date.now() + 30 * 24 * 3600 * 1000 }),
  ).toString("base64url")
  return `${body}.${sign(body)}`
}

export function readToken(request: Request, bodyToken?: unknown): { telefono10: string; nombre: string | null } | null {
  const h = request.headers.get("authorization") ?? ""
  const token = h.startsWith("Bearer ") ? h.slice(7) : typeof bodyToken === "string" ? bodyToken : ""
  const [body, sig] = token.split(".")
  if (!body || !sig) return null
  const expected = sign(body)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
    if (typeof p.t !== "string" || !/^\d{10}$/.test(p.t) || typeof p.exp !== "number" || p.exp < Date.now()) return null
    return { telefono10: p.t, nombre: typeof p.n === "string" ? p.n : null }
  } catch {
    return null
  }
}
