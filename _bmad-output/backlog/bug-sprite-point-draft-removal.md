---
id: 215
type: bug
title: "Sprite point removal misplaces coordinate drafts"
parent: none
covers: []
after: []
tracker_id: "#2451"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/2451
refined: true
hitl: false
risk: medium
severity: P2
---

# Sprite point removal misplaces coordinate drafts

## Description

Removing a polygon point must preserve pending edits on the remaining points and must not save a coordinate to the wrong point.

## Reproduction

Leave a later point's coordinate incomplete, then remove an earlier point while its host acknowledgement is delayed. Observe the remaining coordinate fields and try saving.

## Cause Hypothesis

Coordinate drafts use point indices, which change when an earlier point is removed.

## Acceptance Criteria

1. **Given** a coordinate update awaiting acknowledgement, **when** another point is removed, **then** the acknowledged coordinate and other surviving points are preserved.
2. **Given** an incomplete coordinate draft on a later point, **when** an earlier point is removed, **then** the draft remains with its point and is not transferred to another point.
3. **Given** an incomplete draft, **when** save is requested, **then** it does not write until the draft is corrected or discarded; after correction, save writes the intended geometry.
4. **Given** the current code, **when** the reproduction is checked, **then** proof that the expected behavior already holds supersedes the other criteria.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/2451
