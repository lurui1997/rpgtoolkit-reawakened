import type { Presentation } from "@tk-reawakened/editor-model";

/** Anything shown by name: an asset in the drawer, or a placement, region or interaction on a board. */
export interface NamedObject {
  readonly presentation?: Presentation | null;
  /** The name the game itself gives it. */
  readonly gameName?: string | null;
  /** What it is called with neither: a file name, or a kind and id. */
  readonly fallback: string;
}

/** The name to show (docs/spec/formats/native-presentation.md#which-name-is-shown). */
export function shownName(object: NamedObject): string {
  return object.presentation?.friendlyName?.trim() || object.gameName?.trim() || object.fallback;
}

/** The shown name, with the underlying one beside it when they differ. */
export function NamedLabel({ object }: { readonly object: NamedObject }) {
  const name = shownName(object);
  return (
    <span class="tkr-named">
      <span class="tkr-game-file-name">{name}</span>
      {name === object.fallback ? null : <span class="tkr-named-file">{object.fallback}</span>}
    </span>
  );
}
