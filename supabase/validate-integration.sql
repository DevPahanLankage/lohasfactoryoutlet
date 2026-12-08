-- Executed by scripts/validate-supabase.ts with two isolated Auth users.
-- Application fixtures exist only in this transaction, never committed.
-- Sequences are nontransactional: test order allocation leaves legitimate gaps.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
select set_config('lohas.validation.user_a', '__USER_A__', true);
select set_config('lohas.validation.user_b', '__USER_B__', true);

do $$
declare
  p uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); v uuid := gen_random_uuid();
  cart_a uuid := gen_random_uuid(); cart_b uuid := gen_random_uuid();
  order_a uuid := gen_random_uuid(); order_b uuid := gen_random_uuid();
  token text := replace(gen_random_uuid()::text, '-', '');
  first_number text; second_number text;
begin
  perform set_config('lohas.validation.variant', v::text, true);
  perform set_config('lohas.validation.product', p::text, true);
  perform set_config('lohas.validation.cart_a', cart_a::text, true);
  perform set_config('lohas.validation.cart_b', cart_b::text, true);
  perform set_config('lohas.validation.order_a', order_a::text, true);
  perform set_config('lohas.validation.order_b', order_b::text, true);
  insert into public.customer_profiles(user_id, full_name) values
    (current_setting('lohas.validation.user_a')::uuid, 'Isolated validation A'),
    (current_setting('lohas.validation.user_b')::uuid, 'Isolated validation B');
  insert into public.products(id,name,slug,status,base_price) values (p,'Isolated validation', 'phase15-'||token, 'active',1000);
  insert into public.product_colours(id,product_id,name) values (c,p,'Validation');
  insert into public.sizes(id,name) values(s,'phase15-'||token);
  insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active) values (v,p,c,s,'phase15-'||token,true);
  insert into public.inventory(variant_id,stock_on_hand) values(v,5);
  insert into public.carts(id,user_id) values
    (cart_a,current_setting('lohas.validation.user_a')::uuid),
    (cart_b,current_setting('lohas.validation.user_b')::uuid);
  insert into public.cart_items(cart_id,variant_id,quantity) values(cart_a,v,3),(cart_b,v,3);
  insert into public.orders(id,checkout_key,user_id,cart_id,email,customer_name,phone,shipping_address,delivery_zone_name,subtotal,delivery_fee,grand_total)
    values(order_a,gen_random_uuid(),current_setting('lohas.validation.user_a')::uuid,cart_a,'validation@example.invalid','Validation','000','{"line1":"Isolated test"}','Test',3000,350,3350)
    returning order_number into first_number;
  insert into public.orders(id,checkout_key,user_id,cart_id,email,customer_name,phone,shipping_address,delivery_zone_name,subtotal,delivery_fee,grand_total)
    values(order_b,gen_random_uuid(),current_setting('lohas.validation.user_b')::uuid,cart_b,'validation@example.invalid','Validation','000','{"line1":"Isolated test"}','Test',3000,350,3350)
    returning order_number into second_number;
  if first_number = second_number or first_number !~ '^LO-[0-9]{12}$' then raise exception 'Order numbering assertion failed'; end if;
  insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total)
    values(order_a,v,'Snapshot','Validation','Validation','Validation',3,1000,3000),
      (order_b,v,'Snapshot','Validation','Validation','Validation',3,1000,3000);
  insert into public.invoices(order_id,seller_snapshot,buyer_snapshot,subtotal,delivery_fee,grand_total)
    values(order_a,'{"name":"Validation"}','{"name":"Validation"}',3000,350,3350);
end $$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  if not exists(select 1 from public.products where id=current_setting('lohas.validation.product')::uuid) then raise exception 'Published product not visible'; end if;
  begin perform 1 from public.orders; raise exception 'Anonymous orders unexpectedly readable'; exception when insufficient_privilege then null; end;
  begin perform public.reserve_stock(current_setting('lohas.validation.cart_a')::uuid,gen_random_uuid()); raise exception 'Anonymous reserve unexpectedly allowed'; exception when insufficient_privilege then null; end;
  begin perform 1 from private.admin_users; raise exception 'Private admins unexpectedly readable'; exception when insufficient_privilege then null; end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('lohas.validation.user_a'), true);
do $$ declare a uuid := current_setting('lohas.validation.user_a')::uuid; b uuid := current_setting('lohas.validation.user_b')::uuid; begin
  if (select count(*) from public.customer_profiles where user_id in (a,b)) <> 1 then raise exception 'Profile isolation failed'; end if;
  if (select count(*) from public.orders where id in (current_setting('lohas.validation.order_a')::uuid,current_setting('lohas.validation.order_b')::uuid)) <> 1 then raise exception 'Order isolation failed'; end if;
  if exists(select 1 from public.order_items where order_id=current_setting('lohas.validation.order_b')::uuid) then raise exception 'Order child isolation failed'; end if;
  if public.is_admin() then raise exception 'Ordinary customer became administrator'; end if;
  insert into public.customer_addresses(user_id,recipient,phone,line1,city,district) values(a,'Validation','000','Test','Test','Test');
  begin update public.customer_addresses set user_id=b where user_id=a; raise exception 'Address reassignment unexpectedly allowed'; exception when insufficient_privilege then null; end;
  begin update public.orders set payment_status='paid' where id=current_setting('lohas.validation.order_a')::uuid; raise exception 'Customer payment update unexpectedly allowed'; exception when insufficient_privilege then null; end;
  begin perform guest_token_hash from public.carts; raise exception 'Guest hash unexpectedly readable'; exception when insufficient_privilege then null; end;
  begin perform public.reserve_stock(current_setting('lohas.validation.cart_a')::uuid,gen_random_uuid()); raise exception 'Customer reserve unexpectedly allowed'; exception when insufficient_privilege then null; end;
end $$;

reset role;
set local role service_role;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare
  ca uuid := current_setting('lohas.validation.cart_a')::uuid;
  cb uuid := current_setting('lohas.validation.cart_b')::uuid;
  v uuid := current_setting('lohas.validation.variant')::uuid;
  oa uuid := current_setting('lohas.validation.order_a')::uuid;
  ob uuid := current_setting('lohas.validation.order_b')::uuid;
  key uuid := gen_random_uuid(); hold_a uuid; hold_b uuid;
begin
  hold_a := public.reserve_stock(ca,key);
  if public.reserve_stock(ca,key) <> hold_a then raise exception 'Reservation retry not idempotent'; end if;
  begin perform public.reserve_stock(cb,gen_random_uuid()); raise exception 'Overselling unexpectedly allowed'; exception when check_violation then null; end;
  begin update public.inventory set stock_on_hand=2 where variant_id=v; raise exception 'Inventory undercut live reservation'; exception when check_violation then null; end;
  perform public.release_stock(hold_a);
  perform public.release_stock(hold_a);
  hold_b := public.reserve_stock(cb,gen_random_uuid());
  perform public.consume_stock(hold_b,ob);
  perform public.consume_stock(hold_b,ob);
  if (select stock_on_hand from public.inventory where variant_id=v) <> 2 then raise exception 'Consumption not idempotent'; end if;
  if (select status from public.carts where id=cb) <> 'converted' then raise exception 'Cart not converted'; end if;
  update public.cart_items set quantity=2 where cart_id=ca;
  hold_a := public.reserve_stock(ca,gen_random_uuid());
  update public.stock_reservations set created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where id=hold_a;
  begin perform public.consume_stock(hold_a,oa); raise exception 'Expired stock unexpectedly consumed'; exception when raise_exception then
    if sqlerrm = 'Expired stock unexpectedly consumed' then raise; end if;
  end;
  perform public.release_stock(hold_a);
  update public.products set base_price=1500 where id=current_setting('lohas.validation.product')::uuid;
  if (select unit_price from public.order_items where order_id=oa) <> 1000 then raise exception 'Historical price changed'; end if;
  begin update public.order_items set product_name='Changed' where order_id=oa; raise exception 'Item snapshot changed'; exception when check_violation then null; end;
  begin update public.orders set delivery_fee=1,grand_total=3001 where id=oa; raise exception 'Order snapshot changed'; exception when check_violation then null; end;
  begin update public.invoices set subtotal=0 where order_id=oa; raise exception 'Invoice snapshot changed'; exception when check_violation then null; end;
  begin update public.products set base_price='NaN' where id=current_setting('lohas.validation.product')::uuid; raise exception 'NaN accepted'; exception when check_violation then null; end;
  update public.orders set order_status='confirmed' where id=oa;
  if (select payment_status from public.orders where id=oa) <> 'unpaid' then raise exception 'Payment status coupled to order state'; end if;
  if (select count(*) from public.order_status_history where order_id=oa) <> 2 then raise exception 'Order history not recorded'; end if;
end $$;

reset role;
rollback;
select true as transaction_checks_passed,
  'Application fixtures rolled back; sequence allocation intentionally leaves gaps.' as cleanup;
