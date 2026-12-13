export type Proveedor = "CJ"

/** Solo se vende catálogo CJ: id del proveedor empieza con "CJ-". Cualquier otro devuelve null. */
export function proveedorDe(idProveedor: unknown): Proveedor | null {
  return typeof idProveedor === "string" && idProveedor.trim().toUpperCase().startsWith("CJ-")
    ? "CJ"
    : null
}

export const MENSAJE_CARRITO_MIXTO =
  "Las piezas de Edición Importada se compran por separado. Finaliza este pedido por separado del resto de tu bolsa."

export const MENSAJE_NO_DISPONIBLE =
  "Hay productos en tu bolsa que ya no están disponibles para compra. Retíralos para continuar."
