/**
 * The project document (docs/spec/formats/native-project.md), first slice: the project's own name,
 * Game-drawer groups, and the names of programs, media and legacy assets. The reader refuses
 * anything outside that contract, and every edit is a splice into the text.
 *
 * Pure text in, text out: no file is touched (G2).
 */

import { isMap, isNode, isScalar, isSeq, LineCounter, parseDocument, visit, type Node, type Pair, type YAMLMap, type YAMLSeq } from "yaml";
import { readDocument } from "./document.ts";
import { foldId } from "./fold.ts";
import { validatePluginData } from "./plugin-data.ts";
import { flowValue, normalizePresentation, pairOf, planPresentation, presentationEntry, presentationProblems, type Presentation } from "./presentation.ts";
import { classifyExtension, extensionOf } from "./registry.ts";
import { applySplices, rangeOf, scalarText, type Splice } from "./splice.ts";
import { parseVersion } from "./version.ts";

export const PROJECT_CONTRACT = "project";
export const PROJECT_VERSION = "1.0.0-pre.1";
export const PROJECT_EXTENSION = ".tkrproj";
export const PROJECT_FILE_NAME = "project.tkrproj";

/** Each Game-drawer category and the type folder its members live under. */
export const PROJECT_CATEGORY_FOLDERS = {
  tiles: "Tiles", boards: "Boards", characters: "Chrs", items: "Item", enemies: "Enemy", specialMoves: "SpcMove",
  statusEffects: "StatusE", backgrounds: "Bkrounds", animations: "Misc", bitmaps: "Bitmap", media: "Media",
  programs: "Prg", fonts: "Font", plugins: "Plugin",
} as const;

export type ProjectCategory = keyof typeof PROJECT_CATEGORY_FOLDERS;
export type ProjectGroup = { readonly id: string; readonly category: ProjectCategory; readonly name: string };
export type ProjectMembership = { readonly asset: string; readonly group: string };
export type ProjectResource = { readonly asset: string; readonly presentation: Presentation };

export type ProjectDocument = {
  readonly version: string;
  readonly presentation?: Presentation;
  readonly groups: readonly ProjectGroup[];
  readonly membership: readonly ProjectMembership[];
  readonly resources: readonly ProjectResource[];
};

export type ProjectProblem = {
  readonly kind: "stamp" | "shape" | "plugin-block" | "edit";
  readonly path: string;
  readonly message: string;
  readonly line: number | null;
};

export type ProjectReadResult =
  | { readonly ok: true; readonly project: ProjectDocument }
  | { readonly ok: false; readonly problems: readonly ProjectProblem[] };

export type ProjectEditResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly problems: readonly ProjectProblem[] };

const ROOT_KEYS = ["contract", "version", "tags", "metadata", "presentation", "organization", "resourcePresentation", "pluginData"] as const;
const LEAD = ["contract", "version", "tags", "metadata"] as const;
const LOCAL_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const problem = (path: string, message: string, kind: ProjectProblem["kind"] = "shape", line: number | null = null): ProjectProblem => ({ kind, path, message, line });
const refused = (path: string, message: string): ProjectEditResult => ({ ok: false, problems: [problem(path, message, "edit")] });

/** Whether `asset` is a path the project document may hold: relative, `/`-separated, no `..`, `\` or `:`. */
export function isProjectAssetPath(asset: string): boolean {
  if (/[\u0000-\u001f\u007f\\:]/.test(asset)) return false;
  return asset.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** Whether a file at `asset` belongs to the drawer category, by the type folder it is under. */
export function isInProjectCategory(asset: string, category: ProjectCategory): boolean {
  return foldId(asset).startsWith(`${foldId(PROJECT_CATEGORY_FOLDERS[category])}/`);
}

/** A project document holding only its stamp. */
export function newProjectText(): string {
  return `contract: ${PROJECT_CONTRACT}\nversion: ${PROJECT_VERSION}\n`;
}

function checkPresentation(value: unknown, path: string, errors: ProjectProblem[]): void {
  for (const found of presentationProblems(value, [])) errors.push(problem([path, ...found.path].join("."), found.message));
  if (!isRecord(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && entry !== "" && entry.trim() === "") errors.push(problem(`${path}.${key}`, "must hold something besides spaces; leave the key out when there is none"));
  }
}

/** A list under `key` whose items are mappings with exactly `keys`; the items that are well shaped. */
function closedList(value: unknown, path: string, keys: readonly string[], errors: ProjectProblem[]): readonly (readonly [Record<string, unknown>, string])[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push(problem(path, "must be a list"));
    return [];
  }
  return value.flatMap((entry, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(entry)) {
      errors.push(problem(at, "must be a mapping"));
      return [];
    }
    for (const key of Object.keys(entry)) if (!keys.includes(key)) errors.push(problem(`${at}.${key}`, `\`${key}\` is not a key here; the contract is closed`));
    for (const key of keys) if (!Object.hasOwn(entry, key)) errors.push(problem(at, `\`${key}\` is required`));
    return [[entry, at] as const];
  });
}

function checkAsset(value: unknown, path: string, seen: Set<string>, errors: ProjectProblem[]): string | null {
  if (typeof value !== "string" || !isProjectAssetPath(value)) {
    errors.push(problem(path, "must be a project-relative path with `/` between parts"));
    return null;
  }
  const folded = foldId(value);
  if (seen.has(folded)) errors.push(problem(path, `\`${value}\` already has an entry in this list`));
  seen.add(folded);
  return value;
}

/** Read one `.tkrproj` document. Any problem makes the whole document unreadable. */
export function readProject(text: string): ProjectReadResult {
  const stamp = readDocument({ path: "(project)", text }, [], ROOT_KEYS);
  if (stamp.stampReports.length > 0) {
    return { ok: false, problems: stamp.stampReports.map((report) => problem(report.key ?? "(document)", report.problem === "unreadable" ? `document unreadable: ${report.reason}` : `stamp ${report.problem}: ${report.reason}`, "stamp", report.line)) };
  }
  const lines = new LineCounter();
  const document = parseDocument(text, { version: "1.2", schema: "core", lineCounter: lines });
  if (document.errors.length > 0) {
    return { ok: false, problems: document.errors.map((error) => problem("(document)", `YAML error: ${error.message.split("\n")[0]!.replace(/:$/, "")}`, "shape", error.linePos?.[0]?.line ?? null)) };
  }
  if (!isMap(document.contents)) return { ok: false, problems: [problem("(document)", "the document is not a mapping")] };
  const pluginProblems = validatePluginData(document, text, lines, ROOT_KEYS);
  if (pluginProblems.length > 0) {
    return { ok: false, problems: pluginProblems.map((entry) => problem(entry.pluginId === null ? "pluginData" : `pluginData.${entry.pluginId}`, `${entry.kind}: ${entry.reason} (found ${JSON.stringify(entry.found)})`, "plugin-block", entry.line)) };
  }
  let raw: unknown;
  try {
    raw = document.toJS();
  } catch (error) {
    return { ok: false, problems: [problem("(document)", `the document cannot be read: ${String(error)}`)] };
  }
  if (!isRecord(raw)) return { ok: false, problems: [problem("(document)", "the document is not a mapping")] };

  const errors: ProjectProblem[] = [];
  for (const key of Object.keys(raw)) if (!(ROOT_KEYS as readonly string[]).includes(key)) errors.push(problem(key, `\`${key}\` is not a key here; the contract is closed`));
  if (raw.contract !== PROJECT_CONTRACT) errors.push(problem("contract", `must be ${PROJECT_CONTRACT}`, "stamp"));
  const version = raw.version;
  if (typeof version !== "string" || !parseVersion(version).ok || (version !== PROJECT_VERSION && !version.startsWith(`${PROJECT_VERSION}+`))) {
    errors.push(problem("version", `\`${String(version)}\` is not a version this reader knows; it reads ${PROJECT_VERSION}`, "stamp"));
  }
  if (raw.tags !== undefined && (!Array.isArray(raw.tags) || !raw.tags.every((tag) => typeof tag === "string" && tag !== ""))) errors.push(problem("tags", "must be a list of non-empty text values"));
  if (raw.metadata !== undefined && !isRecord(raw.metadata)) errors.push(problem("metadata", "must be a mapping"));
  if (raw.presentation !== undefined) checkPresentation(raw.presentation, "presentation", errors);

  let organization: Record<string, unknown> = {};
  if (raw.organization !== undefined) {
    if (!isRecord(raw.organization)) errors.push(problem("organization", "must be a mapping of `groups` and `membership`"));
    else {
      organization = raw.organization;
      for (const key of Object.keys(organization)) if (key !== "groups" && key !== "membership") errors.push(problem(`organization.${key}`, `\`${key}\` is not a key here; the contract is closed`));
    }
  }
  const groups: ProjectGroup[] = [];
  const ids = new Set<string>();
  for (const [entry, at] of closedList(organization.groups, "organization.groups", ["id", "category", "name"], errors)) {
    const { id, category, name } = entry;
    if (typeof id !== "string" || !LOCAL_ID.test(id)) errors.push(problem(`${at}.id`, "must be a lowercase kebab-case id"));
    else if (ids.has(id)) errors.push(problem(`${at}.id`, `\`${id}\` is already the id of a group`));
    else ids.add(id);
    if (typeof category !== "string" || !Object.hasOwn(PROJECT_CATEGORY_FOLDERS, category)) errors.push(problem(`${at}.category`, "must be a Game-drawer category"));
    if (typeof name !== "string" || name.trim() === "" || /[\r\n]/.test(name)) errors.push(problem(`${at}.name`, "must be one line of text"));
    groups.push({ id: id as string, category: category as ProjectCategory, name: name as string });
  }
  const membership: ProjectMembership[] = [];
  const members = new Set<string>();
  for (const [entry, at] of closedList(organization.membership, "organization.membership", ["asset", "group"], errors)) {
    const asset = checkAsset(entry.asset, `${at}.asset`, members, errors);
    if (typeof entry.group !== "string" || !ids.has(entry.group)) errors.push(problem(`${at}.group`, "names no declared group"));
    else if (asset !== null) membership.push({ asset, group: entry.group });
  }
  const resources: ProjectResource[] = [];
  const named = new Set<string>();
  for (const [entry, at] of closedList(raw.resourcePresentation, "resourcePresentation", ["asset", "presentation"], errors)) {
    const asset = checkAsset(entry.asset, `${at}.asset`, named, errors);
    if (asset !== null && classifyExtension(extensionOf(asset)) === "native-registered") errors.push(problem(`${at}.asset`, "is a native document, which holds its own name"));
    const before = errors.length;
    checkPresentation(entry.presentation, `${at}.presentation`, errors);
    if (errors.length > before) continue;
    const value = normalizePresentation(entry.presentation as Presentation);
    if (value === null) errors.push(problem(`${at}.presentation`, "needs a friendly name or a description"));
    else if (asset !== null) resources.push({ asset, presentation: value });
  }
  if (errors.length > 0) return { ok: false, problems: errors };

  const own = raw.presentation === undefined ? null : normalizePresentation(raw.presentation as Presentation);
  return {
    ok: true,
    project: { version: version as string, ...(own === null ? {} : { presentation: own }), groups, membership, resources },
  };
}

// --- Editing -------------------------------------------------------------------------------------

type ListKey = "groups" | "membership" | "resourcePresentation";

const newlineOf = (text: string): string => (text.includes("\r\n") ? "\r\n" : "\n");
const lineStartOf = (text: string, offset: number): number => text.lastIndexOf("\n", offset - 1) + 1;

/** The offset just past the line break of the line the node's content ends on. */
function afterNode(text: string, node: Node): number {
  let end = rangeOf(node)[1];
  while (end > 0 && /[ \t\r\n]/.test(text[end - 1]!)) end -= 1;
  const newline = text.indexOf("\n", end);
  return newline < 0 ? text.length : newline + 1;
}

/** Whether removing the node would lose a comment or an anchor written inside it or trailing it. */
function holdsMarks(node: unknown, ownLead: boolean): boolean {
  let found = false;
  const look = (entry: unknown, lead: boolean): void => {
    if (typeof entry !== "object" || entry === null) return;
    const marked = entry as { anchor?: unknown; comment?: unknown; commentBefore?: unknown };
    if (marked.anchor != null || marked.comment != null || (lead && marked.commentBefore != null)) found = true;
  };
  // A comment above the node itself stays in the file, so it does not count unless the whole key goes.
  look(node, ownLead);
  if (isNode(node)) visit(node, (_key, entry) => { if (entry !== node) look(entry, true); });
  return found;
}

/** The text of a new list record: `- first: …` then the other keys under it. */
function itemText(lines: readonly string[], indent: string, newline: string): string {
  return lines.map((line, index) => `${indent}${index === 0 ? "- " : "  "}${line}`).join(newline) + newline;
}

type Placed = { readonly map: YAMLMap; readonly list: YAMLSeq | null; readonly pair: Pair | null };

/** The mapping and list `key` names, refusing the shapes that cannot be spliced. */
function place(text: string, key: ListKey): { readonly root: YAMLMap; readonly at: Placed | null } | ProjectEditResult {
  const root = parseDocument(text, { version: "1.2", schema: "core" }).contents;
  if (!isMap(root) || root.flow === true) return refused("(document)", "editing needs a block mapping document; edit the file as text");
  let map: YAMLMap = root;
  if (key !== "resourcePresentation") {
    const outer = pairOf(root, "organization");
    if (outer === undefined) return { root, at: null };
    if (!isMap(outer.value) || outer.value.flow === true || outer.value.anchor !== undefined) return refused("organization", "is not a block mapping, so it cannot be edited in place");
    map = outer.value;
  }
  const pair = pairOf(map, key) ?? null;
  if (pair === null) return { root, at: { map, list: null, pair } };
  const list = pair.value;
  if (!isSeq(list) || list.anchor !== undefined || (list.flow === true && list.items.length > 0)) return refused(key, "is not a block list, so it cannot be edited in place");
  return { root, at: { map, list, pair } };
}

const isRefusal = (value: object): value is ProjectEditResult => "ok" in value;

/** The offset a new root key goes at: before the first later key, else at the end. */
function rootOffset(text: string, root: YAMLMap, key: string): Splice {
  const order = ROOT_KEYS.indexOf(key as (typeof ROOT_KEYS)[number]);
  const later = root.items.find((pair) => isScalar(pair.key) && ROOT_KEYS.indexOf(String(pair.key.value) as (typeof ROOT_KEYS)[number]) > order);
  let at = later === undefined ? text.length : lineStartOf(text, rangeOf(later.key as Node)[0]);
  // Stay above the comment lines that describe the later key.
  while (later !== undefined && at > 0) {
    const previous = lineStartOf(text, at - 1);
    // Only column 0: an indented `#` line can be the text of a block scalar, not a comment.
    if (text[previous] !== "#") break;
    at = previous;
  }
  return { start: at, end: at, text: at > 0 && text[at - 1] !== "\n" ? newlineOf(text) : "" };
}

/** Add one record to a list, before the first record that sorts after it. */
function insertRecord(text: string, key: ListKey, lines: readonly string[], sortKey: string, keyOf: "id" | "asset"): ProjectEditResult {
  const found = place(text, key);
  if (isRefusal(found)) return found;
  const { root, at } = found;
  const newline = newlineOf(text);
  if (at === null) {
    const target = rootOffset(text, root, "organization");
    return { ok: true, text: applySplices(text, [{ ...target, text: `${target.text}organization:${newline}  ${key}:${newline}${itemText(lines, "    ", newline)}` }]) };
  }
  const { map, list, pair } = at;
  const column = (node: Node): string => " ".repeat(rangeOf(node)[0] - lineStartOf(text, rangeOf(node)[0]));
  if (list === null) {
    if (map === root) {
      const target = rootOffset(text, root, key);
      return { ok: true, text: applySplices(text, [{ ...target, text: `${target.text}${key}:${newline}${itemText(lines, "  ", newline)}` }]) };
    }
    const indent = column(map.items[0]!.key as Node);
    const end = afterNode(text, map);
    const lead = end > 0 && text[end - 1] !== "\n" ? newline : "";
    return { ok: true, text: applySplices(text, [{ start: end, end, text: `${lead}${indent}${key}:${newline}${itemText(lines, `${indent}  `, newline)}` }]) };
  }
  if (list.items.length === 0) {
    const keyNode = pair!.key as Node;
    const indent = column(keyNode);
    const colon = text.indexOf(":", rangeOf(keyNode)[1]);
    const [start, end] = rangeOf(list);
    if (text.slice(colon + 1, start).trim() !== "") return refused(key, "is written in a way that cannot be edited in place");
    const rest = text.slice(end, afterNode(text, list)).trim();
    if (rest !== "" || text.slice(start, end).includes("#")) return refused(key, "has a comment at its empty list; edit the file as text");
    return { ok: true, text: applySplices(text, [{ start: colon + 1, end: afterNode(text, list), text: `${newline}${itemText(lines, `${indent}  `, newline)}` }]) };
  }
  const bulletStart = (item: Node): number => lineStartOf(text, rangeOf(item)[0]);
  const first = list.items[0] as Node;
  const indent = /^[ \t]*/.exec(text.slice(bulletStart(first)))![0];
  const after = list.items.find((item) => {
    const value = isMap(item) ? item.get(keyOf) : undefined;
    return typeof value === "string" && (keyOf === "asset" ? foldId(value) : value) > sortKey;
  }) as Node | undefined;
  let offset = after === undefined ? afterNode(text, list.items[list.items.length - 1] as Node) : bulletStart(after);
  while (after !== undefined && offset > 0) {
    const previous = lineStartOf(text, offset - 1);
    if (!text.startsWith(`${indent}#`, previous)) break;
    offset = previous;
  }
  const lead = offset > 0 && text[offset - 1] !== "\n" ? newline : "";
  return { ok: true, text: applySplices(text, [{ start: offset, end: offset, text: `${lead}${itemText(lines, indent, newline)}` }]) };
}

/** Remove the record at `index`, and the keys that would be left empty. */
function removeRecord(text: string, key: ListKey, index: number): ProjectEditResult {
  const found = place(text, key);
  if (isRefusal(found)) return found;
  const { root, at } = found;
  if (at === null || at.list === null) return refused(key, "there is no such entry");
  const { map, list, pair } = at;
  const lost = "holds a comment or an anchor that removing it would lose; edit the file as text";
  if (list.items.length > 1) {
    const item = list.items[index] as Node;
    if (holdsMarks(item, false)) return refused(`${key}[${index}]`, lost);
    const start = lineStartOf(text, rangeOf(item)[0]);
    return { ok: true, text: applySplices(text, [{ start, end: afterNode(text, item), text: "" }]) };
  }
  // The only record: the key goes with it, and so does an `organization` left with no list.
  const wholeSection = map !== root && map.items.length === 1;
  const target = wholeSection ? pairOf(root, "organization")! : pair!;
  if (holdsMarks(target.value, true) || holdsMarks(target.key, false)) return refused(key, lost);
  const start = lineStartOf(text, rangeOf(target.key as Node)[0]);
  return { ok: true, text: applySplices(text, [{ start, end: afterNode(text, target.value as Node), text: "" }]) };
}

type Raw = Record<string, any>;
type Planned = ProjectEditResult & { readonly expect?: (raw: Raw) => void };

/** A copy with nothing shared, so a change to one place in it is a change to that place only. */
function unshared(value: unknown, within: Set<unknown> = new Set()): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (within.has(value)) return "(recursive)";
  within.add(value);
  const copy = Array.isArray(value)
    ? value.map((entry) => unshared(entry, within))
    : Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, unshared(entry, within)]));
  within.delete(value);
  return copy;
}

/** What a document says, with key order, record order and empty sections set aside. */
function meaning(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(meaning).sort().join(",")}]`;
  if (!isRecord(value)) return typeof value === "number" ? `#${value}` : JSON.stringify(value) ?? "?";
  const entries = Object.entries(value).flatMap(([key, entry]) => {
    const written = meaning(entry);
    return written === "[]" || written === "{}" ? [] : [`${JSON.stringify(key)}:${written}`];
  });
  return `{${entries.sort().join(",")}}`;
}

const rawOf = (text: string): Raw => unshared(parseDocument(text, { version: "1.2", schema: "core" }).toJS()) as Raw;

/**
 * Run one edit on a readable document. The result must read, and must say exactly what the old text
 * said with the asked change made: a splice that would alter anything else is refused.
 */
function edit(text: string, run: (project: ProjectDocument) => Planned): ProjectEditResult {
  const before = readProject(text);
  if (!before.ok) return before;
  const result = run(before.project);
  if (!result.ok) return result;
  if (result.text === text) return { ok: true, text };
  const after = readProject(result.text);
  // The reader's own reason: an asset path the contract excludes, or a splice this shape cannot take.
  if (!after.ok) return { ok: false, problems: after.problems.map((found) => ({ ...found, message: `the edit would leave a document the reader refuses: ${found.message}` })) };
  const wanted = rawOf(text);
  result.expect?.(wanted);
  return meaning(rawOf(result.text)) === meaning(wanted)
    ? { ok: true, text: result.text }
    : refused("(document)", "this cannot be changed in place without altering something else in the file; edit the file as text");
}

/** A planned splice and what it is meant to do to the document's content. */
const expecting = (result: ProjectEditResult, expect: (raw: Raw) => void): Planned => (result.ok ? { ...result, expect } : result);

const samePresentation = (left: Presentation | null, right: Presentation | null): boolean =>
  left?.friendlyName === right?.friendlyName && left?.description === right?.description;

function changePresentation(text: string, target: readonly (string | number)[], next: Presentation | null, lead: readonly string[]): ProjectEditResult {
  const plan = planPresentation(text, target, next, lead);
  return plan.ok ? { ok: true, text: applySplices(text, plan.splices) } : refused(target.join(".") || "presentation", plan.message);
}

/** Set or clear the project's own friendly name and description. */
export function setProjectPresentation(text: string, next: Presentation | null): ProjectEditResult {
  return edit(text, (project) => {
    const wanted = normalizePresentation(next);
    if (samePresentation(project.presentation ?? null, wanted)) return { ok: true, text };
    return expecting(changePresentation(text, [], wanted, LEAD), (raw) => {
      if (wanted === null) delete raw.presentation;
      else raw.presentation = wanted;
    });
  });
}

/** Set or clear the name and description of a program, media file or legacy asset. */
export function setResourcePresentation(text: string, asset: string, next: Presentation | null): ProjectEditResult {
  return edit(text, (project) => {
    const wanted = normalizePresentation(next);
    const index = project.resources.findIndex((entry) => foldId(entry.asset) === foldId(asset));
    if (samePresentation(project.resources[index]?.presentation ?? null, wanted)) return { ok: true, text };
    if (wanted === null) return expecting(removeRecord(text, "resourcePresentation", index), (raw) => { raw.resourcePresentation.splice(index, 1); });
    if (index >= 0) return expecting(changePresentation(text, ["resourcePresentation", index], wanted, ["asset"]), (raw) => { raw.resourcePresentation[index].presentation = wanted; });
    return expecting(insertRecord(text, "resourcePresentation", [`asset: ${scalarText(asset, null)}`, presentationEntry(wanted)], foldId(asset), "asset"), (raw) => {
      (raw.resourcePresentation ??= []).push({ asset, presentation: wanted });
    });
  });
}

/** The id for a new group: its name in kebab case, with a number when that is taken. */
export function projectGroupId(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32)).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "group";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

const oneLine = (name: string): string => name.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** Add an empty group to a category; `id` is the new group's. */
export function addProjectGroup(text: string, category: ProjectCategory, name: string): ProjectEditResult & { readonly id?: string } {
  let id: string | undefined;
  const result = edit(text, (project) => {
    const line = oneLine(name);
    if (line === "") return refused("organization.groups", "a group needs a name");
    id = projectGroupId(line, new Set(project.groups.map((group) => group.id)));
    const group = { id, category, name: line };
    return expecting(insertRecord(text, "groups", [`id: ${scalarText(id, null)}`, `category: ${category}`, `name: ${scalarText(line, null)}`], id, "id"), (raw) => {
      ((raw.organization ??= {}).groups ??= []).push(group);
    });
  });
  return result.ok && id !== undefined ? { ...result, id } : result;
}

/** Replace one scalar of the record at `index`, keeping its quote style. */
function replaceScalar(text: string, key: ListKey, index: number, field: string, value: string): ProjectEditResult {
  const found = place(text, key);
  if (isRefusal(found)) return found;
  const item = found.at?.list?.items[index];
  const scalar = isMap(item) ? pairOf(item, field)?.value : undefined;
  if (!isScalar(scalar) || scalar.anchor !== undefined || scalar.type === "BLOCK_FOLDED" || scalar.type === "BLOCK_LITERAL") {
    return refused(`${key}[${index}].${field}`, "cannot be replaced in place; edit the file as text");
  }
  const [start, end] = rangeOf(scalar);
  if (text.slice(start, end).includes("\n")) return refused(`${key}[${index}].${field}`, "spans more than one line; edit the file as text");
  const written = (item as YAMLMap).flow === true ? flowValue(value, scalar) : scalarText(value, scalar);
  return { ok: true, text: applySplices(text, [{ start, end, text: written }]) };
}

/** Rename a group. Its id stays. */
export function renameProjectGroup(text: string, id: string, name: string): ProjectEditResult {
  return edit(text, (project) => {
    const index = project.groups.findIndex((group) => group.id === id);
    const line = oneLine(name);
    if (index < 0) return refused("organization.groups", "there is no such group");
    if (line === "") return refused(`organization.groups[${index}].name`, "a group needs a name");
    if (project.groups[index]!.name === line) return { ok: true, text };
    return expecting(replaceScalar(text, "groups", index, "name", line), (raw) => { raw.organization.groups[index].name = line; });
  });
}

/** Put `asset` in a group, or with `null` in none. An asset has at most one home. */
export function setProjectMembership(text: string, asset: string, group: string | null): ProjectEditResult {
  return edit(text, (project) => {
    const index = project.membership.findIndex((entry) => foldId(entry.asset) === foldId(asset));
    if (group === null) return index < 0 ? { ok: true, text } : expecting(removeRecord(text, "membership", index), (raw) => { raw.organization.membership.splice(index, 1); });
    const home = project.groups.find((candidate) => candidate.id === group);
    if (home === undefined) return refused("organization.membership", "there is no such group");
    if (!isInProjectCategory(asset, home.category)) return refused("organization.membership", `\`${asset}\` is not under ${PROJECT_CATEGORY_FOLDERS[home.category]}/, so it cannot join a group of that category`);
    if (index >= 0) {
      if (project.membership[index]!.group === group) return { ok: true, text };
      return expecting(replaceScalar(text, "membership", index, "group", group), (raw) => { raw.organization.membership[index].group = group; });
    }
    return expecting(insertRecord(text, "membership", [`asset: ${scalarText(asset, null)}`, `group: ${scalarText(group, null)}`], foldId(asset), "asset"), (raw) => {
      ((raw.organization ??= {}).membership ??= []).push({ asset, group });
    });
  });
}

/** Delete a group and its memberships in one edit. No asset or annotation is touched. */
export function removeProjectGroup(text: string, id: string): ProjectEditResult {
  return edit(text, (project) => {
    const index = project.groups.findIndex((group) => group.id === id);
    if (index < 0) return refused("organization.groups", "there is no such group");
    let edited = text;
    for (let member = project.membership.length - 1; member >= 0; member--) {
      if (project.membership[member]!.group !== id) continue;
      const removed = removeRecord(edited, "membership", member);
      if (!removed.ok) return removed;
      edited = removed.text;
    }
    return expecting(removeRecord(edited, "groups", index), (raw) => {
      raw.organization.groups.splice(index, 1);
      if (raw.organization.membership !== undefined) raw.organization.membership = raw.organization.membership.filter((entry: Raw) => entry.group !== id);
    });
  });
}
