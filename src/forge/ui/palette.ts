import { collectionOrder, collectionSchemas } from "../../shared/objectSchema";
import type { CollectionKey } from "../../shared/objectSchema";

export interface PaletteHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  containsElement(target: EventTarget | null): boolean;
  dispose(): void;
  refreshUserPrefabs(): void;
}

export interface PaletteEvents {
  onPickCollection: (collection: CollectionKey) => void;
  onPickUserPrefab: (id: string) => void;
}

interface PaletteCategory {
  id: string;
  label: string;
  collections: CollectionKey[];
}

const CATEGORIES: PaletteCategory[] = [
  { id: "geometry", label: "Geometry", collections: ["platforms", "movingPlatforms", "trapdoors"] },
  { id: "pickups", label: "Pickups", collections: ["pickups", "powerups", "timeBonuses", "eggs"] },
  { id: "forces", label: "Forces", collections: ["bumpers", "fans", "pulseBeacons", "boostPads", "flowVolumes", "magnets"] },
  { id: "routing", label: "Routing", collections: ["teleporters", "checkpoints"] },
  { id: "hazards", label: "Hazards", collections: ["hazards", "movingHazards"] },
];

// Compile-time guard: every collection must belong to exactly one category.
const _categorizedCollections = new Set(CATEGORIES.flatMap((c) => c.collections));
for (const key of collectionOrder) {
  if (!_categorizedCollections.has(key)) {
    throw new Error(`forge palette: collection "${key}" is not assigned to a category`);
  }
}

export function createForgePalette(
  host: HTMLElement,
  events: PaletteEvents,
  getUserPrefabs: () => Array<{ id: string; name: string; subCategory: string }>,
): PaletteHandle {
  const root = document.createElement("aside");
  root.className = "forge-palette";
  root.hidden = true;
  root.innerHTML = `
    <header class="forge-palette__header">
      <h2>Palette</h2>
      <button type="button" class="forge-palette__close" data-palette-close aria-label="Close palette">×</button>
    </header>
    <div class="forge-palette__search-row">
      <input
        type="text"
        class="forge-palette__search"
        data-palette-search
        placeholder="Search objects…"
        autocomplete="off"
        spellcheck="false"
      />
    </div>
    <div class="forge-palette__list" data-palette-list></div>
    <footer class="forge-palette__footer">
      <span><kbd>Q</kbd> toggle</span>
      <span><kbd>↵</kbd> first match</span>
      <span><kbd>Esc</kbd> close</span>
    </footer>
  `;
  host.appendChild(root);

  const listEl = root.querySelector<HTMLElement>("[data-palette-list]")!;
  const searchEl = root.querySelector<HTMLInputElement>("[data-palette-search]")!;
  const closeBtn = root.querySelector<HTMLButtonElement>("[data-palette-close]")!;

  type Item = { collection: CollectionKey; label: string; category: PaletteCategory };
  const allItems: Item[] = CATEGORIES.flatMap((category) =>
    category.collections.map((collection) => ({
      collection,
      label: collectionSchemas[collection].label,
      category,
    })),
  );

  function renderList(query: string): void {
    const trimmed = query.trim().toLowerCase();
    const matches = trimmed
      ? allItems.filter((item) => item.label.toLowerCase().includes(trimmed))
      : allItems;

    const prefabList = getUserPrefabs().filter((p) =>
      trimmed === "" || p.name.toLowerCase().includes(trimmed),
    );

    if (matches.length === 0 && prefabList.length === 0) {
      listEl.innerHTML = `<p class="forge-palette__empty">No matches for "${escapeHtml(trimmed)}"</p>`;
      return;
    }

    // Group by category, preserving CATEGORIES order
    const grouped = new Map<string, Item[]>();
    for (const cat of CATEGORIES) grouped.set(cat.id, []);
    for (const item of matches) grouped.get(item.category.id)!.push(item);

    const html: string[] = [];
    for (const cat of CATEGORIES) {
      const items = grouped.get(cat.id)!;
      if (items.length === 0) continue;
      html.push(
        `<section class="forge-palette__group">`,
        `<h3 class="forge-palette__group-label">${escapeHtml(cat.label)}</h3>`,
        `<ul class="forge-palette__items">`,
        ...items.map(
          (item) =>
            `<li><button type="button" class="forge-palette__item" data-collection="${item.collection}">${escapeHtml(item.label)}</button></li>`,
        ),
        `</ul>`,
        `</section>`,
      );
    }
    if (prefabList.length > 0) {
      html.push(
        `<section class="forge-palette__group">`,
        `<h3 class="forge-palette__group-label">My Prefabs</h3>`,
        `<ul class="forge-palette__items">`,
        ...prefabList.map(
          (p) =>
            `<li><button type="button" class="forge-palette__item" data-user-prefab-id="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.subCategory ? ` <span class='forge-palette__sub'>${escapeHtml(p.subCategory)}</span>` : ""}</button></li>`,
        ),
        `</ul>`,
        `</section>`,
      );
    }
    listEl.innerHTML = html.join("");
  }

  // Event delegation on the list so we don't rebind every render
  listEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const collectionBtn = target?.closest<HTMLElement>("[data-collection]");
    if (collectionBtn) {
      events.onPickCollection(collectionBtn.dataset.collection as CollectionKey);
      return;
    }
    const prefabBtn = target?.closest<HTMLElement>("[data-user-prefab-id]");
    if (prefabBtn) {
      events.onPickUserPrefab(prefabBtn.dataset.userPrefabId!);
    }
  });

  searchEl.addEventListener("input", () => renderList(searchEl.value));

  // Enter on the search input picks the first visible match
  searchEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const firstCollection = listEl.querySelector<HTMLElement>("[data-collection]");
      const firstPrefab = listEl.querySelector<HTMLElement>("[data-user-prefab-id]");
      // Pick the FIRST visible, prioritizing whichever appears earliest in source order.
      const first =
        firstCollection && firstPrefab
          ? (firstCollection.compareDocumentPosition(firstPrefab) & Node.DOCUMENT_POSITION_FOLLOWING
              ? firstCollection
              : firstPrefab)
          : (firstCollection ?? firstPrefab);
      if (first) {
        event.preventDefault();
        if (first.dataset.collection) {
          events.onPickCollection(first.dataset.collection as CollectionKey);
        } else if (first.dataset.userPrefabId) {
          events.onPickUserPrefab(first.dataset.userPrefabId);
        }
      }
    }
  });

  closeBtn.addEventListener("click", () => closePalette());

  let isOpenState = false;

  function openPalette(): void {
    if (isOpenState) return;
    isOpenState = true;
    root.hidden = false;
    searchEl.value = "";
    renderList("");
    // Defer focus so the keydown that opened the palette doesn't immediately
    // type into the input (e.g., the Q that triggered open would land here).
    requestAnimationFrame(() => searchEl.focus());
  }

  function closePalette(): void {
    if (!isOpenState) return;
    isOpenState = false;
    root.hidden = true;
    // Blur whatever's focused inside the palette so keystrokes flow back to
    // the flycam/global hotkeys. Covers both search input and pick buttons.
    const active = document.activeElement;
    if (active instanceof HTMLElement && root.contains(active)) {
      active.blur();
    }
  }

  return {
    open: openPalette,
    close: closePalette,
    isOpen: () => isOpenState,
    containsElement(target) {
      return target instanceof Node && root.contains(target);
    },
    dispose: () => root.remove(),
    refreshUserPrefabs() {
      renderList(searchEl.value);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
