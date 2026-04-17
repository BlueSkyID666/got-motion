import { createForgeLibrary, type ForgeLibraryIndexEntry } from "../library";
import { loadForgeAutosave, clearForgeAutosave, type ForgeAutosaveSnapshot } from "../autosave";
import { validateForgeLevel } from "../validation";
import { renderPublishButton } from "../../community/ui/publishButton";
import { hasSeenForgeTutorial, showForgeTutorial, type TutorialHandle } from "./tutorial";

export interface HubActions {
  onStartNew(template: "blank" | "arena" | "tower" | "copy-campaign"): void;
  onOpenEntry(entryId: string): void;
  onPlayEntry(entryId: string): void;
  onDeleteEntry(entryId: string): void;
  onImportFile(file: File): void;
  onDownloadEntry(entryId: string): void;
  onCancel(): void;
  onRecoverAutosave(snapshot: ForgeAutosaveSnapshot): void;
}

export interface HubHandle {
  mount(host: HTMLElement): void;
  dispose(): void;
  refresh(): void;
}

export function createForgeHub(actions: HubActions): HubHandle {
  const library = createForgeLibrary();
  let root: HTMLElement | null = null;
  let panelRoot: HTMLElement | null = null;
  let tutorial: TutorialHandle | null = null;

  function openTutorial(): void {
    if (!root || tutorial) return;
    tutorial = showForgeTutorial(root, () => {
      tutorial = null;
    });
  }

  function render(): void {
    if (!root || !panelRoot) return;
    const entries = library.listEntries();
    const autosave = loadForgeAutosave();
    const banner = autosave
      ? `<div class="forge-hub__banner">
          <p>Autosave from ${new Date(autosave.savedAtMs).toLocaleString()} found.</p>
          <button type="button" data-hub-recover>Restore</button>
          <button type="button" data-hub-discard>Discard</button>
        </div>`
      : "";
    panelRoot.innerHTML = `
      <div class="forge-hub__panel">
        <header class="forge-hub__header">
          <h1>Forge</h1>
          <p>Build, save, and playtest your own Got Motion routes.</p>
          <button type="button" data-hub-cancel class="forge-hub__ghost">Back to Main Menu</button>
          <button type="button" data-hub-tutorial class="forge-hub__tutorial-link">Show Tutorial</button>
        </header>
        ${banner}

        <section class="forge-hub__section">
          <h2>Start New</h2>
          <div class="forge-hub__templates">
            <button type="button" data-hub-template="blank">Blank</button>
            <button type="button" data-hub-template="arena">Arena Floor</button>
            <button type="button" data-hub-template="tower">Tower</button>
            <button type="button" data-hub-template="copy-campaign">Copy Campaign Route</button>
          </div>
        </section>

        <section class="forge-hub__section">
          <h2>My Levels (${entries.length})</h2>
          <div class="forge-hub__entries">
            ${entries.length === 0 ? `<p class="forge-hub__empty">No saved levels yet.</p>` : ""}
            ${entries.map(renderEntry).join("")}
          </div>
        </section>

        <section class="forge-hub__section">
          <h2>Import</h2>
          <input type="file" accept=".json,.level.json,application/json" data-hub-import />
        </section>
      </div>
    `;

    if (autosave) {
      panelRoot.querySelector("[data-hub-recover]")?.addEventListener("click", () => {
        clearForgeAutosave();
        actions.onRecoverAutosave(autosave);
      });
      panelRoot.querySelector("[data-hub-discard]")?.addEventListener("click", () => {
        clearForgeAutosave();
        render();
      });
    }
    panelRoot.querySelector("[data-hub-cancel]")!.addEventListener("click", () => actions.onCancel());
    panelRoot.querySelector("[data-hub-tutorial]")?.addEventListener("click", () => openTutorial());
    panelRoot.querySelectorAll<HTMLElement>("[data-hub-template]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const template = btn.dataset.hubTemplate as "blank" | "arena" | "tower" | "copy-campaign";
        actions.onStartNew(template);
      });
    });
    panelRoot.querySelectorAll<HTMLElement>("[data-hub-entry]").forEach((card) => {
      const id = card.dataset.hubEntry!;
      card.querySelector("[data-hub-open]")?.addEventListener("click", () => actions.onOpenEntry(id));
      card.querySelector("[data-hub-play]")?.addEventListener("click", () => actions.onPlayEntry(id));
      card.querySelector("[data-hub-download]")?.addEventListener("click", () => actions.onDownloadEntry(id));
      card.querySelector("[data-hub-delete]")?.addEventListener("click", () => {
        if (window.confirm(`Delete "${entries.find((e) => e.id === id)?.name}"?`)) {
          actions.onDeleteEntry(id);
        }
      });
      const fullEntry = library.loadEntry(id);
      if (fullEntry) {
        const publishBtn = renderPublishButton({
          libraryHandle: library,
          entry: fullEntry,
          onChange: () => render(),
        });
        if (publishBtn) {
          card.querySelector(".forge-hub__entry-actions")?.prepend(publishBtn);
        }
      }
    });
    const importEl = panelRoot.querySelector<HTMLInputElement>("[data-hub-import]");
    importEl?.addEventListener("change", () => {
      const file = importEl.files?.[0];
      if (file) actions.onImportFile(file);
    });
  }

  function renderEntry(entry: ForgeLibraryIndexEntry): string {
    const date = new Date(entry.updatedAtMs).toLocaleString();
    const thumb = entry.thumbnailDataUrl
      ? `<img src="${entry.thumbnailDataUrl}" alt="${escapeHtml(entry.name)} thumbnail" />`
      : `<div class="forge-hub__thumb-placeholder">No preview</div>`;
    const fullEntry = library.loadEntry(entry.id);
    const validation = fullEntry ? validateForgeLevel(fullEntry.level) : null;
    const playDisabled = !validation?.playable;
    return `
      <article class="forge-hub__entry" data-hub-entry="${entry.id}">
        <div class="forge-hub__thumb">${thumb}</div>
        <div class="forge-hub__entry-body">
          <h3>${escapeHtml(entry.name)}</h3>
          <p class="forge-hub__meta">${escapeHtml(entry.author || "Anonymous")} · ${date}</p>
          <p class="forge-hub__meta">${entry.status === "finished" ? "Finished" : "In progress"}${entry.playtimeBestMs != null ? ` · best ${(entry.playtimeBestMs / 1000).toFixed(2)}s` : ""}</p>
          <div class="forge-hub__entry-actions">
            <button type="button" data-hub-open>Open</button>
            <button type="button" data-hub-play ${playDisabled ? "disabled" : ""}>Play</button>
            <button type="button" data-hub-download>Download</button>
            <button type="button" data-hub-delete class="forge-hub__danger">Delete</button>
          </div>
        </div>
      </article>
    `;
  }

  return {
    mount(host) {
      root = document.createElement("div");
      root.className = "forge-hub";
      panelRoot = document.createElement("div");
      root.appendChild(panelRoot);
      host.appendChild(root);
      render();
      // First-run author sees the tutorial auto-open. Returning users get the
      // "Show Tutorial" link in the header only.
      if (!hasSeenForgeTutorial()) {
        openTutorial();
      }
    },
    dispose() {
      tutorial?.dispose();
      tutorial = null;
      panelRoot = null;
      root?.remove();
      root = null;
    },
    refresh() {
      render();
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
