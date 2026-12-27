// The `game_menu` package (docs/spec/engine/plugins-and-battle.md#e-80-project-menu): a project's own program is the
// menu screens, registered at package start-up so that a save made inside one loads back into it.

import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { authoredGame, bootHost, catalogue, press, stockPackage, type GameOptions, type Session } from "./stock-menu-rig.ts";

const PROJECT_MENU = `
screens = screens + context.screen + ";"
members = context.party.members.length
gameMenu = 1
k = ""
while (k != "ESC") {
    k = wait()
    if (k == "S") {
        marker = 11
        save("slot1")
        resumed = resumed + 1
    }
    if (k == "L") {
        load("slot1")
    }
}
`;

function boot(options: Partial<GameOptions> & { readonly startup: string; readonly store?: Map<string, Uint8Array> }): Session {
  const { store, ...game } = options;
  return bootHost({
    game: authoredGame({ packages: ["stock_menu", "game_menu"], programs: { "game-menu.prg": PROJECT_MENU }, ...game }),
    catalogue: [...catalogue(), stockPackage("game_menu")],
    width: 320,
    height: 240,
    persist: true,
    ...(store === undefined ? {} : { store }),
    startup: options.startup,
  });
}

test("each of the four screens runs the project's program with its screen name", () => {
  const session = boot({ startup: "screens = \"\"\nmainmenu()\nitemmenu()\nequipmentmenu()\nabilitiesmenu()\nafter = 1\n" });
  for (const screen of ["main", "items", "equipment", "abilities"]) {
    const state = session.pump((current) => current.menu.screens[0]?.screen === screen);
    equal(state.menu.screens.length, 1);
    press(session, "ESC");
  }
  const state = session.pump((current) => current.vm.globals.after === 1);
  equal(state.vm.globals.screens, "main;items;equipment;abilities;");
  equal(state.vm.globals.members, 1, "the program reads the party through the menu context");
  deepEqual(session.diagnostics, []);
});

test("a save made inside the screen loads back into it, in this engine and in a freshly started one", () => {
  const session = boot({ startup: "screens = \"\"\nmainmenu()\nafter = 1\n" });
  session.pump((current) => current.menu.screens.length === 1);
  press(session, "S");
  session.pump((current) => current.vm.globals.resumed === 1);
  session.state().vm.globals.marker = 99;
  press(session, "L");
  const loaded = session.pump((current) => current.vm.globals.marker === 11 && current.menu.screens.length === 1);
  equal(loaded.vm.globals.after ?? 0, 0, "the screen is still open");
  press(session, "ESC");
  session.pump((current) => current.vm.globals.after === 1 && current.menu.screens.length === 0);
  deepEqual(session.diagnostics, []);

  // Another engine has only the save: the package start-up must rebuild the registration the saved frame names.
  const fresh = boot({ startup: 'load("slot1")\n', store: session.store });
  fresh.pump((current) => current.vm.globals.marker === 11 && current.menu.screens.length === 1);
  press(fresh, "ESC");
  const closed = fresh.pump((current) => current.vm.globals.after === 1);
  equal(closed.menu.screens.length, 0);
  equal(closed.vm.globals.screens, "main;", "the saved screen resumed rather than starting again");
  deepEqual(fresh.diagnostics, []);
});

test("a missing game-menu.prg is reported, the screen closes and the game carries on", () => {
  const session = boot({ programs: {}, startup: "mainmenu()\nafter = 1\n" });
  const state = session.pump((current) => current.vm.globals.after === 1);
  equal(state.menu.screens.length, 0);
  ok(session.diagnostics.some((entry) => entry.startsWith("program.missing")), session.diagnostics.join("; "));
});

test("the program runs only when the package is listed after stock_menu", () => {
  for (const packages of [["stock_menu"], ["game_menu", "stock_menu"]]) {
    const session = boot({ packages, startup: "mainmenu()\n" });
    const state = session.pump((current) => current.menu.screens.length === 1);
    equal(state.vm.globals.screens ?? "", "", packages.join(","));
  }
});

test("the screen still owns input on the tick of the press that closes it", () => {
  const session = boot({ startup: "mainmenu()\nafter = 1\n" });
  session.pump((current) => current.menu.screens.length === 1);
  const tick = session.state().time.tick;
  session.advance(1, [{ tick, event: { kind: "key", name: "ESC", code: "Escape", char: null, down: true } }]);
  // Esc also counts as the activation key: a program that had already returned would let the board act on this press.
  equal(session.state().vm.globals.after ?? 0, 0);
  session.advance(3);
  equal(session.state().vm.globals.after, 1);
});
