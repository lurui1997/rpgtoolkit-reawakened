---
title: "Visual events: Move up and Move down stay enabled for cards that cannot swap"
ticket: 201
status: done
---

Fixed by #5453, merged as `df16fb8aa1ff80f998d5a9a3fc95ac986bbdf947`, closing #5441.

The focused model and editor tests cover refused unequal-length swaps, the disabled button and palette reasons in both directions, and valid swaps. The Chromium editor proof checks keyboard focus, visible reason, and blocked activation. The required CI gate passed on the merged PR.
