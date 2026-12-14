# 01: First receipt end-to-end

**What to build:** Staff can print a frozen Receipt for a payment on a fully paid bill, from inside View Bill's payments section. Recording the payment atomically freezes its snapshot; the print page shows clinic identity, patient name + phone, all line items, totals, and that payment highlighted with cumulative paid and balance-after.

**Spec:** `.scratch/billing-receipts/spec.md`

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Recording a payment atomically creates one immutable receipt snapshot for that payment (clinic identity from dedicated clinic config, patient name/phone, bill number/date, line items with name/description/quantity/unit price/subtotal/teeth, subtotal/discount/total, payment date/method/amount, cumulative paid, balance-after)
- [x] Receipt numbers are deterministic and unique: `DH-{billing year}-{bill ID padded to six}-P{sequence}`
- [x] View Bill's payments section offers a print link per payment, opening a print-optimized page staff can save as PDF from the browser (staff-authenticated only)
- [x] A payment without a snapshot (pre-feature paid bills) freezes on first download; reprints serve the identical snapshot, unlimited times
- [x] Cross-bill payment URLs and unauthenticated requests cannot reach a receipt
- [x] Feature tests at the staff billing HTTP seam cover atomic freeze, content, numbering, legacy freeze, reprint identity, and 404 isolation (the gating and void behaviours are completed by tickets 02 and 04)
