-- ============================================================================
-- Finanzas Personales & Pareja — Migración V2
-- Período presupuestario explícito, inflación IPC, plantillas recurrentes
-- y ajustes mensuales reales de tarjetas (cierres e impuestos del resumen)
-- ============================================================================

-- 1. Columna periodo_presupuestario en transactions
alter table public.transactions
  add column if not exists periodo_presupuestario text;

create index if not exists idx_transactions_periodo_presupuestario
  on public.transactions (workspace_id, periodo_presupuestario);

-- 2. Índices mensuales de inflación (IPC Argentina)
create table if not exists public.inflation_rates (
  periodo text primary key check (periodo ~ '^\d{4}-\d{2}$'),
  ipc_mensual_pct numeric(6, 3) not null,
  created_at timestamptz not null default now()
);

alter table public.inflation_rates enable row level security;

drop policy if exists "inflation_rates_select_authenticated" on public.inflation_rates;
create policy "inflation_rates_select_authenticated"
  on public.inflation_rates for select
  using (auth.uid() is not null);

drop policy if exists "inflation_rates_upsert_authenticated" on public.inflation_rates;
create policy "inflation_rates_upsert_authenticated"
  on public.inflation_rates for all
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

-- 3. Plantillas recurrentes (Ingresos como sueldo en USD y gastos fijos habituales)
create table if not exists public.recurring_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('INGRESO', 'EGRESO', 'AHORRO')),
  descripcion text not null,
  monto numeric(14, 2) not null check (monto > 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  category_id uuid references public.categories(id) on delete set null,
  metodo_pago text not null default 'TRANSFERENCIA'
    check (metodo_pago in ('EFECTIVO', 'DEBITO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'CREDITO', 'OTRO')),
  es_necesario boolean not null default true,
  dia_habitual int not null default 1 check (dia_habitual between 1 and 31),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_recurring_templates_workspace
  on public.recurring_templates (workspace_id);

alter table public.recurring_templates enable row level security;

drop policy if exists "recurring_templates_all_member" on public.recurring_templates;
create policy "recurring_templates_all_member"
  on public.recurring_templates for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- 4. Ajustes mensuales de resumen de tarjeta (cierre/vto real + impuestos y sellos)
create table if not exists public.card_statement_overrides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  periodo text not null check (periodo ~ '^\d{4}-\d{2}$'),
  fecha_cierre_real date,
  fecha_vencimiento_real date,
  impuestos_resumen_ars numeric(14, 2) not null default 0 check (impuestos_resumen_ars >= 0),
  created_at timestamptz not null default now(),
  unique (card_id, periodo)
);

create index if not exists idx_card_statement_overrides_ws_periodo
  on public.card_statement_overrides (workspace_id, periodo);

alter table public.card_statement_overrides enable row level security;

drop policy if exists "card_statement_overrides_all_member" on public.card_statement_overrides;
create policy "card_statement_overrides_all_member"
  on public.card_statement_overrides for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));
