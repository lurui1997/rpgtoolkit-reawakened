// game_menu — a project's own menu screens.
// docs/spec/engine/plugins-and-battle.md#e-80-project-menu
//
// Each screen runs the project's Prg/game-menu.prg with the menu context, so `context.screen` says which screen was
// asked for. The package draws nothing and owns no state. It is a package, not a project script, so that restore
// rebuilds the registration and a save made inside the screen loads back into it. It defines no variable: project
// programs share the global names, and any one a package used could be overwritten by the creator's own.

registerplugin({
    name: "game_menu",
    commands: {},
    menuProviders: {
        main: (context) => {
            return executeprogram("game-menu.prg", context)
        },
        items: (context) => {
            return executeprogram("game-menu.prg", context)
        },
        equipment: (context) => {
            return executeprogram("game-menu.prg", context)
        },
        abilities: (context) => {
            return executeprogram("game-menu.prg", context)
        },
    },
})
