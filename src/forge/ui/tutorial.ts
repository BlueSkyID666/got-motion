// First-run onboarding for Forge. A small modal that walks a new author through
// the five things they need to know to build + publish their first level.
//
// The bar for "done" is low: after dismissing, `hasSeenForgeTutorial()` returns
// true and the hub won't auto-open it again. Users can always re-open via the
// "Show Tutorial" link in the hub header.

const STORAGE_KEY = "got-motion-forge-tutorial-seen-v1";

interface TutorialStep {
  title: string;
  // Keep body lines short — they render into a single fixed-width card.
  body: string[];
  // Optional muted footer, e.g. key hints.
  hint?: string;
}

const STEPS: TutorialStep[] = [
  {
    title: "Welcome to Forge",
    body: [
      "Forge is the in-game level editor.",
      "Build a route, playtest it, and publish it to the Community tab.",
      "Templates on the hub give you a starting layout — Blank is the quickest way to learn.",
    ],
    hint: "You can re-open this tutorial anytime from the hub header.",
  },
  {
    title: "Move the camera (Build mode)",
    body: [
      "Click the canvas to enter pointer lock, then fly with WASD + mouse look.",
      "Space rises, Ctrl drops, Shift sprints.",
      "Press Esc to leave pointer lock and use normal cursor again.",
    ],
    hint: "Flycam is only active in Build mode. Tab swaps to Play mode.",
  },
  {
    title: "Place objects",
    body: [
      "Press Q to open the palette. Type to search, Enter to arm.",
      "Click in the world to place at the ghost preview.",
      "Scroll wheel pushes/pulls the ghost along the view ray. R cycles the grid snap.",
    ],
    hint: "Click an existing object to select it; right-side inspector edits its properties.",
  },
  {
    title: "Playtest your level",
    body: [
      "Tab toggles between Build and Play.",
      "In Play, your marble respawns at the spawn object. R resets the run.",
      "The validation pill turns green when the level is playable (spawn + finish wired up).",
    ],
    hint: "The hub's Play button is disabled until the validation pill is green.",
  },
  {
    title: "Save and share",
    body: [
      "Ctrl+S saves to your local library as a new entry.",
      "Ctrl+E exports a .level.json file you can share or commit.",
      "In the hub, each saved entry has a Publish button that posts it to the Community tab (requires sign-in).",
    ],
    hint: "Autosave kicks in every 1.4s after edits — your work survives a tab reload.",
  },
];

export function hasSeenForgeTutorial(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Private-mode browsers throw on localStorage access. Treat as "seen" so
    // we don't nag the user on every hub entry.
    return true;
  }
}

function markSeen(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Ignore quota or private-mode errors; failing to persist is fine here.
  }
}

export interface TutorialHandle {
  dispose(): void;
}

// Shows the tutorial overlay. Returns a handle so the caller can dismiss
// programmatically (e.g. on route change). `onClose` fires when the user
// completes or skips — it does NOT fire on programmatic dispose.
export function showForgeTutorial(
  host: HTMLElement,
  onClose?: () => void,
): TutorialHandle {
  let index = 0;
  let closed = false;
  const root = document.createElement("div");
  root.className = "forge-tutorial";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "forge-tutorial-title");

  function close(markDone: boolean): void {
    if (closed) return;
    closed = true;
    if (markDone) markSeen();
    window.removeEventListener("keydown", onKey);
    root.remove();
    if (markDone) onClose?.();
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === "ArrowRight" || event.key === "Enter") {
      event.preventDefault();
      next();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      prev();
    }
  }

  function render(): void {
    const step = STEPS[index];
    const total = STEPS.length;
    const isLast = index === total - 1;
    root.innerHTML = `
      <div class="forge-tutorial__card">
        <div class="forge-tutorial__progress">
          ${STEPS.map(
            (_, i) =>
              `<span class="forge-tutorial__dot${i === index ? " forge-tutorial__dot--active" : ""}"></span>`,
          ).join("")}
        </div>
        <h2 id="forge-tutorial-title">${escapeHtml(step.title)}</h2>
        <ul class="forge-tutorial__body">
          ${step.body.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
        </ul>
        ${step.hint ? `<p class="forge-tutorial__hint">${escapeHtml(step.hint)}</p>` : ""}
        <div class="forge-tutorial__actions">
          <button type="button" data-tutorial-skip class="forge-tutorial__ghost">Skip</button>
          <span class="forge-tutorial__spacer"></span>
          <button type="button" data-tutorial-prev ${index === 0 ? "disabled" : ""}>Back</button>
          <button type="button" data-tutorial-next class="forge-tutorial__primary">
            ${isLast ? "Got it" : `Next (${index + 1}/${total})`}
          </button>
        </div>
      </div>
    `;
    root.querySelector<HTMLButtonElement>("[data-tutorial-skip]")?.addEventListener("click", () => close(true));
    root.querySelector<HTMLButtonElement>("[data-tutorial-prev]")?.addEventListener("click", prev);
    root.querySelector<HTMLButtonElement>("[data-tutorial-next]")?.addEventListener("click", next);
  }

  function next(): void {
    if (index === STEPS.length - 1) {
      close(true);
      return;
    }
    index += 1;
    render();
  }

  function prev(): void {
    if (index === 0) return;
    index -= 1;
    render();
  }

  host.appendChild(root);
  render();
  window.addEventListener("keydown", onKey);

  return {
    dispose() {
      // Silent dispose — don't mark as seen, don't fire onClose.
      if (closed) return;
      closed = true;
      window.removeEventListener("keydown", onKey);
      root.remove();
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
