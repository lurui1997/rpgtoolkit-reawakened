import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { EDITOR_PATH, headersFile, siteFiles, writeSite } from "../assemble.mjs";
import * as redirectModule from "../editor-redirect.mjs";
import { stampCanary } from "../stamp.mjs";
import worker from "../worker.mjs";

const redirect = redirectModule.default;
const CANARY_HOST = "editor-canary.tk-reawakened.com";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const PAGE = '<title>RPG Toolkit editor</title>\n<span id="build-badge" class="tkr-web-build"></span>';

const workflow = readFileSync(new URL("../../../.github/workflows/canary.yml", import.meta.url), "utf8");
const scripts = [...workflow.matchAll(/cat > "\$RUNNER_TEMP\/newest-passed\.sh" <<'SCRIPT'\n([\s\S]*?)\n          SCRIPT/g)]
  .map((match) => match[1].replace(/^          /gm, ""));

test("both deployment jobs accept main push completion without requiring overall success", () => {
  assert.equal(scripts.length, 2);
  assert.equal((workflow.match(/github\.event\.workflow_run\.event == 'push'/g) ?? []).length, 2);
  assert.doesNotMatch(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
});

for (const [index, script] of scripts.entries()) test(`canary selection ${index} requires the successful gate of the same run attempt`, () => {
  const root = mkdtempSync(join(tmpdir(), "tkr-canary-selection-"));
  try {
    writeFileSync(join(root, "gh"), `#!/bin/bash
set -euo pipefail
case "$*" in
  *actions/workflows/ci.yml/runs*) cat "$FIXTURES/runs.json" ;;
  *actions/runs/*/attempts/*/jobs*) path="\${*: -1}"; path="\${path%%/jobs*}"; attempt="\${path##*/}"; path="\${path%/attempts/*}"; id="\${path##*/}"; cat "$FIXTURES/$id-$attempt.json" ;;
  *commits?*) cat "$FIXTURES/commits.json" ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    const run = (id, head_sha, overrides = {}) => ({
      id, head_sha, run_attempt: 1, status: "completed", conclusion: "failure", event: "push",
      head_branch: "main", head_repository: { full_name: "owner/repo" }, ...overrides,
    });
    const gate = (conclusion = "success", status = "completed") => ({ name: "gate", status, conclusion });
    writeFileSync(join(root, "runs.json"), JSON.stringify({ workflow_runs: [
      run(1, "new", { event: "pull_request" }),
      run(2, "new", { head_repository: { full_name: "other/repo" } }),
      run(3, "new", { head_branch: "other" }),
      run(4, "new", { status: "in_progress" }),
      run(5, "new"),
      run(6, "middle", { conclusion: "cancelled", run_attempt: 2 }),
      run(7, "old"),
      run(8, "old"),
    ] }));
    writeFileSync(join(root, "commits.json"), JSON.stringify([{ sha: "new" }, { sha: "middle" }, { sha: "old" }]));
    for (const [id, jobs] of Object.entries({
      "5-1": [gate("failure")],
      "6-2": [gate(), { name: "macos", status: "completed", conclusion: "cancelled" }],
      "7-1": [gate()],
      "8-1": [{ name: "unit", status: "completed", conclusion: "success" }],
    })) writeFileSync(join(root, `${id}.json`), JSON.stringify({ jobs }));

    const execute = (script) => spawnSync("bash", ["-c", script], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${root}:${process.env.PATH}`, FIXTURES: root, GITHUB_REPOSITORY: "owner/repo" },
    });
    let result = execute(script);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "middle");

    writeFileSync(join(root, "6-2.json"), JSON.stringify({ jobs: [gate("success", "in_progress")] }));
    result = execute(script);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "old");

    writeFileSync(join(root, "7-1.json"), JSON.stringify({ jobs: [] }));
    result = execute(script);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "");

    writeFileSync(join(root, "6-2.json"), JSON.stringify({ jobs: [gate(), gate()] }));
    result = execute(script);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "");

    rmSync(join(root, "5-1.json"));
    result = execute(script);
    assert.notEqual(result.status, 0);
    writeFileSync(join(root, "5-1.json"), JSON.stringify({ jobs: [gate("failure")] }));
    writeFileSync(join(root, "6-2.json"), JSON.stringify({ jobs: [gate()] }));
    rmSync(join(root, "8-1.json"));
    result = execute(script);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "middle");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stamp names the commit in the title and a badge", () => {
  const stamped = stampCanary(PAGE, SHA);
  assert.match(stamped, /<title>RPG Toolkit editor \(canary 0123456\)<\/title>/);
  // The badge sits in the status bar's build slot and opens Help > About.
  assert.match(stamped, /<span id="build-badge" class="tkr-web-build"><button type="button" class="tkr-canary-badge" title="Canary build of commit 0123456789abcdef0123456789abcdef01234567\.[^"]*">canary 0123456<\/button><\/span>/);
  // The licence and attribution live in Help > About, which reads the commit from this tag.
  assert.match(stamped, /<meta name="tkr-build-commit" content="0123456789abcdef0123456789abcdef01234567">\n\s*<title>/);
  assert.doesNotMatch(stamped, /Codicons/);
});

test("stamp refuses a bad SHA and a page whose markers drifted", () => {
  assert.throws(() => stampCanary(PAGE, "main"), /40-character/);
  assert.throws(() => stampCanary('<title>Other</title><span id="build-badge" class="tkr-web-build"></span>', SHA), /exactly once/);
});
test("the assembled site includes the project and third-party license notices", () => {
  const root = mkdtempSync(join(tmpdir(), "tkr-canary-notices-"));
  try {
    const files = {
      "tools/browser/editor-web/index.html": PAGE,
      "tools/browser/editor-web/manifest.webmanifest": "{}",
      "tools/browser/editor-web/service-worker.js": "",
      "packages/runner-web/app/index.html": "",
      "apps/service-worker.js": "",
      "apps/browser/bundled.json": JSON.stringify({ files: [] }),
      "golden/closing/plan.json": "{}",
      LICENSE: "project license",
      THIRD_PARTY_NOTICES: "Codicons CC BY 4.0 attribution",
    };
    for (const [path, content] of Object.entries(files)) {
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    mkdirSync(join(root, "tools/browser/editor-web/dist"), { recursive: true });

    const paths = siteFiles(root);
    assert.ok(paths.includes("LICENSE"));
    assert.ok(paths.includes("THIRD_PARTY_NOTICES"));
    const out = join(root, "out");
    writeSite(root, out, paths);
    assert.equal(readFileSync(join(out, "LICENSE"), "utf8"), "project license");
    assert.equal(readFileSync(join(out, "THIRD_PARTY_NOTICES"), "utf8"), "Codicons CC BY 4.0 attribution");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("headers keep the editor's framing ban and the player worker's scope", () => {
  const text = headersFile();
  assert.match(text, new RegExp(`${EDITOR_PATH}\\n  Content-Security-Policy: frame-ancestors 'none'\\n  X-Frame-Options: DENY`));
  assert.match(text, /\/apps\/service-worker\.js\n  Service-Worker-Allowed: \/packages\/runner-web\/app\//);
});

/** An ASSETS binding over a directory, as Cloudflare's static-assets fetcher answers. */
function assetsOver(directory) {
  return {
    async fetch(input) {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      try {
        return new Response(readFileSync(join(directory, path)));
      } catch {
        return new Response("not found", { status: 404 });
      }
    },
  };
}

test("a file over the part size is split on disk and served whole by the worker", async () => {
  globalThis.FixedLengthStream ??= class extends TransformStream { constructor() { super(); } };
  const root = mkdtempSync(join(tmpdir(), "tkr-canary-"));
  try {
    const big = Uint8Array.from({ length: 25 }, (_, index) => index);
    mkdirSync(join(root, "src", "a"), { recursive: true });
    writeFileSync(join(root, "src", "a", "big.js"), big);
    writeFileSync(join(root, "src", "a", "small.js"), "small");
    writeFileSync(join(root, "src", "LICENSE"), "license");
    writeFileSync(join(root, "src", "THIRD_PARTY_NOTICES"), "notice");
    const out = join(root, "out");
    const large = writeSite(join(root, "src"), out, ["a/big.js", "a/small.js", "LICENSE", "THIRD_PARTY_NOTICES"], 10);
    assert.deepEqual(Object.keys(large), ["/a/big.js"]);
    assert.equal(large["/a/big.js"].parts.length, 3);
    assert.equal(readFileSync(join(out, "a", "small.js"), "utf8"), "small");
    assert.equal(readFileSync(join(out, "LICENSE"), "utf8"), "license");
    assert.equal(readFileSync(join(out, "THIRD_PARTY_NOTICES"), "utf8"), "notice");

    const env = { ASSETS: assetsOver(out) };
    const pending = [];
    const ctx = { waitUntil: (promise) => pending.push(promise) };
    const response = await worker.fetch(new Request("https://editor.example/a/big.js"), env, ctx);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-length"), "25");
    assert.equal(response.headers.get("content-type"), "text/javascript; charset=utf-8");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), big);
    await Promise.all(pending);

    const etag = response.headers.get("etag");
    for (const validator of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const cached = await worker.fetch(new Request("https://editor.example/a/big.js", { headers: { "if-none-match": validator } }), env, ctx);
      assert.equal(cached.status, 304);
    }
    const stale = await worker.fetch(new Request("https://editor.example/a/big.js", { headers: { "if-none-match": '"other"' } }), env, ctx);
    assert.equal(stale.status, 200);

    const root302 = await worker.fetch(new Request("https://editor.example/"), env, ctx);
    assert.equal(root302.status, 302);
    assert.equal(root302.headers.get("location"), `https://editor.example${EDITOR_PATH}`);

    const missing = await worker.fetch(new Request("https://editor.example/nope.js"), env, ctx);
    assert.equal(missing.status, 404);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the release address redirects temporarily to the canary at the same path", () => {
  for (const [path, expected] of [["/", "/"], [`${EDITOR_PATH}?a=1`, `${EDITOR_PATH}?a=1`], ["//other.example/x", "//other.example/x"]]) {
    const response = redirect.fetch(new Request(`https://editor.tk-reawakened.com${path}`));
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `https://${CANARY_HOST}${expected}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(redirect.fetch(new Request("https://editor.tk-reawakened.com/", { method: "POST" })).status, 405);
  // The Workers runtime refuses to start a module that exports a plain value beside its handler.
  assert.deepEqual(Object.keys(redirectModule), ["default"]);
  // The redirect's target is the address the canary is deployed to.
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.ok(config.includes(`"pattern": "${CANARY_HOST}"`));
});

test("the release address retires the old offline editor without touching the player's caches", async () => {
  const response = redirect.fetch(new Request("https://editor.tk-reawakened.com/tools/browser/editor-web/service-worker.js"));
  // A browser rejects a redirected service-worker script, so this one path must answer directly.
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/javascript/);
  const source = await response.text();

  const handlers = {};
  const names = new Set(["tkr-editor-shell-old", "tkr-editor-shell-older", "tkr-descriptors"]);
  let unregistered = false;
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    registration: { unregister: async () => { unregistered = true; } },
  };
  const caches = { keys: async () => [...names], delete: async (name) => names.delete(name) };
  new Function("self", "caches", source)(self, caches);
  // No install handler: the old editor stays in charge of its open tabs until they close.
  assert.deepEqual(Object.keys(handlers), ["activate"]);
  let done;
  handlers.activate({ waitUntil: (promise) => { done = promise; } });
  await done;
  assert.deepEqual([...names], ["tkr-descriptors"]);
  assert.equal(unregistered, true);
});
