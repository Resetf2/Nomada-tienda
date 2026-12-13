-- Métricas por producto. NO aplicado: ejecutar manualmente en el SQL Editor de Supabase.
alter table public.productos
  add column if not exists vistas_count  bigint not null default 0,
  add column if not exists clics_count   bigint not null default 0,
  add column if not exists compras_count bigint not null default 0;

alter table public.productos
  alter column vistas_count type bigint, alter column clics_count type bigint, alter column compras_count type bigint;

-- Incremento atómico de vistas/clics (solo backend con service_role).
create or replace function public.incrementar_metrica_producto(p_id text, p_tipo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_tipo = 'vista' then
    update public.productos set vistas_count = vistas_count + 1 where id::text = p_id;
  elsif p_tipo = 'clic' then
    update public.productos set clics_count = clics_count + 1 where id::text = p_id;
  end if;
end $$;
revoke all on function public.incrementar_metrica_producto(text, text) from public, anon, authenticated;
grant execute on function public.incrementar_metrica_producto(text, text) to service_role;

-- Compras confirmadas: cuenta una sola vez cuando el pedido pasa a pagado/en_preparacion
-- (lo hace /api/webhook sin tocarlo). pedidos.productos = jsonb [{id, quantity, ...}].
create or replace function public.contar_compras_pedido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado in ('pagado','en_preparacion')
     and old.estado is distinct from 'pagado' and old.estado is distinct from 'en_preparacion' then
    update public.productos p
       set compras_count = p.compras_count + greatest(1, coalesce(i.qty, 1))
      from (select (e->>'id') as pid, (e->>'quantity')::int as qty
              from jsonb_array_elements(new.productos::jsonb) e) i
     where p.id::text = i.pid;
  end if;
  return new;
end $$;
revoke all on function public.contar_compras_pedido() from public, anon, authenticated;

drop trigger if exists trg_contar_compras on public.pedidos;
create trigger trg_contar_compras after update of estado on public.pedidos
  for each row execute function public.contar_compras_pedido();
