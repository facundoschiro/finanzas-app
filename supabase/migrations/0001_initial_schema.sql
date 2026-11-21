-- ============================================================================
-- Finanzas Personales y en Pareja (PWA) - Esquema Inicial Supabase (PostgreSQL)
-- ============================================================================
-- Ejecutar este script en el SQL Editor de Supabase.
-- Incluye las 11 tablas, constraints, índices, trigger de onboarding y RLS.

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  email text not null,
  telegram_chat_id text unique,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. WORKSPACES
-- ----------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tipo text not null check (tipo in ('PERSONAL', 'SHARED')),
  moneda_principal text not null default 'ARS' check (moneda_principal in ('ARS', 'USD')),
  tipo_dolar_referencia text not null default 'MEP' check (tipo_dolar_referencia in ('MEP', 'BLUE', 'OFICIAL', 'CRIPTO')),
  telegram_chat_id text unique,
  invite_code text unique default upper(encode(gen_random_bytes(4), 'hex')),
  pct_ahorro numeric(5,2) not null default 20.00 check (pct_ahorro >= 0 and pct_ahorro <= 100),
  pct_necesarios numeric(5,2) not null default 50.00 check (pct_necesarios >= 0 and pct_necesarios <= 100),
  pct_evitables numeric(5,2) not null default 30.00 check (pct_evitables >= 0 and pct_evitables <= 100),
  porcentaje_aporte_default numeric(5,2) not null default 50.00 check (porcentaje_aporte_default >= 0 and porcentaje_aporte_default <= 100),
  created_at timestamptz not null default now(),
  constraint workspaces_pct_sum_100 check (pct_ahorro + pct_necesarios + pct_evitables = 100)
);

-- ----------------------------------------------------------------------------
-- 3. WORKSPACE MEMBERS
-- ----------------------------------------------------------------------------
create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rol text not null default 'MEMBER' check (rol in ('OWNER', 'MEMBER')),
  porcentaje_aporte numeric(5,2) not null default 50.00 check (porcentaje_aporte >= 0 and porcentaje_aporte <= 100),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user_id on public.workspace_members(user_id);
create index if not exists idx_workspace_members_workspace_id on public.workspace_members(workspace_id);

-- ----------------------------------------------------------------------------
-- 4. CATEGORIES
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  nombre text not null,
  icono text not null default 'tag',
  color text not null default '#6366f1',
  es_fijo_default boolean not null default false,
  es_necesario_default boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_categories_workspace_id on public.categories(workspace_id);

-- ----------------------------------------------------------------------------
-- 5. TRANSACTIONS
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  paid_by_user_id uuid not null references public.profiles(id) on delete restrict,
  tipo text not null check (tipo in ('INGRESO', 'EGRESO', 'AHORRO')),
  descripcion text not null,
  monto numeric(14,2) not null check (monto > 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  fx_rate_snapshot numeric(14,4) not null default 1 check (fx_rate_snapshot > 0),
  es_fijo boolean not null default false,
  es_necesario boolean not null default true,
  category_id uuid references public.categories(id) on delete set null,
  metodo_pago text not null default 'TRANSFERENCIA',
  fecha date not null default current_date,
  estado text not null default 'CONFIRMADO' check (estado in ('CONFIRMADO', 'PENDIENTE')),
  origen_fondos text check (origen_fondos in ('POZO_COMUN', 'BOLSILLO_PERSONAL')),
  modo_reintegro text not null default 'NO_APLICA' check (modo_reintegro in ('NO_APLICA', 'DESDE_POZO', 'ENTRE_MIEMBROS')),
  estado_reintegro text not null default 'NO_APLICA' check (estado_reintegro in ('NO_APLICA', 'PENDIENTE', 'REINTEGRADO')),
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_workspace_fecha on public.transactions(workspace_id, fecha desc);
create index if not exists idx_transactions_reintegro on public.transactions(workspace_id, estado_reintegro) where estado_reintegro = 'PENDIENTE';
create index if not exists idx_transactions_metodo_pago on public.transactions(workspace_id, metodo_pago);

-- ----------------------------------------------------------------------------
-- 6. CREDIT CARDS
-- ----------------------------------------------------------------------------
create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  nombre text not null,
  dia_cierre_habitual int not null check (dia_cierre_habitual between 1 and 31),
  dia_vencimiento_habitual int not null check (dia_vencimiento_habitual between 1 and 31),
  created_at timestamptz not null default now()
);

create index if not exists idx_credit_cards_workspace on public.credit_cards(workspace_id);

-- ----------------------------------------------------------------------------
-- 7. INSTALLMENT PLANS
-- ----------------------------------------------------------------------------
create table if not exists public.installment_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  paid_by_user_id uuid not null references public.profiles(id) on delete restrict,
  descripcion text not null,
  monto_total numeric(14,2) not null check (monto_total > 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  cantidad_cuotas int not null check (cantidad_cuotas >= 1 and cantidad_cuotas <= 60),
  fecha_compra date not null default current_date,
  es_necesario boolean not null default true,
  category_id uuid references public.categories(id) on delete set null,
  origen_fondos text check (origen_fondos in ('POZO_COMUN', 'BOLSILLO_PERSONAL')),
  modo_reintegro text not null default 'NO_APLICA' check (modo_reintegro in ('NO_APLICA', 'DESDE_POZO', 'ENTRE_MIEMBROS')),
  estado_reintegro text not null default 'NO_APLICA' check (estado_reintegro in ('NO_APLICA', 'PENDIENTE', 'REINTEGRADO')),
  created_at timestamptz not null default now()
);

create index if not exists idx_installment_plans_workspace on public.installment_plans(workspace_id);
create index if not exists idx_installment_plans_card on public.installment_plans(card_id);

-- ----------------------------------------------------------------------------
-- 8. INSTALLMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.installments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.installment_plans(id) on delete cascade,
  numero_cuota int not null check (numero_cuota >= 1),
  monto_cuota numeric(14,2) not null check (monto_cuota > 0),
  periodo_resumen text not null check (periodo_resumen ~ '^\d{4}-\d{2}$'),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'PAGADA')),
  fx_rate_snapshot numeric(14,4),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (plan_id, numero_cuota)
);

create index if not exists idx_installments_periodo on public.installments(periodo_resumen, estado);
create index if not exists idx_installments_plan on public.installments(plan_id);

-- ----------------------------------------------------------------------------
-- 9. EXCHANGE RATES
-- ----------------------------------------------------------------------------
create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  tipo text not null check (tipo in ('MEP', 'BLUE', 'OFICIAL', 'CRIPTO')),
  compra numeric(14,4) not null check (compra > 0),
  venta numeric(14,4) not null check (venta > 0),
  created_at timestamptz not null default now(),
  unique (fecha, tipo)
);

create index if not exists idx_exchange_rates_fecha_tipo on public.exchange_rates(tipo, fecha desc);

-- ----------------------------------------------------------------------------
-- 10. KEYWORD RULES
-- ----------------------------------------------------------------------------
create table if not exists public.keyword_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  palabra_clave text not null,
  category_id uuid not null references public.categories(id) on delete cascade,
  es_fijo boolean not null default false,
  es_necesario boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_keyword_rules_workspace on public.keyword_rules(workspace_id);

-- ----------------------------------------------------------------------------
-- 11. SAVINGS GOALS (Cajitas / Sub-metas)
-- ----------------------------------------------------------------------------
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  nombre text not null,
  monto_objetivo numeric(14,2) not null check (monto_objetivo > 0),
  monto_asignado numeric(14,2) not null default 0 check (monto_asignado >= 0),
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  icono text not null default 'piggy-bank',
  color text not null default '#10b981',
  completada boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_savings_goals_workspace on public.savings_goals(workspace_id);

-- ============================================================================
-- HELPER FUNCTIONS (SECURITY DEFINER para evitar recursión en RLS)
-- ============================================================================
create or replace function public.user_has_workspace_access(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = auth.uid()
  );
$$;

create or replace function public.user_is_workspace_owner(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = auth.uid()
      and wm.rol = 'OWNER'
  );
$$;

-- Unirse a un workspace SHARED mediante código de invitación
create or replace function public.join_workspace_by_invite_code(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_default_pct numeric(5,2);
begin
  if auth.uid() is null then
    raise exception 'Usuario no autenticado';
  end if;

  select id, porcentaje_aporte_default
    into v_workspace_id, v_default_pct
  from public.workspaces
  where upper(invite_code) = upper(trim(code))
    and tipo = 'SHARED'
  limit 1;

  if v_workspace_id is null then
    raise exception 'Código de invitación inválido o inexistente';
  end if;

  insert into public.workspace_members (workspace_id, user_id, rol, porcentaje_aporte)
  values (v_workspace_id, auth.uid(), 'MEMBER', coalesce(v_default_pct, 50.00))
  on conflict (workspace_id, user_id) do nothing;

  return v_workspace_id;
end;
$$;

-- ============================================================================
-- SEED GLOBAL CATEGORIES
-- ============================================================================
insert into public.categories (workspace_id, nombre, icono, color, es_fijo_default, es_necesario_default)
select null, v.nombre, v.icono, v.color, v.es_fijo, v.es_necesario
from (values
  ('Supermercado y Almacén', 'shopping-cart', '#10b981', false, true),
  ('Vivienda y Servicios', 'home', '#3b82f6', true, true),
  ('Salud y Farmacia', 'heart-pulse', '#ef4444', false, true),
  ('Transporte y Combustible', 'car', '#f59e0b', false, true),
  ('Salidas, Café y Delivery', 'utensils', '#ec4899', false, false),
  ('Suscripciones y Streaming', 'tv', '#8b5cf6', true, false),
  ('Compras y Equipamiento', 'shopping-bag', '#6366f1', false, false),
  ('Obra y Mantenimiento Casa', 'wrench', '#0ea5e9', false, true),
  ('Aporte Fondo Casa', 'landmark', '#14b8a6', true, true),
  ('Sueldo y Honorarios', 'wallet', '#22c55e', true, true),
  ('Ahorro e Inversión', 'piggy-bank', '#059669', true, true),
  ('Ajuste Efectivo', 'banknote', '#64748b', false, false)
) as v(nombre, icono, color, es_fijo, es_necesario)
where not exists (
  select 1 from public.categories c where c.workspace_id is null and c.nombre = v.nombre
);

-- ============================================================================
-- TRIGGER ONBOARDING AUTOMÁTICO EN auth.users
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_nombre text;
  v_cat_super uuid;
  v_cat_delivery uuid;
  v_cat_servicios uuid;
begin
  v_nombre := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, 'Usuario'), '@', 1)
  );

  insert into public.profiles (id, nombre, email)
  values (new.id, v_nombre, coalesce(new.email, ''))
  on conflict (id) do nothing;

  insert into public.workspaces (
    nombre,
    tipo,
    moneda_principal,
    tipo_dolar_referencia,
    pct_ahorro,
    pct_necesarios,
    pct_evitables
  )
  values (
    'Mi Espacio Personal',
    'PERSONAL',
    'ARS',
    'MEP',
    20.00,
    50.00,
    30.00
  )
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, rol, porcentaje_aporte)
  values (v_workspace_id, new.id, 'OWNER', 100.00);

  -- Sembrar categorías base en el workspace personal y reglas iniciales
  insert into public.categories (workspace_id, nombre, icono, color, es_fijo_default, es_necesario_default)
  values (v_workspace_id, 'Supermercado y Carnicería', 'shopping-cart', '#10b981', false, true)
  returning id into v_cat_super;

  insert into public.categories (workspace_id, nombre, icono, color, es_fijo_default, es_necesario_default)
  values (v_workspace_id, 'Café, Salidas y Delivery', 'utensils', '#ec4899', false, false)
  returning id into v_cat_delivery;

  insert into public.categories (workspace_id, nombre, icono, color, es_fijo_default, es_necesario_default)
  values (v_workspace_id, 'Servicios y Alquiler', 'home', '#3b82f6', true, true)
  returning id into v_cat_servicios;

  insert into public.keyword_rules (workspace_id, palabra_clave, category_id, es_fijo, es_necesario)
  values
    (v_workspace_id, 'carniceria', v_cat_super, false, true),
    (v_workspace_id, 'super', v_cat_super, false, true),
    (v_workspace_id, 'verduleria', v_cat_super, false, true),
    (v_workspace_id, 'cafe', v_cat_delivery, false, false),
    (v_workspace_id, 'pedidosya', v_cat_delivery, false, false),
    (v_workspace_id, 'rappi', v_cat_delivery, false, false),
    (v_workspace_id, 'internet', v_cat_servicios, true, true),
    (v_workspace_id, 'expensas', v_cat_servicios, true, true);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) EN LAS 11 TABLAS
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.credit_cards enable row level security;
alter table public.installment_plans enable row level security;
alter table public.installments enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.keyword_rules enable row level security;
alter table public.savings_goals enable row level security;

-- PROFILES
create policy "profiles_select_own_or_coworker"
  on public.profiles for select
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.workspace_members wm1
      join public.workspace_members wm2 on wm1.workspace_id = wm2.workspace_id
      where wm1.user_id = auth.uid()
        and wm2.user_id = profiles.id
    )
  );

create policy "profiles_update_own"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- WORKSPACES
create policy "workspaces_select_member"
  on public.workspaces for select
  using (public.user_has_workspace_access(id));

create policy "workspaces_insert_authenticated"
  on public.workspaces for insert
  with check (auth.uid() is not null);

create policy "workspaces_update_member"
  on public.workspaces for update
  using (public.user_has_workspace_access(id))
  with check (public.user_has_workspace_access(id));

create policy "workspaces_delete_owner"
  on public.workspaces for delete
  using (public.user_is_workspace_owner(id));

-- WORKSPACE MEMBERS
create policy "workspace_members_select"
  on public.workspace_members for select
  using (public.user_has_workspace_access(workspace_id));

create policy "workspace_members_insert_self_or_owner"
  on public.workspace_members for insert
  with check (
    user_id = auth.uid()
    or public.user_is_workspace_owner(workspace_id)
  );

create policy "workspace_members_update"
  on public.workspace_members for update
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

create policy "workspace_members_delete_owner"
  on public.workspace_members for delete
  using (public.user_is_workspace_owner(workspace_id) or user_id = auth.uid());

-- CATEGORIES
create policy "categories_select_global_or_member"
  on public.categories for select
  using (workspace_id is null or public.user_has_workspace_access(workspace_id));

create policy "categories_insert_member"
  on public.categories for insert
  with check (workspace_id is not null and public.user_has_workspace_access(workspace_id));

create policy "categories_update_member"
  on public.categories for update
  using (workspace_id is not null and public.user_has_workspace_access(workspace_id))
  with check (workspace_id is not null and public.user_has_workspace_access(workspace_id));

create policy "categories_delete_member"
  on public.categories for delete
  using (workspace_id is not null and public.user_has_workspace_access(workspace_id));

-- TRANSACTIONS
create policy "transactions_all_member"
  on public.transactions for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- CREDIT CARDS
create policy "credit_cards_all_member"
  on public.credit_cards for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- INSTALLMENT PLANS
create policy "installment_plans_all_member"
  on public.installment_plans for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- INSTALLMENTS
create policy "installments_all_member"
  on public.installments for all
  using (
    exists (
      select 1
      from public.installment_plans ip
      where ip.id = installments.plan_id
        and public.user_has_workspace_access(ip.workspace_id)
    )
  )
  with check (
    exists (
      select 1
      from public.installment_plans ip
      where ip.id = installments.plan_id
        and public.user_has_workspace_access(ip.workspace_id)
    )
  );

-- EXCHANGE RATES (lectura para autenticados, escritura vía Service Role / Cron)
create policy "exchange_rates_select_authenticated"
  on public.exchange_rates for select
  using (auth.uid() is not null);

-- KEYWORD RULES
create policy "keyword_rules_all_member"
  on public.keyword_rules for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- SAVINGS GOALS
create policy "savings_goals_all_member"
  on public.savings_goals for all
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));
