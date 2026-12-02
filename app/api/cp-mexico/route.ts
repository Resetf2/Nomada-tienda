const UA = "NomadaTienda/1.0 (logistica)"

type Place = { "place name"?: string; state?: string }
type NominatimRow = { address?: Record<string, string> }

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(6000),
    })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const cp = new URL(request.url).searchParams.get("cp") ?? ""
  if (!/^\d{5}$/.test(cp) || cp === "00000") {
    return Response.json({ error: "Código postal inválido." }, { status: 400 })
  }

  let estado = ""
  let municipio = ""
  const colonias = new Set<string>()

  const zip = await fetchJson<{ places?: Place[] }>(`https://api.zippopotam.us/mx/${cp}`)
  for (const place of zip?.places ?? []) {
    if (place.state) estado = place.state
    if (place["place name"]) colonias.add(place["place name"])
  }

  // Nominatim: respaldo de estado/colonias y fuente del municipio.
  const nom = await fetchJson<NominatimRow[]>(
    `https://nominatim.openstreetmap.org/search?postalcode=${cp}&country=Mexico&format=json&addressdetails=1`,
  )
  for (const row of nom ?? []) {
    const a = row.address ?? {}
    if (!estado && a.state) estado = a.state
    if (!municipio) municipio = a.county || a.municipality || a.city || a.town || ""
    const colonia = a.suburb || a.neighbourhood || a.quarter
    if (!zip && colonia) colonias.add(colonia)
  }

  if (!estado && !municipio && colonias.size === 0) {
    return Response.json({ error: "No encontramos ese código postal." }, { status: 404 })
  }

  return Response.json({ estado, municipio, colonias: [...colonias].sort() })
}
