/**
 * What renaming a file would break, and what can be put right (#3187, docs/design/rename-references.md).
 *
 * A reference is rewritten only in a file the editor can decode and write back byte for byte, so the
 * new bytes differ from the old in that reference alone. Every other file that mentions the old name
 * is listed for the creator. Nothing is written here; the caller applies the updates after the rename.
 */

import {
  BinaryReader, foldPath, readAnimation, readBattleBackground, readBoard, readCharacter, readEnemy, readItem,
  readMainFile, readSpecialMove, readStatusEffect, readTileAnimation, readTileBitmap, utf8Decode, utf8Encode,
  writeAnimation, writeBattleBackground, writeBoard, writeCharacter, writeEnemy, writeItem, writeMainFile,
  writeSpecialMove, writeStatusEffect, writeTileAnimation, writeTileBitmap, type Result,
} from "@tk-reawakened/core";
import { extensionOf, foldId, setProjectMembership, setResourcePresentation, type ProjectEditResult } from "@tk-reawakened/native-data";
import type { FileSystemService } from "@tk-reawakened/platform-services";
import { loadProjectMetadata } from "./project-metadata.ts";
import type { ProjectLayout } from "./reserved-folders.ts";

export type RenameUpdate = { readonly path: string; readonly before: Uint8Array; readonly after: Uint8Array };

/** Short enough to show beside the file. */
export type RenameDoubt = "May mention it" | "Cannot rewrite" | "Cannot read";

export type RenameReview = {
  /** Files whose references will follow the new name, by their path before the rename. */
  readonly updates: readonly RenameUpdate[];
  /** Files that may still use the old name afterwards. */
  readonly doubts: readonly { readonly path: string; readonly reason: RenameDoubt }[];
};

type Codec = { read(reader: BinaryReader): Result<unknown>; write(model: never): Result<Uint8Array> };

const codec = <Model>(read: (reader: BinaryReader) => Result<Model>, write: (model: Model) => Result<Uint8Array>): Codec => ({ read, write });

const CODECS: Readonly<Record<string, Codec>> = {
  gam: codec(readMainFile, writeMainFile),
  brd: codec(readBoard, writeBoard),
  tem: codec(readCharacter, writeCharacter),
  chr: codec(readCharacter, writeCharacter),
  itm: codec(readItem, writeItem),
  ene: codec(readEnemy, writeEnemy),
  spc: codec(readSpecialMove, writeSpecialMove),
  ste: codec(readStatusEffect, writeStatusEffect),
  tan: codec(readTileAnimation, writeTileAnimation),
  anm: codec(readAnimation, writeAnimation),
  bkg: codec(readBattleBackground, writeBattleBackground),
  tbm: codec(readTileBitmap, writeTileBitmap),
};

/** Text that can name a file but that nothing here may rewrite: a script's strings, and native documents. */
const isText = (extension: string): boolean => extension === "prg" || extension === "rpg" || (extension.startsWith("tkr") && extension !== "tkrproj");

const skippedFolder = (name: string): boolean => name.startsWith(".") || foldId(name) === "saved";

const slashes = (text: string): string => foldPath(text.replace(/\\/g, "/"));

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, index) => byte === b[index]);

/** ASCII-folded bytes as text, so a name is found in a binary file as well as a text one. */
function folded(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/** Every string in a decoded model that `swap` changes, changed. Byte arrays are left alone. */
function replaceStrings(value: unknown, swap: (text: string) => string | null, found: { count: number }): unknown {
  if (typeof value === "string") {
    const next = swap(value);
    if (next === null) return value;
    found.count += 1;
    return next;
  }
  if (Array.isArray(value)) return value.map((entry) => replaceStrings(entry, swap, found));
  if (value === null || typeof value !== "object" || ArrayBuffer.isView(value)) return value;
  if (value instanceof Map) return new Map([...value].map(([key, entry]) => [key, replaceStrings(entry, swap, found)]));
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, replaceStrings(entry, swap, found)]));
}

/**
 * The stored spellings of the file at `relative` (to the game's folder): with or without its type folder,
 * either slash, any case of A to Z. A tileset's tiles are named by the file and a number.
 */
function referenceSwap(relative: string, newName: string): (text: string) => string | null {
  const full = slashes(relative);
  const slash = full.indexOf("/");
  const spellings = new Set(slash < 0 ? [full] : [full, full.slice(slash + 1)]);
  const oldName = full.slice(full.lastIndexOf("/") + 1);
  const tiles = /\.(tst|iso)$/.test(oldName);
  return (text) => {
    const wanted = slashes(text);
    const digits = tiles ? /\d*$/.exec(wanted)![0] : "";
    if (!spellings.has(wanted.slice(0, wanted.length - digits.length))) return null;
    return text.slice(0, text.length - digits.length - oldName.length) + newName + text.slice(text.length - digits.length);
  };
}

type Storage = Pick<FileSystemService, "listProject" | "readProject">;

async function projectFiles(fs: Storage, projectId: string, folder: string): Promise<{ files: string[]; unread: string[] }> {
  const files: string[] = [];
  const unread: string[] = [];
  const walk = async (at: string): Promise<void> => {
    const listed = await fs.listProject(projectId, at);
    if (!listed.ok) {
      unread.push(at);
      return;
    }
    for (const entry of listed.value) {
      const path = at === "" ? entry.name : `${at}/${entry.name}`;
      if (entry.kind === "file") files.push(path);
      else if (entry.kind === "directory" && !skippedFolder(entry.name)) await walk(path);
    }
  };
  await walk(folder);
  return { files: files.sort(), unread };
}

/** The project document with the old path's name and group moved to the new one, or `null` if it has neither. */
async function movedMetadata(fs: Storage, projectId: string, layout: ProjectLayout, from: string, to: string): Promise<RenameUpdate | { readonly doubt: string } | null> {
  const metadata = await loadProjectMetadata(fs, projectId, layout);
  if (metadata.status === "absent") return null;
  if (metadata.status === "unreadable") return { doubt: metadata.path };
  const named = metadata.project.resources.find((entry) => foldId(entry.asset) === foldId(from));
  const member = metadata.project.membership.find((entry) => foldId(entry.asset) === foldId(from));
  if (named === undefined && member === undefined) return null;
  let text = utf8Decode(metadata.bytes);
  const changes: ((current: string) => ProjectEditResult)[] = [
    ...(named === undefined ? [] : [(current: string) => setResourcePresentation(current, from, null), (current: string) => setResourcePresentation(current, to, named.presentation)]),
    ...(member === undefined ? [] : [(current: string) => setProjectMembership(current, from, null), (current: string) => setProjectMembership(current, to, member.group)]),
  ];
  for (const change of changes) {
    const result = change(text);
    if (!result.ok) return { doubt: metadata.path };
    text = result.text;
  }
  return { path: metadata.path, before: metadata.bytes, after: utf8Encode(text) };
}

/** Read the game's files and say what renaming `from` (a workspace path) to `newName` in the same folder would do. */
export async function reviewRename(fs: Storage, projectId: string, layout: ProjectLayout, from: string, newName: string): Promise<RenameReview> {
  const folder = layout.projectFolder.replace(/^\/+|\/+$/g, "");
  const updates: RenameUpdate[] = [];
  const doubts: { path: string; reason: RenameDoubt }[] = [];
  const oldName = from.slice(from.lastIndexOf("/") + 1);
  // Names are matched ignoring A to Z case, so a change of case alone breaks nothing.
  if ((folder !== "" && !foldPath(from).startsWith(`${foldPath(folder)}/`)) || foldPath(oldName) === foldPath(newName)) return { updates, doubts };
  const relative = folder === "" ? from : from.slice(folder.length + 1);
  const swap = referenceSwap(relative, newName);
  const mention = folded(utf8Encode(oldName));
  const { files, unread } = await projectFiles(fs, projectId, folder);
  for (const path of unread) doubts.push({ path, reason: "Cannot read" });
  for (const path of files) {
    const extension = (extensionOf(foldId(path)) ?? "").replace(/^\./, "");
    const format = CODECS[extension];
    if (format === undefined && !isText(extension)) continue;
    const read = await fs.readProject(projectId, path);
    if (!read.ok) {
      doubts.push({ path, reason: "Cannot read" });
      continue;
    }
    const bytes = read.value;
    const decoded = format?.read(new BinaryReader(bytes));
    if (decoded === undefined || !decoded.ok) {
      if (folded(bytes).includes(mention)) doubts.push({ path, reason: "May mention it" });
      continue;
    }
    const found = { count: 0 };
    const changed = replaceStrings(decoded.value, swap, found);
    if (found.count === 0) continue;
    // Only a file that writes back unchanged can be rewritten without altering anything else in it.
    const same = format!.write(decoded.value as never);
    const written = same.ok && sameBytes(same.value, bytes) ? format!.write(changed as never) : null;
    if (written?.ok === true) updates.push({ path, before: bytes, after: written.value });
    else doubts.push({ path, reason: "Cannot rewrite" });
  }
  const moved = await movedMetadata(fs, projectId, layout, relative, `${relative.slice(0, relative.length - oldName.length)}${newName}`);
  if (moved !== null) {
    if ("doubt" in moved) doubts.push({ path: moved.doubt, reason: "Cannot rewrite" });
    else updates.push(moved);
  }
  return { updates, doubts };
}
