/**
 * The names and descriptions the Game drawer shows, read from and saved to whichever file owns
 * them (docs/spec/formats/native-presentation.md#storage-and-ownership): a scene holds its own,
 * and a program, media file or legacy asset has its entry in the project document. Both editor
 * hosts use this. Nothing is written except by `save`, and no asset file is ever changed for a
 * legacy or program entry.
 */

import { BinaryReader, foldPath, readCharacter, readEnemy, readItem, utf8Decode, utf8Encode } from "@tk-reawakened/core";
import { classifyExtension, extensionOf, foldId, normalizePresentation, readScene, scenePresentation, setResourcePresentation, setScenePresentation, type Presentation } from "@tk-reawakened/native-data";
import type { DocumentService, FileSystemService } from "@tk-reawakened/platform-services";
import { asTerrainSceneDocument } from "./kinds.ts";
import { loadProjectMetadata, unresolvedProjectEntries, updateProjectMetadata } from "./project-metadata.ts";
import { withProjectPathWriteLock } from "./project-path-write-lock.ts";
import type { ProjectLayout } from "./reserved-folders.ts";
import type { DocumentWorkspace } from "./workspace.ts";

export type { Presentation };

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
};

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
  /** Call `listener` when an open scene `load` has read changes its name or description, as on Undo. */
  subscribe(listener: () => void): () => void;
}

export interface AssetPresentationsOptions {
  readonly projectId: string;
  readonly fs: Pick<FileSystemService, "listProject" | "readProject" | "writeProject">;
  readonly workspace: Pick<DocumentWorkspace, "documents">;
  /** Told of an edit to an open document, so the workbench's Undo reaches it. */
  readonly document: Pick<DocumentService, "edited">;
}

const EDIT_LABEL = "Edit name and description";
const cannotChange = (path: string): string => `${path} could not be changed in place. Open it as text to see why.`;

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

export function createAssetPresentations({ projectId, fs, workspace, document }: AssetPresentationsOptions): AssetPresentations {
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
      for (const listener of [...listeners]) listener();
    });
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

  const gameName = async (path: string): Promise<string | null> => {
    const reader = gameReaders[(extensionOf(foldId(path)) ?? "").replace(/^\./, "") as keyof typeof gameReaders];
    if (reader === undefined) return null;
    const bytes = await fs.readProject(projectId, path);
    if (!bytes.ok) return null;
    const read = reader(new BinaryReader(bytes.value));
    return read.ok ? read.value.name.trim() || null : null;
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
          const name = await gameName(path);
          if (entry !== undefined || name !== null) label = { presentation: entry ?? null, gameName: name };
        }
        if (label !== null) byPath.set(foldPath(path), label);
      }
      if (metadata.status === "ready") {
        const listed = paths.flatMap((path) => inProject(layout, path) ?? []);
        const unresolved = unresolvedProjectEntries(metadata.project, listed);
        if (unresolved.length > 0) problems.push({ title: "Missing named files", detail: unresolved.join(", ") });
      }
      return { byPath, problems };
    },

    async save(layout, path, next) {
      const allowed = editable(layout, path);
      if (allowed !== true) return { ok: false, message: allowed };
      const wanted = normalizePresentation(next);
      if (!isScene(path)) {
        const relative = inProject(layout, path)!;
        const result = await updateProjectMetadata(fs, projectId, layout, (text) => setResourcePresentation(text, relative, wanted));
        return result.ok ? { ok: true, note: null } : { ok: false, message: result.message };
      }

      const open = openScene(path);
      if (open !== undefined) {
        const scene = asTerrainSceneDocument(open);
        const current = scenePresentation(scene.getSnapshot().scene);
        if (current?.friendlyName === wanted?.friendlyName && current?.description === wanted?.description) return { ok: true, note: null };
        const applied = scene.apply({ type: "edit-scene-presentation", target: null, presentation: wanted });
        if (!applied.ok) return { ok: false, message: cannotChange(path) };
        document.edited({ document: open.identity.key, editId: applied.editId, label: EDIT_LABEL });
        return { ok: true, note: "Save the scene" };
      }

      // Only the source is written. Saving it as a document would also build the board beside it.
      return withProjectPathWriteLock(projectId, path, async (): Promise<AssetPresentationSave> => {
        const bytes = await fs.readProject(projectId, path);
        if (!bytes.ok) return { ok: false, message: `${path} was not read: ${bytes.error.message}` };
        const text = decoded(bytes.value);
        const edited = text === null ? null : setScenePresentation(text, null, wanted);
        if (edited?.ok !== true) return { ok: false, message: cannotChange(path) };
        if (edited.text === text) return { ok: true, note: null };
        const written = await fs.writeProject(projectId, path, utf8Encode(edited.text), bytes.value);
        return written.ok ? { ok: true, note: null } : { ok: false, message: `${path} was not saved: ${written.error.message}` };
      });
    },
  };
}
