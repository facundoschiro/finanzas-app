-- ============================================================================
-- Bitácora Financiera — Módulo de Inversiones (Fase 2)
-- Migración 0007:
--   Crea public.inv_retirement_scenarios para escenarios de retiro e interés
--   compuesto con RLS estricto por usuario + guard 2FA (private.user_satisfies_mfa).
-- ============================================================================

create table if not exists public.inv_retirement_scenarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null,
  capital_inicial_usd numeric(16,2) not null default 0 check (capital_inicial_usd >= 0),
  aporte_mensual_usd numeric(14,2) not null default 0 check (aporte_mensual_usd >= 0),
  tasa_real_anual_pct numeric(5,2) not null default 7.00 check (tasa_real_anual_pct >= 0 and tasa_real_anual_pct <= 30),
  anios int not null default 20 check (anios >= 1 and anios <= 60),
  gasto_mensual_objetivo_usd numeric(14,2) not null default 1500 check (gasto_mensual_objetivo_usd >= 0),
  swr_pct numeric(5,2) not null default 4.00 check (swr_pct > 0 and swr_pct <= 15),
  usar_datos_finanzas boolean not null default false,
  ventana_finanzas_meses int not null default 6 check (ventana_finanzas_meses in (3, 6, 12)),
  es_principal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inv_retirement_scenarios_user
  on public.inv_retirement_scenarios(user_id, created_at desc);

drop trigger if exists trg_inv_retirement_scenarios_updated_at on public.inv_retirement_scenarios;
create trigger trg_inv_retirement_scenarios_updated_at
  before update on public.inv_retirement_scenarios
  for each row execute function public.set_updated_at();

alter table public.inv_retirement_scenarios enable row level security;

drop policy if exists "inv_retirement_scenarios_own_all" on public.inv_retirement_scenarios;
create policy "inv_retirement_scenarios_own_all"
  on public.inv_retirement_scenarios
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "inv_retirement_scenarios_require_mfa_if_enrolled" on public.inv_retirement_scenarios;
create policy "inv_retirement_scenarios_require_mfa_if_enrolled"
  on public.inv_retirement_scenarios
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));
