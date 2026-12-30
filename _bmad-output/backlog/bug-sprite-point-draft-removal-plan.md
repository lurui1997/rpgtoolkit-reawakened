---
title: "Sprite point removal misplaces coordinate drafts"
ticket: 215
status: in-review
---

## Goal

Keep each unfinished coordinate with its polygon point when an earlier point is removed; preserve the existing queued-coordinate behavior.

## Code Map

- `packages/editor-ui/src/sprite-view.tsx`: acknowledge queued polygon edits and track point drafts.
- `packages/editor-ui/test/sprite-view.test.ts`: exercise delayed and refused edits, removal, and save against the real sprite document and memory host.

## Design Notes

After successful removal, discard drafts on the removed point and shift later draft keys only if the acknowledged geometry is still present. A refused, undone, or no-op removal leaves drafts untouched. When an external polygon change makes point identity uncertain, retain the text as an unplaced draft, explain the problem, and refuse saving until it is discarded. Compare each polygon against its acknowledged and pending local geometry, including same-count changes, and cancel queued point edits whose target geometry changed without detaching newer drafts. Fence coordinate input during import until the imported geometry is rendered; surface unfinished drafts from changed polygons as unplaced, then allow editing and saving. A drag started before a geometry change must not move or add a point after the change. A late acknowledgement must not overwrite the baseline after Undo. Discard must not focus a coordinate on another polygon.

## Verification

Run the sprite-view tests, including a drag spanning a reordered import, stale input, import-to-edit-to-save, removal, queued correction, fresh-draft, late-acknowledgement undo, same-count reorder, external shift, no-op, cross-polygon focus, and save cases. The original stale-snapshot regression was also perturbed and failed on the edited coordinate before restoration.
