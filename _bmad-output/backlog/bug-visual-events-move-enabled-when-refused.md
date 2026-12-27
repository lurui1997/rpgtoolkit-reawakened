---
id: 201
type: bug
title: "Visual events: Move up and Move down stay enabled for cards that cannot swap"
parent: epic-editor-foundation
covers: ["CAP-15", "CAP-18"]
after: []
assignee: ""
tracker_id: "#5441"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/5441"
refined: false
hitl: false
risk: low
---

# Visual events: Move up and Move down stay enabled for cards that cannot swap

Two neighbouring cards with different numbers of lines cannot swap places, yet Move up and Move down are enabled and only say so when pressed.

## Acceptance

The button and the palette command are disabled with that reason whenever the move would be refused, with a test that fails without it.
