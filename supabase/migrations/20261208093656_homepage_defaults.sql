begin;
create function public.admin_homepage_defaults(p_actor_id uuid,p_sections jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare section jsonb; begin
 perform private.assert_catalogue_admin(p_actor_id);
 if jsonb_typeof(p_sections)<>'array' or jsonb_array_length(p_sections) not between 1 and 12 then raise exception 'INVALID_SECTION';end if;
 -- One-time setup is atomic and cannot race a concurrent first section save.
 lock table public.homepage_sections in share row exclusive mode;
 if exists(select 1 from public.homepage_sections) then raise exception 'HOMEPAGE_CONFIGURED';end if;
 for section in select value from jsonb_array_elements(p_sections) loop
  perform public.admin_store_mutation(p_actor_id,'section',section,false);
 end loop;
end $$;
revoke all on function public.admin_homepage_defaults(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_homepage_defaults(uuid,jsonb) to service_role;
commit;
