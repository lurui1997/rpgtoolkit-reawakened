---
id: 210
type: bug
title: "Earlier key presses can answer a newly opened modal"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5450"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5450"
refined: true
hitl: false
risk: medium
severity: P2
---

# Earlier key presses can answer a newly opened modal

## Description

An unclaimed Enter or Space pressed before a prompt or message box opens can immediately answer it, preventing the player from seeing the question.

## Acceptance Criteria

1. Given an unclaimed confirm key pressed before a prompt or message box opens, the modal stays open and the earlier key remains available to other consumers.
2. Given a confirm key pressed after the modal opens, the modal accepts it without discarding unrelated input.
3. Modal actions remain scoped to their originating modal ID.

## References

- Issue: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5450
- Modal input rule: `docs/spec/engine/rpgcode-functions.md#e-60`
