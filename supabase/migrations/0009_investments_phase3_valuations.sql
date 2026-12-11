-- ============================================================================
-- Bitácora Financiera — Módulo de Inversiones (Fase 3)
-- Migración 0009:
--   Crea public.inv_valuations para guardar valuaciones de Fair Value +
--   Quality/Moat Score por usuario con RLS estricto y guard 2FA.
-- ============================================================================

create table if not exists public.inv_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  ticker_cedear text,
  nombre text not null,
  valuation_profile text not null default 'OPERATIVA'
    check (valuation_profile in ('OPERATIVA', 'BANCO', 'ETF')),
  ratio_cedear numeric(12,4) check (ratio_cedear is null or ratio_cedear > 0),
  sector text,
  moneda_analisis text not null default 'USD',
  precio_actual_usd numeric(18,4) not null default 0 check (precio_actual_usd >= 0),
  fair_value_usd numeric(18,4) not null default 0 check (fair_value_usd >= 0),
  fair_value_conservador_usd numeric(18,4),
  fair_value_optimista_usd numeric(18,4),
  margen_seguridad_pct numeric(8,2) not null default 0,
  upside_pct numeric(8,2) not null default 0,
  cagr_proyectado_pct numeric(8,2),
  quality_score int not null default 0 check (quality_score >= 0 and quality_score <= 100),
  quality_label text not null default 'ACEPTABLE'
    check (quality_label in ('ALTA', 'ACEPTABLE', 'TRAMPA')),
  inputs_json jsonb not null default '{}'::jsonb,
  fundamentals_snapshot_json jsonb not null default '{}'::jsonb,
  notas text,
  valuated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ticker)
);

create index if not exists idx_inv_valuations_user_mos
  on public.inv_valuations(user_id, margen_seguridad_pct desc);

create trigger trg_inv_valuations_updated_at
  before update on public.inv_valuations
  for each row execute function public.set_updated_at();

alter table public.inv_valuations enable row level security;

create policy "inv_valuations_own_all"
  on public.inv_valuations
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "inv_valuations_require_mfa_if_enrolled"
  on public.inv_valuations
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));
