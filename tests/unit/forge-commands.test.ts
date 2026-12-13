import { describe, expect, it, vi } from "vitest";
import {
  createCommandStack,
  createCompositeCommand,
  createDeleteCommand,
  createMoveMultipleCommand,
  createPlaceCommand,
  createPlaceMultipleCommand,
  createSetPropertyCommand,
  type ForgeCommand,
} from "../../src/forge/commands";

type Level = { platforms: Array<{ id: string; position: [number, number, number]; size?: number }>; pickups: Array<{ id: string }> };

const base = (): Level => ({
  platforms: [
    { id: "a", position: [0, 0, 0], size: 4 },
    { id: "b", position: [10, 0, 0], size: 4 },
  ],
  pickups: [],
});

const counter = (label: string): ForgeCommand<number> => ({ label, apply: (n) => n + 1, revert: (n) => n - 1 });

describe("command stack", () => {
  it("applies, undoes and redoes, notifying on every change", () => {
    const onChange = vi.fn();
    const stack = createCommandStack<number>(0, onChange);
    stack.apply(counter("one"));
    stack.apply(counter("two"));
    expect(stack.getLevel()).toBe(2);
    stack.undo();
    expect(stack.getLevel()).toBe(1);
    expect(stack.canRedo()).toBe(true);
    stack.redo();
    expect(stack.getLevel()).toBe(2);
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const onChange = vi.fn();
    const stack = createCommandStack<number>(5, onChange);
    stack.undo();
    stack.redo();
    expect(stack.getLevel()).toBe(5);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a new command clears the redo stack", () => {
    const stack = createCommandStack<number>(0, () => {});
    stack.apply(counter("one"));
    stack.undo();
    stack.apply(counter("other"));
    expect(stack.canRedo()).toBe(false);
    expect(stack.getHistory().undo.map((e) => e.label)).toEqual(["other"]);
  });

  it("drops the oldest entries beyond maxDepth", () => {
    const stack = createCommandStack<number>(0, () => {}, 3);
    for (let i = 0; i < 5; i++) stack.apply(counter(`c${i}`));
    expect(stack.undoDepth()).toBe(3);
    expect(stack.getHistory().undo.map((e) => e.label)).toEqual(["c4", "c3", "c2"]);
    for (let i = 0; i < 5; i++) stack.undo();
    expect(stack.getLevel()).toBe(2);
  });

  it("jumpTo moves several steps and clamps at the ends", () => {
    const stack = createCommandStack<number>(0, () => {});
    for (let i = 0; i < 4; i++) stack.apply(counter(`c${i}`));
    stack.jumpTo(-3);
    expect(stack.getLevel()).toBe(1);
    expect(stack.getHistory().redo.map((e) => e.label)).toEqual(["c1", "c2", "c3"]);
    stack.jumpTo(10);
    expect(stack.getLevel()).toBe(4);
    stack.jumpTo(-10);
    expect(stack.getLevel()).toBe(0);
  });

  it("clear() forgets history but keeps the level", () => {
    const stack = createCommandStack<number>(0, () => {});
    stack.apply(counter("one"));
    stack.clear();
    expect(stack.getLevel()).toBe(1);
    expect(stack.canUndo()).toBe(false);
  });
});

describe("level commands", () => {
  it("place, then revert, restores the original level", () => {
    const level = base();
    const entry = { id: "c", position: [5, 0, 0] as [number, number, number] };
    const place = createPlaceCommand({ collection: "platforms", entry, index: 1 });
    const placed = place.apply(level);
    expect(placed.platforms.map((p: { id: string }) => p.id)).toEqual(["a", "c", "b"]);
    expect(level.platforms).toHaveLength(2); // the input is not mutated
    expect(place.revert(placed)).toEqual(level);
  });

  it("delete, then revert, puts the entry back where it was", () => {
    const level = base();
    const remove = createDeleteCommand({ collection: "platforms", entry: level.platforms[0] });
    const removed = remove.apply(level);
    expect(removed.platforms.map((p: { id: string }) => p.id)).toEqual(["b"]);
    expect(remove.revert(removed)).toEqual(level);
  });

  it("delete of a missing entry is a no-op both ways", () => {
    const level = base();
    const remove = createDeleteCommand({ collection: "platforms", entry: { id: "ghost" } });
    expect(remove.apply(level)).toBe(level);
    expect(remove.revert(level)).toBe(level);
  });

  it("set property changes one nested value and reverts it", () => {
    const level = base();
    const set = createSetPropertyCommand({
      collection: "platforms",
      entryId: "b",
      path: ["position"],
      previousValue: [10, 0, 0],
      nextValue: [10, 5, 0],
    });
    const changed = set.apply(level);
    expect(changed.platforms[1].position).toEqual([10, 5, 0]);
    expect(changed.platforms[0]).toBe(level.platforms[0]); // untouched entries are shared
    expect(set.revert(changed)).toEqual(level);
  });

  it("move-multiple and place-multiple revert exactly", () => {
    const level = base();
    const move = createMoveMultipleCommand({
      moves: [
        { collection: "platforms", entryId: "a", fromPosition: [0, 0, 0], toPosition: [1, 1, 1] },
        { collection: "platforms", entryId: "b", fromPosition: [10, 0, 0], toPosition: [11, 1, 1] },
      ],
    });
    const moved = move.apply(level);
    expect(moved.platforms.map((p: { position: number[] }) => p.position)).toEqual([[1, 1, 1], [11, 1, 1]]);
    expect(move.revert(moved)).toEqual(level);
    expect(move.label).toBe("Move × 2");

    const placeMany = createPlaceMultipleCommand({
      entries: [
        { collection: "pickups", entry: { id: "p1" } },
        { collection: "platforms", entry: { id: "c", position: [0, 0, 0] } },
      ],
    });
    const many = placeMany.apply(level);
    expect(many.pickups).toHaveLength(1);
    expect(placeMany.revert(many)).toEqual(level);
  });

  it("composite applies in order and reverts in reverse order, with a collapsed label", () => {
    const level = base();
    const composite = createCompositeCommand({
      commands: [
        createPlaceCommand({ collection: "pickups", entry: { id: "p1" } }),
        createPlaceCommand({ collection: "pickups", entry: { id: "p2" } }),
      ],
    });
    expect(composite.label).toBe("Place object × 2");
    const applied = composite.apply(level);
    expect(applied.pickups.map((p: { id: string }) => p.id)).toEqual(["p1", "p2"]);
    expect(composite.revert(applied)).toEqual(level);
    expect(createCompositeCommand({ commands: [] }).label).toBe("Empty change");
  });

  it("undo/redo through the stack round-trips real level edits", () => {
    const stack = createCommandStack<Level>(base(), () => {});
    stack.apply(createPlaceCommand({ collection: "pickups", entry: { id: "p1" } }));
    stack.apply(createDeleteCommand({ collection: "platforms", entry: stack.getLevel().platforms[0] }));
    stack.jumpTo(-2);
    expect(stack.getLevel()).toEqual(base());
    stack.jumpTo(2);
    expect(stack.getLevel().platforms.map((p) => p.id)).toEqual(["b"]);
    expect(stack.getLevel().pickups.map((p) => p.id)).toEqual(["p1"]);
  });
});
