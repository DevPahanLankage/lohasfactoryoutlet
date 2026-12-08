-- Application-schema validation. All records roll back; sequence gaps are normal.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $$
declare p uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); token text:=gen_random_uuid()::text;
begin
 perform set_config('lohas.validation.variant',v::text,true);
 perform set_config('lohas.validation.product',p::text,true);
 insert into public.products(id,name,slug,status,base_price) values(p,'Rolled-back commerce validation','phase2c-'||token,'active',1250);
 insert into public.product_colours(id,product_id,name) values(c,p,'Validation');
 insert into public.sizes(id,name) values(s,'phase2c-'||token);
 insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active) values(v,p,c,s,'phase2c-'||token,true);
 insert into public.inventory(variant_id,stock_on_hand) values(v,2);
 if exists(select 1 from pg_proc f join pg_namespace n on n.oid=f.pronamespace
   where n.nspname='public' and (f.proname like 'commerce_%' or f.proname like 'admin_commerce_%')
   and (has_function_privilege('anon',f.oid,'execute') or has_function_privilege('authenticated',f.oid,'execute') or f.prosecdef))
 then raise exception 'Commerce function privileges are unsafe'; end if;
 if has_table_privilege('anon','private.order_notifications','select') or has_table_privilege('authenticated','private.commerce_rate_limits','select')
 then raise exception 'Private commerce tables exposed'; end if;
 if exists(select 1 from storage.buckets where id in ('catalogue','payment-proofs','invoices') and public)
 then raise exception 'Private Storage bucket exposed'; end if;
end $$;
set local role service_role;
do $$
declare v uuid:=current_setting('lohas.validation.variant')::uuid;
 h text:=repeat('a',64); other_h text:=repeat('b',64); key uuid:=gen_random_uuid();
 bag jsonb; q jsonb; o jsonb; again jsonb; e jsonb; inv jsonb; rid uuid; second_bag jsonb; second_o jsonb;
 customer jsonb:='{"full_name":"Rolled-back validation","phone":"0701581227","email":"validation@example.invalid"}';
 method jsonb:='{"method":"pickup","district":""}';
begin
 bag:=public.commerce_mutate_cart(p_new_guest_hash=>h,p_action=>'add',p_variant_id=>v)->'cart';
 if (bag->>'count')::int<>1 then raise exception 'Cart quantity mismatch'; end if;
 if public.commerce_cart(p_guest_hash=>other_h) is not null then raise exception 'Guest cart ownership failed'; end if;
 q:=public.commerce_quote(p_cart_id=>(bag->>'id')::uuid,p_guest_hash=>h,p_fulfilment=>method);
 if q->>'delivery_fee'<>'0.00' or q->>'grand_total'<>'1250.00' then raise exception 'Pickup quote mismatch'; end if;
 o:=public.commerce_checkout(p_cart_id=>(bag->>'id')::uuid,p_guest_hash=>h,p_checkout_key=>key,p_expected_quote=>q->>'quote_key',
   p_customer=>customer,p_fulfilment=>method,p_code=>'',p_provider=>'validation_boundary',p_order_token_hash=>h);
 again:=public.commerce_checkout(p_cart_id=>(bag->>'id')::uuid,p_guest_hash=>h,p_checkout_key=>key,p_expected_quote=>q->>'quote_key',
   p_customer=>customer,p_fulfilment=>method,p_code=>'',p_provider=>'validation_boundary',p_order_token_hash=>h);
 if o->>'id'<>again->>'id' then raise exception 'Checkout idempotency failed'; end if;
 begin
   perform public.commerce_order(p_order_id=>(o->>'id')::uuid,p_token_hash=>other_h);
   raise exception 'Guest order ownership failed';
 exception when insufficient_privilege then null; end;
 begin
   perform public.admin_commerce_orders(p_actor_id=>gen_random_uuid());
   raise exception 'Admin authorization failed';
 exception when insufficient_privilege then null; end;
 begin
   perform public.commerce_invoice(p_order_id=>(o->>'id')::uuid,p_token_hash=>h);
   raise exception 'Unpaid invoice exposed';
 exception when raise_exception then if sqlerrm<>'INVOICE_NOT_AVAILABLE' then raise; end if; end;
 select id into rid from public.stock_reservations where order_id=(o->>'id')::uuid;
 if (select count(*) from public.stock_reservations where order_id=(o->>'id')::uuid)<>1 then raise exception 'Duplicate hold'; end if;
 e:=jsonb_build_object('provider','validation_boundary','eventId',gen_random_uuid()::text,'providerReference','reference-'||(o->>'id'),
   'orderId',o->>'id','amount',o->>'grand_total','currency','LKR','status','succeeded');
 begin
   perform public.commerce_payment_event(e||'{"currency":"USD"}',repeat('c',64));
   raise exception 'Wrong currency accepted';
 exception when raise_exception then if sqlerrm<>'INVALID_PAYMENT_EVENT' then raise; end if; end;
 begin
   perform public.commerce_payment_event(e||'{"amount":"1.00"}',repeat('c',64));
   raise exception 'Wrong amount accepted';
 exception when raise_exception then if sqlerrm<>'PAYMENT_MISMATCH' then raise; end if; end;
 perform public.commerce_payment_event(e,repeat('d',64));
 if (public.commerce_payment_event(e,repeat('d',64))->>'duplicate')::boolean is not true then raise exception 'Event deduplication failed'; end if;
 begin
   perform public.commerce_payment_event(e,repeat('e',64));
   raise exception 'Event replay accepted';
 exception when raise_exception then if sqlerrm<>'PAYMENT_REPLAY' then raise; end if; end;
 inv:=public.commerce_invoice(p_order_id=>(o->>'id')::uuid,p_token_hash=>h);
 if inv->>'grand_total'<>'1250.00' then raise exception 'Invoice amount mismatch'; end if;
 if (select stock_on_hand from public.inventory where variant_id=v)<>1 then raise exception 'Stock not consumed exactly once'; end if;
 if (select status from public.stock_reservations where id=rid)<>'consumed' then raise exception 'Hold not consumed'; end if;
 if (select count(*) from public.invoices where order_id=(o->>'id')::uuid)<>1 then raise exception 'Invoice not unique'; end if;
 perform set_config('lohas.validation.invoice',inv::text,true);
 perform set_config('lohas.validation.order',o->>'id',true);
 -- A second independent guest order exercises release and sequence allocation.
 second_bag:=public.commerce_mutate_cart(p_new_guest_hash=>other_h,p_action=>'add',p_variant_id=>v)->'cart';
 q:=public.commerce_quote(p_cart_id=>(second_bag->>'id')::uuid,p_guest_hash=>other_h,p_fulfilment=>method);
 second_o:=public.commerce_checkout(p_cart_id=>(second_bag->>'id')::uuid,p_guest_hash=>other_h,p_checkout_key=>gen_random_uuid(),p_expected_quote=>q->>'quote_key',
   p_customer=>customer,p_fulfilment=>method,p_code=>'',p_provider=>'validation_boundary',p_order_token_hash=>other_h);
 if second_o->>'order_number'=o->>'order_number' then raise exception 'Duplicate order number'; end if;
 perform public.commerce_cancel_order(p_order_id=>(second_o->>'id')::uuid,p_token_hash=>other_h);
 if (select status from public.stock_reservations where order_id=(second_o->>'id')::uuid)<>'released' then raise exception 'Cancellation did not release stock'; end if;
 if (select count(*) from private.order_notifications where order_id=(o->>'id')::uuid)<>2 then raise exception 'Notifications not durable'; end if;
end $$;
reset role;
-- Live catalogue edits must not change an issued financial document.
update public.products set name='Changed after purchase',base_price=9999 where id=current_setting('lohas.validation.product')::uuid;
set local role service_role;
do $$ declare original jsonb:=current_setting('lohas.validation.invoice')::jsonb; actual jsonb; begin
 actual:=public.commerce_invoice(p_order_id=>current_setting('lohas.validation.order')::uuid,p_token_hash=>repeat('a',64));
 if original<>actual then raise exception 'Invoice snapshot changed with catalogue'; end if;
end $$;
reset role;
rollback;
select jsonb_build_object('rolledBack',true,'remainingProducts',(select count(*) from public.products where slug like 'phase2c-%')) as commerce_validation;
