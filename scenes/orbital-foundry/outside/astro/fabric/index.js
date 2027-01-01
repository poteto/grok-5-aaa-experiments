import * as RIG from '../rig.js';
import { wgsl } from './shade.js';
import * as D from './dense.js';
import { layoutsWGSL, PROFILE_WGSL } from './layout.js';
import { hookResolve } from './posed.js';
import { registerSew } from './x13fabric-sew.js';
export const { loadDense, relief, attachDense, pieces } = D;
export const GATE = 0x6f;
const ASTRO = 0x5a;
export const ROLE = { arm: 1, leg: 2, brief: 3, torso: 4, boot: 5, cap: 6, cloth: 7, cover: 8, scye: 9, patch: 10 };
/*                                                                                             */
export const DEFAULTS = {
  strength: 1,
  crease: 1,
  seam: 1,
  pucker: 1,
  weave: 1,
  wear: 1,
  patch: 1,
  albedo: 0.76,
  debug: 0,
};
const ST = (globalThis.__fabric ||= { cfg: {}, lay: null, on: false, code: null, key: '' });
D.configure(() => settings());
ST.dense = D.dense;
export function settings() {
  const G = globalThis.__cfg || {};
  let c = G.outside?.fabric ?? G.outside?.parts?.fabric ?? G.fabric ?? {};
  if (typeof c === 'number') c = { strength: c };
  if (c === false) c = { off: true };
  return { ...DEFAULTS, ...ST.cfg, ...c };
}
let DIM = RIG.DIM || {
  upper: 0.3,
  fore: 0.275,
  thigh: 0.43,
  shin: 0.41,
  shoulder: [0.215, 0.445, 0],
  ring: [0.18, 0.11, 0.16],
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x) => Math.exp(-x * x);
const TAU = Math.PI * 2;
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const zone = (a, v, ac, vc, aw, vw) => {
  const da = wrapA(a - ac) / aw,
    dv = (v - vc) / vw;
  return Math.exp(-(da * da + dv * dv));
};

const LAY = (ST.lay ||= {
  arm: {
    joint: DIM.upper,
    end: 0.485,
    strap: [DIM.upper + 0.11, DIM.upper + 0.12],
    strapW: 0.014,
    bearing: 0.135,
    patch: 0.06,
    patchHalf: [0.05, 0.029],
    patchR: 0.045,
    crook: 0,
  },
  leg: { joint: DIM.thigh, end: 0.86, hem: 0.795, stripe: [0.258, 0.283], crook: Math.PI },
  torso: { u0: Math.PI, dir: 1 },
  brief: { end: 0.31 },
});
const gateOf = (p) => (p?.user && p.user.length ? p.user[0] >>> 24 : -1);
const kindOf = (p) => (gateOf(p) === ASTRO ? p.user[0] & 255 : -1);
const varOf = (p) => (p.user[0] >> 8) & 255;
const isCloth = (k) => k === 0 || k === 11 || k === 12;
const nameOf = (p) => {
  if (typeof p.zone === 'string' && p.zone) return p.zone;
  const n = String(p.name || ''),
    k = '-' + p.group + '-',
    i = n.indexOf(k);
  return i < 0 ? n : n.slice(i + k.length).replace(/-\d+$/, '');
};
const unpack = (u) => [0, 8, 16].map((s) => (((u >>> s) & 255) / 255) ** 2);
const b8 = (v) => Math.round(clamp(v) * 255);
let REF = [0.76, 0.75, 0.72];
function tag(p, role, side, who, extra) {
  const red = varOf(p) === 1 ? 1 : 0,
    c = unpack(p.user[1]);
  const q = red ? c : c.map((v, k) => 0.64 * clamp(v / REF[k], 0.2, 1.5));
  const packed =
    (b8(Math.sqrt(q[0])) | (b8(Math.sqrt(q[1])) << 8) | (b8(Math.sqrt(q[2])) << 16) | (p.user[1] & 0xff000000)) >>> 0;
  p.user = [((GATE << 24) | role | (side << 4) | (who << 5) | (red << 6)) >>> 0, packed];
  p.extra = extra;
  p.fxSurface = null;
  p.flags = p.flags | 0 | 2;
  p.fabric = true;
}
function verts(M, p) {
  const s = new Set();
  for (let i = p.start; i < p.start + p.count; i++) s.add(M.indices[i]);
  return [...s];
}
function box(M, vs) {
  const lo = [1e9, 1e9, 1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9, -1e9, -1e9];
  for (const v of vs)
    for (let k = 0; k < 5; k++) {
      const x = k < 3 ? M.positions[v * 3 + k] : M.uvs[v * 2 + k - 3];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  return { lo, hi };
}

function armWear(a, v, sg, side) {
  const A = LAY.arm,
    back = A.crook + Math.PI,
    out = (sg * Math.PI) / 2,
    strap = A.strap[side];
  return Math.max(
    zone(a, v, back + sg * 0.25, A.joint + 0.015, 0.8, 0.06),
    0.9 * zone(a, v, back - sg * 0.6, A.end - 0.045, 1.2, 0.04),
    0.6 * smooth(A.end - 0.06, A.end - 0.02, v),
    0.45 * bell((Math.abs(v - strap) - A.strapW - 0.008) / 0.012),
    0.45 * zone(a, v, out + sg * 0.5, A.patch + 0.03, 0.7, 0.06),
    0.4 * zone(a, v, -out, 0.2, 0.6, 0.08),
  );
}
function legWear(a, v, sg) {
  const G = LAY.leg,
    fr = G.crook + Math.PI,
    out = (sg * Math.PI) / 2;
  return Math.max(
    zone(a, v, fr, G.joint + 0.01, 0.75, 0.075),
    0.7 * zone(a, v, fr + sg * 0.35, 0.12, 0.7, 0.08),
    0.55 * zone(a, v, fr - sg * 0.15, G.joint + 0.2, 0.6, 0.08),
    0.55 * zone(a, v, -out, 0.17, 0.6, 0.1),
    0.7 * smooth(G.hem - 0.05, G.hem, v),
  );
}
function briefWear(a, v) {
  return Math.max(
    0.8 * Math.max(zone(a, v, 0.85, 0.07, 0.5, 0.07), zone(a, v, -0.85, 0.07, 0.5, 0.07)),
    0.6 * zone(a, v, 0, 0.1, 0.6, 0.07),
    0.45 * zone(a, v, Math.PI, 0.2, 0.8, 0.06),
  );
}
/*                                                                       */
function jointOf(g, guess, crook) {
  let best = null;
  for (const f of g?.folds || [])
    if ((f.layer || 0) === 1 && Math.abs(f.s - guess) < 0.08 && (!best || f.h > best.h)) best = f;
  if (!best) return { joint: guess, crook };
  const a = ((best.a % TAU) + TAU) % TAU;
  return {
    joint: Math.abs(best.s - guess) < 0.025 ? guess : best.s,
    crook: (Math.round(a / (Math.PI / 2)) * (Math.PI / 2)) % TAU,
  };
}
function dressModel(model, info = {}) {
  const M = model?.mesh,
    parts = model?.parts;
  if (!M?.uvs || !parts) return model;
  if (info.DIM) DIM = info.DIM;
  if (!M.edges) M.edges = new Float32Array(M.positions.length / 3);
  const soft = info.soft,
    who = info.stripes ? 0 : 1;
  const nSoft = info.softCount ?? soft?.order?.length ?? 0;
  const isSoft = (p) => p.piece != null || (nSoft ? M.indices[p.start] < nSoft : p.group === 'root');
  const rigid = parts.filter((p) => p.count && !isSoft(p));
  const ref = parts.find((p) => kindOf(p) === 11 && !varOf(p)) || parts.find((p) => isCloth(kindOf(p)) && !varOf(p));
  if (ref) REF = unpack(ref.user[1]).map((v) => Math.max(v, 0.05));
  const Z = info.zones || model.meta?.zones || {};
  for (const p of rigid) {
    const side = /R$/.test(p.group) ? 1 : 0,
      k = kindOf(p);
    if (/^cuff/.test(p.group) && k === 5) {
      const b = box(M, verts(M, p));
      LAY.arm.strap[side] = DIM.upper - (b.lo[1] + b.hi[1]) / 2;
      LAY.arm.strapW = clamp((b.hi[1] - b.lo[1]) / 2, 0.005, 0.03);
    }
    if (/^uarm/.test(p.group) && k === 2) {
      const b = box(M, verts(M, p));
      if (b.hi[0] - b.lo[0] > 0.12 && b.hi[1] - b.lo[1] < 0.05) LAY.arm.bearing = -(b.lo[1] + b.hi[1]) / 2;
    }
    if (/^uarm/.test(p.group) && k === 6) {
      const b = box(M, verts(M, p));
      LAY.arm.patch = -(b.lo[1] + b.hi[1]) / 2;
      if (side) LAY.arm.patchR = (b.hi[1] - b.lo[1]) / 2;
      else LAY.arm.patchHalf = [(b.hi[2] - b.lo[2]) / 2, (b.hi[1] - b.lo[1]) / 2];
    }
  }
  const pieces = new Map();
  for (const p of parts) {
    if (!p.count || !isSoft(p) || !isCloth(kindOf(p))) continue;
    let key = p.piece,
      g = null;
    if (soft?.segs && soft.order) {
      const v = soft.order[M.indices[p.start]];
      g = soft.segs.find((q) => v >= q.base && v < q.base + q.rows * q.W) || null;
      if (key == null && g) key = g;
    }
    if (key == null) key = nameOf(p);
    if (!pieces.has(key)) pieces.set(key, { g, name: typeof key === 'string' ? key : '', parts: [] });
    pieces.get(key).parts.push(p);
  }
  for (const { g, name, parts: ps } of pieces.values()) {
    const main = ps.find((p) => kindOf(p) === 11) || ps[0],
      nm = name || nameOf(main);
    const E = main.extra || [0, 0, 0, 0];
    const vs = [...new Set(ps.flatMap((p) => verts(M, p)))],
      b = box(M, vs);
    const zk = /^arm/.test(nm) ? 'arm' : /^leg/.test(nm) ? 'leg' : /brief/.test(nm) ? 'brief' : null,
      Zn = (zk && Z[zk]) || {};
    const C = g?.circ || Zn.circ || (kindOf(main) === 11 && E[0]) || b.hi[3] || 0.6;
    const s0 = b.lo[4],
      s1 = b.hi[4];
    let cx = 0,
      cy = 0;
    for (const v of vs) {
      cx += M.positions[v * 3];
      cy += M.positions[v * 3 + 1];
    }
    cx /= vs.length;
    cy /= vs.length;
    const role = /arm|sleeve/i.test(nm)
      ? ROLE.arm
      : /leg|thigh|shin|stripe/i.test(nm)
        ? ROLE.leg
        : /brief|waist|hip|trunk/i.test(nm)
          ? ROLE.brief
          : C > 1.0
            ? ROLE.brief
            : cy > 0.05 && s1 - s0 < 0.75
              ? ROLE.arm
              : ROLE.leg;
    const side = /R$/.test(name) ? 1 : /L$/.test(name) ? 0 : cx < 0 ? 1 : 0,
      sg = side ? -1 : 1;
    let w4 = s1,
      mask;
    const given = Zn.joint != null ? { joint: Zn.joint, crook: ((Zn.inside || 0) / C) * TAU } : null;
    if (role === ROLE.arm) {
      Object.assign(LAY.arm, given || jointOf(g, DIM.upper, 0), { end: s1 });
      if (Zn.bearing != null) LAY.arm.bearing = Zn.bearing;
      w4 = LAY.arm.joint;
      mask = (a, v) => armWear(a, v, sg, side);
    } else if (role === ROLE.leg) {
      Object.assign(LAY.leg, given || jointOf(g, DIM.thigh, Math.PI), { end: s1 });
      w4 = LAY.leg.joint;
      if (Zn.stripe) LAY.leg.stripe = [...Zn.stripe];
      if (Zn.hem != null) LAY.leg.hem = Zn.hem + 0.005;
      else if (g?.off) {
        let best = 0.001,
          at = s1 - 0.065;
        for (let j = 0; j < g.rows; j++)
          if (g.S[j] > s1 - 0.15) {
            let m = 0;
            for (let i = 0; i < g.cols; i++) m += g.off[(j * g.cols + i) * 3 + 2];
            m /= g.cols;
            if (m > best + 1e-5) {
              best = m;
              at = g.S[j];
            }
          }
        LAY.leg.hem = at;
      }
      const st = ps.find((p) => varOf(p) === 1);
      if (st) {
        const sb = box(M, verts(M, st));
        LAY.leg.stripe = [sb.lo[4], sb.hi[4]];
      }
      mask = (a, v) => legWear(a, v, sg);
    } else {
      LAY.brief.end = s1;
      mask = briefWear;
    }
    for (const v of vs) M.edges[v] = clamp(mask((M.uvs[v * 2] / C) * TAU, M.uvs[v * 2 + 1]));
    const r1 = Zn.seams?.[0] ?? (kindOf(main) === 11 ? E[1] : -9),
      r2 = Zn.seams ? (Zn.seams[1] ?? 5) : kindOf(main) === 11 ? E[2] : -9;
    for (const p of ps) tag(p, role, side, who, [C, r1, r2, w4]);
    const rn = role === ROLE.arm ? 'arm' : role === ROLE.leg ? 'leg' : 'brief';
    const b0 =
      rn === 'arm' ? (r1 > -1 ? r1 : w4 - 0.1) : rn === 'leg' ? (r1 > -1 ? r1 : w4 - 0.13) : r1 > -1 ? r1 : 0.04;
    const b1 =
      rn === 'arm' ? (r2 > -1 && r2 < 2 ? r2 : w4 + 0.11) : rn === 'leg' ? (r2 > -1 && r2 < 2 ? r2 : w4 + 0.15) : 0;
    enlist(
      model,
      {
        role: rn,
        piece: name || (rn === 'brief' ? rn : rn + (side ? 'R' : 'L')),
        side: rn === 'brief' ? 0 : side,
        who,
        C,
        b0,
        b1,
        J: rn === 'brief' ? 0 : w4,
      },
      ps,
      g,
    );
  }
  const patches = settings().patch > 0;
  for (const p of rigid) {
    const k = kindOf(p);
    if (k === 6 && varOf(p) <= 2 && patches) {
      embroider(M, p);
      continue;
    }
    if (!isCloth(k)) continue;
    const name = nameOf(p),
      vs = verts(M, p);
    if (!vs.length) continue;
    const b = box(M, vs),
      E = p.extra || [0, 0, 0, 0],
      side = /R$/.test(p.group) ? 1 : 0;
    const P = (v) => [M.positions[v * 3], M.positions[v * 3 + 1], M.positions[v * 3 + 2]];
    if (/torso|hut/i.test(name)) {
      const C = b.hi[3];
      let sx = 0,
        sy = 0,
        tx = 0,
        ty = 0;
      for (const v of vs) {
        const [x, , z] = P(v),
          a = Math.atan2(x, z),
          u = (M.uvs[v * 2] / C) * TAU;
        sx += Math.cos(a - u);
        sy += Math.sin(a - u);
        tx += Math.cos(a + u);
        ty += Math.sin(a + u);
      }
      LAY.torso =
        Math.hypot(sx, sy) >= Math.hypot(tx, ty)
          ? { u0: Math.atan2(sy, sx), dir: 1 }
          : { u0: Math.atan2(ty, tx), dir: -1 };
      const hard = [];
      for (const q of rigid)
        if (q.group === p.group && [1, 2, 5].includes(kindOf(q))) {
          const hv = verts(M, q);
          for (let i = 0; i < hv.length; i += 5) {
            const h = P(hv[i]);
            if (h[1] > b.lo[1] + 0.05 && h[1] < b.hi[1] - 0.04) hard.push(h);
          }
        }
      const ring = DIM.ring || [0.18, 0.11, 0.16];
      for (const v of vs) {
        const [x, y, z] = P(v);
        let d2 = 1;
        for (const h of hard) {
          const e = (h[0] - x) ** 2 + (h[1] - y) ** 2 + (h[2] - z) ** 2;
          if (e < d2) d2 = e;
        }
        const near = 1 - smooth(0.01, 0.06, Math.sqrt(d2));
        const tether = 1 - smooth(0.03, 0.12, Math.hypot(Math.abs(x) - ring[0], y - ring[1] - 0.03, z - ring[2]));
        const belly = smooth(0.06, 0.14, z) * (1 - smooth(0.2, 0.3, y)) * 0.8;
        const flank = smooth(0.17, 0.22, Math.abs(x)) * bell((y - 0.27) / 0.07) * 0.6;
        M.edges[v] = clamp(Math.max(near * 0.8, tether, belly, flank));
      }
      tag(p, ROLE.torso, 0, who, [C, b.lo[1], b.hi[1], 0]);
      enlist(
        model,
        {
          role: 'torso',
          piece: 'torso',
          side: 0,
          who,
          C,
          b0: b.lo[1],
          b1: b.hi[1],
          J: 0,
          shoulder: (DIM.shoulder || [0, 0.445])[1],
        },
        [p],
        null,
      );
    } else if (/^foot/.test(p.group)) {
      if (k === 12 || /boot/i.test(name)) {
        for (const v of vs) {
          const [, y, z] = P(v);
          const low = 1 - smooth(0.0, 0.05, y - b.lo[1]);
          const toe = smooth(0.1, 0.2, z),
            heel = 1 - smooth(-0.1, -0.05, z);
          M.edges[v] = clamp(Math.max(low * 0.8, toe * 0.8, heel * 0.6 * (1 - smooth(-0.04, 0.02, y))));
        }
        tag(p, ROLE.boot, side, who, [b.lo[2], b.hi[2], b.lo[1], b.hi[1]]);
      } else {
        let cap = 9,
          heel = -9;
        for (const v of vs) {
          const [, y, z] = P(v);
          if (z > 0.05) cap = Math.min(cap, z);
          else heel = Math.max(heel, z);
          M.edges[v] = 0.55 + 0.45 * (1 - smooth(0.0, 0.06, y - b.lo[1]));
        }
        tag(p, ROLE.cap, side, who, [cap, heel, b.lo[1], 0]);
      }
    } else {
      const scye = k === 0 && p.group === 'chest' && b.hi[1] - b.lo[1] > 0.2;
      for (const v of vs) M.edges[v] = scye ? 0.35 : clamp(M.edges[v] < 50 ? M.edges[v] : 0);
      if (k === 12) tag(p, ROLE.cover, side, who, [E[0] || 0.2, E[1] || 0.2, E[2] || 0, E[3] || 0.3]);
      else tag(p, scye ? ROLE.scye : ROLE.cloth, side, who, [0, 0, 0, E[3] || 0.25]);
    }
  }
  const dc = settings().dense;
  if (dc && D.state.data) D.attachDense(model, typeof dc === 'object' ? dc : {});
  return model;
}
function enlist(model, P, parts, g) {
  for (const k of ['C', 'b0', 'b1', 'J']) P[k] = Math.round(P[k] * 1e4) / 1e4;
  const rec = D.register(model, JSON.parse(JSON.stringify(LAY)), P, parts, g);
  for (const p of parts) p.user = [(p.user[0] | D.layoutBits(rec.lay.index)) >>> 0, p.user[1]];
}
/*                                                                               */
function embroider(M, p) {
  let su = 0,
    sv = 0,
    lu = 0,
    lv = 0;
  const I = M.indices,
    P = M.positions,
    T = M.uvs;
  for (let i = p.start; i < p.start + p.count; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = I[i + j],
        b = I[i + ((j + 1) % 3)];
      const du = Math.abs(T[b * 2] - T[a * 2]),
        dv = Math.abs(T[b * 2 + 1] - T[a * 2 + 1]);
      const l = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
      if (dv < 1e-4 && du > 1e-3) {
        su += du;
        lu += l;
      } else if (du < 1e-4 && dv > 1e-3) {
        sv += dv;
        lv += l;
      }
    }
  const kind = varOf(p);
  let w = su ? lu / su : 0,
    h = sv ? lv / sv : 0;
  if (kind) w = h = w || h;
  if (!(w > 0.01 && h > 0.01 && w < 1 && h < 1)) return;
  p.user = [((GATE << 24) | ROLE.patch | (kind << 8)) >>> 0, p.user[1]];
  p.extra = [w, h, 0, 0];
  p.fxSurface = null;
  p.flags = p.flags | 0 | 2;
  p.fabric = true;
}

function code() {
  const S = settings(),
    key = JSON.stringify([S, LAY, ST.baked, D.state.version]);
  if (key !== ST.key) {
    ST.key = key;
    const Ls = D.layouts();
    const lay = PROFILE_WGSL + layoutsWGSL(Ls);
    ST.code = wgsl(
      S,
      LAY,
      DIM,
      !!ST.baked,
      lay,
      D.state.fade || S.fade || [0.003, 0.006],
      D.state.forms?.length ? { at: D.FORM_AT, slope: D.FORM_SLOPE, range: D.FORM_RANGE, ...D.state.formShade } : null,
    );
  }
  return ST.code;
}

function withCode(w, other = '') {
  let c = code();
  for (const n of ['lod_level', 'lod_blend'])
    if (new RegExp('fn\\s+' + n + '\\s*\\(').test(w + other)) c = c.replace(new RegExp('fn ' + n + '\\(\\)[^}]*}'), '');
  ST.used = c;
  return w + '\n' + c;
}
const otherCode = (o) => {
  if (ST.peek) return '';
  ST.peek = true;
  try {
    return String(o?.wgsl || '').replace(ST.used || '\0', '');
  } catch {
    return '';
  } finally {
    ST.peek = false;
  }
};
const ours = (p) => gateOf(p) === GATE;
const prepare = (m, out) =>
  m?.parts?.some(ours)
    ? m.parts.map((p, i) =>
        ours(p) ? { user: D.userOf(p), extra: p.extra, tint: [1, 1, 1], flags: 2 } : out ? out[i] : null,
      )
    : out;
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
function attach(FS) {
  if (!FS?.hook || FS.fabricOn) return;
  FS.fabricOn = true;
  const desc = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  let get = desc?.get ? () => desc.get.call(FS) : null,
    cur = get ? '' : FS.wgsl || '';
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = String(get ? get() : cur);
      if (ST.peek || w.includes('fn fab_eval(')) return w;
      return withCode(
        w + (w.includes('fn fs_vessel') ? '' : '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n'),
        otherCode(globalThis.__surfFinish),
      );
    },
    set: (v) => {
      get = null;
      cur = ST.code ? String(v).replace(ST.used || ST.code, '') : v;
    },
  });
  const h = FS.hook;
  FS.hook = (src) => {
    const s = h.call(FS, src);
    return s.includes(KEY) && !s.includes('fab_next')
      ? s.replace(
          KEY,
          `${KEY}
  if ((x.user.x >> 24u) == ${GATE}u) { return fab_eval(i, V, x); }
  return fab_next(i, V, x);
}
fn fab_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
        )
      : s;
  };
  const p0 = FS.prepare;
  FS.prepare = (m, b) => prepare(m, p0 ? p0.call(FS, m, b) : b);
}
function attachOuter() {
  const prev = globalThis.__surfFinish;
  if (prev?.fabricOn) return;
  const has = !!prev?.wgsl;
  globalThis.__surfFinish = {
    ...(prev || {}),
    fabricOn: true,
    roles: !!prev?.roles,
    get wgsl() {
      return (
        withCode(has ? String(prev.wgsl).replace(/fn\s+sf_finish\s*\(/, 'fn fab_prev(') : '') +
        `
fn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut { if ((x.user.x >> 24u) == ${GATE}u) { return fab_eval(i, V, x); } return ${has ? 'fab_prev(o, i, V, x)' : 'o'}; }`
      );
    },
    prepare: (m, b) => prepare(m, prev?.prepare ? prev.prepare(m, b) : b),
  };
}
/*                                                                                                            */
function bake() {
  if (ST.baked !== undefined) return;
  const T = globalThis.__texkit;
  ST.baked = false;
  if (T?.textures && settings().baked !== false && !globalThis.__cfg?.tex?.off) {
    try {
      if (!D.state.data) throw new Error('no relief data');
      T.textures('fabric', new URL('./assets/folds.bin', import.meta.url));
      T.textures('fabric', { coarse: D.coarseTexture() });
      ST.baked = true;
      registerSew(T);
    } catch (e) {
      console.warn('[fabric] no baked maps:', e?.message || e);
    }
  }
}
/*                                                                             */
export function install() {
  bake();
  if (settings().posed !== false) hookResolve(GATE, settings().twist !== false);
  const FS = globalThis.__forgeSurf;
  if (FS?.hook) {
    attach(FS);
    const d = Object.getOwnPropertyDescriptor(globalThis, '__forgeSurf');
    if (!ST.watch && (!d || d.configurable)) {
      ST.watch = true;
      let cur = FS;
      const get = d?.get || (() => cur),
        set =
          d?.set ||
          ((v) => {
            cur = v;
          });
      Object.defineProperty(globalThis, '__forgeSurf', {
        configurable: true,
        enumerable: true,
        get: () => get(),
        set: (v) => {
          set(v);
          attach(get());
        },
      });
    }
    return (ST.on = true);
  }
  if (typeof document === 'undefined') return (ST.on = true);
  attachOuter();
  return (ST.on = true);
}

export async function setup(ctx, o = {}) {
  if (o.DIM) DIM = o.DIM;
  const c = ctx?.cfg?.fabric;
  if (c != null) ST.cfg = typeof c === 'number' ? { strength: c } : c === false ? { off: true } : { ...c };
  if (settings().off) return;
  await D.loadDense();
  if (!globalThis.__texkit && typeof document !== 'undefined') {
    try {
      await import(new URL('../../../lib/texkit.js', import.meta.url).href);
    } catch {}
  }
  if (!globalThis.__forgeSurf?.hook && typeof document !== 'undefined') {
    try {
      (await import('../../../adopted/fresh/geo-surf.js')).installSurfaces();
    } catch {}
  }
  install();
}
export function dress(model, info = {}) {
  try {
    if (!settings().off && install()) dressModel(model, info);
  } catch (e) {
    console.warn('[fabric] left the suit as it was:', e?.message || e);
  }
  return model;
}
/*                                           */
export function dressSuit(suit, o = {}) {
  if (suit?.model) dress(suit.model, { ...o, soft: suit.soft });
  return suit;
}
