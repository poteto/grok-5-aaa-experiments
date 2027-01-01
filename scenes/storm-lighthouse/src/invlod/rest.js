import { Geo, IDENT } from '../station/geo.js';

export const LADDER = [0.012, 0.024, 0.048, 0.1, 0.2, 0.4];
const MAGIC = 0x52564e49,
  VER = 3;

export const isFlat = (m) => !m.inst || (m.inst.length === 16 && IDENT.every((x, k) => m.inst[k] === x));

export function hashOf(g) {
  let h = 0x811c9dc5 ^ g.nv;
  const si = Math.max(1, (g.ni / 4096) | 0);
  for (let i = 0; i < g.ni; i += si) h = Math.imul(h ^ g.idx[i], 0x01000193);
  return h >>> 0;
}
const NS = 32;
export function samplesOf(g) {
  const o = [];
  for (let i = 0; i < NS; i++) {
    const v = Math.floor((i * Math.max(0, g.nv - 1)) / (NS - 1));
    for (let k = 0; k < 3; k++) o.push(Math.round(g.f[v * 8 + k] * 100) | 0);
  }
  return o;
}
const fits = (M, g) =>
  M &&
  M.nv === g.nv &&
  M.ni === g.ni &&
  M.hash === hashOf(g) &&
  samplesOf(g).every((x, i) => Math.abs(x - M.smp[i]) <= 10);

export function units(g, cuts, join = 600) {
  const nt = g.ni / 3,
    idx = g.idx,
    last = new Int32Array(g.nv);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) last[idx[t * 3 + k]] = t;
  const out = [];
  let t0 = 0,
    end = 0,
    forced = false;
  for (let t = 0; t < nt; t++) {
    end = Math.max(end, last[idx[t * 3]], last[idx[t * 3 + 1]], last[idx[t * 3 + 2]]);
    if (cuts.has(t)) forced = true;
    if (end > t) continue;
    if (forced || cuts.has(t + 1) || t + 1 - t0 >= join || t === nt - 1) {
      out.push([t0, t + 1]);
      t0 = t + 1;
      forced = false;
    }
  }
  return out;
}

export function reduceUnit(D, G, a, b, lib) {
  const I = G.idx.subarray(a * 3, b * 3);
  let v0 = 0x7fffffff,
    v1 = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  const u = { t0: a, t1: b, v0, lv: LADDER.map(() => null) };
  if (b - a < 8 || v1 - v0 >= 65535) return u;
  const n = v1 - v0 + 1,
    L = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) L[i] = I[i] - v0;
  const sub = {
    nv: n,
    na: D.na,
    pos: D.pos.slice(v0 * 3, (v1 + 1) * 3),
    nrm: D.nrm.slice(v0 * 3, (v1 + 1) * 3),
    attr: D.attr.slice(v0 * D.na, (v1 + 1) * D.na),
    cls: D.cls.slice(v0, v1 + 1),
    shade: D.shade.slice(v0, v1 + 1),
    idx: L,
  };
  let acc = b - a;
  const mat = G.b[I[0] * 32 + 24] & 31,
    hold = mat >= 1 && mat <= 3 ? 1 : mat === 8 ? 0.25 : 0.5;
  const res = lib.simplifyLevels(sub, {
    levels: LADDER.map((e) => e * hold),
    stitch: 0.004,
    accept: (c) => {
      if (c > acc * 0.8 || c === 0) return false;
      acc = c;
      return true;
    },
  });
  res.forEach((r, l) => {
    if (r && r.idx.length) u.lv[l] = Uint16Array.from(r.idx);
  });
  return u;
}

export function liveUnits(g, cut, lib) {
  const D = lib.decodeStation(g.b, g.nv, g.idx.subarray(0, g.ni)),
    cuts = new Set();
  for (let t = 1; t < cut.length; t++) if (cut[t] !== cut[t - 1]) cuts.add(t);
  const out = [];
  for (const [a, b] of units(g, cuts)) {
    let any = false;
    for (let t = a; t < b; t++)
      if (!cut[t]) {
        any = true;
        break;
      }
    if (any) out.push(reduceUnit(D, g, a, b, lib));
  }
  return { units: out };
}

export function encode(meshes) {
  const head = [MAGIC, VER, meshes.length],
    body = [];
  for (const M of meshes) {
    head.push(M.name.length);
    for (const c of M.name) head.push(c.charCodeAt(0));
    head.push(M.nv, M.ni, M.hash, M.units.length, ...M.smp.map((x) => x >>> 0));
    for (const u of M.units) {
      head.push(u.t0, u.t1, u.v0);
      for (let l = 0; l < LADDER.length; l++) {
        const I = u.lv[l];
        head.push(I ? I.length : 0xffffffff);
        if (I) body.push(I);
      }
    }
  }
  const n = body.reduce((a, I) => a + I.length, 0),
    buf = new ArrayBuffer(head.length * 4 + 4 + Math.ceil(n / 2) * 4);
  const H = new Uint32Array(buf);
  H.set(head);
  H[head.length] = n;
  const B = new Uint16Array(buf, head.length * 4 + 4, n);
  let o = 0;
  for (const I of body) {
    B.set(I, o);
    o += I.length;
  }
  return new Uint8Array(buf);
}
export function decode(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    H = new Uint32Array(buf);
  if (H[0] !== MAGIC || H[1] !== VER) return null;
  let p = 3;
  const out = new Map(),
    all = [];
  for (let i = 0; i < H[2]; i++) {
    const L = H[p++];
    let name = '';
    for (let k = 0; k < L; k++) name += String.fromCharCode(H[p++]);
    const M = { nv: H[p++], ni: H[p++], hash: H[p++], units: [] },
      n = H[p++];
    M.smp = Array.from(H.subarray(p, p + NS * 3), (x) => x | 0);
    p += NS * 3;
    for (let u = 0; u < n; u++) {
      const U = { t0: H[p++], t1: H[p++], v0: H[p++], lv: [] };
      for (let l = 0; l < LADDER.length; l++) U.lv.push(H[p++]);
      M.units.push(U);
      all.push(U);
    }
    out.set(name, M);
  }
  const n = H[p++],
    B = new Uint16Array(buf, p * 4, n);
  let o = 0;
  for (const U of all)
    U.lv = U.lv.map((c) => {
      if (c === 0xffffffff) return null;
      const I = B.subarray(o, o + c);
      o += c;
      return I;
    });
  return out;
}

export function restSources(pieces, cache, lib = null, cell = 14) {
  const cut = new Map();
  for (const p of pieces)
    for (const h of p.hide) {
      const m = h.mesh;
      let e = cut.get(m);
      if (!e)
        cut.set(
          m,
          (e = {
            t: null,
            ok: isFlat(m) && !m.soft && !m.noLod && !m.lod && !m.proxyOnly && m.name !== 'rock',
            all: false,
          }),
        );
      if (h.all || h.inst !== undefined) {
        e.all = true;
        continue;
      }
      if (!e.ok) continue;
      e.t ||= new Uint8Array(m.geo.ni / 3);
      e.t.fill(1, h.i0 / 3, h.i1 / 3);
    }
  const whole = [],
    srcs = [],
    handled = new Set();
  let tris = 0,
    cached = 0;
  const live = [];
  for (const [m, e] of cut) {
    if (!e.ok || e.all) continue;
    if (e.t && e.t.indexOf(0) < 0) {
      handled.add(m);
      whole.push(m);
      continue;
    }
    if (!e.t) continue;
    const g = m.geo;
    let M = cache?.get(m.name);
    if (!fits(M, g)) {
      if (!lib) continue;
      M = liveUnits(g, e.t, lib);
      live.push(m.name);
    }
    handled.add(m);
    whole.push(m);
    const cells = new Map();
    for (const U of M.units) {
      let kept = 0;
      for (let t = U.t0; t < U.t1; t++) if (!e.t[t]) kept++;
      if (!kept) continue;
      const a = g.idx[U.t0 * 3] * 8,
        k =
          (Math.floor(g.f[a] / cell) + 512) * 1048576 +
          (Math.floor(g.f[a + 1] / cell) + 512) * 1024 +
          Math.floor(g.f[a + 2] / cell) +
          512;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = []));
      c.push({ U, full: kept === U.t1 - U.t0, kept });
    }
    const map = new Int32Array(g.nv).fill(-1);
    for (const [ck, c] of cells) {
      let n0 = 0;
      for (const q of c) n0 += q.kept * 3;
      const o = new Geo(Math.min(g.nv, n0) + 8);
      o.idx = new Uint32Array(n0);
      const id = (v) => {
        let r = map[v];
        if (r < 0) {
          r = map[v] = o.nv++;
          if (o.nv > o.cap) o._alloc(o.cap * 2);
          for (let k = 0; k < 8; k++) o.u[r * 8 + k] = g.u[v * 8 + k];
        }
        return r;
      };
      const L = LADDER.map(() => []);
      for (const { U, full } of c) {
        const s0 = o.ni;
        for (let t = U.t0; t < U.t1; t++)
          if (full || !e.t[t]) for (let k = 0; k < 3; k++) o.idx[o.ni++] = id(g.idx[t * 3 + k]);
        let cur = o.idx.subarray(s0, o.ni);
        if (full) cached += o.ni - s0;
        for (let l = 0; l < LADDER.length; l++) {
          const I = full && U.lv[l];
          if (I) {
            cur = new Uint32Array(I.length);
            for (let i = 0; i < I.length; i++) cur[i] = id(U.v0 + I[i]);
          }
          L[l].push(cur);
        }
      }
      tris += n0 / 3;
      const chain = [];
      let lastN = n0;
      L.forEach((parts, l) => {
        const n = parts.reduce((a, I) => a + I.length, 0);
        if (n > lastN * 0.8) return;
        const I = new Uint32Array(n);
        let w = 0;
        for (const q of parts) {
          I.set(q, w);
          w += q.length;
        }
        chain.push({ idx: I, error: LADDER[l] });
        lastN = n;
      });
      srcs.push({
        key: m.name + ':' + ck,
        mesh: m,
        geo: o,
        ...(m.inst ? { inst: m.inst } : {}),
        ...(chain.length ? { chain } : { reduce: 'none' }),
      });
    }
  }
  return { whole, srcs, handled, tris, cached: cached / 3, live };
}
