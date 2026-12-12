-- Recoverable account actions. No shop, profile, payment or queue deletion.
alter table public.profiles add column account_state text not null default 'active'
  check (account_state in ('active','suspended','deactivated','deletion_requested')),
  add column recovery_until timestamptz,
  add column access_revoked_at timestamptz;

create table public.account_policy (
  singleton boolean primary key default true check (singleton),
  recovery_days int not null default 30 check (recovery_days between 1 and 365)
);
insert into public.account_policy default values;
alter table public.account_policy enable row level security;
revoke all on public.account_policy from anon, authenticated;

create function public.account_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.profiles p where p.id = auth.uid() and p.account_state = 'active'
    and (p.access_revoked_at is null or
      coalesce((auth.jwt()->>'iat')::bigint,0) > extract(epoch from p.access_revoked_at))
  );
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.account_active() and exists (
    select from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Block bearer tokens before invoking existing SECURITY DEFINER functions.
create function public.require_active_account() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.account_active() then
    raise exception 'Account access restricted' using errcode='42501';
  end if;
end;
$$;
do $$
begin
  if exists (select from pg_roles where rolname = 'authenticator') then
    if exists (
      select from pg_db_role_setting s, unnest(s.setconfig) setting
      where setrole = 'authenticator'::regrole
        and setdatabase in (0,(select oid from pg_database where datname=current_database()))
        and setting like 'pgrst.db_pre_request=%' and setting <> 'pgrst.db_pre_request='
    ) then
      raise exception 'Chain public.require_active_account() into the existing PostgREST hook before applying this migration';
    end if;
    execute format('alter role authenticator in database %I set pgrst.db_pre_request = %L',
      current_database(),'public.require_active_account');
  end if;
end;
$$;
grant execute on function public.require_active_account(), public.account_active() to authenticated, anon, service_role;

-- Realtime and Storage do not run PostgREST pre-request hooks.
do $$
declare r record;
begin
  for r in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relrowsecurity and c.relkind in ('r','p') and
      (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
  loop
    execute format('create policy qc_active_access on %I.%I as restrictive for all to authenticated
      using ((select public.account_active())) with check ((select public.account_active()))',r.nspname,r.relname);
  end loop;
end;
$$;

-- Invoker security is intentional. Clients cannot edit lifecycle fields even on their own profile.
create function public.guard_profile_lifecycle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.account_state <> 'active' or new.recovery_until is not null or new.access_revoked_at is not null then
      raise exception 'Invalid initial access state';
    end if;
    return new;
  end if;
  if tg_op='DELETE' then
    if current_user in ('anon','authenticated') then raise exception 'Use a deletion request'; end if;
  elsif current_user in ('anon','authenticated') and
      (new.account_state, new.recovery_until, new.access_revoked_at) is distinct from
      (old.account_state, old.recovery_until, old.access_revoked_at) then
    raise exception 'Account state requires an administrative operation';
  end if;
  if old.role='admin' and old.account_state='active' and
     (tg_op='DELETE' or new.role <> 'admin' or new.account_state <> 'active') then
    perform pg_advisory_xact_lock(19870221);
    if old.id=auth.uid() or not exists (
      select from public.profiles where role='admin' and account_state='active' and id<>old.id
    ) then raise exception 'Cannot remove yourself or the last active administrator'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger guard_profile_lifecycle before insert or update or delete on public.profiles
for each row execute function public.guard_profile_lifecycle();

create function public.admin_account_preview(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required'; end if;
  return (select jsonb_build_object(
    'state',p.account_state,'recovery_until',p.recovery_until,
    'days',(select recovery_days from public.account_policy),
    'shops',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.shops where owner_id=p.id),'[]'),
    'tickets',(select count(*) from public.queue_entries q where q.customer_id=p.id
      or q.shop_id in (select id from public.shops where owner_id=p.id)),
    'staff_links',(select count(*) from public.shop_staff where user_id=p.id)
  ) from public.profiles p where p.id=p_user_id);
end;
$$;

create function public.admin_set_account_state(p_user_id uuid,p_state text,p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  prior public.profiles%rowtype;
  deadline timestamptz;
  caller uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(19870221);
  if caller is null or not public.account_active() then raise exception 'Sign in required'; end if;
  select * into strict prior from public.profiles where id=p_user_id for update;
  if caller=p_user_id then
    if p_state is distinct from 'deletion_requested' or prior.role='admin' then
      raise exception 'Self action forbidden';
    end if;
  elsif not public.is_admin() then raise exception 'Administrator required'; end if;
  if prior.account_state=p_state then return jsonb_build_object('success',true,'state',p_state); end if;
  if prior.account_state='deletion_requested' and
    (p_state <> 'active' or prior.recovery_until <= now()) then
    raise exception 'Deletion request requires recovery within the configured period or manual review';
  end if;
  if p_state='deletion_requested' then
    select now()+make_interval(days=>recovery_days) into strict deadline from public.account_policy;
  end if;

  -- Avoid lifting another provider or administrative ban on restoration.
  perform 1 from auth.users where id=p_user_id and
    (banned_until is null or banned_until <= now() or
      (prior.account_state <> 'active' and banned_until='9999-12-31 00:00:00+00'::timestamptz)) for update;
  if not found then raise exception 'Missing login or independent ban requires review'; end if;
  update auth.users set banned_until=case when p_state<>'active' then '9999-12-31 00:00:00+00'::timestamptz end
    where id=p_user_id;
  if p_state<>'active' then delete from auth.sessions where user_id=p_user_id; end if;
  update public.profiles set account_state=p_state,recovery_until=deadline,
    access_revoked_at=clock_timestamp() where id=p_user_id;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,payload)
    values(caller,'ACCOUNT_STATE_CHANGED','profiles',p_user_id::text,
      jsonb_build_object('previous',prior.account_state,'state',p_state,
        'reason',left(trim(p_reason),300),'recovery_until',deadline));
  return jsonb_build_object('success',true,'state',p_state,'recovery_until',deadline);
end;
$$;

create or replace function public.admin_delete_user_account(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required'; end if;
  return public.admin_set_account_state(p_user_id,'deletion_requested','Administrative deletion request');
end;
$$;
create function public.request_my_account_deletion() returns jsonb
language sql security definer set search_path = '' as $$
  select public.admin_set_account_state(auth.uid(),'deletion_requested','User request');
$$;

create function public.admin_transfer_shop(p_shop_id uuid,p_from uuid,p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(19870221);
  if not public.is_admin() or p_from=p_to then raise exception 'Invalid ownership transfer'; end if;
  perform 1 from public.profiles where id=p_to and role='owner' and account_state='active' for update;
  if not found then raise exception 'Choose an active owner'; end if;
  update public.shops set owner_id=p_to where id=p_shop_id and owner_id=p_from;
  if not found then raise exception 'Shop ownership changed. Reload the account.'; end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,payload)
    values(auth.uid(),'OWNERSHIP_TRANSFERRED','shops',p_shop_id::text,
      jsonb_build_object('from',p_from,'to',p_to));
end;
$$;

revoke all on function public.admin_account_preview(uuid),public.admin_set_account_state(uuid,text,text),
  public.request_my_account_deletion(),public.admin_transfer_shop(uuid,uuid,uuid) from public, anon;
grant execute on function public.admin_account_preview(uuid),public.admin_set_account_state(uuid,text,text),
  public.request_my_account_deletion(),public.admin_transfer_shop(uuid,uuid,uuid) to authenticated;
notify pgrst,'reload config';
notify pgrst,'reload schema';
