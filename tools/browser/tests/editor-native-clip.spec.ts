import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { evaluateStoredRead } from "./support/stored-file.ts";

interface ProofWindow extends Window {
  __clipFolder?: FileSystemDirectoryHandle;
  __revertReadStarted?: boolean;
  __releaseRevertRead?: () => void;
}
test.use({ actionTimeout: 10_000 });

test("native clip editing preserves comments and changes only the selected property line", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const original = `${readFileSync(new URL("../../../docs/spec/examples/native/animation-clip/valid/sword-swing.tkranm", import.meta.url), "utf8")}pluginData: # preserve plugin-owned text\n  com.example.weather:\n    version: 1.0.0\n    data: {wind: 1.10, future: "leave: exact"} # opaque\n`;
  const main = [...readFileSync(new URL("../../../docs/spec/examples/game/Main/example.gam", import.meta.url))];
  await page.addInitScript(async ({ name, mainBytes, clip }) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    for (const [folder, file, bytes] of [["Main", "example.gam", new Uint8Array(mainBytes)], ["Misc", "sword-swing.tkranm", new TextEncoder().encode(clip)]] as const) {
      const parent = await root.getDirectoryHandle(folder, { create: true });
      const writer = await (await parent.getFileHandle(file, { create: true })).createWritable();
      await writer.write(bytes); await writer.close();
    }
    (window as ProofWindow).__clipFolder = root;
    Object.defineProperty(window, "showDirectoryPicker", { configurable: true, value: async () => root });
  }, { name: `TkrNativeClip-${randomUUID()}`, mainBytes: main, clip: original });
  await page.goto("/tools/browser/editor-web/index.html");
  await page.waitForFunction(() => (window as ProofWindow).__clipFolder !== undefined);
  await page.getByRole("button", { name: "Open project folder", exact: true }).click();
  await expect(page.getByLabel("Game title")).toBeVisible();
  const openClip = async () => {
    await page.getByRole("button", { name: "Files", exact: true }).click();
    const folder = page.getByRole("treeitem", { name: /^Misc, folder/ });
    if (await folder.getAttribute("aria-expanded") !== "true") await folder.dblclick();
    await page.getByRole("treeitem", { name: /^sword-swing\.tkranm,/ }).dblclick();
    const editor = page.getByRole("main", { name: "Native animation clip" });
    await expect(editor).toBeVisible();
    return editor;
  };
  const editor = await openClip();

  // Hold the actual host file read while the creator types a new clip draft.
  await editor.getByLabel("Canvas width (pixels)").fill("-2");
  await page.evaluate(() => {
    const originalGetFile = FileSystemFileHandle.prototype.getFile;
    FileSystemFileHandle.prototype.getFile = async function () {
      if (this.name === "sword-swing.tkranm" && (window as ProofWindow).__releaseRevertRead === undefined) {
        (window as ProofWindow).__revertReadStarted = true;
        // The test compiler's ES library predates Promise.withResolvers.
        await new Promise<void>((resolve) => { (window as ProofWindow).__releaseRevertRead = resolve; });
        FileSystemFileHandle.prototype.getFile = originalGetFile;
      }
      return originalGetFile.call(this);
    };
  });
  await page.getByRole("button", { name: "Application menu" }).click();
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: /Revert to Saved/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revert to Saved", exact: true }).click();
  await page.waitForFunction(() => (window as ProofWindow).__revertReadStarted === true);
  await editor.getByLabel("Delay (seconds)").fill("-1");
  await page.evaluate(() => (window as ProofWindow).__releaseRevertRead!());
  await expect(editor.getByLabel("Canvas width (pixels)")).toHaveValue("64");
  await expect(editor.getByLabel("Delay (seconds)")).toHaveValue("-1");
  await expect.poll(() => evaluateStoredRead(page, async () => {
    const root = (window as ProofWindow).__clipFolder!;
    const file = await (await (await root.getDirectoryHandle("Misc")).getFileHandle("sword-swing.tkranm")).getFile();
    return [...new Uint8Array(await file.arrayBuffer())];
  })).toEqual([...new TextEncoder().encode(original)]);
  await expect(editor.getByRole("alert")).toBeVisible();
  await editor.getByRole("button", { name: "Discard unapplied text" }).click();

  await editor.getByLabel("Delay (seconds)").fill("-1");
  await page.keyboard.press("Tab");
  await expect(editor.getByRole("alert")).toBeVisible();
  await editor.getByRole("button", { name: "Discard unapplied text" }).click();
  await expect(editor.getByLabel("Delay (seconds)")).toHaveValue("0.08");
  await editor.getByLabel("Delay (seconds)").fill("0.25");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const readSaved = () => evaluateStoredRead(page, async () => {
    const root = (window as ProofWindow).__clipFolder!;
    const file = await (await (await root.getDirectoryHandle("Misc")).getFileHandle("sword-swing.tkranm")).getFile();
    return [...new Uint8Array(await file.arrayBuffer())];
  });
  await expect.poll(readSaved).toEqual([...new TextEncoder().encode(original.replace("delay: 0.08", "delay: 0.25"))]);
  await page.getByRole("button", { name: "Close Misc/sword-swing.tkranm", exact: true }).click();
  const reopened = await openClip();
  await expect(reopened.getByLabel("Delay (seconds)")).toHaveValue("0.25");
  await reopened.getByLabel("Delay (seconds)").fill("0.35");
  await page.keyboard.press("Tab");
  await page.evaluate(async (text) => {
    const root = (window as ProofWindow).__clipFolder!;
    const handle = await (await root.getDirectoryHandle("Misc")).getFileHandle("sword-swing.tkranm");
    const writer = await handle.createWritable();
    await writer.write(text);
    await writer.close();
  }, original.replace("delay: 0.08", "delay: 0.45"));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(reopened.getByRole("alert")).toBeVisible();
  await reopened.getByRole("button", { name: "Use the version on disk" }).click();
  await expect(reopened.getByLabel("Delay (seconds)")).toHaveValue("0.45");
  await page.screenshot({ path: testInfo.outputPath("native-clip.png") });
});
