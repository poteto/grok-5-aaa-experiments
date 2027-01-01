import { CH } from './mesh.js';

const url = (f) => new URL('../../draft/' + f, import.meta.url).href;
const usable = (B) => !!B && !!(B.binder || B.limbsOf || B.encodeWind);

export async function airInfo(E, wanted) {
  const info = { binds: false, mod: null, rest: null, pass: !!E.draftLast };
  let D = null;
  if (info.pass || wanted)
    try {
      D = await import(url('index.js'));
    } catch {
      D = null;
    }
  if (!D && !E.draftBind) return info;
  try {
    const B = await import(url('bind.js'));
    if (usable(B)) info.mod = B;
  } catch {}
  if (!info.mod) {
    info.binds = info.pass && !!E.draftBind;
    return info;
  }
  let limbs = true;
  try {
    const C = await import(url('config.js'));
    limbs = C.BREATH_ON !== false && (C.K ? !!C.K.limbs : true);
  } catch {}
  info.binds = info.pass && limbs;
  if (typeof info.mod.rest === 'function') info.rest = (parts, ctx) => info.mod.rest(parts, ctx);
  return info;
}

export function rigged(W) {
  if (!W) return false;
  for (let i = 0; i < W.length; i += 4) if (W[i + 1] >= 2 && W[i + 3] >= 3.5 && W[i + 3] < 7.5) return true;
  return false;
}

export function windForm(W) {
  if (!W) return 'none';
  const n = W.length >> 2,
    st = Math.max(1, (n / 6000) | 0);
  let any = 0,
    bad = 0,
    zero = 0,
    whole = 0,
    mx = 0;
  for (let v = 0; v < n; v += st) {
    const o = v * 4,
      x = W[o],
      y = W[o + 1],
      z = W[o + 2],
      w = W[o + 3];
    if (!(x > 0 || z > 0)) continue;
    any++;
    if (x > mx) mx = x;
    const c = w * 16,
      f = c - Math.floor(c);
    if (!(w > 0 && w < 1) || f < 0.03 || f > 0.97 || !Number.isFinite(y)) bad++;
    if (w === 0) {
      zero++;
      if (y === Math.round(y)) whole++;
    }
  }
  if (!any) return 'none';
  if (bad <= any * 0.02 && mx <= 1.5) return 'final';
  return zero === any && whole === any ? 'kit' : 'raw';
}

export function perInstance(p) {
  const R = p?.j8inst,
    g = p?.geometry;
  if (!R || !g?.index) return [p];
  const k = R.instances.length / 16,
    n = R.verts;
  if (k < 2 || g.position.length !== k * n * 3) return [p];
  const I = g.index,
    per = I.length / k;
  if (!Number.isInteger(per)) return [p];
  const out = [];
  for (let i = 0; i < k; i++) {
    const o = { index: new Uint32Array(per) };
    for (let t = 0; t < per; t++) {
      const v = I[i * per + t] - i * n;
      if (v < 0 || v >= n) return [p];
      o.index[t] = v;
    }
    for (const c in CH) if (g[c]) o[c] = g[c].slice(i * n * CH[c], (i + 1) * n * CH[c]);
    const q = { ...p, geometry: o, j8inst: { instances: R.instances.subarray(i * 16, i * 16 + 16), verts: n } };
    out.push(q);
  }
  return out;
}

export function fromOf(s) {
  if (s.airFrom) return s.airFrom;
  let a = 0,
    c = 0;
  const out = [];
  for (const p of s.parts) {
    const nv = p.geometry.position.length / 3,
      first = s.pieces[c];
    for (let k = 0; k < nv && c < s.pieces.length; c++) k += s.pieces[c].count;
    const w0 = a;
    a += nv * 4;
    if (p.j8sprays) continue;
    const o = { ...p, geometry: { ...p.geometry, wind: s.legacy.slice(w0, w0 + nv * 4) } };
    if (first?.part?.name) o.name = o.j8from = first.part.name;
    out.push(...perInstance(o));
  }
  return (s.airFrom = out);
}

export function srcOf(s, src) {
  if (src == null || !s.parts.some((p) => p.j8sprays)) return src;
  const map = new Int32Array(s.geometry.position.length / 3).fill(-1);
  let a = 0,
    b = 0;
  for (const p of s.parts) {
    const n = p.geometry.position.length / 3;
    if (!p.j8sprays) for (let i = 0; i < n; i++) map[a + i] = b++;
    a += n;
  }
  const to = (v) => (v >= 0 && v < map.length ? map[v] : -1);
  return typeof src === 'number' ? to(src) : Int32Array.from(src, to);
}

export function fromList(x) {
  if (x == null) return [];
  if (Array.isArray(x)) return x.flatMap(fromList);
  if (x.position && !x.geometry) return [{ geometry: x }];
  if (x.geometry?.position) return [x.part && typeof x.part === 'object' ? { ...x.part, ...x } : x];
  if (Array.isArray(x.parts)) return x.parts.flatMap(fromList);
  return [];
}

export function fitAir(a, { M, inst, raw, resolve, remap }) {
  if (!a || typeof a !== 'object') return a;
  const o = { ...a };
  if (o.from != null) {
    o.from = resolve(o.from);
    if (o.src != null && remap) o.src = remap(o.from, o.src);
  }
  if (o.local && M && !inst && o.placed == null && !(o.local.length >= 12)) o.placed = Array.from(M).slice(0, 12);
  if (raw && o.raw == null) o.raw = true;
  return o;
}

export function wasSurveyed(before, after) {
  if (!before || !after || before.length !== after.length) return false;
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) return true;
  return false;
}

export function remapAir(a, g0, g1) {
  const n0 = g0.position.length / 3,
    n1 = g1.position.length / 3;
  if (!a || typeof a !== 'object' || n0 === n1) return a;
  const per = ['src', 'limb', 's'].filter((k) => a[k]?.length === n0 && typeof a[k] === 'object'),
    sh = ArrayBuffer.isView(a.shadow);
  if (!per.length && !sh) return a;
  const map = subsetMap(g0, g1),
    o = { ...a };
  for (const k of per) {
    if (!map) {
      delete o[k];
      continue;
    }
    const A = a[k];
    o[k] = Array.isArray(A) ? Array.from(map, (v) => A[v]) : A.constructor.from(map, (v) => A[v]);
  }
  if (sh) {
    if (!map) o.shadow = 'proxy';
    else {
      const back = new Int32Array(n0).fill(-1);
      for (let i = 0; i < n1; i++) back[map[i]] = i;
      const J = [];
      for (let t = 0; t + 2 < a.shadow.length; t += 3) {
        const x = back[a.shadow[t]],
          y = back[a.shadow[t + 1]],
          z = back[a.shadow[t + 2]];
        if (x >= 0 && y >= 0 && z >= 0) J.push(x, y, z);
      }
      o.shadow = Uint32Array.from(J);
    }
  }
  return o;
}

export function subsetMap(g0, g1) {
  const P = g0.position,
    Q = g1.position,
    I = g0.index,
    J = g1.index,
    n1 = Q.length / 3,
    map = new Int32Array(n1).fill(-1);
  const eq = (u, v) => P[u * 3] === Q[v * 3] && P[u * 3 + 1] === Q[v * 3 + 1] && P[u * 3 + 2] === Q[v * 3 + 2];
  let t = 0,
    ok = true;
  for (let k = 0; k < J.length && ok; k += 3) {
    while (
      t < I.length &&
      !(
        eq(I[t], J[k]) &&
        eq(I[t + 1], J[k + 1]) &&
        eq(I[t + 2], J[k + 2]) &&
        (map[J[k]] < 0 || map[J[k]] === I[t]) &&
        (map[J[k + 1]] < 0 || map[J[k + 1]] === I[t + 1]) &&
        (map[J[k + 2]] < 0 || map[J[k + 2]] === I[t + 2])
      )
    )
      t += 3;
    if (t >= I.length) {
      ok = false;
      break;
    }
    for (let c = 0; c < 3; c++) map[J[k + c]] = I[t + c];
    t += 3;
  }
  if (ok && !map.includes(-1)) return map;
  const at = new Map(),
    key = (A, i) => A[i * 3] + ',' + A[i * 3 + 1] + ',' + A[i * 3 + 2];
  for (let i = P.length / 3 - 1; i >= 0; i--) at.set(key(P, i), i);
  for (let i = 0; i < n1; i++) {
    const v = at.get(key(Q, i));
    if (v == null) return null;
    map[i] = v;
  }
  return map;
}

export const note = (sent) => new Map(sent.map((q) => [q, new Set(Object.keys(q))]));
export function sortOut(before, sent, out, noted = note(sent)) {
  const old = new Set(before),
    oldIdx = new Set(before.map((p) => p?.geometry?.index).filter(Boolean)),
    oldName = new Set(before.map((p) => p?.name));
  const mine = new Map(),
    byName = new Map(),
    keys = new Map();
  for (const q of sent) {
    mine.set(q, { q, keys: noted.get(q) });
    byName.set(q.name, q);
    for (const k of [q, q.geometry, q.geometry.position, q.geometry.index, q.air])
      if (k && typeof k === 'object') keys.set(k, q);
  }
  const refers = (p, depth = 0) => {
    for (const k in p) {
      const v = p[k];
      if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) {
        if (typeof v === 'string' && byName.has(v)) return byName.get(v);
        continue;
      }
      if (keys.has(v)) return keys.get(v);
      if (!depth && k !== 'geometry' && k !== 'material' && !Array.isArray(v)) {
        const r = refers(v, 1);
        if (r) return r;
      }
    }
    return null;
  };
  const back = new Map(),
    rest = [],
    more = [];
  for (const p of out) if (mine.has(p)) back.set(p, p);
  let tail = -1;
  for (let i = out.length - 1; i >= 0; i--) {
    const p = out[i];
    if (old.has(p) || oldIdx.has(p?.geometry?.index)) {
      tail = i;
      break;
    }
  }
  out.forEach((p, i) => {
    if (!p) {
      rest.push(p);
      return;
    }
    if (mine.has(p)) return;
    if (old.has(p) || (!p.j8 && oldIdx.has(p.geometry?.index))) {
      rest.push(p);
      return;
    }
    const same = byName.get(p.name);
    if (same && !back.has(same)) {
      back.set(same, p);
      return;
    }
    let host = same || refers(p);
    if (!host && typeof p.name === 'string')
      for (const q of sent) if (p.name.includes(q.name) && (!host || q.name.length > host.name.length)) host = q;
    if (!host && p.j8) host = sent.find((q) => q.j8 === p.j8) || null;
    if (!host && i > tail && !oldName.has(p.name) && /prox|shadow|cast/i.test(`${p.name} ${Object.keys(p).join(' ')}`))
      host = sent.find((q) => q.castShadow) || null;
    if (host) more.push({ p, host });
    else if (!p.j8) rest.push(p);
  });
  for (const [q, n] of back) {
    const was = mine.get(q);
    if (n !== q) for (const k of was.keys) if (n[k] === undefined && q[k] !== undefined && k !== 'perf') n[k] = q[k];
    const added = Object.keys(n).filter((k) => !was.keys.has(k) && k !== 'perf' && k !== 'geometry');
    if (added.length) Object.defineProperty(n, 'j8aired', { value: added, enumerable: false, configurable: true });
  }
  return { back, rest, more };
}
