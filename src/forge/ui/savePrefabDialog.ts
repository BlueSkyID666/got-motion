export interface SavePrefabDialogResult {
  name: string;
  subCategory: string;
  description: string;
}

export interface SavePrefabDialogHandle {
  dispose(): void;
}

export function showSavePrefabDialog(
  host: HTMLElement,
  options: {
    defaultName: string;
    entryCount: number;
    droppedTeleporterLinks: number;
    onSubmit: (result: SavePrefabDialogResult) => void;
    onCancel: () => void;
  },
): SavePrefabDialogHandle {
  const root = document.createElement("div");
  root.className = "forge-save-prefab-dialog";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.innerHTML = `
    <div class="forge-save-prefab-dialog__card">
      <h2>Save as Prefab</h2>
      <label>Name
        <input name="name" type="text" maxlength="40" value="${escape(options.defaultName)}" required>
      </label>
      <label>Sub-category (optional)
        <input name="subCategory" type="text" maxlength="30" value="">
      </label>
      <label>Description (optional)
        <textarea name="description" maxlength="140" rows="2"></textarea>
      </label>
      <p class="forge-save-prefab-dialog__meta">
        ${options.entryCount} object${options.entryCount === 1 ? "" : "s"} selected
        ${options.droppedTeleporterLinks > 0
          ? `<span class="forge-save-prefab-dialog__warn">· ${options.droppedTeleporterLinks} teleporter will lose its pair link</span>`
          : ""}
      </p>
      <div class="forge-save-prefab-dialog__actions">
        <button type="button" data-save-prefab-cancel class="forge-save-prefab-dialog__ghost">Cancel</button>
        <button type="button" data-save-prefab-submit class="forge-save-prefab-dialog__primary">Save</button>
      </div>
    </div>
  `;
  host.appendChild(root);

  const nameInput = root.querySelector<HTMLInputElement>("input[name='name']")!;
  const subInput = root.querySelector<HTMLInputElement>("input[name='subCategory']")!;
  const descInput = root.querySelector<HTMLTextAreaElement>("textarea[name='description']")!;

  root.querySelector("[data-save-prefab-cancel]")!.addEventListener("click", () => {
    options.onCancel();
    root.remove();
  });
  root.querySelector("[data-save-prefab-submit]")!.addEventListener("click", () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    options.onSubmit({
      name,
      subCategory: subInput.value.trim(),
      description: descInput.value.trim(),
    });
    root.remove();
  });
  nameInput.focus();
  nameInput.select();

  return { dispose: () => root.remove() };
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
