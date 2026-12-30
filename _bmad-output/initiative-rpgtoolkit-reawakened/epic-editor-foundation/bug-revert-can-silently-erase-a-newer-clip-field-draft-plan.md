---
ticket: 11.46
status: in-review
---

# Preserve drafts entered during Revert

Revert may finish reading the old file after the creator has typed new text into a field. Clear only the drafts that existed when Revert was confirmed; keep later text unsaved.

- In `packages/editor-model/src/pending-edits.ts`, let a workspace capture what each participating view may discard when a Revert succeeds, while retaining existing settlement for other callers.
- In `packages/editor-ui/src/field-drafts.tsx`, capture per-field draft generations and discard only unchanged captured drafts after a successful Revert.
- In `packages/editor-model/src/workspace.ts`, capture before the asynchronous read and apply that captured discard only on success. Cancellation and failed reads leave drafts intact.
- In `packages/editor-ui/test/native-clip-view.test.ts`, delay the file read and prove that an old draft is discarded, a newer invalid delay remains visible and unsaved, and the file stays unchanged. Check the existing cancel and ordinary Revert coverage as well.

The issue is P1: unsaved work disappears through Revert. The change is high risk because it affects the shared editor lifecycle; independent review is required.

The focused clip and shared Revert tests passed, including a held-read failure and a later edit in the same field. The Chromium editor proof passed with a held real file read and unchanged backing bytes. Other independently implemented draft participants were not tested or changed.
