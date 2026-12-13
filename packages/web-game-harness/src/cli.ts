#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseActionScript, type NormalizedStep } from "./actions.js";
import { parseCliArgs, UsageError, USAGE, type CliOptions } from "./cli-args.js";
import { connectGame, getStatePath, launchBrowser, type PageProblem } from "./playwright.js";
import { startServer, type RunningServer } from "./server.js";

interface PassSummary {
  pass: number;
  screenshot: string;
  state: string | null;
  trace: string | null;
  problems: PageProblem[];
}

async function loadSteps(options: CliOptions): Promise<NormalizedStep[]> {
  if (options.actionsFile) return parseActionScript(await readFile(options.actionsFile, "utf8"));
  if (options.actionsJson) return parseActionScript(options.actionsJson);
  const click = options.click!;
  return parseActionScript([{ buttons: ["left_mouse_button"], frames: 2, mouse_x: click.x, mouse_y: click.y }]);
}

async function run(options: CliOptions): Promise<number> {
  const steps = await loadSteps(options);
  await mkdir(options.screenshotDir, { recursive: true });

  let server: RunningServer | undefined;
  if (options.serve) {
    console.log(`Starting: ${options.serve}`);
    server = await startServer({ command: options.serve, shell: true, url: options.url });
  }

  const browser = await launchBrowser({
    headless: options.headless,
    ...(options.chromiumPath ? { chromiumPath: options.chromiumPath } : {}),
  });
  const passes: PassSummary[] = [];
  try {
    const page = await browser.newPage({ viewport: options.viewport });
    const game = connectGame(page, { ignoreProblems: options.ignoreErrors });
    await page.goto(options.url, { waitUntil: "domcontentloaded" });
    const hasHooks = await game
      .waitForHooks({ timeoutMs: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (!hasHooks) console.warn("Warning: window.render_game_to_text was not found; state will not be saved.");
    const deterministic = await game.hasAdvanceTime();
    if (!deterministic) console.warn("Warning: window.advanceTime was not found; frames will run in real time.");

    if (options.waitFor) {
      if (!hasHooks) throw new Error("--wait-for needs window.render_game_to_text");
      const { path: statePath, value, source } = options.waitFor;
      const expected = JSON.stringify(value);
      await game
        .waitForState((state) => JSON.stringify(getStatePath(state, statePath)) === expected, { timeoutMs: 30_000 })
        .catch((error: Error) => {
          throw new Error(`--wait-for ${source}: ${error.message}`);
        });
    }

    if (options.clickSelector) {
      await page.click(options.clickSelector, { timeout: 5000 });
      await page.waitForTimeout(250);
    }

    for (let pass = 0; pass < options.iterations; pass += 1) {
      let trace: string | null = null;
      if (options.trace && hasHooks) {
        const entries = await game.traceActions(steps);
        trace = path.join(options.screenshotDir, `trace-${pass}.json`);
        await writeFile(trace, JSON.stringify(entries, null, 2));
      } else {
        await game.runActions(steps);
      }
      if (options.pauseMs > 0) await page.waitForTimeout(options.pauseMs);

      const screenshot = path.join(options.screenshotDir, `shot-${pass}.png`);
      await game.screenshot(screenshot);

      let state: string | null = null;
      if (hasHooks) {
        const text = await game.readStateText();
        state = path.join(options.screenshotDir, `state-${pass}.json`);
        await writeFile(state, text);
      }

      const problems = game.takeProblems();
      passes.push({ pass, screenshot, state, trace, problems });
      console.log(`Pass ${pass + 1}/${options.iterations}: ${screenshot}${state ? `, ${state}` : ""}${trace ? `, ${trace}` : ""}`);

      if (problems.length > 0) {
        const errorsFile = path.join(options.screenshotDir, `errors-${pass}.json`);
        await writeFile(errorsFile, JSON.stringify(problems, null, 2));
        console.error(`The page logged ${problems.length} error(s); see ${errorsFile}. Stopping.`);
        problems.forEach((problem) => console.error(`  ${problem.type}: ${problem.text.split("\n")[0]}`));
        break;
      }
    }

    const summary = {
      url: options.url,
      deterministic,
      steps: steps.length,
      passes,
      errorCount: passes.reduce((total, pass) => total + pass.problems.length, 0),
    };
    await writeFile(path.join(options.screenshotDir, "summary.json"), JSON.stringify(summary, null, 2));
    return summary.errorCount > 0 && options.failOnError ? 2 : 0;
  } finally {
    await browser.close();
    await server?.stop();
  }
}

async function main(): Promise<void> {
  let options: CliOptions | null;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Error: ${error.message}\n\n${USAGE}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
  if (!options) {
    console.log(USAGE);
    return;
  }
  try {
    process.exitCode = await run(options);
  } catch (error) {
    console.error(`Error: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

void main();
