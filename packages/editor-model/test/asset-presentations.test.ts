import { deepEqual, equal, ok } from "node:assert/strict";
import test from "node:test";
import { utf8Decode, utf8Encode } from "@tk-reawakened/core";
import { createMemoryPlatformServices } from "@tk-reawakened/platform-services/testing";
import { createAssetPresentations, createDocumentWorkspace } from "@tk-reawakened/editor-model";

const layout = { projectFolder: "Game/Quest" };
const SCENE = "Game/Quest/Boards/town.tkrscn";
const PROGRAM = "Game/Quest/Prg/a.prg";

async function host(files: Record<string, string>) {
  const services = createMemoryPlatformServices({ files: Object.fromEntries(Object.entries(files).map(([path, value]) => [path, utf8Encode(value)])) });
  const workspace = createDocumentWorkspace({ projectId: "memory-project", services });
  const names = createAssetPresentations({ projectId: "memory-project", fs: services.fs, workspace, show: async (path) => { ok((await workspace.open(path)).ok); }, document: workspace.document });
  const text = async (path: string): Promise<string> => {
    const read = await services.fs.read(path);
    ok(read.ok);
    return utf8Decode(read.value);
  };
  return { services, workspace, names, text };
}

const scene = "contract: scene\nversion: 1.0.0-pre.3\nprojection: 2d\nsize: {width: 2, height: 1}\nfloors:\n  - id: ground\n";

test("a program's name goes to the project file, and the program is untouched", async () => {
  const { names, text } = await host({ [PROGRAM]: "END\n" });
  const saved = await names.save(layout, PROGRAM, { friendlyName: "Talk to old man" });
  deepEqual(saved, { ok: true, note: null });
  equal(await text(PROGRAM), "END\n");
  ok((await text("Game/Quest/project.tkrproj")).includes("asset: Prg/a.prg"));
  const labels = await names.load(layout, [PROGRAM]);
  equal(labels.byPath.get("game/quest/prg/a.prg")?.presentation?.friendlyName, "Talk to old man");
  deepEqual(labels.problems, []);
});

test("naming a closed scene opens it and edits it; nothing is written or built until it is saved", async () => {
  const board = "Game/Quest/Boards/town.brd";
  const { names, workspace, text, services } = await host({ [SCENE]: scene, [board]: "a board the scene does not own" });
  deepEqual(await names.save(layout, SCENE, null), { ok: true, note: null });
  equal(workspace.documents().length, 0, "an unchanged name opens nothing");
  deepEqual(await names.save(layout, SCENE, { friendlyName: "Town" }), { ok: true, note: "Save the scene" });
  equal(await text(SCENE), scene);
  equal(await text(board), "a board the scene does not own");
  equal((await services.fs.stat("Game/Quest/project.tkrproj")).ok, false);
  equal(workspace.documents().length, 1);
  equal((await names.load(layout, [SCENE])).byPath.get("game/quest/boards/town.tkrscn")?.presentation?.friendlyName, "Town");
});

test("a scene that is not text hides only its own name", async () => {
  const { names, services } = await host({ [PROGRAM]: "END\n" });
  ok((await services.fs.write(SCENE, new Uint8Array([0xff, 0xfe, 0x00]))).ok);
  await names.save(layout, PROGRAM, { friendlyName: "Intro" });
  const labels = await names.load(layout, [SCENE, PROGRAM]);
  equal(labels.byPath.size, 1);
  equal((await names.save(layout, SCENE, { friendlyName: "Town" })).ok, false);
});

test("an open scene takes the name as an unsaved, undoable edit", async () => {
  const { names, workspace, text } = await host({ [SCENE]: scene });
  const opened = await workspace.open(SCENE);
  ok(opened.ok);
  deepEqual(await names.save(layout, SCENE, { friendlyName: "Town" }), { ok: true, note: "Save the scene" });
  equal(await text(SCENE), scene);
  equal((await names.load(layout, [SCENE])).byPath.get("game/quest/boards/town.tkrscn")?.presentation?.friendlyName, "Town");
  ok(workspace.undo(opened.document).ok);
  equal((await names.load(layout, [SCENE])).byPath.size, 0);
});

test("a kind with no place for a name is refused, and a damaged project file is reported", async () => {
  const { names, text } = await host({ "Game/Quest/project.tkrproj": "contract: project\nversion: 9.0.0\n", [PROGRAM]: "END\n" });
  equal(typeof names.editable(layout, "Game/Quest/Tiles/a.tkrtst"), "string");
  equal(typeof names.editable(layout, "Elsewhere/a.prg"), "string");
  equal((await names.save(layout, PROGRAM, { friendlyName: "A" })).ok, false);
  equal(await text("Game/Quest/project.tkrproj"), "contract: project\nversion: 9.0.0\n");
  equal((await names.load(layout, [PROGRAM])).problems.length, 1);
});

test("groups arrange the drawer and never touch a file; a removed group can be brought back", async () => {
  const { names, text } = await host({ [PROGRAM]: "END\n" });
  const load = async () => {
    const labels = await names.load(layout, [PROGRAM]);
    return { groups: labels.groups.map((group) => group.name), home: labels.home.get("game/quest/prg/a.prg") };
  };
  ok((await names.organize(layout, { type: "create", category: "programs", name: "Dialogue", path: PROGRAM })).ok);
  const made = await load();
  deepEqual(made.groups, ["Dialogue"]);
  ok(made.home !== undefined);
  const id = made.home;
  ok((await names.organize(layout, { type: "rename", id, name: "Talk" })).ok);
  deepEqual(await load(), { groups: ["Talk"], home: id });
  const before = await text("Game/Quest/project.tkrproj");

  const removed = await names.organize(layout, { type: "remove", id });
  ok(removed.ok && removed.undo !== null);
  deepEqual(await load(), { groups: [], home: undefined });
  equal(await removed.undo!(), null);
  equal(await text("Game/Quest/project.tkrproj"), before);
  equal(await text(PROGRAM), "END\n");
});

test("a removal cannot be undone over a later change to the project file", async () => {
  const { names } = await host({ [PROGRAM]: "END\n" });
  ok((await names.organize(layout, { type: "create", category: "programs", name: "Dialogue", path: PROGRAM })).ok);
  const id = (await names.load(layout, [PROGRAM])).groups[0]!.id;
  const removed = await names.organize(layout, { type: "remove", id });
  ok(removed.ok && removed.undo !== null);
  ok((await names.save(layout, PROGRAM, { friendlyName: "Intro" })).ok);
  equal(await removed.undo!(), "The project changed since the group was removed.");
  equal((await names.load(layout, [PROGRAM])).byPath.size, 1);
});
