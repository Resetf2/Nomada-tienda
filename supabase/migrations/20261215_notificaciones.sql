-- Control interno anti-duplicados de avisos al cliente (NO es visible en /rastreo).
-- Ejecutar manualmente en el SQL Editor de Supabase.
create table if not exists public.notificaciones (
  id bigint generated always as identity primary key,
  pedido_id text not null,
  evento text not null check (evento in ('pagado','en_preparacion','guia','entregado')),
  canal text not null check (canal in ('email','whatsapp')),
  destinatario text not null,
  enviado_at timestamptz not null default now(),
  wa_id text,
  unique (pedido_id, evento, canal)
);

alter table public.notificaciones enable row level security;
-- Sin políticas: anon y authenticated no pueden leer ni escribir. Solo service_role (servidor).
revoke all on public.notificaciones from anon, authenticated;
