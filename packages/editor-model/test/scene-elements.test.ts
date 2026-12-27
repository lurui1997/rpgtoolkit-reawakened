// Placements, regions and interactions of a scene by name (docs/spec/formats/native-presentation.md#which-name-is-shown).
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { createEmptyItem, utf8Encode, writeItem } from "@tk-reawakened/core";
import { createMemoryPlatformServices } from "@tk-reawakened/platform-services/testing";
import { findSceneElement, loadLinkedAssetNames, nameSceneElement, sceneElements, sceneLinkPath, type SceneElement } from "@tk-reawakened/editor-model";
import { createDocumentIdentity } from "../src/identity.ts";
import { asTerrainSceneDocument, kindForPath } from "../src/kinds.ts";

const path = "Boards/town.tkrscn";
const SOURCE = `contract: scene
version: 1.0.0-pre.2
projection: 2d
size: {width: 4, height: 3}
floors: [{id: ground}]
vectors:
  - floor: ground # the fence
    type: solid
    closed: false
    points: [[0, 0], [32, 0]]
  - id: door
    floor: ground
    type: waypoint
    closed: false
    handle: frontdoor
    points: [[8, 8], [16, 8]]
  - floor: ground
    label: Old pond
    id: pond
    type: under
    closed: true
    points: [[0, 0], [8, 0], [8, 8]]
triggers:
  - floor: ground
    program: sign.prg
  - id: greet
    floor: ground
    program: 'mwin("hi")'
items:
  - floor: ground
    item: chest.itm
    x: 64
    y: 32
  - floor: ground
    x: 0
    y: 0
images:
  - floor: ground
    source: sky.tbm
    x: 0
    y: 0
    transparent: [0, 0, 0]
placedPacks:
  - instanceId: lamp-1
    pack: Packs/props.tkrpack
    asset: lantern
    floor: ground
    x: 24
    y: 40
`;

async function open(source = SOURCE) {
  const host = createMemoryPlatformServices({ files: { [path]: utf8Encode(source) } });
  const opened = await kindForPath(path)!.open(host.fs, createDocumentIdentity("memory-project", path));
  ok(opened.ok, JSON.stringify(opened));
  return asTerrainSceneDocument(opened.document);
}
const elements = (doc: Awaited<ReturnType<typeof open>>): readonly SceneElement[] => sceneElements(doc.getSnapshot().scene);
const at = (doc: Awaited<ReturnType<typeof open>>, list: string, index: number): SceneElement => elements(doc).find((element) => element.list === list && element.index === index)!;

void test("each element is called by its own display value, else its id or ordinal, by category", async () => {
  const doc = await open();
  deepEqual(elements(doc).map((element) => [element.category, element.fallback, element.presentation?.friendlyName ?? null]), [
    ["placement", "chest.itm", null],
    ["placement", "Item 2", null],
    ["placement", "sky.tbm", null],
    ["placement", "lantern", null],
    ["region", "Wall 1", null],
    ["region", "frontdoor", null],
    ["region", "Walk-behind pond", "Old pond"],
    ["interaction", "sign.prg", null],
    ["interaction", "Interaction greet", null],
  ]);
});

void test("naming an element gives it an id, changes no other data, and undoes in one step", async () => {
  const doc = await open();
  const named = nameSceneElement(doc, at(doc, "items", 0), { friendlyName: " Rusty chest ", description: "Holds the key." });
  ok(named.ok && named.editId !== null, JSON.stringify(named));
  // Besides the pre.3 upgrade of the version and the one old label, only the named record changes.
  equal(doc.getSnapshot().text, SOURCE
    .replace("version: 1.0.0-pre.2", "version: 1.0.0-pre.3")
    .replace("    label: Old pond\n    id: pond", "    presentation: {friendlyName: Old pond}\n    id: pond")
    .replace("  - floor: ground\n    item: chest.itm", "  - id: item-1\n    presentation: {friendlyName: Rusty chest, description: Holds the key.}\n    floor: ground\n    item: chest.itm"));
  equal(at(doc, "items", 0).fallback, "chest.itm", "the reference stays what it was");
  ok(doc.undo().ok);
  equal(doc.getSnapshot().text, SOURCE);
});

void test("the same name again is no edit, and clearing removes it", async () => {
  const doc = await open();
  ok(nameSceneElement(doc, at(doc, "triggers", 0), { friendlyName: "Signpost" }).ok);
  const again = nameSceneElement(doc, at(doc, "triggers", 0), { friendlyName: "Signpost", description: "  " });
  deepEqual(again, { ok: true, editId: null });
  ok(nameSceneElement(doc, at(doc, "triggers", 0), null).ok);
  equal(at(doc, "triggers", 0).presentation, null);
});

void test("a name follows its element by id, and is refused when an unnamed element cannot be told apart", async () => {
  const doc = await open();
  const wall = at(doc, "vectors", 0);
  const door = at(doc, "vectors", 1);
  // As another program would: the wall goes, so every later vector moves down a slot.
  const moved = await open(SOURCE.replace(/  - floor: ground # the fence\n[\s\S]*?points: \[\[0, 0\], \[32, 0\]\]\n/, ""));
  equal(findSceneElement(moved.getSnapshot().scene, door), 0, "found by its id in the new slot");
  ok(nameSceneElement(moved, door, { friendlyName: "Front door" }).ok);
  equal(at(moved, "vectors", 0).presentation?.friendlyName, "Front door");
  equal(findSceneElement(moved.getSnapshot().scene, wall), null, "the slot now holds something else");
  const refused = nameSceneElement(moved, wall, { friendlyName: "Fence" });
  ok(!refused.ok);
  equal(at(moved, "vectors", 0).presentation?.friendlyName, "Front door", "nothing was attached elsewhere");
});

void test("a link is opened from its type folder, and only when an editor opens that kind", () => {
  const layout = { projectFolder: "Game/Quest" };
  equal(sceneLinkPath(layout, { role: "item", reference: "town\\chest.itm" }), "Game/Quest/Item/town/chest.itm");
  equal(sceneLinkPath(layout, { role: "program", reference: "sign.prg" }), "Game/Quest/Prg/sign.prg");
  equal(sceneLinkPath(layout, { role: "image", reference: "sky.tbm" }), "Game/Quest/Bitmap/sky.tbm");
  equal(sceneLinkPath(layout, { role: "image", reference: "sky.bmp" }), null);
});

void test("a linked file is called by its project name, else the game's, and unnamed files are left out", async () => {
  const layout = { projectFolder: "Game/Quest" };
  const project = "contract: project\nversion: 1.0.0-pre.1\nresourcePresentation:\n  - asset: Prg/sign.prg\n    presentation: {friendlyName: Read the sign}\n";
  const item = writeItem({ ...createEmptyItem(), minor: 4, movementAnimations: Array(8).fill(""), restAnimation: "", reservedAnimation: "", customStances: [], name: "Potion" });
  ok(item.ok);
  const host = createMemoryPlatformServices({ files: { "Game/Quest/project.tkrproj": utf8Encode(project), "Game/Quest/Prg/sign.prg": utf8Encode("END\n"), "Game/Quest/Prg/other.prg": utf8Encode("END\n"), "Game/Quest/Item/potion.itm": item.value } });
  const found = await loadLinkedAssetNames(host.fs, "memory-project", layout, ["Game/Quest/Prg/SIGN.prg", "Game/Quest/Prg/other.prg", "Game/Quest/Item/potion.itm"]);
  deepEqual([...found], [["Game/Quest/Prg/SIGN.prg", "Read the sign"], ["Game/Quest/Item/potion.itm", "Potion"]]);
});
