-- Dispositivos de confianza por cuenta (solo servidor, service_role).
create table if not exists public.dispositivos_clientes (
  telefono_10 text not null references public.cuentas_clientes (telefono_10) on delete cascade,
  device_id text not null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (telefono_10, device_id)
);
alter table public.dispositivos_clientes enable row level security;
alter table public.dispositivos_clientes force row level security;
revoke all on table public.dispositivos_clientes from anon, authenticated;
