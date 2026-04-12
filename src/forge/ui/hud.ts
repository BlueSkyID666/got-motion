export interface ForgeHudHandle {
  setSubState(subState: "build" | "play"): void;
  setMessage(message: string | null): void;
  setCrosshairArmed(armed: boolean): void;
  dispose(): void;
}

export function createForgeHud(host: HTMLElement): ForgeHudHandle {
  const root = document.createElement("div");
  root.className = "forge-hud";
  root.innerHTML = `
    <div class="forge-hud__crosshair" data-forge-crosshair></div>
    <div class="forge-hud__mode" data-forge-mode>Build</div>
    <div class="forge-hud__message" data-forge-message hidden></div>
  `;
  host.appendChild(root);

  const crosshairEl = root.querySelector<HTMLElement>("[data-forge-crosshair]")!;
  const modeEl = root.querySelector<HTMLElement>("[data-forge-mode]")!;
  const messageEl = root.querySelector<HTMLElement>("[data-forge-message]")!;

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
    dispose() {
      root.remove();
    },
  };
}
