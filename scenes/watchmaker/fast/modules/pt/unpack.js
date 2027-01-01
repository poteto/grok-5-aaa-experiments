const G = globalThis;
const blob = (m) => (G.__wmBlobMap || {})['/' + m] || null;
const SRC = `
let M = null;
const bufs = (v, s = new Set()) => { if (v instanceof ArrayBuffer) s.add(v); else if (ArrayBuffer.isView(v)) s.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) bufs(v[k], s); return s; };
self.onmessage = async ({ data: m }) => {
  if (m.init) { M = Promise.all(m.init.map((u) => import(u))).then(([Z, U]) => { globalThis.__wmZstd = Z.zstdDecompress; return U; }); M.catch(() => {}); return; }
  try {
    const U = await M, out = await U.unpackBytes(m.buf);
    let rec = null;
    if (m.dec) try { rec = (await import(m.dec)).record(out); } catch (e) { rec = null; }
    self.postMessage({ id: m.id, out, rec }, [...bufs([out, rec])]);
  } catch (e) { self.postMessage({ id: m.id, bad: 1 }); }
};`;

let w = null,
  n = 0,
  idle = 0;
const wait = new Map();
function stop() {
  if (w) w.terminate();
  w = null;
  for (const f of wait.values()) f(null);
  wait.clear();
}
function open() {
  if (w) return true;
  if (!G.__wmZstdUrl || !blob('fast/unpack.js') || typeof Worker !== 'function' || typeof window === 'undefined')
    return false;
  try {
    const u = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
    w = new Worker(u, { type: 'module' });
    w.onmessage = ({ data }) => {
      const f = wait.get(data.id);
      wait.delete(data.id);
      if (f) f(data.bad ? null : data);
      if (!wait.size && !idle) stop();
    };
    w.onerror = (e) => {
      if (e.preventDefault) e.preventDefault();
      stop();
    };
    w.onmessageerror = stop;
    w.postMessage({ init: [G.__wmZstdUrl, blob('fast/unpack.js')] });
    setTimeout(() => URL.revokeObjectURL(u), 10000);
    return true;
  } catch (e) {
    stop();
    return false;
  }
}

let tape = null,
  at = 0,
  mode = 0,
  inside = 0;
export const report = { off: 0, used: 0, missed: 0 };

export function fetchOff(path, url, loaded) {
  if (!open()) return null;
  idle++;
  return (async () => {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      const b = await r.arrayBuffer(),
        size = b.byteLength;
      const res =
        w &&
        (await new Promise((ok) => {
          const id = n++;
          wait.set(id, ok);
          try {
            w.postMessage({ id, buf: b, dec: path === 'pt/light.bin' ? blob('pt/decode.js') : null }, [b]);
          } catch (e) {
            wait.delete(id);
            ok(null);
          }
        }));
      if (!res) return null;
      loaded[path] = size;
      report.off++;
      if (res.rec) {
        tape = res.rec;
        at = 0;
        mode = 2;
      }
      return res.out;
    } catch (e) {
      return null;
    } finally {
      idle--;
      if (!idle && !wait.size) stop();
    }
  })();
}
export function release() {
  tape = null;
  mode = 0;
}

export function record(f) {
  tape = [];
  mode = 1;
  try {
    f();
    return tape;
  } finally {
    tape = null;
    mode = 0;
  }
}
export function memo(tag, f) {
  return (...a) => {
    if (!mode || inside) return f(...a);
    const s = a[0],
      key = tag + ':' + s.byteOffset + ':' + s.length + ':' + a.slice(1).join();
    if (mode === 1) {
      const v = f(...a);
      tape.push([key, v]);
      return v;
    }
    const e = tape[at];
    if (e && e[0] === key) {
      at++;
      report.used++;
      return e[1];
    }
    report.missed++;
    mode = 0;
    tape = null;
    return f(...a);
  };
}

export function fill(tag, outs, f) {
  if (!mode) return f();
  const key = tag + ':' + outs.map((o) => o.length).join();
  if (mode === 1) {
    inside++;
    try {
      f();
    } finally {
      inside--;
    }
    tape.push([key, outs]);
    return;
  }
  const e = tape[at];
  if (e && e[0] === key) {
    at++;
    report.used++;
    e[1].forEach((v, i) => outs[i].set(v));
    return;
  }
  report.missed++;
  mode = 0;
  tape = null;
  f();
}
