import * as L from './layout.js';
import { GRIDS, sampleRows, loadLand } from './grids.js';
const ready = loadLand();
onmessage = async (e) => {
  const { id, g, j0, j1 } = e.data;
  try {
    await ready;
    const r = sampleRows(GRIDS[g], L, j0, j1);
    postMessage(
      { id, ...r },
      [r.h, r.m].filter(Boolean).map((a) => a.buffer),
    );
  } catch (err) {
    postMessage({ id, error: String(err?.stack || err) });
  }
};
