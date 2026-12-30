---
id: 209
type: bug
title: "Windows desktop Save All status remains stale"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5458"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5458"
refined: true
hitl: false
risk: medium
severity: P2
---

# Windows desktop Save All status remains stale

On Windows, the desktop tracer edits a copied game and invokes Save All. One CI run retained the earlier Save As status instead of reporting the save. The file check did not run. The command may not have run, saving may have stalled, or status may have been overwritten; the cause is unknown.

## Acceptance

- [ ] Capture enough evidence on Windows to distinguish command dispatch, edit settlement, writing and status reporting.
- [ ] If the evidence demonstrates a defect, fix it and test the observed failure. Otherwise record the missing evidence without claiming a cause.
- [ ] Do not disclose user data or credentials in diagnostics.

## References

- Issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5458
