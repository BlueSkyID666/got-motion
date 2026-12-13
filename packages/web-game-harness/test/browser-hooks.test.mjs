import { test } from "node:test";
import assert from "node:assert/strict";
import { createFixedStepLoop, installGameHooks } from "../dist/index.js";

function manualScheduler() {
  let callback = null;
  let time = 0;
  return {
    requestFrame: (cb) => {
      callback = cb;
      return 1;
    },
    cancelFrame: () => {
      callback = null;
    },
    now: () => time,
    tick(ms) {
      time += ms;
      const cb = callback;
      callback = null;
      cb?.(time);
    },
  };
}

test("installGameHooks exposes JSON state and advanceTime, and uninstalls cleanly", () => {
  const target = {};
  let advanced = 0;
  const uninstall = installGameHooks({ target, getState: () => ({ score: 3 }), advance: (ms) => (advanced += ms) });
  assert.equal(target.render_game_to_text(), '{"score":3}');
  target.advanceTime(50);
  assert.equal(advanced, 50);
  assert.throws(() => target.advanceTime(-1), RangeError);
  uninstall();
  assert.equal("render_game_to_text" in target, false);
  assert.equal("advanceTime" in target, false);
});

test("installGameHooks passes string state through unchanged", () => {
  const target = {};
  installGameHooks({ target, getState: () => "plain text", advance: () => {} });
  assert.equal(target.render_game_to_text(), "plain text");
});

test("uninstall leaves hooks alone if someone else replaced them", () => {
  const target = {};
  const uninstall = installGameHooks({ target, getState: () => 1, advance: () => {} });
  const replacement = () => "{}";
  target.render_game_to_text = replacement;
  uninstall();
  assert.equal(target.render_game_to_text, replacement);
});

test("installGameHooks requires advance or loop", () => {
  assert.throws(() => installGameHooks({ target: {}, getState: () => ({}) }), TypeError);
});

test("advance() runs whole fixed steps, at least one, and renders once", () => {
  let updates = 0;
  let renders = 0;
  const loop = createFixedStepLoop({ update: () => updates++, render: () => renders++, stepMs: 10, ...manualScheduler() });
  loop.advance(100);
  assert.equal(updates, 10);
  loop.advance(1);
  assert.equal(updates, 11);
  loop.advance(14);
  assert.equal(updates, 12);
  assert.equal(renders, 3);
  assert.equal(loop.steps, 12);
  assert.equal(loop.elapsedMs, 120);
});

test("real-time frames use the same fixed step and pause updates in manual mode", () => {
  const scheduler = manualScheduler();
  const seen = [];
  const loop = createFixedStepLoop({ update: (dt) => seen.push(dt), stepMs: 10, ...scheduler });
  loop.start();
  scheduler.tick(25);
  assert.deepEqual(seen, [0.01, 0.01]);
  scheduler.tick(5);
  assert.equal(seen.length, 3);

  loop.advance(10);
  assert.equal(loop.manual, true);
  const afterManual = seen.length;
  scheduler.tick(100);
  assert.equal(seen.length, afterManual, "real-time frames must not update while a test is driving");

  loop.resume();
  scheduler.tick(30);
  assert.equal(seen.length, afterManual + 3);
  loop.stop();
});

test("long real-time gaps are capped by maxFrameMs", () => {
  const scheduler = manualScheduler();
  let updates = 0;
  const loop = createFixedStepLoop({ update: () => updates++, stepMs: 10, maxFrameMs: 50, ...scheduler });
  loop.start();
  scheduler.tick(10_000);
  assert.equal(updates, 5);
});

test("manual: true starts paused until advance() or resume()", () => {
  const scheduler = manualScheduler();
  let updates = 0;
  const loop = createFixedStepLoop({ update: () => updates++, stepMs: 10, manual: true, ...scheduler });
  loop.start();
  scheduler.tick(100);
  assert.equal(updates, 0);
  loop.advance(20);
  assert.equal(updates, 2);
  loop.resume();
  scheduler.tick(30);
  assert.equal(updates, 5);
});
