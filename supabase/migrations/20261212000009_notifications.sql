create table device_push_tokens(
 token text primary key check(token ~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]+\]$'),
 user_id uuid not null references profiles, updated_at timestamptz not null default now()
);
create index user_devices on device_push_tokens(user_id);
create table notification_logs(
 id uuid primary key default gen_random_uuid(),notification_id uuid not null references notifications on delete cascade,
 token text not null references device_push_tokens on delete cascade,
 ticket text,attempts int not null default 0,retry_at timestamptz default now(),unique(notification_id,token)
);
create index due_delivery on notification_logs(retry_at) where retry_at is not null;
alter table device_push_tokens enable row level security;
alter table notification_logs enable row level security;
revoke all on device_push_tokens,notification_logs from public,anon,authenticated;
grant select,delete on device_push_tokens to service_role;
grant select,update on notification_logs to service_role;

create function register_push(device text,enabled boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not account_active() then raise exception 'Sign in required'; end if;
 if enabled then
 insert into device_push_tokens(token,user_id) values(device,auth.uid()) on conflict(token) do update set user_id=auth.uid(),updated_at=now();
 else
 delete from device_push_tokens where user_id=auth.uid() and token=device;
 end if;
end $$;

create function enqueue_delivery() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.metadata ? 'event_key' then
 insert into notification_logs(notification_id,token) select new.id,token from device_push_tokens where user_id=new.user_id on conflict do nothing;
 end if;
 return new;
end $$;
create trigger push_event after insert on notifications for each row execute function enqueue_delivery();

create function claim_push() returns table(id uuid,token text,ticket text,attempts integer) language sql security definer set search_path=public,pg_temp as $$
 with due as (
 select l.id from notification_logs l join notifications n on n.id=l.notification_id
 join device_push_tokens d on d.token=l.token and d.user_id=n.user_id join profiles p on p.id=n.user_id
 where p.account_state='active' and l.retry_at<=now() and l.attempts<8 and n.created_at>now()-interval '24 hours'
 order by l.retry_at limit 10 for update of l skip locked
 )
 update notification_logs l set retry_at=now()+interval '2 minutes',attempts=l.attempts+1 from due where due.id=l.id
 returning l.id,l.token,l.ticket,l.attempts
$$;
revoke all on function register_push,claim_push,enqueue_delivery from public,anon,authenticated;
grant execute on function register_push to authenticated;
grant execute on function claim_push to service_role;
notify pgrst,'reload schema';
