---
id: 213
type: bug
title: "VS Code editors repeat the tab save state"
parent: none
covers: []
after: []
assignee: ""
tracker_id: "#5387"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5387"
refined: true
hitl: false
risk: medium
severity: P2
---

# VS Code editors repeat the tab save state

## Description

Open a document in the VS Code editor and edit it. The document tab and the editor both report whether the document is saved. The editor is not told that the host tab already reports this state.

## Acceptance Criteria

1. Every document editor in VS Code omits its redundant saved and unsaved text while retaining other status and error messages.
2. The VS Code tab exposes the correct saved and unsaved state, including to assistive technology, before and after an edit and save.
3. Existing VS Code proofs use the actual workbench tab for saved and unsaved assertions, and a real-host proof verifies the behavior.
4. Browser and desktop editor behavior remains unchanged.

## Boundaries

The separate delayed-edit and simultaneous-edit defects in the issue comments are outside this ticket.

## References

 - issue — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5387
 - native tab and document state can differ — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/3899
 - separate delayed-edit findings — https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5479
