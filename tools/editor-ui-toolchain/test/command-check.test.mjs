// ADR 0038 decision 7, as amended 2026-12-01 (story 11.31, #3746): the check that no editor-ui control, and no
// click-only control in the browser editor page, holds its own action, with no exceptions; and
// unique ids across every declared command set. Reads built `dist/` for the command sets, so `tsc -b` runs first
// (CI's typecheck step does).
import { test } from "node:test";
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { commandSets, countOwnActions, duplicateIds, ownActions, ownClickBindings, problemsIn } from "../command-check.mjs";

test("no control in the editor-ui tree or the browser editor page holds its own action", () => {
  deepEqual(problemsIn(countOwnActions()), []);
});

test("a click binding in the browser editor page is an own action unless it runs a command", () => {
  const found = ownClickBindings("main.tsx", `
const button = 1;
button.addEventListener("click", () => { commands.execute("file.newProject"); });
other.addEventListener("click", run);
third.addEventListener("click", () => { status.textContent = "x"; });
selector.addEventListener("change", () => { show(); });
`);
  deepEqual(found.map((entry) => entry.line), [4, 5]);
});

test("an onClick is an own action unless it marks a selection", () => {
  const found = ownActions("view.tsx", `
    export const View = () => <div>
      <button onClick={() => save()}>Save</button>
      <li onClick={go}>Row</li>
      <button data-editor-commands="exclude" onClick={() => pick(1)}>Pick</button>
      <CommandButton command="view.save" />
      <input onInput={(event) => type(event)} />
    </div>;`);
  deepEqual(found.map((entry) => entry.element), ["button", "li"]);
  equal(found[0].line, 3);
});

test("a file with an own-action control fails, and says what to do", () => {
  deepEqual(problemsIn({}), []);
  const problems = problemsIn({ "a.tsx": 2 });
  equal(problems.length, 1);
  match(problems[0], /^a\.tsx: 2 control\(s\) with their own action\. Use CommandButton/);
});

test("every declared command id is unique across the editor packages", async () => {
  const sets = await commandSets();
  ok(sets.some((set) => set.exported === "HISTORY_COMMANDS"), "the history panel's set is found");
  deepEqual(duplicateIds(sets), []);
  deepEqual(duplicateIds([
    { module: "a.ts", exported: "A", definitions: [{ id: "x.run" }] },
    { module: "b.ts", exported: "B", definitions: [{ id: "x.run" }] },
  ]), ["x.run: a.ts#A, b.ts#B"]);
  for (const set of sets) for (const definition of set.definitions) ok(definition.description.trim() !== "", `${definition.id} has a description`);
});
