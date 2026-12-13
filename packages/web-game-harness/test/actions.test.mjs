import { test } from "node:test";
import assert from "node:assert/strict";
import { ActionScriptError, parseActionScript, resolveButton } from "../dist/actions.js";

test("legacy develop-web-game button names still resolve", () => {
  assert.deepEqual(resolveButton("up"), { kind: "key", key: "ArrowUp" });
  assert.deepEqual(resolveButton("left"), { kind: "key", key: "ArrowLeft" });
  assert.deepEqual(resolveButton("space"), { kind: "key", key: "Space" });
  assert.deepEqual(resolveButton("enter"), { kind: "key", key: "Enter" });
  assert.deepEqual(resolveButton("a"), { kind: "key", key: "KeyA" });
  assert.deepEqual(resolveButton("b"), { kind: "key", key: "KeyB" });
  assert.deepEqual(resolveButton("left_mouse_button"), { kind: "mouse", button: "left" });
  assert.deepEqual(resolveButton("right_mouse_button"), { kind: "mouse", button: "right" });
});

test("any letter, digit, or Playwright key name works", () => {
  assert.deepEqual(resolveButton("w"), { kind: "key", key: "KeyW" });
  assert.deepEqual(resolveButton("D"), { kind: "key", key: "KeyD" });
  assert.deepEqual(resolveButton("7"), { kind: "key", key: "Digit7" });
  assert.deepEqual(resolveButton("shift"), { kind: "key", key: "Shift" });
  assert.deepEqual(resolveButton("Esc"), { kind: "key", key: "Escape" });
  assert.deepEqual(resolveButton("ShiftLeft"), { kind: "key", key: "ShiftLeft" });
  assert.deepEqual(resolveButton("F5"), { kind: "key", key: "F5" });
  assert.deepEqual(resolveButton("middle_mouse_button"), { kind: "mouse", button: "middle" });
});

test("empty button names are rejected", () => {
  assert.throws(() => resolveButton(""), ActionScriptError);
  assert.throws(() => resolveButton("   "), ActionScriptError);
});

test("parses { steps } objects, bare arrays and JSON text, filling defaults", () => {
  const expected = [
    { buttons: ["right"], frames: 8 },
    { buttons: [], frames: 1, mouse_x: 10, mouse_y: 20 },
  ];
  const steps = [{ buttons: ["right"], frames: 8 }, { mouse_x: 10, mouse_y: 20 }];
  assert.deepEqual(parseActionScript({ steps }), expected);
  assert.deepEqual(parseActionScript(steps), expected);
  assert.deepEqual(parseActionScript(JSON.stringify({ steps })), expected);
});

test("duplicate buttons in one step are pressed once", () => {
  assert.deepEqual(parseActionScript([{ buttons: ["w", "w"] }])[0].buttons, ["w"]);
});

test("errors name the exact bad field", () => {
  const cases = [
    [{ nope: true }, "$"],
    ["{not json", "$"],
    [[42], "steps[0]"],
    [[{}, { buttons: "w" }], "steps[1].buttons"],
    [[{ buttons: ["w", ""] }], "steps[0].buttons[1]"],
    [[{ frames: 0 }], "steps[0].frames"],
    [[{ frames: 1.5 }], "steps[0].frames"],
    [[{ mouse_x: "10" }], "steps[0].mouse_x"],
    [[{ mouse_y: Infinity }], "steps[0].mouse_y"],
  ];
  for (const [input, path] of cases) {
    assert.throws(
      () => parseActionScript(input),
      (error) => error instanceof ActionScriptError && error.path === path,
      `expected an error at ${path} for ${JSON.stringify(input)}`,
    );
  }
});
