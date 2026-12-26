import { deepEqual, equal, ok } from "node:assert/strict";
import test from "node:test";
import { ASSET_FOLDERS, utf8Decode, utf8Encode } from "@tk-reawakened/core";
import { PROJECT_CATEGORY_FOLDERS, setResourcePresentation } from "@tk-reawakened/native-data";
import { createMemoryPlatformServices } from "@tk-reawakened/platform-services/testing";
import { loadProjectMetadata, unresolvedProjectEntries, updateProjectMetadata } from "../src/project-metadata.ts";

const layout = { projectFolder: "Game/Quest" };
const name = (asset: string, friendlyName: string | null) => (text: string) => setResourcePresentation(text, asset, friendlyName === null ? null : { friendlyName });
const host = (files: Record<string, string> = {}) => createMemoryPlatformServices({ files: Object.fromEntries(Object.entries({ "Game/Quest/Prg/a.prg": "END\n", ...files }).map(([path, value]) => [path, utf8Encode(value)])) });

test("the categories are the project's type folders", () => {
  deepEqual({ ...PROJECT_CATEGORY_FOLDERS }, { ...ASSET_FOLDERS });
});

test("the file appears only with the first change that adds something, and reopens the same", async () => {
  const { fs } = host();
  equal((await loadProjectMetadata(fs, "memory-project", layout)).status, "absent");
  ok((await updateProjectMetadata(fs, "memory-project", layout, name("Prg/a.prg", null))).ok);
  equal((await fs.stat("Game/Quest/project.tkrproj")).ok, false, "clearing a name that is not there creates nothing");

  const [first, second] = await Promise.all([
    updateProjectMetadata(fs, "memory-project", layout, name("Prg/a.prg", "Greet")),
    updateProjectMetadata(fs, "memory-project", layout, name("Prg/b.prg", "Leave")),
  ]);
  ok(first.ok && second.ok, "two changes made together both land");
  const loaded = await loadProjectMetadata(fs, "memory-project", layout);
  ok(loaded.status === "ready");
  deepEqual(loaded.project.resources.map((entry) => entry.presentation.friendlyName), ["Greet", "Leave"]);
  deepEqual(unresolvedProjectEntries(loaded.project, ["Prg/A.prg"]), ["Prg/b.prg"]);
  const asset = await fs.read("Game/Quest/Prg/a.prg");
  ok(asset.ok);
  equal(utf8Decode(asset.value), "END\n", "the program is untouched");
});

test("a damaged or doubled project document is reported and never overwritten", async () => {
  for (const files of [
    { "Game/Quest/project.tkrproj": "contract: project\nversion: 9.0.0\n" },
    { "Game/Quest/project.tkrproj": "contract: project\nversion: 1.0.0-pre.1\n", "Game/Quest/Other.TKRPROJ": "contract: project\nversion: 1.0.0-pre.1\n" },
  ]) {
    const { fs } = host(files);
    equal((await loadProjectMetadata(fs, "memory-project", layout)).status, "unreadable");
    const result = await updateProjectMetadata(fs, "memory-project", layout, name("Prg/a.prg", "Greet"));
    equal(result.ok, false);
    for (const [path, value] of Object.entries(files)) {
      const after = await fs.read(path);
      ok(after.ok);
      equal(utf8Decode(after.value), value);
    }
  }
});

test("a file that is not text, or a write that fails, is reported", async () => {
  const bad = createMemoryPlatformServices({ files: { "Game/Quest/project.tkrproj": new Uint8Array([0xff, 0xfe, 0x00]) } });
  equal((await loadProjectMetadata(bad.fs, "memory-project", layout)).status, "unreadable");

  const { fs } = host({ "Game/Quest/project.tkrproj": "contract: project\nversion: 1.0.0-pre.1\n" });
  const expected: (Uint8Array | undefined)[] = [];
  const failing = { listProject: fs.listProject.bind(fs), readProject: fs.readProject.bind(fs), writeProject: async (_project: string, _path: string, _bytes: Uint8Array, was?: Uint8Array) => { expected.push(was); return { ok: false as const, error: { code: "io-error" as const, message: "disk full" } }; } };
  const result = await updateProjectMetadata(failing, "memory-project", layout, name("Prg/a.prg", "Greet"));
  ok(!result.ok && result.message.includes("disk full"));
  equal(utf8Decode(expected[0]!), "contract: project\nversion: 1.0.0-pre.1\n", "the write is guarded by the bytes that were read");
});
