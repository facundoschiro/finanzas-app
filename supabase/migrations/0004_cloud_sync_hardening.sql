-- ============================================================================
-- Finanzas Personales & Pareja — Migración V4
-- Endurecimiento de seguridad RLS, paridad de esquema (es_fijo),
-- índices en FKs y RPCs atómicos para multi-usuario y Fondo Común.
-- ============================================================================

-- 1. Paridad de esquema y entropía de invite_code
alter table public.installment_plans
  add column if not exists es_fijo boolean not null default false;

alter table public.workspaces
  alter column invite_code set default upper(encode(extensions.gen_random_bytes(6), 'hex'));

-- 2. Reemplazar helpers con search_path vacío, schema calificado y (select auth.uid())
create or replace function public.user_has_workspace_access(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = (select auth.uid())
  );
$$;

create or replace function public.user_is_workspace_owner(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = (select auth.uid())
      and wm.rol = 'OWNER'
  );
$$;

revoke all on function public.user_has_workspace_access(uuid) from public, anon;
grant execute on function public.user_has_workspace_access(uuid) to authenticated;

revoke all on function public.user_is_workspace_owner(uuid) from public, anon;
grant execute on function public.user_is_workspace_owner(uuid) to authenticated;

-- 3. Trigger de onboarding idempotente + función RPC de bootstrap seguro
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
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
  on conflict (id) do update
    set email = excluded.email;

  if exists (
    select 1
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    where wm.user_id = new.id
      and w.tipo = 'PERSONAL'
  ) then
    return new;
  end if;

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
  values (v_workspace_id, new.id, 'OWNER', 100.00)
  on conflict (workspace_id, user_id) do nothing;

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

create or replace function public.ensure_user_bootstrap()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_meta jsonb;
  v_nombre text;
  v_workspace_id uuid;
  v_cat_super uuid;
  v_cat_delivery uuid;
  v_cat_servicios uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  select u.email, u.raw_user_meta_data
    into v_email, v_meta
  from auth.users u
  where u.id = v_uid;

  v_nombre := coalesce(
    v_meta ->> 'full_name',
    v_meta ->> 'name',
    split_part(coalesce(v_email, 'Usuario'), '@', 1)
  );

  insert into public.profiles (id, nombre, email)
  values (v_uid, v_nombre, coalesce(v_email, ''))
  on conflict (id) do update
    set email = excluded.email;

  if exists (
    select 1
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    where wm.user_id = v_uid
      and w.tipo = 'PERSONAL'
  ) then
    return;
  end if;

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
  values (v_workspace_id, v_uid, 'OWNER', 100.00)
  on conflict (workspace_id, user_id) do nothing;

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
end;
$$;

revoke all on function public.ensure_user_bootstrap() from public, anon;
grant execute on function public.ensure_user_bootstrap() to authenticated;

-- 4. RPCs atómicos y seguros para Fondo Común compartido y cotizaciones
create or replace function public.create_shared_workspace(
  p_nombre text,
  p_porcentaje_aporte numeric default 50
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws public.workspaces;
  v_pct numeric(5,2);
  v_nombre text;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  v_nombre := coalesce(nullif(trim(p_nombre), ''), 'Fondo Común / Casa');
  v_pct := least(100.00, greatest(0.00, round(coalesce(p_porcentaje_aporte, 50.00), 2)));

  perform set_config('app.allow_workspace_system_update', 'on', true);

  insert into public.workspaces (
    nombre,
    tipo,
    moneda_principal,
    tipo_dolar_referencia,
    pct_ahorro,
    pct_necesarios,
    pct_evitables,
    porcentaje_aporte_default,
    invite_code
  )
  values (
    v_nombre,
    'SHARED',
    'ARS',
    'MEP',
    20.00,
    55.00,
    25.00,
    50.00,
    upper(encode(extensions.gen_random_bytes(6), 'hex'))
  )
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, rol, porcentaje_aporte)
  values (v_ws.id, v_uid, 'OWNER', v_pct);

  perform set_config('app.allow_workspace_system_update', 'off', true);
  return v_ws;
exception
  when others then
    perform set_config('app.allow_workspace_system_update', 'off', true);
    raise;
end;
$$;

revoke all on function public.create_shared_workspace(text, numeric) from public, anon;
grant execute on function public.create_shared_workspace(text, numeric) to authenticated;

create or replace function public.join_workspace_by_invite_code(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_workspace_id uuid;
  v_default_pct numeric(5,2);
  v_clean_code text;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  v_clean_code := upper(trim(coalesce(code, '')));
  if length(v_clean_code) < 4 then
    raise exception 'Código de invitación inválido';
  end if;

  select id, porcentaje_aporte_default
    into v_workspace_id, v_default_pct
  from public.workspaces
  where upper(invite_code) = v_clean_code
    and tipo = 'SHARED'
  limit 1;

  if v_workspace_id is null then
    raise exception 'Código de invitación inválido o inexistente';
  end if;

  insert into public.workspace_members (workspace_id, user_id, rol, porcentaje_aporte)
  values (v_workspace_id, v_uid, 'MEMBER', coalesce(v_default_pct, 50.00))
  on conflict (workspace_id, user_id) do nothing;

  return v_workspace_id;
end;
$$;

revoke all on function public.join_workspace_by_invite_code(text) from public, anon;
grant execute on function public.join_workspace_by_invite_code(text) to authenticated;

create or replace function public.regenerate_workspace_invite_code(p_workspace_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_new_code text;
  v_tipo text;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.user_is_workspace_owner(p_workspace_id) then
    raise exception 'Solo el creador (OWNER) puede regenerar el código de invitación';
  end if;

  select tipo into v_tipo from public.workspaces where id = p_workspace_id;
  if v_tipo is distinct from 'SHARED' then
    raise exception 'Solo los espacios compartidos tienen código de invitación';
  end if;

  v_new_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
  perform set_config('app.allow_workspace_system_update', 'on', true);

  update public.workspaces
     set invite_code = v_new_code
   where id = p_workspace_id;

  perform set_config('app.allow_workspace_system_update', 'off', true);
  return v_new_code;
exception
  when others then
    perform set_config('app.allow_workspace_system_update', 'off', true);
    raise;
end;
$$;

revoke all on function public.regenerate_workspace_invite_code(uuid) from public, anon;
grant execute on function public.regenerate_workspace_invite_code(uuid) to authenticated;

create or replace function public.promote_next_owner_before_leave(p_workspace_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tipo text;
  v_my_role text;
  v_other_count int;
  v_owner_count int;
  v_next_owner_member_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado';
  end if;

  select tipo into v_tipo from public.workspaces where id = p_workspace_id;
  if v_tipo is distinct from 'SHARED' then
    raise exception 'No podés salir de tu espacio personal';
  end if;

  select rol into v_my_role
  from public.workspace_members
  where workspace_id = p_workspace_id
    and user_id = v_uid;

  if v_my_role is null then
    raise exception 'No pertenecés a este espacio';
  end if;

  select count(*) into v_other_count
  from public.workspace_members
  where workspace_id = p_workspace_id
    and user_id <> v_uid;

  if v_other_count = 0 then
    return true;
  end if;

  if v_my_role = 'OWNER' then
    select count(*) into v_owner_count
    from public.workspace_members
    where workspace_id = p_workspace_id
      and rol = 'OWNER'
      and user_id <> v_uid;

    if v_owner_count = 0 then
      select id into v_next_owner_member_id
      from public.workspace_members
      where workspace_id = p_workspace_id
        and user_id <> v_uid
      order by created_at asc
      limit 1;

      perform set_config('app.allow_workspace_system_update', 'on', true);
      update public.workspace_members
         set rol = 'OWNER'
       where id = v_next_owner_member_id;
      perform set_config('app.allow_workspace_system_update', 'off', true);
    end if;
  end if;

  return false;
exception
  when others then
    perform set_config('app.allow_workspace_system_update', 'off', true);
    raise;
end;
$$;

revoke all on function public.promote_next_owner_before_leave(uuid) from public, anon;
grant execute on function public.promote_next_owner_before_leave(uuid) to authenticated;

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

  if jsonb_typeof(coalesce(p_rates, '[]'::jsonb)) <> 'array' then
    return 0;
  end if;

  for v_item in select * from jsonb_array_elements(p_rates)
  loop
    v_tipo := v_item ->> 'tipo';
    v_fecha := (v_item ->> 'fecha')::date;
    v_compra := (v_item ->> 'compra')::numeric;
    v_venta := (v_item ->> 'venta')::numeric;

    if v_tipo in ('MEP', 'BLUE', 'OFICIAL', 'CRIPTO')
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

-- 5. Triggers anti-escalada de privilegios en workspace_members y workspaces
create or replace function public.guard_workspace_member_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('app.allow_workspace_system_update', true) = 'on' then
    return new;
  end if;

  if new.workspace_id is distinct from old.workspace_id
     or new.user_id is distinct from old.user_id then
    raise exception 'No se puede reasignar usuario o espacio de una membresía';
  end if;

  if new.rol is distinct from old.rol
     and not public.user_is_workspace_owner(old.workspace_id) then
    raise exception 'Solo el administrador (OWNER) puede cambiar roles';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_workspace_member_mutation on public.workspace_members;
create trigger trg_guard_workspace_member_mutation
  before update on public.workspace_members
  for each row execute function public.guard_workspace_member_mutation();

create or replace function public.guard_workspace_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('app.allow_workspace_system_update', true) = 'on' then
    return new;
  end if;

  if new.tipo is distinct from old.tipo then
    raise exception 'No se puede modificar el tipo de espacio';
  end if;

  if new.invite_code is distinct from old.invite_code then
    raise exception 'Usá regenerate_workspace_invite_code para rotar el código';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_workspace_mutation on public.workspaces;
create trigger trg_guard_workspace_mutation
  before update on public.workspaces
  for each row execute function public.guard_workspace_mutation();

revoke all on function public.guard_workspace_mutation() from public, anon, authenticated;
revoke all on function public.guard_workspace_member_mutation() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 6. Endurecer políticas RLS en TODAS las tablas (TO authenticated + (select auth.uid()))

-- PROFILES
drop policy if exists "profiles_select_own_or_coworker" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_select_own_or_coworker"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.workspace_members wm1
      join public.workspace_members wm2 on wm1.workspace_id = wm2.workspace_id
      where wm1.user_id = (select auth.uid())
        and wm2.user_id = profiles.id
    )
  );

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- WORKSPACES (sin INSERT directo: solo RPC create_shared_workspace o trigger handle_new_user)
drop policy if exists "workspaces_select_member" on public.workspaces;
drop policy if exists "workspaces_insert_authenticated" on public.workspaces;
drop policy if exists "workspaces_update_member" on public.workspaces;
drop policy if exists "workspaces_delete_owner" on public.workspaces;

create policy "workspaces_select_member"
  on public.workspaces for select
  to authenticated
  using (public.user_has_workspace_access(id));

create policy "workspaces_update_member"
  on public.workspaces for update
  to authenticated
  using (public.user_has_workspace_access(id))
  with check (public.user_has_workspace_access(id));

create policy "workspaces_delete_owner_shared"
  on public.workspaces for delete
  to authenticated
  using (public.user_is_workspace_owner(id) and tipo = 'SHARED');

-- WORKSPACE_MEMBERS (cierra auto-inserción arbitraria)
drop policy if exists "workspace_members_select" on public.workspace_members;
drop policy if exists "workspace_members_insert_self_or_owner" on public.workspace_members;
drop policy if exists "workspace_members_insert_owner_only" on public.workspace_members;
drop policy if exists "workspace_members_update" on public.workspace_members;
drop policy if exists "workspace_members_delete_owner" on public.workspace_members;

create policy "workspace_members_select"
  on public.workspace_members for select
  to authenticated
  using (public.user_has_workspace_access(workspace_id));

create policy "workspace_members_insert_owner_only"
  on public.workspace_members for insert
  to authenticated
  with check (public.user_is_workspace_owner(workspace_id));

create policy "workspace_members_update"
  on public.workspace_members for update
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

create policy "workspace_members_delete_owner_or_self"
  on public.workspace_members for delete
  to authenticated
  using (public.user_is_workspace_owner(workspace_id) or user_id = (select auth.uid()));

-- CATEGORIES
drop policy if exists "categories_select_global_or_member" on public.categories;
drop policy if exists "categories_insert_member" on public.categories;
drop policy if exists "categories_update_member" on public.categories;
drop policy if exists "categories_delete_member" on public.categories;

create policy "categories_select_global_or_member"
  on public.categories for select
  to authenticated
  using (workspace_id is null or public.user_has_workspace_access(workspace_id));

create policy "categories_insert_member"
  on public.categories for insert
  to authenticated
  with check (workspace_id is not null and public.user_has_workspace_access(workspace_id));

create policy "categories_update_member"
  on public.categories for update
  to authenticated
  using (workspace_id is not null and public.user_has_workspace_access(workspace_id))
  with check (workspace_id is not null and public.user_has_workspace_access(workspace_id));

create policy "categories_delete_member"
  on public.categories for delete
  to authenticated
  using (workspace_id is not null and public.user_has_workspace_access(workspace_id));

-- TRANSACTIONS
drop policy if exists "transactions_all_member" on public.transactions;
create policy "transactions_all_member"
  on public.transactions for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- CREDIT CARDS
drop policy if exists "credit_cards_all_member" on public.credit_cards;
create policy "credit_cards_all_member"
  on public.credit_cards for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- INSTALLMENT PLANS
drop policy if exists "installment_plans_all_member" on public.installment_plans;
create policy "installment_plans_all_member"
  on public.installment_plans for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- INSTALLMENTS
drop policy if exists "installments_all_member" on public.installments;
create policy "installments_all_member"
  on public.installments for all
  to authenticated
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

-- EXCHANGE RATES
drop policy if exists "exchange_rates_select_authenticated" on public.exchange_rates;
create policy "exchange_rates_select_authenticated"
  on public.exchange_rates for select
  to authenticated
  using (true);

-- INFLATION RATES (sin DELETE directo)
drop policy if exists "inflation_rates_select_authenticated" on public.inflation_rates;
drop policy if exists "inflation_rates_upsert_authenticated" on public.inflation_rates;

create policy "inflation_rates_select_authenticated"
  on public.inflation_rates for select
  to authenticated
  using (true);

create policy "inflation_rates_insert_authenticated"
  on public.inflation_rates for insert
  to authenticated
  with check (ipc_mensual_pct > -50 and ipc_mensual_pct < 500);

create policy "inflation_rates_update_authenticated"
  on public.inflation_rates for update
  to authenticated
  using (true)
  with check (ipc_mensual_pct > -50 and ipc_mensual_pct < 500);

-- KEYWORD RULES
drop policy if exists "keyword_rules_all_member" on public.keyword_rules;
create policy "keyword_rules_all_member"
  on public.keyword_rules for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- SAVINGS GOALS
drop policy if exists "savings_goals_all_member" on public.savings_goals;
create policy "savings_goals_all_member"
  on public.savings_goals for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- RECURRING TEMPLATES
drop policy if exists "recurring_templates_all_member" on public.recurring_templates;
create policy "recurring_templates_all_member"
  on public.recurring_templates for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- CARD STATEMENT OVERRIDES
drop policy if exists "card_statement_overrides_all_member" on public.card_statement_overrides;
create policy "card_statement_overrides_all_member"
  on public.card_statement_overrides for all
  to authenticated
  using (public.user_has_workspace_access(workspace_id))
  with check (public.user_has_workspace_access(workspace_id));

-- 7. Índices faltantes en FKs para consultas rápidas bajo RLS
create index if not exists idx_transactions_created_by on public.transactions(created_by_user_id);
create index if not exists idx_transactions_paid_by on public.transactions(paid_by_user_id);
create index if not exists idx_transactions_category on public.transactions(category_id);
create index if not exists idx_transactions_linked on public.transactions(linked_transaction_id);
create index if not exists idx_credit_cards_owner on public.credit_cards(owner_user_id);
create index if not exists idx_installment_plans_paid_by on public.installment_plans(paid_by_user_id);
create index if not exists idx_installment_plans_category on public.installment_plans(category_id);
create index if not exists idx_keyword_rules_category on public.keyword_rules(category_id);
create index if not exists idx_recurring_templates_category on public.recurring_templates(category_id);
create index if not exists idx_card_statement_overrides_card on public.card_statement_overrides(card_id);
