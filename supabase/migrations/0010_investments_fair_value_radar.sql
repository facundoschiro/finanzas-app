-- ============================================================================
-- Bitácora Financiera — Módulo de Inversiones (Fase 3.5: Radar Fair Value)
-- Migración 0010:
--   Extiende public.inv_valuations con campos de Radar estilo RGG PLUS:
--   país, referencia externa (ej. Morningstar), estado de tesis, convicción,
--   moat manual y favorito. Idempotente (seguro si se re-ejecuta).
-- ============================================================================

alter table public.inv_valuations
  add column if not exists pais text,
  add column if not exists fair_value_referencia_usd numeric(18,4),
  add column if not exists referencia_fuente text,
  add column if not exists estado_tesis text not null default 'RADAR',
  add column if not exists conviccion text,
  add column if not exists moat_manual text,
  add column if not exists es_favorito boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'inv_valuations_fv_ref_nonneg'
  ) then
    alter table public.inv_valuations
      add constraint inv_valuations_fv_ref_nonneg
      check (fair_value_referencia_usd is null or fair_value_referencia_usd >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'inv_valuations_estado_tesis_chk'
  ) then
    alter table public.inv_valuations
      add constraint inv_valuations_estado_tesis_chk
      check (estado_tesis in ('COMPRAR', 'RADAR', 'DESCARTADA'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'inv_valuations_conviccion_chk'
  ) then
    alter table public.inv_valuations
      add constraint inv_valuations_conviccion_chk
      check (conviccion is null or conviccion in ('ALTA', 'MEDIA', 'BAJA'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'inv_valuations_moat_manual_chk'
  ) then
    alter table public.inv_valuations
      add constraint inv_valuations_moat_manual_chk
      check (moat_manual is null or moat_manual in ('AMPLIO', 'ESTRECHO', 'NINGUNO'));
  end if;
end $$;

create index if not exists idx_inv_valuations_user_radar
  on public.inv_valuations(user_id, es_favorito desc, estado_tesis, margen_seguridad_pct desc);
