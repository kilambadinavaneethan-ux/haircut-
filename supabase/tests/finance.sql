-- Only run inside a disposable local test database.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); h uuid; s uuid; q uuid; r uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'testowner@example.invalid','{}'),(c,'testcustomer@example.invalid','{}');
 -- Enable ₹5 online/walk-in fee inside this rolled-back test transaction to verify paid accounting & settlements.
 update public.platform_settings set online_paise=500,walkin_paise=500,fees_enabled=true,online_fee_enabled=true,walkin_fee_enabled=true where id=1;
 insert into shops(owner_id,name,address,status,opening_time,closing_time) values(a,'Fixture','Test','approved','00:00:00','23:59:59') returning id into h;
 insert into services(shop_id,name,price,avg_minutes) values(h,'Cut',150,15) returning id into s;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform register_push('ExpoPushToken[fixture]',true);
 assert (select waiting_count from queue_summary_for(array[h]))=0;
 for i in 1..21 loop
 insert into queue_entries(shop_id,service_id,is_walkin,guest_name) values(h,s,true,'Guest') returning id into q;
 update queue_entries set status='in_service' where id=q;
 if i=1 then
   begin
     update queue_entries set payment_status='paid' where id=q;
     raise exception 'Premature payment accepted';
   exception when raise_exception then
     assert sqlerrm='Payment status locked';
   end;
   begin
     update queue_entries set status='completed', payment_method='cash', payment_status='paid',
       collected_paise=final_price_paise, fee_paise=0 where id=q;
     raise exception 'Fee mutation accepted';
   exception when raise_exception then
     assert sqlerrm='Amounts locked';
   end;
 end if;
 perform complete_with_collection(q,'cash',i<=20);
 perform complete_with_collection(q,'cash',true);
 end loop;
 assert (settlement_summary(h)->>'balance_paise')::int=10000;
 assert (settlement_summary(h)->>'uncollected_paise')::int=500;
 assert (select sum(collected_paise) from queue_entries where shop_id=h)=315000;
 for i in 1..2 loop
 r:=(reserve_checkout(a,h,null,null,null,5000)->>'id')::uuid;
 update payment_orders set provider_link='plink_'||i where id=r;
 perform capture_checkout(r,'plink_'||i,'pay_'||i,5000,0);
 assert (settlement_summary(h)->>'balance_paise')::int=10000-i*5000;
 end loop;
 r:=(reserve_checkout(c,h,s,null,500,null)->>'id')::uuid;
 update payment_orders set provider_link='plink_online' where id=r;
 update services set price=0 where id=s;
 update platform_settings set online_paise=1000,walkin_paise=1000;
 assert capture_checkout(r,'plink_online','pay_online',500,0)='paid';
 assert capture_checkout(r,'plink_online','pay_online',500,0)='paid';
 select queue_id into strict q from payment_orders where id=r;
 assert (select final_price_paise=15000 and fee_paise=500 from queue_entries where id=q);
 update queue_entries set status='cancelled' where id=q;
 assert (select status='refund_pending' from payment_orders where id=r);
 perform record_refund(r,'rfnd_test',true);
 perform record_refund(r,'rfnd_test',true);
 assert (select count(*) from financial_ledger where order_id=r)=2;
 insert into queue_entries(shop_id,service_id,is_walkin,guest_name) values(h,s,true,'Guest') returning id into q;
 assert (select final_price_paise=0 and fee_paise=1000 from queue_entries where id=q);
 update queue_entries set status='cancelled' where id=q;
 assert (settlement_summary(h)->>'balance_paise')::int=0;
 r:=(reserve_checkout(c,h,s,null,1000,null)->>'id')::uuid;
 update payment_orders set provider_link='plink_closed' where id=r;
 update shops set is_queue_paused=true where id=h;
 assert capture_checkout(r,'plink_closed','pay_closed',1000,0)='refund_pending';
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform register_push('ExpoPushToken[fixture]',true);
 insert into notifications(user_id,title,message,metadata) values(c,'QuickCut','Synthetic',jsonb_build_object('event_key',c::text));
 assert (select count(*) from claim_push())=1;
 assert (select count(*) from claim_push())=0;
 perform set_config('request.jwt.claim.sub',a::text,true);
 execute 'set local role authenticated';
 assert not exists(select from payment_orders where customer_id=c);
 assert (select count(*) from financial_ledger where shop_id=h)>0;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',c::text,true);
 execute 'set local role authenticated';
 assert exists(select from payment_orders where customer_id=c);
 assert not exists(select from financial_ledger where shop_id=h);
 execute 'reset role';
 perform request_my_account_deletion();
 perform set_config('request.jwt.claim.sub',a::text,true);
 -- Bootstrap the first synthetic administrator in this rolled-back test only.
 alter table profiles disable trigger trg_prevent_profile_role_escalation;
 update profiles set role='admin', admin_scope='super_admin' where id=a;
 alter table profiles enable trigger trg_prevent_profile_role_escalation;
 perform raise_settlement_dispute(h,'Duplicate collection');
 perform resolve_dispute((select id from settlement_disputes where shop_id=h),'resolved',(select id from financial_ledger where shop_id=h and kind='walkin' limit 1));
 assert (settlement_summary(h)->>'balance_paise')::int=-500;
 perform admin_set_account_state(c,'active','Restore after review');
 assert (select account_state='active' from profiles where id=c);
 perform admin_set_account_state(c,'suspended','Suspension test');
 perform set_config('request.jwt.claim.sub',c::text,true);
 assert not account_active();
 assert exists(select from shops where id=h);
 assert (select count(*) from queue_entries where shop_id=h)=23;
 assert not has_function_privilege('authenticated','capture_checkout(uuid,text,text,integer,integer)','execute');
 assert not has_table_privilege('authenticated','financial_ledger','insert');
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.barbers(shop_id,user_id,name,is_active) values(h,a,'Chair 1',true);
 insert into public.queue_entries(shop_id,service_id,is_walkin,guest_name) values(h,s,true,'Called Guest') returning id into q;
 perform public.call_queue_entry(q,null);
 assert (select status::text='called' from public.queue_entries where id=q);
 assert ((public.verify_qr_checkin(q,(select qr_code_token::text from public.queue_entries where id=q)))->>'success')::boolean;
 assert (public.get_estimated_wait_time(q)->>'status')='called';
 perform public.skip_queue_entry(q);
 assert (select status::text='skipped' from public.queue_entries where id=q);
 perform public.recall_skipped_entry(q);
 assert (select status::text='waiting' from public.queue_entries where id=q);
 perform public.start_service_atomic(q,null);
 perform public.complete_with_collection(q,'upi',true);
 assert (public.set_account_policy(45)->>'recovery_days')::int=45;
 assert (public.admin_settlement_overview()->>'total_collected_paise')::int=11000;
 assert jsonb_array_length(public.admin_list_reported_reviews())=0;
 perform public.set_feature_flag('special_offers',false);
 assert not (select enabled from public.feature_flags where key='special_offers');
 insert into public.shop_holidays(shop_id,holiday_date,reason) values(h,'2027-01-14','Pongal');
 insert into public.staff_salary_records(shop_id,user_id,staff_name,amount_paise,pay_month,status) values(h,a,'Chair 1',1500000,'2026-12','paid');

 -- Closed operating-hours test (shop opens 5 mins ahead in Asia/Kolkata for 1 min window -> closed right now)
 assert not public.is_shop_currently_open(
   ((timezone('Asia/Kolkata', now()) + interval '10 minutes')::time),
   ((timezone('Asia/Kolkata', now()) + interval '20 minutes')::time),
   'Asia/Kolkata'
 );
 -- Zero-fee join must fail when fees_enabled is true and succeed when fees_enabled is false
 insert into auth.users(id,email,raw_user_meta_data) values('00000000-0000-0000-0000-000000000099','testcustomer2@example.invalid','{}');
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',true);
 begin
   perform public.join_zero_fee_queue(h, s, null);
   raise exception 'Expected Verified checkout required';
 exception when others then
   assert sqlerrm = 'Verified checkout required';
 end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.set_platform_operational_settings(500, 500, 'weekly', false, false, '1.0.0', 7);
 update public.shops set is_queue_paused = false where id = h;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',true);
 assert ((public.join_zero_fee_queue(h, s, null))->>'test_mode')::boolean;

 -- Verify backend-readiness guard on set_payment_fee_settings & zero-fee walk-in settlement
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin
   perform public.set_payment_fee_settings(true, false, 500, 0, 'weekly', false);
   raise exception 'Expected Payment backend not configured';
 exception when others then
   assert sqlerrm like 'Payment backend not configured%';
 end;
 perform public.set_payment_fee_settings(true, false, 500, 0, 'weekly', true);
 assert ((public.get_fee_policy())->>'online_paise')::int = 500;
 assert ((public.get_fee_policy())->>'walkin_paise')::int = 0;
 assert jsonb_array_length(public.get_fee_settings_history()) >= 1;
 perform public.set_payment_fee_settings(false, false, 0, 0, 'weekly', false);
 insert into public.queue_entries(shop_id,service_id,is_walkin,guest_name) values(h,s,true,'Free Walkin') returning id into q;
 update public.queue_entries set status='in_service' where id=q;
 perform public.complete_with_collection(q,'cash',false);
 assert (select fee_paise=0 from public.queue_entries where id=q);
 assert (settlement_summary(h)->>'balance_paise')::int=500;
end $$;
rollback;
