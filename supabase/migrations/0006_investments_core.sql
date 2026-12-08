-- ============================================================================
-- Bitácora Financiera — Módulo de Inversiones (Fase 1)
-- Migración 0006:
--   1. Extiende public.exchange_rates + RPC upsert_daily_exchange_rates con CCL
--   2. Crea inv_user_settings, inv_assets, inv_transactions e inv_market_cache
--   3. Aplica RLS estricto por usuario (auth.uid()) + guard 2FA (private.user_satisfies_mfa)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTENDER exchange_rates PARA SOPORTAR DÓLAR CCL
-- ----------------------------------------------------------------------------
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.exchange_rates'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tipo%'
  loop
    execute format('alter table public.exchange_rates drop constraint if exists %I', v_constraint.conname);
  end loop;
end $$;

alter table public.exchange_rates
  add constraint exchange_rates_tipo_check
  check (tipo in ('MEP', 'CCL', 'BLUE', 'OFICIAL', 'CRIPTO'));

create or replace function public.upsert_daily_exchange_rates(p_rates jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_item jsonb;
  v_count int := 0;
  v_fecha date;
  v_tipo text;
  v_compra numeric(14,4);
  v_venta numeric(14,4);
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
  end if;

  if jsonb_typeof(coalesce(p_rates, '[]'::jsonb)) <> 'array' then
    return 0;
  end if;

  for v_item in select * from jsonb_array_elements(p_rates)
  loop
    v_tipo := v_item ->> 'tipo';
    v_fecha := (v_item ->> 'fecha')::date;
    v_compra := (v_item ->> 'compra')::numeric;
    v_venta := (v_item ->> 'venta')::numeric;

    if v_tipo in ('MEP', 'CCL', 'BLUE', 'OFICIAL', 'CRIPTO')
       and v_fecha is not null
       and v_compra > 0
       and v_venta > 0 then
      insert into public.exchange_rates (fecha, tipo, compra, venta)
      values (v_fecha, v_tipo, v_compra, v_venta)
      on conflict (fecha, tipo) do update
        set compra = excluded.compra,
            venta = excluded.venta;
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.upsert_daily_exchange_rates(jsonb) from public, anon;
grant execute on function public.upsert_daily_exchange_rates(jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. TRIGGER HELPER PARA updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. TABLA inv_user_settings (Preferencias personales de Inversiones)
-- ----------------------------------------------------------------------------
create table if not exists public.inv_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dolar_referencia text not null default 'CCL' check (dolar_referencia in ('CCL', 'MEP')),
  moneda_display text not null default 'USD' check (moneda_display in ('ARS', 'USD')),
  comision_broker_pct numeric(6,4) not null default 0.5000 check (comision_broker_pct >= 0 and comision_broker_pct <= 20),
  derechos_mercado_pct numeric(6,4) not null default 0.0800 check (derechos_mercado_pct >= 0 and derechos_mercado_pct <= 10),
  iva_comisiones_pct numeric(6,4) not null default 21.0000 check (iva_comisiones_pct >= 0 and iva_comisiones_pct <= 50),
  swr_default_pct numeric(5,2) not null default 4.00 check (swr_default_pct > 0 and swr_default_pct <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_inv_user_settings_updated_at on public.inv_user_settings;
create trigger trg_inv_user_settings_updated_at
  before update on public.inv_user_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. TABLA inv_assets (Catálogo personal de activos y watchlist)
-- ----------------------------------------------------------------------------
create table if not exists public.inv_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  ticker_usd text,
  ticker_usa text,
  fci_slug text,
  nombre text not null,
  asset_class text not null check (
    asset_class in ('CEDEAR', 'ETF', 'ACCION_AR', 'ACCION_US', 'ON', 'BONO', 'FCI', 'CRIPTO', 'OTRO')
  ),
  valuation_profile text not null default 'OPERATIVA' check (
    valuation_profile in ('OPERATIVA', 'BANCO', 'ETF', 'RENTA_FIJA', 'CRIPTO')
  ),
  moneda_cotizacion text not null default 'ARS' check (moneda_cotizacion in ('ARS', 'USD')),
  ratio_cedear numeric(12,4) check (ratio_cedear is null or ratio_cedear > 0),
  quote_unit_divisor numeric(10,4) not null default 1 check (quote_unit_divisor > 0),
  sector text,
  en_watchlist boolean not null default false,
  precio_manual_ars numeric(18,6) check (precio_manual_ars is null or precio_manual_ars > 0),
  precio_manual_usd numeric(18,6) check (precio_manual_usd is null or precio_manual_usd > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ticker)
);

create index if not exists idx_inv_assets_user_class
  on public.inv_assets(user_id, asset_class);

drop trigger if exists trg_inv_assets_updated_at on public.inv_assets;
create trigger trg_inv_assets_updated_at
  before update on public.inv_assets
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. TABLA inv_transactions (Libro de operaciones del Portfolio)
-- ----------------------------------------------------------------------------
create table if not exists public.inv_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null references public.inv_assets(id) on delete cascade,
  tipo text not null check (tipo in ('COMPRA', 'VENTA', 'DIVIDENDO', 'SPLIT')),
  fecha date not null,
  cantidad numeric(18,8) not null default 0 check (cantidad >= 0),
  precio_unitario numeric(18,6) not null default 0 check (precio_unitario >= 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  comision numeric(16,4) not null default 0 check (comision >= 0),
  impuestos numeric(16,4) not null default 0 check (impuestos >= 0),
  fx_rate_snapshot numeric(14,4) not null default 1 check (fx_rate_snapshot > 0),
  fx_rate_tipo text not null default 'CCL' check (
    fx_rate_tipo in ('CCL', 'MEP', 'CRIPTO', 'OFICIAL', 'MANUAL', 'USD_DIRECTO')
  ),
  split_factor numeric(12,6) check (split_factor is null or split_factor > 0),
  broker text,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inv_transactions_user_fecha
  on public.inv_transactions(user_id, fecha desc);

create index if not exists idx_inv_transactions_asset_fecha
  on public.inv_transactions(asset_id, fecha asc);

drop trigger if exists trg_inv_transactions_updated_at on public.inv_transactions;
create trigger trg_inv_transactions_updated_at
  before update on public.inv_transactions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. TABLA inv_market_cache (Caché compartida de cotizaciones sin datos personales)
-- ----------------------------------------------------------------------------
create table if not exists public.inv_market_cache (
  cache_key text primary key,
  kind text not null check (kind in ('QUOTE_BATCH', 'QUOTE_SINGLE', 'FUNDAMENTALS')),
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (Aislamiento por user_id + guard 2FA AAL2)
-- ----------------------------------------------------------------------------
alter table public.inv_user_settings enable row level security;
alter table public.inv_assets enable row level security;
alter table public.inv_transactions enable row level security;
alter table public.inv_market_cache enable row level security;

-- inv_user_settings
drop policy if exists "inv_user_settings_own_all" on public.inv_user_settings;
create policy "inv_user_settings_own_all"
  on public.inv_user_settings
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "inv_user_settings_require_mfa_if_enrolled" on public.inv_user_settings;
create policy "inv_user_settings_require_mfa_if_enrolled"
  on public.inv_user_settings
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

-- inv_assets
drop policy if exists "inv_assets_own_all" on public.inv_assets;
create policy "inv_assets_own_all"
  on public.inv_assets
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "inv_assets_require_mfa_if_enrolled" on public.inv_assets;
create policy "inv_assets_require_mfa_if_enrolled"
  on public.inv_assets
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

-- inv_transactions
drop policy if exists "inv_transactions_own_all" on public.inv_transactions;
create policy "inv_transactions_own_all"
  on public.inv_transactions
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "inv_transactions_require_mfa_if_enrolled" on public.inv_transactions;
create policy "inv_transactions_require_mfa_if_enrolled"
  on public.inv_transactions
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

-- inv_market_cache (lectura autenticada con MFA; escritura exclusiva service_role)
drop policy if exists "inv_market_cache_select_auth" on public.inv_market_cache;
create policy "inv_market_cache_select_auth"
  on public.inv_market_cache
  for select
  to authenticated
  using (true);

drop policy if exists "inv_market_cache_require_mfa_if_enrolled" on public.inv_market_cache;
create policy "inv_market_cache_require_mfa_if_enrolled"
  on public.inv_market_cache
  as restrictive
  for select
  to authenticated
  using ((select private.user_satisfies_mfa()));
