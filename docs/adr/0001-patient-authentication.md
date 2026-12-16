# Patient authentication uses a separate guard on the Patient record

Staff authentication is Fortify on the `web` guard with the `User` model, while patients are clinical records referenced by `appointments.patient_id` and `bills.patient_id`, not staff users. We decided that a **Patient Account** is a login identity on the Patient record itself under a separate `patient` guard/provider (nullable password = dormant until the first password is set via the unified set-password email link, with its own password-reset broker/table), so the portal can authenticate patients without disturbing staff auth or the patient foreign keys.

## Considered Options

- **Reuse the `users` table with a patient role** — rejected: mixes staff and patient sessions/providers behind the existing Fortify `web` guard and `verified` staff middleware, and would require either duplicating clinical identity or re-pointing every patient foreign key.
- **Separate patient accounts table linked 1:1 to Patient** — rejected: duplicates email/password identity that already lives on the patient record, for no additional capability.
