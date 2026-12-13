-- NÓMADA: proveedor CJ + limpieza de productos + integridad + RLS. Idempotente.
-- NO se ejecuta desde el repo: pégalo completo en Supabase > SQL Editor y corre una vez.
begin;

-- 1) pedidos.proveedor (solo 'CJ'). Aborta si ya hay valores distintos.
alter table public.pedidos add column if not exists proveedor text;
do $$
begin
  if exists (select 1 from public.pedidos where proveedor is not null and proveedor <> 'CJ') then
    raise exception 'pedidos.proveedor tiene valores distintos de CJ; revísalos antes de continuar.';
  end if;
end $$;
alter table public.pedidos drop constraint if exists pedidos_proveedor_check;
alter table public.pedidos add constraint pedidos_proveedor_check check (proveedor = 'CJ');

-- 2) Productos inválidos: se desactivan (Stock = 0). Revisión previa opcional:
--   select id, "Nombre", "Precio" from public.productos
--    where coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '';
alter table public.productos drop constraint if exists productos_precio_positivo;
update public.productos set "Stock" = 0
 where (coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '')
   and "Stock" is distinct from 0;
-- Borrado definitivo (solo tras revisar):
-- delete from public.productos where coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '';

-- 3) Precio > 0 en filas nuevas o editadas (NOT VALID: no falla por filas viejas).
alter table public.productos add constraint productos_precio_positivo check ("Precio" > 0) not valid;

-- 4) RLS. productos: lectura pública, sin escritura pública.
alter table public.productos enable row level security;
drop policy if exists productos_lectura_publica on public.productos;
create policy productos_lectura_publica on public.productos
  for select to anon, authenticated using (true);
revoke insert, update, delete on table public.productos from anon, authenticated;

--    pedidos: cerrado a anon/authenticated; solo service_role (backend) accede.
alter table public.pedidos enable row level security;
alter table public.pedidos force row level security;
drop policy if exists pedidos_publico on public.pedidos;
revoke all on table public.pedidos from anon, authenticated;

commit;
