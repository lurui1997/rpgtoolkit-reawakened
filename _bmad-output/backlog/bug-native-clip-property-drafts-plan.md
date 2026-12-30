---
ticket: 216
status: blocked
---

# Native clip field drafts: host lifecycle investigation

## Observed at revision 13865e19b1c9568ee95a95aefc8c3c749eac8cad

The real vscode.dev host proof was extended locally and run against the built editor extension. With delay `0.08`, typing `0.125` and using workbench File: Save wrote `0.125` to the file. After applying `0.2`, typing invalid `-1` and invoking File: Revert File left `-1` visible while the file still held `0.125`. Invoking File: Save left that field and the file unchanged. Closing and reopening the clean editor showed `0.125`; the `-1` draft was gone without a close confirmation. The earlier assertion that Revert should show `0.125` failed on the actual host. The exploratory passing proof asserted the observed behavior only; it is not a regression acceptance test.

Run from the worktree after `pnpm exec tsc -b packages/host-vscode` and `pnpm --dir extensions/editor build`:

```sh
TKR_VSCODE_NATIVE_CLIP_PROOF=1 node tools/editor-vscode-test/run.mjs --extension extensions/editor --workspace docs/spec/examples/game --game Main/example.gam
```

The retained proof contains the desired Revert assertion and currently fails. The existing host proof does not cover the unapplied field lifecycle.

## Contract needed

- A typed value must not disappear on Save, Revert, or close without a deliberate choice; the file must not be represented as containing text it does not contain.
- VS Code's text document remains authoritative and its undo history remains native (ADR 0022 D2). The 2026-12-23 D16 amendment says this form commits on field departure, not every keystroke. D3.6 requires confirmation of possible loss.
- A save that cannot include a held value must visibly identify it as unsaved. A successful revert or explicit discard must not leave the discarded value shown. A close must either obtain the required confirmation or preserve and offer the actual draft for recovery.

## Why the existing seams do not settle it

`usePropertyFields` registers held work with `PendingEdits` and the in-view Save settles it. The VS Code `CustomTextEditorProvider` delegates text save, dirty state, undo and hot-exit backup to `TextDocument`, not that pending-work registry. A clean document with a view-only draft is not selected as dirty for native close/Save All; a close delivers `WebviewPanel.onDidDispose` after disposal, not a cancellable before-close event. The binary `CustomEditorProvider`'s `backupCustomDocument` and `revertCustomDocument` callbacks are not part of `CustomTextEditorProvider`.

Webview `setState` survives a hidden webview but is destroyed with its panel, so it is not a closed-tab backup. A separate extension-storage journal could receive draft updates via asynchronous messages, but a user can close before the last message or storage update is acknowledged; the supported text-editor API does not expose a before-close barrier. Warning during `onWillSaveTextDocument` cannot cover a clean document that VS Code does not save, cannot veto a save, and cannot itself guarantee recovery. A journal therefore needs a deliberately specified acknowledged-input/close protocol and evidence for its failure behavior; no existing implementation establishes one.

## Decision required

Choose how to reconcile D2, the commit-on-leave rule, and D3.6: either authorize representing intermediate field input in the authoritative `TextDocument` as it is typed (and define temporary-invalid source and undo behavior), or amend the lifecycle promise to a specifically bounded external-recovery contract with an acceptable way to handle unacknowledged input and failed persistence. Neither an unacknowledged journal nor silent discard establishes the current promise. Preserve the existing issue and do not claim this investigation closes it.

References: https://code.visualstudio.com/api/extension-guides/custom-editors and https://code.visualstudio.com/api/extension-guides/webview#persistence.
