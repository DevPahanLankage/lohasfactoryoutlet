-- Entire validation is rolled back. No Auth identity, business row or Storage
-- object is committed. Unique IDs avoid conflicting with genuine catalogue data.
begin;
set local role service_role;
do $$
declare
 p uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 image_id uuid:=gen_random_uuid(); draft_image uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); parent uuid:=gen_random_uuid();
 b uuid:=gen_random_uuid(); banner_id uuid:=gen_random_uuid(); expired_id uuid:=gen_random_uuid(); cart uuid:=gen_random_uuid(); hold uuid:=gen_random_uuid(); order_id uuid:=gen_random_uuid();
 slug text:='validation-'||p::text; label text:='validation-'||b::text; result jsonb; context jsonb;
begin
 if has_function_privilege('anon','public.storefront_catalogue(jsonb)','EXECUTE')
  or has_function_privilege('authenticated','public.storefront_context()','EXECUTE')
  or has_function_privilege('anon','public.storefront_image(uuid,text)','EXECUTE') then raise exception 'Public RPC grant violation'; end if;
 insert into public.brands(id,name,slug,is_active) values(b,label,label,true);
 insert into public.categories(id,name,slug,is_active) values(parent,slug,slug,true);
 insert into public.categories(id,parent_id,name,slug,is_active) values(cat,parent,slug,slug||'-child',true);
 insert into public.products(id,brand_id,name,slug,status,base_price,discounted_price,is_featured) values(p,b,slug,slug,'active',2500,2000,true),(d,b,slug,slug||'-draft','draft',2500,null,false);
 insert into public.product_categories values(p,cat);
 insert into public.product_colours(id,product_id,name) values(c,p,'Validation black');
 insert into public.sizes(id,name) values(s,slug);
 insert into public.product_variants(id,product_id,colour_id,size_id,sku,is_active) values(v,p,c,s,slug,true);
 insert into public.inventory values(v,1,now());
 insert into public.product_images(id,product_id,storage_path,alt_text,is_main) values(image_id,p,p||'/validation.webp','Validation image',true),(draft_image,d,d||'/validation.webp','Draft image',false);
 result:=public.storefront_catalogue(jsonb_build_object('brand',label));
 if (result->>'total')::integer<>1 or result#>>'{products,0,slug}'<>slug or result::text like '%stock_on_hand%' or result::text like '%storage_path%' then raise exception 'Published projection failed'; end if;
 if (public.storefront_catalogue(jsonb_build_object('slug',slug||'-draft'))->>'total')::integer<>0 then raise exception 'Draft visible'; end if;
 if (public.storefront_catalogue(jsonb_build_object('category',slug))->>'total')::integer<>1 then raise exception 'Descendant category failed'; end if;
 if (public.storefront_catalogue(jsonb_build_object('brand',label,'min','2001'))->>'total')::integer<>0 then raise exception 'Sale price filter failed'; end if;
 result:=public.storefront_catalogue(jsonb_build_object('slug',slug));
 if (result#>>'{products,0,variants,0,available}')::integer<>1 then raise exception 'Public quantity failed'; end if;
 if public.storefront_image(draft_image) is not null or public.storefront_image(image_id) is null or public.storefront_image(image_id,'invoices') is not null then raise exception 'Image publication failed'; end if;
 insert into public.banners(id,title,alt_text,storage_path,is_active,ends_at) values(banner_id,slug,'Validation banner',p||'/banner.webp',true,now()+interval '1 day'),(expired_id,slug,'Expired',p||'/expired.webp',true,now()-interval '1 day');
 if public.storefront_image(banner_id,'banner') is null or public.storefront_image(expired_id,'banner') is not null then raise exception 'Banner schedule failed'; end if;
 context:=public.storefront_context();
 if not exists(select 1 from jsonb_array_elements(context->'banners') x where x->>'id'=banner_id::text)
   or exists(select 1 from jsonb_array_elements(context->'banners') x where x->>'id'=expired_id::text)
   or context->'settings'?'low_stock_threshold' then raise exception 'Public context failed'; end if;
 insert into public.carts(id,guest_token_hash) values(cart,md5(cart::text)||md5(p::text));
 insert into public.stock_reservations(id,cart_id,idempotency_key,expires_at) values(hold,cart,gen_random_uuid(),now()+interval '5 minutes');
 insert into public.stock_reservation_items values(hold,v,1);
 result:=public.storefront_catalogue(jsonb_build_object('slug',slug));
 if (result#>>'{products,0,variants,0,available}')::integer<>0 then raise exception 'Held stock publicly available'; end if;
 update public.stock_reservations set status='released' where id=hold;
 result:=public.storefront_catalogue(jsonb_build_object('slug',slug));
 if (result#>>'{products,0,variants,0,available}')::integer<>1 then raise exception 'Released stock missing'; end if;
 if (public.storefront_catalogue(jsonb_build_object('brand',label,'collection','best-sellers'))->>'total')::integer<>0 then raise exception 'Fabricated sales'; end if;
 insert into public.orders(id,order_number,checkout_key,email,customer_name,phone,shipping_address,delivery_zone_name,subtotal,delivery_fee,grand_total,payment_status)
 values(order_id,'VALIDATION-'||order_id,gen_random_uuid(),'validation@example.invalid','Validation','0700000000','{"line1":"Validation"}','Validation',2000,0,2000,'paid');
 insert into public.order_items(order_id,variant_id,product_name,sku,colour_name,size_name,quantity,unit_price,line_total)
 values(order_id,v,slug,slug,'Validation black',slug,1,2000,2000);
 if (public.storefront_catalogue(jsonb_build_object('brand',label,'collection','best-sellers'))->>'total')::integer<>1 then raise exception 'Paid sales collection failed'; end if;
 update public.products set status='draft' where id=p;
 if public.storefront_image(image_id) is not null then raise exception 'Unpublished image still authorized'; end if;
end;
$$;
reset role;
rollback;
select true as rolled_back_storefront_validation_passed;
