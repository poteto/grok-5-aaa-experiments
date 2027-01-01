const pool = {};
const can = () => typeof Worker !== 'undefined' && (globalThis.navigator?.hardwareConcurrency || 4) >= 4;

export function warm(url) {
  const k = String(url);
  if (pool[k] || !can()) return;
  let w;
  try {
    w = new Worker(url, { type: 'module' });
  } catch {
    return;
  }
  const e = (pool[k] = { w, ready: false });
  e.up = new Promise((res) => {
    const fail = (ev) => {
      ev?.preventDefault?.();
      try {
        w.terminate();
      } catch {}
      if (pool[k] === e) delete pool[k];
      res();
    };
    w.onmessage = (m) => {
      if (m.data?.ready) {
        e.ready = true;
        res();
      }
    };
    w.onerror = fail;
    w.onmessageerror = fail;
  });
}

export function ready(ms = 400) {
  const L = Object.values(pool)
    .filter((e) => !e.ready)
    .map((e) => e.up);
  if (!L.length) return null;
  let tm;
  return Promise.race([
    Promise.all(L),
    new Promise((r) => {
      tm = setTimeout(r, ms);
    }),
  ]).then(() => clearTimeout(tm));
}

export function take(url) {
  const k = String(url),
    e = pool[k];
  if (!e) return null;
  delete pool[k];
  if (!e.ready) {
    try {
      e.w.terminate();
    } catch {}
    return null;
  }
  e.w.onmessage = e.w.onerror = e.w.onmessageerror = null;
  return e.w;
}
export function cool() {
  for (const k in pool) {
    try {
      pool[k].w.terminate();
    } catch {}
    delete pool[k];
  }
}
