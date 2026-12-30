---
id: 212
type: bug
title: "Limit BASIC DEMO checker exceptions"
parent: none
covers: []
after: []
tracker_id: "#5459"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5459
refined: true
hitl: false
risk: low
severity: P2
---

# Limit BASIC DEMO checker exceptions

## Description

The BASIC DEMO checker regression permits any number of matching `special` diagnostics in either of two known files, hiding additional unresolved calls.

## Acceptance Criteria

1. Permit at most one exact matching diagnostic in each known file, without requiring it to occur.
2. Reject additional diagnostics and unrelated errors.
3. Keep the context-free checker behavior tracked by #5454 visible, independently of the startup-context fix.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5459
