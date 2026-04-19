import type { MeasureState } from "../tools/measureTool";

export interface MeasureOverlayHandle {
  setState(state: MeasureState | null): void;
  dispose(): void;
}

export function createMeasureOverlay(host: HTMLElement): MeasureOverlayHandle {
  const root = document.createElement("div");
  root.className = "forge-measure-overlay";
  root.hidden = true;
  host.appendChild(root);

  return {
    setState(state) {
      if (!state) {
        root.hidden = true;
        root.textContent = "";
        return;
      }
      const dx = state.b[0] - state.a[0];
      const dy = state.b[1] - state.a[1];
      const dz = state.b[2] - state.a[2];
      root.innerHTML = `
        <div class="forge-measure-overlay__primary">Δ ${state.distance.toFixed(2)} m</div>
        <div class="forge-measure-overlay__axes">
          <span>dx ${dx.toFixed(2)}</span>
          <span>dy ${dy.toFixed(2)}</span>
          <span>dz ${dz.toFixed(2)}</span>
        </div>
      `;
      root.hidden = false;
    },
    dispose() { root.remove(); },
  };
}
