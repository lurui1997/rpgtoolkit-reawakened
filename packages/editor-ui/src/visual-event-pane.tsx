import { useOwnPendingEdits } from "./field-drafts.tsx";
import { usePropertyFields, type PropertyFields } from "./property-fields.tsx";
import { CommandButton, CommandProvider, CommandScope, useEditorCommands } from "./command-scope.tsx";
import {
  applyVisualEventAction,
  placedVisualEvents,
  projectVisualProgram,
  visualEventSwapAvailability,
  VISUAL_EVENT_COMMAND_SET,
  VISUAL_EVENT_COMMANDS,
  VISUAL_EVENT_TEMPLATES,
  VISUAL_PREVIEW_SCREEN,
  type OpaqueProgramRegion,
  type PickOutcome,
  type PlacedVisualEvent,
  type ShowMessageCard,
  type VisualConditionCard,
  type VisualEventAction,
  type VisualEventCard,
  type VisualEventCommandContext,
  type VisualEventField,
  type VisualEventTemplate,
  type EditableVisualEvent,
  type VisualEventValue,
  type VisualProgramProjection,
  type VisualProgramRegion,
  type PendingEdits,
} from "@tk-reawakened/editor-model";
import type { AssetKind } from "@tk-reawakened/core";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

export type { VisualEventAction } from "@tk-reawakened/editor-model";
export { VISUAL_EVENT_COMMANDS } from "@tk-reawakened/editor-model";

/** The four nudges a placed card offers, each a registered command (ADR 0038). */
const NUDGES = ["left", "right", "up", "down"] as const;

/** What the shared asset picker is asked for; the host supplies the picker (browser overlay, native quick pick). */
export type VisualAssetPicker = (request: { readonly kind: AssetKind; readonly extensions: readonly string[]; readonly field: string }) => Promise<PickOutcome>;

interface VisualEventPaneProps {
  readonly source: string;
  readonly readOnly: boolean;
  readonly error: string | null;
  readonly onAction: (action: VisualEventAction) => void;
  readonly pickAsset?: VisualAssetPicker;
  /** The host's registry: a save takes the box being typed in, and hears about text the program cannot hold. */
  readonly pendingEdits?: PendingEdits;
  /** Whether the pane is on screen; a hidden pane's commands are disabled. Shown when absent. */
  readonly shown?: boolean;
  /** The program as it is now, which can be newer than the text last drawn. */
  readonly readSource?: () => string;
  /**
   * Put one box's value in the program. `build` makes the action for the program's text at that moment, or null when the
   * card is gone. Resolves with null when the program took it, else with its reason.
   */
  readonly editField?: VisualFieldEdit;
}

export type VisualFieldEdit = (build: (source: string) => VisualEventAction | null) => Promise<string | null>;

type Dispatch = (action: VisualEventAction) => void;

const TEMPLATES = new Map(VISUAL_EVENT_TEMPLATES.map((template) => [template.id, template]));
const CATEGORIES = [...new Set(VISUAL_EVENT_TEMPLATES.map((template) => template.category))];
const SETTLE_MS = 600;

function hint(field: VisualEventField): string {
  const range = field.minimum !== undefined && field.maximum !== undefined ? `, ${field.minimum} to ${field.maximum}`
    : field.minimum !== undefined ? `, at least ${field.minimum}` : field.maximum !== undefined ? `, at most ${field.maximum}` : "";
  return field.unit === undefined && range === "" ? "" : `${field.unit ?? ""}${range}`.replace(/^, /, "");
}

/**
 * Binds the pane's commands to one card or block, so its own buttons act on it whatever the palette has selected. The
 * palette reaches the same definitions through the pane's scope, bound to the selection.
 */
function BlockCommands({ context, children }: { readonly context: VisualEventCommandContext; readonly children: ComponentChildren }) {
  const commands = useEditorCommands(VISUAL_EVENT_COMMAND_SET, context);
  return <CommandProvider commands={commands}>{children}</CommandProvider>;
}

/** A card or block as the palette's commands see it: whether it is the selected one, and how it becomes so. */
interface BlockSelection {
  readonly selected: boolean;
  readonly select: () => void;
}

/** Marks the selected block, and selects the one the keyboard or the pointer enters. */
const selectable = ({ selected, select }: BlockSelection) => ({
  "aria-current": selected ? "true" as const : undefined,
  onFocusIn: select,
  onPointerDown: select,
});

function CardActions({ label }: { readonly label: string }) {
  return (
    <div class="tkr-visual-actions">
      <CommandButton command={`${VISUAL_EVENT_COMMANDS.reorder}.up`} aria-label={`Move ${label} up`} focusableWhenDisabled>Move up</CommandButton>
      <CommandButton command={`${VISUAL_EVENT_COMMANDS.reorder}.down`} aria-label={`Move ${label} down`} focusableWhenDisabled>Move down</CommandButton>
      <CommandButton command={VISUAL_EVENT_COMMANDS.delete}>{`Remove ${label}`}</CommandButton>
    </div>
  );
}

/** The boxes of the cards: each goes into the program when it is left, with its reason beside it while it cannot. */
interface CardFields {
  readonly cardKey: string;
  readonly fields: PropertyFields;
}

interface CardProps extends CardFields {
  readonly readOnly: boolean;
  readonly context: VisualEventCommandContext;
  readonly selection: BlockSelection;
}

function MessageCard({ cardKey, fields, card, readOnly, context, selection, source }: CardProps & {
  readonly card: ShowMessageCard;
  readonly source: string;
}) {
  return (
    <BlockCommands context={context}>
      <fieldset {...selectable(selection)}>
        <legend>Show message</legend>
        {fields.field(fieldKey(cardKey, "message"), "Message", card.message, readOnly)}
        <Code>{source.slice(card.from, card.to).trimEnd()}</Code>
        <CardActions label="Show message" />
      </fieldset>
    </BlockCommands>
  );
}

/** The generated RPGCode is always on show: the card is another view of exactly these lines. */
function Code({ children }: { readonly children: ComponentChildren }) {
  return <pre class="tkr-visual-code" aria-label="Generated code"><code>{children}</code></pre>;
}

function FieldInput({ name, fields, field, stored, readOnly, context, file, describedBy }: {
  readonly name: string;
  readonly fields: PropertyFields;
  readonly field: VisualEventField;
  readonly stored: VisualEventValue;
  readonly readOnly: boolean;
  readonly context: VisualEventCommandContext;
  /** This box's file choice, or null when it is not a file field or the host has no picker. */
  readonly file: NonNullable<VisualEventCommandContext["card"]>["file"];
  readonly describedBy: string;
}) {
  const note = hint(field);
  return (
    <div class="tkr-visual-field">
      {fields.field(name, field.label, stored, readOnly, {
        ...(field.minimum === undefined ? {} : { minimum: field.minimum }), ...(field.maximum === undefined ? {} : { maximum: field.maximum }),
        step: field.integer === true ? 1 : "any", spellcheck: false, hintId: note === "" ? undefined : describedBy,
      })}
      {file === null || context.card === null ? null : (
        <BlockCommands context={{ ...context, card: { ...context.card, file } }}>
          <CommandButton command="program.visual.chooseFile" aria-label={`Choose ${field.label.toLowerCase()}`}>Choose…</CommandButton>
        </BlockCommands>
      )}
      {note === "" ? null : <small id={describedBy}>{note}</small>}
    </div>
  );
}

function EventCardView({ cardKey, fields, card, template, readOnly, context, selection, fileFor }: CardProps & {
  readonly card: VisualEventCard;
  readonly template: VisualEventTemplate;
  readonly fileFor: (name: string, field: VisualEventField) => NonNullable<VisualEventCommandContext["card"]>["file"];
}) {
  return (
    <BlockCommands context={context}>
      <fieldset {...selectable(selection)}>
        <legend>{template.label}</legend>
        {template.fields.map((field, index) => (
          <FieldInput key={index} name={fieldKey(cardKey, index)} fields={fields} field={field} stored={card.values[index]!} readOnly={readOnly}
            context={context} file={fileFor(fieldKey(cardKey, index), field)} describedBy={`tkr-vf-${cardKey}-${index}`} />
        ))}
        <Code>{card.source.trim()}</Code>
        <CardActions label={template.label} />
      </fieldset>
    </BlockCommands>
  );
}

function ConditionCardView({ cardKey, fields, card, readOnly, context, selection }: CardProps & {
  readonly card: VisualConditionCard;
}) {
  return (
    <BlockCommands context={context}>
      <fieldset {...selectable(selection)}>
        <legend>If condition</legend>
        {fields.field(fieldKey(cardKey, "condition"), "Condition", card.condition, readOnly, { hintId: `tkr-vc-${cardKey}`, spellcheck: false })}
        <small id={`tkr-vc-${cardKey}`}>A variable, number or quoted text on each side of ==, !=, &lt;, &gt;, &lt;= or &gt;=.</small>
        <Code>{`if (${card.condition}) {`}</Code>
        {card.body.trim() === "" ? <p>The block is empty.</p> : (
          <details open>
            <summary>Code inside the condition</summary>
            <pre aria-label="Code inside the condition"><code>{card.body}</code></pre>
            <p class="tkr-visual-note">This code is edited in the code editor; the builder keeps it exactly as written.</p>
          </details>
        )}
        <CardActions label="If condition" />
      </fieldset>
    </BlockCommands>
  );
}

function OpaqueBlock({ region, context, selection }: {
  readonly region: OpaqueProgramRegion;
  readonly context: VisualEventCommandContext;
  readonly selection: BlockSelection;
}) {
  const pressed = useRef<(() => void) | null>(null);
  const open = context.openSource;
  // Monaco may commit typing on blur and reuse this button for a different block before click, so a pointer press opens
  // the block that was pressed.
  const openPressed = open === null ? null : () => {
    const activate = pressed.current ?? open;
    pressed.current = null;
    activate();
  };
  return (
    <BlockCommands context={{ ...context, openSource: openPressed }}>
      <fieldset {...selectable(selection)}>
        <legend>Code the builder does not edit</legend>
        <pre><code>{region.text}</code></pre>
        <CommandButton command={VISUAL_EVENT_COMMANDS.open} data-line={region.line}
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0) pressed.current = open;
          }}
          onPointerCancel={() => { pressed.current = null; }}
          onKeyDown={() => { pressed.current = null; }}>Open in editor</CommandButton>
      </fieldset>
    </BlockCommands>
  );
}

function summary(region: VisualProgramRegion): string {
  return region.type === "show-message" ? "Show message"
    : region.type === "condition" ? `If ${region.condition}`
      : region.type === "event" ? TEMPLATES.get(region.templateId)?.label ?? "Command" : "";
}

/** What the "Add a command" boxes hold, which the add commands read from their buttons and from the palette. */
function useAddForm(regions: readonly VisualProgramRegion[]) {
  const [category, setCategory] = useState<string>(CATEGORIES[0]!);
  const [templateId, setTemplateId] = useState(VISUAL_EVENT_TEMPLATES[0]!.id);
  const [where, setWhere] = useState("end");
  const cards = regions.filter((region) => region.type !== "opaque");
  const at = where === "end" || !cards.some((card) => String(card.from) === where) ? undefined : Number(where);
  return {
    category, templateId, cards,
    choices: VISUAL_EVENT_TEMPLATES.filter((template) => template.category === category),
    where: at === undefined ? "end" : where,
    target: at === undefined ? {} : { at },
    chooseCategory: (next: string) => {
      setCategory(next);
      setTemplateId(VISUAL_EVENT_TEMPLATES.find((template) => template.category === next)!.id);
    },
    chooseTemplate: setTemplateId,
    chooseWhere: setWhere,
  };
}

function AddCommand({ form, readOnly }: { readonly form: ReturnType<typeof useAddForm>; readonly readOnly: boolean }) {
  return (
    <fieldset class="tkr-visual-add">
      <legend>Add a command</legend>
      <label>Category <select aria-label="Category" value={form.category} disabled={readOnly} onChange={(event) => form.chooseCategory(event.currentTarget.value)}>
        {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Command <select aria-label="Command" value={form.templateId} disabled={readOnly} onChange={(event) => form.chooseTemplate(event.currentTarget.value)}>
        {form.choices.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}</select></label>
      <label>Insert <select aria-label="Insert" value={form.where} disabled={readOnly} onChange={(event) => form.chooseWhere(event.currentTarget.value)}>
        <option value="end">At the end of the program</option>
        {form.cards.map((card) => <option key={card.from} value={String(card.from)}>Before line {card.line}: {summary(card)}</option>)}
      </select></label>
      <div class="tkr-visual-actions">
        <CommandButton command={VISUAL_EVENT_COMMANDS["add-template"]}>Add command</CommandButton>
        <CommandButton command={VISUAL_EVENT_COMMANDS.add}>Add Show message</CommandButton>
      </div>
    </fieldset>
  );
}

interface Drag {
  readonly line: number;
  readonly startX: number;
  readonly startY: number;
  readonly x: number;
  readonly y: number;
}

/** Screen-layout canvas (T-45, TOOL-12): another editor for the placed commands' own coordinates, never a second document. */
function LayoutCanvas({ placed, active, onSelect, cardKeyAt, fields, readOnly, dispatch, resetKey }: {
  readonly placed: readonly PlacedVisualEvent[];
  /** The selected command, which the nudge commands move. */
  readonly active: PlacedVisualEvent;
  readonly onSelect: (item: PlacedVisualEvent) => void;
  readonly cardKeyAt: (from: number) => string;
  readonly fields: PropertyFields;
  readonly readOnly: boolean;
  readonly dispatch: Dispatch;
  readonly resetKey: string;
}) {
  const [preview, setPreview] = useState<{ readonly line: number; readonly x: number; readonly y: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => { setPreview(null); }, [resetKey]);
  const template = TEMPLATES.get(active.templateId)!;
  const xField = template.fields[template.placement!.xField]!;
  const yField = template.fields[template.placement!.yField]!;
  const activeKey = cardKeyAt(active.from);
  const listId = useMemo(() => `tkr-layout-${Math.random().toString(36).slice(2, 8)}`, []);
  const position = (item: PlacedVisualEvent): { readonly left: number; readonly top: number } => {
    const live = preview?.line === item.line ? preview : null;
    const x = live?.x ?? item.x;
    const y = live?.y ?? item.y;
    return item.unit === "cells"
      ? { left: Math.trunc((x - 1) * item.cell), top: Math.trunc((y - 1) * item.cell) }
      : { left: x, top: y };
  };
  const arrow = (event: KeyboardEvent): readonly [number, number] | null => {
    const step = event.shiftKey ? 10 : 1;
    return event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0]
      : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : null;
  };
  const choose = (to: number): void => {
    onSelect(placed[Math.max(0, Math.min(placed.length - 1, to))]!);
  };
  const activeIndex = placed.indexOf(active);
  return (
    <section class="tkr-visual-layout" aria-label="Screen layout">
      <h4>Screen layout</h4>
      <p class="tkr-visual-note">A preview of a {VISUAL_PREVIEW_SCREEN.width} × {VISUAL_PREVIEW_SCREEN.height} screen. Placing a command edits its own X and Y in the program; nothing else is saved.</p>
      <div class="tkr-visual-layout-body">
        <div id={listId} class="tkr-visual-layout-list" role="listbox" aria-label="Placed commands" tabIndex={0}
          aria-activedescendant={`${listId}-${active.line}`}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowRight") { event.preventDefault(); choose(activeIndex + 1); }
            else if (event.key === "ArrowUp" || event.key === "ArrowLeft") { event.preventDefault(); choose(activeIndex - 1); }
            else if (event.key === "Home") { event.preventDefault(); choose(0); }
            else if (event.key === "End") { event.preventDefault(); choose(placed.length - 1); }
          }}>
          {placed.map((item) => (
            <div key={item.line} id={`${listId}-${item.line}`} role="option" aria-selected={item === active} class="tkr-visual-layout-option"
              data-editor-commands="exclude" onClick={() => onSelect(item)}>
              {item.label}: {item.text} ({item.x}, {item.y})
            </div>
          ))}
        </div>
        <div class="tkr-visual-canvas" ref={canvas} role="group" aria-label={`Layout canvas, ${VISUAL_PREVIEW_SCREEN.width} by ${VISUAL_PREVIEW_SCREEN.height} preview`}>
          {placed.map((item) => {
            const at = position(item);
            return (
              <button key={item.line} type="button" data-editor-commands="exclude" class="tkr-visual-item" data-selected={item === active ? "true" : "false"}
                aria-label={`${item.label} "${item.text}" at ${item.x}, ${item.y}`}
                aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown"
                disabled={readOnly}
                // Placement is applied through the CSSOM: ADR 0025 decision 6 forbids a style attribute, which the
                // strict webview CSP would refuse, and a CSSOM write carries the same layout without one.
                ref={(node) => {
                  if (node === null) return;
                  node.style.left = `${at.left / VISUAL_PREVIEW_SCREEN.width * 100}%`;
                  node.style.top = `${at.top / VISUAL_PREVIEW_SCREEN.height * 100}%`;
                  node.style.fontSize = `${(item.unit === "cells" ? item.cell : 8) / VISUAL_PREVIEW_SCREEN.width * 100}cqw`;
                }}
                onFocus={() => onSelect(item)}
                onKeyDown={(event) => {
                  const delta = arrow(event);
                  if (delta === null || readOnly) return;
                  event.preventDefault();
                  dispatch({ type: "nudge", from: item.from, dx: delta[0], dy: delta[1] });
                }}
                onPointerDown={(event) => {
                  if (readOnly || !event.isPrimary || event.button !== 0) return;
                  onSelect(item);
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { line: item.line, startX: event.clientX, startY: event.clientY, x: item.x, y: item.y };
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  const surface = canvas.current?.getBoundingClientRect();
                  if (current === null || current.line !== item.line || surface === undefined || surface.width === 0) return;
                  const scale = VISUAL_PREVIEW_SCREEN.width / surface.width;
                  const unit = item.cell;
                  setPreview({
                    line: item.line,
                    x: current.x + Math.round((event.clientX - current.startX) * scale / unit),
                    y: current.y + Math.round((event.clientY - current.startY) * scale / unit),
                  });
                }}
                onPointerUp={(event) => {
                  const current = drag.current;
                  drag.current = null;
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  if (current === null || preview === null || preview.line !== item.line) { setPreview(null); return; }
                  if (preview.x === item.x && preview.y === item.y) { setPreview(null); return; }
                  dispatch({ type: "move", from: item.from, x: preview.x, y: preview.y });
                }}
                onPointerCancel={() => { drag.current = null; setPreview(null); }}
              >{item.text}</button>
            );
          })}
        </div>
      </div>
      <div class="tkr-visual-inspector" role="group" aria-label="Placement of the selected command">
        {([["x", "Placed X", xField, active.x], ["y", "Placed Y", yField, active.y]] as const).map(([axis, label, field, stored]) => (
          <div key={`${activeKey}-${axis}`} class="tkr-visual-field">
            {fields.field(fieldKey(activeKey, axis), label, stored, readOnly, {
              ...(field.minimum === undefined ? {} : { minimum: field.minimum }), step: "any", hintId: `${listId}-${axis}`,
            })}
            <small id={`${listId}-${axis}`}>{hint(field)}</small>
          </div>
        ))}
        <div class="tkr-visual-actions">
          {NUDGES.map((direction) => (
            <CommandButton key={direction} command={`program.visual.nudgeEvent.${direction}`} aria-label={`Nudge ${active.label} ${direction}`}>Move {direction}</CommandButton>
          ))}
        </div>
        <p class="tkr-visual-note">Arrow keys on a placed item move it one unit; Shift moves ten.</p>
      </div>
    </section>
  );
}

/**
 * Serialises card actions against the text they were made from. A nudge typed while the previous one is still being
 * applied is added to it, so held arrow keys end as one further edit instead of a stale-source refusal.
 */
function useDispatch(source: string, error: string | null, onAction: Dispatch): Dispatch {
  const latest = useRef({ source, onAction });
  latest.current = { source, onAction };
  const state = useRef<{
    inflight: string | null;
    queued: {
      readonly id: string;
      readonly from: number;
      readonly line: number;
      readonly templateId: string;
      readonly values: readonly VisualEventValue[];
      /** Presses not yet dispatched. */
      dx: number;
      dy: number;
      /** The delta already dispatched for this gesture, which the card itself now carries. */
      appliedX: number;
      appliedY: number;
    } | null;
    timer: ReturnType<typeof setTimeout> | undefined;
  }>({ inflight: null, queued: null, timer: undefined });
  /** The placed card a gesture was made on, with what it looked like: a swap or removal must not pass for it. */
  const cardAt = (text: string, from: number): { readonly id: string; readonly from: number; readonly line: number; readonly templateId: string; readonly values: readonly VisualEventValue[] } | null => {
    const region = projectVisualProgram(text).regions.find((item): item is EditableVisualEvent => item.type !== "opaque" && item.from === from);
    return region !== undefined && region.type === "event"
      ? { id: region.id, from: region.from, line: region.line, templateId: region.templateId, values: region.values } : null;
  };
  const send = (action: VisualEventAction, to: Dispatch, from: string): void => {
    const current = state.current;
    current.inflight = from;
    clearTimeout(current.timer);
    current.timer = setTimeout(settle, SETTLE_MS);
    to(action);
  };
  /** Dispatch the presses waiting on this gesture, remembering the delta so the card's own values can be recognised. */
  /** Dispatch the presses waiting on this gesture; answers whether anything was sent, so the window can stay open. */
  const flushQueued = (): boolean => {
    const current = state.current;
    const queued = current.queued;
    if (queued === null || (queued.dx === 0 && queued.dy === 0)) return false;
    // The gesture belongs to the card it was made on: a card that swapped places or went away drops it, even when a
    // neighbour of the same command now sits at the old offset.
    const card = resolveQueued(projectVisualProgram(latest.current.source).regions, queued);
    const dx = queued.dx, dy = queued.dy;
    // The entry stays for the presses that arrive before the text catches up, carrying what was already dispatched.
    queued.dx = 0;
    queued.dy = 0;
    queued.appliedX += dx;
    queued.appliedY += dy;
    if (card === null) return false;
    send({ type: "nudge", from: card.from, dx, dy }, latest.current.onAction, latest.current.source);
    return true;
  };
  const settle = (): void => {
    const current = state.current;
    clearTimeout(current.timer);
    current.timer = undefined;
    current.inflight = null;
    // Keep the window when a dispatch is in flight: a press that arrives before the text lands still belongs to it.
    if (!flushQueued()) current.queued = null;
  };
  useEffect(settle, [source, error]);
  useEffect(() => () => clearTimeout(state.current.timer), []);
  return (action) => {
    const current = state.current;
    if (action.type !== "nudge") {
      send(action, onAction, source);
      return;
    }
    const card = cardAt(latest.current.source, action.from);
    if (card === null) return;
    const previous = current.queued;
    // Inside one gesture the card's text changes under it, so the window is identified by its offset, line and command.
    const same = previous !== null && previous.from === action.from && previous.line === card.line && previous.templateId === card.templateId;
    const entry = same
      ? { ...previous, dx: previous.dx + action.dx, dy: previous.dy + action.dy }
      : { ...card, dx: action.dx, dy: action.dy, appliedX: 0, appliedY: 0 };
    current.queued = entry;
    // The first press of a gesture is applied at once; the rest wait for the text it was made from.
    if (current.inflight !== latest.current.source) flushQueued();
  };
}

/**
 * The card a queued gesture belongs to, or `null` when it is gone. A card's own nudges change its statement text, so
 * after its identity no longer matches, the same offset, line and command with every other value unchanged is still
 * that card; a swapped-in neighbour of the same command differs outside the placement fields and drops the gesture.
 */
function resolveQueued(
  regions: readonly VisualProgramRegion[],
  queued: {
    readonly id: string;
    readonly from: number;
    readonly line: number;
    readonly templateId: string;
    readonly values: readonly VisualEventValue[];
    readonly appliedX: number;
    readonly appliedY: number;
  },
): VisualEventCard | null {
  const card = regions.find((item): item is VisualEventCard => item.type === "event" && item.from === queued.from);
  if (card === undefined) return null;
  if (card.id === queued.id) return card;
  if (card.line !== queued.line || card.templateId !== queued.templateId) return null;
  const placement = VISUAL_EVENT_TEMPLATES.find((template) => template.id === queued.templateId)?.placement;
  if (placement === undefined || card.values.length !== queued.values.length) return null;
  // The card carries either the delta this gesture already dispatched or nothing yet, when that dispatch has not
  // landed. An identical twin that differs only in its placement carries neither, so it never receives the gesture.
  const landed = (value: VisualEventValue, recorded: VisualEventValue, applied: number): boolean => {
    const current = Number(value);
    return current === Number(recorded) + applied || current === Number(recorded);
  };
  const placed = landed(card.values[placement.xField]!, queued.values[placement.xField]!, queued.appliedX)
    && landed(card.values[placement.yField]!, queued.values[placement.yField]!, queued.appliedY);
  if (!placed) return null;
  const unchanged = card.values.every((value, index) => index === placement.xField || index === placement.yField || value === queued.values[index]);
  return unchanged ? card : null;
}

/** The program's cards, each with a key that stays the same while its own values change. */
interface KeyedProgram {
  readonly projection: VisualProgramProjection;
  /** One for each region; "" for code the builder does not edit. */
  readonly keys: readonly string[];
}

const shape = (region: VisualProgramRegion): string => region.type === "event" ? region.templateId : region.type;

/**
 * Carry the keys over to a new text. A card's id holds its values, so it changes with every edit of the card; a box keyed
 * by it would be made anew and lose the keyboard. A card is the same one when its id is, or when the program still has
 * the same kinds of card in the same places. An identical card left after its twin was removed is neither, so it never
 * takes the twin's text.
 */
function keyProgram(before: KeyedProgram | null, source: string, next: () => string): KeyedProgram {
  const projection = projectVisualProgram(source);
  const { regions } = projection;
  const old = before?.projection.regions ?? [];
  const byId = new Map(old.flatMap((region, index) => region.type === "opaque" ? [] : [[region.id, index] as const]));
  const found = regions.map((region) => region.type === "opaque" ? undefined : byId.get(region.id));
  const taken = new Set(found);
  const aligned = old.length === regions.length && regions.every((region, index) => shape(region) === shape(old[index]!));
  return {
    projection,
    keys: regions.map((region, index) => {
      if (region.type === "opaque") return "";
      const at = found[index] ?? (aligned && !taken.has(index) ? index : undefined);
      return at === undefined ? next() : before!.keys[at]!;
    }),
  };
}

type FieldPart = number | "message" | "condition" | "x" | "y";
const fieldKey = (cardKey: string, part: FieldPart): string => `${cardKey}.${part}`;

interface FoundField {
  readonly card: EditableVisualEvent;
  readonly label: string;
  readonly stored: VisualEventValue;
  readonly action: (value: VisualEventValue) => VisualEventAction;
}

/** The value a box stands for in this program, and the edit that changes only it. */
function findField(program: KeyedProgram, key: string): FoundField | null {
  const [cardKey, part] = key.split(".") as [string, string];
  const card = program.projection.regions[program.keys.indexOf(cardKey)];
  if (cardKey === "" || card === undefined || card.type === "opaque") return null;
  if (card.type === "show-message") {
    return { card, label: "Message", stored: card.message, action: (value) => ({ type: "message", from: card.from, message: String(value) }) };
  }
  if (card.type === "condition") {
    return { card, label: "Condition", stored: card.condition, action: (value) => ({ type: "condition", from: card.from, condition: String(value) }) };
  }
  const template = TEMPLATES.get(card.templateId)!;
  if (part === "x" || part === "y") {
    const placement = template.placement;
    if (placement === undefined) return null;
    const x = Number(card.values[placement.xField]);
    const y = Number(card.values[placement.yField]);
    return part === "x"
      ? { card, label: "Placed X", stored: x, action: (value) => ({ type: "move", from: card.from, x: Number(value), y }) }
      : { card, label: "Placed Y", stored: y, action: (value) => ({ type: "move", from: card.from, x, y: Number(value) }) };
  }
  const index = Number(part);
  return {
    card, label: template.fields[index]!.label, stored: card.values[index]!,
    action: (value) => ({ type: "edit", from: card.from, values: card.values.map((item, at) => at === index ? value : item) }),
  };
}

/** For a host that only takes actions: the answer is the next text or error it draws, or silence. */
function useActionAnswers(source: string, error: string | null, onAction: Dispatch): VisualFieldEdit {
  const latest = useRef({ source, onAction });
  latest.current = { source, onAction };
  const waiting = useRef<(problem: string | null) => void>(() => undefined);
  useEffect(() => { waiting.current(error); }, [source, error]);
  return (build) => new Promise((resolve) => {
    const action = build(latest.current.source);
    const result = action === null ? { ok: false as const, reason: GONE } : applyVisualEventAction(projectVisualProgram(latest.current.source), action);
    if (action === null || !result.ok) { resolve(result.ok ? GONE : result.reason); return; }
    const timer = setTimeout(() => resolve(null), SETTLE_MS);
    waiting.current = (problem) => { clearTimeout(timer); resolve(problem); };
    latest.current.onAction(action);
  });
}

/** The answer for a box whose card went away before its text could go in. */
export const GONE = "This command is no longer in the program.";

/** A projection of the live program text, not a second document or undo history (TOOL-12). */
export function VisualEventPane({ source, readOnly, error, onAction, pickAsset, pendingEdits, readSource, editField, shown = true }: VisualEventPaneProps) {
  const registry = useOwnPendingEdits(pendingEdits);
  const cardCount = useRef(0);
  const known = useRef<KeyedProgram | null>(null);
  /** The program drawn last, which a field may still be sent against while a newer one is read. */
  const drawn = useRef<KeyedProgram | null>(null);
  const programOf = (text: string): KeyedProgram => {
    if (known.current?.projection.source === text) return known.current;
    if (drawn.current?.projection.source === text) return drawn.current;
    return known.current = keyProgram(known.current, text, () => `card${cardCount.current += 1}`);
  };
  const program = programOf(source);
  drawn.current = program;
  const now = useRef(source);
  now.current = source;
  const live = (): KeyedProgram => programOf(readSource?.() ?? now.current);
  const answers = useActionAnswers(source, error, onAction);
  const edit = editField ?? answers;
  const fields = usePropertyFields({
    pendingEdits: registry,
    readOnly,
    stored: (key) => findField(live(), key)?.stored ?? null,
    problem: (key, value) => {
      const field = findField(live(), key);
      // A comparison is wrong at almost every keystroke, so it is judged once it is left.
      if (field === null || field.card.type === "condition") return null;
      const result = applyVisualEventAction(live().projection, field.action(value));
      return result.ok ? null : result.reason;
    },
    send: async (key, value) => {
      const problem = await edit((text) => findField(programOf(text), key)?.action(value) ?? null);
      // Read the text this edit made before another edit follows, so the card is still known by its place.
      live();
      return problem;
    },
    noun: (key) => {
      const field = findField(live(), key);
      return field === null ? "A visual event" : `${field.label} of ${summary(field.card)} on line ${field.card.line}`;
    },
  });
  const { projection, keys } = program;
  const { regions } = projection;
  const placed = useMemo(() => placedVisualEvents(projection), [projection]);
  const dispatch = useDispatch(source, error, onAction);
  const form = useAddForm(regions);
  /** The card or block the palette's commands act on, and the placed command chosen on the screen layout. */
  const [selected, setSelected] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState<ReadonlySet<string>>(new Set());
  // The file can be chosen long after this was drawn.
  const latestFields = useRef(fields);
  latestFields.current = fields;
  const blockKey = (index: number): string | null => {
    const region = regions[index];
    return region === undefined ? null : region.type === "opaque" ? `opaque:${region.from}` : keys[index]!;
  };
  const cardKeyAt = (from: number): string => keys[regions.findIndex((region) => region.from === from)]!;
  const active = placed.find((item) => cardKeyAt(item.from) === chosen) ?? placed[0];
  // Entering a card never moves the screen layout's choice: that would remove its X and Y boxes before the focus has left
  // them, and the number being typed would be held out of sight.
  const choosePlaced = (item: PlacedVisualEvent): void => {
    const key = cardKeyAt(item.from);
    setSelected(key);
    setChosen(key);
  };
  const canSwap = (card: EditableVisualEvent, index: number): true | string => {
    const neighbour = regions[index];
    return neighbour === undefined || neighbour.type === "opaque"
      ? "Only neighbouring supported commands can swap; code the builder does not edit stays where it is."
      : visualEventSwapAvailability(card, neighbour);
  };
  const fileFor = (name: string, field: VisualEventField): NonNullable<VisualEventCommandContext["card"]>["file"] => {
    const asset = field.asset;
    if (field.type !== "asset" || asset === undefined || pickAsset === undefined) return null;
    const mark = (on: boolean): void => setPicking((before) => {
      const next = new Set(before);
      if (on) next.add(name); else next.delete(name);
      return next;
    });
    return {
      picking: picking.has(name),
      choose: () => {
        mark(true);
        void pickAsset({ kind: asset.kind, extensions: asset.extensions, field: field.label.toLowerCase() })
          .then((outcome) => { if (outcome.chosen) latestFields.current.choose(name, outcome.reference); })
          .finally(() => mark(false));
      },
    };
  };
  /** The commands' state for one region; -1 when no card or block is selected. */
  const contextAt = (index: number): VisualEventCommandContext => {
    const region = regions[index];
    const template = region?.type === "event" ? TEMPLATES.get(region.templateId)! : null;
    const fileField = template?.fields.findIndex((field) => field.type === "asset") ?? -1;
    return {
      readOnly,
      shown,
      card: region === undefined || region.type === "opaque" ? null : {
        canMoveUp: canSwap(region, index - 1),
        canMoveDown: canSwap(region, index + 1),
        move: (direction) => dispatch({ type: "reorder", from: region.from, direction }),
        remove: () => dispatch({ type: "delete", from: region.from }),
        file: fileField === -1 ? null : fileFor(fieldKey(keys[index]!, fileField), template!.fields[fileField]!),
      },
      openSource: region?.type === "opaque" ? () => dispatch({ type: "open", from: region.from }) : null,
      addCommand: () => dispatch({ type: "add-template", templateId: form.templateId, ...form.target }),
      addMessage: () => dispatch({ type: "add", message: "Welcome to the village.", ...form.target }),
      nudge: active === undefined ? null : (dx, dy) => dispatch({ type: "nudge", from: active.from, dx, dy }),
    };
  };
  const commands = useEditorCommands(VISUAL_EVENT_COMMAND_SET, contextAt(regions.findIndex((_, index) => blockKey(index) === selected)));
  return (
    <CommandScope commands={commands} as="section" class="tkr-visual-events" aria-label="Visual events">
      <h3>Visual events</h3>
      <AddCommand form={form} readOnly={readOnly} />
      {error === null ? null : <p role="alert">{error}</p>}
      <div {...fields.events}>
        {regions.map((region, index) => {
          const key = blockKey(index)!;
          const selection = { selected: selected === key, select: () => setSelected(key) };
          const context = contextAt(index);
          if (region.type === "opaque") return <OpaqueBlock key={key} region={region} context={context} selection={selection} />;
          const common = { cardKey: key, fields, readOnly, context, selection };
          if (region.type === "show-message") return <MessageCard key={key} {...common} card={region} source={source} />;
          if (region.type === "condition") return <ConditionCardView key={key} {...common} card={region} />;
          return <EventCardView key={key} {...common} card={region} template={TEMPLATES.get(region.templateId)!} fileFor={fileFor} />;
        })}
        {active === undefined ? null : <LayoutCanvas placed={placed} active={active} onSelect={choosePlaced} cardKeyAt={cardKeyAt}
          fields={fields} readOnly={readOnly} dispatch={dispatch} resetKey={source} />}
      </div>
    </CommandScope>
  );
}
