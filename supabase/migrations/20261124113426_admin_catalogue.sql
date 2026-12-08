begin;

alter table public.products add column discounted_price public.money_amount,
  add column is_featured boolean not null default false,
  add column revision integer not null default 1 check (revision > 0),
  add constraint products_regular_price_positive check (base_price > 0),
  add constraint products_sale_price_check check (discounted_price is null or (discounted_price > 0 and discounted_price < base_price));
-- Existing data is validated, never rewritten; a conflicting zero-price row makes
-- the migration fail atomically rather than silently changing commercial data.
alter table public.product_images add column is_main boolean not null default false;
create unique index product_images_one_main_idx on public.product_images(product_id) where is_main;
alter table public.store_settings add column low_stock_threshold integer not null default 5 check (low_stock_threshold between 0 and 10000);

create table private.storage_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
alter table private.storage_cleanup_jobs enable row level security;
revoke all on private.storage_cleanup_jobs from public, anon, authenticated;
grant all on private.storage_cleanup_jobs to service_role;
-- Read membership only; provisioning remains database-owner-only.
grant select on private.admin_users to service_role;
create function private.assert_catalogue_admin(p_actor_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from private.admin_users where user_id=p_actor_id;
  if not found then raise exception 'ADMIN_REQUIRED' using errcode='42501'; end if;
end $$;
revoke all on function private.assert_catalogue_admin(uuid) from public, anon, authenticated;
grant execute on function private.assert_catalogue_admin(uuid) to service_role;

create function public.admin_catalogue_data(p_actor_id uuid, p_product_id uuid default null,
  p_search text default '', p_status text default '', p_brand_id uuid default null, p_page integer default 1)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare result jsonb; begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_page < 1 or p_page > 100000 or length(p_search)>100 then raise exception 'INVALID_INPUT'; end if;
  with filtered as (
    select p.* from public.products p where (p_product_id is null or p.id=p_product_id)
      and (p_search='' or p.name ilike '%'||p_search||'%' or p.slug ilike '%'||p_search||'%')
      and (p_status='' or p.status=p_status) and (p_brand_id is null or p.brand_id=p_brand_id)
  ), selected as (select * from filtered order by updated_at desc,id limit 24 offset ((p_page-1)*24))
  select jsonb_build_object(
    'products',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('base_price',p.base_price::text,'discounted_price',p.discounted_price::text) order by p.updated_at desc,p.id) from selected p),'[]'::jsonb),
    'total',(select count(*) from filtered),
    'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from public.categories c),'[]'::jsonb),
    'brands',coalesce((select jsonb_agg(to_jsonb(b) order by b.name) from public.brands b),'[]'::jsonb),
    'sizes',coalesce((select jsonb_agg(to_jsonb(s) order by s.sort_order,s.name) from public.sizes s),'[]'::jsonb),
    'colours',coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order,c.id) from public.product_colours c where c.product_id in (select id from selected)),'[]'::jsonb),
    'variants',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('price_override',v.price_override::text,'stock_on_hand',coalesce(i.stock_on_hand,0))) from public.product_variants v left join public.inventory i on i.variant_id=v.id where v.product_id in (select id from selected)),'[]'::jsonb),
    'images',coalesce((select jsonb_agg(to_jsonb(i) order by i.sort_order,i.id) from public.product_images i where i.product_id in (select id from selected)),'[]'::jsonb),
    'product_categories',coalesce((select jsonb_agg(to_jsonb(c)) from public.product_categories c where c.product_id in(select id from selected)),'[]'::jsonb),
    'summary',jsonb_build_object('products',(select count(*) from public.products),'published',(select count(*) from public.products where status='active'),'drafts',(select count(*) from public.products where status='draft'),'cleanup_pending',(select count(*) from private.storage_cleanup_jobs))
  ) into result;
  return result;
end $$;

create function public.admin_save_product(p_actor_id uuid,p_payload jsonb) returns uuid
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
    insert into public.inventory(variant_id,stock_on_hand) values(variant,(item->>'stock_on_hand')::integer)
      on conflict(variant_id) do update set stock_on_hand=excluded.stock_on_hand;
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

-- Narrowly allow removing unused, zero-stock inventory. Historical/cart/hold rows
-- still prevent deletion; no application grant or reservation guard is weakened.
create or replace function private.protect_reserved_inventory() returns trigger language plpgsql set search_path = '' as $$
declare held bigint; begin
  if tg_op='DELETE' then
    if old.stock_on_hand<>0 or exists(select 1 from public.order_items where variant_id=old.variant_id)
      or exists(select 1 from public.cart_items where variant_id=old.variant_id)
      or exists(select 1 from public.stock_reservation_items where variant_id=old.variant_id) then raise exception 'VARIANT_REFERENCED' using errcode='23514'; end if;
    return old;
  end if;
  select coalesce(sum(ri.quantity),0) into held from public.stock_reservation_items ri join public.stock_reservations r on r.id=ri.reservation_id
    where ri.variant_id=old.variant_id and r.status='active' and r.expires_at>clock_timestamp();
  if new.variant_id<>old.variant_id or new.stock_on_hand<held then raise exception 'Inventory cannot be reduced below active reservations' using errcode='23514'; end if;
  return new;
end $$;

create function public.admin_delete_product(p_actor_id uuid,p_product_id uuid,p_revision integer) returns text
language plpgsql security invoker set search_path = '' as $$
declare rev integer; begin
  perform private.assert_catalogue_admin(p_actor_id);
  select revision into rev from public.products where id=p_product_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if rev<>p_revision then raise exception 'STALE_PRODUCT'; end if;
  perform i.variant_id from public.inventory i join public.product_variants v on v.id=i.variant_id where v.product_id=p_product_id order by i.variant_id for update of i;
  if exists(select 1 from public.product_variants v where v.product_id=p_product_id and (
    exists(select 1 from public.order_items where variant_id=v.id) or exists(select 1 from public.cart_items where variant_id=v.id)
    or exists(select 1 from public.stock_reservation_items where variant_id=v.id) or exists(select 1 from public.inventory where variant_id=v.id and stock_on_hand<>0))) then
    update public.products set status='archived',is_featured=false,revision=revision+1 where id=p_product_id;
    return 'archived';
  end if;
  insert into private.storage_cleanup_jobs(storage_path) select storage_path from public.product_images where product_id=p_product_id on conflict do nothing;
  delete from public.product_images where product_id=p_product_id;
  delete from public.inventory where variant_id in(select id from public.product_variants where product_id=p_product_id);
  delete from public.product_variants where product_id=p_product_id;
  delete from public.products where id=p_product_id;
  return 'deleted';
end $$;

create function public.admin_manage_taxonomy(p_actor_id uuid,p_kind text,p_payload jsonb,p_delete boolean default false) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare tid uuid:=coalesce(nullif(p_payload->>'id','')::uuid,gen_random_uuid()); parent uuid:=nullif(p_payload->>'parent_id','')::uuid; begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_kind not in('categories','brands','sizes') or length(trim(p_payload->>'name')) not between 1 and 150 then raise exception 'INVALID_INPUT'; end if;
  -- Serialize hierarchy edits and avoid cycles under concurrent admin requests.
  perform pg_advisory_xact_lock(hashtextextended('lohas-taxonomy-'||p_kind,0));
  if p_delete then
    if p_kind='categories' then
      if exists(select 1 from public.product_categories where category_id=tid) then raise exception 'TAXONOMY_REFERENCED'; end if;
      delete from public.categories where id=tid;
    elsif p_kind='brands' then delete from public.brands where id=tid;
    else delete from public.sizes where id=tid; end if;
    return tid;
  end if;
  if p_kind='categories' then
    if parent=tid or exists(with recursive ancestors as (select id,parent_id from public.categories where id=parent union select c.id,c.parent_id from public.categories c join ancestors a on c.id=a.parent_id) select 1 from ancestors where id=tid) then raise exception 'CATEGORY_CYCLE'; end if;
    insert into public.categories(id,name,slug,parent_id,is_active) values(tid,trim(p_payload->>'name'),p_payload->>'slug',parent,(p_payload->>'is_active')::boolean)
      on conflict(id) do update set name=excluded.name,slug=excluded.slug,parent_id=excluded.parent_id,is_active=excluded.is_active;
  elsif p_kind='brands' then
    insert into public.brands(id,name,slug,is_active) values(tid,trim(p_payload->>'name'),p_payload->>'slug',(p_payload->>'is_active')::boolean)
      on conflict(id) do update set name=excluded.name,slug=excluded.slug,is_active=excluded.is_active;
  else
    insert into public.sizes(id,name,sort_order) values(tid,trim(p_payload->>'name'),coalesce((p_payload->>'sort_order')::integer,0))
      on conflict(id) do update set name=excluded.name,sort_order=excluded.sort_order;
  end if;
  return tid;
end $$;

create function public.admin_update_stock(p_actor_id uuid,p_variant_id uuid,p_quantity integer,p_expected_updated_at timestamptz) returns void
language plpgsql security invoker set search_path = '' as $$
declare pid uuid; stamp timestamptz; begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_quantity<0 then raise exception 'INVALID_INPUT'; end if;
  select product_id into pid from public.product_variants where id=p_variant_id;
  perform 1 from public.products where id=pid for update;
  select updated_at into stamp from public.inventory where variant_id=p_variant_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if stamp is distinct from p_expected_updated_at then raise exception 'STALE_STOCK'; end if;
  update public.inventory set stock_on_hand=p_quantity where variant_id=p_variant_id;
  update public.products set revision=revision+1 where id=pid;
end $$;

create function public.admin_inventory_data(p_actor_id uuid,p_search text default '',p_brand_id uuid default null,p_stock text default '',p_page integer default 1) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare threshold integer; result jsonb; begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_page<1 or p_page>100000 or length(p_search)>100 then raise exception 'INVALID_INPUT'; end if;
  select low_stock_threshold into threshold from public.store_settings where id;
  with rows as (
    select v.id as variant_id,p.id as product_id,p.name as product_name,p.status as product_status,b.name as brand,v.sku,c.name as colour,s.name as size,v.is_active,
      i.stock_on_hand as on_hand,i.updated_at,coalesce(h.held,0)::integer as reserved,(i.stock_on_hand-coalesce(h.held,0))::integer as available
    from public.product_variants v join public.products p on p.id=v.product_id left join public.brands b on b.id=p.brand_id
    join public.product_colours c on c.id=v.colour_id join public.sizes s on s.id=v.size_id join public.inventory i on i.variant_id=v.id
    left join lateral(select sum(ri.quantity) as held from public.stock_reservation_items ri join public.stock_reservations r on r.id=ri.reservation_id where ri.variant_id=v.id and r.status='active' and r.expires_at>clock_timestamp()) h on true
    where (p_brand_id is null or p.brand_id=p_brand_id) and (p_search='' or p.name ilike '%'||p_search||'%' or v.sku ilike '%'||p_search||'%')
  ), filtered as(select * from rows where p_stock='' or (p_stock='out' and available<=0) or(p_stock='low' and available>0 and available<=threshold) or(p_stock='available' and available>threshold))
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(r)) from(select * from filtered order by product_name,colour,size,variant_id limit 50 offset((p_page-1)*50)) r),'[]'::jsonb),'total',(select count(*) from filtered),'threshold',threshold) into result;
  return result;
end $$;
create function public.admin_set_low_stock_threshold(p_actor_id uuid,p_threshold integer) returns void
language plpgsql security invoker set search_path = '' as $$ begin
  perform private.assert_catalogue_admin(p_actor_id);
  update public.store_settings set low_stock_threshold=p_threshold where id;
end $$;

create function public.admin_image_mutation(p_actor_id uuid,p_product_id uuid,p_image_id text,p_payload jsonb,p_delete boolean default false) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare iid uuid:=coalesce(nullif(p_image_id,'')::uuid,gen_random_uuid()); old_path text; next_id uuid; begin
  perform private.assert_catalogue_admin(p_actor_id);
  perform 1 from public.products where id=p_product_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_payload ? 'order' then
    if jsonb_array_length(p_payload->'order')<>(select count(*) from public.product_images where product_id=p_product_id)
      or exists(select value from jsonb_array_elements_text(p_payload->'order') group by value having count(*)>1)
      or exists(select 1 from jsonb_array_elements_text(p_payload->'order') x where not exists(select 1 from public.product_images where id=x.value::uuid and product_id=p_product_id)) then raise exception 'INVALID_INPUT'; end if;
    update public.product_images i set sort_order=x.ord::integer-1 from jsonb_array_elements_text(p_payload->'order') with ordinality x(id,ord) where i.id=x.id::uuid and i.product_id=p_product_id;
    return null;
  end if;
  if nullif(p_image_id,'') is not null then
    select storage_path into old_path from public.product_images where id=iid and product_id=p_product_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  if p_delete then
    if (select status from public.products where id=p_product_id)='active' and (select count(*) from public.product_images where product_id=p_product_id)=1 then raise exception 'LAST_PUBLISHED_IMAGE'; end if;
    delete from public.product_images where id=iid and product_id=p_product_id;
  else
    if coalesce((p_payload->>'is_main')::boolean,false) then update public.product_images set is_main=false where product_id=p_product_id; end if;
    insert into public.product_images(id,product_id,colour_id,storage_path,alt_text,sort_order,is_main)
      values(iid,p_product_id,nullif(p_payload->>'colour_id','')::uuid,coalesce(nullif(p_payload->>'storage_path',''),old_path),p_payload->>'alt_text',coalesce((p_payload->>'sort_order')::integer,0),coalesce((p_payload->>'is_main')::boolean,false))
      on conflict(id) do update set colour_id=excluded.colour_id,storage_path=excluded.storage_path,alt_text=excluded.alt_text,sort_order=excluded.sort_order,is_main=excluded.is_main;
  end if;
  if old_path is not null and (p_delete or (nullif(p_payload->>'storage_path','') is not null and p_payload->>'storage_path'<>old_path)) then
    insert into private.storage_cleanup_jobs(storage_path) values(old_path) on conflict do nothing;
  end if;
  if not exists(select 1 from public.product_images where product_id=p_product_id and is_main) then
    select id into next_id from public.product_images where product_id=p_product_id order by sort_order,id limit 1;
    update public.product_images set is_main=true where id=next_id;
  end if;
  return iid;
end $$;

create function public.admin_cleanup_jobs(p_actor_id uuid,p_job_id uuid default null,p_complete boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$ begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_complete and p_job_id is not null then delete from private.storage_cleanup_jobs where id=p_job_id; end if;
  return coalesce((select jsonb_agg(to_jsonb(j)) from(select id,storage_path from private.storage_cleanup_jobs j where not exists(select 1 from public.product_images i where i.storage_path=j.storage_path) order by created_at limit 20) j),'[]'::jsonb);
end $$;

create function public.admin_queue_unused_image(p_actor_id uuid,p_storage_path text) returns void
language plpgsql security invoker set search_path = '' as $$ begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_storage_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$' or exists(select 1 from public.product_images where storage_path=p_storage_path) then raise exception 'INVALID_INPUT'; end if;
  insert into private.storage_cleanup_jobs(storage_path) values(p_storage_path) on conflict do nothing;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'admin\_%' escape '\' loop
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to service_role',f.signature);
  end loop;
end $$;
commit;
