-- Preserve owner-disabled chairs. A barber can resume only their own recorded pause.
create table staff_breaks (
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references shops,
 user_id uuid not null references profiles,barber_id uuid not null references barbers,
 kind text not null check(kind in ('break','shift_end')), started_at timestamptz not null default now(), ended_at timestamptz
);
create unique index one_break on staff_breaks(barber_id) where ended_at is null;
alter table staff_breaks enable row level security;
revoke all on staff_breaks from public,anon,authenticated;
grant select on staff_breaks to authenticated;
create policy break_access on staff_breaks for select to authenticated using(account_active() and (user_id=auth.uid() or is_shop_owner(shop_id)));
create function set_chair_state(chair uuid,action text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare b barbers;
begin
 select * into strict b from barbers where id=chair and user_id=auth.uid() for update;
 if not account_active() or not is_shop_staff(b.shop_id) then raise exception 'Staff required'; end if;
 if action='resume' then
 update staff_breaks set ended_at=now() where barber_id=chair and user_id=auth.uid() and ended_at is null;
 if not found then raise exception 'Contact your owner to activate this chair'; end if;
 else
 if not b.is_active or exists(select from queue_entries where barber_id=chair and status='in_service') then raise exception 'Finish active service first'; end if;
 insert into staff_breaks(shop_id,user_id,barber_id,kind) values(b.shop_id,auth.uid(),chair,action);
 end if;
 update barbers set is_active=(action='resume') where id=chair;
end $$;
revoke all on function set_chair_state from public,anon;
grant execute on function set_chair_state to authenticated;

-- Existing Realtime inbox, generic copy avoids exposing service or customer details.
create unique index notification_once on notifications(user_id,(metadata->>'event_key')) where metadata ? 'event_key';
create function notify_transaction() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare msg text;
begin
 if new.customer_id is null then return new; end if;
 if tg_op='UPDATE' and old.status=new.status then return new; end if;
 msg:=case new.status::text when 'waiting' then 'Queue ticket confirmed' when 'in_service' then 'Service started'
 when 'cancelled' then 'Ticket cancelled' when 'no_show' then 'Ticket closed' when 'completed' then 'Service completed'
 when 'paid' then 'Payment received' when 'refund_pending' then 'Refund requested' when 'refunded' then 'Refund processed' end;
 if msg is not null then
 insert into notifications(user_id,title,message,type,metadata) values(new.customer_id,'QuickCut',msg,'queue_update',
 jsonb_build_object('event_key',new.id::text||':'||new.status::text,'screen',case when tg_table_name='payment_orders' then 'history' else 'queue' end)) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger queue_notice after insert or update of status on queue_entries for each row execute function notify_transaction();
create trigger payment_notice after update of status on payment_orders for each row execute function notify_transaction();
revoke all on function notify_transaction from public,anon,authenticated;
notify pgrst,'reload schema';

create index approved_location on shops(latitude,longitude) where status='approved';
create function queue_summary_for(ids uuid[]) returns table(shop_id uuid,waiting_count bigint,estimated_wait_minutes bigint)
language sql stable security definer set search_path=public,pg_temp as $$
 select h.id,count(q.id) filter(where q.status='waiting'),
 case when b.total>0 and b.available=0 then -1 else ceil(coalesce(sum(
 case when q.status='in_service' then greatest(0,s.avg_minutes-extract(epoch from now()-coalesce(q.service_started_at,q.called_at,now()))/60)
 else s.avg_minutes end),0)::numeric/greatest(1,b.available))::bigint end
 from shops h
 cross join lateral (select count(*) total,count(*) filter(where is_active) available from barbers where shop_id=h.id)b
 left join queue_entries q on q.shop_id=h.id and q.status in ('waiting','in_service')
 left join services s on s.id=q.service_id
 where h.id=any(ids[1:250]) and h.status='approved' and account_active()
 group by h.id,b.total,b.available
$$;
revoke all on function queue_summary_for from public,anon;
grant execute on function queue_summary_for to authenticated;
