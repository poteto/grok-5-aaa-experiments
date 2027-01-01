import { filmShot } from '../lodcore/onpath.js';

export function regions(cams, pad = 6) {
  const R = [];
  for (const c of cams) {
    const r = (R[c.shot] ||= [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
    for (let k = 0; k < 3; k++) {
      r[k] = Math.min(r[k], Math.floor(c.pos[k] - pad));
      r[k + 3] = Math.max(r[k + 3], Math.ceil(c.pos[k] + pad));
    }
  }
  for (let i = 0; i < R.length; i++)
    for (let j = i + 1; j < R.length; j++) {
      const a = R[i],
        b = R[j];
      if (a && b && a[0] < b[3] && b[0] < a[3] && a[1] < b[4] && b[1] < a[4] && a[2] < b[5] && b[2] < a[5]) return null;
    }
  return R.map((r) => r || [0, 0, 0, -1, -1, -1]);
}

export function hiddenMask(view, g, n, nShots) {
  const [lo, hi] = g.bounds(),
    c = lo.map((x, k) => (x + hi[k]) / 2),
    ext = lo.map((x, k) => (hi[k] - x) / 2);
  let seen = 0;
  const all = (1 << nShots) - 1;
  const test = (p, r) => {
    const L = view.look(p, n, r, { minFacing: -0.45 });
    for (let i = 0; i < nShots; i++) if (L.shots[i]) seen |= 1 << i;
  };
  test(c, Math.max(1.2, Math.min(4, Math.hypot(...ext))));
  if (seen !== all && Math.max(...ext) > 3) {
    const st = Math.max(1, Math.floor(g.nv / 24));
    for (let v = 0; v < g.nv && seen !== all; v += st) test([g.f[v * 8], g.f[v * 8 + 1], g.f[v * 8 + 2]], 2);
  }
  return all & ~seen;
}

const S = { R: null, masks: null, items: null, bits: null, cur: -2, api: null, given: null };

export function hold(list) {
  S.given = list;
}
export function settle(stats) {
  if (!S.given || !globalThis.LOD?.systems?.get('core')?.api?.R?.items) return;
  let bytes = 0;
  const seen = new Set();
  const drop = (g) => {
    if (g && !seen.has(g)) {
      seen.add(g);
      bytes += g.nv * 32 + g.ni * 4;
    }
  };
  for (const s of S.given) {
    drop(s.geo);
    if (s.levels) for (const l of s.levels) drop(l.geo);
    if (s.chain) for (const l of s.chain) bytes += l.idx.byteLength;
    s.geo = s.levels = s.chain = s.replaces = s.inst = null;
  }
  S.given = null;
  if (stats) stats.freedMB = +(bytes / 1048576).toFixed(1);
}
export function arm(R, masks) {
  S.R = R ? Float32Array.from(R.flat()) : null;
  S.masks = masks;
  S.items = null;
  S.cur = -2;
}
export function cullFrame(fr, stats) {
  if (!S.R) return;
  if (!S.items) {
    const api = globalThis.LOD?.systems?.get('core')?.api,
      L = api?.R?.items;
    if (!L) return;
    const it = [],
      b = [];
    for (const x of L) {
      const m = x.src && S.masks.get(x.src.name);
      if (m && 'maxDist' in x) {
        it.push(x);
        b.push(m);
      }
    }
    S.items = it;
    S.bits = Uint8Array.from(b);
    S.masks = null;
    S.api = api;
    if (stats) stats.cull = { items: it.length, bytes: it.length * 9 + S.R.byteLength };
  }
  const e = fr?.frame?.views?.camPos;
  if (!e) return;
  const R = S.R;
  let k = -1;
  if (stats?.cullOff !== true && filmShot(fr) >= 0)
    for (let i = 0; i < R.length; i += 6)
      if (e[0] > R[i] && e[0] < R[i + 3] && e[1] > R[i + 1] && e[1] < R[i + 4] && e[2] > R[i + 2] && e[2] < R[i + 5]) {
        k = i / 6;
        break;
      }
  if (k === S.cur) return;
  S.cur = k;
  const bit = k < 0 ? 0 : 1 << k;
  for (let i = 0; i < S.items.length; i++) S.items[i].maxDist = S.bits[i] & bit ? 1e-3 : 0;
  S.api.version++;
  if (stats?.cull) stats.cull.shot = k;
}
