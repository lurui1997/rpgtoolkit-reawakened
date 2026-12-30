---
title: "Adding a sprite polygon point discards an unplaced coordinate draft"
ticket: 218
status: in-review
---

## Goal

Keep unplaced coordinate drafts and their save guard until the creator explicitly discards them, including when adding a polygon point.

## Code Map

- `packages/editor-ui/src/sprite-view.tsx`: structural base edits clear placed point drafts after acknowledgement; detached drafts are independently surfaced for explicit discard.
- `packages/editor-ui/test/sprite-view.test.ts`: exercise import, point addition, blocked save and save after discard.
- `tools/browser/tests/editor-web-host.spec.ts`: verify the same behavior in the browser host with real saved bytes.

## Design Notes

Restrict structural cleanup to attached point keys. Detached entries have no point identity and must remain available until discarded. The shared component serves browser and desktop; VS Code is outside this fix's scope.

## Verification

The focused regression failed before the fix because adding the point removed the unplaced warning. Afterward it must retain the warning and prevent writes, then save the added point after explicit discard. Verify the browser host and focused TypeScript and lint checks.
