import { VF, clamp, smooth, makeRng, hashStr, xf } from '../../core/geo.js';
import { hookState } from '../../core/hooks.js';
import { footing, foundation } from './found.js';
import { opening, tagGlazing } from './win.js';
import { eave, gutter, shed } from './eave.js';
import { chimney } from './chim.js';
import { steps, railing, roofLadder, fittings } from './fit.js';

const opt = () => hookState.options.detail || {};

const QUIET = new Set([
  'cottage-meadow',
  'shed-meadow',
  'cottage-e4',
  'house-e3',
  'cottage-north',
  'shed-point',
  'boathouse-red',
  'house-main',
  'house-main-wing',
  'house-cross',
  'house-cross-wing',
  'shed-mid',
  'shed-tiny1',
  'house-hill',
  'house-hill-wing',
  'cottage-e2',
]);

export function plan(P, spec, E) {
  if (P.vent) {
    P.dtVent = P.vent;
    P.vent = null;
  }
  const root = E.parent || P,
    rb = root.spec || spec;
  if (!E.parent) {
    const R = makeRng(hashStr('settle' + (P.id || P.seed)));
    const old = clamp((P.age - 0.3) / 0.5) * 0.7 + Math.min(P.weather || 0, 1) * 0.3;
    const shedLike = P.kind !== 'cottage';
    let k = shedLike ? 0.006 + 0.014 * old : 0.002 + 0.005 * old;
    if (P.id === 'cottage-meadow') k *= 0.6;
    if (spec.group) k *= 0.5;
    const gapTo = (b, x, z) => {
      const c = Math.cos(b.rotY || 0),
        s = Math.sin(b.rotY || 0),
        dx = x - b.x,
        dz = z - b.z;
      return Math.hypot(
        Math.max(Math.abs(c * dx - s * dz) - b.w / 2, 0),
        Math.max(Math.abs(s * dx + c * dz) - b.d / 2, 0),
      );
    };
    const corners = (b) => {
      const c = Math.cos(b.rotY || 0),
        s = Math.sin(b.rotY || 0),
        o = [];
      for (const i of [-1, 0, 1])
        for (const j of [-1, 0, 1]) {
          const u = (i * b.w) / 2,
            v = (j * b.d) / 2;
          o.push([b.x + c * u + s * v, b.z - s * u + c * v]);
        }
      return o;
    };
    if (E.layout && E.layout.buildings && spec.w) {
      const mine = corners(spec);
      if (
        E.layout.buildings.some(
          (q) =>
            q.id !== spec.id &&
            q.w &&
            !(spec.group && q.group === spec.group) &&
            Math.hypot(q.x - spec.x, q.z - spec.z) < 20 &&
            (mine.some((p) => gapTo(q, p[0], p[1]) < 1.2) || corners(q).some((p) => gapTo(spec, p[0], p[1]) < 1.2)),
        )
      )
        k *= 0.25;
    }
    const a = R() * Math.PI * 2,
      b = R() * Math.PI * 2;
    P.dtSettle = {
      x: rb.x || 0,
      z: rb.z || 0,
      y: rb.y,
      lx: Math.cos(a) * k,
      lz: Math.sin(a) * k,
      dx: Math.cos(b),
      dz: Math.sin(b),
      drop: k * 0.6,
    };
  } else P.dtSettle = E.parent.dtSettle;
}

export function houseBegin(g, H) {
  const P = H.P,
    R = makeRng(P.seed * 29 + 3),
    r = Array.from({ length: 16 }, () => R());
  const cottage = P.kind === 'cottage',
    quiet = QUIET.has(P.id),
    fitted = !!P.ops;
  const ornate = cottage && !quiet && P.trimMode === 'full';
  H.dt = {
    v0: g.nv,
    p0: g.panels.length,
    a0: g.anchors.length,
    open: cottage && !quiet && !P.wing && r[0] < 0.55,
    bead: ornate && r[1] < 0.6,
    tail: ornate && r[2] < 0.5,
    mould: ornate && r[3] < 0.6,
    apex: ornate && r[4] < 0.4,
    purlins: r[5] < 0.6,
    raft: cottage ? 0.8 : 0.9 + r[6] * 0.3,
    rafter: cottage ? (r[7] < 0.5 ? 1 : 2) : 0,
    lamp: !quiet && !P.wing && cottage && r[8] < 0.75,
    cable: !quiet && !P.wing && cottage && r[9] < 0.6,
    vent: !quiet && !fitted && r[10] < 0.45,
    roofVent: !quiet && cottage && !P.chim && !P.wing && r[11] < 0.5,
  };
  g.dtH = H;
}

const toHouse = (H, p) => {
  const m = H.m,
    x = p[0] - m[12],
    z = p[2] - m[14];
  return [x * m[0] + z * m[2], p[1] - m[13], x * m[8] + z * m[10]];
};

function wall(next, g, o) {
  const id = next(g, o),
    H = g.house,
    W = g.panels[id - 1];
  if (W && H && H.ground) {
    let s = 0;
    for (let i = 0; i < 5; i++) {
      const u = (W.w * (i + 0.5)) / 5,
        p = xf(g.m, [u, 0, 0.3]),
        q = toHouse(H, p);
      s += p[1] + (W.footAt ? W.footAt(u) : 0) - H.ground(q[0], q[2]);
    }
    const gable = W.topPts.length > 2;
    W.dt = { gnd: clamp(s / 5, 0, 2), k: gable ? 0 : H.tanP || 0.6, drop: 0 };
  }
  return id;
}

export function house(g, H) {
  const D = H.dt;
  if (!D) return;
  if (H.P.ladder && g.lod < 2 && H.chimneys.length && H.B) {
    const c = H.chimneys[0];
    if (D.ladderCut) roofLadder(g, c.roof, c.x + 0.7);
  }
  fittings(g, H, D);
  if (D.unhook) D.unhook();
  for (let i = D.p0; i < g.panels.length; i++) {
    const W = g.panels[i];
    if (W.wall && W.dt && W.dt.k) W.dt.drop = -Math.min(0.15, (W.eave || 0.3) * W.dt.k * 0.5);
  }
  settle(g, H);
}

function settle(g, H) {
  const S = H.P.dtSettle,
    D = H.dt,
    amt = opt().settle ?? 1;
  if (!S || !amt || !H.ctx || !H.ctx.toWorld) return;
  const O = H.ctx.toWorld([0, 0, 0]),
    X = H.ctx.toWorld([1, 0, 0]);
  const c = X[0] - O[0],
    s = X[2] - O[2];
  const toL = (x, z) => [c * x + s * z, -s * x + c * z];
  const [lx, lz] = toL(S.lx * amt, S.lz * amt),
    [dx, dz] = toL(S.dx, S.dz),
    [ox, oz] = toL(S.x - O[0], S.z - O[2]);
  const y0 = (S.y ?? O[1]) - O[1] - 0.1,
    drop = S.drop * amt;
  const V = g.v;
  const mv = (x, y, z) => {
    const h = Math.max(y - y0, 0),
      f = smooth(-0.3, 0.6, y - y0);
    const d = ((x - ox) * dx + (z - oz) * dz) * drop * f;
    return [x + lx * h, y - d, z + lz * h];
  };
  for (let k = D.v0; k < g.nv; k++) {
    const o = k * VF,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2];
    const h = y > y0 ? y - y0 : 0;
    let f = (y - y0 + 0.3) / 0.9;
    f = f < 0 ? 0 : f > 1 ? 1 : f * f * (3 - 2 * f);
    V[o] = x + lx * h;
    V[o + 2] = z + lz * h;
    V[o + 1] = y - ((x - ox) * dx + (z - oz) * dz) * drop * f;
  }
  for (let i = D.p0; i < g.panels.length; i++) {
    const P = g.panels[i],
      a = mv(...P.o);
    const dir = (d, L) => {
      const b = mv(P.o[0] + d[0] * L, P.o[1] + d[1] * L, P.o[2] + d[2] * L),
        e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        l = Math.hypot(...e) || 1;
      return e.map((v) => v / l);
    };
    const U = dir(P.U, Math.max(P.w || 1, 0.5)),
      W = dir(P.V, Math.max(P.h || 1, 0.5));
    P.o = a;
    P.U = U;
    P.V = W;
  }
  for (let i = D.a0; i < g.anchors.length; i++) g.anchors[i].p = mv(...g.anchors[i].p);
}

function chim(next, g, x, z, y0, y1, o = {}) {
  const H = g.house;
  chimney(next, g, x, z, y0, y1, o);
  if (H && H.dt && H.P.ladder && g.lod < 2 && H.B && o.roofY === H.B.roof.yAt && !H.chimneys.length) {
    const own = Object.prototype.hasOwnProperty.call(g, 'bx'),
      base = g.bx;
    const unhook = (H.dt.unhook = () => {
      if (own) g.bx = base;
      else delete g.bx;
      H.dt.unhook = null;
    });
    g.bx = function (...a) {
      if (this.mat === 5 && this.col[0] === 0.04 && this.col[1] === 0.04 && this.m !== H.m) {
        H.dt.ladderCut = true;
        return;
      }
      unhook();
      return base.apply(this, a);
    };
  }
}

export const around = {
  wall,
  opening,
  glazing: tagGlazing,
  eave,
  gutter,
  shedRoof: shed,
  footing,
  foundation,
  chimney: chim,
  steps,
  railing,
};
