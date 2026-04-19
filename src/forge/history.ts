import type { CommandStackHandle, HistoryEntry } from "./commands";

export interface HistoryView {
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
}

export interface HistoryControllerHandle {
  getView(): HistoryView;
  jumpBy(offset: number): void;
  onChange(listener: (view: HistoryView) => void): () => void;
  emit(): void;
  dispose(): void;
}

export function createHistoryController(stack: CommandStackHandle): HistoryControllerHandle {
  const listeners = new Set<(view: HistoryView) => void>();

  function getView(): HistoryView {
    return stack.getHistory();
  }

  function emit(): void {
    const view = getView();
    for (const l of listeners) l(view);
  }

  return {
    getView,
    jumpBy(offset) {
      stack.jumpTo(offset);
      emit();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit,
    dispose() {
      listeners.clear();
    },
  };
}
