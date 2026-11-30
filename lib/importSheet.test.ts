import { describe, expect, it } from "vitest";
import { entryKey, expenseKey, subtractExistingExpenses } from "./importSheet";

describe("entryKey", () => {
  it("matches the same transaction regardless of cash/card split source", () => {
    const a = { occurred_at: "2026-01-05T14:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    const b = { ...a, occurred_at: "2026-01-05T11:30:00Z", cash_paid: 0, card_paid: 25 };
    expect(entryKey(a)).toBe(entryKey(b));
  });

  it("ignores seconds within the same minute", () => {
    const a = { occurred_at: "2026-01-05T14:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    const b = { occurred_at: "2026-01-05T14:30:45+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    expect(entryKey(a)).toBe(entryKey(b));
  });

  it("differs when the total amount differs", () => {
    const a = { occurred_at: "2026-01-05T14:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    const b = { occurred_at: "2026-01-05T14:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 30, card_paid: 0 };
    expect(entryKey(a)).not.toBe(entryKey(b));
  });

  it("differs across different minutes", () => {
    const a = { occurred_at: "2026-01-05T14:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    const b = { occurred_at: "2026-01-05T14:31:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    expect(entryKey(a)).not.toBe(entryKey(b));
  });

  it("matches a historical sheet total for a saved car with missing payment splits", () => {
    const original = { occurred_at: "2025-06-01T10:30:00+03:00", car_type: "سيارة صغيرة", service_type: "غسيل كامل", cash_paid: 25, card_paid: 0 };
    const archived = { ...original, cash_paid: 0, legacy_import_flag: "missing_payment", legacy_reported_total: 25 };
    expect(entryKey(original)).toBe(entryKey(archived));
  });
});

describe("subtractExistingExpenses", () => {
  it("recognizes a source expense after its category changes and keeps a different numbered expense", () => {
    const original = { occurred_at: "2026-01-05T09:00:00+03:00", expense_type: "اخرى", amount: 150, notes: "وايت ماء", legacy_ref: "Expenses:40" };
    const another = { ...original, legacy_ref: "Expenses:41" };
    const classified = { ...original, occurred_at: "2026-01-05T06:00:00Z", expense_type: "مواد استهلاكية" };
    expect(subtractExistingExpenses([original, another], [classified])).toEqual([another]);
  });
});

describe("expenseKey", () => {
  it("matches identical expenses", () => {
    const a = { occurred_at: "2026-01-05T09:00:00+03:00", expense_type: "راتب", amount: 1500 };
    const b = { occurred_at: "2026-01-05T09:00:00+03:00", expense_type: "راتب", amount: 1500 };
    expect(expenseKey(a)).toBe(expenseKey(b));
  });

  it("differs across different expense types", () => {
    const a = { occurred_at: "2026-01-05T09:00:00+03:00", expense_type: "راتب", amount: 1500 };
    const b = { occurred_at: "2026-01-05T09:00:00+03:00", expense_type: "ايجار", amount: 1500 };
    expect(expenseKey(a)).not.toBe(expenseKey(b));
  });
});
