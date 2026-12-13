// Supuestos de margen (CJ): envío $70/unidad, comisión de pago 3.6% + $3 + IVA 16%, margen mínimo $50.
export const ENVIO_UNIDAD = 70
export const MARGEN_MINIMO = 50

export function pisoOferta(costoOrigen: number, precio: number) {
  return costoOrigen + ENVIO_UNIDAD + (precio * 0.036 + 3) * 1.16 + MARGEN_MINIMO
}

/** Precio efectivo en servidor: la oferta solo aplica si es menor al de lista y respeta el piso rentable. */
export function precioEfectivo(row: { Precio?: unknown; precio_oferta?: unknown; costo_origen?: unknown }) {
  const lista = Number(row.Precio)
  const oferta = Number(row.precio_oferta)
  const costo = Number(row.costo_origen)
  if (
    row.precio_oferta != null &&
    row.costo_origen != null &&
    Number.isFinite(oferta) && oferta > 0 && oferta < lista &&
    Number.isFinite(costo) && oferta >= pisoOferta(costo, oferta)
  ) {
    return oferta
  }
  return lista
}
