-- Disable direct manual cash movements, preserve trusted server payroll and inventory RPCs.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.carwash_cash_movements FROM anon, authenticated;
DO $check$
BEGIN
 IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) r CROSS JOIN unnest(ARRAY['INSERT','UPDATE','DELETE','TRUNCATE']) p WHERE has_table_privilege(r,'public.carwash_cash_movements',p)) THEN
  RAISE EXCEPTION 'Direct cash movement permission remains';
 END IF;
 IF NOT has_table_privilege('postgres','public.carwash_cash_movements','INSERT') OR NOT has_table_privilege('service_role','public.carwash_cash_movements','INSERT') THEN
  RAISE EXCEPTION 'Server cash movement permission changed';
 END IF;
END $check$;
