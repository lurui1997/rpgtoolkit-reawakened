// From the repo root (the trap removes the instrumented, test-only extension):
// pnpm exec tsc -b packages/host-vscode && pnpm --dir extensions/editor build
// tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
// node tools/editor-vscode-test/prepare-nudge-proof.mjs "$tmp/editor"
// TKR_VSCODE_NUDGE_SAVE_PROOF=1 node tools/editor-vscode-test/run.mjs --extension "$tmp/editor" --workspace docs/spec/examples/game --game Main/example.gam
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const destination = process.argv[2];
if (!destination || !destination.startsWith("/")) throw new Error("Pass an absolute temporary extension directory");
const root = resolve(import.meta.dirname, "../..");
const source = resolve(root, "extensions/editor");
await mkdir(destination);
await cp(resolve(source, "package.json"), resolve(destination, "package.json"));
await cp(resolve(source, "dist"), resolve(destination, "dist"), { recursive: true });
const bundlePath = resolve(destination, "dist/extension.browser.js");
const bundle = await readFile(bundlePath, "utf8");
const module = bundle.match(/\/\/ \.\.\/\.\.\/packages\/host-vscode\/src\/native-terrain-text-editor\.ts\nvar (vscode\d+) =/);
const marker = "const { instanceId, dx, dy } = value;";
if (!module || bundle.split(marker).length !== 2) throw new Error("Could not locate the unique bundled nudge handler");
await writeFile(bundlePath, bundle.replace(marker, `${marker}\n          await ${module[1]}.commands.executeCommand("tkr.editorWebProof.waitSceneNudge");`));
