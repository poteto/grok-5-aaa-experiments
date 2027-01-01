//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
import { placements, SIZE, WELDS, RESOLVE, rrDist, markVar } from './layout.js';
import { hash } from './form.js';
import { build as buildGeo, cutOut, TAG } from './geo.js';
export { placements, SIZE, outline, perimeter, perimAt, rrDist, rootEdge, coverage, FILM, RESOLVE } from './layout.js';
export { WELDS, SCATTER, along, bead, markVar, markGroup, slot, hash, noise } from './form.js';
export { TAG };

export const defaults = {
  strength: 1,
  weld: 1,
  tint: 1,
  marks: 1,
  relief: 1,
  sheen: 1,
  density: 1,
  geometry: true,
  replace: true,
  skip: [],
  gap: 1,
  cover: 'film',
  seal: true,
};

//
const REG = (globalThis.__skinFeatures ||= {});
REG.claim ||= [];
REG.dense ||= [];
REG.parts ||= [];
REG.takes ||= [];
const testOf = (test) =>
  typeof test === 'function' ? test : (k, id) => [].concat(test).some((t) => t === k || t === id);
/* 
                                                                                                              
                                                             
 */
export function claim(test) {
  REG.claim.push(testOf(test));
}
/* 
                                                                                                      
                                                                                                    
 */
export function attach(fn) {
  REG.dense.push(fn);
}
/* 
                                                                                                      
                                                                               
                                                                                                                             
 */
//
export function handOver(o) {
  if (o && typeof o === 'object') REG.takes.push(o);
}
//
REG.placements = placements;
REG.claimPiece = claim;
REG.attach = attach;
REG.handOver = handOver;
REG.take = handOver;
REG.version = 2;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/*                                                   */
function takesOf(env) {
  const M = env?.mods?.['dense-steel'];
  const live = !!M && !M.legacy && env.dense !== false && env.lod?.on !== false;
  let own = null;
  if (live) {
    try {
      own = typeof M.takes === 'function' ? M.takes(env) : M.takes || null;
    } catch {
      own = null;
    }
    if (!isObj(own)) own = null;
  }
  const all = [...(own ? [own] : []), ...(env?.lod?.on === false ? [] : REG.takes)];
  if (all.length) {
    const o = { version: 2, skip: [], fade: [0.004, 0.009] };
    for (const t of all) Object.assign(o, t, { skip: [...o.skip, ...[].concat(t.skip || [])] });
    return o;
  }
  //
  if (live && typeof M.buildDense === 'function' && typeof M.plan === 'function' && M.weld?.KINDS) {
    let c = {};
    try {
      c = M.settings ? M.settings({ ...env, cfg: { ...(M.defaults || {}), ...(env.all?.['dense-steel'] || {}) } }) : {};
    } catch {}
    if (c.dense === false) return null;
    const K = Object.values(M.weld.KINDS).sort((a, b) => a.code - b.code);
    return {
      version: 1,
      skip: [],
      weld: 0xd501,
      plate: 0xd502,
      fade: c.fade || [0.004, 0.009],
      kinds: K.map((k) => [k.w / 2, k.code >= 4 ? 1 : 0, k.code === 5 ? 0.26 : 0.18, 0]),
      site: c.features === false || c.only ? null : { x0: 2, x1: 21, th0: 20, th1: 100, ...(c.site || {}) },
    };
  }
  return null;
}

let LAST = null;
const cfgOf = (env) => {
  const c = { ...defaults, ...(env?.cfg || {}) };
  if (env?.lod?.cover === 'all' && !env.cfg?.cover) c.cover = 'all';
  if (c.geometry === false) c.replace = false;
  return c;
};
function layoutFor(env, fresh = false) {
  const c = cfgOf(env),
    T = takesOf(env);
  if (T?.site && c.legacy !== false) c.legacySite = T.site;
  const key = JSON.stringify([c, T?.version || 0]);
  //
  if (LAST && !fresh && (LAST.key === key || !('strength' in (env.cfg || {})))) return LAST.L;
  if (LAST && LAST.key === key && LAST.pr === env.profile) return LAST.L;
  const L = placements(env, c);
  LAST = { pr: env.profile, key, L, c, T };
  REG.layout = L;
  if (env.profile?.rails?.length) REG.site = { rails: env.profile.rails, foot: env.profile.foot };
  return L;
}
/*                                                                              */
export function layout(env, over) {
  if (over) return placements(env, { ...cfgOf(env), ...over });
  if (!env?.profile?.radius) return LAST?.L || placements(env);
  return layoutFor(env);
}
/*                                                                                    */
async function shipOwn(env) {
  const items = env?.ctx?.items || [];
  if (items.some((i) => i.id === 'ship-rim')) return true;
  try {
    const m = await import(new URL('../../ship/rim.js', import.meta.url).href);
    return typeof m.denseRim === 'function';
  } catch {
    return false;
  }
}
/*                                                                                                      */
async function undoOf(env) {
  const M = env?.mods?.['dense-steel'];
  if (!M || M.legacy || !isObj(M.takes) || M.takes.weld !== undefined || M.takes.undo !== undefined) return null;
  try {
    const S2 = await import(new URL('../dense-steel/shade.js', import.meta.url).href);
    return Number.isFinite(S2.T_EDGE) && String(S2.code).includes('1.0 - 0.32 * had')
      ? { tag: S2.T_EDGE, dark: 0.32 }
      : null;
  } catch {
    return null;
  }
}
export async function setup(env) {
  REG.shipOwn = await shipOwn(env);
  REG.undo = await undoOf(env);
  layoutFor(env, true);
}

const skipper = () => {
  const list = [...[].concat(LAST.c.skip || []), ...(LAST.T?.skip || []).map(testOf), ...REG.claim.map(testOf)];
  return (k, id) => list.some((t) => (typeof t === 'function' ? t(k, id) : t === k || t === id));
};

export function geometry(g) {
  const L = layoutFor(g),
    c = LAST.c;
  if (c.geometry === false) return;
  const part = (k, o) => {
    const b = g.part(k, o);
    for (const fn of REG.dense) {
      const d = fn({ ...o }, L, b);
      if (!d) continue;
      const e = g.list?.find((q) => q.b === b);
      b.dense = d;
      if (e) e.part.dense = d;
    }
    return b;
  };
  REG.parts = buildGeo(L, part, { lod: g.lod, skip: skipper(), K: g.K });
}

/*                                                      */
export async function build(ctx, env) {
  const L = layoutFor(env);
  const cuts = L.cuts();
  if (!cuts.length) return {};
  const items = ctx.items || [];
  const it = items.find((i) => i.id === 'ship-fittings' || /^ship-fittings/.test(i.model?.name || ''));
  let gone = {};
  if (it?.model?.mesh?.positions && it.model.parts) {
    const r = cutOut(it.model, cuts);
    gone = r.gone;
    if (r.model !== it.model) it.model = r.model;
  }
  REG.cut = gone;
  //
  const left = cuts.filter((q) => q.kind === 'catch' && !gone[q.id] && !/-ft$/.test(it?.model?.name || ''));
  if (left.length)
    for (const s of items) {
      if (!s.model?.parts?.some((p) => p.name === 'ft-pins' || p.name === 'ft-pads')) continue;
      const r = cutOut(
        s.model,
        left.map((q) => ({ ...q, hl: 0.6, hw: 0.4, y0: -0.2, y1: 0.5 })),
        (p) => p.name === 'ft-pins' || p.name === 'ft-pads',
      );
      if (r.model !== s.model) s.model = r.model;
    }
  return {};
}

const f = (v) => (+v).toFixed(5);
const v2 = (a) => `vec2f(${a.map(f).join(', ')})`;
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
const table = (name, l) =>
  `const ${name}_N = ${l.length};\nconst ${name}: array<vec4f, ${Math.max(1, l.length)}> = array<vec4f, ${Math.max(1, l.length)}>(${l.length ? l.map(v4).join(',\n') : 'vec4f(0.0)'});`;
const utable = (name, l) =>
  `const ${name}: array<u32, ${Math.max(1, l.length)}> = array<u32, ${Math.max(1, l.length)}>(${l.length ? l.map((v) => (v >>> 0) + 'u').join(',') : '0u'});`;

const CODE = { opening: 0, vent: 1, thruster: 2, drogue: 3, antenna: 4, catch: 5, qd: 6 };
const TIER = { base: 0, mid: 1, fine: 2 };

/* 
                                                                                                        
                                                                                                            
                                                                                                                   
                                                                                               
                                                                                                                                                                                
 */
export const FINISH = {
  weld: [0.74, 0.45, 0.47],
  mark: [0.68, 0.3, 0.32],
  rough: [0.34, 0.3, 0.3],
  sheen: [0.21, 0.03, 0.03],
  relief: [1, 0.1, 0.12],
  plate: [0.015, 0.01, 0.01],
  band: [0.03, 0.06, 0.06],
  lean: [1, 0.32, 0.4],
  soft: [0.8, 0.6, 0.65],
  wobble: [0.7, 0.45, 0.45],
  scorch: [1, 0.7, 0.7],
  hardware: [1, 0.85, 0.85],
  pit: [0, 0.3, 0.3],
};
function finishAt(s, over = {}) {
  const o = {};
  for (const k in FINISH) {
    const [a, b, d] = FINISH[k];
    o[k] = Number.isFinite(over?.[k]) ? over[k] : s <= 1 ? a + (b - a) * s : b + (d - b) * Math.min(2, (s - 1) / 0.5);
  }
  return o;
}
/*                                                                                                  */
function satinFor(env, c) {
  if (Number.isFinite(c.satin)) return Math.min(2, Math.max(0, c.satin));
  const G0 = globalThis.__cfg || {},
    cc = env.ctx?.cfg || {},
    M = env.mods?.mirror;
  const md = {
    ...(M?.DEFAULTS || M?.defaults || {}),
    ...(env.mods?.steel?.mirror || {}),
    ...(globalThis.__mirror?.conf || {}),
    ...(env.all?.mirror || {}),
    ...(cc.mirror || {}),
    ...(G0.mirror || {}),
  };
  const names = [
    env.alt,
    G0.alt,
    G0.skinAlt,
    G0.outside?.alt,
    G0.skin?.alt,
    cc.alt,
    cc.skin?.alt,
    env.all?.alt,
    md.alt,
  ].flatMap((a) => (Array.isArray(a) ? a : typeof a === 'string' ? a.split(',') : []));
  const duller =
    env.duller === true || md.duller === true || names.some((a) => /^\s*(alt[-_])?duller\s*$/i.test(String(a)));
  const given = [env.satin, G0.satin, md.satin].find(Number.isFinite);
  let s = given ?? 1;
  if (duller && !(M?.alts?.duller && Number.isFinite(env.satin)))
    s = Math.max(s + (md.dullerStep ?? 0.5), md.dullerMin ?? 1.5);
  return Math.min(2, Math.max(0, s));
}

/*                                                                                                  */
function inspecting(env) {
  const G0 = globalThis.__cfg || {};
  if (Object.values(G0.stageConfig || {}).some((t) => t?.camera && Array.isArray(t.camera.position))) return true;
  return typeof env.lod?.force === 'number';
}

export function wgsl(env) {
  const L = layoutFor(env, true),
    c = LAST.c,
    T0 = LAST.T;
  const UNDO = T0 && (isObj(T0.undo) ? T0.undo : T0.undo === undefined && T0.weld === undefined ? REG.undo : null);
  //
  const TK = T0 && (T0.version === 1 || [T0.weld, T0.plate, T0.mark].some(Number.isFinite)) ? T0 : null;
  const K = +c.strength,
    wear = Math.min(2, Math.max(0, Number.isFinite(+env.wear) ? +env.wear : 1));
  const tri = (a, b, d) => (wear <= 1 ? a + (b - a) * wear : b + (d - b) * (wear - 1));
  const R = L.R,
    S = SIZE;
  //
  const cull = c.cull === true || (c.cull !== false && !L.cover.all && !inspecting(env));
  const LIM = { ...RESOLVE, ...(isObj(c.resolve) ? c.resolve : {}) };
  const extra = [].concat(env.lod?.views || [], globalThis.__lod?.views || []).filter((q) => q?.position);
  const CV = cull ? L.cover.loose(extra) : null;
  const foot = (v) => {
    if (!cull) return 0;
    const q = L.rateIn(CV, v);
    return q?.seen ? CV.eff(q) : Infinity;
  };
  const footAt = (p, n, r = 0.1) => {
    if (!cull) return 0;
    const q = CV.look(p, r, n);
    return q ? CV.eff(q) : Infinity;
  };
  const dropped = [];
  //
  const FT = [],
    PT = [],
    spans = [],
    portAt = new Map(),
    has = new Set();
  const REACH = 0.1;
  const ports = (q) => {
    if (!portAt.has(q)) {
      portAt.set(q, PT.length / 2);
      for (const p of q.ports)
        PT.push(
          [p.u, p.v, p.hl, p.hw],
          [
            p.blow[1],
            p.depth / Math.hypot(1, Math.tan((p.tilt * Math.PI) / 180)),
            p.lip,
            Math.tan((p.tilt * Math.PI) / 180),
          ],
        );
    }
    return portAt.get(q);
  };
  for (const q of L.features) {
    if (q.tiled || q.by) continue;
    const F = q.frame,
      P = q.plate,
      M = q.rim;
    const e = q.kind === 'vent' ? Math.min(...q.ports.map((p) => foot(p.view))) : foot(q.view);
    const mouths = q.kind === 'thruster' && q.replaces;
    //
    if (e > LIM.welds && !(mouths && e < 1)) {
      dropped.push(q.id);
      continue;
    }
    let u0 = -P.hl - REACH,
      u1 = P.hl + REACH,
      v0 = -P.hw - REACH,
      v1 = P.hw + REACH;
    const p0 = mouths ? ports(q) : PT.length / 2;
    if (q.kind === 'vent')
      for (const p of q.ports) {
        PT.push([p.u, p.v, p.collar + 0.006, p.r], [0, 0, 0, 0]);
        const g = p.collar + REACH;
        u0 = Math.min(u0, p.u - g);
        u1 = Math.max(u1, p.u + g);
        v0 = Math.min(v0, p.v - g);
        v1 = Math.max(v1, p.v + g);
      }
    const tr = cull ? TIER[q.view?.tier] || (e < 0.005 ? 1 : 0) : 2;
    const flags = (P.style === 'hand' ? 1 : 0) + (M.weld ? 2 : 0) + (mouths ? 4 : 0) + (e > LIM.welds ? 8 : 0);
    const rnd = (k) => (((Math.sin(q.seed * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;
    has.add(q.kind === 'vent' ? 'vent' : mouths ? 'ports' : q.kind === 'thruster' ? 'scorch' : 'rim');
    if (q.kind === 'opening' && tr > 0) has.add('care');
    FT.push(
      [F.x, F.h[1], F.ku, F.r / R],
      [u0, u1, v0, v1],
      [P.hl, P.hw, P.corner, CODE[q.kind]],
      [M.hl, M.hw, M.corner, M.width],
      [(q.seed % 97) * 3.7, P.tone, tr, flags],
      [p0, mouths ? p0 + q.ports.length : PT.length / 2, q.strength ?? 1, q.size || 1],
      [(rnd(1) - 0.5) * 0.008, (rnd(2) < 0.5 ? -1 : 1) * (0.003 + 0.003 * rnd(3)), P.thick || 0.003, 0],
    );
    const k = R / F.r;
    const hole =
      q.kind === 'opening' ? [F.x, F.h[1], q.opening.hl - q.opening.corner, q.opening.hw - q.opening.corner] : null;
    spans.push({ x0: F.x + u0 / F.ku, x1: F.x + u1 / F.ku, a0: F.h[1] + v0 * k, a1: F.h[1] + v1 * k, hole });
  }
  //
  const RW = [],
    RG = [],
    MV = [],
    rbox = [];
  let nMarks = 0;
  const qb = (z, n) => Math.round(Math.min(1, Math.max(0, z)) * ((1 << n) - 1));
  //
  const pack = (V, h) =>
    V.strength > 0
      ? (qb(V.along / 0.3 + 0.5, 5) |
          (qb(V.across / 0.8 + 0.5, 5) << 5) |
          (qb((V.size - 0.7) / 0.5, 5) << 10) |
          (qb(V.turn / 0.24 + 0.5, 5) << 15) |
          (Math.max(1, qb(V.strength / 1.25, 6)) << 20) |
          (qb(hash(h + 5), 6) << 26)) >>>
        0
      : 0;
  const run = (F, o, dir, n, pitch, len, width, across, k, seed, steady, thin, ring, i0 = 0) => {
    const st = MV.length;
    let any = false;
    for (let i = 0; i < n; i++) {
      const w = pack(markVar(i + i0, seed, steady), (i + i0) * 7 + seed * 131);
      if (w) {
        nMarks++;
        any = true;
      }
      MV.push(w);
    }
    if (!any) {
      MV.length = st;
      return;
    }
    const [x, a] = F.toH(o[0], o[1]);
    let g = 0;
    if (ring) {
      g = RG.length / 2 + 1;
      RG.push([ring.hl, ring.hw, ring.r, ring.s0 + pitch / 2], [F.ku, F.r / R, 0, 0]);
    }
    //
    RW.push(
      [x, a, Math.cos(dir), Math.sin(dir)],
      [across ? -n : n, pitch, len / 2, width / 2],
      [st, thin ? -k : k, g || F.ku, g ? 0 : F.r / R],
    );
  };
  const hidden = new Set(L.features.filter((q) => q.tiled).flatMap((q) => L.rows.slice(q.rowStart, q.rowEnd)));
  for (const r of L.rows) {
    if (hidden.has(r) || r.n < 1) continue;
    const cu = Math.cos(r.dir),
      cv = Math.sin(r.dir),
      at = (i) => [r.u + cu * r.pitch * i, r.v + cv * r.pitch * i];
    //
    let i0 = 0,
      i1 = r.n;
    if (cull) {
      const step = Math.max(1, Math.round(0.4 / r.pitch)),
        ok = (i) => footAt(r.F.at(...at(i)), r.F.normal(...at(i)), 0.25) <= LIM.marks;
      const S2 = [];
      for (let i = 0; i < r.n + step - 1; i += step) S2.push([Math.min(i, r.n - 1), ok(Math.min(i, r.n - 1))]);
      const on = S2.filter((q) => q[1]);
      if (!on.length) continue;
      i0 = Math.max(0, on[0][0] - step + 1);
      i1 = Math.min(r.n, on.at(-1)[0] + step);
    }
    const o = at(i0),
      n = i1 - i0,
      n0 = RW.length;
    run(r.F, o, r.dir, n, r.pitch, r.len, r.width, r.across, r.k, r.seed, r.steady, r.kind === 'stitch', null, i0);
    if (RW.length === n0) continue;
    const p = r.F.toH(...o),
      q = r.F.toH(...at(i1 - 1)),
      m = ((Math.max(r.len, r.width) / 2 + 0.04) * R) / r.F.r;
    rbox.push({
      x0: Math.min(p[0], q[0]) - m,
      x1: Math.max(p[0], q[0]) + m,
      a0: Math.min(p[1], q[1]) - m,
      a1: Math.max(p[1], q[1]) + m,
      p,
      q,
      m,
    });
  }
  for (const q of L.features) {
    if (q.tiled || q.by) continue;
    for (const T of [q.teeth, ...(q.rings || [])]) {
      if (!T?.ring || foot(q.view) > LIM.marks) continue;
      const G = T.ring,
        n0 = RW.length;
      run(G.F, [G.cu, G.cv], 0, T.count, T.pitch, T.len, T.width, true, T.strength, T.seed, T.steady, false, G);
      if (RW.length === n0) continue;
      const m = T.len / 2 + 0.04,
        p = G.F.toH(G.cu - G.hl - m, G.cv - G.hw - m),
        e = G.F.toH(G.cu + G.hl + m, G.cv + G.hw + m);
      rbox.push({ x0: p[0], x1: e[0], a0: p[1], a1: e[1], G, m });
    }
  }
  //
  const HG = [],
    KN = [],
    EX = [];
  for (const H of L.hinges) {
    const k0 = KN.length;
    for (const k of H.knuckles) KN.push([k.s, k.x, k.len / 2, k.pad.hl]);
    const k = H.knuckles[0],
      r = H.root,
      a0 = L.env.arc(H.th);
    HG.push(
      [...H.a, H.len],
      [...H.axis, H.gap.d1],
      [...H.out, H.thick / 2],
      [...H.up, H.aft ? 1 : 0],
      [k0, KN.length, k.pad.d1, H.gap.lip],
      [r.x0, r.x1, a0, H.side],
      [r.foot, r.reach, r.lobe, r.lobeLen],
      [H.gap.s0, H.gap.s1, H.seed % 97, r.on ? 1 : 0],
      [k.pin.d, k.pin.w, k.pin.r, H.knuckles.length > 1 ? (H.knuckles.at(-1).x - k.x) / (H.knuckles.length - 1) : 1],
    );
    if (r.on && foot(r.view) <= LIM.roots) {
      let lo = 1e9,
        hi = -1e9;
      for (let x = r.x0; x <= r.x1 + 0.5; x += 0.5) {
        const ks = R / Math.max(0.3, L.env.radius(Math.min(x, r.x1)));
        for (const w of [-0.1, r.reach + r.lobe + REACH]) {
          const a = a0 - H.side * (r.foot + w) * ks;
          lo = Math.min(lo, a);
          hi = Math.max(hi, a);
        }
      }
      EX.push({
        id: 64 + H.index,
        x0: r.x0 - 0.1,
        x1: r.x1 + 0.1,
        a0: lo,
        a1: hi,
        hit: (cx, ca, e) => {
          const ks = Math.max(0.3, L.env.radius(Math.min(r.x1, Math.max(r.x0, cx)))) / R,
            w = (a0 - ca) * H.side * ks - r.foot;
          return w > -0.1 - e * ks && w < r.reach + r.lobe + REACH + e * ks;
        },
      });
    } else if (r.on) dropped.push(H.id + ':root');
  }
  const RC = [];
  for (const r of L.raceways) {
    if (foot(r.view) > LIM.shade) {
      dropped.push(r.id);
      continue;
    }
    EX.push({ id: 128 + RC.length, x0: r.x0, x1: r.x1, a0: r.arc - r.w / 2 - 0.1, a1: r.arc + r.w / 2 + 0.1 });
    RC.push([r.x0, r.x1, r.arc, r.w / 2]);
  }
  const flaps = L.hinges.filter((H) => foot(H.view) < 1 || (dropped.push(H.id), false));
  const seals = c.seal === false ? [] : L.hinges.filter((H) => foot(H.seal.view) <= LIM.seal);
  //
  const boxes = [...spans, ...EX, ...rbox];
  let CS = 0.4,
    X0,
    X1,
    A0,
    A1,
    NX,
    NA;
  for (;;) {
    X0 = boxes.length ? Math.floor(Math.min(...boxes.map((b) => b.x0)) / CS) * CS : 0;
    X1 = boxes.length ? Math.max(...boxes.map((b) => b.x1)) : 0.1;
    A0 = boxes.length ? Math.floor(Math.min(...boxes.map((b) => b.a0)) / CS) * CS : 0;
    A1 = boxes.length ? Math.max(...boxes.map((b) => b.a1)) : 0.1;
    NX = Math.max(1, Math.ceil((X1 - X0) / CS));
    NA = Math.max(1, Math.ceil((A1 - A0) / CS));
    if (NX * NA <= 7000) break;
    CS *= 1.25;
  }
  const cf = Array.from({ length: NX * NA }, () => []),
    cr = Array.from({ length: NX * NA }, () => []);
  const each = (b, fn) => {
    const e = 0.03;
    for (
      let i = Math.max(0, Math.floor((b.x0 - e - X0) / CS));
      i <= Math.min(NX - 1, Math.floor((b.x1 + e - X0) / CS));
      i++
    )
      for (
        let j = Math.max(0, Math.floor((b.a0 - e - A0) / CS));
        j <= Math.min(NA - 1, Math.floor((b.a1 + e - A0) / CS));
        j++
      )
        fn(i * NA + j, X0 + (i + 0.5) * CS, A0 + (j + 0.5) * CS);
  };
  spans.forEach((s, n) =>
    each(s, (k, cx, ca) => {
      //
      if (s.hole && Math.abs(cx - s.hole[0]) + CS / 2 < s.hole[2] && Math.abs(ca - s.hole[1]) + CS / 2 < s.hole[3])
        return;
      cf[k].push(n);
    }),
  );
  for (const s of EX)
    each(s, (k, cx, ca) => {
      if (!s.hit || s.hit(cx, ca, CS / 2 + 0.05)) cf[k].push(s.id);
    });
  rbox.forEach((b, n) =>
    each(b, (k, cx, ca) => {
      const lim = CS * 0.71 + b.m + 0.03;
      if (b.G) {
        const [u, v] = b.G.F.from(cx, ca);
        if (Math.abs(rrDist(u - b.G.cu, v - b.G.cv, b.G.hl, b.G.hw, b.G.r)) < lim) cr[k].push(n);
        return;
      }
      const dx = b.q[0] - b.p[0],
        da = b.q[1] - b.p[1],
        l2 = dx * dx + da * da,
        t = l2 ? Math.min(1, Math.max(0, ((cx - b.p[0]) * dx + (ca - b.p[1]) * da) / l2)) : 0;
      if (Math.hypot(cx - b.p[0] - dx * t, ca - b.p[1] - da * t) < lim) cr[k].push(n);
    }),
  );
  //
  const BIN = [],
    IDX = [],
    seen = new Map();
  let maxR = 0;
  for (let k = 0; k < cf.length; k++) {
    const F4 = cf[k].slice(0, 15),
      R4 = cr[k].slice(0, 255);
    maxR = Math.max(maxR, R4.length);
    if (!F4.length && !R4.length) {
      BIN.push(0);
      continue;
    }
    const key = F4.join() + '|' + R4.join();
    if (!seen.has(key)) {
      seen.set(key, IDX.length);
      IDX.push(...F4, ...R4);
    }
    BIN.push(seen.get(key) | (F4.length << 16) | (R4.length << 20));
  }
  REG.stats = {
    cull,
    features: spans.length,
    runs: rbox.length,
    marks: nMarks,
    cells: BIN.length,
    maxRuns: maxR,
    roots: EX.length - RC.length,
    races: RC.length,
    flaps: flaps.length,
    seals: seals.length,
    dropped,
  };
  //
  const PC = [],
    kinds = new Set();
  for (const p of L.pieces) {
    const q = p.f;
    if (p.kind === 'plate') {
      const live = !q.replaces || (!!T0 && T0.open !== false);
      if (live) kinds.add(q.replaces ? 'face' : 'plate');
      PC.push(
        [0, q.face.hl, q.face.hw, q.size],
        [q.pair ? 1 : 0, q.seed % 997, q.strength, q.replaces && live ? 1 + ports(q) : 0],
        [q.ports.length, q.round ? 1 : 0, 0, 0],
      );
    } else if (p.kind === 'collar') {
      kinds.add('collar');
      PC.push(
        [1, q.collar.hl, q.collar.hw, q.collar.corner],
        [q.collar.inner[0], q.collar.inner[1], q.collar.bolts, 0],
        [0, 0, 0, 0],
      );
    } else if (p.kind === 'vent') {
      kinds.add(q.replaces ? 'vent' : 'oldvent');
      PC.push(
        [2, p.r, p.collar, q.replaces ? 1 : 0],
        [p.port.depth, q.seed % 997, q.strength, Math.tan((p.port.tilt * Math.PI) / 180)],
        [0, 0, 0, 0],
      );
    } else if (p.kind === 'pad') {
      kinds.add('pad');
      const D = q.stub.pad,
        h = D.holes[1];
      PC.push([4, D.hl, D.hw, D.chamfer], [h[0], h[1] - D.y, h[2], 0], [...q.block.mount.across, 0]);
    } else {
      kinds.add('socket');
      PC.push([3, 0.183, 0.262, 0], [0, q.seed % 997, 1, 0], [0, 0, 0, 0]);
    }
  }
  //
  const sd = { ...(env.mods?.steel?.defaults || {}), ...(env.all?.steel || {}) };
  const clean = [sd.color, sd.f0, sd.albedo].find(
    (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
  ) || [0.62, 0.62, 0.63];
  const cleanR = [sd.rough, sd.roughness].find(Number.isFinite) || 0.16;
  const satin = satinFor(env, c),
    FN = finishAt(satin, c.finish);
  REG.satin = satin;
  REG.finish = FN;
  const rb = L.raceways[0]?.bolts || { pitch: 0.15, r: 0.0075, across: 0.035, acrossCount: 3 };
  const W1 = WELDS.hand,
    W0 = WELDS.weld,
    SL = S.hinge.seal;
  const tag = (v) => (Number.isFinite(v) ? v & 0xffff : 0xffff);
  const legacy = TK?.version === 1;
  const fade = T0?.fade || [0.004, 0.009];
  const when = (on, s) => (on ? s : '');
  const anyPorts = has.has('ports') || kinds.has('face');
  const roots = EX.some((s) => s.id < 128);
  const list = (A, body) => A.map((H) => body(H.index)).join('\n');
  const hx = (A) => [
    Math.max(...A.filter((H) => H.aft).map((H) => H.xb), -1e3) + 1.5,
    Math.min(...A.filter((H) => !H.aft).map((H) => H.xa), 1e3) - 1.5,
  ];
  const heavy = kinds.has('face') || kinds.has('plate') || kinds.has('collar') || kinds.has('oldvent');
  const sat1 = Math.min(satin, 1.5);
  const hw = 0.08 * Math.min(satin, 1.5); //
  return /* wgsl */ `
//                                                                                                  
const ft_K = ${f(K)}; const ft_WELD = ${f(K * c.weld)}; const ft_TINT = ${f(Math.min(K, 1.6) * c.tint * tri(0.7, 1.0, 1.35))};
const ft_MARK = ${f(K * c.marks * tri(0.9, 1.0, 1.15) * 1.25)}; const ft_MREL = ${f(Math.min(2, K * c.marks))}; const ft_REL = ${f(Math.min(K, 2) * c.relief * FN.relief)}; const ft_REL0 = ${f(Math.min(K, 2) * c.relief)}; const ft_SHEEN = ${f(Math.min(K, 1.5) * c.sheen * FN.sheen)};
const ft_SCORCH = ${f(tri(0.3, 0.8, 1.3) * Math.min(K, 1.5) * FN.scorch)}; const ft_HW = ${f(FN.hardware)}; const ft_DULL = ${f(tri(0.0, 0.5, 1.5))};
const ft_O = ${v2([X0, A0])}; const ft_CS = ${f(1 / CS)}; const ft_NX = ${NX}; const ft_NA = ${NA};
const ft_FIN = ${v4([FN.weld, FN.mark, FN.rough, FN.band])}; const ft_FIN2 = ${v2([FN.plate, FN.lean / Math.max(FN.relief, 0.05)])}; const ft_FIN3 = ${v3([FN.soft, FN.wobble, FN.pit])};
// (half width, crown, ripple pitch, ripple height), (wander, drift, vary, scallop) for the small weld and the hand weld
${[W0, W1].map((W, i) => `const ft_WA${i} = ${v4([W.width / 2, W.height, W.ripple, W.rippleHeight])}; const ft_WB${i} = ${v4([W.wander, W.drift, W.vary, W.scallop])}; const ft_WC${i} = ${v2([W.run, W.band])};`).join('\n')}
const ft_BOLT = vec4f(${[rb.pitch, rb.r, S.raceway.boltInset, rb.across].map(f).join(', ')});
const ft_CLEAN = ${v3(clean)}; const ft_CLEANR = ${f(cleanR)}; const ft_SATIN = ${f(sat1)};
const ft_FLAPT = ${f(Number.isFinite(sd.flapTone) ? sd.flapTone : 0.9)};
const ft_GAPW = ${f(S.raceway.gap / 2)};
const ft_SEAL = vec4f(${[0.17, SL.slot / 2, SL.segment, SL.rough].map(f).join(', ')});
const ft_HX = ${v2(hx(flaps))}; const ft_SX = ${v2(hx(seals))};
const ft_REACH = ${f(REACH)}; const ft_MR = 0.03;
${table('ft_f', FT)}
${utable('ft_bin', BIN)}
${utable('ft_idx', IDX)}
${table('ft_row', RW)}
${table('ft_ring', RG)}
${utable('ft_mv', MV)}
${table('ft_port', PT)}
${table('ft_hg', HG)}
${table('ft_kn', KN)}
${table('ft_rc', RC)}
${table('ft_pc', PC)}
const ft_NPC = ${L.pieces.length};
//                                                                             
const ft_DW = ${tag(TK?.weld)}u; const ft_DP = ${tag(TK?.plate)}u; const ft_DM = ${tag(TK?.mark)}u; const ft_DFADE = ${v2(fade)}; const ft_OPEN = ${T0 && T0.open !== false ? 'true' : 'false'};
${legacy ? table('ft_dk', TK.kinds) : ''}

//                                                                                    
//                                                                        
struct FtM { cov: f32, mk: f32, heat: f32, band: f32, sl: vec2f, tone: f32, rgh: f32, occ: f32, plate: f32, scorch: f32,
  wd: f32, wa: f32, wn: vec2f, wk: f32, hole: f32, hcol: vec3f, hn: vec3f, hlit: f32, on: bool };
fn ft_m0() -> FtM { var m: FtM; m.tone = 1.0; m.occ = 1.0; m.wd = 9.0; return m; }
//                                                                                                                    
struct FtP { gx: vec2f, gy: vec2f, fp: f32, V: vec3f, L: vec3f, dw: f32, dp: f32, de: f32, dhw: f32, dop: f32 };

fn ft_hash(i: i32) -> f32 {
  var h = bitcast<u32>(i) * 0x9e3779b1u;
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h = h ^ (h >> 15u);
  return f32(h >> 8u) / 16777216.0;
}
fn ft_n1(x: f32) -> f32 { let i = floor(x); let w = x - i; let k = i32(i); return mix(ft_hash(k), ft_hash(k + 1), w * w * (3.0 - 2.0 * w)); }
fn ft_vis(s: f32, fp: f32) -> f32 { return 1.0 - mk_ss(0.25, 0.6, fp / s); }
fn ft_fw(P: FtP, n: vec2f) -> f32 { return max(length(vec2f(dot(P.gx, n), dot(P.gy, n))), 2e-4); }
fn ft_line(d: f32, w: f32, fp: f32, hold: f32) -> f32 { let ww = max(w, min(fp * 0.5, w * hold)); return mk_line(d, ww, fp) * (0.45 + 0.55 * sqrt(w / ww)); }
//                                            
fn ft_temper(t: f32) -> vec3f { return vec3f(1.0 - 0.09 * t); }
//                                              
fn ft_rr(p: vec2f, hs: vec2f, r: f32) -> vec3f {
  let q = abs(p) - max(hs - r, vec2f(0.0));
  let o = max(q, vec2f(0.0)); let lo = length(o);
  var n = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), q.x > q.y);
  if (q.x > 0.0 && q.y > 0.0) { n = o / max(lo, 1e-6); }
  return vec3f(lo + min(max(q.x, q.y), 0.0) - r, n * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)));
}
//                                                          
fn ft_per(p: vec2f, hs: vec2f, r: f32) -> f32 {
  let ab = max(hs - r, vec2f(0.0)); let a = abs(p); let q = a - ab; let arc = r * 1.5707963;
  var t = select(ab.y + arc + (ab.x - a.x), a.y, q.x > q.y);
  if (q.x > 0.0 && q.y > 0.0) { t = ab.y + r * atan2(q.y, q.x); }
  let quad = ab.x + ab.y + arc;
  if (p.y >= 0.0) { return select(t, 2.0 * quad - t, p.x < 0.0); }
  return select(4.0 * quad - t, 2.0 * quad + t, p.x < 0.0);
}
fn ft_near(m0: FtM, d: f32, a: f32, n: vec2f, hand: f32) -> FtM {
  var m = m0;
  if (abs(d) < abs(m.wd)) { m.wd = d; m.wa = a; m.wn = n; m.wk = hand; }
  return m;
}

//                                                  
fn ft_weld(m0: FtM, P: FtP) -> FtM {
  var m = m0;
  let ad0 = abs(m.wd);
  if (ad0 > ft_REACH + P.fp) { return m; }
  let hand = m.wk > 0.5; let A = select(ft_WA0, ft_WA1, hand); let C = select(ft_WC0, ft_WC1, hand);
  let a = m.wa; let n = m.wn;
  let fd = ft_fw(P, n);
  let vl = mix(0.5, ft_n1(a * 0.9 + 3100.0), 1.0 - mk_ss(0.2, 0.6, P.fp));
  //                                           
  let pw = max(0.03, fd * 1.5); let x = m.wd / pw;
  m.sl += n * (0.02 * x * exp(-x * x) * (0.03 / pw)) * ft_REL * (0.4 + 1.1 * vl) * (1.0 - mk_ss(0.06, ft_REACH, ad0));
  let reach = C.y * (0.5 + 1.0 * vl);
  let rw = max(reach, min(fd, reach * 3.0));
  if (ad0 > max(rw + A.x * 1.5 + 0.006, min(fd * 0.5, A.x * 4.0) + fd)) { return m; }
  let B = select(ft_WB0, ft_WB1, hand);
  let tg = vec2f(-n.y, n.x); let fa = ft_fw(P, tg);
  let near = 1.0 - mk_ss(0.003, 0.01, fd);
  let v = mix(0.5, ft_n1(a * 2.1), 1.0 - mk_ss(0.08, 0.25, fa));
  let str = 0.25 + 0.75 * saturate((v * 0.7 + vl * 0.3 - 0.3) / 0.4);
  var v2 = 0.5; var shift = 0.0; var hw = A.x; var sw = 0.0; var stop = 9.0;
  if (near > 0.0) {
    v2 = mix(0.5, ft_n1(a * 13.0 + 400.0), near);
    if (ad0 < A.x * 3.0 + fd) {
      var v3 = 0.5; var v4 = 0.5;
      let fine = 1.0 - mk_ss(0.003, 0.005, fd);
      if (fine > 0.0) {
        v3 = mix(0.5, ft_n1(a * 41.0 + 900.0), fine);
        v4 = mix(0.5, ft_n1(a * 7.3 + 1300.0), fine);
        let ri = floor(a / C.x);
        stop = a - (ri + 0.2 + 0.6 * ft_hash(i32(ri) + 7777)) * C.x;
        let sq = stop / (A.x * 2.2);
        sw = exp(-sq * sq) * fine;
      }
      shift = ((v2 - 0.5) * 1.6 + (v3 - 0.5) * 0.4) * B.x;
      hw *= (1.0 + ((v2 - 0.5) * 1.2 + (v4 - 0.5) * 0.8) * B.y) * (1.0 + 0.18 * sw);
    }
  }
  var d = m.wd - shift;
  let own = 1.0 - P.dw;
  ${when(legacy, 'if (P.dw > 0.0 && P.dhw > 0.0) { d = mix(d, P.de * P.dhw, P.dw); hw = mix(hw, P.dhw, P.dw); }')}
  let ad = abs(d);
  //                                     
  let t = saturate(1.0 - max(ad - hw + (v2 - 0.5) * 0.008, 0.0) / rw);
  let keep = (reach / rw) * min(1.0, 3.0 * rw / fd);
  m.band = max(m.band, t * (2.0 - t) * keep * (0.3 + 0.6 * str));
  m.heat = max(m.heat, t * t * keep * (0.15 + 0.55 * str) * select(0.6, 0.9, hand));
  let cw = max(hw, fd);
  if (ad > max(cw * 1.3, min(fd * 0.5, hw * 4.0)) + fd + 0.002) { return m; }
  //                                     
  let rk = ft_vis(A.z, fa) * own;
  let u = clamp(d / hw, -1.0, 1.0);
  var rip = 0.0; var rs = vec2f(0.0);
  if (rk > 0.0) {
    let ph = a / A.z + (ft_n1(a * 23.0 + 2100.0) - 0.5) * B.z * 6.0;
    hw *= 1.0 + B.w * sin(ph * 6.2831853) * rk;
    let s = sqrt(max(0.04, 1.0 - u * u));
    let fr = fract(ph - 0.8 * A.x * (1.0 - s) / A.z);
    //                                    
    let back = fr < 0.72;
    let g = select((1.0 - fr) / 0.28, fr / 0.72, back);
    let w4 = (1.0 - u * u * u * u) * rk * (0.2 + 1.3 * v2 * v2 + 0.2 * str);
    rip = (g * g * (3.0 - 2.0 * g) * 2.0 - 1.0) * w4;
    let dg = select(-1.0 / 0.28, 1.0 / 0.72, back) * 6.0 * g * (1.0 - g) * 2.0 * A.w / A.z * w4;
    rs = vec2f(dg, -dg * 0.8 * A.x * u / s / hw);
  }
  let cov = ft_line(d, hw, fd, 4.0);
  let ins = 1.0 - mk_ss(cw * 0.8, cw * 1.25, ad);
  let amp = min(2.0 * A.y / A.x, 0.4) * 0.7 * (hw / cw) * ins * ft_REL * (0.5 + 0.5 * str) * (0.75 + 0.5 * v2) * own;
  var sl = n * (-clamp(d / cw, -1.0, 1.0) * amp) + (tg * rs.x + n * rs.y) * 0.6 * ft_REL * ins;
  //                           
  var cr = 0.0;
  if (sw > 0.3) {
    let e = vec2f((stop - A.x * 0.4) / (A.x * 0.9), d / (A.x * 0.64));
    cr = saturate(1.0 - dot(e, e)) * min(1.0, sw * 2.0);
    sl += (tg * e.x + n * e.y) * 0.3 * cr * own * ft_REL;
  }
  m.sl += sl;
  m.cov = max(m.cov, cov * (0.25 + 0.75 * str) * (0.75 + 0.5 * v2) * (1.0 - 0.3 * rip) * (1.0 + 0.3 * cr + 0.2 * sw) * ft_WELD);
  //                                             
  m.occ *= 1.0 - 0.25 * mk_line(ad - hw - 0.0006, 0.0007, fd) * near * mk_ss(0.35, 0.7, v2) * str * min(ft_WELD, 1.5);
  return m;
}

//                                                                                                                
struct FtC { d: f32, l: vec2f, ax: vec2f, B: vec4f };
fn ft_pick(c0: FtC, i: i32, h: vec2f) -> FtC {
  let A = ft_row[i * 3]; let C = ft_row[i * 3 + 2]; let R = ft_row[i * 3 + 1];
  let n = abs(R.x); let across = R.x < 0.0;
  let ha = select(R.zw, R.wz, across);
  let lim = ha * 1.2 + vec2f(ft_MR + ha.y * 0.4);
  var q: vec2f; var ax = A.zw; var ac = vec2f(-A.w, A.z);
  ${when(
    RG.length,
    `if (C.w == 0.0) {
    let g = i32(C.z) * 2 - 2; let G = ft_ring[g];
    let p = (h - A.xy) * ft_ring[g + 1].xy;
    let Q = ft_rr(p, G.xy, G.z);
    if (abs(Q.x) > lim.y) { return c0; }
    q = vec2f(ft_per(p, G.xy, G.z) - G.w, Q.x); ac = Q.yz; ax = vec2f(-ac.y, ac.x);
  } else`,
  )} {
    let o = (h - A.xy) * vec2f(C.z, max(C.w, 0.1));
    q = vec2f(dot(o, ax), dot(o, ac));
    if (abs(q.y) > lim.y) { return c0; }
  }
  if (q.x < -lim.x - R.y * 0.2 || q.x > (n - 0.8) * R.y + lim.x) { return c0; }
  let k = clamp(round(q.x / R.y), 0.0, n - 1.0);
  let w = ft_mv[i32(C.x) + i32(k)];
  if (w == 0u) { return c0; }
  let v = vec4f(vec4u(w, w >> 5u, w >> 10u, w >> 15u) & vec4u(31u)) / 31.0;
  let size = 0.7 + 0.5 * v.z;
  let o = vec2f(q.x - (k + (v.x - 0.5) * 0.3) * R.y, q.y - (v.y - 0.5) * 0.8 * ha.y);
  let r = R.w * (0.5 + 0.5 * size); let hl = max(0.0, R.z * size - r);
  let lx = select(ax, ac, across);
  let tw = (v.w - 0.5) * 0.24;
  let mx = normalize(lx + vec2f(-lx.y, lx.x) * tw);
  let l0 = select(o, o.yx, across);
  //                                            
  let t2 = select(tw, -tw, across);
  let l = vec2f(l0.x + l0.y * t2, l0.y - l0.x * t2) * inverseSqrt(1.0 + tw * tw);
  let d = length(vec2f(max(abs(l.x) - hl, 0.0), l.y)) - r;
  if (d >= c0.d) { return c0; }
  var c: FtC; c.d = d; c.l = l; c.ax = mx;
  c.B = vec4f(select(hl, -hl - 1e-4, C.y < 0.0), r, f32((w >> 20u) & 63u) / 63.0 * 1.25 * abs(C.y), f32(w >> 26u) / 63.0);
  return c;
}

fn ft_mark(m0: FtM, c: FtC, P: FtP) -> FtM {
  var m = m0;
  let far = 1.0 - mk_ss(0.01, 0.022, P.fp);
  if (c.d > ft_MR || far <= 0.0) { return m; }
  let thin = c.B.x < 0.0; let hl = abs(c.B.x); let r = c.B.y; let st = c.B.z; let r5 = c.B.w; let r4 = fract(r5 * 7.31 + 0.37);
  let l = c.l; let ax = c.ax; let ay = vec2f(-ax.y, ax.x);
  let slot = select(step(0.006, hl), 0.0, thin);
  let reach = select(ft_MR, 0.014, thin);
  if (c.d > reach) { return m; }
  let fl = max(vec2f(ft_fw(P, ax), ft_fw(P, ay)), vec2f(0.0008));
  //                                                                  
  let along = clamp(l.x / max(hl + r, 1e-4), -1.0, 1.0);
  let taper = 1.0 + (r5 - 0.5) * 0.5 * along;
  let bend = (r4 - 0.5) * 0.5 * r * (1.0 - along * along) * slot;
  let e = vec2f((l.x - clamp(l.x, -hl, hl)) * 1.05, (l.y - bend) / taper);
  let d = length(e);
  let en = select(vec2f(0.0, 1.0), e / max(d, 1e-6), d > 1e-6);
  let fw = max(length(en * fl), 1e-4);
  let g = clamp(fw * 0.7 / r, 1.0, 2.0);
  //                  
  let soft = min(fw / g, reach) + r * ft_FIN3.x * (0.75 + 0.5 * r5);
  var cv = saturate(0.5 - (d / g - r * 0.95) / soft) / sqrt(g);
  cv = cv * cv * (3.0 - 2.0 * cv);
  let halo = min(max(r * 1.6, min(fw, 0.015)), reach + r * 0.5);
  let t = saturate(1.0 - max(d - r * 0.5, 0.0) / halo);
  let edge = (1.0 - mk_ss(reach * 0.6, reach, c.d)) * far;
  let ht = t * t * st * min(1.0, r * 1.6 / halo + 0.3) * edge;
  let vis = (1.0 - mk_ss(0.003, 0.01, max(fl.x, fl.y))) * (1.0 - P.dp);
  if (vis > 0.0 && d < r * 3.5 + 0.006) {
    //                                                       
    let ins = 1.0 - mk_ss(r * 0.7, r * 1.25, d);
    var s2 = -e / r * mix(0.04, 0.1, slot) * ins;
    let sg = r * 1.6 + 0.003;
    s2 += e / sg * exp(-d * d / (sg * sg)) * 0.022 * (1.0 - 0.6 * slot);
    //                                 
    let wob = 0.5 + 0.3 * sin(l.x * 420.0 + r5 * 40.0 + l.y * 180.0) + 0.2 * sin(l.x * 910.0 - l.y * 500.0 + r4 * 50.0);
    cv *= mix(1.0, 1.0 + (wob - 0.5) * ft_FIN3.y, vis);
    let rp = (hl + r) * (0.24 + 0.1 * r5);
    let rk = ft_vis(rp, fl.x) * slot;
    if (rk > 0.0 && ins > 0.0) {
      let yy = clamp(l.y / r, -1.0, 1.0);
      let fr = fract((l.x + 0.5 * r * yy * yy) / rp + r4 * 3.0);
      let wv = (select((1.0 - fr) / 0.3, fr / 0.7, fr < 0.7) - 0.5) * rk * (0.3 + wob);
      cv *= 1.0 - 0.3 * wv;
      s2.x += select(-0.08, 0.035, fr < 0.7) * rk * ins * (0.3 + wob);
    }
    m.sl += (ax * s2.x + ay * s2.y) * vis * st * ft_REL * ft_MREL * edge;
    //                   
    cv *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, r * 0.9, d)) * mk_ss(0.6, 0.9, fract(r5 * 3.7)) * vis;
  }
  cv *= st * edge;
  if (cv + ht <= 0.002) { return m; }
  m.on = true;
  m.mk = cv * ft_MARK; m.band = max(m.band, ht * 0.3);
  return m;
}

//                                                                                                                  
//                                                                                                            
//                                          
fn ft_ell(o: vec2f, hs: vec2f) -> f32 { let k0 = length(o / hs); let k1 = length(o / (hs * hs)); return select(k0 * (k0 - 1.0) / max(k1, 1e-6), -min(hs.x, hs.y), k0 < 0.5); }
struct FtB { col: vec3f, cov: f32, n: vec3f, lit: f32 };
fn ft_bore(o: vec2f, hs: vec2f, lean: vec2f, depth: f32, V: vec3f, L: vec3f, fw: f32, wall: vec3f) -> FtB {
  var b: FtB;
  let q = o / hs; let lq = length(q);
  b.cov = mk_step(-ft_ell(o, hs), fw);
  if (b.cov <= 0.0) { return b; }
  let qq = q / max(lq, 1.0);
  let ray = -V.xy / max(V.z, 0.12);
  let w = (ray - lean) / hs;
  let A = max(dot(w, w), 1e-4); let B = dot(qq, w); let C = dot(qq, qq) - 1.0;
  let t = (-B + sqrt(max(B * B - A * C, 0.0))) / A;
  let tt = min(t, depth);
  let hit = qq + w * tt;
  let dn = saturate(tt / depth);
  //                                   
  let wn = -normalize(hit / hs + vec2f(1e-6, 0.0));
  var n = normalize(vec3f(wn, dot(wn, lean)));
  //                                      
  var lit = 0.0;
  if (L.z > 0.0) {
    let back = hit + ((L.xy / max(L.z, 0.1)) - lean) / hs * tt;
    lit = (1.0 - mk_ss(0.8, 1.15, length(back))) * saturate(dot(n, L) * 3.0);
  }
  //                                                                                    
  let dd = tt / max(min(hs.x, hs.y) * 2.4, 1e-3);
  let deep = exp(-dd * 1.5) * (1.0 - mk_ss(0.6, 1.0, dn)) * select(1.0, 0.0, t > depth);
  if (t > depth) { n = vec3f(0.0, 0.0, 1.0); }
  //                                                             
  b.col = mix(vec3f(0.006, 0.006, 0.007), wall, deep * (0.6 + 0.4 * lit));
  b.n = n; b.lit = deep * (0.35 + 0.65 * lit);
  return b;
}

//                                                                     
fn ft_plate(m0: FtM, k: f32, tone: f32) -> FtM {
  var m = m0;
  m.tone *= mix(1.0, tone, k * min(ft_K, 1.5)); m.plate = max(m.plate, k);
  return m;
}

//                                                        
fn ft_ports(m0: FtM, p: vec2f, i0: i32, i1: i32, P: FtP, sc: f32) -> FtM {
  var m = m0;
  var burn = 0.0;
  for (var k = i0; k < i1; k++) {
    let A = ft_port[k * 2]; let B = ft_port[k * 2 + 1];
    let o = p - A.xy; let hs = A.zw;
    let d = ft_ell(o, hs);
    //                                                          
    let along = o.y * B.x;
    let plume = saturate(1.0 - length(vec2f(o.x / (hs.x * 2.2 + max(along, 0.0) * 0.25), (along - hs.y * 0.5) / (hs.y * 1.6 + 0.06))));
    burn = max(burn, max(saturate(1.0 - max(d, 0.0) / (0.035 * sc + 0.01)), plume * 0.8));
    if (d > B.z + P.fp * 2.0) { continue; }
    let en = normalize(o / (hs * hs) + vec2f(1e-6, 0.0));
    let fw = ft_fw(P, en);
    //                
    let lip = mk_line(d - B.z * 0.5, B.z * 0.5, fw) * (1.0 - P.dop);
    m.sl += en * (-clamp((d - B.z * 0.5) / (B.z * 0.5), -1.0, 1.0) * 0.35 * lip * ft_vis(B.z * 2.0, fw)) * ft_REL;
    m.cov = max(m.cov, lip * 0.55);
    let b = ft_bore(o, hs, vec2f(0.0, -B.x * B.w), B.y, P.V, P.L, fw, vec3f(0.35, 0.35, 0.35));
    if (b.cov * (1.0 - P.dop) > m.hole) { m.hole = b.cov * (1.0 - P.dop); m.hcol = b.col; m.hn = b.n; m.hlit = b.lit; }
  }
  m.scorch = max(m.scorch, saturate(burn * ft_SCORCH));
  return m;
}

fn ft_feat(m0: FtM, i: i32, h: vec2f, P: FtP) -> FtM {
  var m = m0;
  let fp = P.fp;
  let b = i * 7; let A = ft_f[b]; let B = ft_f[b + 1];
  let p = (h - A.xy) * A.zw;
  if (p.x < B.x - fp || p.x > B.y + fp || p.y < B.z - fp || p.y > B.w + fp) { return m; }
  let C = ft_f[b + 2]; let D = ft_f[b + 3]; let E = ft_f[b + 4];
  let kind = i32(C.w + 0.5);
  let flags = i32(E.w + 0.5); let a0 = E.x;
  ${when(
    has.has('vent'),
    `if (kind == 1) {
    //                                         
    let G = ft_f[b + 5];
    for (var k = i32(G.x); k < i32(G.y); k++) {
      let Q = ft_port[k * 2]; let o = p - Q.xy; let l = max(length(o), 1e-4); let d = l - Q.z;
      if (d > ft_REACH + fp) { continue; }
      m.on = true;
      m = ft_near(m, d, ft_per(o, vec2f(Q.z), Q.z) + a0 + f32(k - i32(G.x)) * 5.3, o / l, 0.0);
      let rim = saturate(1.0 - max(d, 0.0) / max(D.w * 1.3, fp * 1.5));
      m.heat = max(m.heat, rim * 0.7 * G.z);
      m.band = max(m.band, rim * 0.5);
    }
    return m;
  }`,
  )}
  let Q = ft_rr(p, C.xy, C.z);
  if (Q.x > ft_REACH + fp) { return m; }
  m.on = true;
  let n = Q.yz; let fd = ft_fw(P, n);
  //                                                                       
  let inside = select(mk_step(-Q.x, fd), 0.0, (flags & 8) != 0);
  m = ft_plate(m, inside, E.y);
  var per = 0.0;
  if (abs(Q.x) < ft_REACH + fp && (flags & 8) == 0) { per = ft_per(p, C.xy, C.z); m = ft_near(m, Q.x, per + a0, n, f32(flags & 1)); }
  let H = ft_f[b + 6];
  //                                                                             
  m.sl += H.xy * inside * ft_REL * ft_FIN2.y * (1.0 - P.dp);
  //                                          
  let ev = (1.0 - mk_ss(0.002, 0.008, fd)) * (1.0 - P.dp);
  if (ev > 0.0 && Q.x > -0.002 && Q.x < 0.03) {
    var sh = 0.08 * saturate(1.0 - abs(Q.x - 0.01) / 0.012);
    let ln = dot(P.L.xy, n);
    if (P.L.z > 0.0 && ln < 0.0 && Q.x > 0.0) {
      let run = min(H.z * 0.6 * -ln / max(P.L.z, 0.1), 0.012);
      sh += 0.2 * mk_ss(0.35, 0.75, ft_n1(per * 5.0 + a0 + 70.0)) * mk_line(Q.x - 0.006 - run * 0.5, run * 0.5, fd * 2.0 + 0.001);
    }
    m.occ *= 1.0 - sh * ev;
  }
  ${when(
    has.has('ports') || has.has('scorch'),
    `if (kind == 2) {
    ${when(
      has.has('ports'),
      `if ((flags & 4) != 0) {
      let G = ft_f[b + 5];
      m = ft_ports(m, p, i32(G.x), i32(G.y), P, G.w);
      if (m.scorch > 0.0) { m.scorch *= (0.75 + 0.5 * ft_n1(p.x * 9.0 + p.y * 7.0 + a0)) * (1.0 - mk_ss(0.02, ft_REACH, Q.x)); }
      m.rgh += 0.02 * inside;
      return m;
    }`,
    )}
    ${when(
      has.has('scorch'),
      `{ let Rm = ft_rr(p, D.xy, D.z);
      m.scorch = max(m.scorch, saturate(saturate(1.0 - max(Rm.x, 0.0) / (D.w * 2.0 * (0.6 + 0.5 * ft_SCORCH))) * ft_SCORCH));
      return m; }`,
    )}
  }`,
  )}
  ${when(
    has.has('rim'),
    `if (Q.x < fp) {
    let Rm = ft_rr(p, D.xy, D.z);
    ${when(
      has.has('care'),
      `if (kind == 0 && E.z > 0.5) {
      //                                                                                       
      //                                                    
      let u = saturate(Rm.x / max(Rm.x - Q.x, 0.05));
      let s = p.x * 1.3 + p.y * 1.9 + a0;
      let wv = 1.0 - mk_ss(0.01, 0.04, fp);
      m.sl += n * (1.0 - 2.0 * u) * 0.006 * (ft_n1(s * 1.3) - 0.35) * wv * ft_REL * ft_FIN2.y * inside * (1.0 - P.dp);
      let fv = (1.0 - mk_ss(0.0015, 0.005, fp)) * step(1.5, E.z);
      if (fv > 0.0 && Q.x > -0.06) {
        let zone = (1.0 - mk_ss(0.015, 0.06, -Q.x)) * fv;
        m.rgh += 0.006 * zone;
        m.band = max(m.band, zone * 0.12);
      }
    }`,
    )}
    //                                     
    if (Rm.x < ft_REACH + fp) {
      if ((flags & 2) != 0 && abs(Rm.x - 0.004) < abs(m.wd)) { m = ft_near(m, Rm.x - 0.004, ft_per(p, D.xy + 0.004, D.z + 0.004) + a0 + 11.0, Rm.yz, 0.0); }
      m.occ *= 1.0 - 0.3 * saturate(1.0 - max(Rm.x, 0.0) / max(D.w * 1.5, fp));
    }
  }`,
  )}
  return m;
}

//                                                                   
fn ft_root(m0: FtM, i: i32, h: vec2f, rad: f32, fp: f32) -> FtM {
  var m = m0;
  let b = i * 9; let X = ft_hg[b + 5];
  if (h.x < X.x - 0.15 || h.x > X.y + 0.15) { return m; }
  let W = ft_hg[b + 6];
  let w = (X.z - h.y) * X.w * rad / skn_R - W.x;   //                                   
  if (w < -0.1 || w > W.y + W.z + ft_REACH) { return m; }
  m.on = true;
  let K = ft_hg[b + 4];
  //                                                                                
  let N = ft_hg[b + 8].w;
  let k = clamp(i32(K.x) + i32(round((h.x - ft_kn[i32(K.x)].y) / N)), i32(K.x), i32(K.y) - 1);
  let dx = h.x - ft_kn[k].y; let t = saturate((abs(dx) - W.w * 0.5) / (W.w * 0.5));
  let l = 1.0 - t * t * (3.0 - 2.0 * t); let dl = -6.0 * t * (1.0 - t) / (W.w * 0.5) * sign(dx) * W.z;
  let e = min(h.x - X.x, X.y - h.x); let c = min(0.3, W.y); let lo = h.x - X.x < X.y - h.x;
  var end = 0.0; var de = 0.0;
  if (e < c) { let u = c - max(e, 0.0); let s = sqrt(max(c * c - u * u, 1e-4)); end = c - s; de = min(u / s, 4.0) * select(-1.0, 1.0, lo); }
  let g = vec2f(-(dl + de), -X.w); let gl = length(g);
  var d = (w - (W.y + W.z * l - end)) / gl; var n = g / gl;
  if (-e > d) { d = -e; n = vec2f(select(1.0, -1.0, lo), 0.0); }
  m = ft_plate(m, mk_step(-d, fp), 0.95);
  return ft_near(m, d, h.x + ft_hg[b + 7].z * 3.7, n, 1.0);
}

fn ft_hole(s0: SkSurf, m: FtM, T: vec3f, B: vec3f, up: vec3f) -> SkSurf {
  var s = s0; let k = m.hole;
  s.albedo = mix(s.albedo, m.hcol, k);
  s.metal = mix(s.metal, 0.55 * saturate(m.hlit * 2.5), k); s.rough = mix(s.rough, 0.45, k); s.f0 = mix(s.f0, 0.03, k);
  s.aniso *= 1.0 - k; s.sheen = mix(s.sheen, 0.4 * m.hlit, k);
  s.cavity *= mix(1.0, 0.3 + 0.7 * saturate(m.hlit * 2.0), k);
  s.selfShadow = mix(s.selfShadow, 1.0 - saturate(m.hlit * 1.2), k);
  s.n = normalize(mix(s.n, normalize(T * m.hn.x + B * m.hn.y + up * (m.hn.z + 0.3)), k));
  return s;
}

fn ft_apply(s0: SkSurf, m: FtM, T: vec3f, B: vec3f, ng: vec3f, hull: bool, dw: f32) -> SkSurf {
  var s = s0;
  var n = s.n;
  if (m.plate > 0.0) {
    //                                                                          
    let under = saturate(max(s.aux.z, s.aux.w) * 3.0) * m.plate;
    if (hull) {
      let k = max(under, 0.6 * m.plate);
      s.albedo = mix(s.albedo, max(s.albedo, ft_CLEAN * 0.99), k);
      s.rough = mix(s.rough, max(ft_CLEANR, s.rough - 0.16 * under), k);
      s.sheen *= 1.0 - 0.6 * m.plate;
      s.aniso = mix(s.aniso, 0.3, m.plate);
      n = mix(n, ng, max(${f(0.75 - 0.3 * Math.min(1, satin))} * m.plate, under));
    } else { s.albedo = mix(s.albedo, max(s.albedo, ft_CLEAN * ft_FLAPT), under * 0.8); n = mix(n, ng, max(0.6 * m.plate, under)); }
    s.rough += ft_FIN2.x * m.plate;
    s.aux = vec4f(mix(s.aux.xy, vec2f(9.0), step(0.5, m.plate)), s.aux.zw * (1.0 - m.plate));
  }
  let ht = saturate(m.heat);
  let cov = saturate(m.cov); let mk = saturate(m.mk) * (1.0 - cov); let any_ = cov + mk;
  let band = saturate(m.band) * min(ft_K, 1.5);
  var alb = s.albedo * m.tone * mix(vec3f(1.0), ft_temper(ht), saturate(ft_TINT)) * (1.0 - 0.08 * ht * max(ft_TINT - 1.0, 0.0));
  ${when(
    anyPorts || has.has('scorch') || kinds.has('plate'),
    `if (m.scorch > 0.0) {
    //                                        
    let k = m.scorch;
    alb *= 1.0 - 0.12 * saturate(k * 2.5) - 0.14 * saturate(k * 2.0 - 0.6) - 0.12 * saturate(k * 2.5 - 1.5); s.rough += 0.1 * k;
  }`,
  )}
  //                                                          
  let wd = ${UNDO ? `select(1.0 - ft_FIN.x, mix(1.0 - ft_FIN.x, ${f(UNDO.dark ?? 0.32)}, dw), dw > 0.0)` : '1.0 - ft_FIN.x'};
  s.albedo = alb * ((1.0 - wd * cov - (1.0 - ft_FIN.y) * mk) * (1.0 - ft_FIN.w * band));
  s.rough = mix(s.rough + 0.05 * band + 0.03 * ht + m.rgh, max(s.rough + 0.1, ft_FIN.z), saturate(any_ * 1.1));
  s.sheen = max(s.sheen, s.sheen * saturate(ft_SATIN) + (any_ + 0.2 * band) * ft_SHEEN);
  s.aniso = max(s.aniso * (1.0 - 0.9 * any_) * (1.0 - 0.5 * band), min(s.aniso, 0.02));
  let g = T * m.sl.x + B * m.sl.y;
  s.n = normalize(n - (g - ng * dot(g, ng)));
  s.cavity *= m.occ * (1.0 - ft_FIN3.z * (mk + 0.6 * cov * (1.0 - dw)));
  s.aux = vec4f(s.aux.x, select(s.aux.y, min(abs(s.aux.y), abs(m.wd)), m.wd < 1.0 && hull), max(s.aux.z, cov), max(s.aux.w, max(max(ht, any_), m.scorch)));
  ${when(anyPorts, 'if (m.hole > 0.0) { s = ft_hole(s, m, T, B, ng); }')}
  return s;
}

${when(
  seals.length,
  `//                                                                               
fn ft_sealAt(c: SkCtx, s0: SkSurf, i: i32) -> SkSurf {
  var s = s0;
  let b = i * 9; let A = ft_hg[b]; let rel = c.pos - A.xyz;
  let O = ft_hg[b + 2]; let d = dot(rel, O.xyz) - ft_SEAL.x;
  if (abs(d) > 0.08) { return s; }
  let U = ft_hg[b + 3].xyz; let w = dot(rel, U);
  let sa = dot(rel, ft_hg[b + 1].xyz);
  let G = ft_hg[b + 7];
  if (w > -O.w * 0.6 || sa < 0.05 || sa > G.y) { return s; }
  let fp = max(abs(dot(c.dpx, O.xyz)) + abs(dot(c.dpy, O.xyz)), 3e-4);
  let ends = mk_ss(0.05, 0.2, sa) * mk_ss(0.0, 0.15, G.y - sa);
  let slot = ft_line(d, ft_SEAL.y, fp, 2.0) * ends;
  let t = sa / ft_SEAL.z; let seg = fract(t);
  let lap = mk_line((seg - 0.5) * ft_SEAL.z, ft_SEAL.z * 0.5 - 0.008, max(c.fp * c.scale, 0.002));
  let strip = ft_line(d - ft_SEAL.y * 0.2, ft_SEAL.y * 0.55, fp, 2.0) * ends * (0.5 + 0.5 * lap);
  s.albedo = mix(s.albedo, vec3f(0.004), slot);
  s.albedo = mix(s.albedo, vec3f(0.3, 0.29, 0.27) * (0.85 + 0.3 * ft_hash(i32(floor(t)))), strip);
  s.metal = mix(s.metal, 1.0, strip); s.rough = mix(s.rough, ft_SEAL.w, strip);
  s.keep = mix(s.keep, 1.0, strip);
  s.cavity *= 1.0 - 0.4 * slot;
  s.n = normalize(mix(s.n, normalize(-U + O.xyz * clamp(d / ft_SEAL.y, -1.0, 1.0) * 0.6), strip));
  s.aux.y = max(s.aux.y, slot);
  return s;
}
fn ft_seal(c: SkCtx, s: SkSurf) -> SkSurf {
  if (c.kind != SK_PTILES || (c.pos.x > ft_SX.x && c.pos.x < ft_SX.y) || c.flapD.y > 0.6) { return s; }
  var o = s;
  ${list(seals, (i) => `o = ft_sealAt(c, o, ${i});`)}
  return o;
}`,
)}

${when(
  flaps.length,
  `//                                                      
fn ft_flapAt(pos: vec3f, i: i32) -> bool {
  let b = i * 9; let A = ft_hg[b];
  if (abs(pos.x - A.x - A.w * 0.5) > A.w * 0.5 + 1.5) { return false; }
  let rel = pos - A.xyz; let d = dot(rel, ft_hg[b + 2].xyz);
  if (d < -0.4 || d > 1.2) { return false; }
  let K = ft_hg[b + 4]; let w = dot(rel, ft_hg[b + 3].xyz); let sa = dot(rel, ft_hg[b + 1].xyz);
  return !(d > K.z + 0.15 || w < ft_hg[b + 2].w * 0.5 || w > K.w + 0.1 || sa < -1.5 || sa > A.w + 0.5);
}`,
)}

fn sk_features(c: SkCtx, s: SkSurf) -> SkSurf {
  if (!c.steel) { ${seals.length ? 'return ft_seal(c, s);' : 'return s;'} }
  //                                        
  let hull = c.kind == SK_STEEL || (c.kind == SK_OWN_STEEL && c.hull);
  let h = c.q;
  let g = (h - ft_O) * ft_CS;
  let ci = vec2i(floor(g));
  var cell = 0u; var hi = -1;
  if (hull) {
    if (ci.x < 0 || ci.x >= ft_NX || ci.y < 0 || ci.y >= ft_NA) { return s; }
    cell = ft_bin[ci.x * ft_NA + ci.y];
    if (cell == 0u) { return s; }
  } ${
    flaps.length
      ? `else {
    if (c.kind != SK_PSTEEL || (c.sub != 0u && c.sub != 4u) || (c.pos.x > ft_HX.x && c.pos.x < ft_HX.y)) { return s; }
    ${list(flaps, (i) => `if (hi < 0 && ft_flapAt(c.pos, ${i})) { hi = ${i}; }`)}
    if (hi < 0) { return s; }
  }`
      : 'else { return s; }'
  }
  let fp = c.fp;
  var m = ft_m0(); var T = c.T; var B = c.B; var gt = 0.0; var dark = 0.0;
  var P: FtP; P.gx = c.gx; P.gy = c.gy; P.fp = fp; P.V = c.V2; P.L = c.L2;
  var s1 = s;
  if (hull) {
    ${when(
      TK,
      `if (c.dense) {
      let fade = ${legacy ? 'select(1.0 - mk_ss(ft_DFADE.x, ft_DFADE.y, fp), 0.0, c.far)' : '1.0 - mk_ss(ft_DFADE.x, ft_DFADE.y, fp)'};
      if (c.tag == ft_DP) { P.dp = fade; }
      ${when(TK?.open === true, 'if (c.tag == ft_DP) { P.dop = fade; }')}
      if (c.tag == ft_DM) { P.dp = fade; }
      if (c.tag == ft_DW) {
        ${
          legacy
            ? `let cd = floor(c.vedge / 64.0); let e = c.vedge - cd * 64.0 - 32.0;
        let D = ft_dk[min(i32(cd) / 4, ${TK.kinds.length - 1})];
        if (D.y > 0.5) { P.dw = fade; P.de = e; P.dhw = select(D.x, clamp(abs(c.uv.y) / max(abs(e), 0.05), D.x * 0.6, D.x * 1.8), abs(e) > 0.3); }`
            : 'P.dw = fade;'
        }
      }
    }`,
    )}
    let st = i32(cell & 0xffffu); let nf = i32((cell >> 16u) & 15u);
    ${when(
      spans.length || EX.length,
      `for (var k = 0; k < nf; k++) {
      let id = i32(ft_idx[st + k]);
      if (id < 64) { ${spans.length ? 'm = ft_feat(m, id, h, P);' : ''} }
      ${when(roots, 'else if (id < 128) { m = ft_root(m, id - 64, h, c.rad, fp); }')}
      ${when(
        RC.length,
        `else if (id >= 128) { let r = ft_rc[id - 128]; let d = abs(h.y - r.z) - r.w;
        if (d < 0.1 && h.x > r.x && h.x < r.y) { m.on = true; m.occ *= 1.0 - 0.35 * saturate(1.0 - max(d, 0.0) / 0.1) * mk_ss(0.0, 1.0, min(h.x - r.x, r.y - h.x)); } }`,
      )}
    }`,
    )}
    ${when(
      legacy,
      `if (P.dw > 0.0 && abs(m.wd) < 0.08) {
      //                                                                                   
      let D = ft_dk[min(i32(floor(c.vedge / 64.0)) / 4, ${TK?.kinds?.length - 1})];
      let cw = max(D.x, fp); let ins = 1.0 - smoothstep(cw * 0.75, cw * 1.2, abs(P.de) * P.dhw);
      let back = m.wn * clamp(P.de, -1.0, 1.0) * D.z * (D.x / cw) * ins * 0.8 * P.dw;
      s1.n = normalize(s1.n - (T * back.x + B * back.y));
    }`,
    )}
    ${when(TK, 'if (abs(m.wd) >= 0.08) { P.dw = 0.0; }')}
    ${when(
      RW.length,
      `let nr = i32((cell >> 20u) & 255u);
    if (nr > 0 && fp < 0.022) {
      var C: FtC; C.d = 9.0;
      for (var k = 0; k < nr; k++) { C = ft_pick(C, i32(ft_idx[st + nf + k]), h); }
      m = ft_mark(m, C, P);
    }`,
    )}
  } ${when(
    flaps.length,
    `else {
    //                                                      
    let b = hi * 9; let A = ft_hg[b];
    let X = ft_hg[b + 1]; let O = ft_hg[b + 2]; let U = ft_hg[b + 3]; let K = ft_hg[b + 4]; let G = ft_hg[b + 7];
    let rel = c.pos - A.xyz; let d = dot(rel, O.xyz); let w = dot(rel, U.xyz); let sa = dot(rel, X.xyz);
    T = X.xyz; B = O.xyz; m.on = true;
    P.gx = vec2f(dot(c.dpx, T), dot(c.dpx, B)); P.gy = vec2f(dot(c.dpy, T), dot(c.dpy, B));
    P.V = vec3f(dot(c.V, T), dot(c.V, B), dot(c.V, U.xyz)); P.L = vec3f(dot(c.L, T), dot(c.L, B), dot(c.L, U.xyz));
    if (c.sub == 4u) {
      //                                                                              
      if (U.w < 0.5 && w < O.w * 1.08 && d < 0.0) { dark = 1.0; }
      else {
        let e = d - 0.04;
        if (e < -0.08) { return s; }
        let k = mk_step(e + 0.025, fp);
        m.tone = 1.0 + 0.2 * k; m.rgh = -0.04 * k;
        m.occ = 1.0 - 0.4 * ft_line(e + 0.03, 0.004, fp, 3.0);
      }
    } else {
      let endd = select(G.y - sa, c.flapD.x - 0.06, c.tag > 0u);
      let gd = min(X.w - d, endd);
      dark = mk_step(gd, fp);
      gt = saturate(d / X.w);
      if (dark < 1.0) {
        for (var k = i32(K.x); k < i32(K.y); k++) {
          let N = ft_kn[k];
          if (abs(sa - N.x) > N.w + ft_REACH) { continue; }
          let hc = (K.z - X.w) * 0.5 + 0.1;
          let q = vec2f(sa - N.x, d - (K.z - hc));
          let Q = ft_rr(q, vec2f(N.w, hc), 0.1);
          m = ft_plate(m, mk_step(-Q.x, fp), 0.92);
          if (abs(Q.x) < ft_REACH + fp) { m = ft_near(m, Q.x, ft_per(q, vec2f(N.w, hc), 0.1) + G.z * 3.7 + f32(k) * 7.0, Q.yz, 1.0); }
        }
        //                                                 
        let lipk = ft_line(gd + 0.012, 0.008, fp, 3.0);
        m.tone *= 1.0 + 0.25 * lipk; m.rgh -= 0.05 * lipk;
        m.occ *= 1.0 - 0.25 * saturate(1.0 + gd / 0.06);
      }
    }
  }`,
  )}
  if (!m.on) { return s; }
  m = ft_weld(m, P);
  var o = ft_apply(s1, m, T, B, c.ng, hull, ${UNDO ? `select(0.0, select(1.0 - mk_ss(${f(fade[0] * 1.15)}, ${f(fade[1])}, fp), 1.0 - mk_ss(0.15, 0.92, c.blend), c.level >= 0.0), hull && c.tag == ${tag(UNDO.tag)}u && (i32(floor(c.vedge + 0.5)) / 4) % 4 == 0)` : 'P.dw'});
  ${when(
    flaps.length,
    `if (dark > 0.0) {
    //                                                                                                
    o.albedo = mix(o.albedo, vec3f(0.018, 0.017, 0.016) * (1.0 + 0.3 * cos(gt * 12.566)), dark);
    o.metal = mix(o.metal, 0.0, dark); o.rough = mix(o.rough, 0.7, dark);
    o.aniso *= 1.0 - dark; o.sheen *= 1.0 - dark; o.f0 = mix(o.f0, 0.03, dark);
    o.cavity *= 1.0 - 0.5 * dark; o.cavity *= mix(1.0, 0.45 + 0.55 * gt, dark); o.selfShadow = max(o.selfShadow, 0.6 * dark);
    o.n = normalize(mix(o.n, c.ng, dark) + B * (gt - 0.6) * 0.8 * dark);
  }`,
  )}
  return o;
}

// ---------------------------------------------------------------- own geometry
//                                       
fn ft_bolt(e: vec2f, r: f32, fp: f32) -> vec4f {
  let d = length(e); let rr = max(r, fp * 0.6); let k = r / rr;
  let cov = (1.0 - mk_ss(rr - fp * 0.5, rr + fp * 0.5, d)) * k;
  let ring = (1.0 - mk_ss(rr, rr * 1.7 + fp * 0.5, d)) * k;
  return vec4f(cov, ring, -e / rr * 0.5 * cov * ft_vis(r * 2.0, fp));
}

fn ft_raceway(c: SkCtx) -> SkSurf {
  var s = sk_steel_base(c);
  let x = c.uv.x; let a = c.uv.y; let fp = c.fp;
  let top = c.extra.w; let pitch = c.extra.y;
  let t = (x - c.extra.x) / pitch;
  let seg = floor(t); let inside = t > 0.0 && t < c.extra.z;
  let u = (t - seg) * pitch;
  let rnd = skn_r4(skn_h(vec2i(i32(seg), 5), c.seed));
  //                                                                                                     
  let dj = (t - round(t)) * pitch; let on = select(0.0, 1.0, t > -0.3 && t < c.extra.z + 0.3);
  s.albedo = vec3f(0.565, 0.565, 0.57) * (1.0 + (rnd.x - 0.5) * 0.07 * ft_K) * (1.0 - 0.04 * ft_DULL);
  s.rough = max(0.21, ft_CLEANR + 0.05) + 0.1 * ft_SATIN + (rnd.y - 0.5) * 0.05 + 0.03 * ft_DULL;
  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y)); let up = normalize(vec3f(0.0, c.pos.y, c.pos.z));
  let B = normalize(cross(c.ng, vec3f(1.0, 0.0, 0.0)));
  let Bs = B * select(-1.0, 1.0, dot(B, tg) > 0.0);
  s.anisoDir = vec3f(1.0, 0.0, 0.0); s.aniso = 0.5 - 0.15 * saturate(ft_SATIN);
  //                                                              
  var sl = (rnd.zw - 0.5) * 0.007 * ft_REL0;
  sl.x += (u / pitch - 0.5) * 0.01 * ft_REL0;
  //                                     
  let br = ft_vis(0.01, fp);
  if (br > 0.0) { let g = ft_n1(a * 160.0 + seg * 7.0) - 0.5; s.rough += g * 0.012 * br; sl.y += g * 0.002 * br; }
  //                     
  let j = ft_line(dj, ft_GAPW, fp, 5.0) * on;
  let jw = max(0.01, fp);
  sl.x += clamp(dj / jw, -1.0, 1.0) * 0.3 * exp(-dj * dj / (jw * jw * 2.0)) * (0.01 / jw) * on * ft_REL0;
  var bolt = vec4f(0.0);
  if (inside && abs(a) < top + 0.01) {
    let row = top - ft_BOLT.z;
    let bp = ft_BOLT.x;
    let e1 = vec2f((fract(u / bp) - 0.5) * bp, abs(a) - row);
    let sp = 2.0 * row / 4.0;
    let ca = clamp(round(a / sp), -1.0, 1.0) * sp;
    let e2 = vec2f(min(u, pitch - u) - ft_BOLT.w, a - ca);
    let e = select(e2, e1, dot(e1, e1) < dot(e2, e2));
    bolt = ft_bolt(e, ft_BOLT.y, fp);
    if (fp > bp * 0.15) {
      //                                            
      let far = mk_ss(0.15, 0.4, fp / bp);
      let l = mk_line(abs(a) - row, max(ft_BOLT.y, fp * 0.5), fp) * 0.25;
      bolt = mix(bolt, vec4f(l, l, 0.0, 0.0), far);
    }
  }
  sl += bolt.zw * ft_REL0;
  //                                     
  let grime = exp(-abs(dj) / 0.05) * on * ft_DULL;
  s.albedo *= 1.0 - 0.1 * grime; s.rough += 0.05 * grime;
  s.albedo = mix(s.albedo, vec3f(0.4, 0.4, 0.405), saturate(bolt.y * 0.6 * ft_K));
  s.albedo = mix(s.albedo, vec3f(0.62), bolt.x * 0.5);
  s.rough = mix(s.rough, 0.3, bolt.y);
  s.cavity = 1.0 - 0.3 * saturate(bolt.y - bolt.x);
  s.albedo = mix(s.albedo, vec3f(0.03), j * 0.95);
  s.rough = mix(s.rough, 0.6, j); s.metal = 1.0 - 0.8 * j; s.cavity *= 1.0 - 0.6 * j;
  //                                            
  let side = saturate((abs(a) - top) / 0.2);
  s.cavity *= 1.0 - 0.3 * side * side;
  let g3 = vec3f(sl.x, 0.0, 0.0) + Bs * sl.y;
  s.n = normalize(c.ng - (g3 - c.ng * dot(g3, c.ng)));
  s.id = vec2i(200 + i32(seg), i32(c.seed % 64u)); s.rnd = rnd;
  s.aux = vec4f(dj, top - abs(a), j, bolt.y);
  return s;
}

fn ft_knuckle(c: SkCtx) -> SkSurf {
  var s = sk_steel_base(c);
  let b = i32(c.extra.x + 0.5) * 9; let A = ft_hg[b]; let X = ft_hg[b + 1]; let U = ft_hg[b + 3]; let O = ft_hg[b + 2]; let N = ft_hg[b + 8];
  let rel = c.pos - A.xyz;
  let w = dot(rel, U.xyz) - O.w;
  let q = vec2f(dot(rel, O.xyz) - N.x, w + O.w - N.y); let l = length(q);
  //                                          
  s.albedo = vec3f(0.62, 0.615, 0.61) * ft_HW * (1.0 - 0.08 * ft_DULL);
  s.rough = 0.34 + 0.06 * ft_SATIN + 0.05 * ft_DULL; s.metal = 0.85; s.aniso = 0.2; s.anisoDir = X.xyz;
  //                                 
  let pin = 1.0 - mk_ss(N.z * 1.4, N.z * 1.5, l);
  let face = step(0.7, abs(dot(c.ng, X.xyz)));
  s.albedo *= 1.0 - 0.35 * mk_line(l - N.z * 1.55, 0.004, c.fp) * face;
  s.rough = mix(s.rough, 0.26 + 0.08 * ft_SATIN, pin * (1.0 - face));
  s.cavity = mix(0.4, 1.0, mk_ss(-0.01, 0.07, w));
  s.id = vec2i(300 + i32(c.extra.x), i32(c.uv.x)); s.rnd = skn_r4(skn_h(s.id, 9u));
  return s;
}

fn ft_piece(c: SkCtx) -> SkSurf {
  var s = sk_steel_base(c);
  let i = clamp(i32(floor(c.uv.x / 8.0 + 0.5)), 0, max(ft_NPC - 1, 0));
  let P = ft_pc[i * 3]; let Q = ft_pc[i * 3 + 1];
  let p = vec2f(c.uv.x - f32(i) * 8.0, c.uv.y); let fp = c.fp;
  let kind = i32(P.x + 0.5);
  let up = c.hn;
  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y));
  let T = normalize(cross(up, tg)); let B = tg;
  s.aniso = 0.2;
  s.id = vec2i(400 + i, kind); s.rnd = skn_r4(skn_h(s.id, 3u));
  ${when(
    kinds.has('pad'),
    `if (kind == 4) {
    //                                                                          
    if (c.vedge < 50.0) { s.albedo = vec3f(0.31, 0.31, 0.31); s.metal = 0.0; s.rough = 0.9; return s; }
    s.albedo = vec3f(0.5, 0.5, 0.51); s.rough = 0.36; s.metal = 0.9; s.aniso = 0.5; s.anisoDir = ft_pc[i * 3 + 2].xyz;
    let rub = 0.25 * mk_ss(0.45, 0.8, mk_vn(vec2f(p.x * 6.0, p.y * 70.0), 91u)) * saturate(0.3 + ft_DULL) * (1.0 - mk_ss(0.5, 1.0, abs(p.y) / P.z));
    s.albedo = mix(s.albedo, vec3f(0.64), rub); s.rough = mix(s.rough, ${f(0.22 + hw)}, rub);
    let hole = mk_step(Q.z - length(vec2f(abs(p.x) - Q.x, p.y - Q.y)), fp);
    s.albedo = mix(s.albedo, vec3f(0.02), hole); s.metal = mix(s.metal, 0.0, hole); s.cavity = 1.0 - 0.6 * hole;
    return s;
  }`,
  )}
  ${when(
    kinds.has('vent') || kinds.has('socket'),
    `{
    let l = max(length(p), 1e-4); let n = p / l; let t = saturate((l - P.y) / (P.z - P.y));
    ${when(
      kinds.has('vent'),
      `if (kind == 2 && P.w > 0.5) {
      //                                       
      let ht = saturate((1.0 - t) * 0.8 * (0.5 + 0.5 * Q.z));
      s.albedo = ft_CLEAN * 0.95 * ft_HW * mix(vec3f(1.0), ft_temper(ht), saturate(ft_TINT)) * (1.0 - 0.4 * ft_FIN.w);
      s.rough = ${f(Math.max(0.26, cleanR + 0.06) + hw + 0.02)} + 0.03 * ht;
      let sl = -n * 0.3 * (1.0 - mk_ss(0.0, 0.004, l - P.y)) * ft_vis(0.006, fp);
      s.n = normalize(s.n - (T * sl.x + B * sl.y));
      if (l < P.y + fp && !(c.dense && ft_OPEN)) {
        let V = vec3f(dot(c.V, T), dot(c.V, B), dot(c.V, up)); let L = vec3f(dot(c.L, T), dot(c.L, B), dot(c.L, up));
        let b = ft_bore(p, vec2f(P.y), vec2f(-Q.w, 0.0), Q.x, V, L, fp, vec3f(0.23, 0.23, 0.23));
        var m: FtM; m.hole = b.cov; m.hcol = b.col; m.hn = b.n; m.hlit = b.lit;
        s = ft_hole(s, m, T, B, up);
      }
      return s;
    }`,
    )}
    ${when(
      kinds.has('socket'),
      `if (kind == 3) {
      //                       
      let cv = saturate(ft_line(l - (P.z - 0.012), ft_WA0.x, fp, 4.0) * 0.6 * ft_WELD);
      s.albedo = vec3f(0.6, 0.6, 0.61) * ft_HW * (1.0 - (1.0 - ft_FIN.x) * cv);
      s.rough = mix(${f(Math.max(0.24, cleanR + 0.06) + hw * 1.25)} + 0.04 * ft_DULL, max(ft_FIN.z, 0.4), cv);
      s.cavity = 0.55 + 0.45 * mk_ss(0.0, 0.25, t);
      return s;
    }`,
    )}
  }`,
  )}
  ${
    heavy
      ? `var m = ft_m0();
  var X: FtP; X.gx = c.gx; X.gy = c.gy; X.fp = fp;
  X.V = vec3f(dot(c.V, T), dot(c.V, B), dot(c.V, up)); X.L = vec3f(dot(c.L, T), dot(c.L, B), dot(c.L, up));
  if (kind == 0) {
    let sc = P.w; let q = p / sc;
    ${when(
      kinds.has('face'),
      `if (Q.w > 0.5) {
      //                                                         
      let R3 = ft_pc[i * 3 + 2]; let i0 = i32(Q.w + 0.5) - 1;
      s.albedo = ft_CLEAN * 0.96; s.rough = ${f(cleanR + 0.05 + hw)};
      m = ft_ports(m, p, i0, i0 + i32(R3.x + 0.5), X, sc);
      if (c.dense && ft_OPEN) { m.hole = 0.0; m.sl = vec2f(0.0); m.cov = 0.0; }
    } else`,
    )} {
      //                                                                                         
      var d = 9.0;
      if (Q.x > 0.5) { d = length(vec2f(abs(q.x) - 0.16, q.y)) - 0.104; }
      else { d = min(min(length(q - vec2f(-0.25, 0.0)) - 0.117, length(q - vec2f(0.28, 0.0)) - 0.117), length(vec2f(q.x - 0.05, abs(q.y) - 0.13)) - 0.091); }
      d *= sc;
      s.albedo = vec3f(0.52, 0.52, 0.53); s.rough = 0.28;
      let wob = 0.7 + 0.6 * ft_n1(atan2(q.y, q.x) * 3.0 + q.x * 9.0 + Q.y);
      m.scorch = saturate(saturate(1.0 - max(d, 0.0) / (0.11 * sc * wob * (0.6 + 0.5 * ft_SCORCH))) * ft_SCORCH);
      m.occ = 1.0 - 0.4 * saturate(1.0 - d / 0.02);
      let bt = ft_bolt(abs(p) - (P.yz - 0.035), 0.009, fp);
      m.tone *= 1.0 - 0.3 * bt.y; m.sl += bt.zw * sign(p);
      m.occ *= 0.7 + 0.3 * mk_ss(0.0, 0.02, min(P.y - abs(p.x), P.z - abs(p.y)));
    }
  } ${when(
    kinds.has('collar'),
    `else if (kind == 1) {
    //                         
    let O = ft_rr(p, P.yz, P.w); let I = ft_rr(p, Q.xy, 0.03);
    s.albedo = vec3f(0.46, 0.455, 0.45); s.rough = 0.34 + 0.04 * ft_DULL;
    m = ft_near(m, O.x + 0.018, p.x + p.y, O.yz, 1.0);
    m = ft_near(m, I.x - 0.012, p.x - p.y, I.yz, 0.0);
    let mid = (P.yz + Q.xy) * 0.5; let M = ft_rr(p, mid, 0.055);
    let bp = (4.0 * (mid.x + mid.y - 0.11) + 6.2831853 * 0.055) / Q.z;
    let bt = ft_bolt(vec2f(M.x, (fract(ft_per(p, mid, 0.055) / bp) - 0.5) * bp), 0.01, fp);
    m.tone *= 1.0 - 0.45 * bt.y; m.sl += M.yz * bt.z;
    m.occ *= 0.6 + 0.4 * mk_ss(0.0, 0.03, I.x);
  }`,
  )} ${when(
    kinds.has('oldvent'),
    `else {
    //                                        
    let l = max(length(p), 1e-4); let t = saturate((l - P.y) / (P.z - P.y));
    s.albedo = mix(vec3f(0.5), vec3f(0.59), t); s.rough = 0.28;
    m.heat = (1.0 - t) * 0.7 * (0.5 + 0.5 * Q.z);
    m.occ = 0.6 + 0.4 * mk_ss(0.0, 0.4, t);
    m = ft_near(m, l - (P.z - 0.016), p.x + p.y * 0.7 + 3.0, p / l, 0.0);
  }`,
  )}
  return ft_apply(s, ft_weld(m, X), T, B, up, false, 0.0);`
      : 'return s;'
  }
}

//                                                                                                                            
fn ft_hardware(c: SkCtx) -> SkSurf {
  var s = sk_steel_base(c);
  let given = c.extra.x > 0.0;
  s.albedo = ft_CLEAN * select(0.95, c.extra.x, given); s.rough = select(${f(0.3 + hw)}, c.extra.y, given) + 0.04 * ft_DULL; s.metal = select(1.0, c.extra.z, given);
  s.aniso = 0.15;
  let ht = select(saturate(c.vedge), 0.0, c.vedge > 50.0);
  s.albedo *= mix(vec3f(1.0), ft_temper(ht), saturate(ft_TINT)) * (1.0 - 0.15 * ht); s.rough += 0.08 * ht;
  if (c.vedge < 0.0) { let so = saturate(-c.vedge); s.albedo *= 1.0 - 0.92 * so; s.rough = mix(s.rough, 0.8, so); s.metal = mix(s.metal, 0.1, so); }
  s.selfShadow = saturate((0.7 - c.ao) * 1.8);
  return s;
}

fn sk_feature(c: SkCtx) -> SkSurf {
  switch c.tag {
    case ${TAG.raceway}u: { return ft_raceway(c); }
    case ${TAG.knuckle}u: { return ft_knuckle(c); }
    case ${TAG.plate}u, ${TAG.rim}u, ${TAG.collar}u: { return ft_piece(c); }
    case ${TAG.pin}u: {
      if (c.steel) { return ft_piece(c); }
      var s = sk_tile_base(c); s.albedo = skn_TILE * 2.0; return s;
    }
    case ${TAG.hardware}u: { return ft_hardware(c); }
    default: { return sk_steel_base(c); }
  }
}
`;
}
