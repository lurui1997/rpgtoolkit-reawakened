---
title: "Adding a sprite polygon point discards an unplaced coordinate draft"
ticket: 218
status: done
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

Merged as c984a162ceb098f6145f0d1606ac8d10449abd0d in PR #5495. The focused regression failed before the fix because adding the point removed the unplaced warning; it passed afterward. Chromium host, TypeScript and lint checks passed. The required CI gate passed; the non-required macOS desktop packaging job did not acquire a runner and did not execute.
