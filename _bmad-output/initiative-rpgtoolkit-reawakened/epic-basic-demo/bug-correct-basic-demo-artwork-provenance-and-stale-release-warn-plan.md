---
title: 'Correct BASIC DEMO artwork provenance'
type: 'bugfix'
ticket: '68'
created: '2026-12-30'
status: 'in-review'
baseline_revision: 'a9cdd1f9b5f5cf82459f3b917d5a789441377eb2'
route: 'oneshot'
route_source: 'auto'
risk: 'medium'
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: []
---
<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">
## Intent
**Problem:** Unrecorded tool metadata causes New Project to call owner-supplied CC0 art a placeholder and not for release, contradicting the owner's direction.
**Approach:** Keep the Demo available; distinguish actual placeholder/uncleared warnings from unknown tool terms. Correct current provenance records and generators without inventing provider, account or terms, then regenerate affected outputs.
</frozen-after-approval>
## Implementation Notes
The owner clarified on 2026-12-30 that supplied artwork is CC0 (#5497). The opening generator records that decision while preserving unrecorded provider, account and terms. Separate warnings report actual placeholders, uncleared licences and unrecorded or unverified terms without inferring one from another. The family manifest still records incomplete provenance and its separate visual review; generated notices, catalog and bundle were refreshed.
## Plan Change Log
## Review Triage Log
- Medium, patched: an uncleared `NOASSERTION` pack with unrecorded terms was incorrectly described as having a dedication. The generic missing-terms notice no longer assumes one; a combined-case regression covers both warnings.
- Medium, patched: the family manifest treated every incomplete provenance record as a release blocker despite the owner's CC0 clarification. Incomplete records remain on their sources; review blockers are tracked separately.
- Medium, patched on re-review: retaining only the family visual blocker also dropped the independent selected-world source and selected-battle sequence reviews. Both remain blockers without treating unrecorded Hero/Mum tool details as a CC0 or artwork-clearance blocker.
## Verification
**Commands:**
- Run focused provenance, manifest and pack tests and generator consistency checks.
