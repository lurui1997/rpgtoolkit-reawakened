import { GAME_DRAWER_COMMANDS, listGame, type AssetLabels, type AssetPresentations, type CommandRegistry, type GameDrawerCommandContext, type GameGroup, type Presentation, type ProjectLayout } from "@tk-reawakened/editor-model";
import { foldPath } from "@tk-reawakened/core";
import type { FileSystemService } from "@tk-reawakened/platform-services";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { AssetDetailsDialog } from "./asset-details-dialog.tsx";
import { CommandButton, CommandProvider, dispatchCommandKeys, useCommandContextMenu, useEditorCommands } from "./command-scope.tsx";
import { IconGlyph } from "./icon-action.tsx";
import { NamedLabel, shownName } from "./named-label.tsx";
import { navigatorKindForPath } from "./navigator-kind.ts";

let gamesMade = 0;

export interface GameViewProps {
  readonly fs: Pick<FileSystemService, "list">;
  readonly layout: ProjectLayout;
  /** Open the file; the host's tree does it, so a file reached here and from Files is one document. */
  readonly onOpen: (path: string) => void;
  /** A value that changes when the project's files may have, to read the groups again. */
  readonly version?: unknown;
  /** The document in front, which the list marks when it holds it. */
  readonly openPath?: string | null;
  /** Every group folds when this number changes. */
  readonly collapseRequests?: number;
  /** The last of those requests the list has answered. The owner keeps it, because the list is gone while its panel is hidden. */
  readonly collapseAnswered?: { current: number };
  /** Friendly names and descriptions; without it the list shows file names only. */
  readonly names?: AssetPresentations;
  /** Given the list's own commands while it shows, so the workbench palette can offer them. */
  readonly onCommands?: (commands: CommandRegistry | null) => void;
}

type Editing = { readonly path: string; readonly fileName: string; readonly fallback: string; readonly initial: Presentation | null };

/**
 * The Game view (T-02): the project's files grouped by what they are. Each group is a labelled list; a file with no
 * editor yet is shown as unavailable rather than offered. One file is the tab stop, the open one if the list has it, and
 * the arrow keys move through every file of the open groups.
 */
export function GameView({ fs, layout, onOpen, version, openPath = null, collapseRequests = 0, collapseAnswered, names, onCommands }: GameViewProps) {
  const [groups, setGroups] = useState<readonly GameGroup[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const focus = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<AssetLabels | null>(null);
  const [reloads, setReloads] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<string | null>(null);
  const returnTo = useRef<string | null>(null);
  const menu = useCommandContextMenu(["game.editDetails"], "File actions");
  const [menuAt, setMenuAt] = useState<string | null>(null);

  useEffect(() => names?.subscribe(() => setReloads((count) => count + 1)), [names]);

  useEffect(() => {
    if (names === undefined || groups === null) return undefined;
    let current = true;
    const paths = groups.flatMap((group) => group.files.map((file) => file.path));
    void names.load(layout, paths).then((loaded) => {
      if (current) setLabels(loaded);
    }, (error: unknown) => {
      if (current) setLabels({ byPath: new Map(), problems: [{ title: "Names unavailable", detail: String(error) }] });
    });
    return () => { current = false; };
  }, [names, groups, layout, reloads]);

  // Back to the row the dialog was opened from.
  useEffect(() => {
    if (editing !== null || returnTo.current === null) return;
    const path = returnTo.current;
    returnTo.current = null;
    [...(root.current?.querySelectorAll<HTMLElement>(".tkr-game-file") ?? [])].find((row) => row.dataset.path === path)?.focus();
  }, [editing]);

  const toggleGroup = (kind: string): void => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  useEffect(() => {
    let current = true;
    void listGame(fs, layout).then((listed) => {
      if (!current) return;
      setGroups(listed.groups);
      setProblem(listed.failures.length === 0 ? null : `Could not read ${listed.failures.map((failure) => failure.path).join(", ")}: ${listed.failures[0]!.error.message}`);
    });
    return () => { current = false; };
  }, [fs, layout, version]);

  const ownAnswered = useRef(0);
  const answered = collapseAnswered ?? ownAnswered;
  useEffect(() => {
    if (groups === null || answered.current === collapseRequests) return; // nothing to fold until the first listing arrives
    answered.current = collapseRequests;
    // The heading takes the keyboard while the list still shows: a browser may drop it the moment a list is hidden.
    const held = document.activeElement?.closest("ul")?.closest(".tkr-game-group") ?? null;
    if (held !== null && root.current?.contains(held) === true) held.querySelector<HTMLElement>(".tkr-game-group-toggle")?.focus();
    setCollapsed(new Set(groups.map((group) => group.kind)));
  }, [collapseRequests, groups, answered]);

  // A file that is folded away cannot keep the keyboard; its group can.
  useLayoutEffect(() => {
    const folded = document.activeElement?.closest("ul[hidden]") ?? null;
    if (folded === null || root.current?.contains(folded) !== true) return;
    folded.parentElement?.querySelector<HTMLElement>(".tkr-game-group-toggle")?.focus();
  }, [collapsed]);

  useEffect(() => { if (openPath !== null) setActive(openPath); }, [openPath]);

  useEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    root.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  });

  const files = (groups ?? []).filter((group) => !collapsed.has(group.kind)).flatMap((group) => group.files);
  const current = files.find((file) => file.path === active) ?? files[0] ?? null;
  const move = (from: number, to: number): void => {
    const target = files[Math.max(0, Math.min(files.length - 1, to))];
    if (target === undefined || to === from) return;
    focus.current = true;
    setActive(target.path);
  };
  const [id] = useState(() => {
    gamesMade += 1;
    return `tkr-game-${gamesMade}`;
  });

  const labelOf = (path: string) => labels?.byPath.get(foldPath(path)) ?? null;
  const fileNameOf = (path: string): string => {
    const folder = (groups ?? []).find((group) => group.files.some((file) => file.path === path))?.folder;
    return folder === undefined ? path : path.slice(folder.length + 1);
  };
  const editable = current === null || names === undefined ? null : names.editable(layout, current.path);
  const canEditDetails: true | string = names === undefined ? "Names unavailable here"
    : current === null || editable === null ? "Select a file"
    : editable !== true ? editable
    : labels === null ? "Still reading names" : true;
  const editDetails = (): void => {
    if (current === null || names === undefined) return;
    const path = current.path;
    setNote(null);
    // Read this one again, so the dialog starts from what is in the file now.
    void names.load(layout, [path]).then((loaded) => {
      const label = loaded.byPath.get(foldPath(path)) ?? null;
      returnTo.current = path;
      setEditing({ path, fileName: fileNameOf(path), fallback: label?.gameName ?? fileNameOf(path), initial: label?.presentation ?? null });
    }, () => setNote("Names unavailable"));
  };
  const commands = useEditorCommands<GameDrawerCommandContext>(GAME_DRAWER_COMMANDS, { canEditDetails, editDetails });
  // Not a focus scope: the list sits beside an editor, and holding the keyboard must not hide that editor's commands.
  useEffect(() => {
    if (names === undefined || onCommands === undefined) return undefined;
    onCommands(commands);
    return () => onCommands(null);
  }, [commands, names, onCommands]);
  const save = async (next: Presentation): Promise<string | null> => {
    const result = await names!.save(layout, editing!.path, next);
    if (!result.ok) return result.message;
    setNote(result.note);
    setReloads((count) => count + 1);
    return null;
  };

  return (
    <CommandProvider commands={commands}>
    <section class="tkr-game" aria-label="Game">
      <CommandButton command="game.openSettings" class="tkr-game-file tkr-game-settings" focusableWhenDisabled>
        <IconGlyph icon="settings" />
        <span class="tkr-game-file-name">Game settings</span>
      </CommandButton>
      {groups === null ? <p class="tkr-game-state" role="status">Reading the project…</p> : null}
      {groups !== null && groups.length === 0 ? <p class="tkr-game-state" role="status">This project has no game files yet.</p> : null}
      {problem === null ? null : <p class="tkr-game-problem" role="alert">{problem}</p>}
      {(labels?.problems ?? []).map((found) => (
        <div key={found.title} class="tkr-game-problem" role="alert">
          <details><summary>{found.title}</summary><p>{found.detail}</p></details>
        </div>
      ))}
      {note === null ? null : <p class="tkr-game-state" role="status">{note}</p>}
      <div ref={root} class="tkr-game-groups">
        {(groups ?? []).map((group) => {
          const collapsedGroup = collapsed.has(group.kind);
          const listId = `${id}-${group.kind}`;
          return (
            <div
              key={group.kind}
              class="tkr-game-group"
              role="group"
              aria-label={group.label}
              data-collapsed={collapsedGroup ? "true" : "false"}
            >
              {/* Folding a group and picking a file are navigation, not actions (ADR 0038 decision 1). */}
              <h3>
                <button
                  type="button"
                  class="tkr-game-group-toggle"
                  data-editor-commands="exclude"
                  aria-expanded={!collapsedGroup}
                  aria-controls={listId}
                  onClick={() => toggleGroup(group.kind)}
                >
                  <span class="tkr-nav-chevron" aria-hidden="true"><IconGlyph icon="chevron" /></span>
                  <span class="tkr-game-group-label">{group.label}</span>
                  <span class="tkr-game-group-count">{group.files.length}</span>
                </button>
              </h3>
              <ul id={listId} hidden={collapsedGroup}>
                {group.files.map((file, position) => {
                  const index = files.indexOf(file);
                  const kind = navigatorKindForPath(file.path);
                  const fileName = file.path.slice(group.folder.length + 1);
                  const label = labelOf(file.path);
                  const named = { presentation: label?.presentation ?? null, gameName: label?.gameName ?? null, fallback: fileName };
                  const name = shownName(named);
                  const description = label?.presentation?.description ?? null;
                  const descriptionId = `${listId}-description-${position}`;
                  const spoken = name === fileName ? file.path : `${name}, ${file.path}`;
                  const isCurrent = file.path === current?.path;
                  const isShown = shown.has(file.path);
                  return (
                    <li
                      key={file.path}
                      class="tkr-game-row"
                      data-expanded={isShown ? "true" : undefined}
                      data-dismissed={dismissed === file.path ? "true" : undefined}
                      onPointerEnter={() => setDismissed(null)}
                      onFocusIn={(event) => {
                        // The row that holds the keyboard is the one Shift+F2 acts on, however it got there.
                        setActive(file.path);
                        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDismissed(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Escape" && description !== null) setDismissed(file.path);
                        else dispatchCommandKeys(commands, event);
                      }}
                    >
                      <button
                        type="button"
                        class="tkr-game-file"
                        data-editor-commands="exclude"
                        data-path={file.path}
                        tabIndex={isCurrent ? 0 : -1}
                        aria-current={file.path === openPath ? "true" : undefined}
                        aria-disabled={file.openable ? undefined : true}
                        aria-label={file.openable ? spoken : `${spoken}, no editor for this file yet`}
                        aria-describedby={description === null ? undefined : descriptionId}
                        onClick={() => {
                          setActive(file.path);
                          if (file.openable) onOpen(file.path);
                        }}
                        onContextMenu={(event) => {
                          if (names === undefined) return;
                          setActive(file.path);
                          setMenuAt(file.path);
                          menu.onContextMenu(event);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowDown") { event.preventDefault(); move(index, index + 1); }
                          else if (event.key === "ArrowUp") { event.preventDefault(); move(index, index - 1); }
                          else if (event.key === "Home") { event.preventDefault(); move(index, 0); }
                          else if (event.key === "End") { event.preventDefault(); move(index, files.length - 1); }
                        }}
                      >
                        <IconGlyph icon={kind.icon} />
                        <NamedLabel object={named} />
                        <span class="tkr-nav-kind" aria-hidden="true" data-kind={kind.label} />
                      </button>
                      {description === null ? null : (
                        // Showing a description is disclosure, not an action (ADR 0038 decision 1).
                        <button
                          type="button"
                          class="tkr-game-row-action"
                          data-editor-commands="exclude"
                          tabIndex={isCurrent ? 0 : -1}
                          aria-label={`Show description, ${name}`}
                          aria-expanded={isShown}
                          aria-controls={descriptionId}
                          onClick={() => setShown((previous) => {
                            const next = new Set(previous);
                            if (!next.delete(file.path)) next.add(file.path);
                            return next;
                          })}
                        >
                          <IconGlyph icon="info" />
                        </button>
                      )}
                      {isCurrent && names !== undefined && canEditDetails === true ? (
                        <CommandButton command="game.editDetails" class="tkr-game-row-action" aria-label="Edit friendly name">
                          <IconGlyph icon="draw" />
                        </CommandButton>
                      ) : null}
                      {description === null ? null : <span id={descriptionId} class="tkr-game-description" role="tooltip">{description}</span>}
                      {menuAt === file.path ? menu.menu : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {editing === null ? null : (
        <AssetDetailsDialog fileName={editing.fileName} fallback={editing.fallback} initial={editing.initial} onSave={save} onClose={() => setEditing(null)} />
      )}
    </section>
    </CommandProvider>
  );
}
