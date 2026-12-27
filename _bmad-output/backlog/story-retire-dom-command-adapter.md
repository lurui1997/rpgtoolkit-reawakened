---
id: 199
type: story
title: "Retire the DOM-reading command adapter: drop-downs, checkboxes, expanders and submit buttons"
parent: epic-editor-foundation
covers: ["CAP-15", "CAP-18"]
after: []
assignee: ""
tracker_id: "#5437"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5437"
refined: false
hitl: false
risk: medium
---

# Retire the DOM-reading command adapter: drop-downs, checkboxes, expanders and submit buttons

#3748 converted the last `onClick` controls and removed the command check's allow-list. `connectEditorCommands` in `packages/editor-ui/src/editor-commands.ts` still lists the controls no command draws: drop-downs, checkboxes, radio and colour inputs, expanders and form submit buttons (51 `editor-ui` files; the counts are in the issue). ADR 0038 keeps the adapter only until every editor is converted.

First decide which of these are actions that need a declared command, and which are fields that the palette should stop listing (ADR 0038 decision 1 excludes typing into a field).

## Acceptance

The palette lists declared commands and Save only, the command check covers every control kind decided to be an action, and no palette entry that the decision keeps is lost.
