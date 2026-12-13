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
  --click-selector <css>    Click this element once before the first pass
  --iterations <n>          Number of passes (default 3)
  --pause-ms <ms>           Real-time pause after each pass (default 250)
  --screenshot-dir <dir>    Output folder (default output/web-game)
  --viewport <WxH>          Browser size (default 1280x720)
  --headless <true|false>   Run without a window (default true)
  --chromium-path <path>    Chromium binary (default: $CHROMIUM_PATH, then Playwright's)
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
  const options: Partial<CliOptions> & Pick<CliOptions, "iterations" | "pauseMs" | "headless" | "screenshotDir" | "viewport" | "failOnError"> = {
    iterations: 3,
    pauseMs: 250,
    headless: true,
    screenshotDir: "output/web-game",
    viewport: { width: 1280, height: 720 },
    failOnError: true,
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
