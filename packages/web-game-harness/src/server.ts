import { spawn, type ChildProcess } from "node:child_process";
import { stripAnsi } from "./ansi.js";

export { stripAnsi };

export interface StartServerOptions {
  /** Program to run, e.g. `"npx"`. With `shell: true`, a whole command line. */
  command: string;
  /** Arguments, e.g. `["vite", "preview", "--port", "4173"]`. */
  args?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Run the command through the system shell. Default `false`. */
  shell?: boolean;
  /**
   * URL to poll until it answers. When set, the server counts as ready as soon
   * as this URL responds, whatever it prints.
   */
  url?: string;
  /**
   * Pattern to look for in the server's output (with colour codes removed).
   * When neither `url` nor `readyPattern` is set, the first `http(s)://` URL the
   * server prints is used as both the ready signal and `server.url`.
   */
  readyPattern?: RegExp | string;
  /** Give up after this many milliseconds. Default 30000. */
  timeoutMs?: number;
}

export interface RunningServer {
  /** The URL passed in, or the first URL the server printed. */
  readonly url: string | undefined;
  /** Everything the server has printed so far, with colour codes removed. */
  output(): string;
  /** Stop the server and any processes it started (SIGTERM, then SIGKILL after 3 seconds). */
  stop(): Promise<void>;
}

const URL_PATTERN = /https?:\/\/[^\s'"<>]+/;

async function urlResponds(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2000) });
    await response.body?.cancel();
    return response.status < 500;
  } catch {
    return false;
  }
}

const isWindows = process.platform === "win32";

function signalTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    if (isWindows) {
      // /T stops the whole tree (shell, npx, the server itself).
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      // The server runs in its own process group (detached), so a negative pid
      // reaches grandchildren too, e.g. sh -> npx -> vite.
      process.kill(-child.pid, signal);
    }
  } catch {
    // Already gone.
  }
}

function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    // The direct child is gone, but grandchildren may still be running.
    signalTree(child, "SIGTERM");
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const force = setTimeout(() => signalTree(child, "SIGKILL"), 3000);
    child.once("exit", () => {
      clearTimeout(force);
      // Make sure nothing in the group outlives the shell.
      signalTree(child, "SIGTERM");
      resolve();
    });
    signalTree(child, "SIGTERM");
  });
}

/**
 * Start a dev or preview server and wait until it is ready.
 *
 * ```ts
 * const server = await startServer({ command: "npx", args: ["vite", "preview", "--port", "4173"] });
 * // ... server.url is "http://localhost:4173/"
 * await server.stop();
 * ```
 */
export function startServer(options: StartServerOptions): Promise<RunningServer> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pattern =
    typeof options.readyPattern === "string" ? new RegExp(options.readyPattern) : options.readyPattern;

  const child = spawn(options.command, options.args ?? [], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    shell: options.shell ?? false,
    stdio: ["ignore", "pipe", "pipe"],
    // Own process group on POSIX, so stop() can end the whole tree.
    detached: !isWindows,
  });

  let output = "";
  let detectedUrl: string | undefined = options.url;

  const server: RunningServer = {
    get url() {
      return detectedUrl;
    },
    output: () => output,
    stop: () => stopProcess(child),
  };

  return new Promise<RunningServer>((resolve, reject) => {
    let settled = false;
    let poller: ReturnType<typeof setInterval> | undefined;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (poller) clearInterval(poller);
      if (error) {
        void stopProcess(child).then(() => reject(error));
      } else {
        resolve(server);
      }
    };

    const describe = () => (output.trim() ? `\nServer output:\n${output.trim()}` : "\n(The server printed nothing.)");

    const timer = setTimeout(() => {
      finish(new Error(`startServer: not ready after ${timeoutMs} ms.${describe()}`));
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      output += stripAnsi(chunk.toString());
      if (settled) return;
      if (pattern) {
        if (pattern.test(output)) finish();
        return;
      }
      if (!options.url) {
        const match = URL_PATTERN.exec(output);
        if (match) {
          detectedUrl = match[0].replace(/[.,;)]+$/, "");
          finish();
        }
      }
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);

    child.once("error", (error) => finish(new Error(`startServer: could not run "${options.command}": ${error.message}`)));
    child.once("exit", (code, signal) => {
      finish(new Error(`startServer: server exited early (${signal ?? `code ${code}`}).${describe()}`));
    });

    if (options.url) {
      const url = options.url;
      let checking = false;
      poller = setInterval(async () => {
        if (checking || settled) return;
        checking = true;
        if (await urlResponds(url)) finish();
        checking = false;
      }, 200);
    }
  });
}
