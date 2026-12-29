---
id: 204
type: bug
title: "Scene placement shows number inputs in the default view"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5445"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5445"
refined: true
hitl: false
risk: low
severity: P2
---

# Scene placement shows number inputs in the default view

## Description

The default scene editor shows Placement X and Placement Y as number inputs. Placement remains possible and movable using the keyboard without those inputs.

## Reproduction

Open a native scene and inspect pack placements. The default view exposes Placement X and Placement Y number fields instead of relying on the canvas.

## Cause Hypothesis

The pack placement controls expose coordinate drafts directly in the default view.

## Acceptance Criteria

1. Given the default scene editor, when the pack placement controls are shown, then Placement X and Placement Y number inputs are absent.
2. Given a pack placement, when a creator uses the keyboard, then they can move it and the resulting scene records the new position.
3. Tests cover both behaviors, or establish with evidence that no change is needed.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5445
