const mods = new Map(),
  fns = new Map();
function transfers(o, out = [], seen = new Set()) {
  if (!o || typeof o !== 'object' || seen.has(o)) return out;
  seen.add(o);
  if (o instanceof ArrayBuffer) {
    if (o.byteLength) out.push(o);
    return out;
  }
  if (ArrayBuffer.isView(o)) {
    const b = o.buffer;
    if (b instanceof ArrayBuffer && !seen.has(b) && b.byteLength && o.byteLength * 2 >= b.byteLength) {
      seen.add(b);
      out.push(b);
    }
    return out;
  }
  const it =
    o instanceof Map
      ? o.values()
      : o instanceof Set
        ? o
        : Array.isArray(o) || Object.getPrototypeOf(o) === Object.prototype
          ? Object.values(o)
          : [];
  for (const x of it) transfers(x, out, seen);
  return out;
}
async function resolve(j) {
  if (j.src) {
    let f = fns.get(j.src);
    if (!f) fns.set(j.src, (f = (0, eval)(`(${j.src})`)));
    return f;
  }
  let m = mods.get(j.mod);
  if (!m) mods.set(j.mod, (m = import(j.mod)));
  m = await m;
  const f = j.fn === 'default' ? m.default : m[j.fn];
  if (typeof f !== 'function')
    throw Object.assign(new Error(`${j.mod} has no exported function '${j.fn}'`), { user: 1 });
  return f;
}
self.onmessage = async ({ data: j }) => {
  let f;
  try {
    f = await resolve(j);
  } catch (e) {
    self.postMessage({ id: j.id, err: String(e?.message || e), load: 1 });
    return;
  }
  const t0 = performance.now();
  try {
    const r = await f(...j.args);
    const msg = { id: j.id, r, ms: performance.now() - t0 };
    try {
      self.postMessage(msg, j.move ? transfers(r) : []);
    } catch (e) {
      self.postMessage({ id: j.id, err: String(e?.message || e), clone: 1 });
    }
  } catch (e) {
    self.postMessage({ id: j.id, err: String(e?.stack || e), ref: e instanceof ReferenceError ? 1 : 0 });
  }
};
