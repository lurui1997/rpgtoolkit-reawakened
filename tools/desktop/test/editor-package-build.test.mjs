import { test } from "node:test";
import { equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("desktop packaging runs the editor build and preserves the previous package if it fails", () => {
  const root = mkdtempSync(join(tmpdir(), "tkr-package-build-"));
  try {
    mkdirSync(join(root, "tools", "desktop"), { recursive: true });
    mkdirSync(join(root, "tools", "licences"), { recursive: true });
    mkdirSync(join(root, "packages", "host-desktop", "dist-package"), { recursive: true });
    copyFileSync(resolve("tools/desktop/package-editor.mjs"), join(root, "tools", "desktop", "package-editor.mjs"));
    writeFileSync(join(root, "tools", "licences", "desktop-inventory.mjs"), "export const inventoryComplete = () => true; export const scanArtefact = () => ({});\n");
    writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { "editor:build": "node fail-build.cjs" } }));
    writeFileSync(join(root, "fail-build.cjs"), "console.error('fixture editor build failed'); process.exit(23);\n");
    const previous = join(root, "packages", "host-desktop", "dist-package", "previous.txt");
    writeFileSync(previous, "keep");
    const result = spawnSync(process.execPath, [join(root, "tools", "desktop", "package-editor.mjs"), "--platform", "linux"], { cwd: root, encoding: "utf8" });
    equal(result.status, 1);
    match(result.stderr, /fixture editor build failed/);
    equal(readFileSync(previous, "utf8"), "keep");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
