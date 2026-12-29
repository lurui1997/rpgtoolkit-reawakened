---
id: 202
type: bug
title: "A claimed screen press activates a facing NPC"
parent: none
covers: []
after: []
tracker_id: "#5443"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5443
refined: true
hitl: false
risk: medium
severity: P2
---

# A claimed screen press activates a facing NPC

## Description

A press used to close or confirm a script screen can also activate the facing item or program. A claimed press must not activate gameplay targets.

## Reproduction

1. In BASIC DEMO, face Mum and open the phone menu.
2. Press Escape to close it.
3. Actual: Mum's next conversation can start. Expected: only the phone closes.

## Cause Hypothesis

Trigger dispatch can observe a press after a script claims it but before the input queue is pruned.

## Acceptance Criteria

1. Given a script that claims a cancel or confirmation press, when it returns on the same tick, then that press does not activate a facing item or program.
2. Given an unclaimed activation press, when gameplay receives it, then existing activation behavior is preserved.
3. Given the regression tests, when run against the defect and fix, then they fail on the defect and pass on the fix.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5443
- spec — docs/spec/engine/accessibility.md, A11Y-6
- spec — docs/spec/engine/rpgcode-functions.md, Reawakened additions
