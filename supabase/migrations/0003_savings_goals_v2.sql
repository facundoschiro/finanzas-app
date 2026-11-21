-- ============================================================================
-- Finanzas Personales & Pareja — Migración V3
-- Objetivos de ahorro multi-meta para espacios personales y compartidos:
-- metas de largo plazo sin techo, reparto porcentual del ahorro y saldo usado
-- ============================================================================

-- 1. Permitir monto_objetivo NULL para metas de largo plazo sin techo (ej. Jubilación)
alter table public.savings_goals
  alter column monto_objetivo drop not null;

-- Reemplazar de forma idempotente cualquier check constraint anterior sobre monto_objetivo
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.savings_goals'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%monto_objetivo%'
  loop
    execute format('alter table public.savings_goals drop constraint %I', v_constraint.conname);
  end loop;

  alter table public.savings_goals
    add constraint savings_goals_monto_objetivo_check
    check (monto_objetivo is null or monto_objetivo > 0);
end $$;

-- 2. Nuevas columnas de clasificación, % de reparto mensual y monto ya utilizado
alter table public.savings_goals
  add column if not exists tipo_meta text not null default 'OBJETIVO_FIJO'
    check (tipo_meta in ('OBJETIVO_FIJO', 'LARGO_PLAZO'));

alter table public.savings_goals
  add column if not exists porcentaje_asignacion numeric(5, 2) not null default 0
    check (porcentaje_asignacion >= 0 and porcentaje_asignacion <= 100);

alter table public.savings_goals
  add column if not exists monto_usado numeric(14, 2) not null default 0
    check (monto_usado >= 0);
