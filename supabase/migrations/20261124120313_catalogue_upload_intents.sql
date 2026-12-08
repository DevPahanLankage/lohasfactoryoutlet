-- Register upload intents before Storage writes; a process crash leaves a retryable
-- job. The delay protects in-flight uploads. Successful record commits cancel intents.
begin;
alter table private.storage_cleanup_jobs add column not_before timestamptz not null default now();
create or replace function public.admin_image_mutation(p_actor_id uuid,p_product_id uuid,p_image_id text,p_payload jsonb,p_delete boolean default false) returns uuid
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
  if not p_delete then delete from private.storage_cleanup_jobs where storage_path=p_payload->>'storage_path'; end if;
  return iid;
end $$;
create or replace function public.admin_queue_unused_image(p_actor_id uuid,p_storage_path text) returns void
language plpgsql security invoker set search_path = '' as $$ begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_storage_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$' or exists(select 1 from public.product_images where storage_path=p_storage_path) then raise exception 'INVALID_INPUT'; end if;
  insert into private.storage_cleanup_jobs(storage_path,not_before) values(p_storage_path,clock_timestamp()+interval '15 minutes') on conflict do nothing;
end $$;
create or replace function public.admin_cleanup_jobs(p_actor_id uuid,p_job_id uuid default null,p_complete boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$ begin
  perform private.assert_catalogue_admin(p_actor_id);
  if p_complete and p_job_id is not null then delete from private.storage_cleanup_jobs where id=p_job_id; end if;
  return coalesce((select jsonb_agg(to_jsonb(j)) from(select id,storage_path from private.storage_cleanup_jobs j where j.not_before<=clock_timestamp() and not exists(select 1 from public.product_images i where i.storage_path=j.storage_path) order by created_at limit 20) j),'[]'::jsonb);
end $$;
commit;
