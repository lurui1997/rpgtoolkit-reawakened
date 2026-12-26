# Renaming a file and the references to it (11.29, #3187)

*In plain terms:* renaming `village.brd` to `town.brd` also changes the places that point at it, where the editor can be sure what they say. Where it cannot, it names the file and asks before doing anything.

**Status.** Story 11.29 left this design to its own investigation and owner review (ADR 0022). It was decided on 2026-12-26 under the owner's delegation of 2026-12-25 ("Use your best recommendations"), and can be revisited.

This is a different action from giving a file a friendly name ([native presentation](../spec/formats/native-presentation.md)). A friendly name changes what the editor shows; nothing else moves.

## What refers to a file

References are strings inside other files. There is no index of them.

| Holds references | Stored as | Rename does |
|---|---|---|
| Main file, boards, characters, items, enemies, special moves, status effects, tile animations, animations, battle backgrounds, tile bitmaps | a name inside the type folder (`town\inn.brd`), sometimes with the folder; tiles as name and number (`walls.tst12`) | rewrites it |
| `project.tkrproj` | friendly names and groups keyed by project path | moves the key |
| Programs (`.prg`) | string literals, or strings built while the game runs | lists the file |
| Native documents (`.tkrscn` and the other `.tkr*`) | project paths | lists the file |
| Plugins, saved games | anything | not looked at |

## What it can prove

A reference is rewritten only when all of these hold:

1. the file decodes with the engine's codec;
2. writing the decoded file back, unchanged, gives the same bytes;
3. a whole string in it equals the old name, with or without the type folder, with `\` or `/`, ignoring the case of A to Z (tiles: followed by digits).

A name without its type folder counts only for a file inside a type folder, and only when no other type folder holds one spelled the same; otherwise the files using it are listed. The files read are those of the game that owns the renamed file, including a main file under `Main/` that declares that game's folder.

Then the new bytes differ from the old only in that string. A file that fails 1 is listed as **May mention it** when its bytes contain the old file name. A file that passes 1 and 3 but fails 2 is listed as **Cannot rewrite**.

It cannot prove that nothing else uses the old name. A program that builds a name from parts is not found. A string that happens to equal the file name without meaning the file would be rewritten.

## What happens

1. Renaming a file reads the game's files first. With nothing to change and nothing to list, it renames as before.
2. Otherwise a dialog shows what will be rewritten and what is listed. **Cancel** changes nothing.
3. The renamed file must be closed. A referring file may stay open and takes the change. A document with unsaved changes that uses the old name must be saved first.
4. When references are rewritten, or the host cannot rename in one step (the browser), the editor writes the new file, then the references, then deletes the old file, as one history group (ADR 0022 D12.10). The old file goes last. If a step fails, the group is restored. The group can also be restored later from Project recovery.

## Not covered

- Renaming a **folder** rewrites nothing and lists nothing. The browser editor cannot rename folders.
- A change of **case alone** breaks no reference, since names are matched ignoring case. The browser editor cannot make it.
- **VS Code** renames in its own file explorer, which this does not reach (Phase 2, #4932).
