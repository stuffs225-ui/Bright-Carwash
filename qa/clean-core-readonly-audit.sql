-- Read-only reconciliation; run against the desired database, never writes.
begin transaction read only;
select count(*) as cars, coalesce(sum(gross),0) as revenue, coalesce(sum(cash_paid),0) as cash,
coalesce(sum(card_paid),0) as card,
count(*) filter(where round(gross::numeric,2)<>round((cash_paid+card_paid)::numeric,2)) as collection_mismatches,
count(*) filter(where business_date is distinct from (occurred_at at time zone 'Asia/Riyadh')::date) as business_date_mismatches
from public.entries where deleted_at is null;
select recognition_kind,expense_type,count(*) as records,coalesce(sum(amount),0) as amount
from public.expenses where deleted_at is null group by recognition_kind,expense_type order by recognition_kind,expense_type;
select status,count(*) as records from public.carwash_days group by status;
select status,count(*) as records from public.accounting_months group by status;
select s->>'opening' as opening,s->>'earned' as earned,s->>'paid' as paid,s->>'balance' as balance,
((s->>'opening')::numeric+(s->>'earned')::numeric-(s->>'paid')::numeric=(s->>'balance')::numeric) as reconciled
from (select public.carwash_crew_statement() s) x;
-- Compare only historical days for which original settlement evidence exists.
with daily as (
 select business_date,count(*) cars,sum(cash_paid) cash,sum(card_paid) card
 from public.entries where deleted_at is null group by business_date
)
select count(*) as approved_days,count(s.business_date) as settlement_rows,
 count(*) filter(where s.business_date is null) as missing_settlement,
 count(*) filter(where s.business_date is not null and
 (coalesce(d.cars,0)<>s.cars or coalesce(d.cash,0)<>s.recorded_cash or coalesce(d.card,0)<>s.recorded_card)) as mismatches
from public.carwash_days b left join daily d using(business_date)
left join public.carwash_day_settlements s using(business_date) where b.status='approved';
select count(*) as approved_months,count(*) filter(where not exists(
 select 1 from public.accounting_month_report_versions v where v.month_id=m.id and v.version=m.version)) as missing_snapshot
from public.accounting_months m where m.status='approved';
rollback;
