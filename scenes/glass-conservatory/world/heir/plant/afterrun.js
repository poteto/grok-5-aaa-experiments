import { open, matcher, camera } from './lib.js';
import { region } from './region.js';
import { loadKits, kitFor, installKit } from './stock.js';
import { finishLate, remember } from './finish.js';
import { runsOf as runs, extract, concat, bakeXf, complete, about, clamp, hashStr, fract } from './util.js';
import { survey } from '../../anim/survey.js';
import { encode, classOf } from '../../focus/foliage/skin/occl-shade.js';
import { toVolumes, volD } from '../../physics/settle-mesh.js';
import { wells } from '../../focus/light/veil/index.js';
import { SIGHTLINES } from '../../plan/timeline.js';
import { STAGES } from '../../stage/index.js';
import * as Light from '../../plan/light.js';
import { AREAS, areaOf, draw, tally } from './afterview.js';
import { kth } from '../../../fast/cpu/kth.js';
import { anyIn } from '../../../fast/cpu/boxes.js';

const SUN = Light.SUN_DIR;
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const r3 = (v) => Math.round(v * 1000) / 1000;
const trisOf = (p) => ((p.geometry?.index?.length || 0) / 3) * (p.instances ? p.instances.length / 16 : 1);
const OURS = new Set(['beds', 'more', 'bloom']);
const UPRIGHT = new Set(['fern', 'maidenhair', 'broadleaf', 'shrub', 'flower']);

function capsule(a, b, r0, r1 = r0) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    l2 = dx * dx + dy * dy + dz * dz || 1e-9,
    R = Math.max(r0, r1);
  return {
    box: [
      Math.min(a[0], b[0]) - R,
      Math.min(a[1], b[1]) - R,
      Math.min(a[2], b[2]) - R,
      Math.max(a[0], b[0]) + R,
      Math.max(a[1], b[1]) + R,
      Math.max(a[2], b[2]) + R,
    ],
    in(x, y, z) {
      const px = x - a[0],
        py = y - a[1],
        pz = z - a[2],
        t = clamp((px * dx + py * dy + pz * dz) / l2),
        u = px - dx * t,
        v = py - dy * t,
        w = pz - dz * t,
        r = r0 + (r1 - r0) * t;
      return u * u + v * v + w * w < r * r;
    },
  };
}
const up = (c, t) => [c[0] + SUN[0] * t, c[1] + SUN[1] * t, c[2] + SUN[2] * t];
const meets = (a, b) => a[0] <= b[3] && a[3] >= b[0] && a[1] <= b[4] && a[4] >= b[1] && a[2] <= b[5] && a[5] >= b[2];
const vol = (V) => ({ box: V.box, in: (x, y, z) => volD(V, x, y, z) < 0 });

async function perchCore(E, st, site) {
  const S = site.opts?.stage,
    O = S?.o || site.center,
    c = S?.c ?? 1,
    s = S?.s ?? 0,
    eye = site.eye || st.SHOT?.p0;
  const W = (q) => [O[0] + c * q[0] + s * q[2], O[1] + q[1], O[2] - s * q[0] + c * q[2]];
  let heads = [O],
    path = [];
  try {
    const C = (E.acts || []).find((a) => a?.data?.crt)?.data.crt;
    if (C) {
      const { POSE_N } = await import('../../focus/creature/kit/core.js'),
        T = C.perf.actors[0].track,
        step = Math.max(1, Math.round(C.perf.fps / 40));
      if (C.plant?.perches?.length) heads = C.plant.perches.map((p) => W(p.pos));
      for (let i = 0; i < C.perf.frames; i += step) {
        const q = W([T[i * POSE_N], T[i * POSE_N + 1], T[i * POSE_N + 2]]),
          l = path[path.length - 1];
        if (!l || Math.hypot(q[0] - l[0], q[1] - l[1], q[2] - l[2]) > 0.05) path.push(q);
      }
    }
  } catch {
    path = [];
  }
  const L = toVolumes(site.also || []).map(vol),
    M = [];
  for (const h of heads) {
    L.push(capsule(h, h, 0.16));
    M.push(capsule(h, h, 0.25));
    if (eye) L.push(capsule(eye, [h[0], h[1] + 0.03, h[2]], 0.08, 0.13));
  }
  for (const q of path) {
    L.push(capsule(q, q, 0.16));
    M.push(capsule(q, q, 0.32));
    if (eye) L.push(capsule(eye, q, 0.08, 0.1));
  }
  const top = [O[0], O[1] + 0.03, O[2]];
  L.push(capsule(up(top, 0.15), up(top, 6), 0.2));
  return (x, y, z) => (anyIn(L, x, y, z) ? 2 : anyIn(M, x, y, z) ? 1 : 0);
}

async function dropCore(E, st, site) {
  try {
    const M = await import('../more/site.js'),
      D = M.views('drop', st.SHOT),
      EV = M.eventSpace(E, [D.a, D.m, D.b]);
    return (x, y, z) => {
      if (!EV.near(x, z, 1.5) && y <= 1.2) return 0;
      const h = EV.hit(x, y, z);
      return h === 2 || h === 3 ? 2 : h ? 1 : 0;
    };
  } catch {}
  const c = site.center,
    L = [capsule(c, c, 0.4), ...toVolumes(site.also || []).map(vol), capsule(up(c, 0.1), up(c, 8), 0.4)];
  if (site.eye) L.push(capsule(site.eye, c, 0.15, 0.3));
  return (x, y, z) => (anyIn(L, x, y, z) ? 2 : 0);
}

async function guards(G, E) {
  const t = E.options?.tune || {};
  const W = t.veil === 0 ? [] : toVolumes(wells()).map(vol);
  for (const o of Light.THINNED || [])
    for (const [x, z, a, b] of o.gaps || []) {
      const low = o.low ?? 1.5,
        q = capsule([x, o.at[1], z], up([x, o.at[1], z], 10), Math.min(a, b) * 0.7);
      W.push({ box: q.box, in: (u, v, w) => v >= low && q.in(u, v, w) });
    }
  const S = (SIGHTLINES || []).filter((l) => l.from && l.to).map((l) => capsule(l.from, l.to, l.r));
  const core = [],
    soft = [];
  for (const ev of G.events) {
    const st = STAGES.find((q) => q.n === ev.id),
      site = st?.SITES?.find((q) => q.center && !q.hidden);
    if (site) core.push(ev.id === 'perch' ? await perchCore(E, st, site) : await dropCore(E, st, site));
    const [cx, , cz] = ev.c,
      r = ev.r;
    soft.push({
      box: [cx - r, -9, cz - r, cx + r, 30, cz + r],
      in: (x, y, z) => (x - cx) ** 2 + (z - cz) ** 2 < r * r,
    });
    for (const R of ev.sight) soft.push({ box: R.box, in: (x, y, z) => R.d(x, y, z) < 0 });
  }
  return { W, S, core, soft };
}

function tester(K, box, own) {
  const near = (L) => (box ? L.filter((q) => meets(q.box, box)) : L),
    W = near(K.W),
    S = near(K.S),
    V = near(K.soft);
  const memo = new Map();
  let lk = NaN,
    lr = '';
  return (x, y, z) => {
    const a = Math.floor(x * 25),
      b = Math.floor(y * 25),
      c = Math.floor(z * 25),
      k = ((a + 1024) * 1024 + (b + 256)) * 4096 + c + 2048;
    if (k === lk) return lr;
    let r = memo.get(k);
    if (r !== undefined) {
      lk = k;
      lr = r;
      return r;
    }
    x = (a + 0.5) / 25;
    y = (b + 0.5) / 25;
    z = (c + 0.5) / 25;
    r = '';
    for (const f of K.core) {
      const h = f(x, y, z);
      if (h === 2 || (h === 1 && !(own && own.tight(x, y, z)))) {
        r = 'event';
        break;
      }
    }
    if (!r) {
      r = anyIn(W, x, y, z) ? 'well' : anyIn(S, x, y, z) ? 'sight' : anyIn(V, x, y, z) ? 'event' : '';
      if (r && own && own(x, y, z)) r = '';
    }
    memo.set(k, r);
    lk = k;
    lr = r;
    return r;
  };
}

function ownerOf(p) {
  for (const t of p.tags || []) {
    if (t === 'beds') return 'beds';
    if (/^hrMore/i.test(t)) return 'more';
    if (/^hrbloom/i.test(t)) return 'bloom';
  }
  if (p.s.x) return p.s.x;
  if (p.added && /^kit:/.test(p.src || '')) return p.src.slice(4) || 'kit';
  return 'house';
}

function measure(g, i0, i1, root) {
  const P = g.position,
    I = g.index,
    Wd = g.wind,
    st = Math.max(1, Math.floor((i1 - i0) / 3000)),
    sway = !root && Wd;
  let lo = 1e9,
    x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let t = i0; t < i1; t++) {
    const v = I[t],
      o = v * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    if (sway) {
      const w = Wd[v * 4];
      if (w < lo) lo = w;
    }
  }
  const b = [x0, y0, z0, x1, y1, z1];
  let sx = 0,
    sy = 0,
    sz = 0,
    n = 0;
  if (sway) {
    const lim = lo + 0.002;
    for (let t = i0; t < i1; t++) {
      const v = I[t];
      if (Wd[v * 4] <= lim) {
        const o = v * 3;
        sx += P[o];
        sy += P[o + 1];
        sz += P[o + 2];
        n++;
      }
    }
  }
  const r = root
    ? [root[0], root[1], root[2]]
    : n
      ? [sx / n, b[1] > sy / n - 0.25 ? Math.min(sy / n, b[1] + 0.02) : sy / n, sz / n]
      : [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2];
  const nd = Math.max(0, Math.ceil((i1 - i0) / st)),
    d = new Float64Array(nd),
    pts = new Float32Array(nd * 3);
  let bad = false;
  for (let t = i0, k = 0; t < i1; t += st, k++) {
    const o = I[t] * 3,
      e = Math.hypot(P[o] - r[0], P[o + 2] - r[2]);
    d[k] = e;
    if (e !== e) bad = true;
    pts[k * 3] = P[o];
    pts[k * 3 + 1] = P[o + 1];
    pts[k * 3 + 2] = P[o + 2];
  }
  const far = bad
    ? Array.from(d).sort((a, c) => a - c)[Math.floor(nd * 0.92)]
    : nd
      ? kth(d, Math.floor(nd * 0.92))
      : undefined;
  return { root: r, box: b, height: Math.max(0.02, b[4] - r[1]), radius: Math.max(0.03, far || 0.1), pts };
}

function crowns(g) {
  const I = g.index,
    Wd = g.wind,
    out = [];
  if (!Wd) return [[0, I.length]];
  let a = 0;
  for (let t = 3; t <= I.length; t += 3)
    if (t === I.length || Wd[I[t] * 4 + 1] !== Wd[I[a] * 4 + 1]) {
      out.push([a, t]);
      a = t;
    }
  return out;
}

function gather(G, parts, E, canopyLayout) {
  const all = [],
    byId = new Map();
  const put = (e, x) => {
    if (byId.has(e.id)) e.id += 'b';
    e.root = e.root.map(r3);
    e.height = r3(e.height);
    e.radius = r3(e.radius);
    e.tris = Math.round(e.tris);
    e.box = e.box.map(r3);
    const q = { e, ...x, dead: false };
    all.push(q);
    byId.set(e.id, q);
    return q;
  };
  const evAt = (r) => G.events.find((v) => Math.hypot(r[0] - v.c[0], r[2] - v.c[2]) < v.r)?.id || null;
  for (const p of G.plants) {
    const s = p.s;
    if (p.dead || s.litter || !(p.tris > 0)) continue;
    const joined = s.patch && !s.led && E.hrMore && G.pass > 1,
      owner = joined ? 'more' : ownerOf(p),
      mine = OURS.has(owner);
    const e = {
      id: p.id,
      kind: p.kind,
      species: p.taxon || p.species || p.kind,
      owner,
      group: joined ? 'cover' : mine ? (p.tags[1] || p.tags[0]).replace(/^hrbloom-/, '') : '',
      root: p.root,
      height: p.height,
      radius: p.radius,
      tris: p.tris,
      box:
        s.lo && s.hi
          ? [...s.lo, ...s.hi]
          : [
              p.root[0] - p.radius,
              p.root[1],
              p.root[2] - p.radius,
              p.root[0] + p.radius,
              p.root[1] + p.height,
              p.root[2] + p.radius,
            ],
      locked: s.event ? 'event:' + s.event : null,
    };
    if (p.event) e.event = p.event;
    if (p.host) e.host = p.host.id;
    if (p.guests.length) e.guests = p.guests.map((g) => g.id);
    if (s.woodTris > 0 && s.leafTris > 0 && /^(tree|treefern|palm|climber)$/.test(p.kind))
      e.wood = Math.round(s.woodTris);
    if (s.pot) e.pot = true;
    if (s.stump) e.stump = true;
    if (s.patch) e.cover = true;
    put(e, { p });
  }
  const drifts = E.hrBloom?.H?.drifts || [],
    log = (E.hrMore?.specLog || []).filter((l) => /^\S+ \d+\/\d+ \d+/.test(l)).map((l) => l.split(' '));
  parts.forEach((part, pi) => {
    const g = part?.geometry,
      name = part?.name || '';
    if (!g?.index || g.index.length < 6 || part.instances) return;
    if (part.hrLily === 'new') {
      const m = measure(g, 0, g.index.length, null),
        b = m.box;
      put(
        {
          id: 'lily-pads',
          kind: 'lily',
          species: 'lily',
          owner: 'lily',
          group: 'pads',
          root: [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2],
          height: Math.max(0.02, b[4] - b[1]),
          radius: Math.max(b[3] - b[0], b[5] - b[2]) / 2,
          tris: g.index.length / 3,
          box: b,
          locked: null,
        },
        { pi, part, i0: 0, i1: g.index.length, pts: m.pts },
      );
      return;
    }
    const bloom = part.hrBloom || (/^hrbloom-/.test(name) ? name.slice(8) : null),
      more = /^hrMore-/.test(name) && part.hrPlantSkip && !part.meta?.soilA;
    if (!bloom && !more) return;
    const D = bloom && drifts.find((d) => d.id === bloom),
      spans = bloom
        ? part.hrBloomSpans?.length && part.hrBloomSpans.at(-1)[1] === g.index.length
          ? part.hrBloomSpans
          : [[0, g.index.length]]
        : crowns(g);
    const grp = bloom || name.slice(7);
    spans.forEach(([i0, i1, at], i) => {
      if (i1 - i0 < 3) return;
      const m = measure(g, i0, i1, at),
        named = more && /spec/.test(grp) && log.find((l) => !l.used && +l[2] === (i1 - i0) / 3);
      if (named) named.used = 1;
      const e = {
        id: bloom ? `bloom-${grp}-${i}` : `more-${grp}-${named ? named[0] : i}`,
        kind: bloom ? (D?.leafy ? 'broadleaf' : 'flower') : 'fern',
        species: bloom ? D?.sp || 'flower' : 'fern',
        owner: bloom ? 'bloom' : 'more',
        group: grp,
        root: m.root,
        height: m.height,
        radius: m.radius,
        tris: (i1 - i0) / 3,
        box: m.box,
        locked: null,
      };
      const ev = evAt(m.root);
      if (ev) e.event = ev;
      put(e, { pi, part, i0, i1, pts: m.pts });
    });
  });
  for (const rec of E.canopyRecs || []) {
    if (!rec?.sprays || !(rec.veil || rec.hrCanopy || rec.hrExtra)) continue;
    const trees = (canopyLayout || []).filter((q) => q?.type === 'tree' && q.at),
      bins = new Map(),
      sp = rec.hrCanopySpans || {};
    const bin = (id, kind, species, root) => {
      let b = bins.get(id);
      if (!b)
        bins.set(
          id,
          (b = { id, kind, species, root, box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], n: 0, pts: [], sprays: [] }),
        );
      return b;
    };
    const take = (R, which) => {
      const A = R.leaves,
        B = R.sprays;
      for (let k = 0; k < B.length / 16; k++) {
        const o = k * 16,
          f = B[o + 8],
          n = B[o + 9];
        if (!n || R.hidden?.[k]) continue;
        const x = (B[o] + B[o + 4]) / 2,
          z = (B[o + 2] + B[o + 6]) / 2,
          w = which(k);
        let b;
        if (w === 'trees' && trees.length) {
          let best = null,
            bd = 1e9;
          for (const T of trees) {
            let d = Math.hypot(x - T.at[0], z - T.at[1]);
            for (const l of T.lobes || []) d = Math.min(d, Math.hypot(x - l.at[0], z - l.at[2]));
            if (d < bd) {
              bd = d;
              best = T;
            }
          }
          b = bin('canopy-' + best.id, 'tree', best.sp || 'tree', best.trunk?.[0] || [best.at[0], 0, best.at[1]]);
        } else if (w === 'vines') b = bin('canopy-vines', 'climber', 'vine');
        else b = bin(z < -9.25 ? 'canopy-wing' : 'canopy-hall', 'canopy', 'canopy');
        b.sprays.push(R, k);
        for (let j = 0; j < n; j++) {
          const i = (f + j) * 16;
          if (!(A[i + 3] > 0)) continue;
          b.n++;
          if (j % 4) continue;
          for (let c = 0; c < 3; c++) {
            if (A[i + c] < b.box[c]) b.box[c] = A[i + c];
            if (A[i + c] > b.box[c + 3]) b.box[c + 3] = A[i + c];
          }
          if ((b.n & 15) === 1) b.pts.push(A[i], A[i + 1], A[i + 2]);
        }
      }
    };
    const has = (s, k) => s && k >= s[0] && k < s[1];
    take(rec, (k) => (has(sp.trees, k) ? 'trees' : has(sp.vines, k) ? 'vines' : 'canopy'));
    if (rec.tail?.sprays) take(rec.tail, () => 'trees');
    for (const b of bins.values()) {
      if (!b.n || b.box[0] > b.box[3]) continue;
      const B = b.box,
        root = b.root || [(B[0] + B[3]) / 2, B[1], (B[2] + B[5]) / 2];
      put(
        {
          id: b.id,
          kind: b.kind,
          species: b.species,
          owner: 'canopy',
          group: b.id.slice(7),
          root,
          height: B[4] - root[1],
          radius: Math.max(B[3] - B[0], B[5] - B[2]) / 2,
          tris: b.n * 2,
          box: B,
          locked: 'canopy',
        },
        { pts: Float32Array.from(b.pts), sprays: b.sprays },
      );
    }
  }
  return { all, byId };
}

const ptsOf = (G, q) => q.pts || G.pts(q.p);

function held(G, L, pad = 0.1) {
  if (!L.length) return null;
  const cols = [],
    cells = new Set(),
    C = 0.2,
    key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + k + 512;
  for (const q of L) {
    const e = q.e,
      A = ptsOf(G, q);
    if (UPRIGHT.has(e.kind) && e.radius < 1.5) cols.push([e.root[0], e.root[2], e.radius + pad, e.box[4] + pad * 0.5]);
    for (let i = 0; i < A.length; i += 3) {
      const a = Math.floor(A[i] / C),
        b = Math.floor(A[i + 1] / C),
        c = Math.floor(A[i + 2] / C),
        k = key(a, b, c);
      if (cells.has(k)) continue;
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) cells.add(key(a + u, b + v, c + w));
    }
  }
  const F = 0.08,
    fine = new Set();
  for (const q of L) {
    const A = ptsOf(G, q);
    for (let i = 0; i < A.length; i += 3)
      fine.add(key(Math.floor(A[i] / F), Math.floor(A[i + 1] / F), Math.floor(A[i + 2] / F)));
  }
  const f = (x, y, z) => {
    for (const c of cols) if (y <= c[3] && (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]) return true;
    return cells.has(key(Math.floor(x / C), Math.floor(y / C), Math.floor(z / C)));
  };
  f.tight = (x, y, z) => {
    const a = Math.floor(x / F),
      b = Math.floor(y / F),
      c = Math.floor(z / F);
    return (
      fine.has(key(a, b, c)) ||
      fine.has(key(a + 1, b, c)) ||
      fine.has(key(a - 1, b, c)) ||
      fine.has(key(a, b + 1, c)) ||
      fine.has(key(a, b - 1, c)) ||
      fine.has(key(a, b, c + 1)) ||
      fine.has(key(a, b, c - 1))
    );
  };
  return f;
}

function trim(g, test, cut) {
  const P = g.position,
    I = g.index,
    R = runs(g),
    J = new Uint32Array(I.length);
  let n = 0;
  const at = (v) => test(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  for (let r = 0; r < R.n; r++) {
    const t0 = R.T0[r],
      t1 = R.T0[r + 1],
      v0 = R.V0[r],
      v1 = R.V1[r];
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      hit = '';
    for (let v = v0; v <= v1; v++) {
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const size = Math.max(x1 - x0, y1 - y0, z1 - z0);
    if (size < 0.9) {
      const st = Math.max(1, ((v1 - v0) / 64) | 0);
      for (let v = v0; v <= v1 && !hit; v += st) hit = at(v);
      if (!hit && size > 0.15)
        for (let t = t0; t < t1 && !hit; t += 3) {
          const a = I[t] * 3,
            b = I[t + 1] * 3,
            c = I[t + 2] * 3;
          hit = test(
            (P[a] + P[b] + P[c]) / 3,
            (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
            (P[a + 2] + P[b + 2] + P[c + 2]) / 3,
          );
        }
      if (hit) {
        cut[hit] += (t1 - t0) / 3;
        continue;
      }
      J.set(I.subarray(t0, t1), n);
      n += t1 - t0;
      continue;
    }
    for (let t = t0; t < t1; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      hit =
        at(I[t]) ||
        at(I[t + 1]) ||
        at(I[t + 2]) ||
        test((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
      if (hit) {
        cut[hit]++;
        continue;
      }
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
  }
  return n === I.length ? g : { ...g, index: J.slice(0, n) };
}

function surveyed(gs) {
  let cls = -1,
    lo = 1,
    hi = 0,
    mx = 0,
    n = 0;
  for (const g of gs) {
    const W = g.wind,
      st = Math.max(4, ((W.length / 4000) | 0) * 4);
    for (let i = 0; i < W.length; i += st) {
      if (W[i] <= 0 && W[i + 2] <= 0) continue;
      const c = W[i + 3] * 16,
        k = Math.floor(c),
        f = c - k;
      if (cls < 0) cls = k;
      else if (k !== cls) return false;
      if (f < 0.035 || f > 0.965) return false;
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
      mx = Math.max(mx, W[i]);
      n++;
    }
  }
  return n > 8 && hi - lo > 0.4 && mx <= 0.8;
}
const copy = (g) => {
  const o = { ...g };
  for (const c in o) if (ArrayBuffer.isView(o[c])) o[c] = o[c].slice();
  return o;
};

function prepare(E, parts, M, o, serial) {
  const out = [],
    sprays = [],
    own = remember(E)?.bot?.own;
  for (const p of [].concat(parts?.parts || parts || [])) {
    if (!p) continue;
    if (p.records?.kind === 'sprays') {
      sprays.push(p.records);
      continue;
    }
    if (!p.geometry?.position) continue;
    const mat = p.mat || 'leaf';
    if (E.mats && Object.keys(E.mats).length && !p.material && !E.mats[mat])
      throw new Error(`material '${mat}' is not registered`);
    let g = copy(complete(p.geometry));
    if (g.index.length < 3) continue;
    if (p.instances) {
      const I = p.instances,
        L = [];
      for (let i = 0; i < I.length; i += 16) L.push(bakeXf(copy(g), Array.from(I.subarray(i, i + 12))));
      if (!L.length) continue;
      g = concat(L);
    }
    if (M) bakeXf(g, M);
    const q = { ...p, geometry: g };
    if (M && q.air?.local) q.air = { ...q.air, placed: M };
    for (const f of [
      'instances',
      'perf',
      'anchors',
      'hosts',
      'records',
      'rig',
      'previewGeometry',
      'bkWas',
      'atWas',
      'hrPlant',
      'hrLedger',
      'hrSpans',
    ])
      delete q[f];
    Object.assign(q, {
      mat,
      gen: mat === 'bark' ? 'canopy' : mat === 'leaf' && !p.material ? 'understory' : 'extra',
      doubleSided: p.doubleSided ?? mat !== 'bark',
    });
    out.push(q);
  }
  const done =
    o.wind === 'surveyed' ||
    o.wind === false ||
    (o.wind !== 'raw' && (out.some((q) => q.botTag || q.hrTaken) || surveyed(out.map((q) => q.geometry))));
  if (!done) for (const q of out) if (q.air?.from || q.air?.skeleton) q.air = { ...q.air, raw: true };
  if (!done) {
    const ph = 0.02 + 0.96 * fract(hashStr(o.name + ':' + serial) / 4294967296);
    for (const q of out) {
      const W = q.geometry.wind;
      for (let i = 0; i < W.length; i += 4)
        if (W[i] > 0 || W[i + 2] > 0) W[i + 1] = M ? ph : 0.02 + 0.96 * fract(W[i + 1] + ph);
    }
    survey(out.map((q) => ({ mat: q.mat === 'bark' || q.mat === 'blade' ? q.mat : 'leaf', geometry: q.geometry })));
  }
  const resp = E.occl?.resp?.get('leaf'),
    enc = resp?.wrap
      ? (resp.hrEnc ||= resp.R.cls.map((c) =>
          Float32Array.from({ length: 1025 }, (_, i) => encode(c.toU(c.log(i / 1024)))),
        ))
      : null;
  for (const q of out) {
    const g = q.geometry;
    delete q.hrTaken;
    if (own?.has?.(q.mat)) q.botTag = 1;
    if (enc && q.mat === 'leaf' && !q.material && !q.occlCoded) {
      const C = g.color;
      for (let i = 0, n = C.length >> 2; i < n; i++)
        C[i * 4 + 3] = enc[classOf(g.extra, i)][(clamp(C[i * 4 + 3]) * 1024 + 0.5) | 0];
      q.occlCoded = 1;
    }
  }
  return { out, sprays: sprays.map((r) => moveSprays(r, M)) };
}

function moveSprays(r, M) {
  const A = r.leaves.slice(),
    B = r.sprays.slice();
  if (!M) return { ...r, leaves: A, sprays: B };
  const k = Math.hypot(M[0], M[4], M[8]) || 1;
  const pt = (X, i) => {
    const x = X[i],
      y = X[i + 1],
      z = X[i + 2];
    X[i] = M[0] * x + M[1] * y + M[2] * z + M[3];
    X[i + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
    X[i + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
  };
  const dir = (X, i) => {
    const x = X[i],
      y = X[i + 1],
      z = X[i + 2];
    X[i] = (M[0] * x + M[1] * y + M[2] * z) / k;
    X[i + 1] = (M[4] * x + M[5] * y + M[6] * z) / k;
    X[i + 2] = (M[8] * x + M[9] * y + M[10] * z) / k;
  };
  for (let i = 0; i < B.length; i += 16) {
    pt(B, i);
    pt(B, i + 4);
  }
  for (let i = 0; i < A.length; i += 16) {
    pt(A, i);
    dir(A, i + 4);
    dir(A, i + 8);
    A[i + 3] *= k;
    A[i + 7] *= k;
  }
  return { ...r, leaves: A, sprays: B };
}

function hide(rec, ks) {
  const A = rec.leaves,
    B = rec.sprays,
    H = rec.hidden?.length === B.length / 16 ? rec.hidden : (rec.hidden = new Uint8Array(B.length / 16));
  for (const k of ks) {
    H[k] = 1;
    const f = B[k * 16 + 8],
      n = B[k * 16 + 9];
    for (let j = 0; j < n; j++) {
      A[(f + j) * 16 + 3] = 0;
      A[(f + j) * 16 + 7] = 0;
    }
  }
}

export async function openAfter(parts, ctx) {
  const E = ctx.engine,
    t = E.options?.tune || {};
  const G = await open(parts, ctx, { late: true, litter: false, ledger: false });
  let layout = null;
  try {
    const L = (await import('../extra/layout.js')).LAYOUT;
    layout = typeof L === 'function' ? L() : L;
  } catch {}
  const { all, byId } = gather(G, parts, E, layout);
  let K = null;
  const K_ = async () => (K ||= await guards(G, E));
  const noCut = t.hrafter_cut === 0 || t.hrafter_cut === '0';
  const fresh = [],
    recs = [];
  let serial = 0;
  const one = (x) =>
    x == null
      ? null
      : typeof x === 'string'
        ? byId.get(x) || null
        : x.e && byId.get(x.e.id) === x
          ? x
          : byId.get(x.id) || null;
  const many = (x) => list(x).map(one).filter(Boolean);
  const views = new Map();
  const seenIn = (a) => {
    const R = areaOf(a);
    if (!R) throw new Error(`no area '${a}'`);
    let T = views.get(R.t);
    if (!T) views.set(R.t, (T = draw({ G, all }, parts, E, [R.t], 320, 180).V[0]));
    return tally(T, R.box).filter((v) => v.id < all.length);
  };
  function select(o = {}) {
    if (typeof o === 'string' || typeof o === 'function' || Array.isArray(o)) o = { in: o };
    if (o.area != null) {
      const { area, least = 0.002, ...rest } = o,
        ok = new Set(select({ cover: true, ...rest }));
      return seenIn(area)
        .filter((v) => v.share >= least && ok.has(all[v.id].e))
        .map((v) => ({ ...all[v.id].e, share: v.share, frame: v.box, depth: v.depth }));
    }
    const R = o.in != null ? region(o.in) : null,
      ids = o.id != null ? new Set(list(o.id)) : null;
    const own = o.owner != null ? new Set(list(o.owner)) : null,
      grp = o.group != null ? new Set(list(o.group)) : null;
    const kind = o.kind != null ? matcher(o.kind) : null,
      kinds = new Set(list(o.kind));
    const N = o.near ? (o.near.length === 3 ? [o.near[0], o.near[2]] : o.near) : null,
      out = [];
    for (const q of all) {
      const e = q.e;
      if (q.dead) continue;
      if (ids) {
        if (ids.has(e.id)) out.push(e);
        continue;
      }
      if (e.cover && !o.cover) continue;
      if (own && !own.has(e.owner)) continue;
      if (grp && !grp.has(e.group)) continue;
      if (kind && !kinds.has(e.kind) && !kinds.has(e.species) && !kind(q.p || e)) continue;
      if ((o.locked === false && e.locked) || (o.locked === true && !e.locked)) continue;
      if (o.height && (e.height < o.height[0] || e.height > o.height[1])) continue;
      if (R && !R.has(e.root[0], e.root[1], e.root[2])) continue;
      if (N && Math.hypot(e.root[0] - N[0], e.root[2] - N[1]) > (o.r ?? 1)) continue;
      if (o.where && !o.where(e)) continue;
      out.push(e);
    }
    return out;
  }
  function find(c, r = 0.3) {
    if (typeof c === 'string') return select({ id: c })[0] || null;
    const d = (e) => Math.hypot(e.root[0] - c.root[0], e.root[1] - c.root[1], e.root[2] - c.root[2]);
    const q = one(c.id);
    if (q && !q.dead && (!c.root || d(q.e) <= r)) return q.e;
    if (!c.root) return null;
    let best = null,
      bd = r;
    for (const x of all) {
      const e = x.e;
      if (x.dead || e.cover || (c.kind && e.kind !== c.kind) || (c.owner && e.owner !== c.owner)) continue;
      const v = d(e);
      if (v <= bd) {
        bd = v;
        best = e;
      }
    }
    return best;
  }
  const geometry = (x) => shape(x).map((p) => ({ ...p, hrTaken: 1 }));
  function shape(x) {
    const q = one(x);
    if (!q) return [];
    if (q.part) {
      const T = [];
      for (let i = q.i0; i < q.i1; i += 3) T.push(i);
      const rest = { ...q.part };
      delete rest.hrBloomSpans;
      delete rest.hrPlantSkip;
      delete rest.hrBloom;
      delete rest.hrLily;
      return [{ ...rest, geometry: extract(q.part.geometry, T) }];
    }
    if (!q.p) return [];
    const out = [];
    for (const k of G.proto(q.p.s)) out.push({ ...k.part, name: q.e.id, geometry: bakeXf(copy(k.geometry), k.back) });
    for (const g of q.p.s.groups || [])
      for (let i = 0; i < g.inst.length; i += 2) {
        const S = g.inst[i],
          o = g.inst[i + 1] * 16;
        out.push({
          name: q.e.id,
          mat: S.p.mat,
          gen: S.p.gen,
          doubleSided: S.p.doubleSided,
          ...(S.p.occlCoded ? { occlCoded: 1 } : {}),
          geometry: bakeXf(copy(complete(S.p.geometry)), Array.from(S.p.instances.subarray(o, o + 12))),
        });
      }
    return out;
  }
  function make(job, st, undo) {
    const mine = [],
      memo = { k: null, f: null };
    const remove = (x, o = {}) => {
      let n = 0;
      for (const q of many(x)) {
        if (q.dead) continue;
        if (q.e.locked) {
          st.refused++;
          if (st.why.length < 8) st.why.push(`${q.e.id} locked (${q.e.locked})`);
          continue;
        }
        const kill = (k) => {
          if (!k || k.dead) return;
          k.dead = true;
          k.keepWood = !!o.keepWood && !!k.e.wood;
          undo.push(k);
          mine.push(k);
          n++;
          st.removed++;
          st.removedTris += k.e.tris - (k.keepWood ? k.e.wood : 0);
        };
        kill(q);
        if (!q.keepWood) for (const g of q.e.guests || []) kill(byId.get(g));
      }
      return n;
    };
    const replaced = (x) => (x === undefined ? mine : many(x));
    const add = async (src, o = {}) => {
      const name = o.name || job.name,
        cut = { well: 0, sight: 0, event: 0 };
      let at = o.at;
      if (at && (at.length === 2 || at[1] == null)) {
        const z = at.length === 2 ? at[1] : at[2];
        at = [at[0], G.ground(at[0], z), z];
      }
      const M = at ? about([0, 0, 0], at, o.yaw || 0, o.scale ?? 1) : null;
      const { out, sprays } = prepare(E, src, M, { ...o, name }, serial++);
      let test = null;
      if (!noCut) {
        const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
          grow = (P, i) => {
            for (let k = 0; k < 3; k++) {
              if (P[i + k] < box[k]) box[k] = P[i + k];
              if (P[i + k] > box[k + 3]) box[k + 3] = P[i + k];
            }
          };
        for (const q of out) {
          const P = q.geometry.position;
          for (let i = 0; i < P.length; i += 3) grow(P, i);
        }
        for (const r of sprays)
          for (let i = 0; i < r.sprays.length; i += 16) {
            grow(r.sprays, i);
            grow(r.sprays, i + 4);
          }
        for (let k = 0; k < 3; k++) {
          box[k] -= 0.1;
          box[k + 3] += 0.1;
        }
        test = tester(await K_(), box, held(G, replaced(o.replaces), o.pad));
      }
      let kept = [];
      for (const q of out) {
        if (test) q.geometry = trim(q.geometry, test, cut);
        if (q.geometry.index.length < 3) continue;
        q.name = `hrafter-${name}-${serial++}`;
        q.hrAfter = job.name;
        kept.push(q);
      }
      if (kept.length)
        kept = (await finishLate(kept, ctx)).map((q) =>
          q.mat !== 'leaf' && q.gen === 'understory' ? { ...q, gen: 'extra' } : q,
        );
      let tris = kept.reduce((s, q) => s + trisOf(q), 0);
      for (const r of sprays) {
        const B = r.sprays;
        for (let b = 0; b < B.length; b += 16) {
          const h =
            test &&
            (test((B[b] + B[b + 4]) / 2, (B[b + 1] + B[b + 5]) / 2, (B[b + 2] + B[b + 6]) / 2) ||
              test(B[b + 4], B[b + 5], B[b + 6]));
          if (h) {
            cut[h] += B[b + 9] * 2;
            B[b + 9] = 0;
          }
          tris += B[b + 9] * 2;
        }
        undo.recs.push({ ...r, hrKeep: true, hrPlantSkip: true });
      }
      undo.parts.push(...kept);
      st.added++;
      st.addedTris += tris;
      for (const k in cut) st.cut[k] += cut[k];
      return { tris, cut, parts: kept };
    };
    return {
      name: job.name,
      engine: E,
      ctx,
      tune: t,
      stats: st,
      areas: AREAS,
      list: select,
      get: (id) => {
        const q = one(id);
        return q && !q.dead ? q.e : null;
      },
      find,
      remove,
      add,
      geometry,
      async replace(x, src, o = {}) {
        const L = many(x).filter((q) => !q.dead && !q.e.locked);
        if (!L.length) {
          remove(x);
          return null;
        }
        const parts = typeof src === 'function' ? await src(L[0].e) : src;
        if (!parts) return null;
        remove(L, o);
        return add(parts, { ...o, replaces: L });
      },
      async grow(id, o = {}) {
        G.kits ||= await loadKits({ engine: E });
        const sp = kitFor(G.kits, id, { kit: o.kit, height: o.height })[0];
        if (!sp) throw new Error(`no kit plant '${id}'`);
        if (!(await installKit(E, sp.mod, ctx))) throw new Error(`kit ${sp.slot} failed to install`);
        const { kit, ...more } = o;
        const r = await sp.mod.grow(sp.id, { seed: 1, lod: 1, height: sp.height, ...more });
        return [].concat(r?.parts || r || []).filter(Boolean);
      },
      async kits() {
        G.kits ||= await loadKits({ engine: E });
        return G.kits.species.map((s) => s.key);
      },
      blocked: (x, y, z, replaces) => {
        const key = replaces === undefined ? mine.length : replaces;
        if (memo.k !== key) {
          memo.k = key;
          memo.f = tester(K, null, held(G, replaced(replaces)));
        }
        return memo.f(x, y, z);
      },
      ground: (x, z) => G.ground(x, z),
      camera,
      events: G.events.map((e) => ({ id: e.id, center: e.c, r: e.r })),
    };
  }
  function commit() {
    const gone = all.filter((q) => q.dead);
    if (!gone.length && !fresh.length && !recs.length) return parts;
    let out = parts,
      any = false;
    const spans = new Map();
    for (const q of gone) {
      if (q.part) {
        (spans.get(q.pi) || spans.set(q.pi, []).get(q.pi)).push(q);
        continue;
      }
      if (!q.p) continue;
      q.p.dead = true;
      any = true;
      if (q.keepWood)
        for (const g of q.p.s.groups || []) {
          for (let i = 0; i < g.runs.length; i += 2) {
            const S = g.runs[i];
            if (S.wood) S.own[S.R.V0[g.runs[i + 1]]] = -1;
          }
          for (let i = 0; i < g.inst.length; i += 2) if (g.inst[i].wood) g.inst[i].own[g.inst[i + 1]] = -1;
        }
      for (const g of q.p.s.groups || [])
        for (let i = 0; i < g.sprays.length; i += 2) {
          const S = g.sprays[i],
            k = g.sprays[i + 1];
          hide(S.rec, [k]);
          S.own[k] = -1;
        }
    }
    if (any) out = G.commit();
    if (spans.size) {
      const by = new Map();
      for (const L of spans.values()) {
        const p = L[0].part,
          I = p.geometry.index,
          J = new Uint32Array(I.length);
        let n = 0,
          a = 0;
        for (const q of L.sort((u, v) => u.i0 - v.i0)) {
          J.set(I.subarray(a, q.i0), n);
          n += q.i0 - a;
          a = q.i1;
        }
        J.set(I.subarray(a), n);
        n += I.length - a;
        by.set(p, n ? { ...p, geometry: { ...p.geometry, index: J.slice(0, n) } } : null);
      }
      out = out.map((p) => (by.has(p) ? by.get(p) : p)).filter(Boolean);
    }
    if (recs.length) (E.canopyRecs ||= []).push(...recs);
    return out.concat(fresh);
  }
  return { G, all, byId, make, commit, fresh, recs, guards: K_, tester: (box, x) => tester(K, box, held(G, many(x))) };
}

export const inner = { prepare, trim, tester, held };
