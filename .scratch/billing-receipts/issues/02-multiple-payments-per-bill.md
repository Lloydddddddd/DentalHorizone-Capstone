# 02: Multiple payments per bill

**What to build:** A bill paid in installments freezes one Receipt snapshot per payment at recording time (`P1`, `P2`, … with correct cumulative paid and balance-after each), but none of them are downloadable until the final payment fully pays the bill — then every payment’s receipt unlocks in View Bill.

**Spec:** `.scratch/billing-receipts/spec.md`

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Each partial payment freezes its own snapshot with the balance remaining after it
- [x] Print links are not offered / receipt URLs return not found while the bill is unpaid or partial
- [x] The payment that fully settles the bill unlocks all of the bill’s receipts, each still showing its own moment-in-time totals
