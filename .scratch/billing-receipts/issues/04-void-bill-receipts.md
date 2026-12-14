# 04: Void Bill receipts

**What to build:** When a bill with recorded payments is voided by an appointment cancellation, keep its already-frozen receipt snapshots for audit but stop offering them anywhere: View Bill shows no Print receipt action for the cancelled bill, and the receipt endpoint returns not found for every payment on it.

**Spec:** `.scratch/billing-receipts/spec.md`

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [x] View Bill renders no Print receipt action for a cancelled bill and explains that receipts are not issued for a cancelled appointment
- [x] The receipt endpoint returns not found (HTML and JSON) for any payment on a voided bill, even when a frozen snapshot exists
- [x] Frozen snapshots are retained unchanged in storage for audit
- [x] A voided bill with no payments has nothing to print
