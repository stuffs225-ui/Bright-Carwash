export type Entry = {
  id: string;
  car_type: string;
  service_type: string;
  cash_paid: number;
  card_paid: number;
  gross: number;
  payment_method: string;
  collection_source?: "direct" | "oil_invoice";
  notes: string | null;
  occurred_at: string;
  worker_name: string | null;
  pending?: boolean;
  shift_id?: string | null;
  business_date?: string | null;
  device_id?: string | null;
  discount_amount?: number;
  list_price?: number;
  customer_phone?: string | null;
  sms_consent?: boolean;
  ready_at?: string | null;
};

export type Expense = {
  receipt_path?: string | null;
  recognition_kind?: string | null;
  id: string;
  crew_business_date?: string | null;
  salary_worker_id?: string | null;
  salary_payment_source?: string | null;
  expense_type: string;
  amount: number;
  notes: string | null;
  occurred_at: string;
};

export type EntryPreset = {
  id: string;
  car_type: string;
  service_type: string;
  amount: number;
  sort_order: number;
  active?: boolean;
};

export type Worker = {
  id: string;
  worker_type?: "worker" | "team";
  hourly_rate?: number;
  name: string;
  active: boolean;
  sort_order: number;
  notes: string | null;
  phone?: string | null;
  job_title?: string | null;
  joined_on?: string | null;
};

export type LedgerEntry = {
  id: string;
  worker_id: string;
  kind: "earning" | "payment";
  amount: number;
  occurred_at: string;
  payment_source: string | null;
  expense_id: string | null;
  notes: string | null;
};

export type WorkerBalance = {
  worker: Worker;
  earned: number;
  paid: number;
  balance: number;
  entries: number;
};

export type LookupItem = {
  id: string;
  name: string;
  color?: string;
};
