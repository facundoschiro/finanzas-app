-- =============================================================================
-- 0012_investments_default_mep.sql
-- Cambia el dólar de referencia por defecto de Inversiones a MEP para
-- nuevos registros en inv_user_settings (sin sobrescribir usuarios existentes).
-- =============================================================================

alter table public.inv_user_settings
  alter column dolar_referencia set default 'MEP';
