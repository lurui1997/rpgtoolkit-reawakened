---
id: 216
type: bug
title: "Native clip drafts can bypass VS Code save and revert"
parent: none
covers: []
after: []
tracker_id: "#3172"
remote: https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/3172
refined: true
hitl: false
risk: medium
severity: P2
---

# Native clip drafts can bypass VS Code save and revert

## Description

A native clip property being edited must not silently disappear or be omitted when the author saves, reverts, or closes the editor.

## Reproduction

Open a native clip in VS Code. Change its delay without leaving the input, then use the workbench Save, Revert, or close action. Compare the visible value and the saved file.

## Cause Hypothesis

The workbench text-document lifecycle may run independently of pending visual field edits.

## Acceptance Criteria

1. **Given** a changed delay field, **when** the author saves from VS Code, **then** the file contains the intended value or the author is explicitly told it was not saved.
2. **Given** an unsaved field, **when** the author reverts or discards it, **then** the field and file agree with the retained document and no edit is silently lost.
3. **Given** an unsaved field, **when** the author closes the editor, **then** the author can preserve it or explicitly discard it.
4. A real VS Code host proof exercises the input and workbench actions and checks the backing bytes. Native text document and undo semantics remain intact.
5. **Given** the current code, **when** the reproduction is checked, **then** proof that the expected behavior already holds supersedes the other criteria.

## References

- issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/3172
- parent epic — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/1802
