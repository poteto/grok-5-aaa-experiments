const SRC = `
const bufs = (v, s = new Set()) => { if (v instanceof ArrayBuffer) s.add(v); else if (ArrayBuffer.isView(v)) s.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) bufs(v[k], s); return s; };
let M = null;
self.onmessage = async ({ data: m }) => {
  if (m.init) { M = (async () => { const [Z, ...L] = await Promise.all(m.init.map((u) => import(u))); globalThis.__wmZstd = Z.zstdDecompress; return L; })(); M.catch(() => {}); return; }
  try {
    const [U, P, D, W] = await M;
    let out = await U.unpackBytes(m.buf);
    if (m.kind === 'mesh') out = D.unpack(out);
    else if (m.kind === 'pack') out = P.decode(new Uint8Array(out));
    else if (m.kind === 'wood') { out = P.decode(new Uint8Array(out)); if (out && out.maps) out.unpacked = W.unpackMaps(out.maps, out.w, out.h); }
    self.postMessage({ id: m.id, out }, [...bufs(out)]);
  } catch (e) { self.postMessage({ id: m.id, bad: true }); }
};`;
const MODS = ['fast/unpack.js', 'vlod/pack.js', 'vlod/content/metal/dense2/pack.js', 'vlod/content/act/wood/store.js'];
const held = new Map(),
  wait = new Map();
let w = null,
  n = 0;
export const report = { used: 0, missed: 0 };
function stop() {
  if (w) w.terminate();
  w = null;
  for (const f of wait.values()) f(undefined);
  wait.clear();
}
function open() {
  if (w) return true;
  const G = globalThis,
    B = G.__wmBlobMap;
  if (!B || !G.__wmZstdUrl || typeof Worker !== 'function' || typeof window === 'undefined') return false;
  try {
    const u = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
    w = new Worker(u, { type: 'module' });
    w.onmessage = ({ data }) => {
      const f = wait.get(data.id);
      wait.delete(data.id);
      if (f) f(data.bad ? undefined : data.out);
    };
    w.onerror = (e) => {
      if (e.preventDefault) e.preventDefault();
      stop();
    };
    w.onmessageerror = stop;
    w.postMessage({ init: [G.__wmZstdUrl, ...MODS.map((f) => B['/' + f])] });
    setTimeout(() => URL.revokeObjectURL(u), 10000);
    return true;
  } catch (e) {
    stop();
    return false;
  }
}
export function early(url, kind) {
  const key = String(url);
  if (held.has(key) || !open()) return;
  const got = fetch(key)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  held.set(key, {
    got,
    out: got.then((buf) =>
      !buf || !w
        ? undefined
        : new Promise((ok) => {
            const id = n++;
            wait.set(id, ok);
            try {
              w.postMessage({ id, kind, buf }, [buf]);
            } catch (e) {
              wait.delete(id);
              ok(undefined);
            }
          }),
    ),
  });
}
export async function taken(url) {
  const key = String(url),
    p = held.get(key);
  if (!p) return undefined;
  held.delete(key);
  await p.got;
  let t;
  const v = await Promise.race([
    p.out,
    new Promise((ok) => {
      t = setTimeout(ok, 3000);
    }),
  ]);
  clearTimeout(t);
  report[v === undefined ? 'missed' : 'used']++;
  return v;
}
export function done() {
  held.clear();
  stop();
}
