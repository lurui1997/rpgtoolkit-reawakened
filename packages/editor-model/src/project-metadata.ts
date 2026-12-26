/**
 * The project document through platform-services (docs/spec/formats/native-project.md): find a
 * game's `.tkrproj`, read it, and write one creator's change to it. Both editor hosts use this.
 * Nothing here runs on open or import: a file is created only by a change the creator asks for.
 */

import { foldPath, utf8Decode, utf8Encode } from "@tk-reawakened/core";
import { foldId, isInProjectCategory, newProjectText, PROJECT_EXTENSION, PROJECT_FILE_NAME, readProject, type ProjectDocument, type ProjectEditResult } from "@tk-reawakened/native-data";
import type { FileSystemService } from "@tk-reawakened/platform-services";
import { withProjectPathWriteLock } from "./project-path-write-lock.ts";
import type { ProjectLayout } from "./reserved-folders.ts";

export type ProjectMetadata =
  /** No project document. `path` is where the first change would create it. */
  | { readonly status: "absent"; readonly path: string; readonly project: ProjectDocument }
  | { readonly status: "ready"; readonly path: string; readonly project: ProjectDocument; readonly bytes: Uint8Array }
  /** Reported and never overwritten; the project is used as if the file were absent. */
  | { readonly status: "unreadable"; readonly path: string; readonly message: string };

export type ProjectMetadataUpdate =
  | { readonly ok: true; readonly metadata: ProjectMetadata }
  | { readonly ok: false; readonly message: string };

type ReadStorage = Pick<FileSystemService, "listProject" | "readProject">;

const EMPTY: ProjectDocument = { version: "1.0.0-pre.1", groups: [], membership: [], resources: [] };

const folderOf = (layout: ProjectLayout): string => layout.projectFolder.replace(/^\/+|\/+$/g, "");
const inFolder = (folder: string, name: string): string => (folder === "" ? name : `${folder}/${name}`);

/** `.tkrproj` with a name before it (`extensionOf`), compared with A to Z folded. */
const isProjectDocumentName = (name: string): boolean => name.length > PROJECT_EXTENSION.length && foldId(name).endsWith(PROJECT_EXTENSION);

/** The project document of the game whose type folders are under `layout`, as it is on disk now. */
export async function loadProjectMetadata(fs: ReadStorage, projectId: string, layout: ProjectLayout): Promise<ProjectMetadata> {
  const folder = folderOf(layout);
  const path = inFolder(folder, PROJECT_FILE_NAME);
  const listed = await fs.listProject(projectId, folder);
  if (!listed.ok) {
    if (listed.error.code === "not-found") return { status: "absent", path, project: EMPTY };
    return { status: "unreadable", path, message: `The project folder could not be listed: ${listed.error.message}` };
  }
  const found = listed.value.filter((entry) => isProjectDocumentName(entry.name)).map((entry) => inFolder(folder, entry.name)).sort();
  if (found.length === 0) return { status: "absent", path, project: EMPTY };
  if (found.length > 1) return { status: "unreadable", path: found[0]!, message: `There is more than one project document, so none is used: ${found.join(", ")}.` };
  const actual = found[0]!;
  const read = await fs.readProject(projectId, actual);
  if (!read.ok) return { status: "unreadable", path: actual, message: `${actual} could not be read: ${read.error.message}` };
  let text: string;
  try {
    text = utf8Decode(read.value);
  } catch {
    return { status: "unreadable", path: actual, message: `${actual} is not UTF-8 text.` };
  }
  const parsed = readProject(text);
  if (!parsed.ok) {
    const problems = parsed.problems.map((problem) => `${problem.path}: ${problem.message}`).join("; ");
    return { status: "unreadable", path: actual, message: `${actual} is damaged or newer than this editor: ${problems}` };
  }
  return { status: "ready", path: actual, project: parsed.project, bytes: read.value };
}

/**
 * Apply one change to the project document and write it. The file is read again first, so the
 * change lands on what is there now. A change that alters nothing writes nothing, and a missing
 * file is created only by a change that adds something.
 */
export async function updateProjectMetadata(
  fs: ReadStorage & Pick<FileSystemService, "writeProject">,
  projectId: string,
  layout: ProjectLayout,
  change: (text: string) => ProjectEditResult,
): Promise<ProjectMetadataUpdate> {
  return withProjectPathWriteLock(projectId, inFolder(folderOf(layout), PROJECT_FILE_NAME), async () => {
    const current = await loadProjectMetadata(fs, projectId, layout);
    if (current.status === "unreadable") return { ok: false, message: current.message };
    const text = current.status === "ready" ? utf8Decode(current.bytes) : newProjectText();
    const result = change(text);
    if (!result.ok) return { ok: false, message: result.problems.map((problem) => problem.message).join(" ") };
    if (result.text === text) return { ok: true, metadata: current };
    const read = readProject(result.text);
    if (!read.ok) return { ok: false, message: "The change would leave a project document that cannot be read." };
    const bytes = utf8Encode(result.text);
    const written = await fs.writeProject(projectId, current.path, bytes, current.status === "ready" ? current.bytes : undefined);
    if (!written.ok) return { ok: false, message: `${current.path} was not saved: ${written.error.message}` };
    return { ok: true, metadata: { status: "ready", path: current.path, project: read.project, bytes } };
  });
}

/** Paths, relative to the game's project folder, that the document names and `files` does not hold, or that sit outside their group's category. */
export function unresolvedProjectEntries(project: ProjectDocument, files: readonly string[]): readonly string[] {
  const present = new Set(files.map(foldPath));
  const named = [...project.membership.map((entry) => entry.asset), ...project.resources.map((entry) => entry.asset)];
  const missing = named.filter((asset) => !present.has(foldPath(asset)));
  const groups = new Map(project.groups.map((group) => [group.id, group.category]));
  const misplaced = project.membership.filter((entry) => !isInProjectCategory(entry.asset, groups.get(entry.group)!)).map((entry) => entry.asset);
  return [...new Set([...missing, ...misplaced])];
}
