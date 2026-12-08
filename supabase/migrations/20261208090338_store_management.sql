begin;
alter table public.promotions add column description text not null default '' check(length(description)<=2000);
alter table public.banners add column description text not null default '' check(length(description)<=2000);
alter table public.store_settings
 add column whatsapp_phone text check(whatsapp_phone is null or length(whatsapp_phone)<=32),
 add column maps_url text,
 add column instagram_url text,
 add column facebook_url text,
 add column opening_hours jsonb not null default '{}'::jsonb check(jsonb_typeof(opening_hours)='object'),
 add column about_title text check(length(about_title)<=200),
 add column about_body text check(length(about_body)<=10000),
 add column contact_title text check(length(contact_title)<=200),
 add column contact_body text check(length(contact_body)<=5000);

-- Wall-clock edit stamps remain distinct even in a multi-operation transaction.
create function private.touch_store_content() returns trigger language plpgsql security invoker set search_path='' as $$ begin new.updated_at:=clock_timestamp();return new;end $$;
revoke all on function private.touch_store_content() from public,anon,authenticated;
grant execute on function private.touch_store_content() to service_role;
create trigger zz_touch_store_content before update on public.promotions for each row execute function private.touch_store_content();
create trigger zz_touch_store_content before update on public.homepage_sections for each row execute function private.touch_store_content();
create trigger zz_touch_store_content before update on public.banners for each row execute function private.touch_store_content();
create trigger zz_touch_store_content before update on public.store_settings for each row execute function private.touch_store_content();

create function public.admin_store_data(p_actor_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$ begin
 perform private.assert_catalogue_admin(p_actor_id);
 return jsonb_build_object(
  'settings',(select to_jsonb(s)-array['currency','language','timezone','created_at'] from public.store_settings s where id),
  'promotions',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('fixed_amount',p.fixed_amount::text,'percentage',p.percentage::text,'minimum_subtotal',p.minimum_subtotal::text,'maximum_discount',p.maximum_discount::text,'product_ids',coalesce((select jsonb_agg(product_id order by product_id) from public.promotion_products where promotion_id=p.id),'[]'::jsonb),
    'redemptions',(select count(*) from public.order_discounts od join public.orders o on o.id=od.order_id where od.promotion_id=p.id and o.order_status not in ('cancelled','rejected') and (o.payment_status='paid' or o.reservation_expires_at>clock_timestamp()))) order by p.created_at desc,p.id) from public.promotions p),'[]'::jsonb),
  'sections',coalesce((select jsonb_agg(to_jsonb(s) order by sort_order,id) from public.homepage_sections s),'[]'::jsonb),
  'banners',coalesce((select jsonb_agg((to_jsonb(b)-'storage_path')||jsonb_build_object('has_image',storage_path<>'') order by sort_order,id) from public.banners b),'[]'::jsonb),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',status) order by name,id) from public.products),'[]'::jsonb),
  'brands',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug) order by name,id) from public.brands where is_active),'[]'::jsonb),
  'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug) order by name,id) from public.categories where is_active),'[]'::jsonb));
end $$;

create function public.admin_store_mutation(p_actor_id uuid,p_kind text,p_payload jsonb,p_delete boolean default false) returns uuid
language plpgsql security invoker set search_path='' as $$
declare item uuid:=case when p_kind in ('promotion','section','banner') then (p_payload->>'id')::uuid end; stamp timestamptz; old_path text;
begin
 perform private.assert_catalogue_admin(p_actor_id);
 if jsonb_typeof(p_payload)<>'object' then raise exception 'INVALID_INPUT'; end if;
 if p_kind='promotion' then
  select updated_at into stamp from public.promotions where id=item for update;
  if stamp is null and p_payload->>'updated_at' is not null then raise exception 'NOT_FOUND';end if;
  if stamp is not null and stamp is distinct from (p_payload->>'updated_at')::timestamptz then raise exception 'STALE_CONTENT'; end if;
  if p_delete then raise exception 'DEACTIVATE_PROMOTION'; end if;
  if length(trim(p_payload->>'name')) not between 1 and 200 or length(coalesce(p_payload->>'description',''))>2000
   or p_payload->>'code' !~ '^[A-Z0-9_-]{1,40}$' or p_payload->>'kind' not in ('fixed','percentage')
   or (p_payload->>'kind'='fixed' and ((p_payload->>'fixed_amount')::numeric<=0 or nullif(p_payload->>'fixed_amount','') is null))
   or (p_payload->>'kind'='percentage' and ((p_payload->>'percentage')::numeric not between 0.01 and 100 or nullif(p_payload->>'percentage','') is null))
   or jsonb_array_length(p_payload->'product_ids')>500
  then raise exception 'INVALID_PROMOTION'; end if;
  if exists(select 1 from jsonb_array_elements_text(p_payload->'product_ids') x where not exists(select 1 from public.products where id=x.value::uuid)) then raise exception 'INVALID_PRODUCTS'; end if;
  insert into public.promotions(id,code,name,description,kind,fixed_amount,percentage,minimum_subtotal,maximum_discount,max_redemptions,starts_at,ends_at,is_active)
   values(item,p_payload->>'code',trim(p_payload->>'name'),p_payload->>'description',p_payload->>'kind',
    case when p_payload->>'kind'='fixed' then (p_payload->>'fixed_amount')::numeric end,
    case when p_payload->>'kind'='percentage' then (p_payload->>'percentage')::numeric end,
    (p_payload->>'minimum_subtotal')::numeric,(p_payload->>'maximum_discount')::numeric,(p_payload->>'max_redemptions')::integer,
    (p_payload->>'starts_at')::timestamptz,(p_payload->>'ends_at')::timestamptz,(p_payload->>'is_active')::boolean)
   on conflict(id) do update set code=excluded.code,name=excluded.name,description=excluded.description,kind=excluded.kind,
    fixed_amount=excluded.fixed_amount,percentage=excluded.percentage,minimum_subtotal=excluded.minimum_subtotal,maximum_discount=excluded.maximum_discount,
    max_redemptions=excluded.max_redemptions,starts_at=excluded.starts_at,ends_at=excluded.ends_at,is_active=excluded.is_active;
  delete from public.promotion_products where promotion_id=item;
  insert into public.promotion_products(promotion_id,product_id) select distinct item,value::uuid from jsonb_array_elements_text(p_payload->'product_ids');
 elsif p_kind='section' then
  select updated_at into stamp from public.homepage_sections where id=item for update;
  if stamp is null and p_payload->>'updated_at' is not null then raise exception 'NOT_FOUND';end if;
  if stamp is not null and stamp is distinct from (p_payload->>'updated_at')::timestamptz then raise exception 'STALE_CONTENT'; end if;
  if p_delete then delete from public.homepage_sections where id=item;return item;end if;
  if length(p_payload->>'title') not between 1 and 200 or p_payload->>'key' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
   or jsonb_typeof(p_payload->'content')<>'object' then raise exception 'INVALID_SECTION'; end if;
  if exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'content'->'product_ids','[]')) x where not exists(select 1 from public.products where id=x.value::uuid))
    or exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'content'->'brand_ids','[]')) x where not exists(select 1 from public.brands where id=x.value::uuid and is_active))
   then raise exception 'INVALID_PRODUCTS'; end if;
  insert into public.homepage_sections(id,key,title,kind,content,sort_order,is_active)
   values(item,p_payload->>'key',p_payload->>'title',p_payload->>'kind',p_payload->'content',(p_payload->>'sort_order')::integer,(p_payload->>'is_active')::boolean)
   on conflict(id) do update set key=excluded.key,title=excluded.title,kind=excluded.kind,content=excluded.content,sort_order=excluded.sort_order,is_active=excluded.is_active;
 elsif p_kind='banner' then
  select updated_at,storage_path into stamp,old_path from public.banners where id=item for update;
  if stamp is null and p_payload->>'updated_at' is not null then raise exception 'NOT_FOUND';end if;
  if stamp is not null and stamp is distinct from (p_payload->>'updated_at')::timestamptz then raise exception 'STALE_CONTENT'; end if;
  if p_delete then
   delete from public.banners where id=item;
   if nullif(old_path,'') is not null then insert into private.storage_cleanup_jobs(storage_path) values(old_path) on conflict do nothing;end if;
   return item;
  end if;
  if coalesce((p_payload->>'is_active')::boolean,false) and coalesce(old_path,'')='' then raise exception 'BANNER_IMAGE_REQUIRED'; end if;
  if length(p_payload->>'title') not between 1 and 200 or length(p_payload->>'alt_text') not between 1 and 300
   or length(coalesce(p_payload->>'description',''))>2000 or (nullif(p_payload->>'link_path','') is not null and
    (p_payload->>'link_path' !~ '^/[^/\\]' or p_payload->>'link_path' ~ '[[:cntrl:][:space:]]')) then raise exception 'INVALID_BANNER'; end if;
  insert into public.banners(id,title,description,alt_text,storage_path,link_path,starts_at,ends_at,sort_order,is_active)
   values(item,p_payload->>'title',p_payload->>'description',p_payload->>'alt_text',coalesce(old_path,''),nullif(p_payload->>'link_path',''),
    (p_payload->>'starts_at')::timestamptz,(p_payload->>'ends_at')::timestamptz,(p_payload->>'sort_order')::integer,(p_payload->>'is_active')::boolean)
   on conflict(id) do update set title=excluded.title,description=excluded.description,alt_text=excluded.alt_text,link_path=excluded.link_path,
    starts_at=excluded.starts_at,ends_at=excluded.ends_at,sort_order=excluded.sort_order,is_active=excluded.is_active;
 elsif p_kind='settings' then
  select updated_at into stamp from public.store_settings where id for update;
  if stamp is distinct from (p_payload->>'updated_at')::timestamptz then raise exception 'STALE_CONTENT'; end if;
  if length(trim(p_payload->>'business_name')) not between 1 and 200 or length(trim(p_payload->>'address')) not between 1 and 500
   or length(p_payload->>'phone') not between 9 and 32 or jsonb_typeof(p_payload->'opening_hours')<>'object' then raise exception 'INVALID_SETTINGS'; end if;
  update public.store_settings set business_name=trim(p_payload->>'business_name'),address=trim(p_payload->>'address'),phone=p_payload->>'phone',
   email=nullif(p_payload->>'email',''),whatsapp_phone=nullif(p_payload->>'whatsapp_phone',''),maps_url=nullif(p_payload->>'maps_url',''),
   instagram_url=nullif(p_payload->>'instagram_url',''),facebook_url=nullif(p_payload->>'facebook_url',''),opening_hours=p_payload->'opening_hours',
   about_title=nullif(p_payload->>'about_title',''),about_body=nullif(p_payload->>'about_body',''),
   contact_title=nullif(p_payload->>'contact_title',''),contact_body=nullif(p_payload->>'contact_body','') where id;
  return null;
 elsif p_kind in ('section_order','banner_order') then
  -- Serialize ordering against all existing rows; reject stale/incomplete sets.
  if p_kind='section_order' then
   perform id from public.homepage_sections order by id for update;
   if jsonb_array_length(p_payload->'ids')<>(select count(*) from public.homepage_sections) or exists(select 1 from jsonb_array_elements_text(p_payload->'ids') x where not exists(select 1 from public.homepage_sections where id=x.value::uuid)) then raise exception 'STALE_CONTENT';end if;
   update public.homepage_sections s set sort_order=x.ord::integer-1 from jsonb_array_elements_text(p_payload->'ids') with ordinality x(id,ord) where s.id=x.id::uuid;
  else
   perform id from public.banners order by id for update;
   if jsonb_array_length(p_payload->'ids')<>(select count(*) from public.banners) or exists(select 1 from jsonb_array_elements_text(p_payload->'ids') x where not exists(select 1 from public.banners where id=x.value::uuid)) then raise exception 'STALE_CONTENT';end if;
   update public.banners b set sort_order=x.ord::integer-1 from jsonb_array_elements_text(p_payload->'ids') with ordinality x(id,ord) where b.id=x.id::uuid;
  end if;
  if exists(select value from jsonb_array_elements_text(p_payload->'ids') group by value having count(*)>1) then raise exception 'INVALID_INPUT';end if;
  return null;
 else raise exception 'INVALID_INPUT';end if;
 return item;
end $$;

create function public.admin_banner_asset(p_actor_id uuid,p_banner_id uuid,p_storage_path text,p_attach boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare previous_path text;begin
 perform private.assert_catalogue_admin(p_actor_id);
 select storage_path into previous_path from public.banners where id=p_banner_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if p_storage_path !~ ('^'||p_banner_id::text||'/[0-9a-f-]{36}\.webp$') then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.product_images where storage_path=p_storage_path) or exists(select 1 from public.banners where storage_path=p_storage_path) then raise exception 'INVALID_INPUT';end if;
 if p_attach then
  if not exists(select 1 from private.storage_cleanup_jobs where storage_path=p_storage_path and not_before>clock_timestamp()) then raise exception 'UPLOAD_EXPIRED';end if;
  update public.banners set storage_path=p_storage_path where id=p_banner_id;
  delete from private.storage_cleanup_jobs where storage_path=p_storage_path;
  if nullif(previous_path,'') is not null then insert into private.storage_cleanup_jobs(storage_path) values(previous_path) on conflict do nothing;end if;
 else
  insert into private.storage_cleanup_jobs(storage_path,not_before) values(p_storage_path,clock_timestamp()+interval '15 minutes');
 end if;
end $$;

-- Product and banner uploads share the existing durable private cleanup queue.
create or replace function public.admin_cleanup_jobs(p_actor_id uuid,p_job_id uuid default null,p_complete boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$ begin
 perform private.assert_catalogue_admin(p_actor_id);
 if p_complete and p_job_id is not null and not exists(select 1 from private.storage_cleanup_jobs j where j.id=p_job_id and
   (exists(select 1 from public.product_images where storage_path=j.storage_path) or exists(select 1 from public.banners where storage_path=j.storage_path)))
 then delete from private.storage_cleanup_jobs where id=p_job_id;end if;
 return coalesce((select jsonb_agg(to_jsonb(j)) from(select id,storage_path from private.storage_cleanup_jobs j where j.not_before<=clock_timestamp()
  and not exists(select 1 from public.product_images i where i.storage_path=j.storage_path) and not exists(select 1 from public.banners b where b.storage_path=j.storage_path)
  order by created_at limit 20) j),'[]'::jsonb);
end $$;
revoke all on function public.admin_store_data(uuid),public.admin_store_mutation(uuid,text,jsonb,boolean),public.admin_banner_asset(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_store_data(uuid),public.admin_store_mutation(uuid,text,jsonb,boolean),public.admin_banner_asset(uuid,uuid,text,boolean) to service_role;

create or replace function public.storefront_catalogue(p_query jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
  page_number integer := coalesce((p_query->>'page')::integer,1);
  page_size integer := coalesce((p_query->>'limit')::integer,24);
  ordering text := coalesce(p_query->>'sort','newest');
  collection text := coalesce(p_query->>'collection','');
begin
  if jsonb_typeof(p_query) <> 'object' or page_number not between 1 and 10000
     or page_size not between 1 and 48 or length(coalesce(p_query->>'search','')) > 120
     or ordering not in ('newest','price-asc','price-desc','name','featured')
     or collection not in ('','new-arrivals','best-sellers','exclusive-deals','limited-stock','featured-products') then
    raise exception 'Invalid catalogue query' using errcode='22023';
  end if;
  with recursive category_tree as (
    select id from public.categories where is_active and slug=p_query->>'category'
    union
    select c.id from public.categories c join category_tree t on c.parent_id=t.id where c.is_active
  ), published as materialized (
    select p.* from public.products p where p.status='active'
      and (not(p_query ? 'product_ids') or p.id in (select value::uuid from jsonb_array_elements_text(p_query->'product_ids')))
      and (nullif(p_query->>'slug','') is null or p.slug=p_query->>'slug')
  ), holds as (
    select ri.variant_id,sum(ri.quantity) as held
    from public.stock_reservation_items ri join public.stock_reservations r on r.id=ri.reservation_id
    join public.product_variants v on v.id=ri.variant_id join published p on p.id=v.product_id
    where r.status='active' and r.expires_at>now() group by ri.variant_id
  ), variants as materialized (
    select v.id,v.product_id,v.colour_id,v.size_id,s.name as size_name,s.sort_order,
      greatest(coalesce(i.stock_on_hand,0)-coalesce(h.held,0),0)::integer as available,
      v.price_override
    from public.product_variants v join published p on p.id=v.product_id
    join public.sizes s on s.id=v.size_id left join public.inventory i on i.variant_id=v.id
    left join holds h on h.variant_id=v.id where v.is_active
  ), sales as (
    -- Genuine paid, non-cancelled order snapshots only; never expose order data.
    select v.product_id,sum(oi.quantity) as sold from public.order_items oi
    join public.orders o on o.id=oi.order_id join public.product_variants v on v.id=oi.variant_id
    join published p on p.id=v.product_id
    where o.payment_status='paid' and o.order_status<>'cancelled' group by v.product_id
  ), enriched as (
    select p.*,b.name as brand_name,b.slug as brand_slug,
      coalesce((select sum(v.available) from variants v where v.product_id=p.id),0) as available,
      coalesce(sa.sold,0) as sold,
      coalesce(p.discounted_price,p.base_price) as display_price
    from published p left join public.brands b on b.id=p.brand_id and b.is_active
    left join sales sa on sa.product_id=p.id
  ), filtered as (
    select p.* from enriched p where
      (nullif(p_query->>'search','') is null or position(lower(p_query->>'search') in lower(p.name||' '||p.description||' '||coalesce(p.brand_name,'')))>0)
      and (nullif(p_query->>'category','') is null or exists(select 1 from public.product_categories pc join category_tree t on t.id=pc.category_id where pc.product_id=p.id))
      and (nullif(p_query->>'brand','') is null or p.brand_slug=p_query->>'brand')
      and (nullif(p_query->>'min','') is null or p.display_price>=(p_query->>'min')::numeric)
      and (nullif(p_query->>'max','') is null or p.display_price<=(p_query->>'max')::numeric)
      and (coalesce(p_query->>'availability','')<> 'in-stock' or p.available>0)
      and (coalesce(p_query->>'availability','')<> 'out-of-stock' or p.available=0)
      -- Size and colour must match the SAME active variant.
      and ((nullif(p_query->>'size','') is null and nullif(p_query->>'colour','') is null) or exists(
        select 1 from variants v join public.product_colours c on c.id=v.colour_id
        where v.product_id=p.id and (nullif(p_query->>'size','') is null or v.size_name=p_query->>'size')
          and (nullif(p_query->>'colour','') is null or c.name=p_query->>'colour')
          and (coalesce(p_query->>'availability','')<>'in-stock' or v.available>0)))
      and (collection<>'exclusive-deals' or p.discounted_price is not null)
      and (collection<>'featured-products' or p.is_featured)
      and (collection<>'limited-stock' or p.available between 1 and coalesce((select low_stock_threshold from public.store_settings where id),5))
      and (collection<>'best-sellers' or p.sold>0)
  ), ranked as (
    select p.*,row_number() over(order by
      case when collection='best-sellers' then p.sold end desc nulls last,
      case when ordering='price-asc' then p.display_price end asc nulls last,
      case when ordering='price-desc' then p.display_price end desc nulls last,
      case when ordering='name' then p.name end asc nulls last,
      case when ordering='featured' then p.is_featured end desc nulls last,
      p.created_at desc,p.id) as position from filtered p
  ), selected as (
    select * from ranked order by position limit page_size offset (page_number-1)*page_size
  )
  select jsonb_build_object('total',(select count(*) from filtered),'page',page_number,
    'products',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'slug',p.slug,'description',p.description,
      'base_price',p.base_price::text,'discounted_price',p.discounted_price::text,
      'brand',case when p.brand_name is null then null else jsonb_build_object('name',p.brand_name,'slug',p.brand_slug) end,
      'is_featured',p.is_featured,'available',p.available,
      'colours',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'hex_code',c.hex_code) order by c.sort_order,c.id)
        from public.product_colours c where c.product_id=p.id and exists(select 1 from variants v where v.colour_id=c.id)),'[]'::jsonb),
      'images',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'colour_id',i.colour_id,'alt_text',i.alt_text,'is_main',i.is_main) order by i.is_main desc,i.sort_order,i.id)
        from public.product_images i where i.product_id=p.id),'[]'::jsonb),
      'variants',case when nullif(p_query->>'slug','') is null then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('id',v.id,'colour_id',v.colour_id,'size_id',v.size_id,'size_name',v.size_name,
          'available',v.available,'price_override',v.price_override::text) order by v.sort_order,v.size_name,v.id)
        from variants v where v.product_id=p.id),'[]'::jsonb) end
    ) order by p.position) from selected p),'[]'::jsonb)) into result;
  return result;
end;
$$;

create or replace function public.storefront_context() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'settings',(select jsonb_build_object('business_name',business_name,'address',address,'phone',phone,'email',email,'whatsapp_phone',whatsapp_phone,'maps_url',maps_url,'instagram_url',instagram_url,'facebook_url',facebook_url,
       'opening_hours',opening_hours,'about_title',about_title,'about_body',about_body,'contact_title',contact_title,'contact_body',contact_body) from public.store_settings where id),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug,'parent_id',parent_id) order by name) from public.categories where is_active),'[]'::jsonb),
    'brands',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug) order by name) from public.brands where is_active),'[]'::jsonb),
    'sizes',coalesce((select jsonb_agg(s.name order by s.sort_order,s.name) from public.sizes s where exists(
      select 1 from public.product_variants v join public.products p on p.id=v.product_id where v.size_id=s.id and v.is_active and p.status='active')),'[]'::jsonb),
    'colours',coalesce((select jsonb_agg(c.name order by c.name) from (select distinct c.name from public.product_colours c
      join public.products p on p.id=c.product_id where p.status='active' and exists(select 1 from public.product_variants v where v.colour_id=c.id and v.is_active)) c),'[]'::jsonb),
    'promotions',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'code',p.code,'kind',p.kind,'fixed_amount',p.fixed_amount::text,'percentage',p.percentage::text,'minimum_subtotal',p.minimum_subtotal::text,'maximum_discount',p.maximum_discount::text,'ends_at',p.ends_at,'product_scoped',exists(select 1 from public.promotion_products pp where pp.promotion_id=p.id)) order by p.ends_at,p.id) from public.promotions p where is_active and starts_at<=now() and ends_at>now() and (max_redemptions is null or (select count(*) from public.order_discounts od join public.orders o on o.id=od.order_id where od.promotion_id=p.id and o.order_status not in ('cancelled','rejected') and (o.payment_status='paid' or o.reservation_expires_at>now()))<max_redemptions)),'[]'::jsonb),
    'sections_configured',exists(select 1 from public.homepage_sections),
    'sections',coalesce((select jsonb_agg(jsonb_build_object('key',key,'title',title,'kind',kind,'content',content) order by sort_order,id) from public.homepage_sections where is_active),'[]'::jsonb),
    'banners',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'alt_text',alt_text,'link_path',link_path,'description',description) order by sort_order,id) from public.banners
      where is_active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())),'[]'::jsonb)
  );
$$;

create or replace function public.storefront_image(p_id uuid,p_kind text default 'product') returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when p_kind='product' then (
    select jsonb_build_object('path',i.storage_path) from public.product_images i
    join public.products p on p.id=i.product_id
    where i.id=p_id and p.status='active' and (i.colour_id is null or exists(
      select 1 from public.product_colours c where c.id=i.colour_id and c.product_id=p.id))
  ) when p_kind='banner' then (
    select jsonb_build_object('path',b.storage_path) from public.banners b
    where b.id=p_id and b.is_active and (b.starts_at is null or b.starts_at<=now()) and (b.ends_at is null or b.ends_at>now())
  ) else null end;
$$;


commit;
