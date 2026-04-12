import "./style.css";

import type { Vec3 } from "../game/content/level";
import {
  createPreviewScene,
  type PreviewTransformPayload,
} from "./createPreviewScene";
import {
  collectionOrder,
  collectionSchemas,
  createCollectionEntry,
  getCollectionEntries,
  getCollectionItemTitle,
  getRootFieldDescriptors,
  rootSelectionLabels,
  type CollectionKey,
  type EditorFieldDescriptor,
  type RootSelectionKey,
  type TransformMode,
} from "../shared/objectSchema";
import { editorPrefabs } from "../shared/prefabs";
import {
  clearLevelEditorAutosave,
  DEFAULT_EDITOR_AUTOSAVE_ID,
  DEFAULT_EDITOR_DRAFT_ID,
  loadLevelEditorAutosave,
  saveLevelEditorDraft,
  saveLevelEditorAutosave,
  type LevelEditorAutosaveSnapshot,
} from "../game/content/serialized/draft";
import {
  cloneSerializedLevel,
  createEmptySerializedLevel,
  SERIALIZED_LEVEL_EXTENSION,
  type SerializedLevelDefinition,
  validateSerializedLevelDefinition,
} from "../game/content/serialized/schema";
import { serializedLevelLibrary } from "../game/content/serialized/registry";

type RootSelection =
  | { kind: "root"; target: RootSelectionKey }
  | { kind: "collection"; collection: CollectionKey; index: number };

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface FilePickerOpenOptions {
  excludeAcceptAllOption?: boolean;
  multiple?: boolean;
  types?: FilePickerAcceptType[];
}

interface FilePickerSaveOptions extends FilePickerOpenOptions {
  suggestedName?: string;
}

interface WritableFileLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFileLike>;
}

type WindowWithFileSystemAccess = Window &
  typeof globalThis & {
    showOpenFilePicker?: (options?: FilePickerOpenOptions) => Promise<FileHandleLike[]>;
    showSaveFilePicker?: (options?: FilePickerSaveOptions) => Promise<FileHandleLike>;
  };

interface EditorState {
  level: SerializedLevelDefinition;
  selection: RootSelection;
  stageSelectionToken: string | null;
  transformMode: TransformMode;
  snapEnabled: boolean;
  dirty: boolean;
  sourceLabel: string;
  workingFileHandle: FileHandleLike | null;
  workingFileName: string | null;
  autosaveSavedAtMs: number | null;
  autosavePending: boolean;
  recoverySnapshot: LevelEditorAutosaveSnapshot | null;
  status: { tone: "info" | "success" | "error"; message: string };
  validationMessage: string | null;
}

const app = document.querySelector<HTMLDivElement>("#editor-app");

if (!app) {
  throw new Error("Missing #editor-app root.");
}

const initialLevel = serializedLevelLibrary[0]?.serialized
  ? cloneSerializedLevel(serializedLevelLibrary[0].serialized)
  : createEmptySerializedLevel();
const initialRecoverySnapshot = loadLevelEditorAutosave();
const AUTOSAVE_DELAY_MS = 1400;
let autosaveTimeoutId: number | null = null;

const state: EditorState = {
  level: initialLevel,
  selection: { kind: "root", target: "level" },
  stageSelectionToken: "spawn",
  transformMode: "translate",
  snapEnabled: true,
  dirty: false,
  sourceLabel: serializedLevelLibrary[0]?.name ? `Built-in: ${serializedLevelLibrary[0].name}` : "New level",
  workingFileHandle: null,
  workingFileName: null,
  autosaveSavedAtMs: initialRecoverySnapshot?.savedAtMs ?? null,
  autosavePending: false,
  recoverySnapshot: initialRecoverySnapshot,
  status: {
    tone: initialRecoverySnapshot ? "info" : "info",
    message: initialRecoverySnapshot
      ? "Autosave recovery is available. Restore it or discard it before starting a new edit."
      : "Editor ready. Save drafts to browser storage, or open and save .level.json files directly when the browser allows it.",
  },
  validationMessage: null,
};

const LEVEL_FILE_TYPES: FilePickerAcceptType[] = [
  {
    description: "Got Motion levels",
    accept: {
      "application/json": [".json", SERIALIZED_LEVEL_EXTENSION],
    },
  },
];

app.innerHTML = `
  <main class="editor-shell">
    <header class="editor-toolbar">
      <div class="editor-toolbar__brand">
        <p class="editor-toolbar__eyebrow">External Tool</p>
        <h1>Got Motion Level Editor</h1>
        <p class="editor-toolbar__copy">Author serialized routes, validate them, then export or preview them in the runtime.</p>
      </div>
      <div class="editor-toolbar__actions">
        <label class="editor-toolbar__field">
          <span>Built-in Level</span>
          <select data-library-select></select>
        </label>
        <button type="button" data-action="new-level">New</button>
        <button type="button" data-action="open-file">Open File</button>
        <button type="button" data-action="save-file">Save File</button>
        <button type="button" data-action="save-draft">Save Draft</button>
        <button type="button" data-action="export-json">Download JSON</button>
        <button type="button" data-action="validate-level">Validate</button>
        <button type="button" data-action="test-in-game">Test In Game</button>
        <input type="file" accept=".json,.level.json,application/json" hidden data-file-input />
      </div>
    </header>
    <div class="editor-status" data-status></div>
    <section class="editor-recovery" data-recovery hidden></section>
    <section class="editor-workbench">
      <aside class="editor-panel editor-panel--left" data-sidebar></aside>
      <section class="editor-stage">
        <div class="editor-stage__controls">
          <div class="editor-stage__mode-group">
            <button type="button" data-stage-mode="translate">Move</button>
            <button type="button" data-stage-mode="rotate">Rotate</button>
            <button type="button" data-stage-mode="scale">Scale</button>
          </div>
          <div class="editor-stage__actions">
            <label class="editor-stage__snap">
              <input type="checkbox" data-stage-action="toggle-snap" checked />
              <span>Snap to grid</span>
            </label>
            <button type="button" data-stage-action="frame-selection">Frame Selection</button>
            <button type="button" data-stage-action="frame-route">Frame Route</button>
          </div>
          <div class="editor-stage__selection" data-stage-selection></div>
        </div>
        <div class="editor-stage__viewport" data-preview></div>
        <div class="editor-stage__footer">
          <div class="editor-stage__meta">
            <span data-source-label></span>
            <span data-dirty-flag></span>
          </div>
          <p class="editor-stage__hint">
            Orbit with mouse drag, zoom with wheel, click scene objects to select them. Saved
            <code>${SERIALIZED_LEVEL_EXTENSION}</code> files dropped into
            <code>src/game/content/serialized/levels</code> auto-load as extra campaign routes.
            Shortcuts: <code>W/E/R</code> switch transform mode, <code>F</code> frames selection,
            <code>Shift+F</code> frames the route, and <code>Arrows / PageUp / PageDown</code> nudge the
            selected object by the current grid step.
          </p>
          <div class="editor-stage__validation" data-validation></div>
        </div>
      </section>
      <aside class="editor-panel editor-panel--right" data-inspector></aside>
    </section>
  </main>
`;

const sidebar = app.querySelector<HTMLElement>("[data-sidebar]")!;
const inspector = app.querySelector<HTMLElement>("[data-inspector]")!;
const previewHost = app.querySelector<HTMLElement>("[data-preview]")!;
const librarySelect = app.querySelector<HTMLSelectElement>("[data-library-select]")!;
const fileInput = app.querySelector<HTMLInputElement>("[data-file-input]")!;
const statusRoot = app.querySelector<HTMLElement>("[data-status]")!;
const recoveryRoot = app.querySelector<HTMLElement>("[data-recovery]")!;
const validationRoot = app.querySelector<HTMLElement>("[data-validation]")!;
const sourceLabelRoot = app.querySelector<HTMLElement>("[data-source-label]")!;
const dirtyFlagRoot = app.querySelector<HTMLElement>("[data-dirty-flag]")!;
const stageSelectionRoot = app.querySelector<HTMLElement>("[data-stage-selection]")!;

function getFileSystemAccessWindow() {
  return window as WindowWithFileSystemAccess;
}

function supportsFileSystemAccess() {
  const pickerWindow = getFileSystemAccessWindow();
  return typeof pickerWindow.showOpenFilePicker === "function" && typeof pickerWindow.showSaveFilePicker === "function";
}

function getSerializedLevelFilename(levelId: string) {
  return `${levelId}${SERIALIZED_LEVEL_EXTENSION}`;
}

function createLevelJson() {
  return JSON.stringify(state.level, null, 2);
}

function formatAutosaveTimestamp(savedAtMs: number | null) {
  if (!savedAtMs) {
    return "none";
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(savedAtMs);
}

function getAutosaveSourceLabel(sourceLabel: string) {
  return sourceLabel.replace(/^Recovered Session:\s*/i, "");
}

function cancelAutosaveTimer() {
  if (autosaveTimeoutId !== null) {
    window.clearTimeout(autosaveTimeoutId);
    autosaveTimeoutId = null;
  }
}

function clearAutosaveState(clearStorage = true) {
  cancelAutosaveTimer();
  state.autosavePending = false;
  state.autosaveSavedAtMs = null;
  state.recoverySnapshot = null;

  if (clearStorage) {
    clearLevelEditorAutosave();
  }
}

function confirmDiscardChanges(actionLabel: string) {
  if (!state.dirty) {
    return true;
  }

  return window.confirm(`Discard unsaved changes before ${actionLabel}?`);
}

function getDefaultStageSelectionToken(selection: RootSelection): string | null {
  if (selection.kind === "collection") {
    return `${selection.collection}:${selection.index}`;
  }

  switch (selection.target) {
    case "goal":
      return "goal";
    case "level":
      return "spawn";
    default:
      return null;
  }
}

function setSelection(selection: RootSelection, stageToken?: string | null) {
  state.selection = selection;
  state.stageSelectionToken = stageToken === undefined ? getDefaultStageSelectionToken(selection) : stageToken;
}

const preview = createPreviewScene(
  previewHost,
  (selectionToken) => {
    if (selectionToken === "goal") {
      setSelection({ kind: "root", target: "goal" }, "goal");
    } else if (selectionToken === "spawn" || selectionToken === "default-checkpoint") {
      setSelection({ kind: "root", target: "level" }, selectionToken);
    } else {
      const [collection, rawIndex] = selectionToken.split(":");
      const index = Number(rawIndex);
      if (
        collection &&
        collectionOrder.includes(collection as CollectionKey) &&
        Number.isInteger(index) &&
        index >= 0
      ) {
        setSelection({ kind: "collection", collection: collection as CollectionKey, index }, selectionToken);
      }
    }
    render();
  },
  applyTransformCommit,
);

function createRenderPayload() {
  return JSON.stringify({
    mode: "editor",
    levelId: state.level.id,
    levelName: state.level.name,
    chapter: state.level.chapter,
    selected:
      state.selection.kind === "root"
        ? state.selection.target
        : `${state.selection.collection}:${state.selection.index}`,
    stageSelectionToken: state.stageSelectionToken,
    selectionAnchor: tokenToAnchor(currentSelectionToken()),
    transformMode: state.transformMode,
    snapEnabled: state.snapEnabled,
    dirty: state.dirty,
    sourceLabel: state.sourceLabel,
    workingFileName: state.workingFileName,
    directFileAccess: supportsFileSystemAccess(),
    validationMessage: state.validationMessage,
    autosave: {
      id: DEFAULT_EDITOR_AUTOSAVE_ID,
      pending: state.autosavePending,
      savedAtMs: state.autosaveSavedAtMs,
      recoveryAvailable: Boolean(state.recoverySnapshot),
      recoveryLevelId: state.recoverySnapshot?.level.id ?? null,
      recoverySourceLabel: state.recoverySnapshot?.sourceLabel ?? null,
    },
    counts: Object.fromEntries(
      collectionOrder.map((collection) => [collection, getCollectionEntries(state.level, collection).length]),
    ),
  });
}

(window as Window & { render_editor_to_text?: () => string; render_game_to_text?: () => string }).render_editor_to_text =
  createRenderPayload;
(window as Window & { render_editor_to_text?: () => string; render_game_to_text?: () => string }).render_game_to_text =
  createRenderPayload;

function setStatus(tone: EditorState["status"]["tone"], message: string) {
  state.status = { tone, message };
}

function flushAutosave() {
  cancelAutosaveTimer();

  if (!state.dirty) {
    state.autosavePending = false;
    return;
  }

  const snapshot = saveLevelEditorAutosave(state.level, {
    sourceLabel: getAutosaveSourceLabel(state.sourceLabel),
    workingFileName: state.workingFileName,
  });
  state.autosavePending = false;
  state.autosaveSavedAtMs = snapshot.savedAtMs;
  state.recoverySnapshot = snapshot;
}

function scheduleAutosave() {
  cancelAutosaveTimer();
  state.autosavePending = true;
  autosaveTimeoutId = window.setTimeout(() => {
    flushAutosave();
    render();
  }, AUTOSAVE_DELAY_MS);
}

function markDirty(message = "Unsaved changes.") {
  state.dirty = true;
  setStatus("info", message);
  scheduleAutosave();
}

function applyLoadedLevel(
  level: SerializedLevelDefinition,
  options: {
    sourceLabel: string;
    successMessage: string;
    workingFileHandle?: FileHandleLike | null;
    workingFileName?: string | null;
    dirty?: boolean;
    preserveAutosave?: boolean;
    autosaveSavedAtMs?: number | null;
  },
) {
  cancelAutosaveTimer();
  state.level = level;
  setSelection({ kind: "root", target: "level" });
  state.sourceLabel = options.sourceLabel;
  state.workingFileHandle = options.workingFileHandle ?? null;
  state.workingFileName = options.workingFileName ?? null;
  state.dirty = options.dirty ?? false;
  state.autosavePending = false;
  state.autosaveSavedAtMs = options.autosaveSavedAtMs ?? null;
  state.validationMessage = null;
  if (!options.preserveAutosave) {
    clearAutosaveState(true);
  }
  setStatus("success", options.successMessage);
}

function restoreRecoverySnapshot() {
  const snapshot = state.recoverySnapshot;
  if (!snapshot) {
    setStatus("info", "No recovery snapshot available.");
    render();
    return;
  }

  applyLoadedLevel(cloneSerializedLevel(snapshot.level), {
    sourceLabel: `Recovered Session: ${snapshot.sourceLabel}`,
    successMessage: `Recovered autosave from ${formatAutosaveTimestamp(snapshot.savedAtMs)}.`,
    workingFileHandle: null,
    workingFileName: snapshot.workingFileName,
    dirty: true,
    preserveAutosave: true,
    autosaveSavedAtMs: snapshot.savedAtMs,
  });
  state.recoverySnapshot = snapshot;
  render();
}

function discardRecoverySnapshot() {
  if (!state.recoverySnapshot) {
    setStatus("info", "No recovery snapshot available.");
    render();
    return;
  }

  clearAutosaveState(true);
  if (!state.dirty) {
    state.sourceLabel = serializedLevelLibrary[0]?.name ? `Built-in: ${serializedLevelLibrary[0].name}` : "New level";
    state.workingFileName = null;
  }
  setStatus("info", "Discarded the autosaved recovery snapshot.");
  render();
}

function getValueAtPath(target: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((value, segment) => {
    if (value && typeof value === "object") {
      return (value as Record<string, unknown>)[segment];
    }
    return undefined;
  }, target);
}

function setValueAtPath(target: unknown, path: string, nextValue: unknown) {
  const segments = path.split(".");
  const finalSegment = segments.pop();
  if (!finalSegment) {
    return;
  }

  let cursor = target as Record<string, unknown>;
  segments.forEach((segment) => {
    const next = cursor[segment];
    if (next && typeof next === "object") {
      cursor = next as Record<string, unknown>;
      return;
    }
    cursor[segment] = {};
    cursor = cursor[segment] as Record<string, unknown>;
  });

  cursor[finalSegment] = nextValue;
}

function normalizeSelection() {
  if (state.selection.kind === "collection") {
    const entries = getCollectionEntries(state.level, state.selection.collection);
    if (entries.length === 0) {
      setSelection({ kind: "root", target: "level" });
      return;
    }
    if (state.selection.index >= entries.length) {
      setSelection({
        kind: "collection",
        collection: state.selection.collection,
        index: entries.length - 1,
      });
    }
  }
}

function currentSelectionToken() {
  return state.stageSelectionToken ?? getDefaultStageSelectionToken(state.selection);
}

function getInspectorTarget(): { target: unknown; fields: EditorFieldDescriptor[]; label: string } {
  if (state.selection.kind === "root") {
    return {
      target: state.level,
      fields: getRootFieldDescriptors(state.selection.target),
      label: rootSelectionLabels[state.selection.target],
    };
  }

  const entry = getCollectionEntries(state.level, state.selection.collection)[state.selection.index];
  return {
    target: entry,
    fields: collectionSchemas[state.selection.collection].fields,
    label: `${collectionSchemas[state.selection.collection].label} / ${getCollectionItemTitle(
      state.selection.collection,
      entry,
      state.selection.index,
    )}`,
  };
}

function addVec3(base: Vec3, delta: Vec3): Vec3 {
  return [
    Number((base[0] + delta[0]).toFixed(2)),
    Number((base[1] + delta[1]).toFixed(2)),
    Number((base[2] + delta[2]).toFixed(2)),
  ];
}

function tokenToAnchor(token: string | null): Vec3 | null {
  if (!token) {
    return null;
  }

  if (token === "spawn") {
    return [...state.level.start];
  }

  if (token === "default-checkpoint") {
    return [...state.level.checkpoint];
  }

  if (token === "goal") {
    return [...state.level.goal.position];
  }

  const [collection, rawIndex] = token.split(":");
  const index = Number(rawIndex);
  if (!collection || !collectionOrder.includes(collection as CollectionKey) || !Number.isInteger(index)) {
    return null;
  }

  const entry = getCollectionEntries(state.level, collection as CollectionKey)[index] as Record<string, unknown> | undefined;
  if (!entry) {
    return null;
  }

  if (Array.isArray(entry.position)) {
    return [...(entry.position as Vec3)];
  }

  if (Array.isArray(entry.basePosition)) {
    return [...(entry.basePosition as Vec3)];
  }

  if (Array.isArray(entry.min) && Array.isArray(entry.max)) {
    const min = entry.min as Vec3;
    const max = entry.max as Vec3;
    return [
      Number(((min[0] + max[0]) * 0.5).toFixed(2)),
      Number(((min[1] + max[1]) * 0.5).toFixed(2)),
      Number(((min[2] + max[2]) * 0.5).toFixed(2)),
    ];
  }

  return null;
}

function getPrefabAnchor() {
  return tokenToAnchor(currentSelectionToken()) ?? [...state.level.editor.cameraTarget];
}

function applyTransformCommit(selectionToken: string, payload: PreviewTransformPayload) {
  if (selectionToken === "spawn" && payload.position) {
    state.level.start = payload.position;
    markDirty("Spawn moved in the stage.");
    render();
    return;
  }

  if (selectionToken === "default-checkpoint" && payload.position) {
    state.level.checkpoint = payload.position;
    markDirty("Default checkpoint moved in the stage.");
    render();
    return;
  }

  if (selectionToken === "goal") {
    if (payload.position) {
      state.level.goal.position = payload.position;
    }
    if (typeof payload.radius === "number") {
      state.level.goal.radius = payload.radius;
    }
    markDirty("Goal updated from the stage.");
    render();
    return;
  }

  const [collection, rawIndex] = selectionToken.split(":");
  const index = Number(rawIndex);
  if (!collection || !collectionOrder.includes(collection as CollectionKey) || !Number.isInteger(index)) {
    return;
  }

  const entry = getCollectionEntries(state.level, collection as CollectionKey)[index] as Record<string, unknown> | undefined;
  if (!entry) {
    return;
  }

  if (payload.position) {
    if ("position" in entry) {
      entry.position = payload.position;
    } else if ("basePosition" in entry) {
      entry.basePosition = payload.position;
    }
  }

  if (payload.size && "size" in entry) {
    entry.size = payload.size;
  }

  if (payload.rotation && ("rotation" in entry || collection === "platforms" || collection === "trapdoors")) {
    entry.rotation = payload.rotation;
  }

  if (typeof payload.radius === "number" && "radius" in entry) {
    entry.radius = payload.radius;
  }

  if (payload.min && payload.max && collection === "hazards") {
    entry.min = payload.min;
    entry.max = payload.max;
  }

  markDirty("Stage transform applied.");
  render();
}

function nudgeSelection(delta: Vec3) {
  const token = currentSelectionToken();
  if (!token) {
    return;
  }

  if (token === "spawn") {
    state.level.start = addVec3(state.level.start, delta);
  } else if (token === "default-checkpoint") {
    state.level.checkpoint = addVec3(state.level.checkpoint, delta);
  } else if (token === "goal") {
    state.level.goal.position = addVec3(state.level.goal.position, delta);
  } else {
    const [collection, rawIndex] = token.split(":");
    const index = Number(rawIndex);
    if (!collection || !collectionOrder.includes(collection as CollectionKey) || !Number.isInteger(index)) {
      return;
    }

    const entry = getCollectionEntries(state.level, collection as CollectionKey)[index] as Record<string, unknown> | undefined;
    if (!entry) {
      return;
    }

    if (Array.isArray(entry.position)) {
      entry.position = addVec3(entry.position as Vec3, delta);
    } else if (Array.isArray(entry.basePosition)) {
      entry.basePosition = addVec3(entry.basePosition as Vec3, delta);
    } else if (Array.isArray(entry.min) && Array.isArray(entry.max)) {
      entry.min = addVec3(entry.min as Vec3, delta);
      entry.max = addVec3(entry.max as Vec3, delta);
    } else {
      return;
    }
  }

  markDirty("Selection nudged by grid step.");
  render();
}

function frameSelection() {
  const target = preview.frameSelection();
  if (!target) {
    setStatus("info", "Nothing selected to frame.");
    render();
    return;
  }
  setStatus("info", "Framed current selection.");
  render();
}

function frameRoute() {
  const target = preview.frameLevel();
  if (!target) {
    setStatus("info", "Nothing in the route to frame yet.");
    render();
    return;
  }
  setStatus("info", "Framed the full route.");
  render();
}

function cloneSelection() {
  if (state.selection.kind !== "collection") {
    return;
  }

  const entries = getCollectionEntries(state.level, state.selection.collection);
  const entry = structuredClone(entries[state.selection.index]);
  if (entry && typeof entry === "object" && "id" in (entry as Record<string, unknown>)) {
    (entry as Record<string, unknown>).id = `${String((entry as Record<string, unknown>).id)}-copy`;
  }
  entries.splice(state.selection.index + 1, 0, entry);
  setSelection({
    kind: "collection",
    collection: state.selection.collection,
    index: state.selection.index + 1,
  });
  markDirty("Duplicated selected object.");
  render();
}

function deleteSelection() {
  if (state.selection.kind !== "collection") {
    return;
  }

  const entries = getCollectionEntries(state.level, state.selection.collection);
  entries.splice(state.selection.index, 1);
  markDirty("Deleted selected object.");
  normalizeSelection();
  render();
}

function addCollectionEntry(collection: CollectionKey) {
  const entries = getCollectionEntries(state.level, collection);
  entries.push(createCollectionEntry(state.level, collection));
  setSelection({ kind: "collection", collection, index: entries.length - 1 });
  markDirty(`${collectionSchemas[collection].label} entry added.`);
  render();
}

function validateCurrentLevel() {
  try {
    validateSerializedLevelDefinition(state.level);
    state.validationMessage = "Level validates cleanly and can load in the runtime.";
    setStatus("success", "Validation passed.");
    return true;
  } catch (error) {
    state.validationMessage = error instanceof Error ? error.message : String(error);
    setStatus("error", "Validation failed. Review the inspector and status panel.");
    return false;
  }
}

function exportLevelJson() {
  const validated = validateCurrentLevel();
  render();
  if (!validated) {
    return;
  }

  const blob = new Blob([createLevelJson()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = getSerializedLevelFilename(state.level.id);
  anchor.click();
  URL.revokeObjectURL(url);
  state.dirty = false;
  clearAutosaveState(true);
  setStatus("success", `Exported ${anchor.download}. Save it under src/game/content/serialized/levels to auto-load it.`);
  render();
}

async function writeLevelToHandle(fileHandle: FileHandleLike) {
  const writable = await fileHandle.createWritable();
  await writable.write(createLevelJson());
  await writable.close();
  state.workingFileHandle = fileHandle;
  state.workingFileName = fileHandle.name;
  state.sourceLabel = `Workspace File: ${fileHandle.name}`;
  state.dirty = false;
  clearAutosaveState(true);
}

async function saveWorkspaceFile() {
  const validated = validateCurrentLevel();
  render();
  if (!validated) {
    return;
  }

  if (!supportsFileSystemAccess()) {
    exportLevelJson();
    return;
  }

  const pickerWindow = getFileSystemAccessWindow();

  try {
    const fileHandle =
      state.workingFileHandle ??
      (await pickerWindow.showSaveFilePicker?.({
        suggestedName: state.workingFileName ?? getSerializedLevelFilename(state.level.id),
        types: LEVEL_FILE_TYPES,
      }));

    if (!fileHandle) {
      setStatus("info", "Save cancelled.");
      render();
      return;
    }

    await writeLevelToHandle(fileHandle);
    setStatus("success", `Saved ${fileHandle.name}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("abort")) {
      setStatus("info", "Save cancelled.");
    } else {
      setStatus("error", `Failed to save file: ${message}`);
    }
  }

  render();
}

function saveDraft() {
  const validated = validateCurrentLevel();
  render();
  if (!validated) {
    return;
  }
  saveLevelEditorDraft(state.level);
  state.dirty = false;
  clearAutosaveState(true);
  setStatus("success", `Draft saved to browser storage as ${DEFAULT_EDITOR_DRAFT_ID}.`);
  render();
}

function buildPreviewUrl() {
  const previewUrl = new URL(window.location.href);
  previewUrl.pathname = previewUrl.pathname.replace(/editor\.html$/, "");
  previewUrl.search = `?draftLevel=${DEFAULT_EDITOR_DRAFT_ID}`;
  previewUrl.hash = "";
  return previewUrl.toString();
}

function testInGame() {
  saveDraft();
  if (state.validationMessage?.startsWith("Serialized level validation failed")) {
    return;
  }
  window.open(buildPreviewUrl(), "_blank", "noopener");
}

async function openFile(file: File) {
  try {
    const raw = JSON.parse(await file.text()) as unknown;
    applyLoadedLevel(cloneSerializedLevel(validateSerializedLevelDefinition(raw)), {
      sourceLabel: `Imported File: ${file.name}`,
      successMessage: `Loaded ${file.name}.`,
      workingFileHandle: null,
      workingFileName: file.name,
    });
    render();
  } catch (error) {
    setStatus("error", error instanceof Error ? error.message : "Failed to open JSON file.");
    render();
  }
}

async function openWorkspaceFile() {
  const pickerWindow = getFileSystemAccessWindow();
  if (!supportsFileSystemAccess() || !pickerWindow.showOpenFilePicker) {
    fileInput.click();
    return;
  }

  try {
    const [fileHandle] = await pickerWindow.showOpenFilePicker({
      multiple: false,
      types: LEVEL_FILE_TYPES,
    });

    if (!fileHandle) {
      setStatus("info", "Open cancelled.");
      render();
      return;
    }

    const file = await fileHandle.getFile();
    const raw = JSON.parse(await file.text()) as unknown;
    applyLoadedLevel(cloneSerializedLevel(validateSerializedLevelDefinition(raw)), {
      sourceLabel: `Workspace File: ${fileHandle.name}`,
      successMessage: `Loaded ${fileHandle.name}.`,
      workingFileHandle: fileHandle,
      workingFileName: fileHandle.name,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("abort")) {
      setStatus("info", "Open cancelled.");
    } else {
      setStatus("error", `Failed to open file: ${message}`);
    }
  }

  render();
}

function loadBuiltInLevel(levelId: string) {
  if (!confirmDiscardChanges("loading a built-in route")) {
    render();
    return;
  }

  const next = serializedLevelLibrary.find((entry) => entry.id === levelId)?.serialized;
  if (!next) {
    return;
  }

  const entry = serializedLevelLibrary.find((item) => item.id === levelId);
  applyLoadedLevel(cloneSerializedLevel(next), {
    sourceLabel: entry?.name ? `Built-in: ${entry.name}` : "Built-in level",
    successMessage: `Loaded built-in route ${next.name}.`,
    workingFileHandle: null,
    workingFileName: null,
  });
  render();
}

function handleFieldChange(path: string, descriptor: EditorFieldDescriptor, rawValue: string, optionValue?: string) {
  let nextValue: unknown = rawValue;

  if (descriptor.type === "number") {
    nextValue = rawValue === "" ? 0 : Number(rawValue);
  } else if (descriptor.type === "vec3") {
    const current = (getValueAtPath(state.selection.kind === "root" ? state.level : getInspectorTarget().target, path) ??
      [0, 0, 0]) as number[];
    const vec = [...current] as [number, number, number];
    const vectorIndex = Number(optionValue);
    vec[vectorIndex] = rawValue === "" ? 0 : Number(rawValue);
    nextValue = vec;
  } else if (descriptor.type === "string-list") {
    nextValue = rawValue
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  } else if (descriptor.type === "multi-select") {
    const current = new Set((getValueAtPath(state.level, path) as string[] | undefined) ?? []);
    if (rawValue === "true") {
      current.add(optionValue ?? "");
    } else {
      current.delete(optionValue ?? "");
    }
    nextValue = [...current].filter(Boolean);
  }

  const target = state.selection.kind === "root" ? state.level : getInspectorTarget().target;
  setValueAtPath(target, path, nextValue);
  markDirty("Inspector value updated.");
  render();
}

function renderField(target: unknown, descriptor: EditorFieldDescriptor) {
  const value = getValueAtPath(target, descriptor.path);
  const fieldId = `field-${descriptor.path.replace(/[^\w]+/g, "-")}`;

  if (descriptor.type === "textarea") {
    return `
      <label class="editor-field" for="${fieldId}">
        <span>${descriptor.label}</span>
        <textarea id="${fieldId}" data-field-path="${descriptor.path}" data-field-type="${descriptor.type}">${String(value ?? "")}</textarea>
      </label>
    `;
  }

  if (descriptor.type === "vec3") {
    const vec = Array.isArray(value) ? value : [0, 0, 0];
    return `
      <fieldset class="editor-field editor-field--vec3">
        <legend>${descriptor.label}</legend>
        ${[0, 1, 2]
          .map(
            (index) => `
              <label>
                <span>${["X", "Y", "Z"][index]}</span>
                <input
                  type="number"
                  step="${descriptor.step ?? 0.1}"
                  value="${Number(vec[index] ?? 0)}"
                  data-field-path="${descriptor.path}"
                  data-field-type="${descriptor.type}"
                  data-field-index="${index}"
                />
              </label>
            `,
          )
          .join("")}
      </fieldset>
    `;
  }

  if (descriptor.type === "select") {
    return `
      <label class="editor-field" for="${fieldId}">
        <span>${descriptor.label}</span>
        <select id="${fieldId}" data-field-path="${descriptor.path}" data-field-type="${descriptor.type}">
          ${(descriptor.options ?? [])
            .map(
              (option) =>
                `<option value="${option.value}" ${option.value === value ? "selected" : ""}>${option.label}</option>`,
            )
            .join("")}
        </select>
      </label>
    `;
  }

  if (descriptor.type === "multi-select") {
    const values = new Set(Array.isArray(value) ? (value as string[]) : []);
    return `
      <fieldset class="editor-field editor-field--multi">
        <legend>${descriptor.label}</legend>
        ${(descriptor.options ?? [])
          .map(
            (option) => `
              <label class="editor-checkbox">
                <input
                  type="checkbox"
                  data-field-path="${descriptor.path}"
                  data-field-type="${descriptor.type}"
                  data-field-option="${option.value}"
                  ${values.has(option.value) ? "checked" : ""}
                />
                <span>${option.label}</span>
              </label>
            `,
          )
          .join("")}
      </fieldset>
    `;
  }

  const inputType = descriptor.type === "color" ? "color" : descriptor.type === "number" ? "number" : "text";
  const inputValue =
    descriptor.type === "string-list"
      ? Array.isArray(value)
        ? (value as string[]).join(", ")
        : ""
      : String(value ?? "");

  return `
    <label class="editor-field" for="${fieldId}">
      <span>${descriptor.label}</span>
      <input
        id="${fieldId}"
        type="${inputType}"
        value="${inputValue}"
        ${descriptor.step !== undefined ? `step="${descriptor.step}"` : ""}
        ${descriptor.min !== undefined ? `min="${descriptor.min}"` : ""}
        ${descriptor.placeholder ? `placeholder="${descriptor.placeholder}"` : ""}
        data-field-path="${descriptor.path}"
        data-field-type="${descriptor.type}"
      />
    </label>
  `;
}

function renderSidebar() {
  const prefabCategories = [...new Set(editorPrefabs.map((prefab) => prefab.category))];

  sidebar.innerHTML = `
    <div class="editor-panel__section">
      <h2>Route Sections</h2>
      <div class="editor-root-list">
        ${(Object.keys(rootSelectionLabels) as RootSelectionKey[])
          .map(
            (key) => `
              <button
                type="button"
                class="editor-nav-button ${state.selection.kind === "root" && state.selection.target === key ? "is-selected" : ""}"
                data-root-select="${key}"
              >
                ${rootSelectionLabels[key]}
              </button>
            `,
          )
          .join("")}
      </div>
    </div>
    <div class="editor-panel__section">
      <h2>Prefabs</h2>
      <div class="editor-prefab-groups">
        ${prefabCategories
          .map(
            (category) => `
              <section class="editor-prefab-group">
                <p class="editor-panel__eyebrow">${category}</p>
                <div class="editor-prefab-list">
                  ${editorPrefabs
                    .filter((prefab) => prefab.category === category)
                    .map(
                      (prefab) => `
                        <button type="button" class="editor-prefab-card" data-apply-prefab="${prefab.id}">
                          <strong>${prefab.label}</strong>
                          <span>${prefab.description}</span>
                        </button>
                      `,
                    )
                    .join("")}
                </div>
              </section>
            `,
          )
          .join("")}
      </div>
    </div>
    <div class="editor-panel__section">
      <h2>Objects</h2>
      ${collectionOrder
        .map((collection) => {
          const entries = getCollectionEntries(state.level, collection);
          return `
            <section class="editor-collection-card">
              <header>
                <div>
                  <strong>${collectionSchemas[collection].label}</strong>
                  <span>${entries.length} placed</span>
                </div>
                <button type="button" data-add-collection="${collection}">Add</button>
              </header>
              <div class="editor-collection-list">
                ${
                  entries.length === 0
                    ? `<p class="editor-empty">No entries yet.</p>`
                    : entries
                        .map(
                          (entry, index) => `
                            <button
                              type="button"
                              class="editor-nav-button ${
                                state.selection.kind === "collection" &&
                                state.selection.collection === collection &&
                                state.selection.index === index
                                  ? "is-selected"
                                  : ""
                              }"
                              data-collection-select="${collection}"
                              data-collection-index="${index}"
                            >
                              ${getCollectionItemTitle(collection, entry, index)}
                            </button>
                          `,
                        )
                        .join("")
                }
              </div>
            </section>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderInspector() {
  const { target, fields, label } = getInspectorTarget();
  inspector.innerHTML = `
    <div class="editor-panel__section">
      <div class="editor-inspector__header">
        <div>
          <p class="editor-panel__eyebrow">Inspector</p>
          <h2>${label}</h2>
        </div>
        ${
          state.selection.kind === "collection"
            ? `
              <div class="editor-inspector__actions">
                <button type="button" data-action="duplicate-selection">Duplicate</button>
                <button type="button" data-action="delete-selection" class="is-danger">Delete</button>
              </div>
            `
            : ""
        }
      </div>
      <div class="editor-inspector__fields">
        ${fields.map((descriptor) => renderField(target, descriptor)).join("")}
      </div>
    </div>
  `;
}

function renderToolbar() {
  librarySelect.innerHTML = serializedLevelLibrary
    .map(
      (entry) =>
        `<option value="${entry.id}" ${entry.id === state.level.id ? "selected" : ""}>${entry.name} (${entry.chapter})</option>`,
    )
    .join("");

  statusRoot.dataset.tone = state.status.tone;
  statusRoot.textContent = state.status.message;
  if (state.recoverySnapshot) {
    recoveryRoot.hidden = false;
    recoveryRoot.innerHTML = `
      <div class="editor-recovery__copy">
        <strong>Recovery found.</strong>
        <span>
          ${state.recoverySnapshot.level.name} from ${formatAutosaveTimestamp(state.recoverySnapshot.savedAtMs)}
          (${state.recoverySnapshot.sourceLabel}).
        </span>
      </div>
      <div class="editor-recovery__actions">
        <button type="button" data-action="restore-recovery">Restore</button>
        <button type="button" data-action="discard-recovery">Discard</button>
      </div>
    `;
  } else {
    recoveryRoot.hidden = true;
    recoveryRoot.innerHTML = "";
  }
  validationRoot.textContent = state.validationMessage ?? "Validation has not been run yet.";
  validationRoot.dataset.tone = state.validationMessage?.includes("failed") ? "error" : "neutral";
  sourceLabelRoot.textContent = state.sourceLabel;
  dirtyFlagRoot.textContent = state.dirty ? "Dirty" : "Saved";
  dirtyFlagRoot.dataset.dirty = String(state.dirty);
  stageSelectionRoot.innerHTML = `
    <span>Selection: <strong>${currentSelectionToken() ?? "none"}</strong></span>
    <span>Mode: <strong>${state.transformMode}</strong></span>
    <span>Grid: <strong>${state.level.editor.gridSize.toFixed(2)}</strong></span>
    <span>Snap: <strong>${state.snapEnabled ? "on" : "off"}</strong></span>
    <span>Autosave: <strong>${state.autosavePending ? "pending" : formatAutosaveTimestamp(state.autosaveSavedAtMs)}</strong></span>
  `;

  document.querySelectorAll<HTMLElement>("[data-stage-mode]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.stageMode === state.transformMode);
  });

  const snapToggle = document.querySelector<HTMLInputElement>("[data-stage-action=\"toggle-snap\"]");
  if (snapToggle) {
    snapToggle.checked = state.snapEnabled;
  }

  const saveButton = document.querySelector<HTMLButtonElement>("[data-action=\"save-file\"]");
  if (saveButton) {
    saveButton.textContent = state.workingFileHandle ? "Save File" : "Save As";
    saveButton.title = supportsFileSystemAccess()
      ? state.workingFileHandle
        ? `Save back to ${state.workingFileName ?? "current file"}`
        : "Choose a .level.json file and save directly from the editor"
      : "This browser does not expose direct file save. Use Download JSON instead.";
  }
}

function render() {
  normalizeSelection();
  renderToolbar();
  renderSidebar();
  renderInspector();
  preview.render(state.level, {
    selectedToken: currentSelectionToken(),
    transformMode: state.transformMode,
    snapEnabled: state.snapEnabled,
    snapStep: state.level.editor.gridSize,
  });
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement | null;
  if (!target) {
    return;
  }

  const rootSelect = target.closest<HTMLElement>("[data-root-select]");
  if (rootSelect) {
    setSelection({ kind: "root", target: rootSelect.dataset.rootSelect as RootSelectionKey });
    render();
    return;
  }

  const collectionSelect = target.closest<HTMLElement>("[data-collection-select]");
  if (collectionSelect) {
    setSelection({
      kind: "collection",
      collection: collectionSelect.dataset.collectionSelect as CollectionKey,
      index: Number(collectionSelect.dataset.collectionIndex),
    });
    render();
    return;
  }

  const addCollection = target.closest<HTMLElement>("[data-add-collection]");
  if (addCollection) {
    addCollectionEntry(addCollection.dataset.addCollection as CollectionKey);
    return;
  }

  const prefabButton = target.closest<HTMLElement>("[data-apply-prefab]");
  if (prefabButton) {
    const prefab = editorPrefabs.find((entry) => entry.id === prefabButton.dataset.applyPrefab);
    if (!prefab) {
      return;
    }
    const focusToken = prefab.apply(state.level, getPrefabAnchor());
    if (focusToken) {
      const [collection, rawIndex] = focusToken.split(":");
      const index = Number(rawIndex);
      if (collectionOrder.includes(collection as CollectionKey) && Number.isInteger(index)) {
        setSelection({ kind: "collection", collection: collection as CollectionKey, index }, focusToken);
      }
    }
    markDirty(`${prefab.label} prefab applied.`);
    render();
    return;
  }

  const stageAction = target.closest<HTMLElement>("[data-stage-action]");
  if (stageAction) {
    switch (stageAction.dataset.stageAction) {
      case "frame-selection":
        frameSelection();
        return;
      case "frame-route":
        frameRoute();
        return;
      case "toggle-snap":
        state.snapEnabled = !state.snapEnabled;
        setStatus("info", state.snapEnabled ? "Grid snapping enabled." : "Grid snapping disabled.");
        render();
        return;
      default:
        break;
    }
  }

  const stageMode = target.closest<HTMLElement>("[data-stage-mode]");
  if (stageMode?.dataset.stageMode) {
    state.transformMode = stageMode.dataset.stageMode as TransformMode;
    setStatus("info", `Transform mode set to ${state.transformMode}.`);
    render();
    return;
  }

  const actionButton = target.closest<HTMLElement>("[data-action]");
  if (!actionButton) {
    return;
  }

  const action = actionButton.dataset.action;
  switch (action) {
    case "restore-recovery":
      restoreRecoverySnapshot();
      return;
    case "discard-recovery":
      discardRecoverySnapshot();
      return;
    case "new-level":
      if (!confirmDiscardChanges("creating a new level")) {
        return;
      }
      clearAutosaveState(true);
      state.level = createEmptySerializedLevel();
      setSelection({ kind: "root", target: "level" });
      state.dirty = true;
      state.sourceLabel = "New level";
      state.workingFileHandle = null;
      state.workingFileName = null;
      state.autosaveSavedAtMs = null;
      state.validationMessage = null;
      setStatus("info", "Created a fresh custom level.");
      scheduleAutosave();
      render();
      return;
    case "open-file":
      if (!confirmDiscardChanges("opening another file")) {
        return;
      }
      if (supportsFileSystemAccess()) {
        void openWorkspaceFile();
      } else {
        fileInput.click();
      }
      return;
    case "save-file":
      void saveWorkspaceFile();
      return;
    case "save-draft":
      saveDraft();
      return;
    case "export-json":
      exportLevelJson();
      return;
    case "validate-level":
      validateCurrentLevel();
      render();
      return;
    case "test-in-game":
      testInGame();
      return;
    case "duplicate-selection":
      cloneSelection();
      return;
    case "delete-selection":
      deleteSelection();
      return;
    default:
      return;
  }
});

app.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  if (!target?.dataset.fieldPath || !target.dataset.fieldType) {
    return;
  }

  if (target instanceof HTMLInputElement && target.type === "checkbox") {
    handleFieldChange(
      target.dataset.fieldPath,
      { path: target.dataset.fieldPath, label: "", type: target.dataset.fieldType as EditorFieldDescriptor["type"] },
      String(target.checked),
      target.dataset.fieldOption,
    );
    return;
  }

  const descriptorType = target.dataset.fieldType as EditorFieldDescriptor["type"];
  handleFieldChange(
    target.dataset.fieldPath,
    { path: target.dataset.fieldPath, label: "", type: descriptorType },
    target.value,
    target.dataset.fieldIndex,
  );
});

window.addEventListener("keydown", (event) => {
  const active = document.activeElement;
  const typingInField =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement;

  if (typingInField) {
    return;
  }

  if ((event.key === "Delete" || event.key === "Backspace") && state.selection.kind === "collection") {
    event.preventDefault();
    deleteSelection();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    cloneSelection();
    return;
  }

  if (event.key.toLowerCase() === "w") {
    event.preventDefault();
    state.transformMode = "translate";
    setStatus("info", "Transform mode set to translate.");
    render();
    return;
  }

  if (event.key.toLowerCase() === "e") {
    event.preventDefault();
    state.transformMode = "rotate";
    setStatus("info", "Transform mode set to rotate.");
    render();
    return;
  }

  if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    state.transformMode = "scale";
    setStatus("info", "Transform mode set to scale.");
    render();
    return;
  }

  if (event.key.toLowerCase() === "f") {
    event.preventDefault();
    if (event.shiftKey) {
      frameRoute();
    } else {
      frameSelection();
    }
    return;
  }

  const step = state.snapEnabled ? state.level.editor.gridSize : 0.5;
  switch (event.key) {
    case "ArrowLeft":
      event.preventDefault();
      nudgeSelection([-step, 0, 0]);
      return;
    case "ArrowRight":
      event.preventDefault();
      nudgeSelection([step, 0, 0]);
      return;
    case "ArrowUp":
      event.preventDefault();
      nudgeSelection([0, 0, -step]);
      return;
    case "ArrowDown":
      event.preventDefault();
      nudgeSelection([0, 0, step]);
      return;
    case "PageUp":
      event.preventDefault();
      nudgeSelection([0, step, 0]);
      return;
    case "PageDown":
      event.preventDefault();
      nudgeSelection([0, -step, 0]);
      return;
    default:
      return;
  }
});

librarySelect.addEventListener("change", () => {
  loadBuiltInLevel(librarySelect.value);
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) {
    void openFile(file);
  }
  fileInput.value = "";
});

window.addEventListener("pagehide", () => {
  flushAutosave();
});

window.addEventListener("beforeunload", (event) => {
  if (!state.dirty) {
    return;
  }

  flushAutosave();
  event.preventDefault();
  event.returnValue = "";
});

render();
