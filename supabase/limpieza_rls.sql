-- NO aplicado. Revisar y ejecutar manualmente en Supabase (SQL Editor).

-- (a) Productos inválidos: primero revisa cuáles son.
-- select id, "Nombre", "Precio" from public.productos
--  where coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '';
-- Opción segura: desactivar (poner Stock en 0). Opción definitiva: delete.
update public.productos set "Stock" = 0
 where coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '';
-- delete from public.productos where coalesce("Precio",0) <= 0 or coalesce(trim("Nombre"),'') = '';

-- Solo se vende CJ: restringe proveedor y evita precios inválidos a futuro.
alter table public.pedidos drop constraint if exists pedidos_proveedor_check;
alter table public.pedidos add constraint pedidos_proveedor_check check (proveedor = 'CJ');
alter table public.productos drop constraint if exists productos_precio_positivo;
alter table public.productos add constraint productos_precio_positivo check ("Precio" > 0) not valid;

-- (b) pedidos: sin acceso con anon key (solo service_role desde el servidor).
alter table public.pedidos enable row level security;
alter table public.pedidos force row level security;
revoke all on table public.pedidos from anon, authenticated;
drop policy if exists pedidos_publico on public.pedidos;

-- productos: lectura pública, sin escritura con anon key.
alter table public.productos enable row level security;
drop policy if exists productos_lectura_publica on public.productos;
create policy productos_lectura_publica on public.productos for select to anon, authenticated using (true);
revoke insert, update, delete on table public.productos from anon, authenticated;
