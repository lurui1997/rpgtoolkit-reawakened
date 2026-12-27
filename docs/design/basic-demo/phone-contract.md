# BASIC DEMO! — the phone menu (33.8)

The phone is the Demo's game menu. It is one program, `Prg/game-menu.prg`, that the `game_menu` package runs as the main, items, equipment and abilities screens ([project menu](../../spec/engine/plugins-and-battle.md#e-80-project-menu)). A creator edits that program to change the phone. The requirement is in [starter-contract.md](starter-contract.md).

The Demo's package list is `stock_battle`, `stock_menu`, `game_menu`. `shop` stays the stock screen.

## Opening and closing

The menu key (Enter) and `InternalMenu(0)` open the home screen. `InternalMenu(1)` opens Items, `InternalMenu(2)` Equipment and `InternalMenu(3)` Party. Cancel, or the Back button, goes up one screen; Back from the first screen puts the phone away. The phone restores whatever was drawn under it.

## Home

A header reading `Rowan's phone`, a Close button, and a two-column grid: **Messages**, **Quests**, **Party**, **Items**, **Equipment**, **Save/Load**, **Settings**.

## Screens

Every screen has the same header (its title and Back) over a reading panel. Text wraps inside the panel; a list or a message that does not fit has Previous and Next buttons below the panel.

| Screen | Content | Changes it makes |
|---|---|---|
| Messages | `phone_msg_1` to `phone_msg_<phone_msg_count>`: sender and text, newest last. | None. |
| Quests | `quest_main_title$` and `quest_main_objective$`; before the first objective, a line saying there is none. The herb errand appears once offered. | None. |
| Party | Each member's level, HP, SMP and special moves with their description. A move the menu can use has Use. | The move's program. |
| Items | The party's gold, then each held item and its count. Choosing one offers Use (then a member), Info and Drop, with Use focused. A key item cannot be dropped. | `inventory.use`, `inventory.removeItem`. |
| Equipment | Each member, then their slots, then the items that fit, with Remove for a filled slot. | `inventory.replace`, `inventory.removeEquipment`. |
| Save/Load | Save to a new or existing slot, load a slot, and Quit. A new save asks the player for its name; cancelling saves nothing, and a name already used asks before replacing it. Save is unavailable on a board that forbids saving. | `prompt`, `save`, `load`, `quitGame`. |
| Settings | The shared settings entries and Reset to Defaults. | The shared `settings` owner. |

Refused actions show the owner's message and change nothing. The phone keeps no copy of the party, inventory, messages or settings.

## Confirmations and failures

Overwriting a save, loading a save and quitting each ask first, with No focused every time the question opens. No, and Cancel, keep the game as it is. A load that fails keeps the game and says so, and a save is reported as made only when it was written. A successful load replaces the game. A save made in the phone resumes on the phone's Save/Load screen, where it was made.

## Verification

Keyboard and pointer reach the same actions. A focused test opens the phone from the home board, reads the real opening's message and objective, equips and uses real items, saves, loads across a changed game, cancels a load and changes a shared setting.
