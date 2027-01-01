import { DRAFT, FAM, bendAt } from '../field.js';
import { knob, K as AIR } from '../config.js';
import { OPENINGS, SUN_DIR, SUN_U, SUN_V, openD } from '../../plan/sun.js';
import { SHOTS, cameraAt, shotCamera, withEnds } from '../../camera.js';
import { compileSprays, sprayCasters } from './sprays.js';
import { survey, weigh } from './survey.js';

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const fromSun = (u, v, t) => [0, 1, 2].map((k) => SUN_U[k] * u + SUN_V[k] * v + SUN_DIR[k] * t);
const WEIGHT = { key: 3, accent: 2, far: 1 };
const STEP = 0.1;

const across = (p) => [
  p[0] * SUN_U[0] + p[2] * SUN_U[2],
  p[0] * SUN_V[0] + p[1] * SUN_V[1] + p[2] * SUN_V[2],
  p[0] * SUN_DIR[0] + p[1] * SUN_DIR[1] + p[2] * SUN_DIR[2],
];

function seen(cam) {
  const O = cam.position,
    D = [0, 1, 2].map((k) => cam.target[k] - O[k]),
    l = Math.hypot(...D) || 1;
  for (let k = 0; k < 3; k++) D[k] /= l;
  const rl = Math.hypot(D[0], D[2]) || 1,
    R = [-D[2] / rl, 0, D[0] / rl],
    U = [R[1] * D[2] - R[2] * D[1], R[2] * D[0] - R[0] * D[2], R[0] * D[1] - R[1] * D[0]];
  const th = Math.tan(cam.fovY / 2),
    out = [];
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 9; i++) {
      const sx = ((i / 8) * 2 - 1) * 0.85,
        sy = -0.9 + j * 0.22;
      const d = [0, 1, 2].map((k) => D[k] + ((R[k] * sx * 16) / 9 + U[k] * sy) * th);
      const far = Math.min(9, d[1] < -0.02 ? (0.3 - O[1]) / d[1] : 7);
      out.push({ p: O.map((v, k) => v + d[k] * far), w: 1 / (1 + far / 5) });
    }
  return out;
}

function windows(span) {
  const out = [],
    half = span * 0.38;
  SHOTS.forEach((s0, i) => {
    if (!s0) return;
    const s = withEnds(s0);
    const own = OPENINGS.filter((o) => o.shot === s.name);
    if (!own.length || own.some((o) => o.role === 'event')) return;
    const key = own.find((o) => o.role === 'key') || own[0];
    const V = seen(shotCamera(SHOTS, i, (s.t0 + s.t1) / 2)),
      pts = V.map((q) => [...across(q.p), q.w]);
    for (const o of own)
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        pts.push([o.u0 + a * o.w, o.v0 + b * o.h, o.t0, 2 * (WEIGHT[o.role] || 1)]);
    const best = (ax, c0, e) => {
      let bc = c0,
        bs = -1;
      const room = Math.max(0, half - e);
      for (let o = -room; o <= room + 1e-6; o += 0.1) {
        let sc = 0;
        for (const q of pts) sc += q[3] * (1 - sm(half * 0.9, half * 1.25, Math.abs(q[ax] - c0 - o)));
        sc -= Math.abs(o) * 0.2;
        if (sc > bs) {
          bs = sc;
          bc = c0 + o;
        }
      }
      return bc;
    };
    const u = best(0, key.u0, key.w),
      v = best(1, key.v0, key.h),
      c = fromSun(u, v, key.t0);
    const probes = [];
    for (const o of own)
      for (const d of [0.8, 2.5, 4.5])
        for (const [a, b] of [
          [0, 0],
          [1, 0.6],
          [-1, -0.6],
        ])
          probes.push({ p: fromSun(o.u0 + a * o.w, o.v0 + b * o.h, o.t0 + d), w: (WEIGHT[o.role] || 1) / 3 });
    for (let n = 4; n < V.length; n += 9) {
      const q = across(V[n].p);
      probes.push({ p: fromSun(q[0], q[1], q[2] + 2), w: 0.5 });
    }
    const cams = [0.2, 0.8].map((f) => {
      const t = s.t0 + (s.t1 - s.t0) * f;
      return { ...shotCamera(SHOTS, i, t), time: t };
    });
    out.push({ name: s.name, t0: s.t0, t1: s.t1, c, u, v, own, probes, cams, env: null });
  });
  return out;
}

const B = [0, 0, 0, 0];
function stir(W, t) {
  let m = 0;
  for (const { p, w } of W.probes) {
    bendAt(p[0], Math.max(p[1], 0.2), p[2], t, FAM.frond, B);
    const a = Math.max(Math.hypot(B[0], B[1], B[2]), B[3] * 0.6) * (0.7 + 0.3 * w);
    if (a > m) m = a;
  }
  return m;
}

function envelope(W) {
  const n = Math.max(2, Math.ceil((W.t1 - W.t0) / STEP) + 1),
    on = new Uint8Array(n),
    env = new Float32Array(n);
  const g0 = DRAFT.gain;
  DRAFT.gain = 1;
  for (let i = 0; i < n; i++) on[i] = stir(W, W.t0 + i * STEP) > 0.06 ? 1 : 0;
  DRAFT.gain = g0;
  const first = on.indexOf(1),
    last = on.lastIndexOf(1);
  if (first < 0) return env;
  let prev = first;
  for (let i = first; i <= last; i++)
    if (on[i]) {
      if (i - prev < 30) on.fill(1, prev, i);
      prev = i;
    }
  if (first < 15) on.fill(1, 0, first);
  if (n - 1 - last < 15) on.fill(1, last);
  const wide = new Float32Array(n);
  for (let i = 0; i < n; i++)
    for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++)
      if (on[j]) {
        wide[i] = 1;
        break;
      }
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (let j = -5; j <= 5; j++) a += wide[Math.min(n - 1, Math.max(0, i + j))];
    env[i] = a / 11;
  }
  return env;
}

function boxOf(it, i) {
  if (it.box) return Array.from(it.box.subarray(i * 6, i * 6 + 6));
  const b = it.o.worldBounds;
  return [...b.center, b.radius * 0.6, b.radius * 0.6, b.radius * 0.6];
}

async function choose(r, S, engine, st) {
  const L = S.live,
    N = L.size,
    t0 = performance.now();
  for (const W of st.windows) [W.x, W.y] = L.origin(W.c);
  const G = await survey(r, S, st.windows, N);
  st.windows.forEach((W, n) => {
    W.merit = weigh(S, G[n]);
  });
  const stirred = (W) => {
    const memo = new Map(),
      o = [0, 0, 0, 0];
    return (x, y, z) => {
      const k = (Math.round(x) + 64) * 16384 + (Math.round(y / 1.5) + 8) * 256 + Math.round(z) + 64;
      let m = memo.get(k);
      if (m != null) return m;
      m = 0;
      for (let t = W.t0 + 0.3; t < W.t1; t += 0.6) {
        bendAt(x, y, z, t, FAM.frond, o);
        m = Math.max(m, Math.hypot(o[0], o[1], o[2]));
      }
      m = Math.min(1.2, m);
      memo.set(k, m);
      return m;
    };
  };
  st.choose = (tris = st.tris, leaves = st.leaves) => {
    for (const W of st.windows) {
      const cand = [],
        air = stirred(W);
      L.items.forEach((it, m) => {
        if (it.actor) return;
        const cnt = it.parts ? it.parts.length : 1;
        for (let i = 0; i < cnt; i++) {
          const h = it.parts?.[i];
          if (h && (h[2] < W.x || h[0] > W.x + N || h[3] < W.y || h[1] > W.y + N)) continue;
          const cost = (it.spans ? (it.multi ? it.count : it.spans[i * 2 + 1]) : it.count * it.o.instCount) / 3;
          if (cost < 8) continue;
          const B = boxOf(it, i),
            rad = Math.max(0.1, ((B[3] + B[4] + B[5]) / 3) * 1.1);
          const fill = Math.min(1, (0.25 + cost / 4000) / (rad * rad));
          let s = W.merit(B[0], B[1], B[2], rad) * fill * (0.5 + Math.min(1, Math.max(0, B[1])));
          if (s > 0) s *= 0.1 + air(B[0], B[1], B[2]);
          if (s > 0) cand.push({ key: m * 65536 + i, s, cost, v: s / Math.pow(cost + 300, 0.7) });
        }
      });
      cand.sort((a, b) => b.v - a.v);
      const keep = new Set();
      let used = 0;
      for (const c of cand) {
        if (used + c.cost > tris) continue;
        used += c.cost;
        keep.add(c.key);
      }
      const idx = new Map(L.items.map((it, m) => [it, m]));
      if (L.more) {
        const K = engine.canopy.K;
        L.more.pick = (ids) => {
          const q = [];
          for (const i of ids) {
            const o = i * 28 + 20,
              s = W.merit(K.S[o], K.S[o + 1], K.S[o + 2], K.S[o + 3]);
            if (s > 0)
              q.push([(s * (0.1 + air(K.S[o], K.S[o + 1], K.S[o + 2]))) / Math.pow(K.SU[i * 28 + 9] + 8, 0.7), i]);
          }
          q.sort((a, b) => b[0] - a[0]);
          const out = [];
          let u = 0;
          for (const [, i] of q) {
            u += K.SU[i * 28 + 9];
            if (u > leaves) break;
            out.push(i);
          }
          return out;
        };
      }
      W.fix = L.fix(W.c, (it, i) => keep.has(idx.get(it) * 65536 + i));
      W.fix.of = L.items;
    }
  };
  st.choose();
  st.ms = Math.round(performance.now() - t0);
}

export function setupShadows(engine, r, k) {
  const S = r.shadows;
  if (!S?.liveWanted) return null;
  const st = { k, windows: [], tris: knob('shadowtris', 100000), leaves: knob('shadowleaves', 120000) },
    mode = +(new URLSearchParams(location.search).get('l.live') ?? 1);
  const size = knob('shadowsize', 0);
  if (size >= 256) S.P.liveSize = Math.round(size / 64) * 64;
  let G = null;
  const job = compileSprays(r).then(
    (g) => {
      G = g;
    },
    (e) => {
      console.warn('follow shadows: ' + e);
    },
  );
  const events = OPENINGS.filter((o) => o.role === 'event'),
    gain = (k * knob('shadowgain', 0.9)) / Math.sqrt(Math.max(1, AIR.breath));
  const share = (i, x, y, z, rad) => {
    const u = x * SUN_U[0] + z * SUN_U[2],
      v = x * SUN_V[0] + y * SUN_V[1] + z * SUN_V[2],
      t = x * SUN_DIR[0] + y * SUN_DIR[1] + z * SUN_DIR[2];
    let s = 0;
    for (const W of st.windows) {
      const e = Math.max(Math.abs(u - W.u), Math.abs(v - W.v));
      if (e > st.span * 0.5 + rad) continue;
      s = 1;
      break;
    }
    if (s <= 0) return 0;
    for (const o of events) if (t > o.t0 - 1) s *= sm(-0.25, 0.35, openD(o, x, y, z, 0) - rad * 0.3);
    return s;
  };
  const plan = () => {
    st.span = S.P.liveSize * S.fit.texel * 2;
    st.windows = windows(st.span);
  };
  let before = engine.liveShadowGain || (() => 1);
  const find = (cam, t) => {
    const W = st.windows.find((w) => t >= w.t0 && t < w.t1);
    if (!W || !cam || cam.free) return null;
    const c = cameraAt(t),
      p = cam.position,
      q = c.position;
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.6 ? W : null;
  };
  const gate = (c, t, cam) => {
    const W = find(cam, t);
    if (!W?.fix || W.fix.of !== S.live.items) return before(c, t, cam);
    if (mode === 2 || !DRAFT.ready) return 1;
    if (W.src !== DRAFT.data || !W.env) {
      W.env = envelope(W);
      W.src = DRAFT.data;
    }
    const E = W.env;
    const f = Math.min(E.length - 1, Math.max(0, (t - W.t0) / STEP)),
      i = Math.min(E.length - 2, Math.floor(f));
    return E[i] + (E[i + 1] - E[i]) * (f - i);
  };
  engine.liveShadowGain = gate;
  S.liveMore = true;
  const hook = (cam, t) => {
    const L = S.live;
    if (!L?.ready) return;
    L.fixed = find(cam, t)?.fix || null;
  };
  return {
    async afterLoad() {
      await job;
      if (S.liveAt && S.liveAt !== gate) {
        before = S.liveAt;
        S.liveAt = gate;
      }
      if (S.fit) plan();
      if (G && engine.canopy && r.canopyShadow && S.live?.ready)
        try {
          S.live.more = sprayCasters(r, engine.canopy, G, share, gain);
        } catch (e) {
          console.warn('follow shadows: ' + e);
        }
      for (const W of st.windows)
        if (DRAFT.ready) {
          W.env = envelope(W);
          W.src = DRAFT.data;
        }
      if (S.live?.fix && st.windows.length && r.renderView) {
        try {
          await choose(r, S, engine, st);
          engine.loadLog?.push(
            'follow shadow ' +
              st.windows
                .map(
                  (W) =>
                    `${W.name} ${Math.round(W.fix.tris / 1000)}k tris ${Math.round((W.fix.more?.leaves || 0) / 1000)}k leaves`,
                )
                .join(', ') +
              ` ${st.ms} ms`,
          );
        } catch (e) {
          console.warn('follow shadows: ' + (e.stack || e));
          for (const W of st.windows) W.fix = null;
        }
      }
      r.frameHooks.unshift(hook);
      engine.draftFollow = { ...(engine.draftFollow || {}), shadow: st };
    },
  };
}
