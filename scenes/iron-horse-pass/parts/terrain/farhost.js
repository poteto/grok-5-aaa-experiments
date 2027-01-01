//
//
//
//
import { heightFrom } from '../../core/util.js';
import * as V from '../../world/geo/vast.js';
import * as SH from '../../vista/stage.js';
import { SUN_DIR } from '../../world/sun.js';
import * as D from './dress/plan.js';
import { coverReader, dressed } from './dress/cover.js';
import * as MOD from './farcliff/index.js';
import { a9Setup, a9Load } from './alps9-lead.js';

export const FAR = { r0: 500, r1: 600, falls: 10, fallsR: 500, walls: 15, camClear: 15, ease: 30, treeMax: 12 };
const M = MOD.build ? MOD : MOD.default || {};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const f1 = (v) => (+v).toFixed(2),
  f4 = (v) => (+v).toFixed(4);
const prm = (ctx, k, d) => {
  const v = +(ctx?.param?.(k, d) ?? d);
  return Number.isFinite(v) ? v : d;
};
let S = null;

//
const TZ0 = -4700,
  TDZ = 100,
  TN = 69;
const TAB = Array.from({ length: TN }, (_, i) => {
  const z = TZ0 + i * TDZ,
    hw = V.axis(z, 3),
    cs = 1 / Math.hypot(1, (V.axis(z + 40, 1) - V.axis(z - 40, 1)) / 80);
  return [V.axis(z, 1), hw + Math.max(160, V.axis(z, 4) * 0.9), hw + Math.max(160, V.axis(z, 5) * 0.9), cs].map(
    (v) => +v.toFixed(4),
  );
});
export function claimAt(x, z) {
  const r = Math.hypot(x, z),
    near = 1 - sm(1300, 1800, r);
  if (near >= 1) return 1;
  const q = clamp((z - TZ0) / TDZ, 0, TN - 1.01),
    i = q | 0,
    t = q - i,
    A = TAB[i],
    B = TAB[i + 1],
    g = (k) => A[k] + (B[k] - A[k]) * t;
  const dx = x - g(0),
    d = Math.abs(dx) * g(3) - (dx < 0 ? g(1) : g(2));
  return Math.max(near, (1 - sm(0, 500, d)) * sm(-4600, -3800, z) * (1 - sm(1200, 2000, z)));
}
export const zoneAt = (x, z) => {
  const r = Math.hypot(x, z);
  return r <= FAR.r0 ? 0 : sm(FAR.r0, FAR.r1, r) * claimAt(x, z);
};
const ZONE_WGSL = `
const FH_TAB = array<vec4f, ${TN}>(${TAB.map((r) => `vec4f(${r.map(f4).join(',')})`).join(',')});
// 0..1 share of the far cliffs at a world xz
fn farZone(xz: vec2f) -> f32 {
  let r = length(xz); if (r <= ${f1(FAR.r0)}) { return 0.0; }
  let k = smoothstep(${f1(FAR.r0)}, ${f1(FAR.r1)}, r);
  let near = 1.0 - smoothstep(1300.0, 1800.0, r); if (near >= 1.0) { return k; }
  let q = clamp((xz.y - ${f1(TZ0)}) / ${f1(TDZ)}, 0.0, ${f1(TN - 1.01)}); let i = i32(q);
  let T = mix(FH_TAB[i], FH_TAB[i + 1], q - f32(i));
  let dx = xz.x - T.x; let d = abs(dx) * T.w - select(T.z, T.y, dx < 0.0);
  let tr = (1.0 - smoothstep(0.0, 500.0, d)) * smoothstep(-4600.0, -3800.0, xz.y) * (1.0 - smoothstep(1200.0, 2000.0, xz.y));
  return k * max(near, tr);
}
`;

//
function traceFall(c, H) {
  const dl = Math.hypot(c.dir[0], c.dir[1]) || 1,
    d = [c.dir[0] / dl, c.dir[1] / dl],
    side = [-d[1], d[0]];
  let lip = c.lip.slice(),
    drop = c.drop;
  const at = (s, x) => [lip[0] + d[0] * s + side[0] * x, lip[2] + d[1] * s + side[1] * x];
  const G = (s, x = 0) => {
    const p = at(s, x);
    return H(p[0], p[1]);
  };
  let s0 = -40;
  if (G(s0) > c.lip[1] - 15 && G(60) < c.lip[1] - drop * 0.5) {
    while (s0 < 40 && G(s0 + 4) - G(s0) > -5) s0 += 1;
    if (s0 < 40 && Math.abs(G(s0) - c.lip[1]) < 20) {
      const p = at(s0, 0);
      lip = [p[0], G(s0) + 0.5, p[1]];
    }
  }
  const y0 = lip[1];
  let g = y0 - drop,
    sg = drop * 0.2;
  for (let q = 10; q <= drop * 0.6; q += 3) {
    const h = G(q);
    if (y0 - h > drop * 0.7 && h - G(q + 12) < 5) {
      g = Math.min(h, G(q + 8)) - 1;
      sg = q + 8;
      break;
    }
  }
  drop = clamp(y0 - g, drop * 0.7, drop);
  const lim = Math.max(sg + 6, drop * 0.2);
  let run = 13.5 * 0.9;
  while (run < lim && Math.max(G(run), G(run, 6) - 4, G(run, -6) - 4) > y0 - drop - 4) run += 1;
  const NC = 128,
    C0 = -720,
    CS = 8,
    C = Array.from({ length: NC }, (_, i) => ({ s: C0 + i * CS, x: 0, w: 0 }));
  const i0 = C.findIndex((q) => q.s >= 0);
  const follow = (from, step, up) => {
    let x = 0,
      top = G(C[from].s),
      end = from,
      alive = 1;
    for (let i = from; i >= 0 && i < NC; i += step) {
      const q = C[i],
        far = Math.abs(q.s - C[from].s);
      let bx = x,
        bs = 1e9;
      const bed = (s, o) => G(s, o) + 0.35 * (G(s, o - 14) + G(s, o + 14));
      for (let k = -10; k <= 10; k += 2) {
        const v = bed(q.s, x + k) + 0.5 * bed(q.s + step * 24, x + k * 2) + Math.abs(k) * 0.3 + Math.abs(x + k) * 0.01;
        if (v < bs) {
          bs = v;
          bx = x + k;
        }
      }
      x = clamp(bx, -220, 220) * sm(0, 40, far);
      q.x = x;
      const y = G(q.s, x);
      if (up ? y < top - 8 : y > top + 8) alive = 0;
      top = up ? Math.max(top, y) : Math.min(top, y);
      if (alive) end = i;
    }
    return C[end].s;
  };
  const head = follow(i0 - 1, -1, true),
    tail = follow(Math.min(NC - 1, i0 + Math.ceil(run / CS)), 1, false);
  for (let it = 0; it < 5; it++) for (let i = 1; i < NC - 1; i++) C[i].x = (C[i - 1].x + 2 * C[i].x + C[i + 1].x) / 4;
  const reach = Math.min(700, -head),
    out = Math.min(260, tail - run);
  for (const q of C) q.w = q.s <= CS ? (q.s > -reach ? 1 : 0) : q.s > run && q.s - run < out ? 1 : 0;
  const sc = (c.halfWidth || 10) / 10,
    E = FAR.ease;
  // 1 inside the strip, easing to 0 over FAR.ease metres outside it
  const keep = (x, z) => {
    const px = x - lip[0],
      pz = z - lip[2],
      s = px * d[0] + pz * d[1],
      o = px * side[0] + pz * side[1];
    if (s < -reach - E || s > run + Math.max(out, 40) + E || Math.abs(o) > 300) return 0;
    //
    const w = (15 + 11 * sm(0, run, s)) * sc;
    let k = 1 - sm(0, E, Math.hypot(Math.max(Math.abs(o) - w, 0), Math.max(-40 - s, s - run - 40, 0)));
    if (k >= 1) return 1;
    const q = clamp((s - C0) / CS, 0, NC - 1.01),
      i = q | 0,
      a = C[i],
      b = C[i + 1];
    if (a.w || b.w) {
      const cx = a.x + (b.x - a.x) * (q - i);
      k = Math.max(k, (1 - sm(0, E, Math.max(Math.abs(o - cx) - 16, 0))) * (a.w + (b.w - a.w) * (q - i)));
    }
    return k;
  };
  const ft = at(run, 0);
  return {
    name: c.name,
    lip,
    foot: [ft[0], y0 - drop, ft[1]],
    dir: d,
    side,
    drop,
    run,
    keep,
    course: C.filter((q) => q.w).map((q) => {
      const p = at(q.s, q.x);
      return [p[0], G(q.s, q.x), p[1]];
    }),
    frame: (x, z) => {
      const px = x - lip[0],
        pz = z - lip[2];
      return [px * d[0] + pz * d[1], px * side[0] + pz * side[1]];
    },
  };
}

//
function sweep(h, n, cell) {
  const sd = SUN_DIR,
    ax = Math.abs(sd[0]) >= Math.abs(sd[2]);
  const a = ax ? sd[0] : sd[2],
    b = ax ? sd[2] : sd[0],
    dir = a > 0 ? 1 : -1,
    f = b / Math.abs(a),
    jb = f >= 0 ? 1 : -1,
    ff = Math.abs(f);
  const drop = (cell * Math.hypot(1, f) * sd[1]) / Math.hypot(sd[0], sd[2]);
  const O = new Float32Array(n * n),
    si = ax ? 1 : n,
    sj = ax ? n : 1;
  for (let q = 0; q < n; q++) {
    const i = dir > 0 ? n - 1 - q : q,
      ni = i + dir;
    for (let j = 0; j < n; j++) {
      const k = i * si + j * sj,
        j2 = j + jb;
      if (q === 0 || j2 < 0 || j2 >= n) O[k] = -1e4;
      else {
        const k0 = ni * si + j * sj,
          k1 = k0 + jb * sj,
          s0 = Math.max(O[k0], h[k0]),
          s1 = Math.max(O[k1], h[k1]);
        O[k] = s0 + (s1 - s0) * ff - drop;
      }
    }
  }
  return O;
}
function relight(g, H0) {
  if (!g.geo || !g.clearRange) return;
  const n = g.n,
    c = (2 * g.half) / n,
    cr = g.clearRange,
    A = sweep(H0, n, c),
    B = sweep(g.heights, n, c),
    geo = g.geo.slice();
  for (let k = 0; k < n * n; k++) {
    const d = g.heights[k] - B[k] - (H0[k] - A[k]);
    if (Math.abs(d) < 0.05) continue;
    const old = (geo[k * 4 + 2] / 255 - 0.5) * 2 * cr;
    //
    const v = Math.abs(old) > cr * 0.97 ? g.heights[k] - B[k] : old + d;
    geo[k * 4 + 2] = Math.round(clamp(0.5 + v / (2 * cr), 0, 1) * 255);
  }
  g.geo = geo;
}

const cells = (g, box, fn) => {
  const n = g.n,
    c = (2 * g.half) / n,
    [x0, z0, x1, z1] = box || [-g.half, -g.half, g.half, g.half];
  const i0 = Math.max(1, Math.floor((x0 + g.half) / c)),
    i1 = Math.min(n - 2, Math.ceil((x1 + g.half) / c));
  const j0 = Math.max(1, Math.floor((z0 + g.half) / c)),
    j1 = Math.min(n - 2, Math.ceil((z1 + g.half) / c));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) fn(-g.half + (i + 0.5) * c, -g.half + (j + 0.5) * c, j * n + i, c);
};
const ALL = [-4000, -4700, 3000, 2100];

export function start(ctx) {
  S = null;
  if (!M.build || !prm(ctx, 'farcliff', 1)) return;
  const pre = Promise.resolve().then(() => M.preload?.(ctx));
  pre.catch(() => {});
  S = { pre, r: null, stats: {} };
  S.a9job = a9Load(ctx);
}

//
export async function begin(ctx, land, r) {
  if (!S) return ctx;
  const T = ctx.terrain;
  if (!dressed(ctx, T) || !T.valley) {
    S = null;
    return ctx;
  }
  const t0 = performance.now(),
    st = S;
  try {
    await build(ctx, land, r, st);
  } catch (e) {
    console.error('farcliff failed: ' + (e?.stack || String(e)).replace(/\s*\n\s*/g, ' | '));
    for (const u of st.undo || []) u();
    S = null;
    return ctx;
  }
  st.stats.ms = Math.round(performance.now() - t0);
  T.farStats = st.stats;
  console.log('farcliff: ' + JSON.stringify(st.stats));
  st.a9 = await a9Setup(ctx, st.a9job);
  if (ctx.baking || !ctx.device || !(st.r.shade?.wgsl || st.r.landCode || st.a9)) return ctx;
  const add = (desc) =>
    desc?.label === 'land' && desc.code
      ? ctx.addDrawable({ ...desc, code: landCode(desc.code, st) })
      : ctx.addDrawable(desc);
  return new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) });
}

async function build(ctx, land, r, st) {
  const T = ctx.terrain,
    L = ctx.layout,
    grids = land.grids;
  const orig = grids.map((g, i) => (i ? { ...g, heights: g.heights.slice() } : g));
  st.undo = grids.map((g, i) => () => {
    if (i) {
      g.heights.set(orig[i].heights);
      g.geo = orig[i].geo;
      g.vcover = orig[i].vcover;
    }
  });
  const H0 = (x, z) => heightFrom(orig, x, z),
    H1 = (x, z) => heightFrom(grids, x, z);
  const falls = (V.CUES?.falls || []).filter((c) => c.lip && c.dir).map((c) => traceFall(c, H0));
  const fallKeep = (x, z) => {
    let k = 0;
    for (const f of falls) k = Math.max(k, f.keep(x, z));
    return k;
  };
  const cams = (SH.FILM_SHOTS || []).flatMap((s, i) =>
    (s.keys || []).map((k) => ({
      shot: i + 1,
      t: k[0],
      p: [k[1], k[2], k[3]],
      q: [k[4], k[5], k[6]],
      fov: s.fov > 3.2 ? s.fov : (s.fov * 180) / Math.PI,
    })),
  );
  const near = cams.filter((c) => Math.hypot(c.p[0], c.p[2]) > FAR.r0 - 100);
  const track = [];
  for (let s = L.TRACK_S_MIN ?? -700; s <= (L.TRACK_S_MAX ?? 300); s += 10) {
    const p = L.trackPos(s);
    if (Math.hypot(p[0], p[2]) > FAR.r0 - 80) track.push(p);
  }
  const ham = V.CUES?.hamlet;
  //
  const free = (x, z) => {
    let k = zoneAt(x, z);
    if (k <= 0) return 0;
    k *= 1 - fallKeep(x, z);
    if (k <= 0) return 0;
    if (D.riverK(z) > 0.1) k *= sm(8, 50, D.waterEdge(x, z));
    if (ham) k *= sm(ham.r, ham.r + 50, Math.hypot(x - ham.x, z - ham.z));
    for (const p of track) {
      const dx = x - p[0],
        dz = z - p[2];
      if (Math.abs(dx) < 60 && Math.abs(dz) < 60) k *= sm(20, 60, Math.hypot(dx, dz));
    }
    for (const c of near) k *= sm(FAR.camClear + 10, FAR.camClear + 60, Math.hypot(x - c.p[0], z - c.p[2]));
    return k;
  };
  const limit = (x, z) => {
    let l = FAR.walls;
    for (const f of falls)
      l = Math.min(
        l,
        FAR.falls + (FAR.walls - FAR.falls) * sm(FAR.fallsR - 100, FAR.fallsR, Math.hypot(x - f.lip[0], z - f.lip[2])),
      );
    return l;
  };
  const slope = (x, z, e = 6) => Math.hypot(H0(x + e, z) - H0(x - e, z), H0(x, z + e) - H0(x, z - e)) / (2 * e);
  //
  const room = (x, z) => {
    const k = free(x, z);
    return k > 0 ? k * limit(x, z) : 0;
  };
  const roomY = (x, z) => {
    const m = room(x, z);
    return m > 0 ? m * Math.min(2.5, Math.hypot(1, slope(x, z))) : 0;
  };
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    sx = SUN_DIR[0] / hl,
    sz = SUN_DIR[2] / hl,
    rise = SUN_DIR[1] / hl;
  const sunAt = (x, y, z, soft = 0.02) => {
    let m = 1e9;
    for (let d = 6; d < 5000; d *= 1.18) {
      const c = (y + rise * d - H1(x + sx * d, z + sz * d)) / d;
      if (c < m) m = c;
      if (m < -soft) return 0;
    }
    return sm(-soft, soft, m);
  };
  const moved = new Set();
  const C0 = coverReader(orig);
  let C1 = coverReader(grids);
  const api = {
    FAR,
    valley: T.valley,
    plan: D,
    falls,
    cams,
    sun: SUN_DIR,
    sunAt,
    clay: !!(prm(ctx, 'farclay', 0) || prm(ctx, 'alpclay', 0)),
    grids: orig, //
    groundAt: H0, //
    liveAt: H1, //
    cover: (x, z) => C1.at(x, z),
    cover0: (x, z) => C0.at(x, z),
    zone: zoneAt,
    claim: claimAt,
    fallKeep,
    free,
    room,
    roomY,
    slope,
    box: ALL.slice(),
    //
    reshape(fn, box = ALL) {
      let n = 0,
        cut = 0;
      grids.forEach((g, gi) => {
        if (!gi) return;
        const A = orig[gi].heights;
        let hit = false;
        cells(g, box, (x, z, k, c) => {
          if (x * x + z * z <= FAR.r0 * FAR.r0) return;
          const h = A[k],
            v = fn(x, z, h, c);
          if (v == null || !Number.isFinite(v) || v === h) return;
          const f = free(x, z);
          if (f <= 0) return;
          const m = limit(x, z) * Math.min(2.5, Math.hypot(1, slope(x, z)));
          let d = v - h;
          if (Math.abs(d) > m) {
            d = clamp(d, -m, m);
            cut++;
          }
          g.heights[k] = h + d * f;
          n++;
          hit = true;
        });
        if (hit) moved.add(gi);
      });
      st.stats.moved = (st.stats.moved || 0) + n;
      st.stats.clamped = (st.stats.clamped || 0) + cut;
      return n;
    },
    //
    paint(fn, box = ALL) {
      let n = 0;
      grids.forEach((g, gi) => {
        if (!gi || !g.vcover) return;
        const P = { ...g.vcover, A: g.vcover.A.slice(), C: g.vcover.C.slice() },
          o = {};
        const put = (A, k, v, w) => {
          if (v == null || !Number.isFinite(v)) return;
          A[k] = Math.round(A[k] + (clamp(v, 0, 1) * 255 - A[k]) * w);
        };
        cells(P, box, (x, z, k) => {
          const w = zoneAt(x, z);
          if (w <= 0) return;
          const q = k * 4;
          o.rock = P.A[q] / 255;
          o.scree = P.A[q + 1] / 255;
          o.forest = P.A[q + 3] / 255;
          o.cav = P.C[q + 2] / 127.5 - 1;
          const v = fn(x, z, o);
          if (!v) return;
          n++;
          put(P.A, q, v.rock, w);
          put(P.A, q + 1, v.scree, w);
          put(P.A, q + 3, v.forest, w);
          if (v.cav != null) put(P.C, q + 2, v.cav * 0.5 + 0.5, w);
        });
        g.vcover = P;
      });
      C1 = coverReader(grids);
      st.stats.painted = (st.stats.painted || 0) + n;
      return n;
    },
  };
  const R = (st.r = (await M.build(ctx, land, await st.pre, api)) || {});
  Object.assign(st.stats, R.stats || {});
  st.api = api;
  st.box = R.box || ALL;
  if (!ctx.baking) for (const gi of moved) relight(grids[gi], orig[gi].heights);
  //
  const inBox = (x, z) =>
    x > st.box[0] && z > st.box[1] && x < st.box[2] && z < st.box[3] && x * x + z * z > FAR.r0 * FAR.r0;
  const top = R.heightAt
    ? (x, z) => {
        if (!inBox(x, z)) return null;
        const v = R.heightAt(x, z);
        return v != null && Number.isFinite(v) ? v : null;
      }
    : () => null;
  const claim = R.claim ? (x, z) => (inBox(x, z) ? clamp(R.claim(x, z) || 0, 0, 1) * zoneAt(x, z) : 0) : () => 0;
  const any = moved.size > 0 || !!R.heightAt || !!R.claim;
  if (any) {
    const max = R.treeMax ?? FAR.treeMax,
      base = T.baseHeightAt || H0;
    T.farTopAt = (x, z) => {
      if (!inBox(x, z)) return null;
      const v = top(x, z);
      if (v != null) return v;
      const h = H1(x, z);
      return Math.abs(h - H0(x, z)) > 0.05 ? h : null;
    };
    T.farClaim = claim;
    // y for a tree, null to drop it, undefined where the far cliffs have no say
    T.farSeat = (t, y) => {
      const x = t.x,
        z = t.z;
      if (!inBox(x, z)) return undefined;
      const c = claim(x, z);
      if (c > 0) {
        const u = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        if (c >= 1 || u - Math.floor(u) < c) return null;
      }
      const v = T.farTopAt(x, z);
      if (v == null) return undefined;
      const b = base(x, z),
        g = H1(x, z),
        ref = Math.abs(y - b) <= Math.abs(y - g) ? b : g;
      if (Math.abs(v - H0(x, z)) > max) return null;
      return y + (v - ref);
    };
    if (R.heightAt) {
      const s0 = T.surfaceAt || T.heightAt;
      T.surfaceAt = (x, z) => top(x, z) ?? s0(x, z);
    }
  }
  if (ctx.baking && R.heightAt && !R.bakeInput)
    grids.forEach((g, gi) => {
      if (gi)
        cells(g, st.box, (x, z, k) => {
          const v = top(x, z);
          if (v != null) g.heights[k] = v;
        });
    });
  const hooks = {};
  for (const k of ['lateInit', 'update', 'prepare', 'post', 'resize', 'dispose', 'compareHide', 'bakeInput'])
    if (R[k]) hooks[k] = R[k].bind(R);
  T.farHooks = hooks;
  //
  const sh = R.shade?.wgsl ? { ...R.shade } : null,
    map = new Map();
  const binds = (sh?.bindings || [])
    .map((b, i) => {
      map.set(+b.binding, 40 + i);
      return { ...b, binding: 40 + i };
    })
    .concat(R.landBindings || []);
  const re = (s) =>
    s
      .replace(/(@group\(\s*1\s*\)\s*@binding\(\s*)(\d+)(\s*\))/g, (m, a, n, b) =>
        map.has(+n) ? a + map.get(+n) + b : m,
      )
      .replace(/(@binding\(\s*)(\d+)(\s*\)\s*@group\(\s*1\s*\))/g, (m, a, n, b) =>
        map.has(+n) ? a + map.get(+n) + b : m,
      );
  if (sh) sh.wgsl = re(sh.wgsl);
  st.shade = sh;
  st.binds = binds;
}

//
export function end(ctx, land, r) {
  end0(ctx, land, r);
  if (S?.a9 && r.shaderHook?.wgsl)
    r.shaderHook = { ...r.shaderHook, bindings: [...(r.shaderHook.bindings || []), ...S.a9.bindings] };
  else if (S) S.a9 = null;
}
function end0(ctx, land, r) {
  if (!S?.r || ctx.baking || !ctx.device) return;
  const h = r.shaderHook;
  if (!h?.wgsl || h.replaceDress) {
    if (S.shade) console.warn('farcliff: the land has no valley dressing here; far shading is off');
    S.shade = null;
    S.binds = S.r.landBindings || [];
    if (!S.binds.length) return;
  }
  if (!S.binds.length && !S.shade?.matFamilies) return;
  const cur = r.shaderHook || { wgsl: '// far cliffs' },
    fam = S.shade?.matFamilies;
  r.shaderHook = {
    ...cur,
    bindings: [...(cur.bindings || []), ...S.binds],
    ...(fam ? { matFamilies: [...new Set([].concat(cur.matFamilies || [], fam))] } : {}),
  };
}

//
export function land(ctx, L) {
  S?.a9?.trees?.(ctx);
  const R = S?.r;
  if (!R?.sink || ctx.baking) return L;
  const grids = L.grids.map((g, gi) => {
    if (!gi) return g;
    const H = g.heights.slice();
    let hit = false;
    cells(g, S.box, (x, z, k, c) => {
      if (x * x + z * z <= FAR.r0 * FAR.r0) return;
      const v = R.sink(x, z, c);
      if (v != null && v < H[k]) {
        H[k] = v;
        hit = true;
      }
    });
    return hit ? { ...g, heights: H, baseH: null } : g;
  });
  return { ...L, grids };
}

function landCode(code, st) {
  let s = code;
  if (st.shade) s = split(s, st.shade, st.stats);
  if (st.r.landCode) {
    if (!s.includes('fn farZone(')) s += ZONE_WGSL;
    s = st.r.landCode(s) || s;
  }
  if (st.a9) s = st.a9.patch(s);
  return s;
}

//
export function split(code, sh, stats = {}) {
  const a = code.indexOf('dgRough = -1.0;');
  let b = a < 0 ? -1 : code.indexOf('// ---- gravel', a);
  if (a >= 0 && b < 0) b = code.indexOf('if (grav > 0.01)', a);
  if (a < 0 || b < 0 || !code.includes('struct DgRockIn')) {
    console.warn('farcliff: ground shader changed, far shading is off');
    stats.shade = 'off';
    return code;
  }
  const a1 = a + 'dgRough = -1.0;'.length,
    body = code.slice(a1, b);
  const base = (body.match(/vec3f\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*\)/) || ['vec3f(0.115, 0.1138, 0.1127)'])[0];
  const under = (body.match(/let S = ((?:rockShade|dgFromSurf)\(I\));/) || [])[1] || 'dgRockDefault(I)';
  const has = (n) => new RegExp('fn\\s+' + n + '\\s*\\(').test(sh.wgsl);
  const W = sh.scree ? '(rock + scree)' : 'rock',
    scr = sh.scree ? 'scree / max(fhW, 1e-4)' : '0.0';
  const mid = `
  let fhW = ${W}; var fhK = 0.0;
  if (fhW > 0.01) { fhK = farZone(p.xz);${has('farWeight') ? ' if (fhK > 0.0) { fhK *= saturate(farWeight(p)); }' : ''} }
  let fhR = rock * (1.0 - fhK); let fhS = ${sh.scree ? 'scree * (1.0 - fhK)' : 'scree'};
  if (fhR + fhS > 0.01) {
    let rock = fhR; let scree = fhS;
${body}
  }
  if (fhK > 0.001) {
    let I = DgRockIn(p, N0, Nb, V, dx, dy, fw, ${base}, fhW, cav, occ, above, ${scr});
    let F = farShade(I); let e = fhW * fhK;
    alb += F.albedo * e; g += (N0 - normalize(F.n)) * e; ao += F.ao * e; vis += F.vis * e;
    dgRough = mix(select(0.95, dgRough, dgRough >= 0.0), F.rough, e);
  }
  `;
  let s = code.slice(0, a1) + mid + code.slice(b);
  if (has('farCover')) {
    const an = 'bare *= 1.0 - grav;';
    if (s.includes(an))
      s = s.replace(
        an,
        () =>
          `{ let fhZ = farZone(p.xz); if (fhZ > 0.0) { bare = mix(bare, saturate(farCover(p, N0, fw, bare)), fhZ); } }\n  ${an}`,
      );
    else console.warn('farcliff: ground shader changed, farCover is off');
  }
  stats.shade = under.startsWith('dgRockDefault') ? 'on' : 'on over ' + under;
  return (
    s +
    ZONE_WGSL +
    `// the rock shading the far cliffs replace here\nfn farUnder(I: DgRockIn) -> DgRockOut { return ${under}; }\n` +
    sh.wgsl +
    '\n'
  );
}
