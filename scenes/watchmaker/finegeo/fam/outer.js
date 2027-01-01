import { clamp, mm, I0, inv, xp, G, has } from './outer/lib.js';
import { latheH, knurlH } from './outer/turned.js';
import { H } from './outer/parts.js';
import { LEGACY, adopt } from './outer/legacy.js';
import { EDITS } from './outer/legacyrec.js';
import { CLUTTER, shadeRail, settle, mend } from './outer/clutter.js';

const GROUPS = /^((tools|toolsL|under|bench)\|triumphSolid|(tools|toolsL)\|(solid|dbl)|litter\|.*)$/;
const ORDER = ['tools|t', 'toolsL|t', 'tools|', 'toolsL|', 'litter|', 'under|', 'bench|'];
const rank = (k) => ORDER.findIndex((q) => k.startsWith(q));
const moved = (globalThis.__outerMoved = []);

function spend(p) {
  const px = isFinite(p.px) ? p.px : 1.6;
  return clamp(0.62 / Math.max(px, 0.5), 0.6, 1.2);
}

let holesBy = new Map(),
  railM = null;
const rootOf = (c) => {
  let r = c;
  while (r.up) r = r.up;
  return r;
};

function setup(O) {
  const p = O.piece;
  if (O.__p !== p) {
    O.__p = p;
    O.__l = -1;
    const pl = p.place;
    let W = pl ? pl.M.slice() : I0;
    if (pl && pl.dy) W[7] += pl.dy;
    O.plain = !/triumphSolid$/.test(p.key);
    O.dressed = p.c.fn.startsWith('L.') || p.c.fn === 'f.mesh';
    O.rail = !!(O.plain && railM && has(p.c, /^c\.toolRail$/));
    O.W = W;
    const list = holesBy.get(rootOf(p.c)) || [];
    O.holes = list.map((h) => ({ c: h.c, p: xp(W, ...h.p), r: h.r, done: false, by: null }));
  }
  if (O.__l !== O.level) {
    O.__l = O.level;
    O.skip = new Set();
    O.__st = null;
  }
  O.q = spend(p);
  O.lo = O.level > 0;
  O.hero = false;
  O.g = 0;
  if (!O.lit) {
    O.lit = (g, f) => f();
    O.seg = (r, lo = 8, hi = 64) => {
      const e = (O.lo ? 0.18 : 0.06) / O.q,
        R = Math.max(r * O.scale, 0.05);
      if (O.lo) {
        lo = Math.min(lo, 8);
        hi = Math.max(lo, Math.round(hi * 0.5));
      }
      return clamp(Math.ceil(Math.PI / Math.acos(clamp(1 - e / R, -1, 0.99999)) / 4) * 4, lo, hi);
    };
    O.sub = (k) => {
      const st = O.__st;
      ground(O, st.n);
      O.walk(k);
      st.n = O.b.n;
    };
    O.use = (k) => {
      O.M = mm(O.W, k.M);
      O.s = k.st;
      O.skip.add(k);
      return k;
    };
    O.hidden = (x, z) => {
      const M = O.M,
        y = M[4] * x + M[6] * z,
        l = Math.hypot(M[0] * x + M[2] * z, y, M[8] * x + M[10] * z) || 1;
      return y / l < -0.6;
    };
    O.last = (c) => {
      const t = O.trisOf(c);
      return O.stateAt(O.src.I[t[t.length - 1]], c.st);
    };
    O.holesOn = (y, test, tol = 0.3) => {
      if (!O.holes.length) return [];
      const I = inv(O.M),
        s = O.scale,
        out = [];
      for (const h of O.holes) {
        if (h.by && h.by !== O.c) continue;
        const q = xp(I, h.p[0], h.p[1], h.p[2]);
        if (Math.abs(q[1] - y) > tol || !test(q[0], q[2], h.r / s)) continue;
        out.push({
          x: q[0],
          z: q[2],
          r: h.r / s,
          ref: {
            set done(v) {
              if (v) {
                h.done = true;
                h.by = O.c;
              }
            },
          },
        });
      }
      return out;
    };
  }
}

function ground(O, n0) {
  if (O.rail) {
    shadeRail(O, n0, [railM[3], railM[7], railM[11]]);
    return;
  }
  if (O.dressed) return;
  const pl = O.piece.place;
  if (!pl || pl.ground === null || pl.ground === undefined) return;
  const { P, C } = O.b,
    g = pl.ground,
    k = 1 / pl.reach;
  for (let i = n0; i < O.b.n; i++) {
    const h = (P[i * 3 + 1] - g) * k;
    if (h < 1) C[i * 4 + 3] *= 0.5 + 0.5 * Math.sqrt(Math.max(h, 0));
  }
}

function speck(O, c) {
  const i = O.first(c),
    b = O.src,
    M = O.M;
  O.M = I0;
  const x = b.P[i * 3],
    y = b.P[i * 3 + 1] - 0.5,
    z = b.P[i * 3 + 2];
  O.b.tri(O.v(x, y, z, 0, 1, 0), O.v(x + 0.01, y, z, 0, 1, 0), O.v(x, y, z + 0.01, 0, 1, 0));
  O.M = M;
  O.dev(0.5);
}
const wrap =
  (f, alt) =>
  (O, c, ...a) => {
    setup(O);
    if (alt !== undefined) {
      const g = O.plain ? alt : f;
      if (!g) return false;
      return run(g, O, c, a);
    }
    return run(f, O, c, a);
  };
const run = (f, O, c, a) => {
  if (O.skip.has(c)) {
    speck(O, c);
    return;
  }
  const st = { n: O.b.n, m: O.b.m },
    outer = O.__st;
  O.__st = st;
  let r = false;
  try {
    r = f(O, c, ...a);
  } finally {
    if (r !== false) {
      if (O.plain && !O.dressed && !c.kids && c.st.id !== 10) settle(O, c, st.n, st.m);
      ground(O, st.n);
    }
    O.__st = outer;
  }
  if (r === 'skip') {
    speck(O, c);
    return;
  }
  if (r !== false) {
    const px = isFinite(O.piece.px) ? O.piece.px : 1.5;
    O.err = Math.max(O.err * 1.5, px * 1.3);
    O.stepErr = clamp(O.stepErr * GAIN, px * 0.3, px * 0.72);
  }
  return r;
};
const GAIN = 1.6;

const handlers = {
  lathe: wrap(latheH),
  knurl: wrap(knurlH),
  hole: (O, c) => {
    setup(O);
    const h = O.holes.find((q) => q.c === c);
    if (h && h.done) {
      speck(O, c);
      return;
    }
    return false;
  },
};
for (const k of new Set([...Object.keys(H), ...Object.keys(CLUTTER)]))
  handlers[k] = wrap(H[k] || null, CLUTTER[k] || null);
for (const k in LEGACY) handlers[k] = wrap(LEGACY[k]);

const PROPS = ['gear', 'ring', 'cardBox', 'bottle', 'tin', 'pliers', 'hammer', 'spool', 'label', 'printQuad'];
const sharedTap =
  '\n;{ const __o = (n, f, now) => { if (/__fgTap/.test(String(f))) return f; const w = function (K, ...a) { const R = globalThis.__fgTap; if (!R || !K || !K.bufs || now() !== w) return f.call(this, K, ...a); const c = R.open(n, K, a); let o; try { o = f.call(this, K, ...a); } finally { R.close(c, K, o); } return o; }; return w; };\n' +
  PROPS.map((n) => `${n} = __o("p.${n}", ${n}, () => ${n});`).join(' ') +
  ' }\n';

export default {
  name: 'outer',
  groups: GROUPS,
  taps: {
    '/vact/triumph/soft/pieces.js': { prefix: 'f.', skip: ['piece'] },
    '/vact/triumph/soft/soft.js': { prefix: 'f.', names: ['cord', 'strap', 'mesh'] },
    '/forge/set/clutter.js': { prefix: 'c.', skip: ['roomClutter', 'benchClutter'] },
    '/vact/triumph/gen.js': { prefix: 'g.', names: ['top', 'under'] },
  },
  edits: {
    ...EDITS,
    '/forge/set/props.js': [[/$/, sharedTap]],
    '/forge/set/clutter.js': [
      [
        'shadeRack(cap);\n    C.place(cap, T(front.rect[2] + RACK.x, RACK.y, RM.z0 + 30));',
        'shadeRack(cap); globalThis.__outerRail = Array.from(T(front.rect[2] + RACK.x, RACK.y, RM.z0 + 30));\nC.place(cap, T(front.rect[2] + RACK.x, RACK.y, RM.z0 + 30));',
      ],
    ],
    '/vact/triumph/soft/soft.js': [
      [
        'function rewrite(h, M) {',
        'function rewrite(h, M) { if (globalThis.__outerMoved) globalThis.__outerMoved.push([h, Array.from(M)]);',
      ],
    ],
  },
  needs: ['vact/triumph/atlas.js'],
  tol: (p) => {
    const t = clamp((isFinite(p.px) ? p.px : 1.5) * 0.12, 0.05, 0.16);
    return [t, t * 2.2];
  },
  accept: (p) =>
    !(p.key.startsWith('under') && p.center[1] < -650 && !isFinite(p.px)) &&
    !(p.key.startsWith('litter') && !isFinite(p.px)),
  cluster: { tris: 8000, size: 300 },
  budget: 2.1e6,
  order: (a, b) => rank(a) - rank(b),
  prepare(ctx) {
    G.earcut = ctx.geo.earcut;
    G.AT = ctx.mods['vact/triumph/atlas.js'].AT;
    adopt(ctx, GROUPS);
    railM = globalThis.__outerRail || null;
    if (railM) for (const c of ctx.calls) if (c.fn === 'c.toolRail' || has(c, /^c\.toolRail$/)) c.M = mm(railM, c.M);
    holesBy = new Map();
    for (const c of ctx.calls)
      if (c.fn === 'hole' && c.spans) {
        const [x, y, z, r] = c.a,
          root = rootOf(c);
        let l = holesBy.get(root);
        if (!l) holesBy.set(root, (l = []));
        l.push({ c, p: xp(c.M, x, y, z), r: r * Math.hypot(c.M[0], c.M[4], c.M[8]) });
      }
    for (const [key, b] of ctx.K.bufs) {
      if (!GROUPS.test(key)) continue;
      const q = ctx.rec.info.get(b);
      if (!q) continue;
      mend(ctx, b, q);
      for (const [h, M] of moved)
        for (const [bb, o] of h.spans)
          if (bb === b) {
            const pl = q.places.find((p) => p.n0 === o);
            if (pl) {
              pl.M = M.slice();
              for (let i = pl.n0; i < pl.n1; i++) q.Y[i] = b.P[i * 3 + 1];
            }
          }
      q.C.set(b.C.subarray(0, Math.min(b.n * 4, q.C.length)));
    }
  },
  handlers,
};
