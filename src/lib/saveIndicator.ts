export type SavePhase = 'idle' | 'saving' | 'saved';

export interface SaveIndicatorState {
  phase: SavePhase;
  label: string;
  activeCount: number;
}

export interface SaveLoaderOptions {
  /** Maximum duration in ms before a stalled save entry is automatically evicted from the stack. */
  timeoutMs?: number;
}

type SaveListener = (state: SaveIndicatorState) => void;

interface SaveStackEntry {
  id: number;
  label: string;
  watchdogTimer: number;
}

const DEFAULT_SAVE_TIMEOUT_MS = 45000;

const listeners = new Set<SaveListener>();
const stack: SaveStackEntry[] = [];

let nextId = 1;
let savingStartedAt = 0;
let settleTimer: number | null = null;
let dismissTimer: number | null = null;

let currentState: SaveIndicatorState = {
  phase: 'idle',
  label: 'Saving...',
  activeCount: 0,
};

function clearPhaseTimers() {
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

function beginSave(label: string, timeoutMs: number, onTimeout: () => void): number {
  clearPhaseTimers();
  const id = nextId++;
  if (stack.length === 0) {
    savingStartedAt = Date.now();
  }
  const watchdogTimer = window.setTimeout(() => {
    completeSave(id, false);
    onTimeout();
  }, Math.max(3000, timeoutMs));

  stack.push({ id, label, watchdogTimer });
  emit({
    phase: 'saving',
    label: stack[0].label,
    activeCount: stack.length,
  });
  return id;
}

function completeSave(id: number, succeeded: boolean) {
  const idx = stack.findIndex((item) => item.id === id);
  if (idx < 0) return;

  const entry = stack[idx];
  window.clearTimeout(entry.watchdogTimer);
  const completedLabel = entry.label;
  stack.splice(idx, 1);

  if (stack.length > 0) {
    emit({
      phase: 'saving',
      label: stack[0].label,
      activeCount: stack.length,
    });
    return;
  }

  if (!succeeded) {
    clearPhaseTimers();
    emit({
      phase: 'idle',
      label: '',
      activeCount: 0,
    });
    return;
  }

  const elapsed = Date.now() - savingStartedAt;
  const remainingMinSpinMs = Math.max(0, 220 - elapsed);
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
    }, 600);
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

export function clearSaveLoaderStack(): void {
  clearPhaseTimers();
  while (stack.length > 0) {
    const entry = stack.pop();
    if (entry) window.clearTimeout(entry.watchdogTimer);
  }
  emit({
    phase: 'idle',
    label: '',
    activeCount: 0,
  });
}

export async function withSaveLoader<T>(
  label: string,
  task: () => Promise<T>,
  options?: SaveLoaderOptions
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_SAVE_TIMEOUT_MS;
  let id = -1;
  let timedOut = false;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    id = beginSave(label, timeoutMs, () => {
      timedOut = true;
      reject(
        new Error(
          'Saving took too long and timed out. Please check your internet connection or Supabase settings and try again.'
        )
      );
    });
  });

  let succeeded = false;
  try {
    const result = await Promise.race([task(), timeoutPromise]);
    succeeded = true;
    return result;
  } finally {
    if (!timedOut) {
      completeSave(id, succeeded);
    }
  }
}
