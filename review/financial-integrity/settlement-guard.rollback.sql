BEGIN;
DROP TRIGGER IF EXISTS carwash_sales_only_settlement_guard ON public.carwash_day_settlements;
DROP FUNCTION IF EXISTS private.assert_carwash_sales_only_settlement();
COMMIT;
