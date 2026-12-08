begin;

-- A fixed, read-only public projection. Executable by the trusted server only;
-- browser roles retain their existing RLS and cannot read raw inventory/holds.
create function public.storefront_catalogue(p_query jsonb default '{}'::jsonb)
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

create function public.storefront_context() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'settings',(select jsonb_build_object('business_name',business_name,'address',address,'phone',phone,'email',email) from public.store_settings where id),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug,'parent_id',parent_id) order by name) from public.categories where is_active),'[]'::jsonb),
    'brands',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'slug',slug) order by name) from public.brands where is_active),'[]'::jsonb),
    'sizes',coalesce((select jsonb_agg(s.name order by s.sort_order,s.name) from public.sizes s where exists(
      select 1 from public.product_variants v join public.products p on p.id=v.product_id where v.size_id=s.id and v.is_active and p.status='active')),'[]'::jsonb),
    'colours',coalesce((select jsonb_agg(c.name order by c.name) from (select distinct c.name from public.product_colours c
      join public.products p on p.id=c.product_id where p.status='active' and exists(select 1 from public.product_variants v where v.colour_id=c.id and v.is_active)) c),'[]'::jsonb),
    'sections_configured',exists(select 1 from public.homepage_sections),
    'sections',coalesce((select jsonb_agg(jsonb_build_object('key',key,'title',title,'kind',kind,'content',content) order by sort_order,id) from public.homepage_sections where is_active),'[]'::jsonb),
    'banners',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'alt_text',alt_text,'link_path',link_path) order by sort_order,id) from public.banners
      where is_active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())),'[]'::jsonb)
  );
$$;

create function public.storefront_image(p_id uuid,p_kind text default 'product') returns jsonb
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

revoke all on function public.storefront_catalogue(jsonb),public.storefront_context(),public.storefront_image(uuid,text) from public,anon,authenticated;
grant execute on function public.storefront_catalogue(jsonb),public.storefront_context(),public.storefront_image(uuid,text) to service_role;
-- Filtering/sorting published prices uses the existing fixed precision values.
create index products_storefront_price_idx on public.products ((coalesce(discounted_price,base_price)),id) where status='active';
commit;
