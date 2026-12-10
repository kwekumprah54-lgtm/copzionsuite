export type SavePhase = 'idle' | 'saving' | 'saved';

export interface SaveIndicatorState {
  phase: SavePhase;
  label: string;
  activeCount: number;
}

type SaveListener = (state: SaveIndicatorState) => void;

const listeners = new Set<SaveListener>();
const stack: Array<{ id: number; label: string }> = [];

let nextId = 1;
let savingStartedAt = 0;
let settleTimer: number | null = null;
let dismissTimer: number | null = null;

let currentState: SaveIndicatorState = {
  phase: 'idle',
  label: 'Saving...',
  activeCount: 0,
};

function clearTimers() {
  if (settleTimer !== null) {
    window.clearTimeout(settleTimer);
    settleTimer = null;
  }
  if (dismissTimer !== null) {
    window.clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

function emit(next: SaveIndicatorState) {
  currentState = next;
  listeners.forEach((listener) => {
    try {
      listener(currentState);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getSaveIndicatorState(): SaveIndicatorState {
  return currentState;
}

export function subscribeSaveIndicator(listener: SaveListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function beginSave(label: string): number {
  clearTimers();
  const id = nextId++;
  if (stack.length === 0) {
    savingStartedAt = Date.now();
  }
  stack.push({ id, label });
  emit({
    phase: 'saving',
    label: stack[0].label,
    activeCount: stack.length,
  });
  return id;
}

function completeSave(id: number, succeeded: boolean) {
  const idx = stack.findIndex((item) => item.id === id);
  const completedLabel = idx >= 0 ? stack[idx].label : currentState.label;
  if (idx >= 0) {
    stack.splice(idx, 1);
  }

  if (stack.length > 0) {
    emit({
      phase: 'saving',
      label: stack[0].label,
      activeCount: stack.length,
    });
    return;
  }

  if (!succeeded) {
    clearTimers();
    emit({
      phase: 'idle',
      label: '',
      activeCount: 0,
    });
    return;
  }

  const elapsed = Date.now() - savingStartedAt;
  const remainingMinSpinMs = Math.max(0, 260 - elapsed);
  const savedLabel = completedLabel.replace(/\.+$/, '');

  const enterSavedPhase = () => {
    emit({
      phase: 'saved',
      label: savedLabel,
      activeCount: 0,
    });
    dismissTimer = window.setTimeout(() => {
      dismissTimer = null;
      if (stack.length === 0) {
        emit({
          phase: 'idle',
          label: '',
          activeCount: 0,
        });
      }
    }, 680);
  };

  if (remainingMinSpinMs > 0) {
    settleTimer = window.setTimeout(() => {
      settleTimer = null;
      if (stack.length === 0) {
        enterSavedPhase();
      }
    }, remainingMinSpinMs);
  } else {
    enterSavedPhase();
  }
}

export async function withSaveLoader<T>(label: string, task: () => Promise<T>): Promise<T> {
  const id = beginSave(label);
  let succeeded = false;
  try {
    const result = await task();
    succeeded = true;
    return result;
  } finally {
    completeSave(id, succeeded);
  }
}
