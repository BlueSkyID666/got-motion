export interface CliOptions {
  url: string;
  iterations: number;
  pauseMs: number;
  headless: boolean;
  screenshotDir: string;
  actionsFile?: string;
  actionsJson?: string;
  click?: { x: number; y: number };
  clickSelector?: string;
  chromiumPath?: string;
  viewport: { width: number; height: number };
  serve?: string;
  failOnError: boolean;
  waitFor?: StateCondition;
  /** Save the state after every step of every pass. */
  trace: boolean;
  /** Page errors whose text contains one of these are not counted. */
  ignoreErrors: string[];
}

/** `path=value` from --wait-for: wait until the state at `path` equals `value`. */
export interface StateCondition {
  path: string;
  value: unknown;
  /** The original text, for messages. */
  source: string;
}

/** Parse `ready=true`, `mode="title"`, or `level.id=neon` (unquoted text is a string). */
export function parseStateCondition(text: string): StateCondition {
  const index = text.indexOf("=");
  const path = index === -1 ? "" : text.slice(0, index).trim();
  if (!path || !/^[\w$]+(\.[\w$]+)*$/.test(path)) {
    throw new UsageError(`--wait-for must look like ready=true or player.mode="idle", got "${text}"`);
  }
  const raw = text.slice(index + 1).trim();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = raw;
  }
  return { path, value, source: text };
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export const USAGE = `Usage: web-game-harness --url <url> (--actions-file <file> | --actions-json <json> | --click <x,y>) [options]

Plays an action script against a browser game several times. After each pass it
saves a screenshot, the game's render_game_to_text() state, and any console errors.

Actions (one is required):
  --actions-file <file>     JSON file: { "steps": [{ "buttons": ["d"], "frames": 30 }] }
  --actions-json <json>     The same, inline
  --click <x,y>             Click the canvas at x,y (CSS pixels from its top-left)

Options:
  --url <url>               Page to open (required)
  --serve <command>         Start this command first and wait for --url to answer
  --wait-for <path=value>   Before starting, wait until the state matches,
                            e.g. ready=true (for games that load assets first)
  --click-selector <css>    Click this element once before the first pass
  --iterations <n>          Number of passes (default 3)
  --pause-ms <ms>           Real-time pause after each pass (default 250)
  --screenshot-dir <dir>    Output folder (default output/web-game)
  --viewport <WxH>          Browser size (default 1280x720)
  --headless <true|false>   Run without a window (default true)
  --chromium-path <path>    Chromium binary (default: $CHROMIUM_PATH, then Playwright's)
  --trace                   Also save the state after every step (trace-<pass>.json)
  --ignore-error <text>     Ignore page errors containing this text (repeatable)
  --no-fail-on-error        Exit 0 even when the page logged errors
  -h, --help                Show this help

Exit codes: 0 success, 1 bad usage or crash, 2 the page logged errors.`;

function requireValue(flag: string, value: string | undefined): string {
  if (value === undefined || value.startsWith("--")) throw new UsageError(`${flag} needs a value`);
  return value;
}

function parseInteger(flag: string, value: string, min: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) throw new UsageError(`${flag} must be an integer >= ${min}, got "${value}"`);
  return parsed;
}

function parseBoolean(flag: string, value: string): boolean {
  if (["1", "true", "yes"].includes(value)) return true;
  if (["0", "false", "no"].includes(value)) return false;
  throw new UsageError(`${flag} must be true or false, got "${value}"`);
}

/** Parse CLI arguments (without the leading `node script` entries). Returns null for --help. */
export function parseCliArgs(argv: string[]): CliOptions | null {
  const options: Partial<CliOptions> & Pick<CliOptions, "iterations" | "pauseMs" | "headless" | "screenshotDir" | "viewport" | "failOnError" | "trace" | "ignoreErrors"> = {
    iterations: 3,
    pauseMs: 250,
    headless: true,
    screenshotDir: "output/web-game",
    viewport: { width: 1280, height: 720 },
    failOnError: true,
    trace: false,
    ignoreErrors: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]!;
    const next = () => requireValue(flag, argv[++i]);
    switch (flag) {
      case "-h":
      case "--help":
        return null;
      case "--url":
        options.url = next();
        break;
      case "--iterations":
        options.iterations = parseInteger(flag, next(), 1);
        break;
      case "--pause-ms":
        options.pauseMs = parseInteger(flag, next(), 0);
        break;
      case "--headless":
        options.headless = parseBoolean(flag, next());
        break;
      case "--screenshot-dir":
        options.screenshotDir = next();
        break;
      case "--actions-file":
        options.actionsFile = next();
        break;
      case "--actions-json":
        options.actionsJson = next();
        break;
      case "--click": {
        const value = next();
        const parts = value.split(",").map((part) => Number(part.trim()));
        if (parts.length !== 2 || !parts.every(Number.isFinite)) {
          throw new UsageError(`--click must look like 120,80, got "${value}"`);
        }
        options.click = { x: parts[0]!, y: parts[1]! };
        break;
      }
      case "--click-selector":
        options.clickSelector = next();
        break;
      case "--chromium-path":
        options.chromiumPath = next();
        break;
      case "--viewport": {
        const value = next();
        const match = /^(\d+)x(\d+)$/.exec(value);
        if (!match) throw new UsageError(`--viewport must look like 1280x720, got "${value}"`);
        options.viewport = { width: Number(match[1]), height: Number(match[2]) };
        break;
      }
      case "--serve":
        options.serve = next();
        break;
      case "--wait-for":
        options.waitFor = parseStateCondition(next());
        break;
      case "--trace":
        options.trace = true;
        break;
      case "--ignore-error":
        options.ignoreErrors.push(next());
        break;
      case "--no-fail-on-error":
        options.failOnError = false;
        break;
      default:
        throw new UsageError(`Unknown option "${flag}"`);
    }
  }

  if (!options.url) throw new UsageError("--url is required");
  const actionSources = [options.actionsFile, options.actionsJson, options.click].filter((v) => v !== undefined);
  if (actionSources.length === 0) throw new UsageError("Pass one of --actions-file, --actions-json or --click");
  if (actionSources.length > 1) throw new UsageError("Pass only one of --actions-file, --actions-json or --click");
  return options as CliOptions;
}
