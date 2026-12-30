---
ticket: 11.46
status: in-review
---

# Preserve drafts entered during Revert

Revert may load a version where a clip field points to a different frame or no longer exists. Fence clip editing during the read so later text cannot land on the wrong target; a failed read leaves the existing draft intact.

- In `packages/editor-model/src/pending-edits.ts`, provide independently releasable locks that coexist with the existing host lock.
- In `packages/editor-model/src/workspace.ts`, hold a lock from the confirmed Revert until its read and view settlement finish, and release it on both success and failure.
- In `packages/editor-ui/src/native-clip-view.tsx`, disable fields and guard stale input or action events during a lock, reporting when an attempted input was not applied.
- In `packages/editor-ui/test/native-clip-view.test.ts`, delay file reads and cover reordered frames, a removed colour key, stale events, a failed read and overlapping locks. Check the existing cancel and ordinary Revert coverage as well.

The issue is P1: unsaved work disappears through Revert. The change is high risk because it affects the shared editor lifecycle; independent review is required.

The focused clip and shared Revert tests passed, including reordered and removed targets, stale events, failed-read retention and overlapping locks. The Chromium editor proof passed with a held real file read and unchanged backing bytes. Other independently implemented draft participants were not tested.
