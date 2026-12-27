/**
 * The placements, regions and interactions of a native scene as an author sees them, and the one
 * way to name one (docs/spec/formats/native-presentation.md#which-name-is-shown). The scene record
 * holds the name; nothing here stores a second copy, and a `.brd` has no such records.
 */

import { toSlashes } from "@tk-reawakened/core";
import { normalizePresentation, scenePresentation, type Presentation, type Scene, type SceneNamedList } from "@tk-reawakened/native-data";
import { boardReferenceDescriptor } from "./board-references.ts";
import { defineCommands } from "./command-definitions.ts";
import { referencePath, type ProjectLayout } from "./reserved-folders.ts";
import type { TerrainSceneDocument } from "./terrain-scene-document.ts";

export type SceneElementCategory = "placement" | "region" | "interaction";
export type SceneElementList = Extract<SceneNamedList, "items" | "images" | "placedPacks" | "vectors" | "terrainRegions" | "triggers">;

/** The file an element uses, as the scene spells it. */
export interface SceneElementLink {
  readonly role: "item" | "program" | "image" | "pack";
  readonly reference: string;
}

export interface SceneElement {
  readonly list: SceneElementList;
  readonly index: number;
  readonly id: string | null;
  readonly category: SceneElementCategory;
  readonly presentation: Presentation | null;
  /** What it is called with no friendly name. Never written and never used to find it again. */
  readonly fallback: string;
  /** The floor `id`, or `layer n` for a stored layer number no floor has. */
  readonly floor: string;
  readonly position: string | null;
  readonly link: SceneElementLink | null;
  /** The record as read, to tell whether a slot still holds the same element. */
  readonly record: string;
}

type Stored = {
  readonly id?: string;
  readonly instanceId?: string;
  readonly presentation?: Presentation;
  /** `1.0.0-pre.2` only: what a vector or terrain region was called before `presentation`. */
  readonly label?: string;
  readonly floor?: string;
  readonly layer?: number;
  readonly type?: string;
  readonly handle?: string;
  readonly program?: string;
  readonly item?: string;
  readonly source?: string;
  readonly pack?: string;
  readonly asset?: string;
  readonly x?: number;
  readonly y?: number;
};

const VECTOR_KINDS: Record<string, string> = {
  solid: "Wall", under: "Walk-behind", unidirectional: "One-way wall", stairs: "Stairs", waypoint: "Waypoint", none: "Vector",
};

const LISTS: readonly (readonly [SceneElementList, SceneElementCategory])[] = [
  ["items", "placement"], ["images", "placement"], ["placedPacks", "placement"],
  ["vectors", "region"], ["terrainRegions", "region"], ["triggers", "interaction"],
];

const idOf = (record: Stored): string | null => record.instanceId ?? record.id ?? null;

const link = (role: SceneElementLink["role"], reference: string | undefined): SceneElementLink | null =>
  reference === undefined || reference === "" ? null : { role, reference };

/** The kind's own display value, else its id with its kind, else its kind and ordinal. */
function described(list: SceneElementList, record: Stored, index: number): { fallback: string; link: SceneElementLink | null } {
  const named = (kind: string): string => `${kind} ${idOf(record) ?? index + 1}`;
  switch (list) {
    case "items": return { fallback: record.item || named("Item"), link: link("item", record.item) };
    case "images": return { fallback: record.source || named("Image"), link: link("image", record.source) };
    case "placedPacks": return { fallback: record.asset || named("Pack"), link: link("pack", record.pack) };
    case "vectors": return { fallback: record.type === "waypoint" && record.handle ? record.handle : named(VECTOR_KINDS[record.type ?? "none"] ?? "Vector"), link: null };
    case "terrainRegions": return { fallback: named("Terrain"), link: null };
    case "triggers": {
      // Inline RPGCode is not a name and has no file to open.
      const program = /\.prg$/i.test(record.program ?? "") ? record.program! : "";
      return { fallback: program || named("Interaction"), link: link("program", program) };
    }
  }
}

/** Every placement, region and interaction of the scene, each category in stored order. */
export function sceneElements(scene: Scene): readonly SceneElement[] {
  return LISTS.flatMap(([list, category]) => ((scene[list] ?? []) as readonly Stored[]).map((record, index): SceneElement => ({
    list,
    index,
    id: idOf(record),
    category,
    presentation: scenePresentation(record),
    ...described(list, record, index),
    floor: record.floor ?? `layer ${record.layer ?? "?"}`,
    position: record.x === undefined || record.y === undefined ? null : `${record.x}, ${record.y}`,
    record: JSON.stringify(record),
  })));
}

/** The project path the Open action of a link goes to, or `null` when it names nothing an editor opens. A pack is named by its own path. */
export function sceneLinkPath(layout: ProjectLayout, { role, reference }: SceneElementLink): string | null {
  if (role === "pack") return reference;
  const found = boardReferenceDescriptor(role, reference);
  if (!found.ok) return null;
  return toSlashes(referencePath(layout, role === "item" ? "items" : role === "program" ? "programs" : "bitmaps", found.path));
}

/** Which element an edit was asked for, kept while its dialog is open. */
export type SceneElementHandle = Pick<SceneElement, "list" | "index" | "id" | "record">;

/**
 * Where that element is in the scene now: the record with its id, or, for one without an id, the
 * same unchanged record in the same slot. `null` when it cannot be told, so nothing is guessed.
 */
export function findSceneElement(scene: Scene, handle: SceneElementHandle): number | null {
  const records = (scene[handle.list] ?? []) as readonly Stored[];
  if (handle.id !== null) {
    const index = records.findIndex((record) => idOf(record) === handle.id);
    return index < 0 ? null : index;
  }
  const record = records[handle.index];
  return record !== undefined && JSON.stringify(record) === handle.record ? handle.index : null;
}

export type SceneElementNaming =
  /** `editId` is `null` when the element already had exactly this name and description. */
  | { readonly ok: true; readonly editId: string | null }
  | { readonly ok: false; readonly message: string };

/** Set or clear one element's friendly name and description, as one undoable, unsaved edit of its scene. */
export function nameSceneElement(document: TerrainSceneDocument, handle: SceneElementHandle, next: Presentation | null): SceneElementNaming {
  const { scene } = document.getSnapshot();
  const index = findSceneElement(scene, handle);
  if (index === null) return { ok: false, message: "That element has changed or is gone. Close this and select it again." };
  const wanted = normalizePresentation(next);
  const current = scenePresentation(scene[handle.list]![index]!);
  if (current?.friendlyName === wanted?.friendlyName && current?.description === wanted?.description) return { ok: true, editId: null };
  const applied = document.apply({ type: "edit-scene-presentation", target: { list: handle.list, index }, presentation: wanted });
  return applied.ok ? { ok: true, editId: applied.editId } : { ok: false, message: applied.rejection.message };
}

export interface SceneElementCommandContext {
  readonly canName: true | string;
  readonly canOpen: true | string;
  readonly editName: () => void;
  readonly openLinked: () => void;
}

export const SCENE_ELEMENT_COMMANDS = defineCommands<SceneElementCommandContext>([
  {
    id: "sceneElement.editDetails",
    label: "Set Element Friendly Name…",
    description: "Gives the selected placement, region or interaction a friendly name and a short description for you to recognise it by. The game does not see them. This is one scene edit you can undo, written when you save the scene; no file is renamed and no reference changes.",
    category: "Edit",
    keys: "Shift+F2",
    enabled: (context) => context.canName,
    run: (context) => context.editName(),
  },
  {
    id: "sceneElement.openLinked",
    label: "Open Element's Linked File",
    description: "Opens the item, program, picture or pack the selected element uses, in its own editor. Nothing in the scene changes.",
    category: "Go",
    enabled: (context) => context.canOpen,
    run: (context) => context.openLinked(),
  },
]);
