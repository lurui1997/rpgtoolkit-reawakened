/** Where a host says whether a document is saved: its own marker, or the editor's status line (story 35.10). */
import type { expect as playwrightExpect, Locator, Page } from "@playwright/test";

type DocumentState = "All changes saved" | "Unsaved changes";
export type ExpectDocument = (state: DocumentState) => Promise<void>;

export async function expectVscodeTabState(page: Page, expect: typeof playwrightExpect, path: string, dirty: boolean): Promise<void> {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tabs = page.locator(".monaco-workbench .tab").and(page.getByRole("tab", { name: new RegExp(`^${name}(?:,|$)`) }));
  await expect.poll(() => tabs.count()).toBeGreaterThan(0);
  for (const tab of await tabs.all()) {
    if (dirty) await expect(tab).toHaveClass(/\bdirty\b/);
    else await expect(tab).not.toHaveClass(/\bdirty\b/);
  }
}

export async function expectDocument(host: { readonly expectDocument?: ExpectDocument }, board: Locator, state: DocumentState, expect: typeof playwrightExpect): Promise<void> {
  if (host.expectDocument !== undefined) await host.expectDocument(state);
  else await expect(board.locator(".tkr-board-state")).toHaveText(state);
}
