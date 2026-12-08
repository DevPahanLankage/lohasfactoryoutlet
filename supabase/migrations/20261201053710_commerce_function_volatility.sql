begin;
-- These readers use wall-clock expiry or call a VOLATILE authorization helper.
-- Keep the labels truthful so the planner never reuses time-sensitive results.
alter function private.commerce_cart_data(uuid) volatile;
alter function public.commerce_cart(uuid,text) volatile;
alter function public.commerce_quote(uuid,jsonb,uuid,text,text) volatile;
alter function private.commerce_assert_order(uuid,uuid,text) volatile;
alter function private.commerce_order_data(uuid) volatile;
alter function public.commerce_order(uuid,uuid,text) volatile;
alter function public.commerce_invoice(uuid,uuid,text,uuid) volatile;
alter function public.admin_commerce_orders(uuid,uuid,integer,text) volatile;
commit;
