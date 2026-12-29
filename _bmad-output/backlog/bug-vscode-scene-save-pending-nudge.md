---
id: 207
type: bug
title: "Native VS Code save can bypass pending scene placement nudges"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5464"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5464"
refined: true
hitl: false
risk: medium
severity: P2
---

# Native VS Code save can bypass pending scene placement nudges

## Description

A save initiated through VS Code outside the scene editor can bypass a pending placement nudge. The nudge may land after the save and leave the scene dirty, so the saved file does not include it.

## Reproduction

1. Open a native scene in the VS Code scene editor and select a pack placement.
2. Move the placement while the host's nudge write is delayed, then request a native VS Code save before the write completes.
3. The save can finish before the movement lands, leaving the new position unsaved.

## Cause Hypothesis

Native VS Code saves do not wait for the scene editor's pending action queue.

## Acceptance Criteria

1. Given a pending placement nudge, when a native VS Code save is requested, then the saved file includes the movement or the user is explicitly told that it did not.
2. A regression test delays the nudge write, requests the native save, and verifies the saved document and dirty state.
3. VS Code save, undo, and external-edit semantics are preserved; edits are not silently discarded.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5464
- review evidence — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5445#issuecomment-8200910910
