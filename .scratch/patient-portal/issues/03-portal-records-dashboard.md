# 03: Portal records dashboard

**What to build:** A signed-in patient sees the full history of their own Patient record: all appointments with statuses (upcoming, previous, completed, missed, rescheduled, cancelled), services availed per appointment, bills and payment history, and their outstanding balance. Records created before activation (anonymous bookings, staff walk-ins) are included. A payment on a bill voided by cancellation remains visible in the cancelled-appointment context, while balances exclude Void Bills. No other patient's data is ever shown.

**Spec:** `.scratch/patient-portal/spec.md`

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Signed-in patient sees all of their appointments with correct statuses and the services availed on each
- [x] Signed-in patient sees their bills and payment history, including partial payments
- [x] A payment made on a later-voided bill is visible and clearly tied to the cancelled appointment
- [x] Outstanding balance shown excludes Void Bills and matches the sum of open bills
- [x] Records predating activation are visible immediately after activation
- [x] Another patient's appointments, bills, amounts, or names never appear; unauthenticated requests redirect to patient login
