// Renaming a file and the references to it (#3187, docs/design/rename-references.md), over the real workspace and the
// in-memory host.
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { BinaryReader, readMainFile, utf8Decode, utf8Encode, writeMainFile } from "@tk-reawakened/core";
import { platformError } from "@tk-reawakened/platform-services";
import { createMemoryPlatformServices } from "@tk-reawakened/platform-services/testing";
import { createDocumentWorkspace, createProjectTree } from "../src/index.ts";
import { exampleBoard, exampleCharacter, exampleMain } from "./fixtures.ts";

const ID = "memory-project";

/** A main file whose first board is `board`. */
function mainStartingAt(board: string): Uint8Array {
  const read = readMainFile(new BinaryReader(exampleMain(9)));
  if (!read.ok) throw new Error("fixture");
  const written = writeMainFile({ ...read.value, initBoard: board });
  if (!written.ok) throw new Error(written.error.message);
  return written.value;
}

const PROJECT = "contract: project\nversion: 1.0.0-pre.1\nresourcePresentation:\n  - asset: Boards/village.brd\n    presentation:\n      friendlyName: The village\n";

function setup(options: { readonly answer?: "rename" | "cancel"; readonly atomic?: boolean } = {}) {
  const host = createMemoryPlatformServices({
    files: {
      "Main/example.gam": mainStartingAt("village.brd"),
      "Boards/village.brd": exampleBoard(4),
      "Chrs/hero.tem": exampleCharacter(),
      "Prg/start.prg": utf8Encode('send("Village.brd", 1, 1, 1)\n'),
      "project.tkrproj": utf8Encode(PROJECT),
    },
  });
  const asked: string[] = [];
  const fs = options.atomic === false
    ? { ...host.fs, rename: async () => platformError("unavailable", "No rename here.") }
    : host.fs;
  const services = {
    ...host,
    fs,
    dialogs: { ...host.dialogs, ask: async (question: { readonly detail: string }) => { asked.push(question.detail); return (options.answer ?? "rename") as never; } },
  };
  const workspace = createDocumentWorkspace({ projectId: ID, services });
  const tree = createProjectTree({ services, workspace, references: { projectId: ID, layout: { projectFolder: "" } } });
  const read = async (path: string): Promise<Uint8Array | null> => {
    const found = await host.fs.readProject(ID, path);
    return found.ok ? found.value : null;
  };
  const initialBoard = async (): Promise<string> => {
    const decoded = readMainFile(new BinaryReader((await read("Main/example.gam"))!));
    return decoded.ok ? decoded.value.initBoard : decoded.error.message;
  };
  return { host, workspace, tree, asked, read, initialBoard };
}

test("renaming updates the references it can prove, lists the ones it cannot and keeps the friendly name", async () => {
  const { tree, asked, read, initialBoard, workspace } = setup();
  deepEqual(await tree.rename("Boards/village.brd", "town.brd"), { ok: true });
  equal(asked[0], "Updates: Main/example.gam, project.tkrproj\nMay mention it: Prg/start.prg");
  equal(await read("Boards/village.brd"), null);
  deepEqual(await read("Boards/town.brd"), exampleBoard(4));
  equal(await initialBoard(), "town.brd");
  const project = utf8Decode((await read("project.tkrproj"))!);
  ok(project.includes("asset: Boards/town.brd") && project.includes("friendlyName: The village") && !project.includes("village.brd"), project);
  equal(utf8Decode((await read("Prg/start.prg"))!), 'send("Village.brd", 1, 1, 1)\n');
  // One history group holds the whole rename, so it can be put back.
  const groups = await workspace.checkpoints.list();
  ok(groups.ok && groups.value.length === 1);
  const restored = await workspace.checkpoints.restore(groups.value[0]!.id);
  ok(restored.ok, restored.ok ? "" : restored.error.message);
  equal(await read("Boards/town.brd"), null);
  deepEqual(await read("Boards/village.brd"), exampleBoard(4));
  equal(await initialBoard(), "village.brd");
});

test("cancelling a rename changes nothing", async () => {
  const { tree, host, initialBoard } = setup({ answer: "cancel" });
  const result = await tree.rename("Boards/village.brd", "town.brd");
  equal(result.ok ? "renamed" : result.reason, "cancelled");
  equal((await host.fs.stat("Boards/town.brd")).ok, false);
  equal(await initialBoard(), "village.brd");
});

test("a host with no one-step rename still renames a file", async () => {
  const { tree, asked, read } = setup({ atomic: false });
  deepEqual(await tree.rename("Chrs/hero.tem", "knight.tem"), { ok: true });
  deepEqual(asked, []);
  equal(await read("Chrs/hero.tem"), null);
  deepEqual(await read("Chrs/knight.tem"), exampleCharacter());
});

test("a rename that fails part way puts the project back", async () => {
  const { tree, host, read, initialBoard } = setup();
  const remove = host.fs.deleteProject.bind(host.fs);
  // The new file and the references are written; removing the old file is refused.
  host.fs.deleteProject = async (_project, path) => path === "Boards/village.brd"
    ? platformError("io-error", "The disk refused.")
    : remove(_project, path);
  const result = await tree.rename("Boards/village.brd", "town.brd");
  equal(result.ok, false);
  ok(!result.ok && result.message.includes("The disk refused."), result.ok ? "" : result.message);
  deepEqual(await read("Boards/village.brd"), exampleBoard(4));
  equal(await initialBoard(), "village.brd");
});
