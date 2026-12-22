-- =============================================================================
-- 0011_investments_suite_v4.sql
-- Suite Avanzada de Inversiones:
--   1. Watchlist Destacados en la nube, toggle de alertas Telegram y
--      ponderaciones objetivo para Asistente de Rebalanceo / Smart DCA.
--   2. Metadatos custom de cronograma de Renta Fija en inv_assets.
--   3. Parámetros de volatilidad Monte Carlo e ingreso pasivo extra en Retiro.
--   4. Tabla inv_alert_state para deduplicación anti-spam de alertas Telegram.
-- Idempotente y compatible con RLS + restrictive MFA guard del proyecto.
-- =============================================================================

-- 1. Preferencias extendidas en inv_user_settings
alter table public.inv_user_settings
  add column if not exists featured_watchlist text[] not null default '{}',
  add column if not exists telegram_alerts_enabled boolean not null default true,
  add column if not exists target_weights_json jsonb not null default '{}'::jsonb;

-- 2. Metadatos opcionales de cronograma de Renta Fija por activo custom
alter table public.inv_assets
  add column if not exists fixed_income_meta jsonb;

-- 3. Parámetros Monte Carlo e ingreso pasivo extra en Retiro
alter table public.inv_retirement_scenarios
  add column if not exists volatilidad_anual_pct numeric(5,2) not null default 15.00,
  add column if not exists ingreso_pasivo_extra_usd numeric(14,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_inv_retirement_volatilidad_anual_pct'
  ) then
    alter table public.inv_retirement_scenarios
      add constraint chk_inv_retirement_volatilidad_anual_pct
      check (volatilidad_anual_pct >= 0 and volatilidad_anual_pct <= 80);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'chk_inv_retirement_ingreso_pasivo_extra_usd'
  ) then
    alter table public.inv_retirement_scenarios
      add constraint chk_inv_retirement_ingreso_pasivo_extra_usd
      check (ingreso_pasivo_extra_usd >= 0);
  end if;
end $$;

-- 4. Estado de alertas enviadas por Telegram (evita spam diario repetido)
create table if not exists public.inv_alert_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_key text not null,
  status_snapshot text not null,
  last_price_usd numeric(18,4),
  notified_at timestamptz not null default now(),
  unique (user_id, alert_key)
);

create index if not exists idx_inv_alert_state_user
  on public.inv_alert_state(user_id, notified_at desc);

alter table public.inv_alert_state enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'inv_alert_state'
      and policyname = 'inv_alert_state_own_all'
  ) then
    create policy "inv_alert_state_own_all"
      on public.inv_alert_state for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'inv_alert_state'
      and policyname = 'inv_alert_state_require_mfa_if_enrolled'
  ) then
    create policy "inv_alert_state_require_mfa_if_enrolled"
      on public.inv_alert_state as restrictive for all to authenticated
      using ((select private.user_satisfies_mfa()))
      with check ((select private.user_satisfies_mfa()));
  end if;
end $$;
