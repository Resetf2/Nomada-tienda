export type Proveedor = "CJ" | "Dropi"

/** CJ si el id del proveedor empieza con "CJ-"; cualquier otro caso es Dropi. */
export function proveedorDe(idProveedor: unknown): Proveedor {
  return typeof idProveedor === "string" && idProveedor.trim().toUpperCase().startsWith("CJ-")
    ? "CJ"
    : "Dropi"
}

export const MENSAJE_CARRITO_MIXTO =
  "Las piezas de Edición Importada se compran por separado. Finaliza este pedido por separado del resto de tu bolsa."
