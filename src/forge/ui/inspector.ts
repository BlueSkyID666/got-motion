import {
  collectionSchemas,
  type CollectionKey,
  type EditorFieldDescriptor,
} from "../../shared/objectSchema";

export interface InspectorSelection {
  collection: CollectionKey;
  entry: { id: string } & Record<string, unknown>;
}

export interface InspectorHandle {
  setSelection(selection: InspectorSelection | null): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export interface InspectorEvents {
  onFieldCommit: (
    collection: CollectionKey,
    entryId: string,
    path: string[],
    previousValue: unknown,
    nextValue: unknown,
  ) => void;
  onDelete: (collection: CollectionKey, entryId: string) => void;
  onSavePrefab: () => void;
}

export function createForgeInspector(host: HTMLElement, events: InspectorEvents): InspectorHandle {
  const root = document.createElement("aside");
  root.className = "forge-inspector";
  root.hidden = true;
  root.innerHTML = `
    <header class="forge-inspector__header">
      <h2 data-inspector-title>Inspector</h2>
      <button type="button" data-inspector-save-prefab hidden>Save as Prefab…</button>
      <button type="button" data-inspector-delete hidden>Delete</button>
    </header>
    <div class="forge-inspector__fields" data-inspector-fields></div>
    <p class="forge-inspector__empty" data-inspector-empty>Nothing selected</p>
  `;
  host.appendChild(root);

  const titleEl = root.querySelector<HTMLElement>("[data-inspector-title]")!;
  const fieldsEl = root.querySelector<HTMLElement>("[data-inspector-fields]")!;
  const emptyEl = root.querySelector<HTMLElement>("[data-inspector-empty]")!;
  const deleteBtn = root.querySelector<HTMLButtonElement>("[data-inspector-delete]")!;
  const savePrefabBtn = root.querySelector<HTMLButtonElement>("[data-inspector-save-prefab]")!;

  let current: InspectorSelection | null = null;
  let open = false;

  function render(): void {
    if (!current) {
      titleEl.textContent = "Inspector";
      fieldsEl.innerHTML = "";
      emptyEl.hidden = false;
      deleteBtn.hidden = true;
      savePrefabBtn.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    deleteBtn.hidden = false;
    savePrefabBtn.hidden = false;
    const schema = collectionSchemas[current.collection];
    titleEl.textContent = `${schema.label} — ${schema.getTitle(current.entry, 0)}`;
    fieldsEl.innerHTML = "";
    for (const descriptor of schema.fields) {
      fieldsEl.appendChild(renderField(descriptor, current));
    }
  }

  function renderField(descriptor: EditorFieldDescriptor, sel: InspectorSelection): HTMLElement {
    const wrap = document.createElement("label");
    wrap.className = "forge-inspector__field";
    wrap.dataset.type = descriptor.type;

    const labelEl = document.createElement("span");
    labelEl.textContent = descriptor.label;
    wrap.appendChild(labelEl);

    const path = descriptor.path.split(".");
    const value = readAtPath(sel.entry, path);

    switch (descriptor.type) {
      case "number": {
        const input = document.createElement("input");
        input.type = "number";
        if (descriptor.step !== undefined) input.step = String(descriptor.step);
        if (descriptor.min !== undefined) input.min = String(descriptor.min);
        input.value = value == null ? "" : String(value);
        input.addEventListener("change", () => {
          const nextValue = Number(input.value);
          if (Number.isFinite(nextValue)) {
            events.onFieldCommit(sel.collection, sel.entry.id, path, value, nextValue);
          }
        });
        wrap.appendChild(input);
        break;
      }
      case "text":
      case "textarea": {
        const input =
          descriptor.type === "textarea"
            ? document.createElement("textarea")
            : document.createElement("input");
        if (input instanceof HTMLInputElement) input.type = "text";
        if (descriptor.placeholder) input.placeholder = descriptor.placeholder;
        input.value = value == null ? "" : String(value);
        input.addEventListener("change", () => {
          events.onFieldCommit(sel.collection, sel.entry.id, path, value, input.value);
        });
        wrap.appendChild(input);
        break;
      }
      case "color": {
        const input = document.createElement("input");
        input.type = "color";
        input.value = value == null ? "#ffffff" : String(value);
        input.addEventListener("change", () => {
          events.onFieldCommit(sel.collection, sel.entry.id, path, value, input.value);
        });
        wrap.appendChild(input);
        break;
      }
      case "select": {
        const select = document.createElement("select");
        for (const option of descriptor.options ?? []) {
          const opt = document.createElement("option");
          opt.value = option.value;
          opt.textContent = option.label;
          if (String(value) === option.value) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          events.onFieldCommit(sel.collection, sel.entry.id, path, value, select.value);
        });
        wrap.appendChild(select);
        break;
      }
      case "vec3": {
        // The real level schema uses [x, y, z] tuples, not {x, y, z} objects.
        const group = document.createElement("div");
        group.className = "forge-inspector__vec3";
        const tuple = Array.isArray(value) ? value : [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          const input = document.createElement("input");
          input.type = "number";
          input.step = descriptor.step !== undefined ? String(descriptor.step) : "0.1";
          if (descriptor.min !== undefined) input.min = String(descriptor.min);
          input.value = String((tuple as number[])[i] ?? 0);
          const index = i;
          input.addEventListener("change", () => {
            const nextAxisValue = Number(input.value);
            if (!Number.isFinite(nextAxisValue)) return;
            const previousVec = [...(tuple as number[])] as [number, number, number];
            const nextVec = [...previousVec] as [number, number, number];
            nextVec[index] = nextAxisValue;
            events.onFieldCommit(sel.collection, sel.entry.id, path, previousVec, nextVec);
          });
          group.appendChild(input);
        }
        wrap.appendChild(group);
        break;
      }
      case "string-list":
      case "multi-select": {
        // Simplified: render as comma-separated text input
        const input = document.createElement("input");
        input.type = "text";
        input.value = Array.isArray(value) ? value.join(", ") : "";
        input.addEventListener("change", () => {
          const nextValue = input.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          events.onFieldCommit(sel.collection, sel.entry.id, path, value, nextValue);
        });
        wrap.appendChild(input);
        break;
      }
    }

    return wrap;
  }

  deleteBtn.addEventListener("click", () => {
    if (current) events.onDelete(current.collection, current.entry.id);
  });

  savePrefabBtn.addEventListener("click", () => events.onSavePrefab());

  function openInspector(): void {
    if (open) return;
    open = true;
    root.hidden = false;
  }

  function closeInspector(): void {
    if (!open) return;
    open = false;
    root.hidden = true;
  }

  return {
    setSelection(next) {
      current = next;
      savePrefabBtn.hidden = next === null;
      render();
    },
    open: openInspector,
    close: closeInspector,
    isOpen: () => open,
    dispose: () => root.remove(),
  };
}

function readAtPath(entry: Record<string, unknown>, path: string[]): unknown {
  let node: unknown = entry;
  for (const segment of path) {
    if (node == null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
}
