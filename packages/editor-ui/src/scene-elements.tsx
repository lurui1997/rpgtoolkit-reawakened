import { SCENE_ELEMENT_COMMANDS, type CommandRegistry, type Presentation, type SceneElement, type SceneElementCategory, type SceneElementCommandContext, type SceneElementHandle, type SceneElementLink } from "@tk-reawakened/editor-model";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { AssetDetailsDialog } from "./asset-details-dialog.tsx";
import { CommandButton, useEditorCommands } from "./command-scope.tsx";
import { IconGlyph } from "./icon-action.tsx";
import { NamedLabel, shownName } from "./named-label.tsx";

/** What a host gives a scene view so its elements can be named and their linked files found. */
export interface SceneElementPort {
  /** Name one element of this view's own document. Resolves to `null` when done, or to why not. */
  name(handle: SceneElementHandle, presentation: Presentation): string | null;
  /** The project path of a linked file, or `null` when no editor opens it. */
  linkedPath(link: SceneElementLink): string | null;
  /** What the linked files are called, keyed by the paths given. */
  linkedNames(paths: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** Which element is selected: by its id, or by its slot while it has none. `index` is -1 for one not yet listed. */
export type SceneElementKey = Pick<SceneElement, "list" | "index" | "id"> & { readonly place?: string };

export interface SceneElementsOptions {
  readonly elements: readonly SceneElement[];
  readonly port: SceneElementPort | undefined;
  readonly disabled: boolean;
  readonly selection: SceneElementKey | null;
  readonly onSelect: (element: SceneElement) => void;
  /** The element the keyboard is on in the canvas; naming acts on it before the selected one. */
  readonly canvas: SceneElement | null;
  /** How to open what `element` links to, or why that cannot be done. */
  readonly opener: (element: SceneElement) => (() => void) | string;
  /** Changes when the project's files were read again, so linked names are too. */
  readonly revision: unknown;
}

export interface SceneElements {
  /** The element commands, for the scope around the whole scene view. */
  readonly commands: CommandRegistry;
  /** The outline and the selected element's details; `null` when the host cannot name elements. */
  readonly panel: JSX.Element | null;
  readonly dialog: JSX.Element | null;
}

const CATEGORIES: readonly (readonly [SceneElementCategory, string, string])[] = [
  ["placement", "Placements", "Placement"],
  ["region", "Regions", "Region"],
  ["interaction", "Interactions", "Interaction"],
];

const keyOf = (element: Pick<SceneElement, "list" | "index">): string => `${element.list}:${element.index}`;
const isAt = (element: SceneElement, key: SceneElementKey): boolean =>
  element.list === key.list && (key.id === null ? element.index === key.index : element.id === key.id);
const placeOf = (element: SceneElement): string => JSON.stringify([element.floor, element.position, element.link]);

/** What to keep so an element stays selected while the scene changes around it. */
export const selectionKey = (element: SceneElement): SceneElementKey =>
  ({ list: element.list, index: element.index, id: element.id, place: placeOf(element) });

/** The selected element: by id, else by slot. Undoing a first name takes the id away, so the unchanged slot still counts. */
function selectedElement(elements: readonly SceneElement[], key: SceneElementKey): SceneElement | null {
  return elements.find((element) => isAt(element, key))
    ?? elements.find((element) => element.id === null && element.list === key.list && element.index === key.index && placeOf(element) === key.place)
    ?? null;
}

let panelsMade = 0;

/** A scene's placements, regions and interactions by name (docs/spec/formats/native-presentation.md). */
export function useSceneElements({ elements, port, disabled, selection, onSelect, canvas, opener, revision }: SceneElementsOptions): SceneElements {
  const selected = selection === null ? null : selectedElement(elements, selection);
  const target = canvas ?? selected;
  const [id] = useState(() => {
    panelsMade += 1;
    return `tkr-scene-elements-${panelsMade}`;
  });
  const root = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<SceneElement | null>(null);
  const returnTo = useRef<{ readonly from: Element | null; readonly key: string } | null>(null);
  const [note, setNote] = useState("");
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());

  const paths = port === undefined ? [] : [...new Set(elements.flatMap((element) => (element.link === null ? [] : port.linkedPath(element.link) ?? [])))];
  const wanted = paths.join("\n");
  useEffect(() => {
    if (port === undefined) return;
    let stale = false;
    // A name that cannot be read is only absent: the reference itself is still shown.
    void port.linkedNames(paths).then((found) => { if (!stale) setNames(found); }, () => undefined);
    return () => { stale = true; };
  }, [wanted, revision]);
  const linkedName = (element: SceneElement): string | null => {
    const path = element.link === null || port === undefined ? null : port.linkedPath(element.link);
    return path === null ? null : names.get(path) ?? null;
  };

  // The dialog is removed rather than closed, so the keyboard is put back by hand: where it was, else on the element's row.
  useEffect(() => {
    const back = returnTo.current;
    if (editing !== null || back === null) return;
    returnTo.current = null;
    const from = back.from;
    if (from instanceof HTMLElement && from.isConnected && from !== from.ownerDocument.body && !(from as HTMLButtonElement).disabled) from.focus();
    else root.current?.querySelector<HTMLElement>(`[data-element="${back.key}"]`)?.focus();
  }, [editing]);

  const open = target === null ? null : opener(target);
  const commands = useEditorCommands<SceneElementCommandContext>(SCENE_ELEMENT_COMMANDS, {
    canName: port === undefined ? "This editor cannot name scene elements yet" : disabled ? "This scene cannot be edited" : target !== null || "Select a placement, region or interaction first",
    canOpen: open === null ? "Select a placement, region or interaction first" : typeof open === "string" ? open : true,
    editName: () => {
      if (target === null) return;
      setNote("");
      onSelect(target);
      returnTo.current = { from: root.current?.ownerDocument.activeElement ?? null, key: keyOf(target) };
      setEditing(target);
    },
    openLinked: () => { if (typeof open === "function") open(); },
  });

  const move = (from: HTMLElement, event: KeyboardEvent): void => {
    const rows = [...(root.current?.querySelectorAll<HTMLElement>("[data-element]") ?? [])];
    const at = rows.indexOf(from);
    const to = event.key === "ArrowDown" ? at + 1 : event.key === "ArrowUp" ? at - 1 : event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : null;
    if (to === null) return;
    event.preventDefault();
    rows[to]?.focus();
  };

  const tabStop = selected ?? elements[0];
  const row = (element: SceneElement): JSX.Element => {
    const key = keyOf(element);
    const object = { presentation: element.presentation, fallback: element.fallback };
    const name = shownName(object);
    const description = element.presentation?.description ?? null;
    const descriptionId = `${id}-description-${element.list}-${element.index}`;
    return <li
      key={key}
      class="tkr-scene-element"
      data-expanded={shown.has(key) ? "true" : undefined}
      data-dismissed={dismissed === key ? "true" : undefined}
      onPointerEnter={() => setDismissed(null)}
      onKeyDown={(event) => { if (event.key === "Escape" && description !== null) setDismissed(key); }}
    >
      <button
        type="button"
        class="tkr-scene-element-row"
        data-editor-commands="exclude"
        data-element={key}
        tabIndex={tabStop !== undefined && keyOf(tabStop) === key ? 0 : -1}
        aria-current={selected !== null && keyOf(selected) === key ? "true" : undefined}
        aria-label={name === element.fallback ? name : `${name}, ${element.fallback}`}
        aria-describedby={description === null ? undefined : descriptionId}
        onFocus={() => { setDismissed(null); onSelect(element); }}
        onClick={() => onSelect(element)}
        onKeyDown={(event) => move(event.currentTarget, event)}
      >
        <NamedLabel object={object} />
      </button>
      {description === null ? null : (
        // Showing a description is disclosure, not an action (ADR 0038 decision 1).
        <button
          type="button"
          class="tkr-scene-element-about"
          data-editor-commands="exclude"
          aria-label={`Show description, ${name}`}
          aria-expanded={shown.has(key)}
          aria-controls={descriptionId}
          onClick={() => setShown((previous) => {
            const next = new Set(previous);
            if (!next.delete(key)) next.add(key);
            return next;
          })}
        >
          <IconGlyph icon="info" />
        </button>
      )}
      {description === null ? null : <span id={descriptionId} class="tkr-scene-element-description" role="tooltip">{description}</span>}
    </li>;
  };

  const details = (element: SceneElement): JSX.Element => {
    const linked = linkedName(element);
    return <section class="tkr-scene-element-details" aria-label="Selected element">
      <h4><NamedLabel object={{ presentation: element.presentation, fallback: element.fallback }} /></h4>
      <dl>
        <dt>Kind</dt><dd>{CATEGORIES.find(([category]) => category === element.category)![2]}</dd>
        <dt>Floor</dt><dd>{element.floor}</dd>
        {element.position === null ? null : <><dt>Position</dt><dd>{element.position}</dd></>}
        {element.link === null ? null : <><dt>Uses</dt><dd data-element-link="true">{linked === null ? element.link.reference : `${linked} (${element.link.reference})`}</dd></>}
      </dl>
      {element.presentation?.description === undefined ? null : <p class="tkr-scene-element-text">{element.presentation.description}</p>}
      <div class="tkr-scene-element-actions">
        <CommandButton command="sceneElement.editDetails">Set friendly name…</CommandButton>
        {element.link === null ? null : <CommandButton command="sceneElement.openLinked">{`Open ${linked ?? element.link.reference}`}</CommandButton>}
      </div>
    </section>;
  };

  return {
    commands,
    panel: port === undefined ? null : <section ref={root} class="tkr-scene-elements" aria-label="Scene elements">
      <h3>Scene elements</h3>
      {elements.length === 0 ? <p>No placements, regions or interactions.</p> : <div class="tkr-scene-element-list">
        {CATEGORIES.map(([category, label]) => {
          const members = elements.filter((element) => element.category === category);
          return members.length === 0 ? null : <div key={category} role="group" aria-label={label}>
            <h4>{label}</h4>
            <ul>{members.map(row)}</ul>
          </div>;
        })}
      </div>}
      {selected === null ? null : details(selected)}
      <p role="status">{note}</p>
    </section>,
    dialog: editing === null || port === undefined ? null : <AssetDetailsDialog
      fileName={`${CATEGORIES.find(([category]) => category === editing.category)![2]} · ${editing.fallback}`}
      fallback={editing.fallback}
      initial={editing.presentation}
      onSave={async (next) => {
        const problem = port.name(editing, next);
        if (problem === null) setNote("Name and description applied");
        return problem;
      }}
      onClose={() => setEditing(null)}
    />,
  };
}
