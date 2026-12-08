-- Read-only preflight. One result document because CLI query returns the last result.
-- Never uses reset, DDL, data writes or customer row reads.
select jsonb_build_object(
  'connection', jsonb_build_object('database', current_database(), 'role', current_user,
    'postgres_version', current_setting('server_version'),
    'migration_history_exists', to_regclass('supabase_migrations.schema_migrations') is not null),
  'schemas', (select jsonb_agg(nspname order by nspname) from pg_namespace
    where nspname not like 'pg_%' and nspname <> 'information_schema'),
  'relations', coalesce((select jsonb_agg(to_jsonb(r)) from (
    select n.nspname as schema_name, c.relname as object_name, c.relkind as object_kind,
      c.relrowsecurity as rls_enabled, pg_get_userbyid(c.relowner) as owner
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private', 'supabase_migrations')
      and c.relkind in ('r', 'p', 'v', 'm', 'S') order by n.nspname, c.relname
  ) r), '[]'::jsonb),
  'functions', coalesce((select jsonb_agg(to_jsonb(f)) from (
    select n.nspname as schema_name, p.proname as function_name,
      pg_get_function_identity_arguments(p.oid) as arguments,
      p.prosecdef as security_definer, pg_get_functiondef(p.oid) as definition
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') order by n.nspname, p.proname
  ) f), '[]'::jsonb),
  'policies', coalesce((select jsonb_agg(to_jsonb(p)) from (
    select schemaname, tablename, policyname, roles, cmd, qual, with_check
    from pg_policies where schemaname in ('public', 'private', 'storage')
    order by schemaname, tablename, policyname
  ) p), '[]'::jsonb),
  'buckets', coalesce((select jsonb_agg(to_jsonb(b)) from (
    select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id
  ) b), '[]'::jsonb),
  'types', coalesce((select jsonb_agg(to_jsonb(t)) from (
    select n.nspname as schema_name, t.typname as type_name, t.typtype as type_kind
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname in ('public', 'private') and t.typtype in ('d', 'e')
    order by n.nspname, t.typname
  ) t), '[]'::jsonb),
  'event_triggers', (select jsonb_agg(to_jsonb(e)) from (
    select evtname as event_trigger, evtevent as event, evtenabled as enabled,
      evtfoid::regprocedure::text as function_name from pg_event_trigger order by evtname
  ) e)
) as inspection;
