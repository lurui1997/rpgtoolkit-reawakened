// The project document (docs/spec/formats/native-project.md).
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { addProjectGroup, newProjectText, readProject, removeProjectGroup, renameProjectGroup, setProjectMembership, setProjectPresentation, setResourcePresentation, type ProjectEditResult } from "../src/index.ts";

const STAMP = newProjectText();
const EXAMPLE = /```yaml\n([\s\S]*?)```/.exec(readFileSync(new URL("../../../docs/spec/formats/native-project.md", import.meta.url), "utf8"))![1]!;

function text(result: ProjectEditResult): string {
  if (!result.ok) throw new Error(result.problems.map((found) => `${found.path}: ${found.message}`).join("; "));
  return result.text;
}

function project(source: string) {
  const read = readProject(source);
  if (!read.ok) throw new Error(read.problems.map((found) => `${found.path}: ${found.message}`).join("; "));
  return read.project;
}

test("the spec's example and a stamp alone read", () => {
  deepEqual(project(STAMP), { version: "1.0.0-pre.1", groups: [], membership: [], resources: [] });
  const read = project(EXAMPLE);
  deepEqual(read.presentation, { friendlyName: "Brookvale Adventure", description: "A small game about a village." });
  deepEqual(read.membership, [{ asset: "Prg/old-man.prg", group: "village-conversations" }]);
  equal(read.resources[0]!.presentation.friendlyName, "Talk to old man");
});

test("every case the page refuses is refused", () => {
  const group = "{id: a, category: programs, name: A}";
  const cases = [
    "contract: scene\nversion: 1.0.0-pre.1\n",
    "contract: project\nversion: 1.0.0\n",
    `${STAMP}game: {title: x}\n`,
    `${STAMP}name: x\n`,
    `${STAMP}organization:\n  groups: [{id: a, category: programs, name: A, colour: red}]\n`,
    `${STAMP}organization: {groups: {}}\n`,
    `${STAMP}organization: {membership: [Prg/a.prg]}\n`,
    `${STAMP}presentation: Talk\n`,
    `${STAMP}presentation: {title: x}\n`,
    `${STAMP}presentation: {friendlyName: " "}\n`,
    `${STAMP}organization: {groups: [{id: Village, category: programs, name: A}]}\n`,
    `${STAMP}organization: {groups: [{id: a, category: scripts, name: A}]}\n`,
    `${STAMP}organization: {groups: [{id: a, category: programs, name: " "}]}\n`,
    `${STAMP}organization: {groups: [${group}, ${group}]}\n`,
    `${STAMP}organization: {groups: [${group}], membership: [{asset: Prg/a.prg, group: b}]}\n`,
    ...["../x.prg", "'Prg\\a.prg'", "/Prg/a.prg", "'C:/a.prg'"].map((asset) => `${STAMP}resourcePresentation: [{asset: ${asset}, presentation: {friendlyName: x}}]\n`),
    `${STAMP}resourcePresentation: [{asset: Prg/A.prg, presentation: {friendlyName: x}}, {asset: prg/a.prg, presentation: {friendlyName: y}}]\n`,
    `${STAMP}resourcePresentation: [{asset: Boards/town.tkrscn, presentation: {friendlyName: x}}]\n`,
    `${STAMP}resourcePresentation: [{asset: Prg/a.prg, presentation: {}}]\n`,
    `${STAMP}pluginData: {com.example.a: {version: 1, data: {}}}\n`,
    `${STAMP}resourcePresentation: [{asset: Prg/a.prg, presentation: {friendlyName: 1984}}]\n`,
    `${STAMP}resourcePresentation: [{asset: Prg/a.prg, presentation: {description: [a]}}]\n`,
    `${STAMP}presentation: {friendlyName: true}\n`,
  ];
  for (const source of cases) equal(readProject(source).ok, false, source);
});

test("naming assets keeps entries in path order, and clearing them restores the bytes", () => {
  const second = text(setResourcePresentation(STAMP, "Prg/b.prg", { friendlyName: "Second" }));
  const both = text(setResourcePresentation(second, "Prg/A.prg", { description: "First, in [order]" }));
  equal(both, `${STAMP}resourcePresentation:\n  - asset: Prg/A.prg\n    presentation: {description: "First, in [order]"}\n  - asset: Prg/b.prg\n    presentation: {friendlyName: Second}\n`);
  equal(text(setResourcePresentation(both, "prg/a.PRG", null)), second);
  equal(text(setResourcePresentation(second, "Prg/b.prg", null)), STAMP);
  equal(text(setResourcePresentation(STAMP, "Prg/b.prg", null)), STAMP);
});

test("groups and membership: one home per asset, and deleting a group frees its members", () => {
  const added = addProjectGroup(STAMP, "programs", "Village talk");
  equal(added.id, "village-talk");
  const again = addProjectGroup(text(added), "programs", "Village talk");
  equal(again.id, "village-talk-2");
  let source = text(setProjectMembership(text(again), "Prg/a.prg", "village-talk"));
  source = text(setProjectMembership(source, "Prg/a.prg", "village-talk-2"));
  deepEqual(project(source).membership, [{ asset: "Prg/a.prg", group: "village-talk-2" }]);
  source = text(renameProjectGroup(source, "village-talk-2", "Old man"));
  deepEqual(project(source).groups.map((group) => [group.id, group.name]), [["village-talk", "Village talk"], ["village-talk-2", "Old man"]]);
  equal(setProjectMembership(source, "Media/a.mid", "village-talk").ok, false);
  source = text(removeProjectGroup(source, "village-talk-2"));
  deepEqual(project(source).membership, []);
  equal(text(removeProjectGroup(source, "village-talk")), STAMP);
  equal(text(setProjectMembership(text(added), "Prg/a.prg", null)), text(added));
});

test("edits keep comments, order, line endings and plugin blocks, and refuse to lose a comment", () => {
  const source = `${STAMP}resourcePresentation:\n  # the greeting\n  - asset: Prg/b.prg\n    presentation: {friendlyName: Greet} # short\n# plugins\npluginData:\n  com.example.a:\n    version: 1.0.0\n    data: {x: 1}\n`;
  const added = text(setResourcePresentation(source, "Prg/c.prg", { friendlyName: "C" }));
  equal(added, source.replace("# short\n", "# short\n  - asset: Prg/c.prg\n    presentation: {friendlyName: C}\n"));
  equal(setResourcePresentation(source, "Prg/b.prg", null).ok, false);
  const grouped = text(addProjectGroup(source, "programs", "Talk"));
  ok(grouped.includes("organization:\n  groups:\n    - id: talk\n      category: programs\n      name: Talk\nresourcePresentation:"));
  const windows = source.replace(/\n/g, "\r\n");
  ok(!/[^\r]\n/.test(text(setResourcePresentation(windows, "Prg/c.prg", { friendlyName: "C" }))));
  const own = text(setProjectPresentation(source, { friendlyName: "Village" }));
  equal(own, source.replace("version: 1.0.0-pre.1\n", "version: 1.0.0-pre.1\npresentation: {friendlyName: Village}\n"));
});

test("an empty list written by hand takes the first entry", () => {
  const source = `${STAMP}organization:\n  groups: []\nresourcePresentation: []\n`;
  const named = text(setResourcePresentation(text(addProjectGroup(source, "programs", "Talk")), "Prg/a.prg", { friendlyName: "A" }));
  equal(project(named).groups.length, 1);
  equal(project(named).resources.length, 1);
});

test("an edit never alters text it was not asked to change", () => {
  const block = `${STAMP}presentation:\n  description: |\n    A village game.\n    # Chapter one\nresourcePresentation:\n  - asset: Prg/b.prg\n    presentation: {friendlyName: B}\n`;
  const grouped = text(addProjectGroup(block, "programs", "Talk"));
  equal(project(grouped).presentation!.description, "A village game.\n# Chapter one");
  ok(grouped.includes("    # Chapter one\norganization:\n"));

  const flow = `${STAMP}organization:\n  groups:\n    - {id: g, category: programs, name: Old}\n`;
  for (const name of ["x,", "Inn, the", "a}", "#1: [best]"]) equal(project(text(renameProjectGroup(flow, "g", name))).groups[0]!.name, name);

  const commented = `${STAMP}resourcePresentation: [\n  # keep me\n]\n`;
  equal(setResourcePresentation(commented, "Prg/a.prg", { friendlyName: "A" }).ok, false);

  const shared = `${STAMP}organization:\n  groups:\n    - &g {id: g, category: programs, name: Old}\nmetadata: {copy: *g}\n`;
  equal(renameProjectGroup(shared, "g", "New").ok, false);

  const kept = `${STAMP}metadata:\n  note: |+\n    hi\n\n`;
  const named = setProjectPresentation(kept, { friendlyName: "Village" });
  ok(!named.ok || named.text.endsWith("    hi\n\n"));

  const above = `${STAMP}resourcePresentation:\n  - asset: Prg/a.prg\n    presentation: {friendlyName: A}\n  # about c\n  - asset: Prg/c.prg\n    presentation: {friendlyName: C}\n`;
  ok(text(setResourcePresentation(above, "Prg/b.prg", { friendlyName: "B" })).includes("Prg/b.prg\n    presentation: {friendlyName: B}\n  # about c\n"));
});

test("a change that would take a comment, a folded value or a shared list with it is refused", () => {
  const two = `${STAMP}resourcePresentation:\n  - asset: Prg/a.prg\n    # why\n    presentation: {friendlyName: A}\n  - asset: Prg/b.prg\n    presentation: {friendlyName: B}\n`;
  equal(setResourcePresentation(two, "Prg/a.prg", null).ok, false);
  const folded = `${STAMP}organization:\n  groups:\n    - id: g\n      category: programs\n      name: >-\n        Old\n`;
  equal(renameProjectGroup(folded, "g", "New").ok, false);
  const anchored = `${STAMP}resourcePresentation: &all\n  - asset: Prg/a.prg\n    presentation: {friendlyName: A}\nmetadata: {copy: *all}\n`;
  equal(setResourcePresentation(anchored, "Prg/b.prg", { friendlyName: "B" }).ok, false);
});

test("an asset the document may not name is refused with the reason", () => {
  for (const [asset, reason] of [["../a.prg", /project-relative path/], ["Boards/town.tkrscn", /native document/]] as const) {
    const result = setResourcePresentation(STAMP, asset, { friendlyName: "A" });
    ok(!result.ok);
    match(result.problems[0]!.message, reason);
  }
});
