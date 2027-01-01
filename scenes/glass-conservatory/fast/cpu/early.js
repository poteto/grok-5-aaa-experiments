const HELD = new Map(),
  LATE = new Map();
export function ahead(key, start) {
  if (HELD.has(key) || LATE.has(key)) return;
  let p;
  try {
    p = Promise.resolve(start());
  } catch {
    return;
  }
  p.catch(() => {});
  HELD.set(key, p);
}

export function later(key, start) {
  if (HELD.has(key) || LATE.has(key)) return;
  let p;
  try {
    p = Promise.resolve(start());
  } catch {
    return;
  }
  p.catch(() => {});
  LATE.set(key, p);
}
export const held = (key) => HELD.has(key) || LATE.has(key);
export function take(key, start) {
  const M = HELD.has(key) ? HELD : LATE,
    p = M.get(key);
  if (!p) return start();
  M.delete(key);
  return p.catch(() => start());
}

const closable = (b) => !!b && typeof b === 'object' && typeof b.close === 'function';
function release(v) {
  if (closable(v)) {
    try {
      v.close();
    } catch {}
    return;
  }
  if (Array.isArray(v)) {
    for (const b of v) if (closable(b)) release(b);
    return;
  }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype)
    for (const k in v) if (closable(v[k])) release(v[k]);
}
export function drop() {
  for (const p of HELD.values()) p.then(release, () => {});
  HELD.clear();
}
export function dropLater() {
  for (const p of LATE.values()) p.then(release, () => {});
  LATE.clear();
}
