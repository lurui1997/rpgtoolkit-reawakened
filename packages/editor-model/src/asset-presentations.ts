/**
 * The names and descriptions the Game drawer shows, read from and saved to whichever file owns
 * them (docs/spec/formats/native-presentation.md#storage-and-ownership): a scene holds its own,
 * and a program, media file or legacy asset has its entry in the project document. Both editor
 * hosts use this. Nothing is written except by `save`, and no asset file is ever changed for a
 * legacy or program entry.
 */

import { BinaryReader, foldPath, readCharacter, readEnemy, readItem, utf8Decode, type AssetKind } from "@tk-reawakened/core";
import { addProjectGroup, classifyExtension, extensionOf, foldId, normalizePresentation, readScene, removeProjectGroup, renameProjectGroup, scenePresentation, setProjectMembership, setResourcePresentation, type Presentation, type ProjectEditResult, type ProjectGroup } from "@tk-reawakened/native-data";
import type { DocumentService, FileSystemService } from "@tk-reawakened/platform-services";
import { asTerrainSceneDocument } from "./kinds.ts";
import { loadProjectMetadata, unresolvedProjectEntries, updateProjectMetadata } from "./project-metadata.ts";
import type { ProjectLayout } from "./reserved-folders.ts";
import type { DocumentWorkspace } from "./workspace.ts";

export type { Presentation, ProjectGroup };

export type AssetLabel = {
  readonly presentation: Presentation | null;
  /** The name the game itself gives it: a character's, item's or enemy's. */
  readonly gameName: string | null;
};

export type AssetLabels = {
  /** By workspace path, folded as `foldPath` does. A file with neither name has no entry. */
  readonly byPath: ReadonlyMap<string, AssetLabel>;
  /** `title` is short enough to show; `detail` is for a disclosure. */
  readonly problems: readonly { readonly title: string; readonly detail: string }[];
  /** The creator's drawer groups, in the project document's order (native-presentation.md#groups). */
  readonly groups: readonly ProjectGroup[];
  /** The group each listed file is in, by workspace path folded as `foldPath` does. */
  readonly home: ReadonlyMap<string, string>;
};

/** A change to the drawer's groups. None moves, renames or rewrites a file. */
export type AssetGroupChange =
  /** A new group in a category, holding `path` when one is given. */
  | { readonly type: "create"; readonly category: AssetKind; readonly name: string; readonly path: string | null }
  | { readonly type: "rename"; readonly id: string; readonly name: string }
  /** The group goes and its members are ungrouped. */
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "assign"; readonly path: string; readonly group: string | null };

export type AssetGroupSave =
  /** `undo` puts a removed group back, unless the project document has changed since. */
  | { readonly ok: true; readonly undo: (() => Promise<string | null>) | null }
  | { readonly ok: false; readonly message: string };

export type AssetPresentationSave =
  /** `note` says what the creator still has to do, when anything. */
  | { readonly ok: true; readonly note: string | null }
  | { readonly ok: false; readonly message: string };

export interface AssetPresentations {
  /** The labels of `paths`, the workspace paths of the files the drawer lists. */
  load(layout: ProjectLayout, paths: readonly string[]): Promise<AssetLabels>;
  /** Whether the file at `path` can be given a name here, or why not. */
  editable(layout: ProjectLayout, path: string): true | string;
  save(layout: ProjectLayout, path: string, next: Presentation | null): Promise<AssetPresentationSave>;
  organize(layout: ProjectLayout, change: AssetGroupChange): Promise<AssetGroupSave>;
  /** Call `listener` when a name is saved, or an open scene `load` has read changes it, as on Undo. */
  subscribe(listener: () => void): () => void;
}

export interface AssetPresentationsOptions {
  readonly projectId: string;
  readonly fs: Pick<FileSystemService, "listProject" | "readProject" | "writeProject">;
  readonly workspace: Pick<DocumentWorkspace, "documents">;
  /** Open a file in an editor, as choosing it in the list does. A scene is named there, so it is saved the usual way. */
  readonly show: (path: string) => Promise<void>;
  /** Told of an edit to an open document, so the workbench's Undo reaches it. */
  readonly document: Pick<DocumentService, "edited">;
}

const EDIT_LABEL = "Edit name and description";

const isScene = (path: string): boolean => foldId(path).endsWith(".tkrscn");
function decoded(bytes: Uint8Array): string | null {
  try {
    return utf8Decode(bytes);
  } catch {
    return null;
  }
}

const gameReaders = { chr: readCharacter, tem: readCharacter, itm: readItem, ene: readEnemy } as const;

/** `path` relative to the game's project folder, or `null` when it is outside it. */
function inProject(layout: ProjectLayout, path: string): string | null {
  const folder = layout.projectFolder.replace(/^\/+|\/+$/g, "");
  if (folder === "") return path;
  return foldPath(path).startsWith(`${foldPath(folder)}/`) ? path.slice(folder.length + 1) : null;
}

/** The name the game itself gives a character, item or enemy file, or `null`. */
async function gameName(fs: Pick<FileSystemService, "readProject">, projectId: string, path: string): Promise<string | null> {
  const reader = gameReaders[(extensionOf(foldId(path)) ?? "").replace(/^\./, "") as keyof typeof gameReaders];
  if (reader === undefined) return null;
  const bytes = await fs.readProject(projectId, path);
  if (!bytes.ok) return null;
  const read = reader(new BinaryReader(bytes.value));
  return read.ok ? read.value.name.trim() || null : null;
}

/**
 * What each of `paths` (workspace paths of files a scene links to) is called: its project entry's
 * friendly name, else the game's own name for it. Keyed by the path as given; a file with neither
 * has no entry, and an unreadable project document only loses the friendly names.
 */
export async function loadLinkedAssetNames(
  fs: Pick<FileSystemService, "listProject" | "readProject">,
  projectId: string,
  layout: ProjectLayout,
  paths: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>();
  if (paths.length === 0) return names;
  const metadata = await loadProjectMetadata(fs, projectId, layout);
  const entries = new Map(metadata.status === "ready" ? metadata.project.resources.map((resource) => [foldPath(resource.asset), resource.presentation.friendlyName]) : []);
  for (const path of paths) {
    const relative = inProject(layout, path);
    const name = (relative === null ? undefined : entries.get(foldPath(relative))) || await gameName(fs, projectId, path);
    if (name) names.set(path, name);
  }
  return names;
}

export function createAssetPresentations({ projectId, fs, workspace, show, document }: AssetPresentationsOptions): AssetPresentations {
  const openScene = (path: string) => workspace.documents().find((candidate) => candidate.kind === "terrain-scene" && foldPath(candidate.identity.path) === foldPath(path));

  const listeners = new Set<() => void>();
  const watched = new WeakSet<object>();
  const watch = (open: ReturnType<typeof workspace.documents>[number]): void => {
    if (watched.has(open)) return;
    watched.add(open);
    const read = (): string => JSON.stringify(scenePresentation(asTerrainSceneDocument(open).getSnapshot().scene));
    let held = read();
    open.subscribe(() => {
      const next = read();
      if (next === held) return;
      held = next;
      changed();
    });
  };

  const changed = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const sceneLabel = async (path: string): Promise<AssetLabel | null> => {
    const open = openScene(path);
    let presentation: Presentation | null = null;
    if (open !== undefined) {
      watch(open);
      presentation = scenePresentation(asTerrainSceneDocument(open).getSnapshot().scene);
    } else {
      const bytes = await fs.readProject(projectId, path);
      if (!bytes.ok) return null;
      const text = decoded(bytes.value);
      const read = text === null ? null : readScene(text);
      // A scene that cannot be read has no name here; opening it says what is wrong.
      if (read?.ok === true) presentation = scenePresentation(read.scene);
    }
    return presentation === null ? null : { presentation, gameName: null };
  };

  const editable = (layout: ProjectLayout, path: string): true | string => {
    if (isScene(path)) return true;
    if (classifyExtension(extensionOf(path)) === "native-registered") return "No names yet";
    return inProject(layout, path) === null ? "Outside project folder" : true;
  };

  return {
    editable,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async load(layout, paths) {
      const byPath = new Map<string, AssetLabel>();
      const problems: { title: string; detail: string }[] = [];
      const metadata = await loadProjectMetadata(fs, projectId, layout);
      if (metadata.status === "unreadable") problems.push({ title: "Names unavailable", detail: metadata.message });
      const entries = new Map<string, Presentation>();
      if (metadata.status === "ready") {
        for (const resource of metadata.project.resources) entries.set(foldPath(resource.asset), resource.presentation);
      }
      for (const path of paths) {
        const relative = inProject(layout, path);
        const entry = relative === null ? undefined : entries.get(foldPath(relative));
        let label: AssetLabel | null = null;
        if (isScene(path)) label = await sceneLabel(path);
        else if (classifyExtension(extensionOf(path)) !== "native-registered") {
          const name = await gameName(fs, projectId, path);
          if (entry !== undefined || name !== null) label = { presentation: entry ?? null, gameName: name };
        }
        if (label !== null) byPath.set(foldPath(path), label);
      }
      if (metadata.status === "ready") {
        const listed = paths.flatMap((path) => inProject(layout, path) ?? []);
        const unresolved = unresolvedProjectEntries(metadata.project, listed);
        if (unresolved.length > 0) problems.push({ title: "Missing named files", detail: unresolved.join(", ") });
      }
      const home = new Map<string, string>();
      if (metadata.status === "ready") {
        const members = new Map(metadata.project.membership.map((entry) => [foldPath(entry.asset), entry.group]));
        for (const path of paths) {
          const relative = inProject(layout, path);
          const group = relative === null ? undefined : members.get(foldPath(relative));
          if (group !== undefined) home.set(foldPath(path), group);
        }
      }
      return { byPath, problems, groups: metadata.status === "ready" ? metadata.project.groups : [], home };
    },

    async organize(layout, change) {
      const relative = "path" in change && change.path !== null ? inProject(layout, change.path) : null;
      if ("path" in change && change.path !== null && relative === null) return { ok: false, message: "Outside project folder" };
      let before = "";
      let after = "";
      const result = await updateProjectMetadata(fs, projectId, layout, (text) => {
        before = text;
        let edit: ProjectEditResult;
        if (change.type === "rename") edit = renameProjectGroup(text, change.id, change.name);
        else if (change.type === "remove") edit = removeProjectGroup(text, change.id);
        else if (change.type === "assign") edit = setProjectMembership(text, relative!, change.group);
        else {
          const added = addProjectGroup(text, change.category, change.name);
          edit = added.ok && relative !== null ? setProjectMembership(added.text, relative, added.id!) : added;
        }
        if (edit.ok) after = edit.text;
        return edit;
      });
      if (!result.ok) return { ok: false, message: result.message };
      changed();
      if (change.type !== "remove") return { ok: true, undo: null };
      const removed = before;
      const left = after;
      return {
        ok: true,
        async undo() {
          const restored = await updateProjectMetadata(fs, projectId, layout, (text) => text === left
            ? { ok: true, text: removed }
            : { ok: false, problems: [{ kind: "edit", path: "organization", message: "The project changed since the group was removed.", line: null }] });
          if (!restored.ok) return restored.message;
          changed();
          return null;
        },
      };
    },

    async save(layout, path, next) {
      const allowed = editable(layout, path);
      if (allowed !== true) return { ok: false, message: allowed };
      const wanted = normalizePresentation(next);
      if (!isScene(path)) {
        const relative = inProject(layout, path)!;
        const result = await updateProjectMetadata(fs, projectId, layout, (text) => setResourcePresentation(text, relative, wanted));
        if (!result.ok) return { ok: false, message: result.message };
        // Every list that shows names reads them again, not only the one that saved.
        changed();
        return { ok: true, note: null };
      }

      // Naming a scene is an edit to it: its build and history belong to its own Save, never to a write from here.
      let open = openScene(path);
      const current = open === undefined ? (await sceneLabel(path))?.presentation ?? null : scenePresentation(asTerrainSceneDocument(open).getSnapshot().scene);
      if (current?.friendlyName === wanted?.friendlyName && current?.description === wanted?.description) return { ok: true, note: null };
      if (open === undefined) {
        try {
          await show(path);
        } catch (error) {
          return { ok: false, message: error instanceof Error ? error.message : String(error) };
        }
        open = openScene(path);
        if (open === undefined) return { ok: false, message: `${path} did not open as a scene.` };
      }
      const applied = asTerrainSceneDocument(open).apply({ type: "edit-scene-presentation", target: null, presentation: wanted });
      if (!applied.ok) return { ok: false, message: `${path} could not be changed in place. Open it as text to see why.` };
      document.edited({ document: open.identity.key, editId: applied.editId, label: EDIT_LABEL });
      changed();
      return { ok: true, note: "Save the scene" };
    },
  };
}
