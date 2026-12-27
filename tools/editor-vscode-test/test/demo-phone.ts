// Use BASIC DEMO's phone (docs/design/basic-demo/phone-contract.md) as a player does: read the buttons its screen
// publishes and click them. Shared by the Demo's story tests.
import { equal, ok } from "node:assert/strict";
import type { GameSession } from "@tk-reawakened/runner-harness";

export type PhoneItem = {
  readonly id: string;
  readonly label: string;
  readonly value: string | null;
  readonly enabled: boolean;
  readonly bounds: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
};

/** The phone's published screen, or undefined while none is up. */
function screen(game: GameSession): { readonly id: string; readonly items: readonly PhoneItem[] } | undefined {
  return game.state().ui.actionSurfaces.at(-1) as { readonly id: string; readonly items: readonly PhoneItem[] } | undefined;
}

/** Advance until the phone shows `view` (a screen may take a few ticks to draw). */
export async function shown(game: GameSession, view: string): Promise<readonly PhoneItem[]> {
  for (let step = 0; step < 60; step += 1) {
    await game.advance(2);
    const now = screen(game);
    if (now?.id === `phone-${view}`) return now.items;
  }
  throw new Error(`the phone did not show ${view}; it shows ${screen(game)?.id ?? "nothing"}; ${game.diagnostics().join("; ")}`);
}

/** Click the button `id` on the screen now up. */
async function click(game: GameSession, id: string): Promise<void> {
  const item = screen(game)?.items.find((candidate) => candidate.id === id);
  ok(item?.enabled, `${id} is on ${screen(game)?.id}: ${screen(game)?.items.map((entry) => entry.id).join()}`);
  const x = item.bounds.x + Math.floor(item.bounds.w / 2);
  const y = item.bounds.y + Math.floor(item.bounds.h / 2);
  game.pointer(x, y, true);
  await game.advance(2);
  game.pointer(x, y, false);
  // The same screen may be drawn again, so let the press be read before looking.
  await game.advance(4);
}

/** Click the button `id` on the screen now up, then wait for `view`. */
export async function tap(game: GameSession, id: string, view: string): Promise<readonly PhoneItem[]> {
  await click(game, id);
  return shown(game, view);
}

/** From "Save to", choose New save and answer its name prompt with `name` ("" cancels); then wait for `view`. */
export async function newSave(game: GameSession, name: string, view: string): Promise<readonly PhoneItem[]> {
  await click(game, "new");
  for (let step = 0; step < 60 && game.state().ui.modal?.kind !== "prompt"; step += 1) await game.advance(2);
  equal(game.state().ui.modal?.kind, "prompt", "the phone asks for the save's name");
  // A page's text field answers the engine's prompt with one Enter that carries what was typed.
  game.press("ENTER", "Enter", name);
  await game.advance(4);
  return shown(game, view);
}

/** Put away whatever menu is up. */
export async function closePhone(game: GameSession): Promise<void> {
  for (let press = 0; press < 12 && game.menuScreens() > 0; press += 1) {
    game.press("ESC", "Escape");
    await game.advance(10);
  }
  await game.advance(10);
}

/** Open the phone on its home screen with the menu key. */
export async function openPhone(game: GameSession): Promise<void> {
  await closePhone(game);
  for (let press = 0; press < 12 && game.menuScreens() === 0; press += 1) {
    game.press("ENTER", "Enter");
    await game.advance(15);
  }
  await shown(game, "home");
}

/** Make a new save named `phone-1` from the phone, then put the phone away. */
export async function saveAtThePhone(game: GameSession): Promise<void> {
  await openPhone(game);
  await tap(game, "go:saves", "saves");
  await tap(game, "go:savepick", "savepick");
  await newSave(game, "phone-1", "saves");
  await game.advance(10);
  await closePhone(game);
}

/** Load the save `name` from the phone. The loaded game resumes on the screen that saved it, which is then closed. */
export async function loadAtThePhone(game: GameSession, name: string): Promise<void> {
  await openPhone(game);
  await tap(game, "go:saves", "saves");
  await tap(game, "go:loadpick", "loadpick");
  await tap(game, `load:${name}`, "confirm");
  await tap(game, "yes", "saves");
  await closePhone(game);
}

/** Remove what the first member wears in `slot`. */
export async function unequipAtThePhone(game: GameSession, slot: string): Promise<void> {
  await openPhone(game);
  await tap(game, "go:equipment", "equipment");
  await tap(game, "member:1", "slots");
  await tap(game, `slot:${slot}`, "fit");
  await tap(game, "remove", "slots");
  await closePhone(game);
}

/** Equip the held item `handle` on the first member's `slot`. */
export async function equipAtThePhone(game: GameSession, slot: string, handle: string): Promise<void> {
  await openPhone(game);
  await tap(game, "go:equipment", "equipment");
  await tap(game, "member:1", "slots");
  const fit = await tap(game, `slot:${slot}`, "fit");
  const choice = fit.find((item) => item.label === handle);
  ok(choice, `${handle} fits ${slot}: ${fit.map((item) => item.label).join()}`);
  await tap(game, choice.id, "slots");
  await closePhone(game);
}
