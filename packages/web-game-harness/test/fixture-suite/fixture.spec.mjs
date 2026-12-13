import { expect, readyCheck, test } from "../../dist/test.js";

test("readyCheck reads path=value conditions", () => {
  expect(readyCheck("ready=true")({ ready: true })).toBe(true);
  expect(readyCheck("ready=true")({ ready: "true" })).toBe(false);
  expect(readyCheck("scene=title")({ scene: "title" })).toBe(true);
  expect(readyCheck("level.id=2")({ level: { id: 2 } })).toBe(true);
  expect(() => readyCheck("ready")).toThrow(/ready=true/);
});

test("hands the test an open game", async ({ game }) => {
  await game.runActions([{ buttons: ["d"], frames: 30 }]);
  expect((await game.readState()).player.x).toBe(160);
});

test.describe("with gameReady", () => {
  test.use({ gameUrl: "/test/fixtures/game.html?test&slowload", gameReady: "ready=true" });

  test("waits for the game before the test starts", async ({ game }) => {
    expect((await game.readState()).ready).toBe(true);
    await game.runActions([{ buttons: ["d"], frames: 30 }]);
    expect((await game.readState()).player.x).toBe(160);
  });
});

test.describe("problems", () => {
  test("fail the test after it finishes", async ({ game, page }) => {
    test.fail(true, "the fixture should fail a test whose page logged an error");
    await game.runActions([{ buttons: ["x"] }]);
    await page.waitForTimeout(50);
  });

  test.describe("when ignored", () => {
    test.use({ gameIgnoreProblems: ["X pressed"] });

    test("pass", async ({ game, page }) => {
      await game.runActions([{ buttons: ["x"] }]);
      await page.waitForTimeout(50);
      expect(game.problems()).toEqual([]);
    });
  });
});
