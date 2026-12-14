# 03: Legacy paid bills freeze on print

**What to build:** Bills fully paid before receipts existed get their per-payment snapshots frozen on first staff download (faithful because paid bills are immutable), after which reprints serve the identical snapshot.

**Spec:** `.scratch/billing-receipts/spec.md`

**Blocked by:** 01

**Status:** ready-for-agent

- [x] First print of a pre-feature paid bill’s payment creates and stores its snapshot; subsequent prints reuse it unchanged (same issued-at and content)
- [x] Legacy snapshots reconstruct cumulative paid and balance-after from the bill’s payment history in order
- [x] Concurrent first prints cannot create duplicate snapshots for the same payment
