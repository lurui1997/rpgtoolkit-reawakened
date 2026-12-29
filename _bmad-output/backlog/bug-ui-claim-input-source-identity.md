---
id: 206
type: bug
title: "A UI claim suppresses an independently held input source"
parent: none
covers: []
after: []
tracker_id: "#5462"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5462
refined: true
hitl: false
risk: medium
severity: P2
---

# A UI claim suppresses an independently held input source

## Description

A UI claim can suppress another held input when the first free-roam tick checks for activation. One gamepad button can suppress a different button on the same device; a semantic source name can collide with a physical key code.

## Reproduction

1. During a board-enter screen, hold an activation source and consume its queued edge.
2. Claim a different activation source with the screen and return on that tick.
3. Actual: the independently held source can be ignored when both gamepad controls use the same device, or when semantic and physical source names collide. Expected: the independent held source activates the target.

## Cause Hypothesis

The held-source exclusion uses a device-level gamepad identifier or an unqualified source string instead of an identity that distinguishes controls and source kinds.

## Acceptance Criteria

1. **Independent gamepad controls**: Given two distinct held confirm controls on one gamepad, when a UI claims one and the script returns on the first free-roam tick, then the other can activate the target.
2. **Distinct source kinds**: Given a held semantic confirm and a separately claimed physical key whose source names coincide, when the script returns on the first free-roam tick, then the semantic source can activate the target.
3. **Claimed input remains consumed**: Given no independent held source, when the UI claims the activation press, then that press does not activate the target. Existing action aggregation and unrelated input behavior remain unchanged.
4. **Regression evidence**: Tests fail on the recorded defects, pass after the fix, and cover both positive and negative controls.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5462
- review — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5443#issuecomment-8200930092
- spec — docs/spec/engine/main-loop-and-startup.md, Reawakened boot held activation
- spec — docs/spec/engine/display-input-audio.md, input actions
- spec — docs/spec/engine/accessibility.md, A11Y-6
