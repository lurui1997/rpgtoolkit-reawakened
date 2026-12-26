import { GROUP_DIALOG_COMMANDS, type GroupDialogCommandContext, type ProjectGroup } from "@tk-reawakened/editor-model";
import { useEffect, useRef, useState } from "preact/hooks";
import { CommandButton, CommandScope, useEditorCommands } from "./command-scope.tsx";

let dialogsMade = 0;

/** What the dialog asks: where a file goes, or what a group is called. */
export type GroupDialogRequest =
  | { readonly type: "move"; readonly fileName: string; readonly groups: readonly ProjectGroup[]; readonly current: string | null }
  | { readonly type: "new" }
  | { readonly type: "rename"; readonly name: string };

export interface GroupDialogAnswer {
  /** The chosen existing group, or `null` for none. Ignored when `name` is set. */
  readonly group: string | null;
  /** A group name typed here; empty when none was. */
  readonly name: string;
}

export interface GroupDialogProps {
  readonly request: GroupDialogRequest;
  /** Resolves to `null` when saved, or to why it was not. */
  readonly onSave: (answer: GroupDialogAnswer) => Promise<string | null>;
  readonly onClose: () => void;
}

const TITLES = { move: "Move to group", new: "New group", rename: "Rename group" } as const;

/** The modal behind the drawer's group commands (#3185). A refused save keeps what was typed. */
export function GroupDialog({ request, onSave, onClose }: GroupDialogProps) {
  const [group, setGroup] = useState(request.type === "move" ? request.current ?? "" : "");
  const [name, setName] = useState(request.type === "rename" ? request.name : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLSelectElement & HTMLInputElement>(null);
  const [id] = useState(() => {
    dialogsMade += 1;
    return `tkr-group-dialog-${dialogsMade}`;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    firstRef.current?.focus();
  }, []);

  const apply = (): void => {
    if (busy) return;
    if (request.type !== "move" && name.trim() === "") {
      setProblem("A group needs a name.");
      return;
    }
    setBusy(true);
    setProblem(null);
    void onSave({ group: group === "" ? null : group, name: name.trim() }).then((failed) => {
      if (failed === null) return onClose();
      setBusy(false);
      setProblem(failed);
    }, (error: unknown) => {
      setBusy(false);
      setProblem(String(error));
    });
  };
  const cancel = (): void => { if (!busy) onClose(); };
  const commands = useEditorCommands<GroupDialogCommandContext>(GROUP_DIALOG_COMMANDS, { busy, apply, cancel });

  return (
    <dialog ref={dialogRef} class="tkr-help-document tkr-asset-details" aria-labelledby={`${id}-title`} onCancel={(event) => { event.preventDefault(); cancel(); }}>
      <CommandScope commands={commands} as="div" class="tkr-asset-details-body">
        <h2 id={`${id}-title`}>{TITLES[request.type]}</h2>
        {request.type === "move" ? (
          <>
            <p class="tkr-asset-details-file">{request.fileName}</p>
            <label for={`${id}-group`}>Group</label>
            <select ref={firstRef} id={`${id}-group`} value={group} onInput={(event) => setGroup(event.currentTarget.value)}>
              <option value="">No group</option>
              {request.groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </>
        ) : null}
        <label for={`${id}-name`}>{request.type === "move" ? "Or new group" : "Name"}</label>
        <input
          {...(request.type === "move" ? {} : { ref: firstRef })}
          id={`${id}-name`}
          type="text"
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); apply(); } }}
        />
        {problem === null ? null : (
          <div role="alert" class="tkr-asset-details-problem">
            <p>Not saved</p>
            <details><summary>Details</summary><p>{problem}</p></details>
          </div>
        )}
        <div class="tkr-asset-details-actions">
          <CommandButton command="group.apply">Apply</CommandButton>
          <CommandButton command="group.cancel">Cancel</CommandButton>
        </div>
      </CommandScope>
    </dialog>
  );
}
