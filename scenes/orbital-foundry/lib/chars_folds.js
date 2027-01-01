//
//
//
//
//
//
//
//
import {
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  clamp,
  ss,
  mix,
  perp,
  qax,
  qr,
  qtwist,
  relQ,
  recoverRig,
  frameOf,
} from './chars_limbs.js';

const D2R = Math.PI / 180,
  TAU = Math.PI * 2;
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);

//
/*                                                                              */
export const isDrive = (d) =>
  !!d &&
  typeof d === 'object' &&
  (d.mode != null ||
    d.dir != null ||
    d.curve != null ||
    d.peak != null ||
    d.parent != null ||
    d.along != null ||
    d.also != null ||
    d.or != null);

const PREP = new WeakMap();
function prepDrive(ch, d) {
  let p = PREP.get(d);
  if (p && p.bones === ch.bones) return p;
  const of = (b) => (b == null ? -1 : typeof b === 'number' ? b : (ch.bIndex.get(b) ?? -1));
  const b = of(d.bone ?? d.joint);
  p = { bones: ch.bones, b };
  if (b >= 0) {
    p.a = d.parent != null ? of(d.parent) : ch.bones[b].parent;
    p.also = of(d.also);
    let ax = d.along;
    if (!ax) {
      const B = ch.bones[b],
        k = ch.bones.findIndex((c) => c.parent === b && !c.helper);
      ax = B.tail ? sub(B.tail, B.at) : k >= 0 ? sub(ch.bones[k].at, B.at) : [0, -1, 0];
    }
    p.ax = norm(ax);
    p.dir = d.dir ? perp(d.dir, p.ax) : null;
    p.mode = d.mode || (p.dir ? 'bend' : 'swing');
    p.spread = (d.spread ?? 90) * D2R;
    p.curve =
      d.curve ||
      (d.peak != null
        ? [
            [d.from ?? 0, 0],
            [d.peak, 1],
            [d.to ?? 2 * d.peak - (d.from ?? 0), 0],
          ]
        : null);
  }
  PREP.set(d, p);
  return p;
}
function curveAt(c, x, smooth) {
  if (x <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (x <= c[i][0]) {
      let u = (x - c[i - 1][0]) / (c[i][0] - c[i - 1][0] || 1);
      if (smooth) u = u * u * (3 - 2 * u);
      return mix(c[i - 1][1], c[i][1], u);
    }
  return c[c.length - 1][1];
}
/* 
                               
                                                                                                                                                        
                                            
                                                                                                    
 */
export function driveWeight(ch, S, d) {
  if (d.or) {
    let w = drive1(ch, S, d);
    for (const e of d.or) w = Math.max(w, drive1(ch, S, e));
    return w;
  }
  return drive1(ch, S, d);
}
function drive1(ch, S, d) {
  const p = prepDrive(ch, d);
  if (p.b < 0) return 0;
  const q = relQ(S, p.a, p.b);
  let ang,
    k = 1;
  if (p.mode === 'twist') {
    let t = qtwist(q, p.ax);
    if (p.also >= 0) {
      t += qtwist(relQ(S, p.b, p.also), p.ax);
      if (t > Math.PI * 1.25) t -= TAU;
      else if (t < -Math.PI * 1.25) t += TAU;
    }
    ang = t / D2R;
  } else {
    const v = qr(q, p.ax),
      c = clamp(dot(v, p.ax), -1, 1);
    ang = Math.acos(c) / D2R;
    if (p.dir) {
      const w = mad(v, p.ax, -c),
        l = len(w);
      if (l < 1e-5) k = 0;
      else {
        const off = Math.acos(clamp(dot(w, p.dir) / l, -1, 1));
        k = off >= p.spread ? 0 : Math.cos(((off / p.spread) * Math.PI) / 2) ** 2;
      }
      if (k === 0) return 0;
    }
  }
  if (d.abs) ang = Math.abs(ang);
  let u;
  if (p.curve) u = curveAt(p.curve, ang, d.smooth !== false);
  else {
    const f = d.from ?? 0,
      t = d.to ?? 90;
    u = clamp((ang - f) / (t - f || 1));
    if (d.smooth !== false) u = u * u * (3 - 2 * u);
  }
  return u * k * (d.gain ?? 1);
}

//
const HARD =
  /shell|visor|metal|bearing|helmet|glass|lens|chrome|steel|alumin|brass|titan|anodi|armou?r|plate|buckle|clasp|latch|hinge|bolt|screw|rivet|lamp|(^|[^a-z])led|light|screen|display|pack|plss|tank|hose|cable|tube|antenna|module|console|hard|rigid|plastic|sole|mirror|foil|(^|[^a-z])d?-?rings?([^a-z]|$)|valve|nozzle|connector|coupl|zip|button|tool|carabiner|clip|frame|(^|[^a-z])(box|skin|face|hair|eyes?)([^a-z]|$)/i;
const TRIM =
  /seam|stitch|stripe|strip|trim|band|accent|patch|decal|piping|webbing|strap|hem|tape|logo|badge|mark|insignia|emblem|flag|reflect|binding|edging|overlay|label|chevron|velcro/i;
const SOFT =
  /suit|fabric|cloth|textile|sleeve|leg|trouser|pant|brief|stretch|flex|quilt|cover|tmg|beta|ortho|nomex|nylon|canvas|garment|shirt|jacket|coat|torso|body|arm|thigh|knee|elbow|gaiter|bellow|convolut|woven|knit|denim|cotton|wool|linen|leather/i;
const STIFF = /glove|gauntlet|boot|rubber|thumb|index|middle|pinky|pinkie|finger|palm|(^|[^a-z])ring[ _.]?[lr0-9]/i;

function words(p) {
  const m = p.mat || {},
    spec = p.spec,
    src = p.src || {};
  const tag =
    src.fxSurface ??
    (spec && typeof spec === 'object' ? (spec.fxSurface ?? spec.stage?.fxSurface ?? spec.part?.fxSurface) : null) ??
    m.fxSurface ??
    m.engine?.fxSurface;
  const fam = typeof tag === 'string' ? tag : tag?.family || '',
    kind = typeof tag === 'object' && tag ? String(tag.kind || '') : '';
  const mat =
    typeof spec === 'string'
      ? spec
      : typeof m.engine === 'string'
        ? m.engine
        : String(m.named || spec?.finish || spec?.name || m.engine?.finish || '');
  return { name: String(p.name || ''), fam: String(fam), kind, mat, m, src };
}
const matches = (name, pats) =>
  list(pats).some((p) =>
    typeof p === 'function'
      ? p(name)
      : p instanceof RegExp
        ? p.test(name)
        : p.includes('*')
          ? new RegExp(
              '^' +
                p
                  .split('*')
                  .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
                  .join('.*') +
                '$',
              'i',
            ).test(name)
          : name === p,
  );

/*                                                     */
export function partKind(p, o = {}) {
  const w = words(p),
    named = o.parts || o.fabric;
  if (w.src.folds === false || w.src.rigid === true) return 'hard';
  if (o.skip && matches(w.name, o.skip)) return 'hard';
  if (o.follow && o.follow !== true && matches(w.name, o.follow)) return 'trim';
  if (w.src.folds === true || w.src.fabric === true) return 'fabric';
  if (named) {
    if (matches(w.name, named) || (w.mat && matches(w.mat, named))) return 'fabric';
    return o.follow !== false &&
      !HARD.test(w.kind) &&
      !/glove|gauntlet|boot/i.test(w.name) &&
      (TRIM.test(w.name) || TRIM.test(w.kind) || TRIM.test(w.mat))
      ? 'trim'
      : 'hard';
  }
  if (+p.soft === 0) return 'hard';
  const last = w.name.split(/[ _.:\/-]/).pop() || w.name;
  if (/shell|hard|visor|metal|glass/i.test(w.fam) || (w.kind && HARD.test(w.kind))) return 'hard';
  if (/helmet|visor|bearing|buckle|d-?ring/i.test(w.name)) return 'hard';
  if (/thumb|index|pinky|finger|(^|[^a-z])ring[ _.]?[lr]([^a-z]|$)/i.test(w.name)) return 'hard';
  if (/glove|gauntlet|boot|toecap|toe.?cap|backpack|(^|[^a-z])pack/i.test(w.name)) return 'hard'; //
  if (TRIM.test(w.kind) || TRIM.test(last) || TRIM.test(w.mat) || (!w.kind && TRIM.test(w.name) && !HARD.test(last)))
    return o.follow === false ? 'hard' : 'trim';
  if (w.kind && /rubber/i.test(w.kind)) return 'hard';
  if ((w.m.metal ?? 0) > 0.5 || (w.m.emit && [].concat(w.m.emit).some((x) => x > 0.05))) return 'hard';
  if (STIFF.test(w.name) || STIFF.test(w.mat)) return 'hard';
  if (w.kind && SOFT.test(w.kind)) return 'fabric';
  if (HARD.test(last) || HARD.test(w.mat)) return 'hard';
  const woven = (w.m.weave ?? 0) > 0 || (w.m.given?.weave ?? 0) > 0;
  if (!woven && ((w.m.coat ?? 0) >= 0.1 || (w.m.rough != null && w.m.rough < 0.55 && !w.m.sheen))) return 'hard';
  if (/suit|fabric|cloth/i.test(w.fam) || SOFT.test(w.name) || SOFT.test(w.mat)) return 'fabric';
  if ((w.m.given?.weave ?? 0) > 0 && !HARD.test(w.name) && (w.m.rough ?? 1) >= 0.6) return 'fabric'; //
  if (HARD.test(w.name)) return 'hard';
  if ((w.m.coat ?? 0) >= 0.2) return 'hard';
  return 'maybe';
}

//
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashStr = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const wrap = (a) => a - TAU * Math.round(a / TAU);
const median = (a) => {
  if (!a.length) return 0;
  a.sort((x, y) => x - y);
  return a[a.length >> 1];
};

//
//
function profile(x, k = 0.7, tail = 2.4) {
  if (x <= -1.3 || x >= k + tail) return 0;
  if (x < 0) {
    const u = 1 + x / 1.3;
    return -0.35 * u * u * (3 - 2 * u);
  }
  if (x < k) {
    const u = x / k;
    return -0.35 + u * u * (3 - 2 * u);
  }
  const u = (x - k) / tail,
    v = 1 - u;
  return 0.65 * v * v * (1 + 2 * u) * (1 - 0.3 * u);
}

class Grid {
  constructor(h) {
    this.h = h;
    this.m = new Map();
  }
  key(i, j, k) {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }
  put(x, y, z, v) {
    const k = this.key(Math.floor(x / this.h), Math.floor(y / this.h), Math.floor(z / this.h));
    let c = this.m.get(k);
    if (!c) this.m.set(k, (c = []));
    if (c.length < 24) c.push(v);
  }
  near(P, x, y, z, r) {
    const h = this.h,
      i0 = Math.floor(x / h),
      j0 = Math.floor(y / h),
      k0 = Math.floor(z / h);
    let best = r * r,
      hit = -1;
    for (let i = i0 - 1; i <= i0 + 1; i++)
      for (let j = j0 - 1; j <= j0 + 1; j++)
        for (let k = k0 - 1; k <= k0 + 1; k++) {
          const c = this.m.get(this.key(i, j, k));
          if (!c) continue;
          for (const v of c) {
            const dx = P[3 * v] - x,
              dy = P[3 * v + 1] - y,
              dz = P[3 * v + 2] - z,
              d = dx * dx + dy * dy + dz * dz;
            if (d < best) {
              best = d;
              hit = v;
            }
          }
        }
    this.d = Math.sqrt(best);
    return hit;
  }
}

//
export function foldsOption(v) {
  if (!v) return null;
  if (v === true) return {};
  if (Array.isArray(v)) return { list: v, auto: false };
  if (typeof v === 'object' && !ArrayBuffer.isView(v)) return v;
  return null;
}

/**
 * Builds fold shapes for a prepared character C (lib/chars.js).
 * Returns { shapes: [{ name, d, dn, idx, drive, weight }], parts, groups, rig }.
 */
export function makeFolds(C, opt = {}, ctx = {}) {
  const o = { strength: 1, auto: !(opt.list || opt.folds), waist: true, twist: true, seed: 1, ...opt };
  const { P, I, J, W, K, n, owner } = C;
  const rec = ctx.rec || recoverRig(C, ctx.guessed, ctx.poses);
  const { bones, rig } = rec,
    nb = bones.length;
  const at = (i) => bones[i].at;
  const out = { shapes: [], parts: [], groups: [], rig, skipped: [] };
  if (!rig.limbs.length && !list(o.list).length && !list(o.add).length) return out;
  const { up, left, fwd } = frameOf(bones, rig, o);
  const unit = rig.limbs.length
    ? rig.limbs.reduce((s, l) => s + len(sub(at(l.lower), at(l.upper))), 0) / rig.limbs.length / 0.36
    : C.size / 2.5;
  //
  const nl = rig.limbs.length,
    link = rig.link;
  //
  const mem = new Float32Array(n * nl * 3),
    loose = new Float32Array(n);
  const known = new Uint8Array(nb);
  for (let i = 0; i < nb; i++)
    known[i] =
      rig.seg[i] >= 0 ||
      ['neck', 'head', 'clav', 'hips', 'waist', 'chest'].includes(rig.role[i]) ||
      /root|origin|world|body|master/i.test(rig.name[i])
        ? 1
        : 0;
  for (let v = 0; v < n; v++)
    for (let k = 0; k < K; k++) {
      const w = W[v * K + k];
      if (!w) continue;
      const b = J[v * K + k],
        l = link[b];
      if (l >= 0) mem[v * nl * 3 + (l >> 2) * 3 + (l & 3) - 1] += w;
      else if (!known[b]) loose[v] += w;
    }
  //
  const kinds = C.parts.map((p) => partKind(p, o));
  //
  if (kinds.includes('fabric') && !o.guess)
    for (let i = 0; i < kinds.length; i++) if (kinds[i] === 'maybe') kinds[i] = 'hard';
  const comp = new Int32Array(n);
  for (let i = 0; i < n; i++) comp[i] = i;
  const find = (i) => {
    while (comp[i] !== i) {
      comp[i] = comp[comp[i]];
      i = comp[i];
    }
    return i;
  };
  const weldKey = (v) =>
    `${Math.round(P[3 * v] / (unit * 2e-4))},${Math.round(P[3 * v + 1] / (unit * 2e-4))},${Math.round(P[3 * v + 2] / (unit * 2e-4))}`;
  const seen = new Map(),
    same = new Int32Array(n);
  for (let v = 0; v < n; v++) {
    const key = weldKey(v),
      s = seen.get(key);
    if (s === undefined) {
      seen.set(key, v);
      same[v] = v;
    } else {
      same[v] = s;
      if (owner[s] === owner[v]) comp[v] = s;
    }
  }
  const used = new Uint8Array(n);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    used[a] = used[b] = used[c] = 1;
    const r = find(a);
    comp[find(b)] = r;
    comp[find(c)] = r;
  }
  const pieces = new Map();
  for (let v = 0; v < n; v++) {
    if (!used[v]) continue;
    const r = (comp[v] = find(v));
    let e = pieces.get(r);
    if (!e) pieces.set(r, (e = { part: owner[v], n: 0, b: J[v * K], rigid: true, vs: [] }));
    e.n++;
    e.vs.push(v);
    if (e.rigid) {
      let w = 0;
      for (let k = 0; k < K; k++) if (J[v * K + k] === e.b) w += W[v * K + k];
      if (w < 0.98) e.rigid = false;
    }
  }
  const named = !!(o.parts || o.fabric);
  const on = new Float32Array(n),
    isTrim = new Uint8Array(n);
  const edge = new Float32Array(n);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1];
    const l = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
    if (!edge[a]) edge[a] = l;
    if (!edge[b]) edge[b] = l;
    if (!edge[I[t + 2]]) edge[I[t + 2]] = l;
  }
  const fab = new Grid(0.03 * unit),
    hard = new Grid(0.035 * unit);
  const later = [];
  for (const e of pieces.values()) {
    const k = kinds[e.part];
    if (k === 'hard') {
      for (const v of e.vs) hard.put(P[3 * v], P[3 * v + 1], P[3 * v + 2], v);
      continue;
    }
    if (k === 'trim' || (e.rigid && !named)) {
      later.push(e);
      continue;
    }
    if (k === 'maybe' && e.n < 60) {
      later.push(e);
      continue;
    }
    for (const v of e.vs) {
      on[v] = 1;
      fab.put(P[3 * v], P[3 * v + 1], P[3 * v + 2], v);
    }
  }
  //
  const src = new Int32Array(n);
  for (let v = 0; v < n; v++) src[v] = same[v];
  later.sort((a, b) => (kinds[a.part] === 'trim') - (kinds[b.part] === 'trim'));
  //
  const stem = (i) => String(C.parts[i].name).replace(/[_.-][^_.-]*$/, ''),
    held = new Set();
  for (const e of pieces.values())
    if (e.rigid && kinds[e.part] !== 'trim') {
      const t = stem(e.part);
      if (t !== C.parts[e.part].name && /[_.-]/.test(t)) held.add(t + '|' + e.b);
    }
  for (const e of later) {
    const k = kinds[e.part],
      step = Math.max(1, e.vs.length >> 5);
    let hit = 0,
      tot = 0;
    const reach = 0.03 * unit;
    for (let i = 0; i < e.vs.length; i += step) {
      const v = e.vs[i];
      tot++;
      if (fab.near(P, P[3 * v], P[3 * v + 1], P[3 * v + 2], reach) >= 0) hit++;
    }
    const lies = hit / tot;
    let follow = k === 'trim' ? lies > 0.5 : o.follow !== false && (!e.rigid || o.rigid === 'follow') && lies > 0.8;
    if (
      follow &&
      k === 'trim' &&
      e.rigid &&
      !(o.follow && o.follow !== true && matches(C.parts[e.part].name, o.follow))
    ) {
      //
      let good = 0;
      if (held.has(stem(e.part) + '|' + e.b)) tot = 1e9;
      for (let i = 0; i < e.vs.length; i += step) {
        const v = e.vs[i],
          f = fab.near(P, P[3 * v], P[3 * v + 1], P[3 * v + 2], reach);
        if (f < 0) continue;
        hard.near(P, P[3 * v], P[3 * v + 1], P[3 * v + 2], reach);
        const dh = hard.d;
        fab.near(P, P[3 * v], P[3 * v + 1], P[3 * v + 2], reach);
        let same2 = link[e.b] < 0;
        for (let q = 0; q < K; q++) {
          const l2 = link[J[f * K + q]];
          if (W[f * K + q] > 0.3 && l2 >= 0 && link[e.b] >= 0 && l2 >> 2 === link[e.b] >> 2) same2 = true;
        }
        if (same2 && dh > 0.5 * fab.d && (link[e.b] >= 0 || dh >= reach)) good++;
      }
      follow = good / tot > 0.6;
    }
    if (!follow) {
      for (const v of e.vs) hard.put(P[3 * v], P[3 * v + 1], P[3 * v + 2], v);
      continue;
    }
    for (const v of e.vs) {
      on[v] = 1;
      isTrim[v] = 1;
      const f = fab.near(P, P[3 * v], P[3 * v + 1], P[3 * v + 2], reach);
      if (f >= 0) src[v] = same[f];
    }
  }
  for (let v = 0; v < n; v++) if (on[v] && !isTrim[v] && !on[src[v]]) src[v] = v;
  const live = [];
  for (let v = 0; v < n; v++) if (on[v]) live.push(v);
  const partOn = new Set(live.map((v) => owner[v]));
  out.parts = [...partOn].sort((a, b) => a - b).map((i) => C.parts[i].name);
  if (!live.length) return out;
  //
  const pin = new Float32Array(n).fill(-1),
    pinR = 0.022 * unit;
  const pinOf = (v) => {
    if (o.pin === false) return 1;
    const s = isTrim[v] ? v : same[v];
    if (pin[s] < 0) {
      hard.near(P, P[3 * s], P[3 * s + 1], P[3 * s + 2], pinR);
      pin[s] = ss(0.2 * pinR, pinR, hard.d);
    }
    return pin[s];
  };
  //
  const limbW = (v, l) => {
    const m = (src[v] * nl + l) * 3;
    return mem[m] + mem[m + 1] + mem[m + 2];
  };
  const segW = (v, l, k) => mem[(src[v] * nl + l) * 3 + k];
  const anyW = (v) => {
    let s = 0;
    for (let l = 0; l < nl; l++) s += limbW(v, l);
    return s;
  };
  /*                                                          */
  function gather(O, A, s0, s1, rMax, mask, core) {
    const E1 = perp(fwd, A),
      E2 = cross(A, E1),
      vs = [],
      rs = [],
      es = [];
    for (const v of live) {
      const x = P[3 * v] - O[0],
        y = P[3 * v + 1] - O[1],
        z = P[3 * v + 2] - O[2],
        s = x * A[0] + y * A[1] + z * A[2];
      if (s < s0 || s > s1) continue;
      const a = x * E1[0] + y * E1[1] + z * E1[2],
        b = x * E2[0] + y * E2[1] + z * E2[2],
        r = Math.hypot(a, b);
      if (r > rMax) continue;
      const m = mask(v, s, r);
      if (m <= 0.01) continue;
      vs.push({ v, s, a, b, r, m, th: Math.atan2(b, a) });
      if (!isTrim[v] && m > 0.5 && (!core || core(s))) {
        rs.push(r);
        //
        const g = C.group?.[v];
        let e = 0;
        if (g !== undefined && C.gStart)
          for (let k = C.gStart[g]; k < C.gStart[g + 1]; k++) {
            const u = C.adj[2 * k],
              d = Math.abs(
                (P[3 * u] - P[3 * v]) * A[0] +
                  (P[3 * u + 1] - P[3 * v + 1]) * A[1] +
                  (P[3 * u + 2] - P[3 * v + 2]) * A[2],
              );
            if (d > e) e = d;
          }
        es.push(Math.max(e, 0.7 * edge[v]));
      }
    }
    if (rs.length < 8) return null;
    es.sort((x, y) => x - y);
    return { O, A, E1, E2, vs, R: median(rs), edge: es[Math.floor(es.length * 0.6)] };
  }
  /*                                                                                    */
  function freeRun(G, s0, s1, D, NB = 32) {
    const bw = (s1 - s0) / NB,
      free = new Float32Array(NB),
      tot = new Float32Array(NB),
      d1 = D ? dot(D, G.E1) : 0,
      d2 = D ? dot(D, G.E2) : 0;
    for (const q of G.vs)
      if (
        !isTrim[q.v] &&
        q.s >= s0 &&
        q.s < s1 &&
        q.m > 0.4 &&
        q.r < 1.45 * G.R &&
        (!D || q.a * d1 + q.b * d2 > 0.6 * q.r)
      ) {
        const k = Math.min(NB - 1, Math.floor((q.s - s0) / bw));
        tot[k]++;
        free[k] += pinOf(q.v);
      }
    const ok = Array.from({ length: NB }, (_, k) => (tot[k] ? free[k] / tot[k] > 0.55 : null));
    for (let k = 0; k < NB; k++)
      if (ok[k] === null) {
        let a = k - 1,
          b = k + 1;
        while (b < NB && ok[b] === null) b++;
        ok[k] = a >= 0 && b < NB && b - a <= 4 && ok[a] && ok[b] ? true : false;
      }
    const runs = [];
    let st = -1;
    for (let k = 0; k <= NB; k++) {
      if (k < NB && ok[k]) {
        if (st < 0) st = k;
      } else if (st >= 0) {
        runs.push([s0 + st * bw, s0 + k * bw]);
        st = -1;
      }
    }
    return runs;
  }
  const shapes = [];
  const needN = [...partOn].some((i) => C.parts[i].mode === 0);
  /*                                                                                      */
  function emit(name, G, D, f, drive, info) {
    const th0 = Math.atan2(dot(D, G.E2), dot(D, G.E1));
    const d = new Float32Array(n * 3),
      idx = [];
    let peak = 0;
    const eps = 0.0002 * unit;
    for (const q of G.vs) {
      const r = q.r;
      if (r < 1e-6) continue;
      let h = f(q.s, wrap(q.th - th0));
      if (!h) continue;
      h *= q.m * o.strength * ss(0.3 * G.R, 0.6 * G.R, r) * (1 - ss(G.far0 ?? 1.5 * G.R, G.far1 ?? 2.1 * G.R, r));
      if (Math.abs(h) < eps) continue;
      h *= pinOf(q.v);
      if (Math.abs(h) < eps) continue;
      const k = h / r,
        v = q.v;
      for (let c = 0; c < 3; c++) d[3 * v + c] = (G.E1[c] * q.a + G.E2[c] * q.b) * k;
      idx.push(v);
      if (Math.abs(h) > peak) peak = Math.abs(h);
    }
    if (idx.length < 6) return null;
    const s = { name: 'fold.' + name, d, dn: null, idx: Uint32Array.from(idx), drive, weight: 0, fold: true };
    if (needN) s.dn = normalDelta(C, s);
    shapes.push(s);
    out.groups.push({ name: s.name, ...info, depth: peak, verts: idx.length });
    return s;
  }
  //
  const depthFor = (G, k = 1) => (o.depth != null ? o.depth * k : clamp(0.19 * G.R, 0.009 * unit, 0.019 * unit) * k);
  const widthFor = (G, k = 1) => Math.max(0.3 * G.R * k, 2.6 * G.edge);
  //
  const steepFor = (G, w) => clamp((2.1 * G.edge) / w, 0.85, 1.2);
  //
  //
  function bendField(F, R) {
    for (const f of F) {
      //
      f.hl ??= f.half;
      f.hr ??= f.half;
      const tot = f.hl + f.hr,
        cap = f.max ?? 4.4;
      if (tot > cap) {
        f.hl *= cap / tot;
        f.hr *= cap / tot;
      }
      f.reach =
        3.2 * f.w +
        Math.abs(f.tilt || 0) * f.half * R +
        Math.abs(f.fan || 0) * 1.2 +
        Math.abs(f.bow || 0) +
        0.5 * f.w +
        (f.fork ? 1.6 * f.w : 0);
    }
    return (s, th) => {
      let up = 0,
        dn = 0;
      for (const f of F) {
        if (Math.abs(s - f.s) > f.reach) continue;
        const a = wrap(th - f.th),
          u = a / (a < 0 ? (f.hl ?? f.half) : (f.hr ?? f.half));
        if (u <= -1 || u >= 1) continue;
        const au = Math.abs(u),
          q = 1 - au * au;
        let c = f.s + (f.tilt || 0) * a * R + (f.bow || 0) * au * au + (f.wob || 0) * f.w * Math.sin(a * 1.7 + f.ph);
        if (f.fan) {
          const t = Math.min(Math.sqrt(th * th + 0.04), 2.8) / 2.2;
          c += f.fan * t * (1.5 - 0.5 * t);
        }
        const env = q * (1.6 - 0.6 * q) * (1 + (f.skew || 0) * u);
        const w = f.w * (0.7 + 0.3 * q);
        const x = ((s - c) / w) * f.lean;
        if (x < -3 || x > 5) continue;
        let h;
        if (f.fork) {
          const t = ss(f.fork, f.fork + 0.6, u * f.fdir);
          h =
            mix(1, 0.85, t) * profile(x - 0.9 * t, f.k, f.tail) +
            (t > 0 ? 0.65 * t * profile((x + 1.5 * t) * 1.1, f.k, f.tail) : 0);
        } else h = profile(x, f.k, f.tail);
        h *= f.amp * env;
        if (h > 0) up = up + h - (up * h) / (f.cap || 1e9);
        else dn = dn + h + (dn * h) / (f.cap || 1e9);
      }
      return up + dn;
    };
  }
  const SHARE = [1, 0.78, 0.62, 0.5, 0.42, 0.36],
    OFFS = [0, 1, -0.85, 2.15, -1.9, 3.2];
  const fold = (r, G, w, amp, o2) => ({
    w: w * (0.9 + 0.25 * r()),
    amp,
    k: steepFor(G, w),
    cap: 1.3 * amp,
    lean: 1,
    tilt: 0,
    bow: 0,
    fan: 0,
    skew: (r() - 0.5) * 0.4,
    wob: 0.12 + 0.18 * r(),
    ph: r() * 6,
    th: 0,
    ...o2,
  });
  //
  function bendSet(G, w, amp, r, { count = 3, c = 0, gap = 2.8, half = 1.7, fan = 0.14, flip = 1 } = {}) {
    const F = [];
    for (let i = 0; i < count; i++) {
      const sh = SHARE[Math.min(i, 5)] * (0.9 + 0.2 * r()),
        off = (OFFS[i] ?? 3 + i) * flip,
        side = Math.sign(off) || (r() < 0.5 ? -1 : 1);
      const h = Math.min(2.3, half * (i ? 0.65 + 0.35 * r() : 0.95 + 0.1 * r()));
      F.push(
        fold(r, G, w, amp * sh, {
          s: c + off * gap * w * (0.85 + 0.35 * r()),
          th: (r() - 0.5) * (i ? 0.7 : 0.3),
          half: h,
          hl: h * (0.85 + 0.3 * r()),
          hr: h * (0.85 + 0.3 * r()),
          cap: 1.2 * amp,
          tilt: (r() - 0.5) * 2 * fan,
          bow: side * (0.4 + 0.8 * r()) * w,
          lean: -side,
          fork: i === 0 && r() < 0.7 ? 0.1 + 0.2 * r() : 0,
          fdir: r() < 0.5 ? -1 : 1,
        }),
      );
    }
    return F;
  }
  //
  function stackSet(
    G,
    w,
    amp,
    r,
    { count = 3, s0 = 0, dir = 1, room = 1, half = 1.9, th = 0, jitter = 0.5, tilt = 0.12, fan = 0 } = {},
  ) {
    const F = [],
      gaps = [0, 2.7 + 0.5 * r(), 3.2 + 1.0 * r(), 3.4 + 1.2 * r(), 3.6, 4];
    let need = 0;
    for (let i = 1; i < count; i++) need += (gaps[i] ?? 4) * w;
    const sq = need > room ? Math.max(0.85, room / need) : 1,
      fl = r() < 0.5 ? 1 : -1;
    let s = 0;
    for (let i = 0; i < count; i++) {
      if (i) s += (gaps[i] ?? 4) * w * sq;
      if (i && s > room + 0.5 * w) break;
      const h = Math.min(2.4, half * (i ? 0.7 + 0.3 * r() : 1));
      F.push(
        fold(r, G, w * (1 + 0.08 * i), amp * SHARE[Math.min(i, 5)] * (0.92 + 0.16 * r()), {
          s: s0 + dir * s,
          th: th + (i ? (i % 2 ? 1 : -1) * fl * jitter * (0.5 + r()) : (r() - 0.5) * 0.3 * jitter),
          half: h,
          hl: h * (0.8 + 0.35 * r()),
          hr: h * (0.8 + 0.35 * r()),
          cap: 1.2 * amp,
          tilt: (r() - 0.5) * 2 * tilt * (1 + 0.5 * i),
          fan: dir * fan * (0.6 + 0.5 * i),
          lean: dir,
          fork: i === 0 && r() < 0.6 ? 0.15 + 0.2 * r() : 0,
          fdir: fl,
        }),
      );
    }
    //
    for (let i = 0; i + 1 < F.length; i++) {
      const f = F[i];
      f.tail = clamp(Math.abs(F[i + 1].s - f.s) / f.w - f.k, Math.max(1.3, 1.4 * f.k), 2.4);
    }
    return F;
  }
  //
  function runField(F, R) {
    return (s, th) => {
      let h = 0;
      for (const f of F) {
        const ds = s - f.s,
          da = wrap(th - f.th) * R;
        const u = (ds * f.ca + da * f.sa) / f.half;
        if (u <= -1 || u >= 1) continue;
        const q = 1 - u * u,
          x =
            ((-ds * f.sa + da * f.ca) / f.w - f.bow * (u * u - 0.3) - 0.15 * Math.sin(u * 3 + f.ph)) / (0.7 + 0.3 * q);
        if (x < -4.3 || x > 4.3) continue;
        const env = f.taper ? ss(-1, -0.6, u) * (1 - ss(-0.3, 1, u)) : q * (1.5 - 0.5 * q);
        h += f.amp * env * profile(x * f.lean - 0.6, f.k);
      }
      return h;
    };
  }
  function twistSet(G, w, amp, r, { count = 3, c = 0, half = 0.1, hand = 1, ang = 0.8 } = {}) {
    const F = [],
      base = r() * TAU;
    for (let i = 0; i < count; i++) {
      const a = (ang + (r() - 0.5) * 0.25) * hand;
      //
      const th = base + [0, 1.6, 3.3, 4.8, 2.4][i % 5] + (r() - 0.5) * 0.4;
      F.push({
        s: c + (r() - 0.5) * half * 0.5 + [0.1, -0.3, 0.2, -0.15, -0.1][i % 5] * half,
        th,
        half: half * (i ? 0.65 + 0.3 * r() : 1),
        w: w * (i ? 0.9 : 1),
        k: Math.max(1.1, steepFor(G, w)),
        amp: amp * SHARE[Math.min(i, 5)],
        ca: Math.cos(a),
        sa: Math.sin(a),
        bow: (r() - 0.5) * 1.0,
        lean: hand,
        ph: r() * 6,
      });
    }
    return F;
  }
  function pullSet(G, w, amp, r, { count = 3, c = 0, half = 0.1, ang = 0, fanOut = 0.28 } = {}) {
    const F = [],
      R = G.R;
    for (let i = 0; i < count; i++) {
      const k = [0, 1, -1, 2, -2][i % 5],
        a = ang + k * fanOut * (0.8 + 0.4 * r()) + (r() - 0.5) * 0.1,
        L = half * (i ? 0.6 + 0.3 * r() : 1);
      const ca = Math.cos(a),
        sa = Math.sin(a),
        o0 = k * w * 1.5;
      F.push({
        s: c + ca * L - sa * o0,
        th: (sa * L + ca * o0) / R,
        half: L,
        w: w * (i ? 0.9 : 1),
        k: steepFor(G, w),
        amp: amp * SHARE[Math.min(i, 5)],
        ca,
        sa,
        bow: (r() - 0.5) * 0.8,
        lean: k < 0 ? -1 : 1,
        ph: r() * 6,
        taper: true,
      });
    }
    return F;
  }
  const seedOf = (s) => rng(hashStr(s) + o.seed * 7919);
  const allow = (joint, bone) => {
    const L = o.joints || o.only;
    if (!L) return !(o.without && matches(joint, o.without)) && !(o.without && matches(rig.name[bone], o.without));
    return matches(joint, L) || matches(rig.name[bone], L);
  };
  const joints = new Map(); //
  const cnt = (k) => o.count ?? k;
  const restK = o.rest === false || o.ripples === false ? 0 : +(o.rest ?? o.ripples ?? 1) || 0;
  rig.limbs.forEach((L, l) => {
    const A1 = norm(sub(at(L.lower), at(L.upper))),
      A2 = norm(sub(at(L.end), at(L.lower)));
    const l1 = len(sub(at(L.lower), at(L.upper))),
      l2 = len(sub(at(L.end), at(L.lower)));
    const outw = mul(left, L.side),
      arm = L.kind === 'arm';
    //
    let inner = perp(arm ? fwd : mul(fwd, -1), A2);
    const pre = mad(A2, A1, -dot(A2, A1));
    if (len(pre) > 0.12 && dot(norm(pre), inner) > 0.5) inner = perp(norm(pre), A2);
    const hinge = {
      a: L.upper,
      b: L.lower,
      O: at(L.lower),
      A: A2,
      len: l2,
      l,
      k: 1,
      inner,
      out: outw,
      kind: arm ? 'elbow' : 'knee',
      ball: false,
    };
    const ball = {
      a: L.root,
      b: L.upper,
      O: at(L.upper),
      A: A1,
      len: l1,
      l,
      k: 0,
      inner: perp(fwd, A1),
      out: outw,
      kind: arm ? 'shoulder' : 'hip',
      ball: true,
    };
    joints.set(L.lower, hinge);
    joints.set(L.upper, ball);
    joints.set(L.end, {
      a: L.lower,
      b: L.end,
      O: at(L.end),
      A: A2,
      len: 0.5 * l2,
      l,
      k: 2,
      inner: perp(arm ? mul(up, -1) : fwd, A2),
      out: outw,
      kind: arm ? 'wrist' : 'ankle',
      ball: true,
    });
    if (o.auto === false) return;
    const lost = rec.failed.has(L.lower) || rec.failed.has(L.upper);
    const onLimb = (v) => {
      const w = segW(v, l, 0) + segW(v, l, 1);
      return w > 0.02 ? ss(0.2, 0.6, w) : loose[src[v]] > 0.5 ? 1 : 0;
    };
    const [h0, h1] = arm ? [8, 90] : [6, 85];
    const hingeDrive = { bone: L.lower, parent: L.upper, along: A2, mode: 'bend', dir: inner, spread: 100 };
    //
    const straight = dot(A1, A2) > 0.94;
    const W0 = rec.failed.has(L.lower)
      ? null
      : gather(
          hinge.O,
          A2,
          -0.85 * l1,
          1.02 * l2,
          0.6 * l1,
          (v, s) => Math.max(onLimb(v), s > 0.5 * l2 ? 0.8 * segW(v, l, 2) * (segW(v, l, 1) > 0.05 ? 1 : 0) : 0),
          (s) => Math.abs(s) < 0.6 * l2,
        );
    let cuff = null,
      top = -0.6 * l1;
    if (W0) {
      const runs = freeRun(W0, -0.85 * l1, 1.02 * l2, null, 48),
        run = runs.find(([a, b]) => a < 0.15 * l2 && b > -0.05 * l2) || runs.filter(([a]) => a >= 0)[0];
      if (run) {
        top = run[0];
        if (run[1] > 0.35 * l2) cuff = run[1];
      }
    }
    //
    if (allow(hinge.kind, L.lower) && !rec.failed.has(L.lower)) {
      const lo = Math.max(-0.62 * l1, Math.min(top, -0.3 * l1)),
        hi = Math.min(0.75 * l2, cuff != null ? Math.max(cuff, 0.35 * l2) : 0.75 * l2);
      const G = gather(hinge.O, A2, lo, hi, 0.6 * l1, onLimb, (s) => Math.abs(s) < 0.3 * l2);
      if (G) {
        const R = G.R,
          w = widthFor(G),
          amp = depthFor(G, 1.05),
          r = seedOf(rig.name[L.lower]);
        const N = Math.min(cnt(4), 8),
          fl = r() < 0.5 ? 1 : -1,
          pitch = Math.max(2.8 * w, 0.7 * R);
        //
        const plan = [
          [1, 0, 1, 2.2, 0.3, 0],
          [-1, 0, 0.8, 1.9, -0.45, 0],
          [1, 1, 0.7, 1.6, -1.05, 1],
          [-1, 1, 0.6, 1.5, 1.1, 1],
          [1, 2, 0.5, 1.4, 0.8, 1],
          [-1, 2, 0.5, 1.5, 0.55, 1],
          [1, 3, 0.42, 1.4, 0.4, 1],
          [-1, 3, 0.4, 1.4, -0.4, 1],
        ];
        const room = (d) => Math.max(0.5 * w, (d > 0 ? hi : -lo) - 1.6 * w);
        //
        const fit = (d) => clamp(Math.floor(room(d) / (0.8 * pitch) + 0.5), 1, 4),
          used = { 1: 0, [-1]: 0 },
          take = [];
        for (const p of plan) {
          if (take.length >= N) break;
          let d = p[0];
          if (used[d] >= fit(d)) d = -d;
          if (used[d] >= fit(d)) continue;
          take.push([d, used[d]++, ...p.slice(2)]);
        }
        const F0 = [],
          F1 = [];
        take.forEach(([d, j, sh, half, side], i) => {
          const m = used[d],
            sp = Math.min(pitch * 1.1, room(d) / (m + 0.6)),
            s = d * sp * ((d > 0 ? 0.5 : 0.62) + j * (0.95 + 0.25 * r()) + 0.1 * j * j);
          const fan =
            d * Math.min((0.7 + 0.5 * j) * R, Math.max(0.2 * R, (room(d) - Math.abs(s)) * 1.3)) * (0.8 + 0.4 * r());
          const f = fold(
            r,
            G,
            Math.min(w, Math.max(sp / 2.4, 2.2 * G.edge)) * (1 + 0.05 * i),
            amp * sh * (0.92 + 0.16 * r()),
            {
              s,
              th: side * fl + (r() - 0.5) * 0.2,
              half,
              hl: half * (0.85 + 0.25 * r()),
              hr: half * (0.85 + 0.25 * r()),
              cap: 1.2 * amp,
              fan,
              tilt: (r() - 0.5) * 0.2,
              lean: j === 1 && d < 0 ? -d : d,
              fork: i === 0 && r() < 0.8 ? 0.2 : 0,
              fdir: fl,
            },
          );
          f.k = steepFor(G, f.w);
          (i > 1 ? F1 : F0).push(f);
        });
        //
        const lim = (f, hold) => (s, th) => {
          const h = f(s, th);
          if (!h) return 0;
          const c = Math.cos(th),
            shut = ss(0.6, 1, c) * (1 - 0.5 * ss(0.4 * R, 1.6 * R, Math.abs(s)));
          return (
            h *
            (1 - hold * shut) *
            ss(-0.85, -0.45, c) *
            ss(lo, lo + Math.min(0.12 * l1, 1.5 * w), s) *
            (1 - ss(hi - Math.min(0.12 * l2, 1.5 * w), hi, s))
          );
        };
        const nm = `${hinge.kind}.${rig.name[L.lower]}`,
          info = { kind: 'bend', joint: hinge.kind, bone: rig.name[L.lower], dir: inner, at: hinge.O };
        if (o.stages !== false && F1.length) {
          emit(
            nm,
            G,
            inner,
            lim(bendField(F0, R), 0.4),
            {
              ...hingeDrive,
              curve: [
                [h0, 0],
                [mix(h0, h1, 0.35), 0.6],
                [h1, 1],
              ],
            },
            { ...info, count: F0.length },
          );
          emit(
            nm + '.2',
            G,
            inner,
            lim(bendField(F1, R), 0.6),
            {
              ...hingeDrive,
              curve: [
                [mix(h0, h1, 0.15), 0],
                [mix(h0, h1, 0.6), 0.75],
                [h1 + 10, 1],
              ],
            },
            { ...info, count: F1.length },
          );
        } else
          emit(
            nm,
            G,
            inner,
            lim(bendField([...F0, ...F1], R), 0.5),
            { ...hingeDrive, from: h0, to: h1 },
            { ...info, count: F0.length + F1.length },
          );
      } else out.skipped.push(rig.name[L.lower]);
    }
    //
    if (allow(ball.kind, L.upper) && !lost) {
      const s0 = -0.3 * l1,
        s1 = 0.72 * l1;
      const G = gather(
        ball.O,
        A1,
        s0,
        s1,
        0.75 * l1,
        (v, s) => {
          const w = limbW(v, l),
            other = anyW(v) - w;
          const g = (1 - ss(0.1, 0.5, other)) * (1 - ss(0.58 * l1, 0.72 * l1, s));
          return g * Math.max(ss(0.1, 0.5, w), 1 - ss(-0.05 * l1, 0.2 * l1, s)) * ss(s0, -0.1 * l1, s);
        },
        (s) => s > 0.2 * l1 && s < 0.45 * l1,
      );
      if (G) {
        const R = G.R,
          w = widthFor(G, arm ? 0.9 : 0.95),
          amp = depthFor(G, 1.1);
        G.far0 = 1.35 * R;
        G.far1 = 1.9 * R;
        const F1 = perp(fwd, A1),
          S1 = norm(cross(A1, F1)),
          sideA = dot(S1, arm ? up : outw) >= 0 ? S1 : mul(S1, -1);
        //
        const dirs = arm
          ? [
              ['front', F1, 6, 55, 1],
              ['back', mul(F1, -1), 5, 35, 0.85],
              ['up', sideA, 6, 55, 0.95],
              ['down', mul(sideA, -1), 8, 60, 0.95],
            ]
          : [
              ['front', F1, 8, 75, 1.05],
              ['back', mul(F1, -1), 4, 25, 0.65],
              ['out', sideA, 5, 40, 0.85],
              ['in', mul(sideA, -1), 4, 20, 0.55],
            ];
        for (const [lab, D, f0, f1, g] of dirs) {
          const r = seedOf(rig.name[L.upper] + lab),
            N = g < 0.7 ? Math.min(cnt(3), 2) : cnt(3);
          //
          const runs = freeRun(G, -0.3 * R, 0.62 * l1, D, 28).filter(([a]) => a < 0.42 * l1);
          if (!runs.length) continue;
          const run =
            runs.find(([a, b]) => b - a > 4 * w) || runs.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
          const lead = Math.max(run[0] + 0.7 * w, (arm ? 0.5 : 0.7) * R);
          if (lead > 0.45 * l1) continue;
          const F = stackSet(G, w, amp * g, r, {
            count: N,
            s0: lead,
            dir: 1,
            room: Math.max(0, Math.min(run[1], 0.6 * l1) - lead - 1.5 * w),
            half: arm ? 1.75 : 1.9,
            jitter: 0.45,
            tilt: 0.14,
            fan: 0.4 * R,
          });
          //
          const o = dot(cross(A1, D), outw);
          if (!arm && Math.abs(o) > 0.5)
            for (const f of F) {
              if (o > 0) f.hr = Math.max(f.hr, 2.1);
              else f.hl = Math.max(f.hl, 2.1);
            }
          emit(
            `${ball.kind}.${rig.name[L.upper]}.${lab}`,
            G,
            D,
            bendField(F, R),
            { bone: L.upper, parent: L.root, along: A1, mode: 'bend', dir: D, spread: 90, from: f0, to: f1 },
            { kind: 'bend', joint: ball.kind, bone: rig.name[L.upper], dir: D, at: ball.O, count: F.length, side: lab },
          );
        }
      } else out.skipped.push(rig.name[L.upper]);
    }
    //
    let cuffTop = cuff ?? 0.9 * l2;
    if (W0 && cuff != null && o.cuffs !== false && allow('cuff', L.end) && !rec.failed.has(L.end)) {
      const G = { ...W0, vs: W0.vs.filter((q) => q.s > 0.2 * l2) },
        rs = G.vs.filter((q) => q.s > cuff - 0.3 * l2 && q.s < cuff && !isTrim[q.v]).map((q) => q.r);
      if (rs.length > 8) {
        G.R = median(rs);
        const w = widthFor(G, 0.95),
          amp = depthFor(G, 0.7),
          r = seedOf(rig.name[L.end] + 'cuff');
        const room = Math.max(0, Math.min(cuff - 1.2 * w - 0.55 * cuff, (arm ? 0.3 : 0.35) * l2));
        const F = stackSet(G, w, amp, r, {
          count: cnt(arm ? 2 : 3),
          s0: cuff - 1.0 * w,
          dir: -1,
          room,
          half: 2.0,
          th: 1.6 + (r() - 0.5) * 0.8,
          jitter: 1.4,
          tilt: 0.14,
        });
        //
        cuffTop = Math.min(...F.map((f) => f.s)) - 1.5 * w;
        const base = restK ? 0.5 : 0;
        const f = bendField(F, G.R);
        emit(
          `cuff.${rig.name[L.end]}`,
          G,
          inner,
          (s, th) => f(s, th) * (1 - ss(cuff - 0.6 * w, cuff + 0.3 * w, s)),
          {
            bone: L.end,
            parent: L.lower,
            along: A2,
            mode: 'swing',
            curve: [
              [0, base],
              [arm ? 45 : 25, 1],
            ],
            or: [
              {
                bone: L.lower,
                parent: L.upper,
                along: A2,
                mode: 'swing',
                curve: [
                  [10, base],
                  [90, Math.max(base, 0.7)],
                ],
              },
            ],
          },
          { kind: 'bend', joint: 'cuff', bone: rig.name[L.end], at: mad(hinge.O, A2, cuff), count: F.length },
        );
      }
    }
    //
    if (W0 && restK > 0 && allow('rest', L.lower)) {
      const G = { ...W0 },
        R = G.R,
        w = widthFor(G, 1.4),
        amp = depthFor(G, 0.3) * restK,
        r = seedOf(rig.name[L.lower] + 'rest');
      const a = straight ? Math.max(top + 1.5 * w, -0.7 * l1) : 0.1 * l2,
        b = cuffTop;
      if (b - a > 2.5 * w) {
        const N = clamp(Math.round((b - a) / (6 * w)), 2, arm ? 3 : 5),
          slack = [],
          taut = [];
        let s = a + ((0.2 + 0.3 * r()) * (b - a)) / N,
          i = 0;
        const step = (b - a) / N,
          ph = r() < 0.5 ? 1 : -1;
        for (; i < N && s < b; i++, s += step * (0.7 + 0.6 * r())) {
          const h = 1.2 + 0.8 * r(),
            lean = r() < 0.5 ? 1 : -1,
            k = (i % 2 ? 1 : -1) * ph;
          const mk = (th) =>
            fold(r, G, w * (0.9 + 0.4 * r()), amp * (0.6 + 0.5 * r()), {
              s: s + (r() - 0.5) * step * 0.4,
              th,
              half: h,
              hl: h * (0.8 + 0.4 * r()),
              hr: h * (0.8 + 0.4 * r()),
              cap: 1.4 * amp,
              tilt: (r() - 0.5) * 0.5,
              bow: (r() - 0.5) * 1.5 * w,
              lean,
              k: Math.max(1.2, steepFor(G, w)),
            });
          slack.push(mk(k * (0.2 + 0.7 * r())));
          taut.push(mk(Math.PI - k * (0.2 + 0.7 * r())));
        }
        const edgeF = (s) => ss(a - 2 * w, a, s) * (1 - ss(b, b + 2 * w, s));
        const fs = bendField(slack, R),
          ft = bendField(taut, R),
          info = { kind: 'rest', joint: hinge.kind, bone: rig.name[L.lower], at: hinge.O, count: N };
        const sw = { bone: L.lower, parent: L.upper, along: A2, mode: 'swing' };
        emit(
          `rest.${rig.name[L.lower]}.slack`,
          G,
          inner,
          (s, th) => fs(s, th) * edgeF(s),
          {
            ...sw,
            curve: [
              [0, 1],
              [h1, 0.7],
            ],
          },
          { ...info, side: 'slack' },
        );
        emit(
          `rest.${rig.name[L.lower]}.taut`,
          G,
          inner,
          (s, th) => ft(s, th) * edgeF(s),
          {
            ...sw,
            curve: [
              [h0, 1],
              [mix(h0, h1, 0.8), 0.1],
            ],
          },
          { ...info, side: 'taut' },
        );
      }
    }
    //
    if (arm && o.twist !== false && allow('twist', L.lower) && !rec.failed.has(L.end)) {
      const end = cuff ?? l2,
        c = 0.55 * end;
      const G = gather(hinge.O, A2, 0.05 * l2, end, 0.6 * l2, (v, s) => {
        const w = segW(v, l, 1) + segW(v, l, 0) * (s > 0 ? 1 : 0) + 0.5 * segW(v, l, 2);
        return (
          (w > 0.02 ? ss(0.3, 0.7, w) : loose[src[v]] > 0.5 ? 1 : 0) *
          ss(0.05 * l2, 0.22 * l2, s) *
          (1 - ss(end - 0.15 * l2, end, s))
        );
      });
      if (G) {
        const R = G.R,
          w = widthFor(G, 1.0),
          amp = depthFor(G, 0.65),
          N = cnt(3);
        for (const hand of [1, -1]) {
          const F = twistSet(G, w * 1.1, amp, seedOf(rig.name[L.lower] + 'tw' + hand), {
            count: N,
            c,
            half: 0.5 * end,
            hand,
          });
          emit(
            `twist.${rig.name[L.lower]}.${hand > 0 ? 'pos' : 'neg'}`,
            G,
            G.E1,
            runField(F, R),
            { bone: L.lower, parent: L.upper, also: L.end, along: A2, mode: 'twist', from: 8 * hand, to: 70 * hand },
            { kind: 'twist', joint: 'forearm', bone: rig.name[L.lower], at: mad(hinge.O, A2, c), count: N, hand },
          );
        }
      }
    }
  });
  //
  if (rig.waist) {
    const { root, bone, top } = rig.waist,
      A = up,
      O = at(bone),
      H = 0.3 * unit;
    const J0 = {
      a: root,
      b: top,
      O,
      A,
      len: H,
      l: -1,
      k: 0,
      inner: perp(fwd, A),
      out: left,
      kind: 'waist',
      ball: true,
    };
    joints.set(bone, J0);
    if (top !== bone) joints.set(top, { ...J0, O: at(top) });
    if (o.auto !== false && o.waist !== false && allow('waist', bone) && !rec.failed.size) {
      const G = gather(
        O,
        A,
        -0.6 * H,
        0.7 * H,
        1.2 * H,
        (v, s) => (1 - ss(0.1, 0.5, anyW(v))) * ss(-0.6 * H, -0.35 * H, s) * (1 - ss(0.45 * H, 0.7 * H, s)),
        (s) => Math.abs(s) < 0.3 * H,
      );
      if (G) {
        const R = G.R,
          w = Math.max(0.17 * R, 3 * G.edge),
          amp = o.depth ?? clamp(0.08 * R, 0.006 * unit, 0.015 * unit);
        const F1 = perp(fwd, A),
          S1 = perp(left, A);
        for (const [lab, D, f0, f1, g] of [
          ['front', F1, 4, 35, 1],
          ['left', S1, 3, 15, 0.6],
          ['right', mul(S1, -1), 3, 15, 0.6],
        ]) {
          const N = g < 1 ? 2 : cnt(3),
            F = bendSet(G, w, amp * g, seedOf('waist' + lab), { count: N, c: 0.05 * H, gap: 2.8, half: 1.0, fan: 0.1 });
          emit(
            `waist.${rig.name[bone]}.${lab}`,
            G,
            D,
            bendField(F, R),
            { bone: top, parent: root, along: A, mode: 'bend', dir: D, spread: 90, from: f0, to: f1 },
            { kind: 'bend', joint: 'waist', bone: rig.name[bone], dir: D, at: O, count: N, side: lab },
          );
        }
      }
    }
  }
  //
  const own = [...list(o.list), ...list(o.folds), ...list(o.add), ...list(o.extra)];
  own.forEach((f, i) => {
    if (!f || typeof f !== 'object') return;
    const bn = f.bone ?? f.joint,
      b = typeof bn === 'number' ? bn : (C.bIndex.get(bn) ?? -1);
    if (b < 0) {
      console.warn(`characters: ${C.name}: fold ${i}: no bone ${bn}`);
      return;
    }
    let j = joints.get(b);
    if (!j) {
      const kid = bones.findIndex((c, k) => rig.par[k] === b && len(sub(c.at, at(b))) > 1e-4),
        tail = f.tail || bones[b].tail || (kid >= 0 ? at(kid) : null);
      const e = tail ? sub(tail, at(b)) : mul(up, 0.25 * unit),
        A = norm(f.along || e);
      j = {
        a: f.parent != null ? (typeof f.parent === 'number' ? f.parent : (C.bIndex.get(f.parent) ?? -1)) : rig.par[b],
        b,
        O: at(b),
        A,
        len: len(e),
        l: -2,
        k: 0,
        inner: perp(fwd, A),
        out: left,
        kind: 'own',
        ball: true,
      };
    }
    const kind = f.kind || 'bend',
      A = f.along ? norm(f.along) : j.A,
      r = seedOf((f.name || rig.name[b]) + '#' + i + (f.seed || ''));
    let c =
      typeof f.at === 'number'
        ? f.at * j.len
        : f.at?.length === 3
          ? dot(sub(f.at, j.O), A)
          : kind === 'bend'
            ? j.ball && j.k === 0 && j.l >= 0
              ? 0.22 * j.len
              : 0
            : kind === 'twist'
              ? 0.55 * j.len
              : 0.3 * j.len;
    const sideV = (s) => {
      if (s == null) return null;
      if (typeof s === 'number') return qr(qax(A, s * D2R), perp(fwd, A));
      if (s.length === 3) return perp(s, A);
      const t = {
        front: fwd,
        forward: fwd,
        back: mul(fwd, -1),
        rear: mul(fwd, -1),
        out: j.out,
        outer: j.out,
        outside: j.out,
        in: mul(j.out, -1),
        inner: j.inner,
        inside: j.inner,
        up,
        top: up,
        down: mul(up, -1),
        under: mul(up, -1),
        left,
        right: mul(left, -1),
      }[s];
      return t ? perp(t, A) : null;
    };
    let D = sideV(f.side ?? f.dir);
    if (!D && f.at?.length === 3) {
      const q = sub(f.at, j.O),
        p = mad(q, A, -dot(q, A));
      if (len(p) > 0.01 * unit) D = norm(p);
    }
    const reach = Math.max(f.length || 0, 0.5 * j.len) + 0.1 * unit;
    const mask =
      j.l >= 0
        ? (v, s) => {
            const w = limbW(v, j.l);
            return j.k === 0
              ? (1 - ss(0.1, 0.5, anyW(v) - w)) * Math.max(ss(0.1, 0.5, w), 1 - ss(0, 0.2 * j.len, s))
              : ss(0.2, 0.6, w);
          }
        : j.l === -1
          ? (v) => 1 - ss(0.1, 0.5, anyW(v))
          : (v) => {
              let w = 0;
              const s = src[v];
              for (let k = 0; k < K; k++) {
                const q = J[s * K + k];
                if (q === b || q === j.a || rig.seg[q] === b) w += W[s * K + k];
              }
              return ss(0.1, 0.5, w);
            };
    const only = f.parts ? new Set(C.parts.map((p, k) => (matches(p.name, f.parts) ? k : -1))) : null;
    const G = gather(
      j.O,
      A,
      c - reach,
      c + reach,
      f.radius ? 2.2 * f.radius : Math.max(0.8 * j.len, 0.3 * unit),
      only ? (v, s) => (only.has(owner[v]) || isTrim[v] ? mask(v, s) : 0) : mask,
      (s) => Math.abs(s - c) < 0.25 * j.len + 0.03 * unit,
    );
    if (!G) {
      console.warn(`characters: ${C.name}: fold ${i}: no fabric near ${rig.name[b]}`);
      return;
    }
    if (f.radius) G.R = f.radius;
    const R = G.R,
      w = f.width ? f.width / 2.5 : widthFor(G, j.l === -1 ? 0.6 : 1),
      amp = f.depth ?? depthFor(G, kind === 'bend' ? 1 : 0.75),
      N = clamp(f.count ?? 3, 1, 8);
    const nm = f.name || `own${i}.${rig.name[b]}`,
      info = { kind, joint: j.kind, bone: rig.name[b], at: mad(j.O, A, c), count: N, own: true };
    const range = (a, z) => ({
      from: f.from ?? a,
      to: f.to ?? z,
      ...(f.curve ? { curve: f.curve } : {}),
      ...(f.gain != null ? { gain: f.gain } : {}),
    });
    const base = { bone: f.by != null ? f.by : j.b, parent: f.parent ?? j.a, along: A };
    if (kind === 'twist') {
      const L = rig.limbs[j.l],
        also = L && j.k === 1 ? { also: L.end } : {};
      for (const hand of f.hand ? [Math.sign(f.hand)] : [1, -1]) {
        const F = twistSet(G, w, amp, r, {
          count: N,
          c,
          half: (f.length ?? 0.7 * j.len) / 2,
          hand,
          ang: (f.angle ?? 45) * D2R,
        });
        if (D) F.forEach((q, k) => (q.th = [0, 0.9, -0.8, 1.7, -1.6][k % 5]));
        const g = range(8, 70);
        emit(
          `${nm}.${hand > 0 ? 'pos' : 'neg'}`,
          G,
          D || G.E1,
          runField(F, R),
          f.drive || {
            ...base,
            ...also,
            mode: 'twist',
            ...g,
            from: g.from * hand,
            to: g.to * hand,
            ...(g.curve ? { curve: g.curve.map(([x, y]) => [x * hand, y]).sort((p, q) => p[0] - q[0]) } : {}),
          },
          { ...info, hand },
        );
      }
      return;
    }
    if (kind === 'pull') {
      //
      D ||= mul(j.inner, -1);
      const F = pullSet(G, w, amp, r, { count: N, c, half: (f.length ?? 0.5 * j.len) / 2, ang: (f.angle ?? 0) * D2R });
      emit(
        nm,
        G,
        D,
        runField(F, R),
        f.drive || {
          ...base,
          mode: 'bend',
          dir: f.toward ? sideV(f.toward) : mul(D, -1),
          spread: f.spread ?? 90,
          ...range(10, 70),
        },
        { ...info, dir: D },
      );
      return;
    }
    const sides = D
      ? [['', D]]
      : j.ball
        ? (() => {
            const F1 = perp(fwd, A),
              S1 = norm(cross(A, F1));
            return [
              ['.a', F1],
              ['.b', S1],
              ['.c', mul(F1, -1)],
              ['.d', mul(S1, -1)],
            ];
          })()
        : [['', j.inner]];
    for (const [suf, S] of sides) {
      const F = bendSet(G, w, amp, r, {
        count: N,
        c,
        gap: f.spacing ? f.spacing / w : 2.8,
        half: f.length ? f.length / 2 / R : j.l === -1 ? 1.0 : 1.8,
        fan: f.angle != null ? Math.tan(f.angle * D2R) : 0.14,
      });
      if (f.length)
        F.forEach((q, k) => {
          q.half = q.hl = q.hr = Math.min(2.6, (f.length / 2 / R) * (k ? 0.6 + 0.3 * r() : 1));
          q.max = 5.2;
        });
      emit(
        nm + suf,
        G,
        S,
        bendField(F, R),
        f.drive || {
          ...base,
          mode: 'bend',
          dir: S,
          spread: f.spread ?? (j.ball ? 90 : 100),
          ...range(j.l === -1 ? 4 : 10, j.l === -1 ? 35 : j.ball ? 70 : 100),
        },
        { ...info, dir: S },
      );
    }
  });
  out.shapes = shapes;
  return out;
}

//
function normalDelta(C, s) {
  const { P, I, group, nG, n } = C,
    mark = new Uint8Array(nG),
    acc0 = new Map();
  for (const v of s.idx) mark[group[v]] = 1;
  const get = (g) => {
    let a = acc0.get(g);
    if (!a) acc0.set(g, (a = [0, 0, 0, 0, 0, 0]));
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!mark[group[a]] && !mark[group[b]] && !mark[group[c]]) continue;
    for (let m = 0; m < 2; m++) {
      const q = (v) =>
        m
          ? [P[3 * v] + s.d[3 * v], P[3 * v + 1] + s.d[3 * v + 1], P[3 * v + 2] + s.d[3 * v + 2]]
          : [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
      const A = q(a),
        f = cross(sub(q(b), A), sub(q(c), A));
      for (const v of [a, b, c]) {
        const e = get(group[v]);
        for (let k = 0; k < 3; k++) e[3 * m + k] += f[k];
      }
    }
  }
  const dn = new Float32Array(n * 3);
  for (const v of s.idx) {
    const e = acc0.get(group[v]);
    if (!e) continue;
    const d = sub(norm(e.slice(3)), norm(e.slice(0, 3)));
    dn.set(d, 3 * v);
  }
  return dn;
}
