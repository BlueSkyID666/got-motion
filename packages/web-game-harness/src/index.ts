/**
 * Browser-side helpers. Install these in your game so tests and AI agents can
 * read its state as text and advance it deterministically.
 *
 * The hooks follow the `window.render_game_to_text()` / `window.advanceTime(ms)`
 * convention, so any tool that understands that convention can drive the game.
 */

export { parseActionScript, resolveButton, BUTTON_ALIASES, ActionScriptError } from "./actions.js";
export type { ActionScript, ActionStep, NormalizedStep, ResolvedInput, MouseButton } from "./actions.js";

/** The globals a harness-ready game exposes on `window`. */
export interface GameTestHooks {
  /** Return a concise JSON string describing what is on screen. */
  render_game_to_text: () => string;
  /** Advance the game by `ms` milliseconds of simulated time, then render. */
  advanceTime: (ms: number) => void | Promise<void>;
}

/** Default fixed step: 60 updates per second. */
export const DEFAULT_STEP_MS = 1000 / 60;

export interface InstallGameHooksOptions<State> {
  /**
   * Return the current game state. Objects are serialised with `JSON.stringify`;
   * strings are returned unchanged. Keep it small and focused on what a player
   * can see and act on, and say which way the axes point.
   */
  getState: () => State | string;
  /**
   * Advance the simulation by `ms` milliseconds. Use this, or pass a
   * `createFixedStepLoop()` loop as `loop`, so that real-time frames and test
   * stepping run exactly the same update code.
   */
  advance?: (ms: number) => void | Promise<void>;
  /** A loop from `createFixedStepLoop()`. Its `advance` is used when `advance` is not given. */
  loop?: Pick<FixedStepLoop, "advance">;
  /** Where to install the hooks. Defaults to `window`. */
  target?: object;
}

/**
 * Install `render_game_to_text` and `advanceTime` on `window`.
 * Returns a function that removes them again (only if they are still ours).
 */
export function installGameHooks<State>(options: InstallGameHooksOptions<State>): () => void {
  const target = (options.target ?? globalThis) as Partial<GameTestHooks>;
  const advance = options.advance ?? options.loop?.advance;
  if (typeof options.getState !== "function") {
    throw new TypeError("installGameHooks: getState must be a function");
  }
  if (typeof advance !== "function") {
    throw new TypeError("installGameHooks: pass either advance(ms) or a loop from createFixedStepLoop()");
  }

  const renderText = () => {
    const state = options.getState();
    return typeof state === "string" ? state : JSON.stringify(state);
  };
  const advanceTime = (ms: number) => {
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) {
      throw new RangeError(`advanceTime: expected a non-negative number of milliseconds, got ${ms}`);
    }
    return advance(ms);
  };

  target.render_game_to_text = renderText;
  target.advanceTime = advanceTime;

  return () => {
    if (target.render_game_to_text === renderText) delete target.render_game_to_text;
    if (target.advanceTime === advanceTime) delete target.advanceTime;
  };
}

export interface FixedStepLoopOptions {
  /** Advance the simulation by exactly one fixed step. */
  update: (stepSeconds: number) => void;
  /** Draw the current state. Called once per animation frame and after each `advance()`. */
  render?: () => void;
  /** Length of one fixed step in milliseconds. Default `1000 / 60`. */
  stepMs?: number;
  /**
   * Longest real-time gap to simulate in one animation frame, in milliseconds.
   * Stops the "spiral of death" after the tab was in the background. Default 250.
   */
  maxFrameMs?: number;
  /**
   * Start in manual mode: frames render, but nothing updates until `advance()`
   * or `resume()` is called. Useful under test (for example when the URL has
   * `?test`), so no real-time frames run before the harness takes control.
   */
  manual?: boolean;
  /** Override the frame scheduler (for tests or non-browser hosts). */
  requestFrame?: (callback: (time: number) => void) => number;
  cancelFrame?: (handle: number) => void;
  now?: () => number;
}

export interface FixedStepLoop {
  /** Start real-time play driven by `requestAnimationFrame`. */
  start(): void;
  /** Stop the animation-frame loop. */
  stop(): void;
  /**
   * Advance by `ms` of simulated time (rounded to whole steps, at least one),
   * then render. The first call switches the loop into manual mode: real-time
   * frames keep rendering but stop updating, so test runs are reproducible.
   */
  advance(ms: number): void;
  /** Leave manual mode and go back to real-time updates. */
  resume(): void;
  /** True once `advance()` has taken control and until `resume()` is called. */
  readonly manual: boolean;
  /** Total fixed steps simulated so far. */
  readonly steps: number;
  /** Total simulated time in milliseconds (`steps * stepMs`). */
  readonly elapsedMs: number;
}

/**
 * A fixed-timestep game loop whose real-time path and test path run the same
 * update code. Updates always use the same step size, so a given sequence of
 * inputs produces the same result whether a person plays or a test drives it.
 */
export function createFixedStepLoop(options: FixedStepLoopOptions): FixedStepLoop {
  const stepMs = options.stepMs ?? DEFAULT_STEP_MS;
  const maxFrameMs = options.maxFrameMs ?? 250;
  if (!(stepMs > 0)) throw new RangeError("createFixedStepLoop: stepMs must be positive");

  const requestFrame =
    options.requestFrame ?? ((callback: (time: number) => void) => globalThis.requestAnimationFrame(callback));
  const cancelFrame = options.cancelFrame ?? ((handle: number) => globalThis.cancelAnimationFrame(handle));
  const now = options.now ?? (() => globalThis.performance.now());
  const stepSeconds = stepMs / 1000;

  let handle: number | null = null;
  let lastTime = 0;
  let accumulator = 0;
  let manual = options.manual ?? false;
  let steps = 0;

  const runStep = () => {
    options.update(stepSeconds);
    steps += 1;
  };

  const frame = (time: number) => {
    handle = requestFrame(frame);
    const delta = Math.min(Math.max(time - lastTime, 0), maxFrameMs);
    lastTime = time;
    if (!manual) {
      accumulator += delta;
      while (accumulator >= stepMs) {
        runStep();
        accumulator -= stepMs;
      }
    }
    options.render?.();
  };

  return {
    start() {
      if (handle !== null) return;
      lastTime = now();
      accumulator = 0;
      handle = requestFrame(frame);
    },
    stop() {
      if (handle === null) return;
      cancelFrame(handle);
      handle = null;
    },
    advance(ms: number) {
      manual = true;
      const count = Math.max(1, Math.round(ms / stepMs));
      for (let i = 0; i < count; i += 1) runStep();
      options.render?.();
    },
    resume() {
      manual = false;
      accumulator = 0;
      lastTime = now();
    },
    get manual() {
      return manual;
    },
    get steps() {
      return steps;
    },
    get elapsedMs() {
      return steps * stepMs;
    },
  };
}
