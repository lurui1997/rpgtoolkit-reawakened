---
title: "BASIC DEMO battle programs report unknown special"
ticket: 208
status: done
---

## Completion

Fixed by [PR #5469](https://github.com/tk-reawakened/rpgtoolkit-reawakened/pull/5469), merged as `dfee49be17fa6e5645b9ca29072fc1e051753604`. The checker accepts explicitly supplied startup context while retaining context-free unknown-command diagnostics. The affected checker tests and CI gates passed.
