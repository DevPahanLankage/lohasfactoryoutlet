begin;
-- Public metadata remains under existing publication/admin RLS. Object locations
-- belong exclusively to guarded server-side media and management services.
revoke select on public.banners from anon,authenticated;
grant select(id,title,description,alt_text,link_path,starts_at,ends_at,sort_order,is_active,created_at,updated_at)
 on public.banners to anon,authenticated;
commit;
