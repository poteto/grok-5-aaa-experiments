// When the interior loads.

/**
 * cfg: { at, from, len, extDuration, load }   opts: mount options
 * Returns { start: 'with'|'after'|'delay', delayMs, waitMs }.
 */
export function plan(cfg = {}, opts = {}) {
  const mode = cfg?.load || 'auto';
  // Starting both hosts together takes longer than one after the other, so every mode starts after.
  const wait = { start: 'after', delayMs: 0, waitMs: Infinity };
  if (opts?.capture || mode === 'wait') return wait;
  if (mode === 'behind') return { start: 'after', delayMs: 0, waitMs: 0 };
  // Waiting for both keeps playback smooth.
  return wait;
}

/** Called in the interior realm before its scene.js is imported. */
export function beforeMount(win, cfg = {}, opts = {}) {}

/** GPU memory counted by the trimmed interior's tracker, or 0 when it has none. */
export function gpuMB(win) {
  try {
    return win?.__joinTrimMem?.mb() || 0;
  } catch {
    return 0;
  }
}
