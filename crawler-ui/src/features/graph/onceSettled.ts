export interface SettledAction {
  /** Runs the action once nothing has asked for it for `quietMs`. */
  ask: (quietMs: number) => void;
  cancel: () => void;
}

/** Waits for a lull before it runs `action`, but never longer than `patienceMs` after the first ask. */
export function onceSettled(action: () => void, patienceMs: number): SettledAction {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: number | null = null;
  const run = () => {
    deadline = null;
    action();
  };
  return {
    ask: (quietMs) => {
      const now = performance.now();
      deadline ??= now + patienceMs;
      clearTimeout(timer);
      timer = setTimeout(run, Math.max(0, Math.min(quietMs, deadline - now)));
    },
    cancel: () => {
      clearTimeout(timer);
      deadline = null;
    },
  };
}
