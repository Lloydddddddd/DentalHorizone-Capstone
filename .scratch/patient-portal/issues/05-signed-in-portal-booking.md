# 05: Signed-in portal booking

**What to build:** A signed-in patient can book a new appointment from the portal onto their own Patient record using the account email, bypassing the anonymous duplicate-email rejection. Anonymous public booking keeps its current behaviour: an email already belonging to a registered patient is rejected with a prompt to sign in. No self-service cancellation or rescheduling is offered.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** 03

**Status:** ready-for-agent

- [x] Signed-in patient can submit a portal booking (date/time + services) and it creates the appointment (and unpaid bill) on their own Patient record
- [x] Portal booking requires no email entry and cannot book onto another patient's record, even if parameters are tampered with
- [x] Anonymous booking with an already-registered email remains rejected with a sign-in prompt
- [x] Anonymous booking with a new email still works exactly as before
- [x] No cancel/reschedule self-service actions are added in this ticket
