-- Reuse the existing private evidence bucket so expense receipts are backed up
-- alongside other evidence and inherit the existing owner/manager access rules.
alter table public.expenses
 add column if not exists receipt_path text
 check (receipt_path ~ '^expense/[0-9a-f-]{36}\.(jpg|png|webp)$');
