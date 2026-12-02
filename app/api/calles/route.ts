type Row = { address?: Record<string, string> }

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const q = (params.get("q") ?? "").trim().slice(0, 80)
  const cp = params.get("cp") ?? ""
  if (q.length < 3) return Response.json({ calles: [] })

  const url =
    `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=8&countrycodes=mx` +
    `&street=${encodeURIComponent(q)}` +
    (/^\d{5}$/.test(cp) ? `&postalcode=${cp}` : "")

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "NomadaTienda/1.0 (logistica)" },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) return Response.json({ calles: [] })
    const rows = (await res.json()) as Row[]
    const calles = [...new Set(rows.map((r) => r.address?.road).filter((r): r is string => !!r))]
    return Response.json({ calles })
  } catch {
    return Response.json({ calles: [] })
  }
}
