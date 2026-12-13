// Game rules with no DOM, so the same code runs in real time and under test.
//
// Coordinates: the field is 320 x 240, origin top-left, +x right, +y down.
// The player slides along the bottom. Blocks fall from the top; touching one
// ends the run. Every block that leaves the bottom scores a point.

export const FIELD = { width: 320, height: 240 };
const PLAYER = { y: 220, width: 24, height: 12, speed: 160 };
const BLOCK = { size: 16, speed: 90, spawnEvery: 0.6 };

/** A small seeded random generator (mulberry32), so runs repeat exactly. */
export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDodge(seed = 1) {
  const random = createRandom(seed);
  const state = {
    mode: "title",
    seed,
    time: 0,
    score: 0,
    best: 0,
    player: { x: FIELD.width / 2 },
    blocks: [],
    spawnTimer: 0,
    nextId: 1,
  };

  function reset() {
    state.mode = "playing";
    state.time = 0;
    state.score = 0;
    state.player.x = FIELD.width / 2;
    state.blocks = [];
    state.spawnTimer = 0;
  }

  /** `input`: { left, right, start } booleans for this step. */
  function update(dt, input) {
    if (state.mode !== "playing") {
      if (input.start) reset();
      return;
    }
    state.time += dt;

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const half = PLAYER.width / 2;
    state.player.x = Math.min(FIELD.width - half, Math.max(half, state.player.x + dir * PLAYER.speed * dt));

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      state.spawnTimer += BLOCK.spawnEvery;
      const x = BLOCK.size / 2 + random() * (FIELD.width - BLOCK.size);
      state.blocks.push({ id: state.nextId++, x, y: -BLOCK.size });
    }

    for (const block of state.blocks) block.y += BLOCK.speed * dt;
    const before = state.blocks.length;
    state.blocks = state.blocks.filter((block) => block.y - BLOCK.size / 2 < FIELD.height);
    state.score += before - state.blocks.length;

    if (state.blocks.some(hitsPlayer)) {
      state.mode = "gameover";
      state.best = Math.max(state.best, state.score);
    }
  }

  function hitsPlayer(block) {
    const dx = Math.abs(block.x - state.player.x);
    const dy = Math.abs(block.y - PLAYER.y);
    return dx < (BLOCK.size + PLAYER.width) / 2 && dy < (BLOCK.size + PLAYER.height) / 2;
  }

  /** What a player can see, small enough to read at a glance. */
  function snapshot() {
    return {
      ready: true,
      mode: state.mode,
      coordinates: "320x240, origin top-left, +x right, +y down",
      time: round(state.time),
      score: state.score,
      best: state.best,
      player: { x: round(state.player.x), y: PLAYER.y },
      blocks: state.blocks.map((block) => ({ id: block.id, x: round(block.x), y: round(block.y) })),
    };
  }

  return { state, update, snapshot, PLAYER, BLOCK };
}

const round = (value) => Math.round(value * 100) / 100;
