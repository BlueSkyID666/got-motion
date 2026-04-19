import type { ForgeValidationResult } from "../validation";

export interface ForgeHudHandle {
  setSubState(subState: "build" | "play"): void;
  setMessage(message: string | null): void;
  setCrosshairArmed(armed: boolean): void;
  setValidation(result: ForgeValidationResult): void;
  setComplexity(count: number): void;
  setUndoDepth(undo: number, redo: number): void;
  setDirty(dirty: boolean): void;
  setSelectionCount(count: number): void;
  onHistoryChipClick(handler: () => void): void;
  onMeasureChipClick(handler: () => void): void;
  setMeasureChipActive(active: boolean): void;
  onAlignClick(handler: (axis: 0 | 1 | 2, mode: "min" | "center" | "max") => void): void;
  onDistributeClick(handler: (axis: 0 | 1 | 2) => void): void;
  setAlignToolbarVisible(visible: boolean): void;
  dispose(): void;
}

export function createForgeHud(host: HTMLElement): ForgeHudHandle {
  const root = document.createElement("div");
  root.className = "forge-hud";
  root.innerHTML = `
    <div class="forge-hud__crosshair" data-forge-crosshair></div>
    <div class="forge-hud__mode" data-forge-mode>Build</div>
    <div class="forge-hud__message" data-forge-message hidden></div>
    <div class="forge-hud__warning" data-forge-warning hidden></div>
    <div class="forge-hud__meters">
      <div class="forge-hud__meter" data-forge-complexity>0 objects</div>
      <div class="forge-hud__meter" data-forge-undo>Undo: 0</div>
      <button type="button" class="forge-hud__history-chip" data-forge-history-chip>History</button>
      <div class="forge-hud__meter" data-forge-selection hidden>Selected: 0</div>
      <div class="forge-hud__meter" data-forge-dirty hidden>Unsaved</div>
    </div>
    <div class="forge-hud__align" data-forge-align hidden>
      <div class="forge-hud__align-row">
        <span class="forge-hud__align-label">Align</span>
        <button data-align="x,min">X Min</button>
        <button data-align="x,center">X C</button>
        <button data-align="x,max">X Max</button>
        <button data-align="y,min">Y Min</button>
        <button data-align="y,center">Y C</button>
        <button data-align="y,max">Y Max</button>
        <button data-align="z,min">Z Min</button>
        <button data-align="z,center">Z C</button>
        <button data-align="z,max">Z Max</button>
      </div>
      <div class="forge-hud__align-row">
        <span class="forge-hud__align-label">Distribute</span>
        <button data-distribute="x">X</button>
        <button data-distribute="y">Y</button>
        <button data-distribute="z">Z</button>
      </div>
    </div>
  `;
  host.appendChild(root);

  // Measure chip is mounted directly on host (not inside .forge-hud) so it
  // can have a z-index above the palette (z-index 60) without being clipped
  // by the forge-hud stacking context (z-index 40).
  const measureChipContainer = document.createElement("div");
  measureChipContainer.className = "forge-hud__measure-chip-container";
  measureChipContainer.innerHTML = `<button type="button" class="forge-hud__measure-chip" data-forge-measure-chip>Measure</button>`;
  host.appendChild(measureChipContainer);

  const crosshairEl = root.querySelector<HTMLElement>("[data-forge-crosshair]")!;
  const modeEl = root.querySelector<HTMLElement>("[data-forge-mode]")!;
  const messageEl = root.querySelector<HTMLElement>("[data-forge-message]")!;
  const warningEl = root.querySelector<HTMLElement>("[data-forge-warning]")!;
  const historyChip = root.querySelector<HTMLButtonElement>("[data-forge-history-chip]")!;
  let historyClick: (() => void) | null = null;
  historyChip.addEventListener("click", () => historyClick?.());

  const measureChip = measureChipContainer.querySelector<HTMLButtonElement>("[data-forge-measure-chip]")!;
  let measureClick: (() => void) | null = null;
  measureChip.addEventListener("click", () => measureClick?.());

  const alignEl = root.querySelector<HTMLElement>("[data-forge-align]")!;
  let alignClick: ((axis: 0 | 1 | 2, mode: "min" | "center" | "max") => void) | null = null;
  let distributeClick: ((axis: 0 | 1 | 2) => void) | null = null;

  alignEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const alignBtn = target?.closest<HTMLElement>("[data-align]");
    if (alignBtn) {
      const [axisStr, mode] = alignBtn.dataset.align!.split(",") as ["x" | "y" | "z", "min" | "center" | "max"];
      const axis = axisStr === "x" ? 0 : axisStr === "y" ? 1 : 2;
      alignClick?.(axis as 0 | 1 | 2, mode);
      return;
    }
    const distBtn = target?.closest<HTMLElement>("[data-distribute]");
    if (distBtn) {
      const axisStr = distBtn.dataset.distribute! as "x" | "y" | "z";
      const axis = axisStr === "x" ? 0 : axisStr === "y" ? 1 : 2;
      distributeClick?.(axis as 0 | 1 | 2);
    }
  });

  return {
    setSubState(subState) {
      modeEl.textContent = subState === "build" ? "Build" : "Play";
      modeEl.dataset.state = subState;
    },
    setMessage(message) {
      if (message) {
        messageEl.textContent = message;
        messageEl.hidden = false;
      } else {
        messageEl.hidden = true;
      }
    },
    setCrosshairArmed(armed) {
      crosshairEl.dataset.armed = armed ? "true" : "false";
    },
    setValidation(result) {
      if (result.messages.length === 0) {
        warningEl.hidden = true;
        return;
      }
      warningEl.hidden = false;
      warningEl.dataset.tone = result.schemaValid ? "warn" : "error";
      warningEl.textContent = result.messages[0];
    },
    setComplexity(count) {
      const el = root.querySelector<HTMLElement>("[data-forge-complexity]")!;
      el.textContent = `${count} objects`;
      el.dataset.load = count > 600 ? "extreme" : count > 300 ? "heavy" : "ok";
    },
    setUndoDepth(undo, redo) {
      root.querySelector<HTMLElement>("[data-forge-undo]")!.textContent = `Undo ${undo} · Redo ${redo}`;
    },
    setDirty(dirty) {
      (root.querySelector<HTMLElement>("[data-forge-dirty]")!).hidden = !dirty;
    },
    setSelectionCount(count) {
      const el = root.querySelector<HTMLElement>("[data-forge-selection]")!;
      if (count > 1) {
        el.textContent = `Selected: ${count}`;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    },
    onHistoryChipClick(handler) { historyClick = handler; },
    onMeasureChipClick(handler) { measureClick = handler; },
    setMeasureChipActive(active) {
      measureChip.dataset.active = active ? "true" : "false";
    },
    onAlignClick(handler) { alignClick = handler; },
    onDistributeClick(handler) { distributeClick = handler; },
    setAlignToolbarVisible(visible) { alignEl.hidden = !visible; },
    dispose() {
      root.remove();
      measureChipContainer.remove();
    },
  };
}
