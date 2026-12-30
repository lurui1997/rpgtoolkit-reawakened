import { rejects } from "node:assert/strict";
import { test } from "node:test";
import { chromium, expect } from "@playwright/test";
import { expectVscodeTabState } from "../document-state-proof.ts";

test("native tab checks distinguish same-named resources and require both split tabs", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<div class="monaco-workbench">
      <div class="tab dirty"><div class="monaco-icon-label" aria-label="~/A/example.gam"></div></div>
      <div class="tab"><div class="monaco-icon-label" aria-label="~/B/example.gam"></div></div>
      <div class="tab"><div class="monaco-icon-label" aria-label="~/Nested/A/example.gam"></div></div>
    </div>`);
    const quick = expect.configure({ timeout: 200 });
    await expectVscodeTabState(page, quick, "A/example.gam", true);
    await expectVscodeTabState(page, quick, "B/example.gam", false);
    await expectVscodeTabState(page, quick, "Nested/A/example.gam", false);
    await rejects(expectVscodeTabState(page, quick, "B/example.gam", true));
    await rejects(expectVscodeTabState(page, quick, "Nested/A/example.gam", true));
    await rejects(expectVscodeTabState(page, quick, "A/example.gam", true, 2));
    await page.locator(".monaco-workbench").evaluate((root) => root.append(root.firstElementChild!.cloneNode(true)));
    await expectVscodeTabState(page, quick, "A/example.gam", true, 2);
  } finally {
    await browser.close();
  }
});
