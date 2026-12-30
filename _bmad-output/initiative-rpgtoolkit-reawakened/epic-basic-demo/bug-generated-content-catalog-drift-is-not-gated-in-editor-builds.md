---
type: bug
title: "Generated content catalog drift is not gated in editor builds"
ticket: bug-generated-content-catalog-drift-is-not-gated-in-editor-builds
tracker_id: "#4579"
remote: "https://github.com/tk-reawakened/rpgtoolkit-reawakened/issues/4579"
status: done
---

# Generated content catalog drift is not gated in editor builds

## Symptom, evidence and acceptance

**Symptom.** `tools/content/generate.mjs:92-101` `--check` is not wired into editor builds or required CI, while the release contract says drift fails the build. The new test compares opening file bytes and catalog ids, not embedded manifest text or catalog hashes, so a summary-only change ships stale wizard metadata.

**Proves the fix.** Run the exact generator check after the core build and before packaging each editor distribution; test embedded manifest text and catalog hashes.


## Acceptance gate

Fixed by PR #5487, merged at `d9c330dc9787862514e64174bb5144e1288760f5`. Focused content-gate, embedded-manifest and desktop packaging preparation checks passed; the required CI gate passed. This unlisted leaf carries the existing GitHub tracker id.
