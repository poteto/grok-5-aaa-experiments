export const LOAD = { on: true, workers: false, props: true, set: true, trim: true };
export const report = {};
let opts = {},
  armed = false;
export function loadOn(k, o) {
  if (o) opts = o;
  let ask = opts.loadSave;
  try {
    const q = new URLSearchParams(location.search).get('loadSave');
    if (q !== null) ask = q;
  } catch (e) {}
  if (ask === false || ask === 0 || ask === '0' || ask === 'off') return false;
  if (typeof ask === 'string' && ask !== '1') return ask.split(',').includes(k);
  return (LOAD.on !== false || ask === true || ask === '1') && LOAD[k] !== false;
}
export const arm = (v) => {
  armed = !!v;
};
const jobs = new Map(),
  later = [];
export const can = () =>
  armed &&
  typeof Worker === 'function' &&
  typeof window !== 'undefined' &&
  /^https?:/.test(globalThis.__wmBase + 'fast/save/ahead.js');
const WORKER_SRC = `
const plain = (v) => { if (typeof v === 'function') throw 0; if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return; const p = Object.getPrototypeOf(v);
  if (p === Map.prototype) { for (const [k, x] of v) { plain(k); plain(x); } return; } if (p === Set.prototype) { for (const x of v) plain(x); return; }
  if (p !== Object.prototype && p !== Array.prototype && p !== null) throw 0; for (const k in v) plain(v[k]); };
const bufs = (v, s = new Set()) => { if (ArrayBuffer.isView(v)) s.add(v.buffer); else if (v instanceof Map) for (const x of v.values()) bufs(x, s); else if (v && typeof v === 'object') for (const k in v) bufs(v[k], s); return s; };
self.onmessage = async ({ data }) => {
  try {
    const { name, args, base, blobs } = data;
    globalThis.__wmBase = base;
    let stray = false;
    if (args.given) globalThis.fetch = async (u) => {
      const href = String(u && u.href || u), at = base + 'data/', b = href.startsWith(at) ? args.given[href.slice(at.length)] : null;
      if (!b) { stray = true; return new Response(null, { status: 404 }); }
      return new Response(b.slice(0));
    };
    if (blobs) {
      globalThis.__wmBlobMap = blobs;
      globalThis.__wmImp = (u, fromUrl) => {
        const href = u instanceof URL ? u.href : new URL(u, fromUrl || base).href;
        if (href.startsWith(base)) { const rel = '/' + href.slice(base.length).split('?')[0].split('#')[0]; if (blobs[rel]) return import(blobs[rel]); }
        return import(href);
      };
      if (!args.given) {
        const zm = await import(new URL('./fast/zstd.js', base).href);
        globalThis.__wmZstd = zm.zstdDecompress;
      }
    }
    const imp = (rel) => import((blobs && blobs['/' + rel]) ? blobs['/' + rel] : new URL('./' + rel, base).href);
    if (name === 'set') {
      if (blobs && blobs['/materials/engine/bridge.js']) await import(blobs['/materials/engine/bridge.js']);
      const S = await imp('forge/set/index.js');
      const out = S.packSet();
      if (!out || stray || globalThis.__vis.faults.length) { self.postMessage({ ok: false }); return; }
      plain(out);
      self.postMessage({ ok: true, out }, [...bufs(out)]);
      return;
    }
    if (name === 'print') {
      const [L, Pr] = await Promise.all(['forge/set/legacy.js', 'forge/set/print.js'].map(imp));
      const inkObj = L.legacyInk();
      const pr = Pr.drawPrintPixels(inkObj);
      const out = { print: pr.data, printW: pr.width, printH: pr.height };
      self.postMessage({ ok: true, out }, [pr.data.buffer]);
      return;
    }
    if (name === 'actProps') {
      await imp('materials/engine/bridge.js');
      const Pr = await imp('vlod/content/act/props/index.js');
      const out = Pr.buildPropsCPU(args.suns, 1, false, null);
      if (!out || stray || globalThis.__vis.faults.length) { self.postMessage({ ok: false }); return; }
      self.postMessage({ ok: true, out }, [...bufs(out)]);
      return;
    }
    self.postMessage({ ok: false });
  } catch (e) { self.postMessage({ ok: false }); }
};
`;
export function ahead(name, key, args, late = false) {
  if (!can() || jobs.has(name) || (name !== 'set' && name !== 'print' && name !== 'actProps')) return false;
  try {
    const u = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const w = new Worker(u, { type: 'module' });
    const J = { key, out: undefined, late, over: false };
    J.done = new Promise((ok) => {
      const end = (J.end = (v) => {
        if (J.over) return;
        clearTimeout(t);
        URL.revokeObjectURL(u);
        w.terminate();
        J.out = v;
        J.over = true;
        ok();
      });
      const t = setTimeout(() => end(undefined), late ? 12000 : 6000);
      w.onmessage = (e) => end(e.data && e.data.ok ? e.data.out : undefined);
      w.onerror = (e) => {
        e.preventDefault && e.preventDefault();
        end(undefined);
      };
    });
    const base = globalThis.__wmBase || new URL('../../', globalThis.__wmBase + 'fast/save/ahead.js').href;
    const send = (a) => {
      if (!J.over) w.postMessage({ name, args: a, base, blobs: globalThis.__wmBlobMap || null });
    };
    if (args && args.then) args.then(send, () => J.end(undefined));
    else send(args);
    jobs.set(name, J);
    return true;
  } catch (e) {
    return false;
  }
}
export async function settle(name) {
  const t = performance.now();
  await Promise.all([...jobs].filter(([k, j]) => (name ? k === name : !j.late)).map(([, j]) => j.done));
  report.waitMs = (report.waitMs || 0) + Math.round(performance.now() - t);
  if (!name) while (later.length) later.shift()();
}
export const pending = (name) => jobs.has(name);
export const ready = (name) => !!(jobs.get(name) || {}).over;
export function abandon(name) {
  const J = jobs.get(name);
  if (J) {
    jobs.delete(name);
    J.end(undefined);
  }
}
export function refuse(name) {
  const u = report.used || [],
    i = u.lastIndexOf(name);
  if (i >= 0) u.splice(i, 1);
  (report.missed ||= []).push(name);
}
export const defer = (f) => {
  later.push(f);
};
export function take(name, key) {
  const J = jobs.get(name);
  if (!J) return undefined;
  jobs.delete(name);
  const ok = J.key === key && J.out !== undefined;
  (report[ok ? 'used' : 'missed'] ||= []).push(name);
  return ok ? J.out : undefined;
}
export function fill(t, data, r) {
  const gl = t.gl;
  t.desc.data = data;
  gl.bindTexture(gl.TEXTURE_2D, t.handle);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  if (t.desc.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (r && r.state) r.state.reset();
}
export function sum(...L) {
  let h = 0x811c9dc5;
  for (const a of L) {
    if (!a) continue;
    const u = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    h ^= a.length;
  }
  return h;
}
