create function public.settlement_summary(p_shop_id uuid) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare tz text; freq text; today date;
begin
 if (is_shop_owner(p_shop_id) or is_admin()) is not true then raise exception 'Shop access required'; end if;
 select coalesce(timezone,'Asia/Kolkata') into tz from shops where id=p_shop_id;
 today:=(now() at time zone tz)::date;
 select frequency into freq from platform_settings where id=1;
 return (select jsonb_build_object(
 'balance_paise',coalesce(sum(amount_paise),0),
 'collected_paise',coalesce(sum(amount_paise) filter(where kind='walkin'),0),
 'settled_paise',coalesce(-sum(amount_paise) filter(where kind='settlement'),0),
 'eligible_count',count(*) filter(where kind='walkin'),
 'today_paise',coalesce(sum(amount_paise) filter(where kind='walkin' and (created_at at time zone tz)::date=today),0),
 'uncollected_paise',(select coalesce(sum(fee_paise),0) from queue_entries where shop_id=p_shop_id and status='completed' and is_walkin and not fee_collected),
 'next_due',case freq when 'daily' then today+1 when 'weekly' then date_trunc('week',today)::date+7 else (date_trunc('month',today)+interval '1 month')::date end,
 'frequency',freq,
 'disputes',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,reason,status,created_at from settlement_disputes where shop_id=p_shop_id order by created_at desc limit 20)t),'[]'),
 'online_paise',(select coalesce(sum(amount_paise),0) from financial_ledger where shop_id=p_shop_id and kind='online'),
 'refunded_paise',(select coalesce(-sum(amount_paise),0) from financial_ledger where shop_id=p_shop_id and kind='refund'),
 'reversed_paise',coalesce(-sum(amount_paise) filter(where kind='reversal'),0),
 'entries',coalesce((select jsonb_agg(to_jsonb(e) order by created_at desc) from (select id,kind,amount_paise,created_at from financial_ledger where shop_id=p_shop_id and kind in ('walkin','settlement','reversal') order by created_at desc limit 100)e),'[]'))
 from financial_ledger where shop_id=p_shop_id and kind in ('walkin','settlement','reversal'));
end $$;

create function raise_settlement_dispute(p_shop_id uuid,p_reason text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if is_shop_owner(p_shop_id) is not true then raise exception 'Owner required'; end if;
 insert into settlement_disputes(shop_id,reason) values(p_shop_id,p_reason);
 return '{"success":true}';
end $$;

-- Service role only. Caller identity comes from the verified Auth token.
create function reserve_checkout(actor uuid,shop uuid,service uuid,barber uuid,expected integer,settlement integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o payment_orders; fee integer; price integer;
begin
 perform 1 from profiles where id=actor and account_state='active' for update;
 if not found then raise exception 'Inactive account'; end if;
 update payment_orders set status='expired' where customer_id=actor and status='pending' and expires_at<=now();
 select * into o from payment_orders where customer_id=actor and status='pending';
 if found then
 if o.shop_id=shop and o.service_id is not distinct from service and o.barber_id is not distinct from barber and o.amount_paise=coalesce(settlement,expected) then return to_jsonb(o); end if;
 raise exception 'Another checkout pending';
 end if;
 if settlement is not null then
 if service is not null or settlement<=0 or not exists(select from shops where id=shop and owner_id=actor) or settlement>(select coalesce(sum(amount_paise),0) from financial_ledger where shop_id=shop and kind in ('walkin','settlement','reversal')) then raise exception 'Invalid settlement'; end if;
 fee:=settlement;
 else
 select round(s.price*100)::integer into strict price from services s join shops h on h.id=s.shop_id where s.id=service and s.shop_id=shop and s.is_active and h.status='approved' and not h.is_queue_paused;
 if barber is not null and not exists(select from barbers where id=barber and shop_id=shop and is_active) then raise exception 'Unavailable barber'; end if;
 if exists(select from queue_entries where customer_id=actor and status in ('waiting','in_service')) then raise exception 'Already queued'; end if;
 select online_paise into strict fee from platform_settings where id=1;
 if expected is distinct from fee then raise exception 'Fee changed'; end if;
 if fee=0 then
 insert into queue_entries(shop_id,customer_id,service_id,barber_id,is_walkin,status) values(shop,actor,service,barber,false,'waiting') returning id into o.queue_id;
 return jsonb_build_object('ticket',o.queue_id);
 end if;
 end if;
 insert into payment_orders(customer_id,shop_id,service_id,barber_id,price_paise,amount_paise) values(actor,shop,service,barber,price,fee) returning * into o;
 return to_jsonb(o);
end $$;

create function capture_checkout(ref uuid,link text,payment text,amount integer,charges integer) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare o payment_orders; ticket uuid;
begin
 select * into strict o from payment_orders where id=ref for update;
 if o.provider_link is distinct from link or payment is null or o.amount_paise is distinct from amount then raise exception 'Payment mismatch'; end if;
 if o.payment_id=payment then return o.status; end if;
 if o.payment_id is not null then raise exception 'Conflicting payment'; end if;
 update payment_orders set payment_id=payment,gateway_paise=charges,status='paid' where id=ref;
 begin
 if o.expires_at<=now() or not exists(select from profiles where id=o.customer_id and account_state='active') then raise exception 'Expired'; end if;
 perform 1 from shops where id=o.shop_id for update;
 if o.service_id is null then
 if not exists(select from shops where id=o.shop_id and owner_id=o.customer_id) or amount>(select coalesce(sum(amount_paise),0) from financial_ledger where shop_id=o.shop_id and kind in ('walkin','settlement','reversal')) then raise exception 'Balance changed'; end if;
 insert into financial_ledger(shop_id,order_id,kind,amount_paise) values(o.shop_id,ref,'settlement',-amount);
 else
 insert into queue_entries(shop_id,customer_id,service_id,barber_id,is_walkin,status) values(o.shop_id,o.customer_id,o.service_id,o.barber_id,false,'waiting') returning id into ticket;
 update payment_orders set queue_id=ticket where id=ref;
 insert into financial_ledger(shop_id,queue_id,order_id,kind,amount_paise) values(o.shop_id,ticket,ref,'online',amount);
 end if;
 exception when others then
 update payment_orders set status='refund_pending' where id=ref;
 return 'refund_pending';
 end;
 return 'paid';
end $$;

create function queue_refund() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update payment_orders set status='refund_pending' where queue_id=new.id and status='paid';
 return new;
end $$;
create trigger on_cancel after update of status on queue_entries for each row when(new.status in ('cancelled','no_show')) execute function queue_refund();

create function record_refund(ref uuid,provider_ref text,processed boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare o payment_orders;
begin
 update payment_orders set refund_id=provider_ref,status=case when processed then 'refunded' else 'refunding' end where id=ref and status in ('refund_pending','refunding') returning * into o;
 if found and processed and o.queue_id is not null then
 insert into financial_ledger(shop_id,queue_id,order_id,kind,amount_paise) values(o.shop_id,o.queue_id,o.id,'refund',-o.amount_paise);
 end if;
end $$;
revoke all on function reserve_checkout,capture_checkout,record_refund,queue_refund,guard_transaction from public,anon,authenticated;
grant execute on function reserve_checkout,capture_checkout,record_refund to service_role;
grant select,update on payment_orders to service_role;
revoke update,delete,truncate on financial_ledger from service_role;
revoke all on function get_fee_policy,set_fee_policy,settlement_summary,raise_settlement_dispute,complete_with_collection from public,anon;
grant execute on function get_fee_policy,set_fee_policy,settlement_summary,raise_settlement_dispute,complete_with_collection to authenticated;
notify pgrst,'reload schema';

create function get_shop_reviews(p_shop_id uuid) returns table(rating integer,comment text,created_at timestamptz)
language sql stable security definer set search_path=public,pg_temp as $$
select r.rating,r.comment,r.created_at from shop_reviews r where r.shop_id=p_shop_id and account_active() order by r.created_at desc limit 20
$$;
revoke all on function get_shop_reviews from public,anon;
grant execute on function get_shop_reviews to authenticated;
create function public.resolve_dispute(dispute uuid,decision text,entry uuid default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare d settlement_disputes; item financial_ledger;
begin
 if is_admin() is not true or decision not in ('resolved','rejected') then raise exception 'Admin decision required'; end if;
 select * into strict d from settlement_disputes where id=dispute and status='open' for update;
 if entry is not null then
 if decision<>'resolved' then raise exception 'Cannot reverse a rejected dispute'; end if;
 perform 1 from shops where id=d.shop_id for update;
 select * into strict item from financial_ledger where id=entry and shop_id=d.shop_id and kind='walkin';
 insert into financial_ledger(shop_id,queue_id,kind,amount_paise) values(d.shop_id,item.queue_id,'reversal',-item.amount_paise);
 end if;
 update settlement_disputes set status=decision where id=dispute;
 insert into audit_logs(user_id,action,entity_type,entity_id,payload) values(auth.uid(),'SETTLEMENT_DECISION','settlement_disputes',dispute::text,jsonb_build_object('decision',decision,'entry',entry));
end $$;
revoke all on function resolve_dispute from public,anon;
grant execute on function resolve_dispute to authenticated;
