# 01: Patient Account activation via online booking

**What to build:** A patient who books online receives a unified set-password email; following the link lets them set their first password and sign in to the patient portal. Patient credentials live on the Patient record under a separate patient guard (nullable password = dormant account, per ADR 0001), emails are unique per Patient, and dormant accounts cannot sign in. The link flow is the same one later used for password reset, and can be re-issued from the portal login page.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Online booking with an email sends the unified set-password email to that inbox, and the new patient remains dormant (cannot sign in) until the link is used
- [x] The emailed link sets the patient's first password; an invalid or expired token is rejected
- [x] After setting a password, the patient can sign in at the patient login with email + password (remember-me supported, failed attempts throttled)
- [x] Requesting a new link from the portal login page re-issues the same set-password flow (also serves as password reset for activated accounts)
- [x] Email is unique per Patient (case-insensitive), enforced in the database and in staff patient validation; existing duplicate emails are audited and manually resolved before the constraint lands — never auto-merged or deleted
- [x] Staff-facing booking/billing behaviour elsewhere is unchanged
