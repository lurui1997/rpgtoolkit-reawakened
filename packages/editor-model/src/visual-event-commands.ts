import { defineCommands } from "./command-definitions.ts";

/**
 * Command identities of the visual events pane (TOOL-12; ADR 0038). The native VS Code host also registers these ids,
 * to route the actions its webview posts, so the pane's commands and that host name one action the same way.
 */
export const VISUAL_EVENT_COMMANDS = {
  add: "program.visual.addMessage",
  "add-template": "program.visual.addCommand",
  message: "program.visual.editMessage",
  edit: "program.visual.editCommand",
  condition: "program.visual.editCondition",
  delete: "program.visual.removeEvent",
  move: "program.visual.placeEvent",
  reorder: "program.visual.reorderEvent",
  nudgeLeft: "program.visual.nudgeEvent.left",
  nudgeRight: "program.visual.nudgeEvent.right",
  nudgeUp: "program.visual.nudgeEvent.up",
  nudgeDown: "program.visual.nudgeEvent.down",
  open: "program.visual.openSource",
} as const;

/**
 * What the visual events commands read and call. A card's own buttons bind them to that card; the workbench palette binds
 * them to the card or block selected in the pane.
 */
export interface VisualEventCommandContext {
  readonly readOnly: boolean;
  /** Whether the pane is on screen; a hidden pane keeps its boxes but takes no action. */
  readonly shown: boolean;
  /** The command card to act on, or null when none is selected. */
  readonly card: {
    readonly canMoveUp: boolean;
    readonly canMoveDown: boolean;
    readonly move: (direction: "up" | "down") => void;
    readonly remove: () => void;
    /** The card's file field, or null when it has none or the host has no file picker. */
    readonly file: { readonly picking: boolean; readonly choose: () => void } | null;
  } | null;
  /** Reveal the selected block of code the builder does not edit, or null when no such block is selected. */
  readonly openSource: (() => void) | null;
  readonly addCommand: () => void;
  readonly addMessage: () => void;
  /** Move the command selected on the screen layout, or null when the program places nothing. */
  readonly nudge: ((dx: number, dy: number) => void) | null;
}

const HIDDEN = "Open Visual events first.";
const READ_ONLY = "The program is read only.";
const NO_CARD = "Select a command card in Visual events first.";
const NO_SWAP = "Only neighbouring supported commands can swap; code the builder does not edit stays where it is.";

/** `true` when the pane is on screen and may change the program, otherwise the reason. */
const canEdit = (context: VisualEventCommandContext): true | string => !context.shown ? HIDDEN : !context.readOnly || READ_ONLY;
const canEditCard = (context: VisualEventCommandContext): true | string => {
  const state = canEdit(context);
  return state !== true ? state : context.card !== null || NO_CARD;
};
const canNudge = (context: VisualEventCommandContext): true | string => {
  const state = canEdit(context);
  return state !== true ? state : context.nudge !== null || "The program has no placed command to move.";
};

const nudge = (direction: "left" | "right" | "up" | "down", dx: number, dy: number) => ({
  id: `program.visual.nudgeEvent.${direction}`,
  label: `Visual events: Move placed command ${direction}`,
  description: `Move the command selected on the screen layout one step ${direction}. It changes that command's own X or Y in the program by 1, in the command's units, as one undoable edit. Nothing is saved until Save.`,
  category: "Edit" as const,
  enabled: canNudge,
  run: (context: VisualEventCommandContext) => context.nudge?.(dx, dy),
});

export const VISUAL_EVENT_COMMAND_SET = defineCommands<VisualEventCommandContext>([
  {
    id: VISUAL_EVENT_COMMANDS["add-template"],
    label: "Visual events: Add command",
    description: "Add the command chosen under Add a command. It writes that command's lines at the chosen place in the program as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: canEdit,
    run: (context) => context.addCommand(),
  },
  {
    id: VISUAL_EVENT_COMMANDS.add,
    label: "Visual events: Add Show message",
    description: "Add a message window. It writes mwin, wait and mwincls at the place chosen under Add a command, as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: canEdit,
    run: (context) => context.addMessage(),
  },
  {
    id: `${VISUAL_EVENT_COMMANDS.reorder}.up`,
    label: "Visual events: Move card up",
    description: "Run the selected card's command earlier. It swaps the card's lines with the supported command just above, as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: (context) => {
      const state = canEditCard(context);
      return state !== true ? state : context.card!.canMoveUp || NO_SWAP;
    },
    run: (context) => context.card?.move("up"),
  },
  {
    id: `${VISUAL_EVENT_COMMANDS.reorder}.down`,
    label: "Visual events: Move card down",
    description: "Run the selected card's command later. It swaps the card's lines with the supported command just below, as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: (context) => {
      const state = canEditCard(context);
      return state !== true ? state : context.card!.canMoveDown || NO_SWAP;
    },
    run: (context) => context.card?.move("down"),
  },
  {
    id: VISUAL_EVENT_COMMANDS.delete,
    label: "Visual events: Remove card",
    description: "Take the selected card's command out of the program. It removes only that card's lines, as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: canEditCard,
    run: (context) => context.card?.remove(),
  },
  {
    id: "program.visual.chooseFile",
    label: "Visual events: Choose file for card",
    description: "Pick the project file the selected card uses. It opens the file picker and writes the chosen link into the card's file field as one undoable edit. Nothing is saved until Save.",
    category: "Edit",
    enabled: (context) => {
      const state = canEditCard(context);
      if (state !== true) return state;
      const file = context.card!.file;
      if (file === null) return "Select a card with a file field first.";
      return !file.picking || "A file is already being chosen.";
    },
    run: (context) => context.card?.file?.choose(),
  },
  {
    id: VISUAL_EVENT_COMMANDS.open,
    label: "Visual events: Open code in editor",
    description: "Show the selected block of code the builder does not edit in the code editor, with the cursor at its start. Nothing in the program changes.",
    category: "Go",
    enabled: (context) => !context.shown ? HIDDEN : context.openSource !== null || "Select a block of code the builder does not edit first.",
    run: (context) => context.openSource?.(),
  },
  nudge("left", -1, 0),
  nudge("right", 1, 0),
  nudge("up", 0, -1),
  nudge("down", 0, 1),
]);
