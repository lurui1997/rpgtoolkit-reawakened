// A scene's placements, regions and interactions by name in the scene view (#3188): the list, the details, the canvas
// and the one friendly-name dialog (docs/spec/formats/native-presentation.md).
import { after, afterEach, before, test } from "node:test";
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { moveScenePackPlacement, type Presentation, type Scene, type SceneElementHandle } from "@tk-reawakened/editor-model";
import { createTerrainSceneAssets } from "../src/terrain-assets.ts";

let mountTerrainScene: typeof import("@tk-reawakened/editor-ui").mountTerrainScene;
let commandScopeRegistry: typeof import("@tk-reawakened/editor-ui").commandScopeRegistry;
let act: (callback: () => void | Promise<void>) => Promise<void> | void;
let unmount: (() => void) | null = null;

before(async () => {
  GlobalRegistrator.register();
  ({ act } = await import("preact/test-utils"));
  ({ mountTerrainScene, commandScopeRegistry } = await import("@tk-reawakened/editor-ui"));
});
after(() => GlobalRegistrator.unregister());
afterEach(async () => { await act(() => { unmount?.(); unmount = null; }); document.body.replaceChildren(); });

const scene = {
  contract: "scene", version: "1.0.0-pre.3", projection: "2d", size: { width: 2, height: 1 }, floors: [{ id: "ground" }, { id: "upper" }],
  terrainRegions: [{ id: "green", floor: "ground", terrain: { tileset: "Tiles/a.tkrtst", terrain: "grass" }, coverage: { shape: "tile-grid", spans: [[0, 0, 1]] }, presentation: { friendlyName: "Village green" } }],
  triggers: [{ id: "trigger-1", floor: "ground", program: "talk.prg", presentation: { friendlyName: "Greeting", description: "The old man says hello." } }],
  items: [{ floor: "ground", item: "chest.itm", x: 64, y: 32 }],
  placedPacks: [{ instanceId: "lamp-1", pack: "Packs/a.tkrpack", asset: "lantern", floor: "ground", x: 0, y: 0, presentation: { friendlyName: "Porch lamp" } }],
} as unknown as Scene;

interface Calls { named: [SceneElementHandle, Presentation][]; opened: string[]; changed: Scene[]; nudges: [string, number, number][] }

async function show(problem: string | null = null, withPort = true, delayed = false): Promise<{ el: HTMLElement; calls: Calls; change: (next: Scene) => Promise<void> }> {
  const el = document.createElement("div");
  document.body.append(el);
  const calls: Calls = { named: [], opened: [], changed: [], nudges: [] };
  let current = scene;
  const listeners = new Set<() => void>();
  await act(async () => {
    const view = mountTerrainScene(el, {
      document: { getSnapshot: () => ({ scene: current }), subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } },
      assets: createTerrainSceneAssets({ tilesets: [], assetTiles: [], packs: [] }).source,
      onChange: (next: Scene) => { calls.changed.push(next); current = next; for (const listener of listeners) listener(); },
      onApplyPlacementFloor: (id: string, floor: string) => {
        current = moveScenePackPlacement(current, id, { floor })!;
        calls.changed.push(current);
        for (const listener of listeners) listener();
      },
      onMovePlacement: (id: string, dx: number, dy: number) => {
        calls.nudges.push([id, dx, dy]);
        if (delayed) return;
        const placement = current.placedPacks!.find((entry) => entry.instanceId === id)!;
        current = moveScenePackPlacement(current, id, { x: placement.x + dx, y: placement.y + dy })!;
        calls.changed.push(current);
        for (const listener of listeners) listener();
      },
      nativeBrushes: null,
      curationPort: null,
      onCurateTileset: null,
      ...(!withPort ? {} : {
        elements: {
          name: (handle: SceneElementHandle, presentation: Presentation) => { calls.named.push([handle, presentation]); return problem; },
          linkedPath: ({ role, reference }: { role: string; reference: string }) => `${role === "program" ? "Prg" : "Item"}/${reference}`,
          linkedNames: async () => new Map([["Prg/talk.prg", "Old man's lines"]]),
        },
        onOpenLinked: (path: string) => { calls.opened.push(path); },
      }),
    });
    unmount = () => view.dispose();
  });
  const change = async (next: Scene): Promise<void> => {
    await act(() => { current = next; for (const listener of listeners) listener(); });
  };
  return { el, calls, change };
}

const list = (el: HTMLElement): HTMLElement => el.querySelector('[aria-label="Scene elements"]')!;
const row = (el: HTMLElement, key: string): HTMLButtonElement => list(el).querySelector(`[data-element="${key}"]`)!;
const details = (el: HTMLElement): HTMLElement => el.querySelector('[aria-label="Selected element"]')!;
const press = async (target: Element, key: string, shiftKey = false): Promise<void> => {
  await act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })); });
};
const button = (root: Element, label: string): HTMLButtonElement => [...root.querySelectorAll("button")].find((entry) => entry.textContent === label)!;

test("default pack placement view hides coordinate inputs and moves the selected placement from the scene grid", async () => {
  const { el, calls } = await show();
  equal(el.querySelector('[aria-label="Placement X"]'), null);
  equal(el.querySelector('[aria-label="Placement Y"]'), null);
  await act(() => { row(el, "placedPacks:0").click(); });
  const cell = el.querySelector<HTMLButtonElement>('[data-scene-cell-x="0"]')!;
  await act(() => { cell.focus(); });
  await press(cell, "ArrowRight");
  await press(cell, "ArrowDown");
  const moved = calls.changed.at(-1)?.placedPacks?.[0];
  deepEqual(moved === undefined ? null : [moved.x, moved.y], [1, 1]);
  match(el.textContent ?? "", /Position: 1, 1/);
  await act(() => { row(el, "items:0").click(); cell.focus(); });
  await press(cell, "ArrowRight");
  equal(calls.changed.length, 2, "selecting another element must not move the old placement");
});

test("rapid grid nudges remain relative before the host publishes its next snapshot", async () => {
  const { el, calls, change } = await show(null, true, true);
  await act(() => { row(el, "placedPacks:0").click(); });
  const floor = el.querySelector<HTMLSelectElement>('[data-tkr-placement-floor]')!;
  await act(() => { floor.value = "upper"; floor.dispatchEvent(new Event("change", { bubbles: true })); });
  const cell = el.querySelector<HTMLButtonElement>('[data-scene-cell-x="0"]')!;
  await act(() => { cell.focus(); });
  await press(cell, "ArrowRight");
  await press(cell, "ArrowDown");
  deepEqual(calls.nudges, [["lamp-1", 1, 0], ["lamp-1", 0, 1]]);
  await change(moveScenePackPlacement(scene, "lamp-1", { x: 1, y: 1 })!);
  equal(floor.value, "upper", "a coordinate-only change preserves the pending floor");
  match(el.querySelector('[data-tkr-pack-placements] [role="status"]')!.textContent!, /Position: 1, 1/);
  await act(() => { el.querySelector<HTMLButtonElement>('[data-tkr-placement-move]')!.click(); });
  const applied = calls.changed.at(-1)?.placedPacks?.[0];
  deepEqual(applied === undefined ? null : [applied.floor, applied.x, applied.y], ["upper", 1, 1]);
});

test("the list shows friendly names over what they stand for, by placements, regions and interactions", async () => {
  const { el } = await show();
  deepEqual([...list(el).querySelectorAll('[role="group"]')].map((group) => [group.getAttribute("aria-label"), [...group.querySelectorAll("[data-element]")].map((entry) => entry.getAttribute("aria-label"))]), [
    ["Placements", ["chest.itm", "Porch lamp, lantern"]],
    ["Regions", ["Village green, Terrain green"]],
    ["Interactions", ["Greeting, talk.prg"]],
  ]);
  match(row(el, "placedPacks:0").textContent!, /^Porch lamp/);
  equal(el.querySelector('[data-tkr-placement-select] option[value="lamp-1"]')!.textContent, "Porch lamp (lamp-1 — Packs/a.tkrpack#lantern (missing pack))");
  match(el.querySelector('[data-scene-cell-x="0"]')!.getAttribute("aria-label")!, /Village green, terrain grass, region green/);
});

test("a description is the row's description, opens by a button for touch, and Escape puts it away", async () => {
  const { el } = await show();
  const greeting = row(el, "triggers:0");
  const description = document.getElementById(greeting.getAttribute("aria-describedby")!)!;
  equal(description.textContent, "The old man says hello.");
  const about = greeting.parentElement!.querySelector<HTMLButtonElement>('[aria-label="Show description, Greeting"]')!;
  await act(() => { about.click(); });
  equal(greeting.parentElement!.getAttribute("data-expanded"), "true");
  await press(greeting, "Escape");
  equal(greeting.parentElement!.getAttribute("data-dismissed"), "true");
});

test("arrows move through the elements, and the details give the linked file with its own name", async () => {
  const { el, calls } = await show();
  await act(async () => { row(el, "items:0").focus(); });
  await press(row(el, "items:0"), "End");
  ok(document.activeElement === row(el, "triggers:0"));
  equal(row(el, "triggers:0").getAttribute("aria-current"), "true");
  equal(details(el).querySelector("[data-element-link]")!.textContent, "Old man's lines (talk.prg)");
  await act(() => { button(details(el), "Open Old man's lines").click(); });
  deepEqual(calls.opened, ["Prg/talk.prg"]);
});

test("Shift+F2 on a row names that element and gives the keyboard back to it", async () => {
  const { el, calls } = await show();
  const chest = row(el, "items:0");
  await act(async () => { chest.focus(); });
  await press(chest, "F2", true);
  const dialog = el.querySelector("dialog")!;
  match(dialog.textContent!, /Placement · chest\.itm/);
  const input = dialog.querySelector("input")!;
  equal(input.type, "text");
  await act(() => { input.value = "Rusty chest"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { button(dialog, "Apply").click(); });
  ok(el.querySelector("dialog") === null);
  deepEqual(calls.named.map(([handle, presentation]) => [handle.list, handle.index, handle.id, presentation]), [["items", 0, null, { friendlyName: "Rusty chest", description: "" }]]);
  ok(document.activeElement === row(el, "items:0"), "the keyboard is on the element's row");
});

test("naming run with the keyboard on nothing, as from the palette, lands on the element's row", async () => {
  const { el } = await show();
  await act(async () => { row(el, "items:0").focus(); });
  await act(async () => { row(el, "items:0").blur(); });
  await act(async () => { commandScopeRegistry(el.querySelector(".tkr-scene-element-scope")!)!.execute("sceneElement.editDetails"); });
  await act(async () => { button(el.querySelector("dialog")!, "Cancel").click(); });
  ok(document.activeElement === row(el, "items:0"), "the keyboard is on the element's row");
});

test("Shift+F2 on a canvas cell names the region there, not the selected element, and returns to the cell", async () => {
  const { el, calls } = await show("Not now");
  await act(async () => { row(el, "items:0").focus(); });
  const cell = el.querySelector<HTMLButtonElement>('[data-scene-cell-x="0"]')!;
  await act(async () => { cell.focus(); });
  await press(cell, "F2", true);
  const dialog = el.querySelector("dialog")!;
  equal(dialog.querySelector("input")!.value, "Village green");
  await act(async () => { button(dialog, "Apply").click(); });
  equal(calls.named[0]![0].list, "terrainRegions");
  match(dialog.querySelector('[role="alert"]')!.textContent!, /Not now/);
  await act(async () => { button(dialog, "Cancel").click(); });
  ok(document.activeElement === cell, "the keyboard is back on the cell");
});

test("the selection follows its element when another program moves it", async () => {
  const { el, change } = await show();
  await act(async () => { row(el, "placedPacks:0").focus(); });
  await change({ ...scene, placedPacks: [{ instanceId: "arch-1", pack: "Packs/a.tkrpack", asset: "arch", floor: "ground", x: 8, y: 8 }, ...scene.placedPacks!] } as Scene);
  equal(row(el, "placedPacks:1").getAttribute("aria-current"), "true");
  match(details(el).textContent!, /Porch lamp/);
});

test("undoing the first name, which takes the new id away again, keeps the element selected", async () => {
  const { el, change } = await show();
  const named = { ...scene, items: [{ ...scene.items![0]!, id: "item-1", presentation: { friendlyName: "Old chest" } }] } as Scene;
  await change(named);
  await act(async () => { row(el, "items:0").focus(); });
  await change(scene);
  equal(row(el, "items:0").getAttribute("aria-current"), "true");
  match(details(el).textContent!, /chest\.itm/);
});

test("a host that cannot name elements shows no list", async () => {
  const { el } = await show(null, false);
  ok(el.querySelector('[aria-label="Scene elements"]') === null);
});

test("with nothing selected the name command says why", async () => {
  const { el, calls } = await show();
  const heading = el.querySelector("h2")!;
  const command = commandScopeRegistry(el.querySelector(".tkr-scene-element-scope")!)!.getCommand("sceneElement.editDetails")!;
  equal(command.disabled === true && command.disabledReason, "Select a placement, region or interaction first");
  await press(heading, "F2", true);
  ok(el.querySelector("dialog") === null);
  equal(calls.named.length, 0);
  ok(details(el) === null);
});
