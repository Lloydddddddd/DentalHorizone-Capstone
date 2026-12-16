# 06: Profile editing & verified email change

**What to build:** A signed-in patient can edit their own phone number, address, and occupation. Changing the sign-in email starts a verification flow: the change completes only after the new address is verified through an emailed link, respecting email uniqueness, and then becomes the login identifier. Legal name and age are not self-editable and remain staff-controlled.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Patient can update phone, address, and occupation, and sees the saved values
- [x] Submitting a new email sends a verification link to the new address and does not change the login identifier yet
- [x] Following the verification link completes the change; the old email no longer signs in and the new email does
- [x] An email already belonging to another patient cannot be taken, with a clear validation error
- [x] Name and age cannot be changed through the portal profile form
- [x] Expired or invalid verification links are rejected without changing the email
