-- Real-project assertions. Auth identities come from the existing temporary-user
-- validator. Membership and all catalogue records are transaction-local only.
begin;
set local lock_timeout='5s';
select set_config('lohas.validation.user_a','__USER_A__',true);
select set_config('lohas.validation.user_b','__USER_B__',true);
insert into private.admin_users(user_id) values(current_setting('lohas.validation.user_a')::uuid);
set local role service_role;
do $$
declare
  actor uuid:=current_setting('lohas.validation.user_a')::uuid;
  customer uuid:=current_setting('lohas.validation.user_b')::uuid;
  category uuid; brand uuid; size uuid; colour uuid:=gen_random_uuid(); variant uuid:=gen_random_uuid();
  product uuid; photo uuid; cart uuid:=gen_random_uuid(); hold uuid; stamp timestamptz;
  payload jsonb; fresh jsonb; fresh_product uuid; image_path text; result text;
begin
  category:=public.admin_manage_taxonomy(actor,'categories',jsonb_build_object('name','Validation category','slug','phase2-'||gen_random_uuid(),'parent_id',null,'is_active',true));
  brand:=public.admin_manage_taxonomy(actor,'brands',jsonb_build_object('name','Validation brand','slug','phase2-'||gen_random_uuid(),'is_active',true));
  size:=public.admin_manage_taxonomy(actor,'sizes',jsonb_build_object('name','phase2-'||gen_random_uuid(),'sort_order',0));
  payload:=jsonb_build_object('id',null,'revision',null,'name','Phase2 validation','slug','phase2-'||gen_random_uuid(),'description','Manually entered validation',
    'brand_id',brand,'base_price','1000.00','discounted_price','800.00','is_featured',true,'status','draft','category_ids',jsonb_build_array(category),
    'colours',jsonb_build_array(jsonb_build_object('id',colour,'name','Black','hex_code','#000000','sort_order',0)),
    'variants',jsonb_build_array(jsonb_build_object('id',variant,'colour_id',colour,'size_id',size,'sku','phase2-'||gen_random_uuid(),'stock_on_hand',3,'is_active',true)));
  product:=public.admin_save_product(actor,payload);
  payload:=payload||jsonb_build_object('id',product,'revision',1);
  payload:=jsonb_set(payload,'{variants,0,expected_stock}','3'::jsonb);
  if not exists(select 1 from public.products where id=product and base_price=1000 and discounted_price=800 and is_featured) then raise exception 'Product creation assertion failed'; end if;
  begin perform public.admin_save_product(customer,payload); raise exception 'Customer actor was accepted'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_product(actor,payload||'{"status":"active"}'); raise exception 'Incomplete product published'; exception when raise_exception then if sqlerrm<>'PUBLISH_INCOMPLETE' then raise; end if; end;
  photo:=public.admin_image_mutation(actor,product,'',jsonb_build_object('storage_path',product||'/'||gen_random_uuid()||'.webp','alt_text','Test image','sort_order',0,'is_main',true));
  perform public.admin_save_product(actor,payload||'{"status":"active"}');
  begin perform public.admin_save_product(actor,payload); raise exception 'Stale revision accepted'; exception when raise_exception then if sqlerrm<>'STALE_PRODUCT' then raise; end if; end;
  begin perform public.admin_save_product(actor,payload||'{"revision":2,"discounted_price":"1200.00"}'); raise exception 'Invalid sale accepted'; exception when check_violation then null; end;
  insert into public.carts(id,guest_token_hash) values(cart,replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''));
  insert into public.cart_items(cart_id,variant_id,quantity) values(cart,variant,3);
  hold:=public.reserve_stock(cart,gen_random_uuid());
  select updated_at into stamp from public.inventory where variant_id=variant;
  begin perform public.admin_update_stock(actor,variant,2,stamp); raise exception 'Reserved stock undercut'; exception when check_violation then null; end;
  perform public.admin_update_stock(actor,variant,4,stamp);
  if not exists(select 1 from public.inventory where variant_id=variant and stock_on_hand=4) then raise exception 'Stock adjustment failed'; end if;
  result:=public.admin_delete_product(actor,product,3);
  if result<>'archived' or not exists(select 1 from public.stock_reservations where id=hold and status='active') then raise exception 'Referenced deletion did not preserve reservation'; end if;
  perform public.release_stock(hold);
  -- A separate never-referenced, zero-stock graph can be deleted physically.
  colour:=gen_random_uuid(); variant:=gen_random_uuid();
  fresh:=payload||jsonb_build_object('id',null,'revision',null,'slug','phase2-'||gen_random_uuid(),
    'colours',jsonb_build_array(jsonb_build_object('id',colour,'name','White','hex_code','#ffffff','sort_order',0)),
    'variants',jsonb_build_array(jsonb_build_object('id',variant,'colour_id',colour,'size_id',size,'sku','phase2-'||gen_random_uuid(),'stock_on_hand',0,'is_active',true)));
  fresh_product:=public.admin_save_product(actor,fresh);
  image_path:=fresh_product||'/'||gen_random_uuid()||'.webp';
  perform public.admin_image_mutation(actor,fresh_product,'',jsonb_build_object('storage_path',image_path,'alt_text','Test image','sort_order',0));
  result:=public.admin_delete_product(actor,fresh_product,1);
  if result<>'deleted' or exists(select 1 from public.products where id=fresh_product) then raise exception 'Unused deletion failed'; end if;
  if not exists(select 1 from private.storage_cleanup_jobs where storage_path=image_path) then raise exception 'Image cleanup was not queued'; end if;
  begin perform public.admin_manage_taxonomy(actor,'categories',jsonb_build_object('id',category,'name','Validation','slug','validation'),true); raise exception 'Referenced category removed'; exception when raise_exception then if sqlerrm<>'TAXONOMY_REFERENCED' then raise; end if; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('lohas.validation.user_a'),true);
do $$ begin
  if not public.is_admin() then raise exception 'Transaction-local admin identity not recognized'; end if;
  begin perform public.admin_catalogue_data(auth.uid()); raise exception 'Privileged RPC directly callable by browser role'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select true as transaction_checks_passed,'Temporary admin membership and catalogue fixtures rolled back' as cleanup;
