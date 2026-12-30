import { setTimeout as delay } from "node:timers/promises";
import { readScene } from "@tk-reawakened/editor-model";
import type { expect as playwrightExpect, Frame, Page } from "@playwright/test";
import { GEOMETRY_PACK, GEOMETRY_SCENE } from "./native-geometry-fixture.ts";
import { openNativeQuickOpenFile } from "./native-quick-open.ts";

type Expect = typeof playwrightExpect;
export async function runNativeSceneSaveProof(page: Page, expect: Expect, workbenchUrl: string, read: (path: string) => Promise<Uint8Array>, pauseWrite: (path: string) => Promise<void>, resumeWrite: () => void): Promise<void> {
  await page.goto(workbenchUrl, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".monaco-workbench")).toBeVisible({ timeout: 60_000 });
  const command = async (title: string) => {
    await page.keyboard.press("ControlOrMeta+Shift+P");
    const widget = page.locator(".quick-input-widget");
    const input = widget.locator("input:visible");
    await expect(input).toHaveCount(1);
    await input.fill(`>${title}`);
    await widget.getByRole("option", { name: new RegExp(`^${title}(?:,|$)`) }).first().click();
    await expect(widget).toBeHidden();
  };
  await openNativeQuickOpenFile(page, expect, GEOMETRY_SCENE);
  const tab = page.getByRole("tab").filter({ hasText: "garden-geometry.tkrscn" });
  let frame: Frame | undefined;
  await expect.poll(async () => {
    for (const item of page.frames()) if (await item.getByRole("region", { name: "Scene terrain editor", exact: true }).isVisible().catch(() => false)) { frame = item; return true; }
    return false;
  }, { timeout: 30_000 }).toBe(true);
  if (frame === undefined) throw new Error("The native scene editor did not open");
  const editor = frame.getByRole("region", { name: "Scene terrain editor", exact: true });
  await editor.getByLabel("Pack source", { exact: true }).selectOption(GEOMETRY_PACK);
  await editor.getByLabel("Pack asset", { exact: true }).selectOption("arch");
  await editor.getByRole("radio", { name: "Place pack asset", exact: true }).check();
  const cell = editor.getByRole("button", { name: /^Cell 1, 2:/ });
  await cell.click();
  await cell.focus();
  await cell.press("ArrowUp");
  await expect(editor.getByLabel("Pack placement", { exact: true })).not.toHaveValue("");
  await expect(tab).toHaveClass(/dirty/);
  const readX = async () => {
    const parsed = readScene(new TextDecoder().decode(await read(GEOMETRY_SCENE)));
    if (!parsed.ok) throw new Error("Saved scene is invalid");
    return parsed.scene.placedPacks?.[0]?.x;
  };
  for (const title of ["File: Save", "Test: Save Without Formatting"]) {
    await command("Test: Arm Scene Nudge");
    await cell.focus();
    await cell.press("ArrowRight");
    await expect(page.getByText("Scene nudge paused", { exact: true })).toBeVisible();
    await command("Test: Report Scene Will Saves");
    const beforeWillSave = await page.getByText(/^Scene will-save count: \d+$/).innerText();
    const writeReached = title === "Test: Save Without Formatting" ? pauseWrite(`/${GEOMETRY_SCENE}`) : null;
    if (writeReached !== null) {
      const timeout = new AbortController();
      try {
        await command(title);
        await Promise.race([writeReached, delay(10_000, undefined, { signal: timeout.signal }).then(() => { throw new Error("Scene save did not reach the backing write"); })]);
        await command("Test: Release Scene Nudge");
        await expect(page.getByText("Scene nudge applied", { exact: true })).toBeVisible();
      } finally {
        timeout.abort();
        resumeWrite();
      }
    } else {
      await command(title);
    }
    await expect(page.getByRole("dialog", { name: /Warning: The scene was saved/ })).toBeVisible();
    await command("Test: Report Scene Will Saves");
    const afterWillSave = await page.getByText(/^Scene will-save count: \d+$/).innerText();
    if (title === "Test: Save Without Formatting") expect(afterWillSave).toBe(beforeWillSave);
    else expect(afterWillSave).not.toBe(beforeWillSave);
    const savedX = await readX();
    await command("Notifications: Clear All Notifications");
    if (writeReached === null) await command("Test: Release Scene Nudge");
    await expect(tab).toHaveClass(/dirty/);
    await expect.poll(readX).toBe(savedX);
    await command("File: Save");
    await expect.poll(readX).toBe((savedX ?? 0) + 1);
    await expect(tab).not.toHaveClass(/dirty/);
    await command("Undo");
    await command("File: Save");
    await expect.poll(readX).toBe(savedX);
    await command("Redo");
    await command("File: Save");
    await expect.poll(readX).toBe((savedX ?? 0) + 1);
    if (title === "File: Save") {
      await cell.focus();
      await cell.press("ArrowUp");
      await expect(tab).toHaveClass(/dirty/);
    }
  }
}
