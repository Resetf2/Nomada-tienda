-- Cuentas de cliente por WhatsApp (solo accesibles desde el servidor con service_role).
create table if not exists public.cuentas_clientes (
  telefono_10 text primary key check (telefono_10 ~ '^[0-9]{10}$'),
  nombre text,
  password_hash text not null,
  salt text not null,
  created_at timestamptz not null default now()
);
alter table public.cuentas_clientes enable row level security;
alter table public.cuentas_clientes force row level security;
revoke all on table public.cuentas_clientes from anon, authenticated;

alter table public.pedidos add column if not exists cliente_telefono_10 text;
create index if not exists pedidos_cliente_telefono_10_idx on public.pedidos (cliente_telefono_10);
