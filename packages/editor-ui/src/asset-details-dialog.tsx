import { ASSET_DETAILS_COMMANDS, foldPath, type AssetDetailsCommandContext, type AssetPresentations, type Presentation, type ProjectLayout } from "@tk-reawakened/editor-model";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { CommandButton, CommandScope, useEditorCommands } from "./command-scope.tsx";

let dialogsMade = 0;

export interface AssetDetailsDialogProps {
  /** The underlying file name, so the creator knows what is being named. */
  readonly fileName: string;
  /** What is shown when no friendly name is set. */
  readonly fallback: string;
  readonly initial: Presentation | null;
  /** Resolves to `null` when saved, or to why it was not. */
  readonly onSave: (next: Presentation) => Promise<string | null>;
  readonly onClose: () => void;
}

export interface AssetDetails {
  /** Open the dialog for the file at `path`, which the list shows as `fileName`. */
  readonly edit: (path: string, fileName: string) => void;
  readonly dialog: JSX.Element | null;
}

/** The friendly-name dialog as a list uses it: read afresh, save, then give the keyboard back to the row. */
export function useAssetDetails(names: AssetPresentations | undefined, layout: ProjectLayout, events: {
  readonly note: (note: string | null) => void;
  readonly returnFocus: (path: string) => void;
}): AssetDetails {
  const [editing, setEditing] = useState<{ path: string; fileName: string; fallback: string; initial: Presentation | null } | null>(null);
  const returnTo = useRef<string | null>(null);

  useEffect(() => {
    if (editing !== null || returnTo.current === null) return;
    const path = returnTo.current;
    returnTo.current = null;
    events.returnFocus(path);
  }, [editing]);

  const edit = (path: string, fileName: string): void => {
    if (names === undefined) return;
    events.note(null);
    // Read this one again, so the dialog starts from what is in the file now.
    void names.load(layout, [path]).then((loaded) => {
      const label = loaded.byPath.get(foldPath(path)) ?? null;
      returnTo.current = path;
      setEditing({ path, fileName, fallback: label?.gameName ?? fileName, initial: label?.presentation ?? null });
    }, () => events.note("Names unavailable"));
  };
  const save = async (next: Presentation): Promise<string | null> => {
    const result = await names!.save(layout, editing!.path, next);
    if (!result.ok) return result.message;
    events.note(result.note);
    return null;
  };

  return {
    edit,
    dialog: editing === null ? null
      : <AssetDetailsDialog fileName={editing.fileName} fallback={editing.fallback} initial={editing.initial} onSave={save} onClose={() => setEditing(null)} />,
  };
}

/** The modal that edits one friendly name and description. A refused save keeps what was typed. */
export function AssetDetailsDialog({ fileName, fallback, initial, onSave, onClose }: AssetDetailsDialogProps) {
  const [friendlyName, setFriendlyName] = useState(initial?.friendlyName ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [id] = useState(() => {
    dialogsMade += 1;
    return `tkr-asset-details-${dialogsMade}`;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    nameRef.current?.focus();
  }, []);

  const apply = (): void => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    void onSave({ friendlyName, description }).then((failed) => {
      if (failed === null) return onClose();
      setBusy(false);
      setProblem(failed);
    }, (error: unknown) => {
      setBusy(false);
      setProblem(String(error));
    });
  };
  // A write under way is left to finish, so its late result cannot close a dialog opened after it.
  const cancel = (): void => { if (!busy) onClose(); };
  const commands = useEditorCommands<AssetDetailsCommandContext>(ASSET_DETAILS_COMMANDS, { busy, apply, cancel });

  return (
    <dialog ref={dialogRef} class="tkr-help-document tkr-asset-details" aria-labelledby={`${id}-title`} onCancel={(event) => { event.preventDefault(); cancel(); }}>
      <CommandScope commands={commands} as="div" class="tkr-asset-details-body">
        <h2 id={`${id}-title`}>Friendly name</h2>
        <p class="tkr-asset-details-file">{fileName}</p>
        <label for={`${id}-name`}>Name</label>
        <input
          ref={nameRef}
          id={`${id}-name`}
          type="text"
          value={friendlyName}
          placeholder={fallback}
          onInput={(event) => setFriendlyName(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); apply(); } }}
        />
        <label for={`${id}-description`}>Description</label>
        <textarea id={`${id}-description`} rows={4} value={description} onInput={(event) => setDescription(event.currentTarget.value)} />
        {problem === null ? null : (
          <div role="alert" class="tkr-asset-details-problem">
            <p>Not saved</p>
            <details><summary>Details</summary><p>{problem}</p></details>
          </div>
        )}
        <div class="tkr-asset-details-actions">
          <CommandButton command="details.apply">Apply</CommandButton>
          <CommandButton command="details.cancel">Cancel</CommandButton>
        </div>
      </CommandScope>
    </dialog>
  );
}
