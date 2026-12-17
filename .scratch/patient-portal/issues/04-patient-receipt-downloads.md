# 04: Patient receipt downloads

**What to build:** From the portal, a patient can download/print the frozen per-payment receipt for each payment on their own fully paid bills, using the same snapshots and print page as staff. Unpaid/partially paid bills explain that receipts unlock at full payment; cancelled-appointment (Void) bills offer no receipt at all. Access is ownership-checked and the existing paid-only gate applies; the staff receipt route is unchanged.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** 03

**Status:** ready-for-agent

- [x] Patient can open/download a receipt for a payment on their own fully paid bill (HTML print page and JSON both work)
- [x] A pre-feature paid bill freezes its snapshot on the patient's first download, identically to staff-triggered freezing
- [x] Another patient's bill/payment receipt returns not found for the signed-in patient
- [x] Receipts for unpaid or partially paid bills return not found, and the portal explains receipts unlock at full payment
- [x] Receipts for cancelled (void) bills return not found and no download action is offered
- [x] Staff receipt access and gating are unchanged
