-- NÓMADA · relevo catálogo CJ. Idempotente. NO se ejecuta desde el repo:
-- pegar en Supabase > SQL Editor, DESPUÉS de aplicar aplicar_seguridad_y_proveedor.sql y metricas_producto.sql.
-- Stripe e imágenes: no se tocan.

-- 0) Conteos ANTES (anótalos):
select count(*) filter (where id_producto_proveedor like 'CJ-%')    as cj,
       count(*) filter (where id_producto_proveedor like 'DROPI-%') as dropi,
       count(*) filter (where id_producto_proveedor is null or id_producto_proveedor not similar to '(CJ|DROPI)-%') as otros
from public.productos;

begin;

-- 1) Respaldo de las filas Dropi (tabla de respaldo, sin duplicar).
create table if not exists public.productos_dropi_respaldo (like public.productos including defaults);
insert into public.productos_dropi_respaldo
select p.* from public.productos p
where p.id_producto_proveedor like 'DROPI-%'
  and not exists (select 1 from public.productos_dropi_respaldo r where r.id = p.id);
alter table public.productos_dropi_respaldo enable row level security;   -- sin políticas: solo service_role
revoke all on table public.productos_dropi_respaldo from anon, authenticated;

-- 2) Columnas de oferta.
alter table public.productos add column if not exists es_oferta_semanal boolean not null default false;
alter table public.productos add column if not exists precio_oferta numeric;
alter table public.productos drop constraint if exists productos_precio_oferta_valido;
alter table public.productos add constraint productos_precio_oferta_valido
  check (precio_oferta is null or (precio_oferta > 0 and precio_oferta < "Precio")) not valid;

-- 3) Desactivar Dropi (no se borra; el borrado definitivo requiere aprobación posterior).
update public.productos set "Stock" = 0, es_oferta_semanal = false, precio_oferta = null
 where id_producto_proveedor like 'DROPI-%';

-- 4) Ofertas: se limpian todas y solo se aplican las acordadas, y solo si
--    (a) el Precio de lista actual coincide con el esperado, (b) hay Stock > 0 y costo_origen,
--    (c) oferta >= costo_origen + envío 70 + comisión (3.6% + $3 + IVA) + margen mínimo 50.
--    Lo que no cumpla queda SIN oferta (revisa la consulta de verificación final).
update public.productos set es_oferta_semanal = false, precio_oferta = null;

with v(cj, lista, oferta, carrusel) as (values
  ('CJ-1577496080420450304', 277, 222, true),
  ('CJ-2409190605471602400', 345, 293, true),
  ('CJ-1368130342149558272', 418, 368, true),
  ('CJ-2605260749231604400', 303, 248, true),
  ('CJ-1790585214004113408', 314, 257, true),
  ('CJ-1958113665073254401', 329, 280, false),
  ('CJ-2406200621361620700', 282, 226, false),
  ('CJ-1774289717421412352', 475, 428, false)
)
update public.productos p
   set precio_oferta = v.oferta, es_oferta_semanal = v.carrusel
  from v
 where p.id_producto_proveedor = v.cj
   and p."Precio" = v.lista
   and coalesce(p."Stock",0) > 0
   and p.costo_origen is not null
   and v.oferta >= p.costo_origen + 70 + (v.oferta * 0.036 + 3) * 1.16 + 50;

-- 5) Pedidos "pendiente" abandonados: expiran a las 48 h (ejecútala a mano o prográmala con pg_cron).
create or replace function public.expirar_pedidos_pendientes()
returns integer language sql security definer set search_path = public as $$
  with u as (
    update public.pedidos set estado = 'expirado'
     where estado = 'pendiente' and created_at < now() - interval '48 hours'
    returning 1)
  select count(*)::int from u;
$$;
revoke all on function public.expirar_pedidos_pendientes() from public, anon, authenticated;
grant execute on function public.expirar_pedidos_pendientes() to service_role;

commit;

-- 6) Verificación (debe haber exactamente 5 en carrusel y hasta 8 con precio_oferta):
select id_producto_proveedor, "Nombre", "Precio" as lista, precio_oferta, es_oferta_semanal,
       costo_origen, round((precio_oferta - costo_origen - 70 - (precio_oferta*0.036+3)*1.16)::numeric, 0) as margen_neto_est
from public.productos where precio_oferta is not null order by es_oferta_semanal desc, id;
select count(*) filter (where id_producto_proveedor like 'CJ-%')    as cj,
       count(*) filter (where id_producto_proveedor like 'DROPI-%' and "Stock" = 0) as dropi_desactivados,
       count(*) filter (where id_producto_proveedor like 'DROPI-%') as dropi_total
from public.productos;
