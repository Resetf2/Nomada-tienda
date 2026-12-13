// Estructura de plantillas de WhatsApp Cloud API (Meta). Solo definición: NO envía nada.
// Joseph debe crear/aprobar estas plantillas en Meta y definir en el entorno
// WHATSAPP_TOKEN y WHATSAPP_PHONE_ID (número verificado). Nunca guardar claves en archivos.
export const PLANTILLAS_WHATSAPP = {
  actualizacion_envio: {
    idioma: "es_MX",
    // {{1}} pedido, {{2}} estado, {{3}} detalle del evento, {{4}} enlace /rastreo
    parametros: ["pedido_id", "estado_legible", "detalle", "url_rastreo"],
  },
  pedido_pagado: {
    idioma: "es_MX",
    // {{1}} nombre, {{2}} pedido, {{3}} enlace /rastreo
    parametros: ["cliente_nombre", "pedido_id", "url_rastreo"],
  },
  guia_generada: {
    idioma: "es_MX",
    // {{1}} pedido, {{2}} paquetería, {{3}} número de guía, {{4}} enlace de rastreo
    parametros: ["pedido_id", "paqueteria", "numero_guia", "url_rastreo"],
  },
} as const
