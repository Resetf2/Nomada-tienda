-- Paquete Muse: recálculo de precios CJ. Ejecutar por bloques en el SQL Editor.
-- NOTA: el prefijo CJ- vive en id_producto_proveedor (id es numérico).

-- 1) SNAPSHOT (solo lectura) — revisar antes de mutar
select id, id_producto_proveedor, "Nombre", "Precio", costo_origen, precio_oferta, es_oferta_semanal, orden, "Stock"
from public.productos where id_producto_proveedor like 'CJ-%' order by id;

-- 2) RESPALDO (requerido antes del UPDATE)
create table if not exists public.productos_backup_precios_20261218 as
select * from public.productos where id_producto_proveedor like 'CJ-%';

-- 3) RECÁLCULO (precio_oferta conserva su % sobre el Precio anterior; la RHS usa valores previos)
update public.productos set
  precio_oferta = case when precio_oferta is not null and "Precio" > 0
    then round(round((costo_origen + 120) * 1.8) * precio_oferta / "Precio") end,
  "Precio" = round((costo_origen + 120) * 1.8)
where id_producto_proveedor like 'CJ-%' and costo_origen is not null;

-- 4) ORDEN — COMENTADO, pendiente de aprobación (10–430, de 10 en 10, por orden/id actual)
-- with n as (select id, row_number() over (order by orden, id) rn from public.productos where id_producto_proveedor like 'CJ-%')
-- update public.productos p set orden = n.rn * 10 from n where p.id = n.id;

-- ROLLBACK si hace falta:
-- update public.productos p set "Precio" = b."Precio", precio_oferta = b.precio_oferta
-- from public.productos_backup_precios_20261218 b where p.id = b.id;
