-- Read-only catalogue manifest shared by local and remote verification.
with application_tables as (
  select c.oid, n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','private') and c.relkind in ('r','p')
), application_functions as (
  select p.*, n.nspname as schema_name from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' or (n.nspname='public' and (p.proname in ('is_admin','reserve_stock','release_stock','consume_stock') or p.proname like 'admin\_%' escape '\' or p.proname like 'storefront\_%' escape '\' or p.proname like 'commerce\_%' escape '\'))
)
select jsonb_build_object(
  'tables', (select jsonb_agg(to_jsonb(t) - 'oid' order by schema_name, table_name) from application_tables t),
  'columns', (select jsonb_agg(to_jsonb(c) order by table_schema, table_name, ordinal_position) from (
    select table_schema, table_name, column_name, ordinal_position, is_nullable, data_type,
      udt_name, domain_name, numeric_precision, numeric_scale, column_default
    from information_schema.columns where table_schema in ('public','private')
  ) c),
  'constraints', (select jsonb_agg(to_jsonb(c) order by schema_name, table_name, constraint_name) from (
    select t.schema_name, t.table_name, c.conname as constraint_name, c.contype as kind,
      pg_get_constraintdef(c.oid) as definition
    -- PostgreSQL 18 catalogs NOT NULL as constraints; PostgreSQL 17 does not.
    -- NOT NULL is compared independently through columns.is_nullable above.
    from pg_constraint c join application_tables t on t.oid=c.conrelid where c.contype <> 'n'
  ) c),
  'indexes', (select jsonb_agg(to_jsonb(i) order by schemaname, tablename, indexname) from (
    select schemaname, tablename, indexname, indexdef from pg_indexes where schemaname in ('public','private')
  ) i),
  'policies', (select jsonb_agg(to_jsonb(p) order by schemaname, tablename, policyname) from (
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies where schemaname in ('public','private') or (schemaname='storage' and policyname like 'catalogue_admin_%')
  ) p),
  'triggers', (select jsonb_agg(to_jsonb(g) order by schema_name, table_name, trigger_name) from (
    select t.schema_name, t.table_name, g.tgname as trigger_name, pg_get_triggerdef(g.oid) as definition
    from pg_trigger g join application_tables t on t.oid=g.tgrelid where not g.tgisinternal
  ) g),
  'functions', (select jsonb_agg(to_jsonb(f) order by schema_name, function_name, arguments) from (
    select p.schema_name, p.proname as function_name, pg_get_function_identity_arguments(p.oid) as arguments,
      p.prosecdef as security_definer, p.provolatile as volatility, p.proconfig as configuration,
      p.prosrc as source,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as customer_execute,
      has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute
    from application_functions p
  ) f),
  'grants', (select jsonb_agg(to_jsonb(g) order by schema_name, table_name, role_name) from (
    select t.schema_name, t.table_name, r.role_name,
      has_table_privilege(r.role_name,t.oid,'SELECT') as can_select,
      has_table_privilege(r.role_name,t.oid,'INSERT') as can_insert,
      has_table_privilege(r.role_name,t.oid,'UPDATE') as can_update,
      has_table_privilege(r.role_name,t.oid,'DELETE') as can_delete
    from application_tables t cross join (values ('anon'),('authenticated'),('service_role')) r(role_name)
  ) g),
  'column_grants', (select jsonb_agg(to_jsonb(g) order by schema_name,table_name,column_name,role_name) from (
    select t.schema_name,t.table_name,a.attname as column_name,r.role_name,
      has_column_privilege(r.role_name,t.oid,a.attnum,'SELECT') as can_select,
      has_column_privilege(r.role_name,t.oid,a.attnum,'INSERT') as can_insert,
      has_column_privilege(r.role_name,t.oid,a.attnum,'UPDATE') as can_update
    from application_tables t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped
    cross join (values ('anon'),('authenticated'),('service_role')) r(role_name)
  ) g),
  'buckets', (select jsonb_agg(to_jsonb(b) order by id) from (
    select id, public, file_size_limit, allowed_mime_types from storage.buckets where id in ('catalogue','invoices')
  ) b),
  'enums', (select jsonb_agg(to_jsonb(e) order by type_name) from (
    select t.typname as type_name, array_agg(e.enumlabel order by e.enumsortorder) as labels
    from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid
    where n.nspname='public' group by t.typname
  ) e),
  'domains', (select jsonb_agg(to_jsonb(d) order by type_name) from (
    select t.typname as type_name, format_type(t.typbasetype,t.typtypmod) as base_type,
      pg_get_constraintdef(c.oid) as constraint_definition
    from pg_type t join pg_namespace n on n.oid=t.typnamespace
    join pg_constraint c on c.contypid=t.oid where n.nspname='public' and t.typtype='d'
  ) d),
  'sequences', (select jsonb_agg(to_jsonb(s) order by sequencename) from (
    select schemaname, sequencename, data_type::text, start_value, min_value, max_value, increment_by, cycle
    from pg_sequences where schemaname='private'
  ) s)
) as manifest;
