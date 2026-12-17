Status: ready-for-agent
Feature: patient-portal

# Patient Login and Account Management

## Problem Statement

Patients currently have no way to see their own records. Appointments can be booked online by anyone, but after booking the patient only has an on-screen summary; staff-created walk-in patients have nothing at all. To answer basic questions — "When is my next appointment?", "What did I pay?", "Do I still owe anything?", "Can I get a copy of my receipt?" — patients must contact or visit the clinic, and staff must look everything up for them.

There is also no secure self-service identity for patients: a **Patient** is a clinical record with no login credential, so any future patient access must be designed so that a person's account can only ever expose that one person's records, cancellations never produce printable receipts, and nobody can take over a record by merely knowing a name or phone number.

## Solution

Give every **Patient** an attached **Patient Account**: a login identity, identified by that patient's unique email address, that starts dormant and is activated when the patient sets a first password through an emailed link. Activation happens automatically after an online booking or when staff save a patient record with an email address. Once activated, the patient can sign in to a private portal and see their full record history — upcoming and previous appointments with services availed, payment history, outstanding balance, and downloadable receipts for fully paid bills — and book new appointments while signed in.

## User Stories

1. As a patient who just booked online, I want an activation email sent to the email I booked with, so that I can create my portal login without visiting the clinic.
2. As a patient whom staff registered at the clinic, I want an activation email sent automatically when my record is saved with my email address, so that I can still get portal access without having booked online.
3. As a patient whose email was added or corrected by staff before I have ever signed in, I want a fresh activation email sent to the new address, so that I am not locked out by an old or mistyped address.
4. As a clinic, I want already-activated patients to never receive activation emails again when their record is edited, so that routine record updates do not spam patients with confusing login links.
5. As a patient, I want the activation link to let me set my own first password, so that no temporary or shared password ever exists for my account.
6. As a patient, I want my account to stay unusable until I set a password through the emailed link, so that nobody can sign in as me before I claim the account.
7. As a patient whose activation link expired, I want to request a new set-password link from the portal login page, so that activation can never permanently expire or lock me out.
8. As a patient who forgot my password, I want the same emailed set-password flow as activation, so that there is one familiar recovery path.
9. As a returning patient, I want to sign in with my email and password, with an optional remember-me, so that I can reach my records conveniently on my own device.
10. As a patient, I want repeated failed sign-in attempts throttled, so that guessing my password is impractical.
11. As a patient, I want to see all of my appointments — upcoming, previous, completed, missed, rescheduled, and cancelled — each labelled with its status, so that my history is complete and unambiguous.
12. As a patient, I want to see the services availed on each appointment, so that I can recall what was done at each visit.
13. As a patient, I want to see my payment history across all my bills, including partial payments, so that I can reconcile what I have paid.
14. As a patient whose appointment was cancelled after a payment, I want that payment still visible in my history marked as belonging to a cancelled appointment, so that the money movement is not mysteriously hidden — while understanding no receipt can be issued for it.
15. As a patient, I want my outstanding balance to exclude bills voided by cancellations, so that the amount shown is what I actually still owe.
16. As a patient with a fully paid bill, I want to download and print the receipt for each payment on that bill from the portal, so that I have my own proof of payment without asking staff.
17. As a patient with an unpaid or partially paid bill, I want a clear explanation that receipts become available once the bill is fully paid, so that the absence of a receipt is not confusing.
18. As a patient with a cancelled appointment, I want no receipt offered for that bill at all, so that a cancelled visit can never look like a valid charge.
19. As a patient who activated my account today, I want my entire history on my record visible immediately — including bookings made anonymously online and visits registered by staff before activation — so that activation does not erase my past.
20. As a signed-in patient, I want to book a new appointment from the portal with my email already attached to my account, so that returning online booking does not reject me as a "duplicate email".
21. As an anonymous online booker, I want booking rejected when the email already belongs to a registered patient, with a prompt to sign in instead, so that nobody can book appointments onto someone else's record.
22. As a patient, I want to correct my own phone number, address, and occupation in the portal, so that the clinic holds current contact details without a visit or call.
23. As a patient changing my sign-in email, I want the change completed only after the new address is verified, so that a typo or someone else's inbox can never become my login.
24. As a patient, I understand my legal name and age remain staff-controlled clinical record facts, so that my record continues to match clinic documents.
25. As a patient, I want to be unable to see any other patient's appointments, bills, payments, or receipts — including by guessing or altering an address — so that my records are private.
26. As a patient, I want staff and patient sign-ins to be completely separate sessions, so that clinic work and my personal portal never interfere with each other.
27. As staff, I want each patient's email to be unique across patient records, so that an email address identifies exactly one person in the portal.
28. As staff, I want duplicate emails already present in the data surfaced for manual resolution before uniqueness is enforced, so that clinical records are never auto-merged or deleted by a migration.
29. As staff, I want a patient with no email on record to simply have no account yet, so that portal access is created only when a real email address is added to the record.
30. As staff, I want the existing staff sign-in and billing workflows unchanged, so that introducing patient accounts does not disturb clinic operations.
31. As a minor patient's parent, I understand for now that my child's appointments continue to be booked anonymously or by staff as today, since guardian-linked accounts are out of scope for this version.
32. As a patient, I want account security emails (activation and password reset) to be the only emails the system sends me in this version, so that the clinic's communications are predictable.

## Implementation Decisions

- **Identity model.** A **Patient** remains the clinical record. A **Patient Account** is a separate login identity attached one-to-one to a Patient and identified by that Patient's unique email address; the account is dormant until its first password is set. One email address identifies exactly one Patient.
- **Authentication architecture.** Patient authentication uses a dedicated patient guard/provider on the Patient record itself, independent of the staff authentication guard and its Fortify flows; staff and patient sessions can coexist in one browser without interfering. This is recorded in ADR 0001.
- **Schema.** Patients gain a nullable password credential (null means dormant / never activated) and remember-token support. The email column becomes unique where present (multiple patients without an email remain allowed). A dedicated patient password-reset token store backs the emailed set-password links, separate from staff reset tokens.
- **Existing-data prerequisite.** Before the unique email constraint lands, existing duplicate emails over patient records are audited and resolved manually by staff. No automated merging or deletion of clinical records is permitted. Staff-side patient creation/editing validates email uniqueness case-insensitively from launch.
- **Accounts for staff-created patients.** Patients with no email have no account. Adding a unique email to a record is the only path to activation eligibility; there is no claiming a record by matching name or phone number in the portal.
- **Activation email triggers.** The set-password email is sent automatically when: a patient books online, staff create a patient with an email, staff add an email to a patient who had none, or staff change the email of a patient whose account is still dormant. It is never sent for unrelated record edits and never to an already-activated account.
- **Unified set-password link.** One emailed link flow serves both first-time activation and forgotten-password reset. Tokens are short-lived (60 minutes, matching standard reset practice) and re-issuable on request from the portal login page; the link goes only to the account's email address. A dormant account therefore can never be permanently locked out, and an activated account's recovery uses the identical flow.
- **Portal entry points.** Patient sign-in, forgot-password, and set-password pages live under a `/patient` namespace, distinct from the staff sign-in. Portal pages are accessible only under the patient guard.
- **Visibility scope.** An activated patient sees the full history of their own Patient record, whenever each record was created: all appointments with their statuses (including cancelled and missed), services availed per appointment, all bills and payments (including payments on voided bills, shown with their cancelled-appointment context), and an outstanding balance that excludes Void Bills.
- **Receipt downloads for patients.** A patient may download/print a receipt only when the bill belongs to their own Patient record and is fully paid — the same gating as staff access. Unpaid and partially paid bills offer no receipt (with an explanatory note); cancelled-appointment (void) bills offer none ever. Patients receive the same frozen per-payment snapshots as staff; a legacy paid bill without a snapshot freezes it on whoever's first download, staff or patient. The patient-facing endpoint enforces ownership (any other patient's bill returns not-found) and the staff receipt endpoint is unchanged.
- **Booking while signed in.** A signed-in patient booking a new appointment from the portal books onto their own Patient record using the account email, bypassing the anonymous duplicate-email rejection. Anonymous public booking keeps its current behaviour: an already-registered email is rejected with a prompt to sign in.
- **Profile editing.** Patients may edit their own phone number, address, and occupation. Changing the sign-in email requires verification at the new address before it becomes the login identifier, and must respect email uniqueness. Legal name and age are not self-editable.
- **Minors.** No guardian-linked accounts in this version: a Patient Account always belongs to the record holder personally. Minor patients' appointments continue through anonymous online booking or staff booking, without portal accounts.
- **Archive.** The patient archive module is not in use, so archive status has no effect on portal access in this version.
- **Email scope.** The only patient emails sent in this version are the unified set-password (activation/reset) emails — plus the email-change verification email required by the profile email-change flow — delivered through the system's configured mail transport. No booking-confirmation, appointment-status, payment, or receipt emails are sent; the portal is where patients check status and obtain receipts.
- **Session security.** Patient sign-in offers remember-me and standard login throttling. Two-factor/passkey enrollment for patients is not offered in this version.

## Testing Decisions

- **One seam:** HTTP feature tests at the patient portal routes plus the touched staff routes (patient creation/editing, public booking, staff billing/receipt access), asserting externally visible behaviour — status codes, rendered page content, redirect targets, database state (credential set or still dormant, email uniqueness, token creation), and outgoing mail — rather than controller internals.
- Good tests exercise the scenarios a panel or auditor would probe: activation only via the emailed link, dormant accounts cannot sign in, reset/activation link re-issuance, automatic activation mail firing and not firing, duplicate-email prevention, full-history visibility after activation, paid-only patient receipt downloads with ownership enforcement, void bills yielding no receipt, signed-in booking bypassing the anonymous duplicate block while anonymous booking stays blocked, and profile/email-change rules.
- Prior art: the existing billing receipt, duplicate-email booking, adjusted/paid-bill guard, and daily-slots feature tests, and the staff notification/mail assertions in the authentication test suite.

## Out of Scope

- Guardian/parent accounts and any linking of a minor's record to another person's account.
- Patient self-service cancellation or rescheduling of appointments (staff-handled in this version; cancellation has billing side-effects to design separately).
- Booking-confirmation, appointment status-change, payment-made, and receipt-by-email notifications.
- Open self-registration that creates a Patient Account without an existing Patient record, and claiming records by name/phone matching.
- Two-factor authentication or passkeys for patient accounts.
- Any portal-access rule based on patient archival, while the archive module is unused.
- Changes to staff authentication, staff receipt access rules, or the paid/cancelled receipt gating decided in the billing receipts work.

## Further Notes

- Design decisions were reached in a grilling session (Q1–Q23, all accepted as recommended except the automatic staff-triggered activation email, which was explicitly chosen over a manual invite button). ADR 0001 records the separate-guard authentication decision and its rejected alternatives; **Patient** and **Patient Account** are defined in the project glossary.
- This supersedes exactly one earlier decision from the billing receipts work: receipts are no longer staff-only *for fully paid bills*; the paid-only gate and the never-printable rule for void bills carry over unchanged.
- The existing anonymous duplicate-email booking block is retained and now has its intended release valve: signed-in portal booking.
- Launch prerequisite: the duplicate/null email audit over existing patient records must be resolved before the unique email constraint is applied.
- Mail infrastructure note: the configured mail transport uses a verified sending domain, so activation/reset emails can be delivered once this feature exists; until then no code path sends email to patients.
