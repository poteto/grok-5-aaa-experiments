//
//
//
import * as k from './kit.js';
import * as H from './hw.js';
import * as PR from './profile.js';
const {
  rod,
  tube,
  box,
  bar,
  collar,
  madd,
  mul,
  norm,
  sub,
  add,
  cross,
  dot,
  PI,
  TAU,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  basis,
  sweep,
  cyl,
  cb,
  bezier,
  quadN,
  filletPath,
  poly,
  arr,
} = k;
const { screw, screws4, screwRow, tag, rr, slab, pocket, dring } = H;

/* 
                                                                                                                
                                                                                                            
 */
export const RECESS = {
  center: [0.33, -0.86, -0.22],
  normal: [-0.3, 0.93, 0.23],
  along: [0.88, 0.36, -0.31],
  across: [-0.37, 0.11, -0.92],
  size: [0.6, 0.6],
  wall: 0.3,
  shelf: [1.12, 0.6],
};
/*                                                                                              */
export const FOOT = { center: [0.5, -1.5, 0.42], normal: [0, 1, 0], forward: [-0.37, 0, -0.93], size: [0.5, 0.35] };

const O0 = PR.OPENINGS[0],
  HF = k.on(O0.x, PR.radius(O0.x), O0.th * k.D2R);
const toH = (p, dir) => {
  const d = dir ? p : sub(p, [HF[12], HF[13], HF[14]]);
  return [0, 4, 8].map((i) => d[0] * HF[i] + d[1] * HF[i + 1] + d[2] * HF[i + 2]);
};
const v3 = (v) => {
  const a = isObj(v) ? (v.hatch ?? v.at ?? v.dir ?? v.position) : v;
  return a && typeof a !== 'string' && a.length === 3 && [...a].every(Number.isFinite) ? [...a] : null;
};
const v2 = (v) =>
  v && typeof v !== 'string' && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[v.length - 1])
    ? [v[0], v[v.length - 1]]
    : null;
//
const inRoom = (c) => c && Math.abs(c[0]) < 1.6 && Math.abs(c[2]) < 1.4 && c[1] < 0.2 && c[1] > -2.7;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);

//
function wishes(s, loose = true) {
  if (!s || (typeof s !== 'object' && typeof s !== 'function')) return null;
  const out = {};
  const pick = (...n) => {
    for (const q of n) if (s[q] != null) return s[q];
  };
  let r = pick('recess', 'lockRecess', 'RECESS', 'LOCK_RECESS', 'stowRecess');
  if (r == null && isObj(s.shelf) && (s.shelf.center || s.shelf.at)) r = s.shelf;
  let f = pick('lockFoot', 'LOCK_FOOT', 'footC', 'footPlate', 'lockFootPlate', 'cFoot');
  if (f == null && loose && r != null && s.foot != null && s.foot.x == null) f = s.foot;
  if (r === false || isObj(r)) out.recess = r;
  if (f === false || isObj(f) || v3(f)) out.foot = f;
  if (s.stowage === false || s.shipStowage === false || s.ownStowage === true || s.ownShelf === true) out.off = true;
  if (isObj(s.stowage) && (s.stowage.recess || s.stowage.lockFoot || s.stowage.foot))
    Object.assign(out, wishes(s.stowage) || {});
  return Object.keys(out).length ? out : null;
}
export const hasStow = (s, loose) => !!wishes(s, loose);

/*                                                                                                          */
export function stowSpec(s, base = { recess: RECESS, foot: FOOT }, loose = true) {
  let R = base.recess || RECESS,
    F = base.foot || FOOT,
    noR = !base.recess,
    noF = !base.foot;
  const w = wishes(s, loose);
  if (w?.off) {
    noR = noF = true;
  }
  const r = w?.recess;
  if (r === false) noR = true;
  else if (r) {
    let c = v3(r.center ?? r.at ?? r.position ?? r.centre);
    const world = !!c && Math.abs(c[0]) > 5;
    if (world) c = toH(c);
    if (inRoom(c)) {
      const D = (v) => {
        const a = v3(v);
        return a && world ? toH(a, true) : a;
      };
      const n = D(r.normal ?? r.up) || R.normal,
        a = D(r.along ?? r.axis) || R.along;
      const moved = !!(r.normal || r.up || r.along || r.axis);
      const size = v2(r.size ?? r.gap) || R.size;
      if (size[0] > 1.6) size[0] = R.size[0];
      const shelf = v2(r.shelf ?? r.deck) || (r.size || r.gap ? [size[0] + 0.52, size[1]] : R.shelf);
      R = {
        center: c,
        normal: n,
        along: a,
        across: D(r.across) || (moved ? mul(cross(a, n), -1) : R.across),
        size,
        wall: typeof r.wall === 'number' ? r.wall : R.wall,
        shelf,
      };
      if (!w.off) noR = false;
    }
  }
  const f = w?.foot;
  if (f === false) noF = true;
  else if (f) {
    let c = v3(isObj(f) && !f.hatch ? (f.center ?? f.at ?? f.position) : f);
    const world = !!c && Math.abs(c[0]) > 5;
    if (world) c = toH(c);
    if (inRoom(c)) {
      const D = (v) => {
        const a = v3(v);
        return a && world ? toH(a, true) : a;
      };
      const same = k.dist(c, FOOT.center) < 0.01 && k.dist(R.center, RECESS.center) < 0.01;
      let fw =
        D(f.forward ?? f.face ?? f.facing) || (same ? FOOT.forward : [R.center[0] - c[0], 0, R.center[2] - c[2]]);
      if (Math.hypot(...fw) < 1e-3) fw = FOOT.forward;
      F = { center: c, normal: D(f.normal ?? f.up) || [0, 1, 0], forward: fw, size: v2(f.size) || F.size };
      if (!w.off) noF = false;
    }
  }
  return { recess: noR ? null : R, foot: noF ? null : F };
}

const val = (v, ...a) => (typeof v === 'function' ? v(...a) : v);
const fromMod = async (m, L) => {
  for (const q of [m, m?.default]) {
    if (!q) continue;
    try {
      const o = {};
      for (const n of [
        'recess',
        'lockRecess',
        'RECESS',
        'LOCK_RECESS',
        'stowRecess',
        'shelf',
        'lockFoot',
        'LOCK_FOOT',
        'footC',
        'footPlate',
        'lockFootPlate',
        'stowage',
        'shipStowage',
        'ownStowage',
        'ownShelf',
      ])
        if (q[n] != null) o[n] = await val(q[n], L);
      if (o.foot == null && q.foot != null && (o.recess || o.RECESS)) o.foot = await val(q.foot, L);
      if (wishes(o)) return o;
    } catch {}
  }
  return null;
};

/* 
                                                                                                                 
                                                                                                              
                                                                                        
 */
export async function findStow(ctx, L) {
  const cfg = ctx.cfg || {},
    srcs = [];
  //
  const site = ctx.film?.site;
  if (site?.recess?.shelf) srcs.push({ recess: site.recess, lockFoot: site.lockFoot });
  const soft = ctx.mods?.soft && ctx.slots?.soft !== 'standin' ? await fromMod(ctx.mods.soft, L) : null;
  if (soft) srcs.push(soft);
  try {
    const reg = await import(new URL('../host/registry.js', import.meta.url).href);
    if (reg.HOOKS?.lock) {
      const h = await fromMod(await reg.HOOKS.lock(), L);
      if (h) srcs.push(h);
    }
  } catch {}
  if (L.stow) srcs.push({ recess: L.stow.recess, lockFoot: L.stow.lockFoot ?? L.stow.foot, stowage: L.stow.stowage });
  srcs.push(cfg, cfg.ship);
  let spec = { recess: RECESS, foot: FOOT };
  for (const s of srcs) if (s) spec = stowSpec(s, spec);
  return spec;
}
/*                                                                */
export function lateStow(spec, srcs) {
  for (const s of srcs)
    if (s)
      for (const q of [s, s.perf, s.cast?.C, s.crew?.C, s.softCfg])
        if (q && typeof q === 'object') spec = stowSpec(q, spec);
  return spec;
}
/*                                                */
export function standIns(items) {
  let recess = false,
    foot = false;
  for (const it of items || []) {
    if (!it || it.slot === 'ship' || /^ship-/.test(String(it.id))) continue;
    if (it.slot && !['astro', 'soft'].includes(it.slot)) continue;
    const n = String(it.id) + ' ' + String((Array.isArray(it.model) ? it.model[0] : it.model)?.name || '');
    if (/bag|strap|tether|line|hook|glove|astro\.[ABC]/i.test(String(it.id))) continue;
    if (/shelf|tray|recess/i.test(n)) recess = true;
    if (/foot[-_. ]?(plate|bar|rest|restraint)|lock[-_. ]?foot/i.test(n)) foot = true;
  }
  return { recess, foot };
}

/*                                                                                                      */
export function recessFrame(S = RECESS) {
  const y = norm(S.normal),
    x = norm(madd(S.along, y, -dot(S.along, y)));
  return basis(x, y, cross(x, y), S.center);
}
export function recessRecord(S = RECESS) {
  return {
    center: [...S.center],
    normal: [...S.normal],
    along: [...S.along],
    across: [...S.across],
    size: [...S.size],
    wall: S.wall,
    shelf: [...S.shelf],
    matrix: recessFrame(S),
  };
}
export function footFrame(S = FOOT) {
  const y = norm(S.normal || Y);
  let z = madd(S.forward, y, -dot(S.forward, y));
  if (k.len(z) < 1e-4) z = cross(y, X);
  z = norm(z);
  return basis(cross(y, z), y, z, S.center);
}
export const footRecord = (S = FOOT) => ({
  center: [...S.center],
  normal: [...S.normal],
  forward: [...S.forward],
  size: [...S.size],
  matrix: footFrame(S),
});

const face = (K, c, n, fn) => K.at(basis(cross(n, [0, -1, 0]), n, [0, -1, 0], c), fn);
const flat = (K, m, w, d, x, y, z) =>
  quadN(
    K.g(m),
    [x - w / 2, y, z - d / 2],
    [x + w / 2, y, z - d / 2],
    [x + w / 2, y, z + d / 2],
    [x - w / 2, y, z + d / 2],
    Y,
  );
const disc = (K, m, r, x, y, z, n = 10) =>
  poly(K.g(m), arr(n + 1, (t) => [x + Math.cos(t * TAU) * r, y, z + Math.sin(t * TAU) * r]).slice(0, n), Y);

function strut(K, a, b, r = 0.018) {
  if (k.dist(a, b) < 0.05) return;
  rod(K.g('mill'), a, b, r, 12);
  const d = norm(sub(b, a));
  for (const [p, s] of [
    [a, 1],
    [b, -1],
  ])
    collar(K.g('millT'), madd(p, d, s * 0.05), d, r * 1.35, 0.05, 10);
}
function mount(K, p, n) {
  K.at(k.frameY(n, p), () => {
    slab(K, 'millS', rr(0.12, 0.12, 0.02, 2), 0, 0.012, 0.003);
    cyl(K.g('millT'), 0.03, 0.012, 0.05, 10, { capBot: false });
    screws4(K, 0.085, 0.085, 0.012, 0.006);
  });
}
//
//
const DEEP = {
  fwd: [
    [-0.02, 0.62, 1.1, 1.7],
    [-0.9, 0.9, 2.18, 2.6],
  ],
  aft: [
    [-0.62, 0.62, 0.4, 1.98],
    [-1.12, -0.74, 0.58, 1.86],
    [0.74, 1.12, 0.58, 1.86],
    [-1, 1, 2.08, 2.6],
  ],
  p: [
    [0.4, 1.04, 0.88, 1.52],
    [-0.05, 0.33, 0.9, 1.47],
    [-0.99, -0.15, 0.75, 1.55],
    [-1.05, -0.1, 1.72, 2.28],
    [-0.16, 1.16, 2.2, 2.6],
  ],
  m: [
    [-1.23, -0.31, 0.81, 1.57],
    [-0.01, 1.11, 1.84, 2.6],
    [-1.26, -0.24, 1.74, 2.6],
  ],
};
const deepAt = (id, q) => {
  const u = id === 'fwd' || id === 'aft' ? q[2] : q[0],
    d = -q[1],
    e = 0.06;
  return DEEP[id].some(([a, b, t, l]) => u > a - e && u < b + e && d > t - e && d < l + e);
};

//
function walls(LOCK, D, p) {
  const y = (dy) => Math.min(LOCK.top - 0.12, Math.max(-D + 0.1, p[1] - dy));
  const cx = k.clamp(p[0], LOCK.x0 + 0.15, LOCK.x1 - 0.15),
    cz = k.clamp(p[2], -LOCK.hw + 0.15, LOCK.hw - 0.15);
  return [
    { id: 'fwd', d: LOCK.x1 - p[0], at: (dy) => [LOCK.x1, y(dy), cz], n: [-1, 0, 0] },
    { id: 'aft', d: p[0] - LOCK.x0, at: (dy) => [LOCK.x0, y(dy), cz], n: X },
    { id: 'm', d: p[2] + LOCK.hw, at: (dy) => [cx, y(dy), -LOCK.hw], n: Z },
    { id: 'p', d: LOCK.hw - p[2], at: (dy) => [cx, y(dy), LOCK.hw], n: [0, 0, -1] },
  ];
}

/*                                                                                                                    */
export function caseOf(S, FT) {
  const F = recessFrame(S),
    [l, w] = S.shelf,
    far = dot(S.across, [F[8], F[9], F[10]]) > 0 ? 1 : -1;
  let cw = w * 0.7,
    z = 0;
  if (FT) {
    const d = sub(FT.center, S.center),
      back = -(d[0] * F[8] + d[1] * F[9] + d[2] * F[10]) * far;
    //
    const room = back - 0.47;
    if (room < cw / 2) {
      const edge = cw / 2,
        near = k.clamp(room, -0.02, cw / 2);
      cw = edge + near;
      z = far * (edge - cw / 2);
    }
  }
  return { cl: l * 0.7, cw, ch: CASE, z };
}

/*                                                                                                                 */
export function supports(LOCK, D, { recess: S, foot: FT }) {
  const arms = [];
  let post = null;
  if (S) {
    const F = recessFrame(S),
      { cl, z } = caseOf(S, FT);
    const ends = [-0.4, 0.4].map((e) => k.G.xfP(F, [e * cl, -0.07 - CASE, z]));
    //
    const cost = (wl, p, q) => {
      let c = k.dist(p, q);
      if (FT) {
        const d = sub(q, p),
          t = k.clamp(dot(sub(FT.center, p), d) / (dot(d, d) || 1), 0, 1),
          m = madd(p, d, t);
        if (Math.hypot(m[0] - FT.center[0], m[2] - FT.center[2]) < 0.45) c += 3;
      }
      return c;
    };
    //
    const options = (p) =>
      walls(LOCK, D, p).map((wl) => {
        let best = null;
        for (const s of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3])
          for (const up of [0, 0.1, 0.18]) {
            const w2 = walls(LOCK, D, add(p, wl.n[0] ? [0, 0, s] : [s, 0, 0])).find((w) => w.id === wl.id);
            const q = w2.at(0.05 - up),
              drop = Math.min(0.7, 0.3 + wl.d * 0.4);
            let q2 = w2.at(drop);
            if (deepAt(wl.id, q2))
              for (const e of [0.12, 0.24, -0.12])
                if (!deepAt(wl.id, w2.at(drop + e))) {
                  q2 = w2.at(drop + e);
                  break;
                }
            const c =
              cost(wl, p, q) + Math.abs(s) * 0.5 + up + (deepAt(wl.id, q) ? 0.5 : 0) + (deepAt(wl.id, q2) ? 0.2 : 0);
            if (!best || c < best.c - 1e-6) best = { c, wall: wl.id, p, q, q2, n: wl.n };
          }
        return best;
      });
    let best = null;
    const A = options(ends[0]),
      B = options(ends[1]);
    for (const a of A)
      for (const b of B) {
        if (a.wall === b.wall) continue;
        const c = a.c + b.c;
        if (!best || c < best.c) best = { c, w: [a, b] };
      }
    for (const { c, ...a } of best.w) arms.push(a);
  }
  if (FT) {
    const top = k.G.xfP(footFrame(FT), [0, -0.12, 0]),
      knee = [top[0], Math.max(-D + 0.15, top[1] - 0.25), top[2]];
    //
    const away = S ? sub(FT.center, S.center) : [0, 0, 1];
    let best = null;
    for (const wl of walls(LOCK, D, knee))
      for (const s of [0, 0.15, -0.15, 0.3, -0.3]) {
        const w2 = walls(LOCK, D, add(knee, wl.n[0] ? [0, 0, s] : [s, 0, 0])).find((w) => w.id === wl.id),
          base = w2.at(0),
          b2 = w2.at(0.4);
        const c =
          k.dist(knee, base) +
          (dot(wl.n, away) > 0 ? 0.8 : 0) +
          (deepAt(wl.id, base) ? 0.4 : 0) +
          (deepAt(wl.id, b2) ? 0.2 : 0);
        if (!best || c < best.c - 1e-6) best = { c, wall: wl.id, top, knee, base, b2, n: wl.n };
      }
    const { c, ...o } = best;
    post = o;
  }
  return { arms, post };
}
const CASE = 0.14;

export function stowage(K, LOCK, D, spec = stowSpec()) {
  if (spec.recess) shelf(K, LOCK, D, spec.recess, spec.foot);
  if (spec.foot) footPlate(K, LOCK, D, spec.foot, spec.recess);
}

function shelf(K, LOCK, D, S, FT) {
  const F = recessFrame(S),
    [l, w] = S.shelf,
    hl = l / 2,
    hw = w / 2,
    gap = Math.min(S.size[0] / 2, hl - 0.05);
  //
  const far = dot(S.across, [F[8], F[9], F[10]]) > 0 ? 1 : -1;
  const W = (p) => k.G.xfP(F, p);
  K.at(F, () => {
    //
    box(K.g('millS'), l - 0.03, 0.012, w - 0.03, [0, -0.008, 0]);
    for (const s of [-1, 1]) {
      cb(K, 'millW', l, 0.045, 0.035, [0, -0.0225, s * (hw - 0.0175)], 0.006);
      cb(K, 'millW', 0.035, 0.045, w - 0.07, [s * (hl - 0.0175), -0.0225, 0], 0.006);
      //
      box(K.g('dark'), l - 0.08, 0.008, 0.002, [0, -0.024, s * (hw + 0.0005)]);
      box(K.g('dark'), 0.002, 0.008, w - 0.1, [s * (hl + 0.0005), -0.024, 0]);
    }
    //
    const y = -0.0014;
    for (const q of [-0.32, 0.32]) {
      flat(K, 'mill', l - 0.1, 0.036, 0, y - 0.0002, q * w);
      flat(K, 'dark', l - 0.12, 0.01, 0, y + 0.0002, q * w);
      if (K.near) for (let x = -hl + 0.08; x < hl - 0.07; x += 0.0508) disc(K, 'dark', 0.0105, x, y + 0.0004, q * w, 8);
    }
    //
    const n = Math.max(2, Math.round((l - 0.16) / 0.075));
    for (let i = 0; i < n; i++)
      for (const q of [-0.16, 0, 0.16]) {
        const x = (i - (n - 1) / 2) * 0.075;
        disc(K, 'millW', 0.024, x, y, q * w, 14);
        disc(K, 'millD', 0.019, x, y + 0.0004, q * w, 14);
      }
    //
    for (const s of [-1, 1]) flat(K, 'pntY', 0.012, w - 0.1, s * gap, y + 0.0008, 0);
    //
    for (const s of [-0.28, 0.28]) cb(K, 'millS', l - 0.07, 0.035, 0.025, [0, -0.035, s * w], 0.004);
    for (const s of [-0.38, 0, 0.38]) cb(K, 'millS', 0.025, 0.03, w - 0.07, [s * l, -0.032, 0], 0.004);
    //
    cb(K, 'mill', l, 0.025, 0.012, [0, 0.0125, -far * (hw - 0.006)], 0.004);
    face(K, [0, -0.022, -far * (hw + 0.001)], [0, 0, -far], () => tag(K, 'STOW 2', 0.016, [0, 0.001, 0]));
    //
    const bz = far * (hw + 0.012),
      bh = 0.108;
    tube(
      K.g('mill'),
      filletPath(
        [
          [-hl, -0.03, bz],
          [-hl, bh, bz],
          [hl, bh, bz],
          [hl, -0.03, bz],
        ],
        0.04,
        5,
      ),
      0.012,
      12,
    );
    for (const x of [-gap, 0, gap]) {
      rod(K.g('mill'), [x, -0.03, bz], [x, bh, bz], 0.009, 10);
      collar(K.g('millT'), [x, 0.0, bz], Y, 0.014, 0.04, 10);
    }
    cb(K, 'millW', l, 0.06, 0.01, [0, 0.0, far * (hw + 0.004)], 0.003);
    //
    for (const s of [-1, 1])
      K.at(M(T(s * hl, 0, 0), RY((s * PI) / 2)), () => {
        const eh = 0.135,
          ew = w - 0.08;
        cb(K, 'millW', ew, eh + 0.04, 0.016, [0, eh / 2 - 0.02, 0.008], 0.004);
        rod(K.g('mill'), [-ew / 2, eh, 0.008], [ew / 2, eh, 0.008], 0.011, 12, true);
        face(K, [0, 0, 0.016], Z, () => {
          for (const q of [-1, 0, 1])
            pocket(K, ew * 0.22, 0.06, [q * ew * 0.31, 0, -eh * 0.5], 'millW', 0.004, 0.008, 'millD');
        });
        for (const q of [-1, 1])
          k.plate(
            K.g('millT'),
            [
              [0.016, -0.04],
              [0.016, 0.08],
              [0.06, -0.04],
            ],
            [q * ew * 0.46, 0, 0],
            Z,
            Y,
            0.01,
          );
      });
    //
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        const x = s * (gap + (hl - gap) / 2);
        K.at(M(T(x, -0.022, e * hw), RX((e * PI) / 2)), () => dring(K, [0, 0, 0], 0, 1));
      }
  });
  //
  const { ch, cl, cw, z: cz } = caseOf(S, FT);
  K.at(M(F, T(0, 0, cz)), () => {
    cb(K, 'wallF', cl, ch, cw, [0, -0.05 - ch / 2, 0], 0.012);
    cb(K, 'millS', cl + 0.03, 0.015, cw + 0.03, [0, -0.05, 0], 0.004);
    for (const e of [-1, 1])
      face(K, [0, -0.05 - ch / 2, (e * cw) / 2], [0, 0, e], () => {
        const t = H.panel(K, cl * 0.5, ch * 0.7, [-cl * 0.18, 0, 0], 'pntW', { t: 0.006, fast: H.dzus, r: 0.007 });
        H.card(K, 0.12, 0.06, [-cl * 0.25, t, 0]);
        H.perfGrille(K, cl * 0.25, ch * 0.5, [cl * 0.28, 0, 0]);
      });
    for (const e of [-1, 1]) cb(K, 'millT', 0.07, 0.07, 0.07, [e * cl * 0.4, -0.05 - ch - 0.02, 0], 0.01);
  });
  for (const { p, q, q2, n } of supports(LOCK, D, { recess: S, foot: FT }).arms) {
    if (k.dist(p, q) < 0.06) continue;
    k.beam(K.g('millW'), p, q, 0.05, 0.06, 0.008, Math.abs(norm(sub(q, p))[1]) > 0.95 ? X : Y, true);
    strut(K, k.lerp3(p, q, 0.1), q2, 0.018);
    mount(K, q, n);
    mount(K, q2, n);
  }
}

//
function footPlate(K, LOCK, D, FT, S) {
  const G = footFrame(FT),
    [fw, fd] = FT.size;
  K.at(G, () => {
    slab(K, 'millW', rr(fw, fd, 0.05, 4), -0.025, 0, 0.005);
    poly(
      K.g('millW'),
      rr(fw, fd, 0.05, 4).map((p) => [p[0], -0.025, p[1]]),
      [0, -1, 0],
    );
    cb(K, 'millS', fw - 0.08, 0.03, 0.06, [0, -0.04, 0], 0.006);
    for (const s of [-1, 1]) {
      const x = s * fw * 0.25;
      pocket(K, 0.11, fd * 0.6, [x, 0, 0], 'millW', 0.003, 0.008, 'rubber');
      const z = fd * 0.22;
      sweep(
        K.g('webK'),
        bezier([x - 0.085, 0, z], [x - 0.09, 0.17, z], [x + 0.09, 0.17, z], [x + 0.085, 0, z], 12),
        Z,
        0.04,
        0.006,
        { ch: 0 },
      );
      for (const e of [-1, 1]) {
        cb(K, 'millT', 0.025, 0.014, 0.06, [x + e * 0.088, 0.007, z], 0.003);
        screw(K, [x + e * 0.088, 0.014, z], 0.005);
      }
      cb(K, 'millT', 0.1, 0.03, 0.015, [x, 0.015, -fd / 2 + 0.02], 0.004);
    }
    cyl(K.g('millS'), 0.05, -0.09, -0.04, 14);
    cyl(K.g('millG'), 0.04, -0.13, -0.09, 14);
  });
  const { top, knee, base, b2, n } = supports(LOCK, D, { recess: S, foot: FT }).post;
  rod(K.g('mill'), top, knee, 0.028, 12);
  k.sphere(K.g('millT'), 0.04, 12, 8, knee);
  strut(K, knee, base, 0.025);
  mount(K, base, n);
  strut(K, knee, b2, 0.018);
  mount(K, b2, n);
}
