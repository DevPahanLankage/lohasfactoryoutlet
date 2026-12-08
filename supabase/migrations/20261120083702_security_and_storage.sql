begin;

-- The sole definer helper reads a private membership table, checks the caller's
-- verified identity, and returns only a boolean. No caller-provided identity.
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from private.admin_users where user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_admin() from public, anon, authenticated, service_role;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

create function public.is_admin() returns boolean language sql stable security invoker set search_path = '' as $$
  select private.is_admin();
$$;
revoke all on function public.is_admin() from public, anon, authenticated, service_role;
grant execute on function public.is_admin() to authenticated;

-- Supabase defaults may grant new public objects broadly. Reset explicitly.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema private to service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema private to service_role;
revoke all on all tables in schema private from anon, authenticated, service_role;
grant select, insert, update, delete on private.order_access_tokens to service_role;

do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select private.is_admin()))', t.tablename);
  end loop;
end $$;

-- Public reads only for published catalogue/content; draft children remain hidden.
grant select on public.categories, public.brands, public.products, public.product_categories,
  public.product_colours, public.sizes, public.product_variants, public.product_images,
  public.homepage_sections, public.banners, public.store_settings, public.delivery_zones to anon, authenticated;
create policy public_categories on public.categories for select to anon, authenticated using (is_active);
create policy public_brands on public.brands for select to anon, authenticated using (is_active);
create policy public_products on public.products for select to anon, authenticated using (status = 'active');
create policy public_product_categories on public.product_categories for select to anon, authenticated using (
  exists (select 1 from public.products p where p.id = product_id and p.status = 'active') and
  exists (select 1 from public.categories c where c.id = category_id and c.is_active)
);
create policy public_colours on public.product_colours for select to anon, authenticated using (
  exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
);
create policy public_sizes on public.sizes for select to anon, authenticated using (true);
create policy public_variants on public.product_variants for select to anon, authenticated using (
  is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
);
create policy public_images on public.product_images for select to anon, authenticated using (
  exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
);
create policy public_sections on public.homepage_sections for select to anon, authenticated using (is_active);
create policy public_banners on public.banners for select to anon, authenticated using (
  is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
);
create policy public_settings on public.store_settings for select to anon, authenticated using (true);
create policy public_delivery_zones on public.delivery_zones for select to anon, authenticated using (is_active);

-- Admin CRUD for editorial catalogue/config only. Financial and stock mutations
-- require narrow, authorized server workflows and are deliberately not client APIs.
do $$ declare name text; begin
  foreach name in array array['categories','brands','products','product_categories','product_colours','sizes',
    'product_variants','product_images','homepage_sections','banners','store_settings','delivery_zones','promotions','promotion_products'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', name);
    execute format('create policy admin_insert on public.%I for insert to authenticated with check ((select private.is_admin()))', name);
    execute format('create policy admin_update on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', name);
    execute format('create policy admin_delete on public.%I for delete to authenticated using ((select private.is_admin()))', name);
  end loop;
end $$;

grant select, insert, update on public.customer_profiles to authenticated;
create policy own_profile_select on public.customer_profiles for select to authenticated using (user_id = (select auth.uid()));
create policy own_profile_insert on public.customer_profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_profile_update on public.customer_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.customer_addresses to authenticated;
create policy own_address_select on public.customer_addresses for select to authenticated using (user_id = (select auth.uid()));
create policy own_address_insert on public.customer_addresses for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_address_update on public.customer_addresses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_address_delete on public.customer_addresses for delete to authenticated using (user_id = (select auth.uid()));

-- Do not expose guest hashes, payment references, webhook events, or reservations
-- to customers. Column grants apply even when a SELECT policy would permit rows.
grant select (id, user_id, status, expires_at, created_at, updated_at) on public.carts to authenticated;
create policy own_cart_select on public.carts for select to authenticated using (user_id = (select auth.uid()));
grant select on public.cart_items, public.orders, public.order_items, public.order_discounts, public.invoices, public.order_status_history to authenticated;
create policy own_cart_items on public.cart_items for select to authenticated using (
  exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid()))
);
create policy own_orders on public.orders for select to authenticated using (user_id = (select auth.uid()));
do $$ declare name text; begin
  foreach name in array array['order_items','order_discounts','invoices','order_status_history'] loop
    execute format('create policy own_order_child on public.%I for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())))', name);
  end loop;
end $$;
-- Admin reads use the same session-bound RLS. No authenticated financial writes.
grant select on public.inventory, public.payment_transactions, public.refunds, public.payment_events,
  public.stock_reservations, public.stock_reservation_items to authenticated;

-- Private buckets intentionally hide draft images and invoices. A later server
-- image service must issue signed URLs only after checking publication/ownership.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('catalogue', 'catalogue', false, 10485760, array['image/jpeg','image/png','image/webp','image/avif']),
  ('invoices', 'invoices', false, 10485760, array['application/pdf']);
create policy catalogue_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'catalogue' and (select private.is_admin()));
create policy catalogue_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'catalogue' and (select private.is_admin()));
create policy catalogue_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'catalogue' and (select private.is_admin()))
  with check (bucket_id = 'catalogue' and (select private.is_admin()));
create policy catalogue_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalogue' and (select private.is_admin()));
-- Invoice bucket has no client policies; server ownership checks are mandatory.

revoke all on function private.touch_updated_at(), private.reject_snapshot_change(),
  private.protect_order_snapshot(), private.record_order_status(), private.protect_history() from public, anon, authenticated;

commit;
