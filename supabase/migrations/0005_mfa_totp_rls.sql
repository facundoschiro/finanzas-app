-- ============================================================================
-- Finanzas Personales & Pareja — Migración V5
-- Exigir AAL2 (2FA TOTP) por RLS restrictivo y RPCs solo cuando el usuario
-- tenga un factor MFA verificado.
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.user_satisfies_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and (
      coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1
        from auth.mfa_factors mf
        where mf.user_id = (select auth.uid())
          and mf.status = 'verified'
      )
    );
$$;

revoke all on function private.user_satisfies_mfa() from public, anon;
grant execute on function private.user_satisfies_mfa() to authenticated;

-- Políticas RLS restrictivas (si el usuario activó 2FA, bloquea hasta completar AAL2)
drop policy if exists "profiles_require_mfa_if_enrolled" on public.profiles;
create policy "profiles_require_mfa_if_enrolled"
  on public.profiles
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "workspaces_require_mfa_if_enrolled" on public.workspaces;
create policy "workspaces_require_mfa_if_enrolled"
  on public.workspaces
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "workspace_members_require_mfa_if_enrolled" on public.workspace_members;
create policy "workspace_members_require_mfa_if_enrolled"
  on public.workspace_members
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "categories_require_mfa_if_enrolled" on public.categories;
create policy "categories_require_mfa_if_enrolled"
  on public.categories
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "transactions_require_mfa_if_enrolled" on public.transactions;
create policy "transactions_require_mfa_if_enrolled"
  on public.transactions
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "credit_cards_require_mfa_if_enrolled" on public.credit_cards;
create policy "credit_cards_require_mfa_if_enrolled"
  on public.credit_cards
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "installment_plans_require_mfa_if_enrolled" on public.installment_plans;
create policy "installment_plans_require_mfa_if_enrolled"
  on public.installment_plans
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "installments_require_mfa_if_enrolled" on public.installments;
create policy "installments_require_mfa_if_enrolled"
  on public.installments
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "keyword_rules_require_mfa_if_enrolled" on public.keyword_rules;
create policy "keyword_rules_require_mfa_if_enrolled"
  on public.keyword_rules
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "savings_goals_require_mfa_if_enrolled" on public.savings_goals;
create policy "savings_goals_require_mfa_if_enrolled"
  on public.savings_goals
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "recurring_templates_require_mfa_if_enrolled" on public.recurring_templates;
create policy "recurring_templates_require_mfa_if_enrolled"
  on public.recurring_templates
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "card_statement_overrides_require_mfa_if_enrolled" on public.card_statement_overrides;
create policy "card_statement_overrides_require_mfa_if_enrolled"
  on public.card_statement_overrides
  as restrictive
  for all
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "inflation_rates_insert_require_mfa_if_enrolled" on public.inflation_rates;
create policy "inflation_rates_insert_require_mfa_if_enrolled"
  on public.inflation_rates
  as restrictive
  for insert
  to authenticated
  with check ((select private.user_satisfies_mfa()));

drop policy if exists "inflation_rates_update_require_mfa_if_enrolled" on public.inflation_rates;
create policy "inflation_rates_update_require_mfa_if_enrolled"
  on public.inflation_rates
  as restrictive
  for update
  to authenticated
  using ((select private.user_satisfies_mfa()))
  with check ((select private.user_satisfies_mfa()));

-- Guard de 2FA en RPCs SECURITY DEFINER invocables por clientes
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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

  if not private.user_satisfies_mfa() then
    raise exception 'Se requiere verificación en dos pasos (2FA)';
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
