-- Isolated validation only: every row, including test membership, rolls back.
-- No Auth signup/account session or persistent administrator is created.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $$
declare actor uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); promo uuid:=gen_random_uuid(); section_a uuid:=gen_random_uuid(); section_b uuid:=gen_random_uuid(); banner uuid:=gen_random_uuid();
 state jsonb; stamp text; payload jsonb; path text; code text:='VALIDATE2D_'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
begin
 insert into auth.users(id) values(actor),(outsider);
 insert into private.admin_users(user_id) values(actor);
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
  and p.proname in ('admin_store_data','admin_store_mutation','admin_banner_asset','admin_homepage_defaults')
  and (p.prosecdef or has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')))
 then raise exception 'Management function security mismatch';end if;
 if has_column_privilege('anon','public.banners','storage_path','select') or has_column_privilege('authenticated','public.banners','storage_path','select')
 then raise exception 'Private banner object paths exposed to browser roles';end if;
 if not exists(select 1 from public.homepage_sections) then
  perform public.admin_homepage_defaults(actor,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'key','validate2d-default-'||section_a,'title','Rollback default','kind','text','content','{"body":"Rollback only","limit":4}'::jsonb,'is_active',true,'sort_order',8999)));
 end if;
 begin perform public.admin_store_data(outsider);raise exception 'Missing admin authorization';exception when insufficient_privilege then null;end;
 payload:=jsonb_build_object('id',promo,'name','Rolled-back validation','description','Temporary validation copy','code',code,'kind','fixed','fixed_amount','5.00','percentage',null,
  'minimum_subtotal','100.00','maximum_discount',null,'max_redemptions',10,'starts_at',now()-interval '1 day','ends_at',now()+interval '1 day','is_active',true,'product_ids','[]'::jsonb);
 perform public.admin_store_mutation(actor,'promotion',payload);
 state:=public.admin_store_data(actor);
 if not exists(select 1 from jsonb_array_elements(state->'promotions') x where x->>'id'=promo::text) then raise exception 'Promotion save failed';end if;
 select x->>'updated_at' into stamp from jsonb_array_elements(state->'promotions') x where x->>'id'=promo::text;
 if not exists(select 1 from jsonb_array_elements(public.storefront_context()->'promotions') x where x->>'id'=promo::text) then raise exception 'Active promotion missing';end if;
 perform public.admin_store_mutation(actor,'promotion',payload||jsonb_build_object('updated_at',stamp,'is_active',false));
 if exists(select 1 from jsonb_array_elements(public.storefront_context()->'promotions') x where x->>'id'=promo::text) then raise exception 'Inactive promotion exposed';end if;
 begin perform public.admin_store_mutation(actor,'promotion',payload||jsonb_build_object('updated_at',stamp));raise exception 'Stale edit accepted';exception when raise_exception then if sqlerrm<>'STALE_CONTENT' then raise;end if;end;
 perform public.admin_store_mutation(actor,'section',jsonb_build_object('id',section_a,'key','validate2d-'||section_a,'title','Validation A','kind','text','content','{"body":"Validation text","limit":4}'::jsonb,'is_active',true,'sort_order',9000));
 perform public.admin_store_mutation(actor,'section',jsonb_build_object('id',section_b,'key','validate2d-'||section_b,'title','Validation B','kind','text','content','{"body":"Validation text","limit":4}'::jsonb,'is_active',false,'sort_order',9001));
 if not exists(select 1 from jsonb_array_elements(public.storefront_context()->'sections') x where x->>'key'='validate2d-'||section_a::text)
   or exists(select 1 from jsonb_array_elements(public.storefront_context()->'sections') x where x->>'key'='validate2d-'||section_b::text) then raise exception 'Section visibility failed';end if;
 payload:=jsonb_build_object('id',banner,'title','Validation banner','description','','alt_text','Validation banner image','link_path','/shop','starts_at',null,'ends_at',null,'sort_order',9000,'is_active',false);
 perform public.admin_store_mutation(actor,'banner',payload);
 path:=banner::text||'/'||gen_random_uuid()::text||'.webp';
 perform public.admin_banner_asset(actor,banner,path,false);perform public.admin_banner_asset(actor,banner,path,true);
 select updated_at::text into stamp from public.banners where id=banner;
 perform public.admin_store_mutation(actor,'banner',payload||jsonb_build_object('updated_at',stamp,'is_active',true));
 if public.storefront_image(banner,'banner') is null then raise exception 'Published banner image not authorized';end if;
 if public.admin_store_data(actor)::text like '%'||path||'%' or public.storefront_context()::text like '%'||path||'%' then raise exception 'Private path exposed';end if;
 select updated_at::text into stamp from public.banners where id=banner;
 perform public.admin_store_mutation(actor,'banner',payload||jsonb_build_object('updated_at',stamp,'is_active',true,'starts_at',now()+interval '1 day','ends_at',now()+interval '2 days'));
 if public.storefront_image(banner,'banner') is not null then raise exception 'Future banner image exposed';end if;
 state:=public.admin_store_data(actor)->'settings';
 perform public.admin_store_mutation(actor,'settings',state||jsonb_build_object('about_body','Rolled-back content verification','opening_hours','{"monday":{"state":"closed","opens":"","closes":""}}'::jsonb));
 if public.storefront_context()->'settings'->>'about_body'<>'Rolled-back content verification' then raise exception 'Public settings did not update';end if;
end $$;
rollback;
select true as store_management_transaction_rolled_back;
