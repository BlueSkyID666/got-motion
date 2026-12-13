import { createFixedStepLoop, installGameHooks } from "web-game-harness";
import { createDodge, FIELD } from "./game.js";

const params = new URLSearchParams(location.search);
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const game = createDodge(Number(params.get("seed") ?? 1));

// Keys are read once per fixed step, so the same key presses give the same
// run whether a person plays or a test drives the game.
const held = new Set();
let startPressed = false;
window.addEventListener("keydown", (event) => {
  held.add(event.code);
  if (event.code === "Space" || event.code === "Enter") startPressed = true;
});
window.addEventListener("keyup", (event) => held.delete(event.code));
window.addEventListener("blur", () => held.clear());
canvas.addEventListener("pointerdown", () => (startPressed = true));

const loop = createFixedStepLoop({
  // Under test, wait for the harness to drive time instead of running ahead.
  manual: params.has("test"),
  update(dt) {
    game.update(dt, {
      left: held.has("ArrowLeft") || held.has("KeyA"),
      right: held.has("ArrowRight") || held.has("KeyD"),
      start: startPressed,
    });
    startPressed = false;
  },
  render: draw,
});

installGameHooks({ getState: game.snapshot, loop });
loop.start();

function draw() {
  const { state, PLAYER, BLOCK } = game;
  ctx.fillStyle = "#10131c";
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  ctx.fillStyle = "#ff6b6b";
  for (const block of state.blocks) {
    ctx.fillRect(block.x - BLOCK.size / 2, block.y - BLOCK.size / 2, BLOCK.size, BLOCK.size);
  }
  ctx.fillStyle = "#4cc9f0";
  ctx.fillRect(state.player.x - PLAYER.width / 2, PLAYER.y - PLAYER.height / 2, PLAYER.width, PLAYER.height);

  ctx.fillStyle = "#e6e6e6";
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`Score ${state.score}   Best ${state.best}`, 8, 16);

  if (state.mode !== "playing") {
    ctx.textAlign = "center";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.fillText(state.mode === "title" ? "DODGE" : "GAME OVER", FIELD.width / 2, 100);
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText("Space or click to start · ← → to move", FIELD.width / 2, 126);
  }
}
