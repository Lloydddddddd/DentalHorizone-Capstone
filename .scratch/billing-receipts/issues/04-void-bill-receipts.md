# 04: Void Bill receipts

**What to build:** When a bill with recorded payments is voided by an appointment cancellation, its receipts remain printable from View Bill with a VOID watermark and unchanged snapshot amounts, so the paper trail survives for refund/audit questions without looking like a valid charge.

**Spec:** `.scratch/billing-receipts/spec.md`

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [x] Receipts of a voided bill render with a VOID watermark and a not-a-valid-charge note; snapshot content (amounts, status at issue) is unchanged
- [x] A voided bill with recorded payments unlocks its receipts even though it is no longer “paid”
- [x] A voided bill with no payments has nothing to print
