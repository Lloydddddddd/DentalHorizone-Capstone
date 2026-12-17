Status: ready-for-agent
Feature: billing-receipts

# Printable and Downloadable Billing Receipts

## Problem Statement

When a patient pays, the clinic has no billing receipt to hand them. The only receipt-like document today is the browser-generated booking JPG shown after an online appointment request, which is created instantly from form data, is not tied to any bill or payment, and proves nothing about money received.

Staff therefore cannot issue proof of payment at the counter, patients who paid in installments have no document linking their payments to their bill, and any attempt to reconstruct "what did this payment cover?" after the fact depends on mutable live records (edited patient details, renamed or deleted services) rather than the facts at payment time.

## Solution

When a bill becomes fully paid, the clinic creates its single **Receipt**: a frozen, printable document capturing the bill exactly as it was at the final payment, with a history of every payment made on the bill. The receipt is downloadable by staff (and by the owning patient in the portal) once the bill is fully paid, is printed from a print-optimized page (browser Save-as-PDF), and is reprinted identically on demand. The patient receives their printed copy at the clinic.

## User Stories

1. As clinic staff recording a payment, I want a receipt snapshot frozen at that moment, so that the proof of payment can never be rewritten by later edits.
2. As a patient who just paid, I want a printed receipt for my payment, so that I have proof of the amount, method, and date.
3. As a patient paying in full, I want one receipt for my settled bill listing every payment I made (including earlier partial payments with their dates), so that I have a single complete proof.
4. As a patient who paid only partially, I understand no receipt is issued yet, and staff can explain my remaining balance from the bill on screen.
5. As clinic staff, I want receipts available only after a bill is fully paid, so that nobody mistakes an interim payment proof for a settled bill.
6. As clinic staff, I want to print a receipt from inside View Bill's payments section, so that reprints and lost-copy requests are handled where the payment history already lives.
7. As clinic staff, I want to reprint the identical receipt many times, so that a lost patient copy can be replaced without creating a new document.
8. As clinic staff, I want the receipt to carry a deterministic, unique number derived from the bill, so that I can quote it over the phone or in the audit trail.
9. As clinic staff, I want a receipt frozen at payment time to keep its audit value after the bill is voided by a cancellation, while never being printable or downloadable once the bill is void, so that a cancelled appointment cannot produce a document that looks like a valid charge.
10. As a patient, I want my receipt to show the clinic's name and contact details, so that I know who received my payment and how to reach them.
11. As a patient, I want my receipt to show my name and phone number, so that the document is clearly mine.
12. As a patient, I want my receipt to itemize every service charged, including additional charges added during the visit, so that I can verify each amount.
13. As a patient, I want tooth numbers shown next to services where they were recorded, so that multi-tooth work is unambiguous.
14. As a patient, I want my receipt to show quantities, unit prices, and line subtotals, so that the arithmetic can be checked line by line.
15. As a patient, I want my receipt to show the subtotal, discount, and total, so that the bill total is transparent.
16. As a patient, I want my receipt to highlight the final payment and list the full payment history (date, method, amount for every payment), so that installments are reconciled on one document.
17. As a patient, I want my receipt to show the cumulative amount paid and balance after each payment in its history, so that I can reconcile installments.
18. As clinic staff, I want pre-existing fully paid bills (paid before receipts existed) to get their receipts frozen on first download, so that historical payments can still be receipted accurately — paid bills are already immutable, so the freeze is faithful.
19. As clinic staff, I want receipt creation to be atomic with payment recording, so that a payment never succeeds without its proof, and a failed receipt never leaves a charge without a document.
20. As an auditor, I want every receipt number to resolve to exactly one bill, so that receipts can be traced to transactions without ambiguity.
21. As clinic staff, I want another bill's or payment's receipt to be unreachable from the wrong bill, so that documents are never mixed up between patients.
22. As clinic staff, I want the receipt page to require staff sign-in, so that financial documents are never publicly accessible by guessing a URL.

## Implementation Decisions

### Receipt model and lifecycle

- One **Receipt** exists per fully paid **Bill** (a bill with three payments has one receipt, created when the third payment settles it). The receipt is created in the same transaction as that final payment: if snapshot creation fails, the payment rolls back (atomic). Partial payments create no receipt.
- The receipt is an **immutable snapshot** captured at the final payment: clinic identity, patient name and phone, bill number and billing date, every bill line item with name, description (extra charges), quantity, unit price, subtotal, and tooth numbers where recorded, bill subtotal, discount, and total, the final payment's date, method, and amount, total paid and final balance, and the full payment history (each payment's date, method, amount, cumulative paid, and balance after it).
- Snapshots are not regenerated or versioned. Reprints serve the identical snapshot indefinitely, for staff and the owning patient, with no reprint limit.
- The receipt for a bill becomes downloadable **only once the bill is fully paid**, via its final payment. While a bill is unpaid or partial, there is no receipt and no download is offered. A voided bill keeps any frozen receipt for audit but it is not downloadable (see void rule below).
- Bills already fully paid before this feature have no snapshot; the first download freezes the bill's single receipt on demand (accurate because paid bills can no longer be adjusted). New bills freeze theirs atomically at the final payment.
- No cashier/receiving-staff field is captured on payments or receipts.

### Receipt numbering

- Receipt numbers are deterministic and internal: bill accounting year and bill ID padded to six digits (e.g. `DH-2026-000025`).
- No accountant-controlled sequential register (e.g. official OR series) is introduced in this version.

### Void bills

- A **Void Bill** (appointment cancelled) keeps its frozen receipt for audit, but it is neither printable nor downloadable: View Bill offers no receipt action and the receipt endpoint returns not found for every payment on the bill. No VOID watermark is needed because no document is issued.
- Voiding does not delete or alter snapshots. Refunds/credits for payments on voided bills remain out of scope (patients are told to contact the clinic).

### Presentation and access

- Receipts are print-optimized HTML pages with a Download/Print action that uses the browser's Save-as-PDF. No server-side PDF library is added in this version; the existing Reports/Audit browser-print pattern is followed.
- Access is staff-only behind the existing signed-in staff billing area. There is no patient self-service download in this version (this branch has no patient portal); patients receive printed copies at the clinic.
- Print triggers live **only inside View Bill's payments section**: the final payment row on a fully paid bill offers its receipt. No receipt button is added to the billing list rows.
- The receipt page requires authentication; requesting a receipt for a payment that does not belong to the bill in the URL returns not found.

### Clinic identity

- Clinic identity comes from a dedicated clinic configuration (name, address, phone, email), read from environment variables with fallbacks to the clinic details currently shown in the site footer (Magsaysay St., Brgy. Miputak, Dipolog City · 0955 176 1691). The mail "from" address is not used as clinic identity.

### Schema changes

- New receipt store: one row per bill (unique bill reference; the settling payment is recorded on it), unique receipt number, the frozen snapshot payload, and an issued-at timestamp.
- No new money columns on bills or payments; bills remain the source of truth and paid bills remain immutable under the existing guards.
- No `recorded_by`/cashier column is added to payments.

### Existing document clarification

- The public booking screen's client-generated appointment JPG is **not** a Receipt in this glossary's sense: it is an ephemeral booking summary produced from form data, unrelated to any payment. This feature does not change it.

## Testing Decisions

- One seam: HTTP feature tests at the staff billing routes — the same seam as the existing billing tests (paid-bill adjustment guards, add/delete service via Adjust Bill). Tests assert externally visible outcomes (status codes, rendered print page content, database state) rather than controller internals.
- Prior art: `tests/Feature/Billing/*` (adjustment/payment state machine, totals recomputation, audit assertions) and the browser-print pattern used by Reports/Audit pages.
- Required coverage:
  - Recording the payment that fully pays a bill creates its one frozen receipt snapshot, atomically (fixed line items, quantities, teeth, extra-charge descriptions, totals, patient name/phone, final payment method/date/amount, and the full payment history with dates, cumulative paid, and balance-after per payment). Partial payments create no receipt.
  - A partial payment has no receipt while the bill is partial; the single receipt appears with the final payment, and earlier payments' receipt URLs return not found.
  - Receipt numbering is deterministic (`DH-{year}-{bill padded}`) and unique per bill.
  - Reprinting serves the identical snapshot even after the live bill's patient details or service catalog change.
  - A pre-existing fully paid bill freezes its single receipt on first download of its final payment.
  - A voided bill's frozen receipt is retained in storage but its receipt URLs return not found (HTML and JSON); a bill voided with no payments has nothing to download.
  - Receipts require staff authentication; a payment from another bill returns not found.
  - Paid-bill immutability still holds end-to-end: no adjustment or further payment can alter a receipted bill.

## Out of Scope

- Patient self-service receipt download (requires the separate patient portal work, not on this branch).
- Server-generated PDF files (v1 is print-optimized HTML saved via the browser).
- Statements of Account for unpaid or partially paid bills.
- Official/compliance sequential receipt registers (e.g. BIR OR series) and accountant-controlled numbering.
- Emailing receipts to patients, SMS delivery, or public receipt links.
- Cashier/received-by attribution on payments or receipts.
- Refunds or credits for payments on voided bills.
- Receipt reissue/versioning after bill changes (paid bills are already immutable; snapshots never change).
- Any change to the public booking appointment JPG summary.

## Further Notes

- Design decisions confirmed during grilling, as amended: one frozen receipt per fully paid bill, created at its final payment and listing the full payment history (superseding the original one-receipt-per-payment model); staff and owning-patient access; print-optimized HTML instead of a PDF library; downloads gated until the bill is fully paid; deterministic internal numbering; clinic identity from dedicated config; frozen snapshot kept but not printable or downloadable once a bill is voided by a cancellation; print trigger only on the final payment row inside View Bill's payments section; patient name + phone on the document; full line detail including quantity and teeth; final-payment highlighting with cumulative totals and per-payment history; no cashier field; on-demand freeze for pre-feature paid bills; atomic snapshot with the final payment; unlimited reprints.
- An ADR may be warranted for the frozen-per-payment snapshot gated until full payment (hard to reverse once paper copies circulate, and surprising without context) — worth writing when implementing.
- Glossary terms **Receipt**, **Bill**, and **Void Bill** are recorded in the root `GLOSSARY.md`.
- No issue tracker is configured in this repository; following the project's local convention, this spec is published as a markdown file with `Status: ready-for-agent`.
