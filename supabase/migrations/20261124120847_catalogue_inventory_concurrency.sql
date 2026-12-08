-- Product revisions alone cannot detect stock consumption by checkout RPCs.
-- Compare the originally displayed quantity under the existing inventory lock.
begin;
create or replace function public.admin_save_product(p_actor_id uuid,p_payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare pid uuid; old_revision integer; item jsonb; colour uuid; variant uuid; refs boolean; begin
  perform private.assert_catalogue_admin(p_actor_id);
  pid := coalesce(nullif(p_payload->>'id','')::uuid,gen_random_uuid());
  if length(trim(p_payload->>'name')) not between 1 and 200 or length(p_payload->>'description')>20000
    or (p_payload->>'base_price')::public.money_amount <= 0
    or jsonb_array_length(p_payload->'colours')>30 or jsonb_array_length(p_payload->'variants')>300 then raise exception 'INVALID_INPUT'; end if;
  if nullif(p_payload->>'id','') is not null then
    select revision into old_revision from public.products where id=pid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if old_revision<>(p_payload->>'revision')::integer then raise exception 'STALE_PRODUCT'; end if;
  else
    insert into public.products(id,name,slug,description,base_price) values(pid,p_payload->>'name',p_payload->>'slug',p_payload->>'description',(p_payload->>'base_price')::public.money_amount);
    old_revision:=0;
  end if;
  -- Product then UUID-ordered inventory: all stock edits use this order.
  perform i.variant_id from public.inventory i join public.product_variants v on v.id=i.variant_id where v.product_id=pid order by i.variant_id for update of i;
  -- Do not re-key or remove referenced variants; inventory remains independently guarded.
  for item in select to_jsonb(v) from public.product_variants v where v.product_id=pid loop
    variant:=(item->>'id')::uuid;
    if not exists(select 1 from jsonb_array_elements(p_payload->'variants') v where v->>'id'=variant::text) then
      select exists(select 1 from public.order_items where variant_id=variant) or exists(select 1 from public.cart_items where variant_id=variant)
        or exists(select 1 from public.stock_reservation_items where variant_id=variant) into refs;
      if refs or exists(select 1 from public.inventory where variant_id=variant and stock_on_hand<>0) then raise exception 'VARIANT_REFERENCED'; end if;
      delete from public.inventory where variant_id=variant;
      delete from public.product_variants where id=variant;
    end if;
  end loop;
  for item in select value from jsonb_array_elements(p_payload->'colours') loop
    colour:=(item->>'id')::uuid;
    if exists(select 1 from public.product_colours where id=colour and product_id<>pid) then raise exception 'INVALID_INPUT'; end if;
    insert into public.product_colours(id,product_id,name,hex_code,sort_order)
      values(colour,pid,trim(item->>'name'),nullif(item->>'hex_code',''),(item->>'sort_order')::integer)
      on conflict(id) do update set name=excluded.name,hex_code=excluded.hex_code,sort_order=excluded.sort_order;
  end loop;
  delete from public.product_colours c where c.product_id=pid and not exists(select 1 from jsonb_array_elements(p_payload->'colours') x where x->>'id'=c.id::text);
  for item in select value from jsonb_array_elements(p_payload->'variants') loop
    variant:=(item->>'id')::uuid;
    if exists(select 1 from public.product_variants v where v.id=variant and (v.product_id<>pid or v.colour_id<>(item->>'colour_id')::uuid or v.size_id<>(item->>'size_id')::uuid)) then raise exception 'VARIANT_IDENTITY'; end if;
    if (item->>'stock_on_hand')::integer < 0 then raise exception 'INVALID_INPUT'; end if;
    -- Referenced SKUs remain immutable; snapshot names/sizes remain in order_items.
    if exists(select 1 from public.product_variants v where v.id=variant and v.sku<>item->>'sku')
      and (exists(select 1 from public.order_items where variant_id=variant) or exists(select 1 from public.stock_reservation_items where variant_id=variant)) then raise exception 'VARIANT_REFERENCED'; end if;
    if (item->>'is_active')::boolean=false and exists(select 1 from public.stock_reservation_items ri join public.stock_reservations r on r.id=ri.reservation_id where ri.variant_id=variant and r.status='active' and r.expires_at>clock_timestamp()) then raise exception 'ACTIVE_RESERVATION'; end if;
    insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active)
      values(variant,pid,(item->>'colour_id')::uuid,(item->>'size_id')::uuid,item->>'sku',(item->>'is_active')::boolean)
      on conflict(id) do update set sku=excluded.sku,is_active=excluded.is_active;
    if exists(select 1 from public.inventory where variant_id=variant) and not exists(select 1 from public.inventory where variant_id=variant and stock_on_hand=(item->>'expected_stock')::integer) then raise exception 'STALE_STOCK'; end if;
    insert into public.inventory(variant_id,stock_on_hand) values(variant,(item->>'stock_on_hand')::integer)
      on conflict(variant_id) do update set stock_on_hand=excluded.stock_on_hand where inventory.stock_on_hand is distinct from excluded.stock_on_hand;
  end loop;
  if p_payload->>'status'='active' and (not exists(select 1 from public.product_variants where product_id=pid and is_active) or not exists(select 1 from public.product_images where product_id=pid)) then raise exception 'PUBLISH_INCOMPLETE'; end if;
  update public.products set name=trim(p_payload->>'name'),slug=p_payload->>'slug',description=p_payload->>'description',
    brand_id=nullif(p_payload->>'brand_id','')::uuid,base_price=(p_payload->>'base_price')::public.money_amount,
    discounted_price=nullif(p_payload->>'discounted_price','')::public.money_amount,is_featured=(p_payload->>'is_featured')::boolean,
    status=p_payload->>'status',revision=old_revision+1 where id=pid;
  delete from public.product_categories where product_id=pid;
  insert into public.product_categories(product_id,category_id) select pid,value::uuid from jsonb_array_elements_text(p_payload->'category_ids');
  return pid;
end $$;
commit;
