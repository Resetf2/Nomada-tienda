-- Activa RLS en pedidos: sin políticas, anon/authenticated no pueden leer ni escribir.
-- Solo el servidor (service_role, que omite RLS) accede a pedidos.
alter table public.pedidos enable row level security;
alter table public.pedidos force row level security;
revoke all on table public.pedidos from anon, authenticated;
