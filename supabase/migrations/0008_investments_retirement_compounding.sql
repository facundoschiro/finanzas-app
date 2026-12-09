-- ============================================================================
-- Bitácora Financiera — Módulo de Inversiones (Fase 2)
-- Migración 0008:
--   Agrega columna capitalizacion ('MENSUAL' | 'ANUAL') a
--   public.inv_retirement_scenarios para guardar escenarios con capitalización
--   mensual o anual.
-- ============================================================================

alter table public.inv_retirement_scenarios
  add column if not exists capitalizacion text not null default 'MENSUAL'
  check (capitalizacion in ('MENSUAL', 'ANUAL'));
