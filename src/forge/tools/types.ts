import type { Vector3 } from "three";

export interface ToolContext {
  raycast(pointerX: number, pointerY: number): Vector3;
  snap(point: Vector3): Vector3;
}

export interface ForgeTool {
  id: "measure";
  onEnter(ctx: ToolContext): void;
  onExit(): void;
  onPointerMove(ctx: ToolContext, pointerX: number, pointerY: number): void;
  onPointerDown(ctx: ToolContext, pointerX: number, pointerY: number): void;
  onKeyDown(event: KeyboardEvent): boolean; // return true if consumed
  dispose(): void;
}
