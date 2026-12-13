/**
 * Action scripts: a small JSON format for describing input bursts.
 *
 * The format is compatible with the `{ "steps": [...] }` payloads used by
 * Codex's former `develop-web-game` skill, and extends it so that any
 * keyboard key can be pressed (not only arrows, Enter, Space, A and B).
 *
 * This module has no runtime dependencies and works in Node and browsers.
 */

/** One input burst: hold `buttons` down for `frames` frames, then release. */
export interface ActionStep {
  /**
   * Buttons to hold for the whole step. Accepts:
   * - mouse buttons: `left_mouse_button`, `right_mouse_button`, `middle_mouse_button`
   * - friendly names: `up`, `down`, `left`, `right` (arrow keys), `space`, `enter`,
   *   `escape`/`esc`, `tab`, `shift`, `ctrl`/`control`, `alt`, `meta`, `backspace`
   * - single characters: `w` → `KeyW`, `7` → `Digit7`
   * - any Playwright key name: `KeyW`, `ShiftLeft`, `F1`
   * For a chord such as Ctrl+Z, list both keys in the same step.
   * An empty list means "press nothing" (a pause).
   */
  buttons?: string[];
  /** How many frames (of `frameMs`, default 1000/60) to hold the buttons. Default 1. */
  frames?: number;
  /** Mouse x, in CSS pixels relative to the game canvas. Defaults to the canvas centre. */
  mouse_x?: number;
  /** Mouse y, in CSS pixels relative to the game canvas. Defaults to the canvas centre. */
  mouse_y?: number;
}

/** A full action script. A bare array of steps is also accepted wherever a script is. */
export interface ActionScript {
  steps: ActionStep[];
}

/** A step after validation and defaulting. */
export interface NormalizedStep {
  buttons: string[];
  frames: number;
  mouse_x?: number;
  mouse_y?: number;
}

export type MouseButton = "left" | "right" | "middle";

export type ResolvedInput =
  | { kind: "key"; key: string }
  | { kind: "mouse"; button: MouseButton };

/** Thrown when an action script is malformed. `path` points at the bad value. */
export class ActionScriptError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "ActionScriptError";
    this.path = path;
  }
}

const MOUSE_BUTTONS: Record<string, MouseButton> = {
  left_mouse_button: "left",
  right_mouse_button: "right",
  middle_mouse_button: "middle",
};

/**
 * Friendly names. `up`/`down`/`left`/`right`/`enter`/`space` match the
 * original develop-web-game client, so existing scripts keep working.
 */
export const BUTTON_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  enter: "Enter",
  return: "Enter",
  space: "Space",
  escape: "Escape",
  esc: "Escape",
  tab: "Tab",
  shift: "Shift",
  ctrl: "Control",
  control: "Control",
  alt: "Alt",
  meta: "Meta",
  backspace: "Backspace",
  delete: "Delete",
});

/** Turn a button name from an action script into a concrete key or mouse button. */
export function resolveButton(name: string): ResolvedInput {
  if (typeof name !== "string" || name.trim() === "") {
    throw new ActionScriptError("button", `expected a non-empty string, got ${JSON.stringify(name)}`);
  }
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();

  const mouse = MOUSE_BUTTONS[lower];
  if (mouse) return { kind: "mouse", button: mouse };

  const alias = BUTTON_ALIASES[lower];
  if (alias) return { kind: "key", key: alias };

  if (trimmed.length === 1) {
    if (/^[a-z]$/i.test(trimmed)) return { kind: "key", key: `Key${trimmed.toUpperCase()}` };
    if (/^[0-9]$/.test(trimmed)) return { kind: "key", key: `Digit${trimmed}` };
  }

  // Anything else is passed straight to Playwright (KeyW, ShiftLeft, F5, ...).
  return { kind: "key", key: trimmed };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate an action script and fill in defaults.
 * Accepts `{ steps: [...] }`, a bare array of steps, or a JSON string of either.
 */
export function parseActionScript(input: unknown): NormalizedStep[] {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (error) {
      throw new ActionScriptError("$", `invalid JSON (${(error as Error).message})`);
    }
  }

  let steps: unknown;
  if (Array.isArray(value)) {
    steps = value;
  } else if (isPlainObject(value) && Array.isArray(value.steps)) {
    steps = value.steps;
  } else {
    throw new ActionScriptError("$", 'expected { "steps": [...] } or an array of steps');
  }

  return (steps as unknown[]).map((raw, index) => {
    const path = `steps[${index}]`;
    if (!isPlainObject(raw)) {
      throw new ActionScriptError(path, "expected an object");
    }

    const buttons = raw.buttons ?? [];
    if (!Array.isArray(buttons)) {
      throw new ActionScriptError(`${path}.buttons`, "expected an array of strings");
    }
    buttons.forEach((button, buttonIndex) => {
      try {
        resolveButton(button as string);
      } catch {
        throw new ActionScriptError(
          `${path}.buttons[${buttonIndex}]`,
          `expected a non-empty string, got ${JSON.stringify(button)}`,
        );
      }
    });

    const frames = raw.frames ?? 1;
    if (typeof frames !== "number" || !Number.isInteger(frames) || frames < 1) {
      throw new ActionScriptError(`${path}.frames`, `expected a positive integer, got ${JSON.stringify(frames)}`);
    }

    const step: NormalizedStep = { buttons: [...new Set(buttons as string[])], frames };
    for (const axis of ["mouse_x", "mouse_y"] as const) {
      const coordinate = raw[axis];
      if (coordinate === undefined) continue;
      if (typeof coordinate !== "number" || !Number.isFinite(coordinate)) {
        throw new ActionScriptError(`${path}.${axis}`, `expected a finite number, got ${JSON.stringify(coordinate)}`);
      }
      step[axis] = coordinate;
    }
    return step;
  });
}
