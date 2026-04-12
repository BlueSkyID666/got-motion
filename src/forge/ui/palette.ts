import { collectionOrder, collectionSchemas } from "../../shared/objectSchema";
import type { CollectionKey } from "../../shared/objectSchema";

export interface PaletteHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export interface PaletteEvents {
  onPick: (collection: CollectionKey) => void;
}

export function createForgePalette(host: HTMLElement, events: PaletteEvents): PaletteHandle {
  const root = document.createElement("div");
  root.className = "forge-palette";
  root.hidden = true;
  root.innerHTML = `
    <div class="forge-palette__panel">
      <header class="forge-palette__header">
        <h2>Object Palette</h2>
        <p>Pick an item, then click in the world to place it. Esc cancels.</p>
      </header>
      <div class="forge-palette__grid" data-palette-grid></div>
    </div>
  `;
  host.appendChild(root);

  const grid = root.querySelector<HTMLElement>("[data-palette-grid]")!;
  for (const key of collectionOrder) {
    const schema = collectionSchemas[key];
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "forge-palette__tile";
    tile.dataset.collection = key;
    tile.innerHTML = `<span class="forge-palette__tile-label">${schema.label}</span>`;
    tile.addEventListener("click", () => {
      events.onPick(key);
    });
    grid.appendChild(tile);
  }

  let isOpenState = false;

  function openPalette(): void {
    if (isOpenState) return;
    isOpenState = true;
    root.hidden = false;
    root.style.pointerEvents = "auto";
  }

  function closePalette(): void {
    if (!isOpenState) return;
    isOpenState = false;
    root.hidden = true;
    root.style.pointerEvents = "none";
  }

  return {
    open: openPalette,
    close: closePalette,
    isOpen: () => isOpenState,
    dispose: () => root.remove(),
  };
}
