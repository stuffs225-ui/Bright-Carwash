-- REVIEW ONLY: do not move into automatic migrations until production source
-- is proven and a restored isolated database passes integration tests.
-- This preserves historical settlements and treasury movements.
BEGIN;
CREATE FUNCTION private.assert_carwash_sales_only_settlement() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE v_cash numeric; v_card numeric; v_cars bigint; v_status text;
BEGIN
  SELECT status INTO v_status FROM public.carwash_days WHERE business_date=NEW.business_date FOR UPDATE;
  IF v_status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'Settlement must be created for an open business day';
  END IF;
  SELECT coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0),count(*)
  INTO v_cash,v_card,v_cars FROM public.entries
  WHERE business_date=NEW.business_date AND deleted_at IS NULL;
  IF NEW.recorded_cash IS DISTINCT FROM v_cash
     OR NEW.recorded_card IS DISTINCT FROM v_card
     OR NEW.cars IS DISTINCT FROM v_cars
     OR NEW.expected_cash IS DISTINCT FROM v_cash
     OR NEW.actual_cash IS NULL OR NEW.terminal_card IS NULL
     OR NEW.actual_cash < 0 OR NEW.terminal_card < 0
     OR NEW.cash_difference IS DISTINCT FROM NEW.actual_cash-v_cash
     OR NEW.card_difference IS DISTINCT FROM NEW.terminal_card-v_card
  THEN RAISE EXCEPTION 'Sales-only settlement invariant violated'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER carwash_sales_only_settlement_guard
BEFORE INSERT ON public.carwash_day_settlements FOR EACH ROW
EXECUTE FUNCTION private.assert_carwash_sales_only_settlement();
COMMIT;
-- Deliberately INSERT only; do not rewrite financial history.
