/**
 * Node-side API for driving a harness-ready game with Playwright.
 * Requires `playwright` to be installed (it is an optional peer dependency).
 */
import type { Browser, ElementHandle, LaunchOptions, Page } from "playwright";
import {
  parseActionScript,
  resolveButton,
  type ActionScript,
  type ActionStep,
  type NormalizedStep,
} from "./actions.js";

export { startServer, stripAnsi } from "./server.js";
export type { RunningServer, StartServerOptions } from "./server.js";
export { parseActionScript, resolveButton } from "./actions.js";
export type { ActionScript, ActionStep, NormalizedStep } from "./actions.js";

/** A console error or uncaught exception seen in the page. */
export interface PageProblem {
  type: "console.error" | "pageerror";
  text: string;
}

export interface ConnectOptions {
  /**
   * Console errors and exceptions to ignore, matched against their text.
   * Strings match as substrings. For example `[/favicon\.ico/]`.
   */
  ignoreProblems?: Array<string | RegExp>;
  /** CSS selector for the game canvas. Default: the largest `<canvas>` on the page. */
  canvasSelector?: string;
  /** Length of one frame in action scripts, in milliseconds. Default `1000 / 60`. */
  frameMs?: number;
}

export interface WaitForStateOptions {
  /** Give up after this many milliseconds of real time. Default 5000. */
  timeoutMs?: number;
  /** Real-time delay between checks, in milliseconds. Default 50. */
  intervalMs?: number;
  /**
   * Advance the game by this many milliseconds between checks. Use it to wait
   * for something to happen in game time, deterministically.
   */
  advanceMs?: number;
}

/** State recorded after one step of an action script. */
export interface TraceEntry<T = unknown> {
  /** Index of the step in the script. */
  step: number;
  /** The step as it was played (after defaults were filled in). */
  input: NormalizedStep;
  /** Total frames played so far in this script, including this step. */
  frame: number;
  /** Parsed state after the step, or the raw text if it was not JSON. */
  state: T | string;
}

export interface RunActionsOptions {
  /** Called after every step with that step's trace entry. */
  onStep?: (entry: TraceEntry) => void | Promise<void>;
}

export interface GameHarness {
  readonly page: Page;
  /** Wait until the page exposes `window.render_game_to_text`. */
  waitForHooks(options?: { timeoutMs?: number }): Promise<void>;
  /** True when the page exposes `window.advanceTime`, so stepping is deterministic. */
  hasAdvanceTime(): Promise<boolean>;
  /** The raw string returned by `render_game_to_text()`. */
  readStateText(): Promise<string>;
  /** `render_game_to_text()` parsed as JSON. */
  readState<T = unknown>(): Promise<T>;
  /**
   * Advance the game by `ms` milliseconds using `advanceTime`. If the game has
   * no `advanceTime`, waits `ms` of real time instead.
   */
  advance(ms: number): Promise<void>;
  /** Advance by `count` frames of `frameMs`. */
  advanceFrames(count: number): Promise<void>;
  /**
   * Poll the state until `predicate` returns true and return that state.
   * Throws with the last state seen if it times out.
   */
  waitForState<T = unknown>(predicate: (state: T) => boolean, options?: WaitForStateOptions): Promise<T>;
  /** Play an action script (a `{ steps }` object, an array of steps, or JSON text). */
  runActions(script: ActionScript | ActionStep[] | string, options?: RunActionsOptions): Promise<void>;
  /**
   * Play an action script and return the state after every step. Use it to
   * see where a run went wrong, not only how it ended.
   */
  traceActions<T = unknown>(script: ActionScript | ActionStep[] | string): Promise<TraceEntry<T>[]>;
  /**
   * Release pointer lock. Games with mouse-look capture every click while the
   * pointer is locked, which makes HTML buttons over the canvas unclickable.
   */
  releasePointerLock(): Promise<void>;
  /** The game canvas (see `canvasSelector`), or null if there is none. */
  canvas(): Promise<ElementHandle<HTMLCanvasElement> | null>;
  /** Screenshot of the canvas, or of the page when there is no canvas. */
  screenshot(path?: string): Promise<Buffer>;
  /** Every console error and uncaught exception seen so far. */
  problems(): PageProblem[];
  /** Problems seen since the last call to `takeProblems()`, then forget them. */
  takeProblems(): PageProblem[];
  /** Throw an error listing every problem seen so far, if there are any. */
  expectNoProblems(): void;
}

const DEFAULT_FRAME_MS = 1000 / 60;

/**
 * Attach a harness to a page. Call it before `page.goto()` so that errors
 * during page load are captured, then `await game.waitForHooks()`.
 */
export function connectGame(page: Page, options: ConnectOptions = {}): GameHarness {
  const frameMs = options.frameMs ?? DEFAULT_FRAME_MS;
  const all: PageProblem[] = [];
  let unread: PageProblem[] = [];
  let warnedNoAdvance = false;

  const ignored = options.ignoreProblems ?? [];
  const record = (problem: PageProblem) => {
    const skip = ignored.some((pattern) =>
      typeof pattern === "string" ? problem.text.includes(pattern) : pattern.test(problem.text),
    );
    if (skip) return;
    all.push(problem);
    unread.push(problem);
  };
  page.on("console", (message) => {
    if (message.type() === "error") record({ type: "console.error", text: message.text() });
  });
  page.on("pageerror", (error) => record({ type: "pageerror", text: String(error?.stack ?? error) }));

  const canvas = async () => {
    const handle = await page.evaluateHandle((selector) => {
      if (selector) return document.querySelector(selector);
      let best: HTMLCanvasElement | null = null;
      let bestArea = 0;
      for (const element of Array.from(document.querySelectorAll("canvas"))) {
        const rect = element.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area > bestArea) {
          best = element;
          bestArea = area;
        }
      }
      return best;
    }, options.canvasSelector ?? null);
    const element = handle.asElement();
    if (!element) {
      await handle.dispose();
      return null;
    }
    return element as ElementHandle<HTMLCanvasElement>;
  };

  const readStateText = async () => {
    const text = await page.evaluate(() => {
      const hook = (window as unknown as { render_game_to_text?: () => unknown }).render_game_to_text;
      return typeof hook === "function" ? hook() : undefined;
    });
    if (text === undefined) {
      throw new Error("readState: window.render_game_to_text is not defined on this page");
    }
    if (typeof text !== "string") {
      throw new Error(`readState: render_game_to_text() must return a string, got ${typeof text}`);
    }
    return text;
  };

  const readState = async <T>() => {
    const text = await readStateText();
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      throw new Error(
        `readState: render_game_to_text() did not return JSON (${(error as Error).message}). ` +
          `Use readStateText() for plain-text state. Got: ${text.slice(0, 200)}`,
      );
    }
  };

  const advance = async (ms: number) => {
    const stepped = await page.evaluate(async (duration) => {
      const hook = (window as unknown as { advanceTime?: (ms: number) => unknown }).advanceTime;
      if (typeof hook !== "function") return false;
      await hook(duration);
      return true;
    }, ms);
    if (!stepped) {
      if (!warnedNoAdvance) {
        warnedNoAdvance = true;
        process.emitWarning(
          "window.advanceTime is not defined, so the harness is waiting in real time. Results may vary between runs.",
          { code: "WEB_GAME_HARNESS_NO_ADVANCE_TIME" },
        );
      }
      await page.waitForTimeout(ms);
    }
  };

  const harness: GameHarness = {
    page,
    async waitForHooks({ timeoutMs = 30_000 } = {}) {
      await page.waitForFunction(
        () => typeof (window as unknown as { render_game_to_text?: unknown }).render_game_to_text === "function",
        null,
        { timeout: timeoutMs },
      );
    },
    hasAdvanceTime: () =>
      page.evaluate(() => typeof (window as unknown as { advanceTime?: unknown }).advanceTime === "function"),
    readStateText,
    readState,
    advance,
    async advanceFrames(count: number) {
      await advance(count * frameMs);
    },
    async waitForState<T>(predicate: (state: T) => boolean, waitOptions: WaitForStateOptions = {}) {
      const { timeoutMs = 5000, intervalMs = 50, advanceMs } = waitOptions;
      const deadline = Date.now() + timeoutMs;
      let last: T | undefined;
      for (;;) {
        last = await readState<T>();
        if (predicate(last)) return last;
        if (Date.now() >= deadline) {
          throw new Error(
            `waitForState: condition not met within ${timeoutMs} ms. Last state: ${JSON.stringify(last).slice(0, 500)}`,
          );
        }
        if (advanceMs !== undefined) await advance(advanceMs);
        else await page.waitForTimeout(intervalMs);
      }
    },
    async runActions(script, runOptions = {}) {
      const steps = parseActionScript(script);
      let framesPlayed = 0;
      for (const [index, step] of steps.entries()) {
        const inputs = step.buttons.map(resolveButton);
        const hasMouse = inputs.some((input) => input.kind === "mouse");
        let box: { x: number; y: number; width: number; height: number } | null = null;
        if (hasMouse || step.mouse_x !== undefined || step.mouse_y !== undefined) {
          const element = await canvas();
          box = element ? await element.boundingBox() : null;
          await element?.dispose();
          if (!box) {
            const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
            box = { x: 0, y: 0, ...viewport };
          }
          const x = box.x + (step.mouse_x ?? box.width / 2);
          const y = box.y + (step.mouse_y ?? box.height / 2);
          await page.mouse.move(x, y);
        }

        for (const input of inputs) {
          if (input.kind === "mouse") await page.mouse.down({ button: input.button });
          else await page.keyboard.down(input.key);
        }
        try {
          for (let frame = 0; frame < step.frames; frame += 1) await advance(frameMs);
        } finally {
          for (const input of [...inputs].reverse()) {
            if (input.kind === "mouse") await page.mouse.up({ button: input.button });
            else await page.keyboard.up(input.key);
          }
        }
        framesPlayed += step.frames;
        if (runOptions.onStep) {
          const text = await readStateText();
          let state: unknown = text;
          try {
            state = JSON.parse(text);
          } catch {
            // Keep plain-text state as it is.
          }
          await runOptions.onStep({ step: index, input: step, frame: framesPlayed, state });
        }
      }
    },
    async traceActions<T>(script: ActionScript | ActionStep[] | string) {
      const entries: TraceEntry<T>[] = [];
      await harness.runActions(script, { onStep: (entry) => void entries.push(entry as TraceEntry<T>) });
      return entries;
    },
    async releasePointerLock() {
      await page.evaluate(() => {
        if (document.pointerLockElement) document.exitPointerLock();
      });
      await page.waitForFunction(() => document.pointerLockElement === null, null, { timeout: 2000 });
    },
    canvas,
    async screenshot(path?: string) {
      const element = await canvas();
      if (element) {
        try {
          return await element.screenshot(path ? { path } : {});
        } finally {
          await element.dispose();
        }
      }
      return page.screenshot(path ? { path } : {});
    },
    problems: () => [...all],
    takeProblems() {
      const taken = unread;
      unread = [];
      return taken;
    },
    expectNoProblems() {
      if (all.length === 0) return;
      const list = all.map((problem) => `  ${problem.type}: ${problem.text.split("\n")[0]}`).join("\n");
      throw new Error(`The page reported ${all.length} problem(s):\n${list}`);
    },
  };
  return harness;
}

/** Flags that let headless Chromium render WebGL in software (CI, containers). */
export const SOFTWARE_WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

export interface LaunchBrowserOptions extends LaunchOptions {
  /**
   * Path to a Chromium binary. Defaults to the `CHROMIUM_PATH` environment
   * variable, then to the browser Playwright installed.
   */
  chromiumPath?: string;
}

/** Launch Chromium with software WebGL enabled, so canvas games render headlessly. */
export async function launchBrowser(options: LaunchBrowserOptions = {}): Promise<Browser> {
  const { chromiumPath = process.env.CHROMIUM_PATH, args = [], ...rest } = options;
  let playwright: typeof import("playwright");
  try {
    playwright = await import("playwright");
  } catch {
    throw new Error('web-game-harness: "playwright" is not installed. Run: npm install -D playwright');
  }
  return playwright.chromium.launch({
    headless: true,
    ...rest,
    ...(chromiumPath ? { executablePath: chromiumPath } : {}),
    args: [...SOFTWARE_WEBGL_ARGS, ...args],
  });
}

export interface OpenGameOptions<State = unknown> extends ConnectOptions {
  /** Time allowed for the page to expose its hooks, and then to become ready. Default 30000. */
  timeoutMs?: number;
  /**
   * Wait until this returns true before handing the game over. Games often
   * expose their hooks while assets are still loading and ignore input until
   * they finish, for example `ready: (s) => s.ready === true`. Waits in real
   * time, because loading is not driven by `advanceTime`.
   */
  ready?: (state: State) => boolean;
}

/** Connect a harness, open `url`, wait for the game's hooks and, optionally, until it is ready. */
export async function openGame<State = unknown>(
  page: Page,
  url: string,
  options: OpenGameOptions<State> = {},
): Promise<GameHarness> {
  const game = connectGame(page, options);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const timeoutMs = options.timeoutMs ?? 30_000;
  await game.waitForHooks({ timeoutMs });
  if (options.ready) await game.waitForState(options.ready, { timeoutMs, intervalMs: 50 });
  return game;
}

/**
 * Read a dotted path such as `"player.grounded"` or `"enemies.0.hp"` from a
 * state object. Returns `undefined` when any part is missing.
 */
export function getStatePath(state: unknown, path: string): unknown {
  let current: unknown = state;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}
