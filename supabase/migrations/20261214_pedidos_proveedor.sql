-- Proveedor del pedido: 'CJ' (Edición Importada) o 'Dropi'.
alter table public.pedidos add column if not exists proveedor text;
alter table public.pedidos drop constraint if exists pedidos_proveedor_check;
alter table public.pedidos add constraint pedidos_proveedor_check check (proveedor in ('CJ','Dropi'));
