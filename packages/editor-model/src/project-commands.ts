import { defineCommands } from "./command-definitions.ts";
import type { LayoutModel } from "./layout.ts";

/**
 * The workbench frame's commands (story 11.30, ADR 0038 as amended 2026-12-01). They are available wherever the editor
 * has focus: the navigator's Game / Files switch, the New menu, the application menu, and the navigator's refresh and
 * collapse. An action the host does not offer is disabled with the reason, never hidden from the palette. The New
 * commands use ADR 0039's `file.new.<kind>` identifiers (proposed; the owner chose its direction on 2026-11-16).
 */
export interface ProjectCommandContext {
  readonly layout: LayoutModel;
  readonly newBoard?: () => void;
  readonly newAnimation?: () => void;
  readonly newProgram?: () => void;
  readonly newFont?: () => void;
  readonly newAnimatedTile?: () => void;
  readonly recovery?: () => void;
  readonly packageGame: () => void;
  readonly downloadArchive?: () => void;
  readonly refreshFiles: () => void;
  readonly collapseFolders: () => void;
  readonly openGameSettings?: () => void;
}

const offered = (action: (() => void) | undefined, what: string): true | string =>
  action !== undefined || `This editor cannot ${what} here`;
const hasPanel = (layout: LayoutModel, id: string): boolean => layout.getPanels().some((panel) => panel.id === id);

export const PROJECT_COMMANDS = defineCommands<ProjectCommandContext>([
  {
    id: "game.openSettings",
    label: "Game settings",
    description: "Open the editable settings for the active game.",
    category: "View",
    icon: "settings",
    enabled: (project) => project.openGameSettings === undefined ? "Open a game to edit its settings" : true,
    run: (project) => project.openGameSettings?.(),
  },
  {
    id: "view.show.game",
    label: "Show Game in Navigator",
    description: "Lists the game's boards, characters, items and other parts by what they are, in the left navigator. The Files list is put away and keeps its open folders and selection.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "game") || "This workbench has no Game list",
    run: (project) => project.layout.show("game"),
  },
  {
    id: "view.show.files",
    label: "Show Files in Navigator",
    description: "Lists the project's folders and files as they are on disk, in the left navigator. The Game list is put away and keeps its open groups.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "files") || "This workbench has no Files list",
    run: (project) => project.layout.show("files"),
  },
  {
    id: "view.show.problems",
    label: "Show Problems",
    description: "Lists the errors and warnings in every program of the game, including programs that are not open, grouped by file. Choosing one opens its program at that line. It shows in the bottom panel and puts Output, Bookmarks and History away.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "problems") || "This workbench has no Problems list",
    run: (project) => project.layout.show("problems"),
  },
  {
    id: "view.show.output",
    label: "Show Output",
    description: "Shows the messages the editor and runs have written this session, newest last. It shows in the bottom panel and puts Problems, Bookmarks and History away.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "output") || "This workbench has no Output panel",
    run: (project) => project.layout.show("output"),
  },
  {
    id: "view.show.bookmarks",
    label: "Show Bookmarks",
    description: "Lists the comments that start a line in every program of the game, grouped by file, with TODO, FIXME, HACK and XXX notes marked as tasks. Choosing one opens its program at that line. It shows in the bottom panel and puts Problems, Output and History away.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "bookmarks") || "This workbench has no Bookmarks list",
    run: (project) => project.layout.show("bookmarks"),
  },
  {
    id: "view.show.history",
    label: "Show History",
    description: "Shows the saved versions of the active document, so an earlier one can be compared or restored. It shows in the bottom panel and puts Problems, Output and Bookmarks away.",
    category: "View",
    enabled: (project) => hasPanel(project.layout, "history") || "This workbench has no History panel",
    run: (project) => project.layout.show("history"),
  },
  {
    id: "file.new.board",
    label: "New Board…",
    description: "Makes a new board for the game. Asks for its name, size and tile layout first, then saves it in the project's Boards folder and opens it.",
    category: "File",
    icon: "plus",
    enabled: (project) => offered(project.newBoard, "create boards"),
    run: (project) => project.newBoard?.(),
  },
  {
    id: "file.new.animation",
    label: "New Animation…",
    description: "Makes a new animation. Asks for its name and frames first, then saves it in the project and opens it.",
    category: "File",
    enabled: (project) => offered(project.newAnimation, "create animations"),
    run: (project) => project.newAnimation?.(),
  },
  {
    id: "file.new.program",
    label: "New Program…",
    description: "Makes a new RPGCode program. Asks for its name, then saves an empty program in the project's Prg folder and opens it.",
    category: "File",
    enabled: (project) => offered(project.newProgram, "create programs"),
    run: (project) => project.newProgram?.(),
  },
  {
    id: "file.new.font",
    label: "New Font…",
    description: "Makes a new bitmap font. Asks for its name, then saves it in the project's Font folder and opens it.",
    category: "File",
    enabled: (project) => offered(project.newFont, "create fonts"),
    run: (project) => project.newFont?.(),
  },
  {
    id: "file.new.animatedTile",
    label: "New Animated Tile…",
    description: "Makes a new animated tile. Asks for its name, then saves it with no frames in the project's Tiles folder and opens it.",
    category: "File",
    enabled: (project) => offered(project.newAnimatedTile, "create animated tiles"),
    run: (project) => project.newAnimatedTile?.(),
  },
  {
    id: "project.packageGame",
    label: "Package Game…",
    description: "Prepares the game for players: checks it, lists every file that will be included, then lets you download the package, its install descriptor and a setup ZIP. Save your work first: packaging uses the saved files, and stops if an open document has unsaved changes. Nothing in the project is changed.",
    category: "File",
    run: (project) => project.packageGame(),
  },
  {
    id: "project.downloadArchive",
    label: "Download Project ZIP",
    description: "Saves a copy of the whole project as one ZIP file, to keep or to bring back later. It holds every saved project file except the editor's history and export folders; unsaved documents must be saved first, and nothing in the project is changed.",
    category: "File",
    enabled: (project) => offered(project.downloadArchive, "download the project"),
    run: (project) => project.downloadArchive?.(),
  },
  {
    id: "project.recovery",
    label: "Project Recovery…",
    description: "Finds work the editor kept after an unexpected close and lets you review it before anything is put back. Nothing is changed until you choose.",
    category: "File",
    enabled: (project) => offered(project.recovery, "recover work"),
    run: (project) => project.recovery?.(),
  },
  {
    id: "navigator.refresh",
    label: "Refresh Project Files",
    description: "Reads the project's folders again, so files added or removed by another program appear. Nothing is written.",
    category: "View",
    icon: "refresh",
    run: (project) => project.refreshFiles(),
  },
  {
    id: "navigator.collapseFolders",
    label: "Collapse All",
    description: "Folds the list in the left sidebar: every group when it shows Game, every open folder when it shows Files, and both when the sidebar is hidden. Nothing is changed on disk.",
    category: "View",
    icon: "collapse",
    run: (project) => project.collapseFolders(),
  },
]);

/** The selected file or folder in the Files list, as its commands see it. */
export interface FilesSelection {
  readonly path: string;
  readonly kind: "file" | "directory";
  readonly expanded: boolean;
}

/** The Files list's commands, which act on its selected row (story 11.30). */
export interface FilesCommandContext {
  readonly selection: FilesSelection | null;
  readonly busy: boolean;
  readonly renaming: boolean;
  readonly canImportBoard: boolean;
  readonly open: () => void;
  readonly rename: () => void;
  readonly remove: () => void;
  readonly importBoardAsScene: () => void;
  /** Whether the selected file can be given a friendly name here, or why not. */
  readonly canEditDetails: true | string;
  readonly editDetails: () => void;
  /** Make the selected SoundFont the owning game's default; disabled with why when it cannot be. */
  readonly canUseAsGameSoundFont: true | string;
  readonly useAsGameSoundFont: () => void;
  readonly confirmRename: () => void;
  readonly cancelRename: () => void;
}

const NEEDS_SELECTION = "Select a file or folder in the Files list first";
const ready = (files: FilesCommandContext): true | string =>
  files.selection === null ? NEEDS_SELECTION : files.busy ? "The Files list is still working" : true;

export const FILES_COMMANDS = defineCommands<FilesCommandContext>([
  {
    id: "files.open",
    label: "Open Selected File",
    description: "Opens the selected file in its editor, or in another application when the editor has none for it. A selected folder opens or closes instead.",
    category: "File",
    keys: "Enter",
    enabled: ready,
    run: (files) => files.open(),
  },
  {
    id: "files.rename",
    label: "Rename Selected File…",
    description: "Renames the selected file or folder on disk. Asks for the new name first; an existing name is refused and nothing is changed. For a file, uses of the old name are rewritten where the editor can prove them; the rest are listed, and you can cancel.",
    category: "Edit",
    keys: "F2",
    enabled: ready,
    run: (files) => files.rename(),
  },
  {
    id: "files.editDetails",
    label: "Set Friendly Name…",
    description: "Gives the selected file a friendly name and a short description, shown in the Game list in place of its file name. The file is not renamed and nothing that uses it changes.",
    category: "Edit",
    keys: "Shift+F2",
    enabled: (files) => files.canEditDetails,
    run: (files) => files.editDetails(),
  },
  {
    id: "files.delete",
    label: "Delete Selected File…",
    description: "Deletes the selected file or folder from the project. Asks you to confirm first; a file open with unsaved changes is refused.",
    category: "Edit",
    keys: "Delete",
    enabled: ready,
    run: (files) => files.remove(),
  },
  {
    id: "files.importBoardAsScene",
    label: "Import Board as Scene…",
    description: "Makes an editable native scene from the selected Toolkit 3 board, saved beside it with the same name, then opens it. The board itself is not changed.",
    category: "File",
    enabled: (files) => !files.canImportBoard ? "This editor cannot import boards here"
      : files.selection === null || files.selection.kind !== "file" || !/\.brd$/i.test(files.selection.path) ? "Select a .brd board in the Files list first"
      : files.busy ? "The Files list is still working" : true,
    run: (files) => files.importBoardAsScene(),
  },
  {
    id: "files.useAsGameSoundFont",
    label: "Use this SoundFont for the Game",
    description: "Makes the selected SoundFont the game's default, so the game's MIDI plays with its own instruments in the editor and in the game. Technically, records the bank's path inside the owning game's Media folder as the defaultSoundFont setting of the main game file, as one undoable edit of the game-settings document; that file is written only when you save it, and Undo returns the previous default. The bank file itself is never changed. A file whose bytes are not a RIFF sfbk container is refused, and a bank already set as the default is not written again.",
    category: "Edit",
    enabled: (files) => files.canUseAsGameSoundFont,
    run: (files) => files.useAsGameSoundFont(),
  },
  {
    id: "files.confirmRename",
    label: "Confirm Rename",
    description: "Renames the file to the name typed in the Files list. An existing name is refused and nothing is changed.",
    category: "Edit",
    enabled: (files) => !files.renaming ? "No rename is in progress" : files.busy ? "The Files list is still working" : true,
    run: (files) => files.confirmRename(),
  },
  {
    id: "files.cancelRename",
    label: "Cancel Rename",
    description: "Stops renaming without changing the file.",
    category: "Edit",
    enabled: (files) => files.renaming || "No rename is in progress",
    run: (files) => files.cancelRename(),
  },
]);

/** The Game drawer's actions on its selected file. */
export interface GameDrawerCommandContext {
  /** Whether the selected file can be given a name now, or why not. */
  readonly canEditDetails: true | string;
  readonly editDetails: () => void;
  /** Whether the selected file can be put in a group, a group be made here, or the selected group changed. */
  readonly canMoveToGroup: true | string;
  readonly canAddGroup: true | string;
  readonly canChangeGroup: true | string;
  readonly canUndoRemoveGroup: true | string;
  readonly moveToGroup: () => void;
  readonly addGroup: () => void;
  readonly renameGroup: () => void;
  readonly removeGroup: () => void;
  readonly undoRemoveGroup: () => void;
}

export const GAME_DRAWER_COMMANDS = defineCommands<GameDrawerCommandContext>([
  {
    id: "game.editDetails",
    label: "Edit Friendly Name…",
    description: "Gives the file selected in the Game list a friendly name and a short description, shown in place of its file name. The file is not renamed and the game does not change. A scene keeps them itself; programs, media and Toolkit 3 files have them in the project file.",
    category: "Edit",
    keys: "Shift+F2",
    enabled: (game) => game.canEditDetails,
    run: (game) => game.editDetails(),
  },
  {
    id: "game.moveToGroup",
    label: "Move to Group…",
    description: "Puts the file selected in the Game list into a group of its category, a new one if you name it, or back among the ungrouped files. Only the list changes: the file does not move.",
    category: "Edit",
    enabled: (game) => game.canMoveToGroup,
    run: (game) => game.moveToGroup(),
  },
  {
    id: "game.newGroup",
    label: "New Group…",
    description: "Adds an empty group to the selected category of the Game list. Groups only arrange the list; no file or folder is made.",
    category: "Edit",
    enabled: (game) => game.canAddGroup,
    run: (game) => game.addGroup(),
  },
  {
    id: "game.renameGroup",
    label: "Rename Group…",
    description: "Renames the selected group of the Game list, or the group of the selected file.",
    category: "Edit",
    enabled: (game) => game.canChangeGroup,
    run: (game) => game.renameGroup(),
  },
  {
    id: "game.removeGroup",
    label: "Remove Group",
    description: "Removes the selected group of the Game list, or the group of the selected file. Its files return to the category, ungrouped; none is deleted. Restore Removed Group brings it back.",
    category: "Edit",
    enabled: (game) => game.canChangeGroup,
    run: (game) => game.removeGroup(),
  },
  {
    id: "game.undoRemoveGroup",
    label: "Restore Removed Group",
    description: "Brings back the group just removed, with its files, unless the project file has changed since.",
    category: "Edit",
    enabled: (game) => game.canUndoRemoveGroup,
    run: (game) => game.undoRemoveGroup(),
  },
]);

/** The group dialog's actions. */
export interface GroupDialogCommandContext {
  readonly busy: boolean;
  readonly apply: () => void;
  readonly cancel: () => void;
}

export const GROUP_DIALOG_COMMANDS = defineCommands<GroupDialogCommandContext>([
  {
    id: "group.apply",
    label: "Apply Group",
    description: "Makes the change to the Game list's groups chosen here.",
    category: "Edit",
    enabled: (group) => !group.busy || "Still applying",
    run: (group) => group.apply(),
  },
  {
    id: "group.cancel",
    label: "Cancel Group Change",
    description: "Closes the group dialog without changing anything.",
    category: "Edit",
    run: (group) => group.cancel(),
  },
]);

/** The friendly-name dialog's actions. */
export interface AssetDetailsCommandContext {
  readonly busy: boolean;
  readonly apply: () => void;
  readonly cancel: () => void;
}

export const ASSET_DETAILS_COMMANDS = defineCommands<AssetDetailsCommandContext>([
  {
    id: "details.apply",
    label: "Apply Friendly Name",
    description: "Keeps the friendly name and description typed here; leaving both empty removes them. An open scene takes them as an edit you can undo and must still save. Otherwise they are written to the scene or the project file at once.",
    category: "Edit",
    enabled: (details) => !details.busy || "Still applying",
    run: (details) => details.apply(),
  },
  {
    id: "details.cancel",
    label: "Cancel Name Edit",
    description: "Closes the friendly-name dialog without changing anything.",
    category: "Edit",
    run: (details) => details.cancel(),
  },
]);

/** The Package Game flow's steps (story 11.30). Each download needs the reviewed inventory first. */
export interface PackageCommandContext {
  readonly busy: boolean;
  readonly canPrepare: true | string;
  readonly prepared: boolean;
  readonly inventoryReviewed: boolean;
  readonly setupBuilt: boolean;
  readonly setupReviewed: boolean;
  readonly prepare: () => void;
  readonly close: () => void;
  readonly downloadPackage: () => void;
  readonly downloadDescriptor: () => void;
  readonly buildSetup: () => void;
  readonly downloadSetup: () => void;
}

const reviewed = (pkg: PackageCommandContext): true | string =>
  pkg.busy ? "Package in progress" : !pkg.prepared ? "Prepare package first" : !pkg.inventoryReviewed ? "Review files first" : true;

export const PACKAGE_COMMANDS = defineCommands<PackageCommandContext>([
  {
    id: "package.prepare",
    label: "Prepare Package",
    description: "Checks the saved game and lists the files the package will include. Stops and names the documents if any open one has unsaved changes; it does not save them. Nothing is downloaded or written to the project.",
    category: "File",
    enabled: (pkg) => pkg.busy ? "Package in progress" : pkg.canPrepare,
    run: (pkg) => pkg.prepare(),
  },
  {
    id: "package.close",
    label: "Close Package Game",
    description: "Closes the Package Game steps. Anything already downloaded stays where your browser saved it.",
    category: "File",
    enabled: (pkg) => !pkg.busy || "Package in progress",
    run: (pkg) => pkg.close(),
  },
  {
    id: "package.downloadPackage",
    label: "Download Game Package",
    description: "Downloads the prepared .tpk game package through the browser's normal download.",
    category: "File",
    enabled: reviewed,
    run: (pkg) => pkg.downloadPackage(),
  },
  {
    id: "package.downloadDescriptor",
    label: "Download Install Descriptor",
    description: "Downloads the prepared package's install descriptor, which records its SHA-256 hash.",
    category: "File",
    enabled: reviewed,
    run: (pkg) => pkg.downloadDescriptor(),
  },
  {
    id: "package.buildSetup",
    label: "Build Setup ZIP for Review",
    description: "Builds an unsigned setup ZIP holding the package, its descriptor and install instructions, and lists its contents for review. Nothing is downloaded yet.",
    category: "File",
    enabled: reviewed,
    run: (pkg) => pkg.buildSetup(),
  },
  {
    id: "package.downloadSetup",
    label: "Download Setup ZIP",
    description: "Downloads the reviewed setup ZIP through the browser's normal download.",
    category: "File",
    enabled: (pkg) => pkg.busy ? "Package in progress" : !pkg.setupBuilt ? "Build setup first"
      : !pkg.setupReviewed ? "Review setup first" : true,
    run: (pkg) => pkg.downloadSetup(),
  },
]);

/** The actions on projects the editor keeps in browser storage (ADR 0048). They work with or without an open project. */
export interface StoredProjectCommandContext {
  /** `true` when this host keeps projects itself, otherwise why it does not. */
  readonly offered: true | string;
  readonly busy: boolean;
  readonly storedProjects: number;
  readonly importArchive: () => void;
  readonly deleteProject: () => void;
}

const storing = (store: StoredProjectCommandContext): true | string =>
  store.offered !== true ? store.offered : store.busy ? "Another project is still being opened" : true;

export const STORED_PROJECT_COMMANDS = defineCommands<StoredProjectCommandContext>([
  {
    id: "project.importArchive",
    label: "Import Project ZIP…",
    description: "Brings a project ZIP back into this browser. Asks for the file, then makes a new browser storage project named after it and opens it; no stored project is replaced.",
    category: "File",
    enabled: storing,
    run: (store) => store.importArchive(),
  },
  {
    id: "project.deleteStored",
    label: "Delete Browser Project…",
    description: "Removes a project kept in browser storage, with all its files. Asks you to confirm first; it cannot be undone.",
    category: "File",
    enabled: (store) => store.storedProjects === 0 ? "No stored projects" : storing(store),
    run: (store) => store.deleteProject(),
  },
]);

/**
 * The project-open actions on the welcome screen (ADR 0038). They are declared here, beside the workbench's project
 * commands, so the welcome buttons, the application menu and the command palette run one implementation. The host
 * supplies the prompts and the project-opening gating; nothing here touches the DOM.
 */
export interface ProjectOpenCommandContext {
  /** `true` when this host can open a folder on disk, otherwise why it cannot. */
  readonly canOpenFolder: true | string;
  /** `true` when a project has been opened here before, otherwise why there is nothing to reopen. */
  readonly canReopen: true | string;
  readonly openFolder: () => void;
  readonly newProject: () => void;
  readonly reopenProject: () => void;
}

/**
 * The welcome screen's project actions, available with or without an open project. Starting one while another open is
 * still settling is allowed: the page tracks each request and rolls the older candidate back, and its disabled fieldset
 * is what blocks a person from starting a competing open.
 */
export const PROJECT_OPEN_COMMANDS = defineCommands<ProjectOpenCommandContext>([
  {
    id: "file.openProject",
    label: "Open Project Folder…",
    description: "Opens an existing game project from a folder on your computer, for direct writes and packaging. Asks for the folder first; one game in it is opened.",
    category: "File",
    enabled: (project) => project.canOpenFolder,
    run: (project) => project.openFolder(),
  },
  {
    id: "file.newProject",
    label: "New Project…",
    description: "Makes a new game project. Asks for its name, main file, starter contents and destination folder first, then creates the project and opens its main file.",
    category: "File",
    run: (project) => project.newProject(),
  },
  {
    id: "file.reopenProject",
    label: "Reopen Recent Project",
    description: "Opens a project this editor opened before, chosen from the recent list. Reads the project again from where it is kept; nothing is changed until you save.",
    category: "File",
    enabled: (project) => project.canReopen,
    run: (project) => project.reopenProject(),
  },
]);
