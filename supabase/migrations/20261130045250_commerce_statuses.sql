-- Enum values must commit before later migration statements use them.
alter type public.order_status add value if not exists 'rejected';
alter type public.order_status add value if not exists 'dispatched';
alter type public.order_status add value if not exists 'completed';
alter type public.payment_status add value if not exists 'refund_pending';
-- Historical 'shipped' values are retained; new workflows use 'dispatched'.
