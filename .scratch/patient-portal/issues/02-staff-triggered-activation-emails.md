# 02: Staff-triggered activation emails

**What to build:** When staff create a patient with an email, add an email to a patient who had none, or change the email of a patient whose account is still dormant, the patient automatically receives the unified set-password email from ticket 01. Unrelated record edits never trigger mail, and already-activated accounts never receive activation mail.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Staff creating a patient with an email sends the set-password email to that address
- [x] Staff adding an email to an email-less patient sends the set-password email
- [x] Staff changing a dormant patient's email sends a fresh set-password email to the new address
- [x] Editing a patient without changing their email sends nothing
- [x] Editing an already-activated patient's record (including their email) sends no activation email
- [x] A failure to send mail never blocks saving the patient record
