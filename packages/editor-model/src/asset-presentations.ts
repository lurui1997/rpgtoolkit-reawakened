/**
 * The names and descriptions the Game drawer shows, read from and saved to whichever file owns
 * them (docs/spec/formats/native-presentation.md#storage-and-ownership): a scene holds its own,
 * and a program, media file or legacy asset has its entry in the project document. Both editor
 * hosts use this. Nothing is written except by `save`, and no asset file is ever changed for a
 * legacy or program entry.
 */

import { BinaryReader, foldPath, readCharacter, readEnemy, readItem, utf8Decode } from "@tk-reawakened/core";
import { classifyExtension, extensionOf, foldId, normalizePresentation, readScene, scenePresentation, setResourcePresentation, type Presentation } from "@tk-reawakened/native-data";
import type { DocumentService, FileSystemService } from "@tk-reawakened/platform-services";
import { asTerrainSceneDocument } from "./kinds.ts";
import { loadProjectMetadata, unresolvedProjectEntries, updateProjectMetadata } from "./project-metadata.ts";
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
  readonly workspace: Pick<DocumentWorkspace, "documents" | "open" | "close">;
  /** Told of an edit to an open document, so the workbench's Undo reaches it. */
  readonly document: Pick<DocumentService, "edited">;
}

const EDIT_LABEL = "Edit name and description";

const isScene = (path: string): boolean => foldId(path).endsWith(".tkrscn");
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
      const read = readScene(utf8Decode(bytes.value));
      if (read.ok) presentation = scenePresentation(read.scene);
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
    if (classifyExtension(extensionOf(path)) === "native-registered") return "This kind of native document cannot hold a name yet";
    return inProject(layout, path) === null ? "This file is outside the game's project folder" : true;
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

      const before = openScene(path);
      const opened = before === undefined ? await workspace.open(path) : { ok: true as const, document: before };
      if (!opened.ok) return { ok: false, message: "message" in opened.error ? opened.error.message : opened.error.error.message };
      if (opened.document.kind !== "terrain-scene") return { ok: false, message: `${path} is not a scene.` };
      const scene = asTerrainSceneDocument(opened.document);
      // A document opened only for this edit is closed again, unless a view took it meanwhile.
      const release = async (): Promise<void> => { if (before === undefined) await workspace.close(opened.document); };
      const current = scenePresentation(scene.getSnapshot().scene);
      if (current?.friendlyName === wanted?.friendlyName && current?.description === wanted?.description) {
        await release();
        return { ok: true, note: null };
      }
      const applied = scene.apply({ type: "edit-scene-presentation", target: null, presentation: wanted });
      if (!applied.ok) {
        await release();
        return { ok: false, message: `${path} could not be changed in place. A comment or a shared value may be in the way; edit the file as text.` };
      }
      if (before !== undefined) {
        document.edited({ document: opened.document.identity.key, editId: applied.editId, label: EDIT_LABEL });
        return { ok: true, note: "Save the scene" };
      }
      const saved = await scene.save();
      if (!saved.ok) {
        scene.undo(applied.editId);
        await release();
        return { ok: false, message: `${path} was not saved.` };
      }
      await release();
      return { ok: true, note: null };
    },
  };
}
