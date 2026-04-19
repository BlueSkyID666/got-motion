import type { HistoryControllerHandle, HistoryView } from "../history";

const OPEN_STORAGE_KEY = "got-motion-forge-history-open-v1";

export interface HistoryPanelHandle {
  setOpen(open: boolean): void;
  toggle(): void;
  isOpen(): boolean;
  dispose(): void;
}

export function createHistoryPanel(
  host: HTMLElement,
  controller: HistoryControllerHandle,
): HistoryPanelHandle {
  const root = document.createElement("aside");
  root.className = "forge-history";
  root.hidden = !loadOpen();
  root.innerHTML = `
    <header class="forge-history__header">
      <h2>History</h2>
      <button type="button" class="forge-history__close" aria-label="Close history">\u00d7</button>
    </header>
    <div class="forge-history__rows" data-history-rows></div>
    <footer class="forge-history__footer">
      <span><kbd>H</kbd> toggle</span>
      <span><kbd>\u2191 \u2193</kbd> step</span>
    </footer>
  `;
  host.appendChild(root);

  const rowsEl = root.querySelector<HTMLElement>("[data-history-rows]")!;
  const closeBtn = root.querySelector<HTMLButtonElement>(".forge-history__close")!;
  closeBtn.addEventListener("click", () => setOpen(false));

  function render(view: HistoryView): void {
    const rows: string[] = [];
    // Undo stack (above current). view.undo is most-recent-first; render
    // newest-at-top (index 0 = top), oldest-at-bottom (index n-1 = bottom,
    // just above "— current —"). The test finds the oldest by querying
    // undoRows[undoRows.length - 1].
    for (let i = 0; i < view.undo.length; i++) {
      // view.undo[0] is most recent → offset = -1
      // view.undo[n-1] is oldest → offset = -n
      const offset = -(i + 1);
      rows.push(
        `<button type="button" class="forge-history__row" data-side="undo" data-offset="${offset}">${escape(view.undo[i].label)}</button>`,
      );
    }
    rows.push(`<div class="forge-history__current">\u2014 current \u2014</div>`);
    // view.redo is nearest-to-current first. Render nearest-first so
    // redoRows[0] = first redo (offset=1), redoRows[n-1] = last redo (offset=n).
    // The test finds the newest (furthest) redo by querying
    // redoRows[redoRows.length - 1].
    for (let i = 0; i < view.redo.length; i++) {
      const offset = i + 1;
      rows.push(
        `<button type="button" class="forge-history__row" data-side="redo" data-offset="${offset}">${escape(view.redo[i].label)}</button>`,
      );
    }
    rowsEl.innerHTML = rows.join("");
  }

  rowsEl.addEventListener("click", (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>(".forge-history__row");
    if (!btn) return;
    const offset = Number(btn.dataset.offset);
    if (Number.isFinite(offset) && offset !== 0) controller.jumpBy(offset);
  });

  const unsubscribe = controller.onChange(render);
  render(controller.getView());

  function loadOpen(): boolean {
    try { return window.localStorage.getItem(OPEN_STORAGE_KEY) === "1"; } catch { return false; }
  }
  function saveOpen(open: boolean): void {
    try { window.localStorage.setItem(OPEN_STORAGE_KEY, open ? "1" : "0"); } catch { /* ignore */ }
  }

  function setOpen(open: boolean): void {
    root.hidden = !open;
    saveOpen(open);
  }

  return {
    setOpen,
    toggle: () => setOpen(root.hidden === true),
    isOpen: () => !root.hidden,
    dispose: () => {
      unsubscribe();
      root.remove();
    },
  };
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
