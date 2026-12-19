-- Variantes CJ ("Color / Tono") por producto. Ejecutar manualmente en el SQL Editor de Supabase.
-- Retrocompatible: default '[]' = producto sin variantes (la tienda y /api/checkout se comportan como antes).
-- Forma de cada elemento:
--   { "variant_id": "…", "sku": "…", "etiqueta": "02# Rosa", "color_hex": "#C98A7A",
--     "imagen_url": "https://…/productos/{id}/variantes/02/portada.jpg",
--     "galeria_imagenes": ["…"], "activo": true }
alter table public.productos
  add column if not exists variantes jsonb not null default '[]'::jsonb;

alter table public.productos
  drop constraint if exists productos_variantes_es_arreglo;
alter table public.productos
  add constraint productos_variantes_es_arreglo check (jsonb_typeof(variantes) = 'array');
