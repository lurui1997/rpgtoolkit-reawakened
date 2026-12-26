import { GAME_DRAWER_COMMANDS, listGame, type AssetLabels, type AssetPresentations, type AssetGroupChange, type CommandRegistry, type GameDrawerCommandContext, type GameGroup, type ProjectGroup, type ProjectLayout } from "@tk-reawakened/editor-model";
import { foldPath } from "@tk-reawakened/core";
import type { FileSystemService } from "@tk-reawakened/platform-services";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useAssetDetails } from "./asset-details-dialog.tsx";
import { CommandButton, CommandProvider, dispatchCommandKeys, useCommandContextMenu, useEditorCommands } from "./command-scope.tsx";
import { GroupDialog, type GroupDialogAnswer, type GroupDialogRequest } from "./group-dialog.tsx";
import { IconGlyph } from "./icon-action.tsx";
import { NamedLabel, shownName } from "./named-label.tsx";
import { navigatorKindForPath } from "./navigator-kind.ts";

let gamesMade = 0;

/** A creator group's key in the folded set; a category's key is its kind. */
const groupKey = (id: string): string => `group:${id}`;

/** The heading that last had the keyboard or a tap: a category (`group` null) or one of the creator's groups. */
type Heading = { readonly category: GameGroup["kind"]; readonly group: string | null };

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
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<string | null>(null);
  const menu = useCommandContextMenu(["game.editDetails", "game.moveToGroup"], "File actions");
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const headingMenu = useCommandContextMenu(["game.newGroup", "game.renameGroup", "game.removeGroup"], "Group actions");
  const [heading, setHeading] = useState<Heading | null>(null);
  const [asking, setAsking] = useState<{ readonly request: GroupDialogRequest; readonly change: (answer: GroupDialogAnswer) => AssetGroupChange; readonly back: string } | null>(null);
  const [undoRemoval, setUndoRemoval] = useState<(() => Promise<string | null>) | null>(null);
  const back = useRef<string | null>(null);
  const [removed, setRemoved] = useState<ProjectGroup | null>(null);

  useEffect(() => names?.subscribe(() => setReloads((count) => count + 1)), [names]);
  useEffect(() => setHeading(null), [layout.projectFolder]);

  useEffect(() => {
    if (names === undefined || groups === null) return undefined;
    let current = true;
    const paths = groups.flatMap((group) => group.files.map((file) => file.path));
    void names.load(layout, paths).then((loaded) => {
      if (current) setLabels(loaded);
    }, (error: unknown) => {
      if (current) setLabels({ byPath: new Map(), problems: [{ title: "Names unavailable", detail: String(error) }], groups: [], home: new Map() });
    });
    return () => { current = false; };
  }, [names, groups, layout, reloads]);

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
    setCollapsed((previous) => new Set([...previous, ...groups.map((group) => group.kind)]));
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

  const sectionsOf = (group: GameGroup) => {
    const creators = (labels?.groups ?? []).filter((entry) => entry.category === group.kind);
    const homeOf = (path: string): string | undefined => labels?.home.get(foldPath(path));
    return {
      members: creators.map((creator) => ({ creator, files: group.files.filter((file) => homeOf(file.path) === creator.id) })),
      ungrouped: group.files.filter((file) => !creators.some((creator) => creator.id === homeOf(file.path))),
    };
  };
  // The files in the order they show, so the arrow keys follow the eye.
  const files = (groups ?? []).filter((group) => !collapsed.has(group.kind)).flatMap((group) => {
    const { members, ungrouped } = sectionsOf(group);
    return [...members.filter((member) => !collapsed.has(groupKey(member.creator.id))).flatMap((member) => member.files), ...ungrouped];
  });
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
  const details = useAssetDetails(names, layout, {
    note: setNote,
    // Back to the row the dialog was opened from.
    returnFocus: (path) => [...(root.current?.querySelectorAll<HTMLElement>(".tkr-game-file") ?? [])].find((row) => row.dataset.path === path)?.focus(),
  });
  const editable = current === null || names === undefined ? null : names.editable(layout, current.path);
  const canEditDetails: true | string = names === undefined ? "Names unavailable here"
    : current === null || editable === null ? "Select a file"
    : editable !== true ? editable
    : labels === null ? "Still reading names" : true;
  const editDetails = (): void => {
    if (current !== null) details.edit(current.path, fileNameOf(current.path));
  };
  const categoryOf = (path: string): GameGroup["kind"] | null => (groups ?? []).find((group) => group.files.some((file) => file.path === path))?.kind ?? null;
  const creatorOf = (id: string | null | undefined): ProjectGroup | null => (labels?.groups ?? []).find((entry) => entry.id === id) ?? null;
  const selectedCategory = heading?.category ?? (current === null ? null : categoryOf(current.path));
  const selectedGroup = creatorOf(heading !== null ? heading.group : current === null ? null : labels?.home.get(foldPath(current.path)));
  const ready: true | string = names === undefined ? "Names unavailable here" : labels === null ? "Still reading names" : true;

  const unfold = (key: string): void => setCollapsed((previous) => {
    if (!previous.has(key)) return previous;
    const next = new Set(previous);
    next.delete(key);
    return next;
  });
  // Read again before the dialog closes, so the row is where it now belongs when it takes the keyboard back.
  const organize = async (change: AssetGroupChange): Promise<string | null> => {
    if (names === undefined) return "Names unavailable here";
    const result = await names.organize(layout, change);
    if (!result.ok) return result.message;
    setNote(null);
    setUndoRemoval(() => result.undo);
    if (change.type === "assign" && change.group !== null) unfold(groupKey(change.group));
    setLabels(await names.load(layout, (groups ?? []).flatMap((group) => group.files.map((file) => file.path))));
    return null;
  };
  const moveToGroup = (): void => {
    if (current === null) return;
    const category = categoryOf(current.path);
    if (category === null) return;
    const path = current.path;
    setAsking({
      request: {
        type: "move",
        fileName: fileNameOf(path),
        groups: (labels?.groups ?? []).filter((entry) => entry.category === category),
        current: labels?.home.get(foldPath(path)) ?? null,
      },
      change: (answer) => answer.name === "" ? { type: "assign", path, group: answer.group } : { type: "create", category, name: answer.name, path },
      back: `file:${path}`,
    });
  };
  const addGroup = (): void => {
    if (selectedCategory === null) return;
    const category = selectedCategory;
    unfold(category);
    setAsking({ request: { type: "new" }, change: (answer) => ({ type: "create", category, name: answer.name, path: null }), back: `kind:${category}` });
  };
  const renameGroup = (): void => {
    if (selectedGroup === null) return;
    const { id: group, name } = selectedGroup;
    setAsking({ request: { type: "rename", name }, change: (answer) => ({ type: "rename", id: group, name: answer.name }), back: `group:${group}` });
  };
  const removeGroup = (): void => {
    if (selectedGroup === null) return;
    const { id: group, name, category } = selectedGroup;
    void organize({ type: "remove", id: group }).then((failed) => {
      if (failed !== null) return setNote(failed);
      setHeading(null);
      unfold(groupKey(group)); // a later group may take the same id
      setNote(`Removed group ${name}. Its files are ungrouped.`);
      setRemoved({ id: group, name, category });
      back.current = `kind:${category}`;
    });
  };
  const undoRemoveGroup = (): void => {
    if (undoRemoval === null || removed === null) return;
    const { id: group, name, category } = removed;
    void undoRemoval().then((failed) => {
      if (failed !== null) return setNote(failed);
      // The button goes with the undo, so say what happened and give the keyboard to what came back.
      unfold(category);
      back.current = `group:${group}`;
      setUndoRemoval(null);
      setNote(`Brought back group ${name}.`);
    });
  };
  useLayoutEffect(() => {
    if (asking !== null || back.current === null) return;
    const target = [...(root.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find((element) => element.dataset.key === back.current);
    if (target === undefined) return;
    back.current = null;
    target.focus();
  });

  const commands = useEditorCommands<GameDrawerCommandContext>(GAME_DRAWER_COMMANDS, {
    canEditDetails,
    editDetails,
    canMoveToGroup: ready !== true ? ready : current === null ? "Select a file" : true,
    canAddGroup: ready !== true ? ready : selectedCategory === null ? "Select a category" : true,
    canChangeGroup: ready !== true ? ready : selectedGroup === null ? "Select a group" : true,
    canUndoRemoveGroup: undoRemoval === null ? "No group to bring back" : true,
    moveToGroup,
    addGroup,
    renameGroup,
    removeGroup,
    undoRemoveGroup,
  });
  // Not a focus scope: the list sits beside an editor, and holding the keyboard must not hide that editor's commands.
  useEffect(() => {
    if (names === undefined || onCommands === undefined) return undefined;
    onCommands(commands);
    return () => onCommands(null);
  }, [commands, names, onCommands]);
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
      {undoRemoval === null ? null : <CommandButton command="game.undoRemoveGroup" class="tkr-game-undo">Restore Removed Group</CommandButton>}
      <div ref={root} class="tkr-game-groups">
        {(groups ?? []).map((group) => {
          const collapsedGroup = collapsed.has(group.kind);
          const listId = `${id}-${group.kind}`;
          const { members, ungrouped } = sectionsOf(group);
          const row = (file: GameGroup["files"][number]) => {
                  const position = group.files.indexOf(file);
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
                        setHeading(null);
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
                        data-key={`file:${file.path}`}
                        tabIndex={isCurrent ? 0 : -1}
                        aria-current={file.path === openPath ? "true" : undefined}
                        aria-disabled={file.openable ? undefined : true}
                        aria-label={file.openable ? spoken : `${spoken}, no editor for this file yet`}
                        aria-describedby={description === null ? undefined : descriptionId}
                        onClick={() => {
                          setActive(file.path);
                          setHeading(null);
                          if (file.openable) onOpen(file.path);
                        }}
                        onContextMenu={(event) => {
                          if (names === undefined) return;
                          setActive(file.path);
                          setHeading(null);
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
                      {names === undefined ? null : isCurrent && ready === true ? (
                        // Opening the menu is disclosure, not an action (ADR 0038 decision 1); its items are the commands.
                        // No file name in this label: the row's own button is the one named after the file.
                        <button
                          type="button"
                          class="tkr-game-row-action"
                          data-editor-commands="exclude"
                          aria-label="File actions"
                          aria-haspopup="menu"
                          onClick={(event) => {
                            setHeading(null);
                            setMenuAt(file.path);
                            menu.onContextMenu(event);
                          }}
                        >
                          <IconGlyph icon="more" />
                        </button>
                      ) : (
                        // The same room on every row, so none changes height as the selection moves under the pointer.
                        <span class="tkr-game-row-action" aria-hidden="true" />
                      )}
                      {description === null ? null : <span id={descriptionId} class="tkr-game-description" role="tooltip">{description}</span>}
                      {menuAt === file.path ? menu.menu : null}
                    </li>
                  );
                };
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
                  data-key={`kind:${group.kind}`}
                  aria-expanded={!collapsedGroup}
                  aria-controls={listId}
                  onFocus={() => setHeading({ category: group.kind, group: null })}
                  onClick={() => { setHeading({ category: group.kind, group: null }); toggleGroup(group.kind); }}
                  onContextMenu={(event) => {
                    if (names === undefined) return;
                    setHeading({ category: group.kind, group: null });
                    setMenuAt(group.kind);
                    headingMenu.onContextMenu(event);
                  }}
                  onKeyDown={(event) => dispatchCommandKeys(commands, event)}
                >
                  <span class="tkr-nav-chevron" aria-hidden="true"><IconGlyph icon="chevron" /></span>
                  <span class="tkr-game-group-label">{group.label}</span>
                  <span class="tkr-game-group-count">{group.files.length}</span>
                </button>
                {menuAt === group.kind ? headingMenu.menu : null}
              </h3>
              <ul id={listId} hidden={collapsedGroup}>
                {members.map(({ creator, files: inGroup }) => {
                  const folded = collapsed.has(groupKey(creator.id));
                  const subId = `${listId}-group-${creator.id}`;
                  const selected = heading?.group === creator.id;
                  return (
                    <li key={groupKey(creator.id)} class="tkr-game-subgroup">
                      <div class="tkr-game-subgroup-head">
                        <button
                          type="button"
                          class="tkr-game-group-toggle tkr-game-subgroup-toggle"
                          data-editor-commands="exclude"
                          data-key={groupKey(creator.id)}
                          aria-expanded={!folded}
                          aria-controls={subId}
                          onFocus={() => setHeading({ category: group.kind, group: creator.id })}
                          onClick={() => { setHeading({ category: group.kind, group: creator.id }); toggleGroup(groupKey(creator.id)); }}
                          onContextMenu={(event) => {
                            if (names === undefined) return;
                            setHeading({ category: group.kind, group: creator.id });
                            setMenuAt(groupKey(creator.id));
                            headingMenu.onContextMenu(event);
                          }}
                          onKeyDown={(event) => dispatchCommandKeys(commands, event)}
                        >
                          <span class="tkr-nav-chevron" aria-hidden="true"><IconGlyph icon="chevron" /></span>
                          <span class="tkr-game-group-label">{creator.name}</span>
                          <span class="tkr-game-group-count">{inGroup.length}</span>
                        </button>
                        {selected ? (
                          <>
                            <CommandButton command="game.renameGroup" class="tkr-game-row-action" aria-label="Rename group"><IconGlyph icon="draw" /></CommandButton>
                            <CommandButton command="game.removeGroup" class="tkr-game-row-action" aria-label="Remove group"><IconGlyph icon="trash" /></CommandButton>
                          </>
                        ) : null}
                        {menuAt === groupKey(creator.id) ? headingMenu.menu : null}
                      </div>
                      <ul id={subId} hidden={folded} aria-label={creator.name}>{inGroup.map((file) => row(file))}</ul>
                    </li>
                  );
                })}
                {ungrouped.map((file) => row(file))}
              </ul>
            </div>
          );
        })}
      </div>
      {details.dialog}
      {asking === null ? null : (
        <GroupDialog
          request={asking.request}
          onSave={(answer) => organize(asking.change(answer))}
          onClose={() => { back.current = asking.back; setAsking(null); }}
        />
      )}
    </section>
    </CommandProvider>
  );
}
