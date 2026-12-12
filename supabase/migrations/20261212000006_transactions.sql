-- Keep deployed transactions intact. Null means the historical amount is unknown.
alter table public.queue_entries
 add original_price_paise integer check(original_price_paise>=0),
 add discount_paise integer check(discount_paise>=0 and discount_paise<=original_price_paise),
 add final_price_paise integer generated always as (original_price_paise-discount_paise) stored,
 add collected_paise integer check(collected_paise between 0 and original_price_paise-discount_paise),
 add outstanding_paise integer generated always as (original_price_paise-discount_paise-collected_paise) stored,
 add refund_paise integer check(refund_paise between 0 and collected_paise),
 add payment_method text check(payment_method in ('cash','upi')),
 add payment_status text check(payment_status in ('paid','unpaid','refunded')),
 add service_started_at timestamptz,
 add fee_paise integer check(fee_paise>=0),
 add fee_collected boolean not null default false;

alter table public.shops add queue_capacity integer check(queue_capacity>0);
alter table public.platform_settings
 add online_paise integer not null default 500 check(online_paise between 0 and 100000),
 add walkin_paise integer not null default 500 check(walkin_paise between 0 and 100000),
 add frequency text not null default 'weekly' check(frequency in ('daily','weekly','monthly'));
update public.platform_settings set commission_value=0;
alter table public.platform_settings add constraint commission_retired check(commission_value=0);
revoke execute on function public.generate_monthly_fee_record,public.process_fee_payment,public.adjust_fee_record,public.complete_service_atomic from public,anon,authenticated;
revoke insert,update,delete on fee_records from public,anon,authenticated;
revoke execute on function public.generate_fee_statements from public,authenticated,anon;
revoke execute on function public.update_platform_settings from public,authenticated,anon;
drop policy "platform_settings_select_policy" on public.platform_settings;
revoke select on public.platform_settings from anon,authenticated;
create function public.get_fee_policy() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('online_paise',online_paise,'walkin_paise',walkin_paise,'frequency',frequency) from platform_settings where id=1
$$;
create function public.set_fee_policy(p_online_paise integer,p_walkin_paise integer,p_frequency text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.is_admin() is not true then raise exception 'Admin required'; end if;
 update platform_settings set online_paise=p_online_paise,walkin_paise=p_walkin_paise,frequency=p_frequency,updated_by=auth.uid(),updated_at=now() where id=1;
 insert into audit_logs(user_id,action,entity_type,entity_id,payload) values(auth.uid(),'FEE_POLICY_CHANGED','platform_settings','1',get_fee_policy());
 return get_fee_policy();
end $$;

create table public.payment_orders(
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references profiles,
 shop_id uuid not null references shops, service_id uuid references services, barber_id uuid references barbers,
 price_paise integer, amount_paise integer not null check(amount_paise>0),
 status text not null default 'pending' check(status in ('pending','expired','paid','refund_pending','refunding','refunded')),
 last_checked timestamptz, provider_link text unique, checkout_url text, payment_id text unique, refund_id text unique, gateway_paise integer,
 queue_id uuid unique references queue_entries, created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '20 minutes'
);
create unique index pending_checkout on payment_orders(customer_id) where status='pending';
create index order_history on payment_orders(customer_id,created_at desc);
create table public.financial_ledger(
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references shops,
 queue_id uuid references queue_entries, order_id uuid references payment_orders,
 kind text not null check(kind in ('walkin','settlement','online','refund','reversal')),
 amount_paise integer not null check(amount_paise<>0), created_at timestamptz not null default now(),
 unique(queue_id,kind),unique(order_id,kind)
);
create index ledger_history on financial_ledger(shop_id,created_at desc);
create table public.settlement_disputes(id uuid primary key default gen_random_uuid(),shop_id uuid not null references shops, reason text not null check(length(trim(reason)) between 3 and 1000),status text not null default 'open' check(status in ('open','resolved','rejected')),created_at timestamptz not null default now());
create table public.shop_expenses(id uuid primary key default gen_random_uuid(),shop_id uuid not null references shops,category text not null check(length(trim(category)) between 1 and 100),amount_paise integer not null check(amount_paise>0), created_at timestamptz not null default now());
create index expense_history on shop_expenses(shop_id,created_at desc);
create table public.shop_reviews(queue_id uuid primary key references queue_entries,shop_id uuid not null references shops,customer_id uuid not null default auth.uid() references profiles,rating integer not null check(rating between 1 and 5),comment text check(length(comment)<=1000),created_at timestamptz not null default now());
create index review_history on shop_reviews(shop_id,created_at desc);
do $$ declare t text; begin
 foreach t in array array['payment_orders','financial_ledger','settlement_disputes','shop_expenses','shop_reviews'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy active_only on public.%I as restrictive to authenticated using ((select public.account_active()))',t);
 end loop;
end $$;
create policy own_orders on payment_orders for select using(customer_id=auth.uid() or is_admin());
create policy shop_ledger on financial_ledger for select using(is_shop_owner(shop_id) or is_admin());
create policy dispute_read on settlement_disputes for select using(is_shop_owner(shop_id) or is_admin());
create policy expense_access on shop_expenses for all using(is_shop_owner(shop_id)) with check(is_shop_owner(shop_id));
grant insert(shop_id,category,amount_paise) on shop_expenses to authenticated;
grant insert(queue_id,shop_id,customer_id,rating,comment) on shop_reviews to authenticated;
create policy review_read on shop_reviews for select to authenticated using(customer_id=auth.uid() or is_admin());
create policy review_insert on shop_reviews for insert with check(customer_id=auth.uid() and exists(select from queue_entries q where q.id=shop_reviews.queue_id and q.shop_id=shop_reviews.shop_id and q.customer_id=auth.uid() and q.status='completed'));

-- All joins pass through existing server numbering and validation triggers.
revoke insert,delete,update on queue_entries from public,anon,authenticated;
grant update(status) on queue_entries to authenticated;
create policy require_service_rpc on public.queue_entries as restrictive for update to authenticated using (status in ('waiting','in_service')) with check (status in ('cancelled','no_show'));
create function public.guard_transaction() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare cap integer; o payment_orders; price integer;
begin
 if tg_op='INSERT' then
 select queue_capacity into cap from shops where id=new.shop_id for update;
 if cap is not null and (select count(*) from queue_entries where shop_id=new.shop_id and status in ('waiting','in_service'))>=cap then raise exception 'Queue full'; end if;
 select round(s.price*100)::integer into strict price from services s where s.id=new.service_id and s.shop_id=new.shop_id and s.is_active;
 new.original_price_paise:=price;
 new.discount_paise:=0; new.refund_paise:=0; new.collected_paise:=0; new.payment_status:='unpaid';
 new.service_started_at:=null; new.created_at:=now();
 select case when new.is_walkin then walkin_paise else online_paise end into strict new.fee_paise from platform_settings where id=1;
 if not new.is_walkin then
 select * into o from payment_orders where payment_id is not null and status='paid' and queue_id is null and customer_id=new.customer_id and shop_id=new.shop_id and service_id=new.service_id and barber_id is not distinct from new.barber_id for update;
 if found then
 new.original_price_paise:=o.price_paise; new.fee_paise:=o.amount_paise; new.fee_collected:=true;
 elsif new.fee_paise<>0 then raise exception 'Verified checkout required'; end if;
 end if;
 else
 if old.status in ('completed','cancelled','no_show') and new.status<>old.status then raise exception 'Ticket already closed'; end if;
 if old.status='in_service' and (new.status='waiting' or new.barber_id is distinct from old.barber_id) then raise exception 'Invalid service transition'; end if;
 if new.status='in_service' and old.status='waiting' then
 perform 1 from shops where id=new.shop_id for update;
 if new.barber_id is null then
 select b.id into new.barber_id from barbers b where b.shop_id=new.shop_id and b.is_active and not exists(select from queue_entries q where q.barber_id=b.id and q.status='in_service') order by b.id limit 1 for update;
 if new.barber_id is null and (exists(select from barbers where shop_id=new.shop_id) or exists(select from queue_entries where shop_id=new.shop_id and status='in_service')) then raise exception 'No free chair'; end if;
 end if;
 if new.barber_id is not null then
 perform 1 from barbers where id=new.barber_id and shop_id=new.shop_id and is_active for update;
 if not found or exists(select from queue_entries where barber_id=new.barber_id and status='in_service' and id<>new.id) then raise exception 'Chair unavailable'; end if;
 end if;
 new.service_started_at:=now(); new.called_at:=now();
 end if;
 if new.status='completed' and old.status<>'completed' then new.completed_at:=now(); end if;
 end if;
 return new;
end $$;
create trigger zz_transaction before insert or update on queue_entries for each row execute function guard_transaction();

create function public.complete_with_collection(p_entry_id uuid,p_method text,p_fee_collected boolean) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q queue_entries;
begin
 select * into strict q from queue_entries where id=p_entry_id for update;
 if (is_shop_owner(q.shop_id) or is_shop_staff(q.shop_id)) is not true then raise exception 'Shop access required'; end if;
 if q.status='completed' then return jsonb_build_object('already_completed',true); end if;
 if q.status<>'in_service' or p_method is null or p_method not in ('cash','upi','unpaid') or (p_fee_collected and (p_method='unpaid' or not q.is_walkin)) then raise exception 'Invalid collection'; end if;
 update queue_entries set status='completed',payment_method=nullif(p_method,'unpaid'),
 payment_status=case when p_method='unpaid' or final_price_paise is null then 'unpaid' else 'paid' end,
 collected_paise=case when p_method='unpaid' then 0 else final_price_paise end,
 fee_collected=case when is_walkin then p_fee_collected else fee_collected end where id=q.id;
 if q.is_walkin and p_fee_collected and q.fee_paise>0 then
 insert into financial_ledger(shop_id,queue_id,kind,amount_paise) values(q.shop_id,q.id,'walkin',q.fee_paise);
 end if;
 return jsonb_build_object('success',true,'entry_id',q.id);
end $$;

CREATE OR REPLACE FUNCTION public.get_shop_queue_entries(
    p_shop_id UUID,
    p_statuses TEXT[] DEFAULT NULL,
    p_since TIMESTAMPTZ DEFAULT NULL,
    p_order_desc BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_is_admin BOOLEAN;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    v_is_admin := public.is_admin();

    IF p_shop_id IS NULL OR NOT (
        v_is_admin
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can view shop queue entries.';
    END IF;

    SELECT COALESCE(
        jsonb_agg(row_data.payload ORDER BY row_data.sort_desc_ts DESC, row_data.sort_asc_num ASC, row_data.sort_asc_ts ASC),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            CASE WHEN p_order_desc THEN COALESCE(qe.completed_at, qe.created_at) ELSE NULL::timestamptz END AS sort_desc_ts,
            CASE WHEN NOT p_order_desc THEN qe.queue_number ELSE 0 END AS sort_asc_num,
            CASE WHEN NOT p_order_desc THEN qe.created_at ELSE NULL::timestamptz END AS sort_asc_ts,
            jsonb_build_object(
                'id', qe.id,
                'shop_id', qe.shop_id,
                'customer_id', qe.customer_id,
                'barber_id', qe.barber_id,
                'service_id', qe.service_id,
                'guest_name', CASE
                    WHEN c.id IS NOT NULL AND c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                    ELSE qe.guest_name
                END,
                'guest_phone', CASE
                    WHEN c.id IS NOT NULL AND c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                    ELSE qe.guest_phone
                END,
                'queue_number', qe.queue_number,
                'status', qe.status,
                'qr_code_token', qe.qr_code_token,
                'checked_in_at', qe.checked_in_at,
                'original_price_paise', qe.original_price_paise,
                'discount_paise', qe.discount_paise,
                'final_price_paise', qe.final_price_paise,
                'collected_paise', qe.collected_paise,
                'outstanding_paise', qe.outstanding_paise,
                'refund_paise', qe.refund_paise,
                'payment_method', qe.payment_method,
                'payment_status', qe.payment_status,
                'service_started_at', qe.service_started_at,
                'fee_paise', qe.fee_paise,
                'fee_collected', qe.fee_collected,
                'called_at', qe.called_at,
                'completed_at', qe.completed_at,
                'is_walkin', qe.is_walkin,
                'is_billable', qe.is_billable,
                'platform_fee_inr', qe.platform_fee_inr,
                'queue_date', qe.queue_date,
                'created_at', qe.created_at,
                'updated_at', qe.updated_at,
                'service', CASE WHEN s.id IS NULL THEN NULL ELSE to_jsonb(s) END,
                'barber', CASE WHEN b.id IS NULL THEN NULL ELSE to_jsonb(b) END,
                'customer', CASE
                    WHEN c.id IS NULL THEN NULL
                    ELSE jsonb_build_object(
                        'id', c.id,
                        'role', c.role,
                        'full_name', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                            ELSE c.full_name
                        END,
                        'phone', CASE
                            WHEN c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.phone
                        END,
                        'avatar_url', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.avatar_url
                        END,
                        'customer_code', c.customer_code,
                        'hide_name_from_shop', c.hide_name_from_shop,
                        'hide_phone_from_shop', c.hide_phone_from_shop,
                        'created_at', c.created_at,
                        'updated_at', c.updated_at
                    )
                END
            ) AS payload
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON s.id = qe.service_id
        LEFT JOIN public.barbers b ON b.id = qe.barber_id
        LEFT JOIN public.profiles c ON c.id = qe.customer_id
        WHERE qe.shop_id = p_shop_id
          AND (p_statuses IS NULL OR qe.status::text = ANY(p_statuses))
          AND (
              p_since IS NULL
              OR qe.completed_at >= p_since
              OR (qe.completed_at IS NULL AND qe.created_at >= p_since)
          )
    ) row_data;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
