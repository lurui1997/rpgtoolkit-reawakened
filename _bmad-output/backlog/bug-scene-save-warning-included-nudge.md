---
id: 211
type: bug
title: "Scene save can warn after including a pending nudge"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5473"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5473"
refined: true
hitl: false
risk: medium
severity: P2
---

# Scene save can warn after including a pending nudge

## Description

The native scene-save warning added in #5471 can be a false alarm: a placement nudge pending at will-save can finish before VS Code snapshots the buffer, so the file includes it even though the user is told to save again.

## Acceptance Criteria

1. When the nudge completes before the saved snapshot and the file contains it, do not warn that another save is needed.
2. When the saved file omits a nudge, or cannot be verified, continue to report the risk; do not discard edits or weaken native save, undo, or external-edit behavior.
3. Cover nudge-before-snapshot and nudge-after-snapshot orderings with regression tests, including participant-free Save Without Formatting.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5473
- original issue and review finding — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5464#issuecomment-8205879533
- merged fix — https://github.com/tk-reawakened/rpgtoolkit-reawakened/pull/5471
