---
id: 46
type: bug
title: "Revert can silently erase a newer clip field draft"
parent: epic-editor-foundation
covers: [CAP-15, CAP-18]
after: [3]
tracker_id: "#5491"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5491
refined: true
hitl: false
risk: high
severity: P1
---

# Revert can silently erase a newer clip field draft

## Description

A clip field can lose text typed after Revert started while the file is being read. Newer work must remain visible and unsaved, or editing must be prevented until Revert finishes.

## Reproduction

Open a native clip in the shared web or desktop editor. Start Revert and delay the file read. While that read is pending, type `-1` into the delay field. Release the read. The field changes back to the saved `0.1` without another confirmation.

## Cause Hypothesis

The model checks accepted edit revisions during Revert, but newer view-only drafts are not represented in that revision before the view is reset.

## Acceptance Criteria

1. Given a native clip Revert waiting for a file read, when the creator attempts to type a later clip field draft, then the text remains visible and unsaved or the field cannot be edited until Revert finishes.
2. Cancelled and failed Reverts retain drafts; confirmed Revert still discards the previously confirmed work.
3. A deterministic regression test controls the file read and checks the actual clip field. The test fails on the defect and passes on the fix.
4. If the behavior already holds, recorded proof supersedes the other criteria.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5491
- document lifecycle — docs/adr/0022-shared-editor-authoring-contracts.md

## Notes

This ticket covers the native clip's shared `useFieldDrafts` path. Other independently implemented field-draft participants require their own verification.
