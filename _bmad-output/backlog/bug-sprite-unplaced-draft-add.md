---
id: 218
type: bug
title: "Adding a sprite polygon point discards an unplaced coordinate draft"
parent: none
covers: []
after: []
tracker_id: "#5492"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5492
refined: true
hitl: false
risk: medium
severity: P2
---

# Adding a sprite polygon point discards an unplaced coordinate draft

## Description

An unfinished coordinate retained as unplaced after a polygon import must not disappear when a point is added.

## Reproduction

Leave a coordinate incomplete, import a reordered polygon, then add a polygon point and try to save.

## Acceptance Criteria

1. **Given** an unfinished coordinate becomes unplaced after a polygon import, **when** a polygon point is added, **then** the draft and its warning remain visible.
2. **Given** the unplaced draft remains, **when** Save is requested, **then** the document is not written until the draft is explicitly discarded.
3. **Given** the draft is discarded, **when** Save is requested, **then** the added point is saved.
4. Exercise the shared editor behavior in a focused test and a browser host; VS Code is outside this fix's scope.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5492
- owning story — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/1715
