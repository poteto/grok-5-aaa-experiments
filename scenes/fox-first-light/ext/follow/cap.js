export const CAPS = {
  takeoff: { total: 30, burst: 30, powder: 14, speed: 3.0, up: 2.2, clumps: 20 },
  impact: { total: 420, burst: 420, powder: 180, speed: 3.4, up: 2.8, clumps: 12 },
  pull: {
    total: 600,
    burst: 280,
    powder: 95,
    speed: 3.1,
    up: 2.0,
    clumps: 60,
    shed: { speed: 1.2, up: 1.0, total: 120 },
  },
  shake: { total: 290, burst: 185, powder: 8, speed: 2.3, up: 1.8, clumps: 65 },
  steps: { burst: 42, speed: 2.6, up: 1.6 },
  facing: 0.4,
  gain: 1,
};

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const w8 = (e) => Math.min(1, Math.max(0, e[10]));

const ease = (v, m) => (v <= m ? v : m + 0.25 * m * Math.tanh((v - m) / (0.25 * m)));

function limit(e, speed, up) {
  const s = Math.hypot(e[4], e[5], e[6]);
  if (s > 1e-6) {
    const k = ease(s, speed) / s;
    e[4] *= k;
    e[5] *= k;
    e[6] *= k;
  }
  if (e[5] > 0) e[5] = ease(e[5], up);
}

function thin(L, f, drop) {
  if (f >= 0.999) return;
  let a = 0.5;
  for (const e of L) {
    a += typeof f === 'function' ? f(e) : f;
    if (a >= 1) a -= 1;
    else drop.add(e);
  }
}
const sum = (L) => L.reduce((s, e) => s + w8(e), 0);

function burstScale(L, cap) {
  const B = new Map();
  for (const e of L) {
    const k = Math.floor(e[3] * 10);
    B.set(k, (B.get(k) || 0) + w8(e));
  }
  const g = (k) => B.get(k) || 0,
    S = new Map();
  let pk = 0;
  for (const k of B.keys()) {
    let m = 0;
    for (let j = k - 3; j <= k; j++) m = Math.max(m, g(j) + g(j + 1) + g(j + 2) + g(j + 3));
    pk = Math.max(pk, m);
    S.set(k, Math.min(1, cap / Math.max(1e-6, m)));
  }
  return { pk, f: (e) => S.get(Math.floor(e[3] * 10)) };
}

export function events(api) {
  const tI = api.tImp,
    b = api.fox?.beats || api.world?.motion?.beats || api.world?.fox?.beats,
    m = b?.moments || {};
  const sh =
    (api.events?.shakes || []).find((w) => w[1] > w[0] && w[0] > tI) ||
    (m.shakeStart > tI ? [m.shakeStart, m.shakeStop ?? m.shakeEnd ?? m.shakeStart + 0.8] : null);
  const clear = Number.isFinite(m.headClear) ? m.headClear : tI + 1.2;
  const pullEnd = sh ? Math.max(tI + 0.6, sh[0] - 0.1) : Math.max(clear + 1.2, tI + 1.5);
  const E = [
    ['takeoff', tI - 0.6, tI - 0.1],
    ['impact', tI - 0.1, tI + 0.4],
    ['pull', tI + 0.4, pullEnd],
  ];
  if (sh) E.push(['shake', pullEnd, sh[1] + 0.3]);
  return E;
}

export function capSnow(api, cam, opt = {}) {
  const K = { ...CAPS, ...opt },
    g = K.gain;
  if (!(g > 0) || !api.emits) return null;
  const has = !!api.imp && api.tImp < 1e8,
    E = has ? events(api) : [];
  const which = (t) => {
    for (const e of E) if (t >= e[1] && t < e[2]) return e[0];
    return 'steps';
  };
  const G = {};
  for (const e of api.emits) (G[which(e[3])] ||= []).push(e);
  const drop = new Set(),
    info = {};
  const fc = new Map();
  const face = (t) => {
    if (!cam) return 0;
    const k = Math.round(t * 10);
    let v = fc.get(k);
    if (v !== undefined) return v;
    v = 0;
    try {
      const c = cam(k / 10),
        b = api.fox.evaluate(k / 10);
      if (c && b?.com && b.fwd) {
        const dx = c[0] - b.com[0],
          dz = c[2] - b.com[2],
          l = Math.hypot(dx, dz) || 1;
        v = ss(0.45, 0.85, Math.abs((dx * b.fwd[0] + dz * b.fwd[2]) / l));
      }
    } catch {}
    fc.set(k, v);
    return v;
  };
  for (const name in G) {
    const C = K[name];
    let L = G[name].sort((a, b) => a[3] - b[3]);
    const before = sum(L);
    const live = () => (L = L.filter((e) => !drop.has(e)));
    for (const e of L) {
      const S = C.shed && (e.ownGen || e.coat) ? C.shed : C;
      limit(e, S.speed, S.up);
    }
    if (C.shed) {
      const S = L.filter((e) => e.ownGen || e.coat),
        s = sum(S);
      if (s > C.shed.total * g) {
        thin(S, (C.shed.total * g) / s, drop);
        live();
      }
    }
    if (C.total && sum(L) > C.total * g) {
      thin(L, (C.total * g) / sum(L), drop);
      live();
    }
    const bs = burstScale(L, C.burst * g);
    if (bs.pk > C.burst * g) {
      thin(L, bs.f, drop);
      live();
    }
    if (name === 'pull' || name === 'shake') {
      const k = name === 'shake' ? 0.5 : 1,
        F = (t) => k * Math.max(face(t), face(t + 0.2));
      thin(L, (e) => 1 - (1 - K.facing) * F(e[3]), drop);
      live();
      for (const e of L) {
        const f = F(e[3]);
        if (f > 0) {
          e[11] *= 1 - 0.6 * f;
          if (e[5] > 0) e[5] *= 1 - 0.3 * f;
        }
      }
    }
    if (C.powder) {
      const p = L.reduce((s, e) => s + e[11], 0);
      if (p > C.powder * g) for (const e of L) e[11] *= (C.powder * g) / p;
    }
    if (name !== 'steps') info[name] = [Math.round(before), Math.round(sum(L))];
  }
  if (drop.size) {
    let w = 0;
    for (const e of api.emits) if (!drop.has(e)) api.emits[w++] = e;
    api.emits.length = w;
  }
  if (api.clumps && has) {
    const N = {};
    for (const c of api.clumps)
      if (c.t0 < 1e3) {
        const k = which(c.t0);
        N[k] = (N[k] || 0) + 1;
      }
    for (const c of api.clumps) {
      if (c.t0 >= 1e3) continue;
      const k = which(c.t0),
        C = K[k];
      if (!C.clumps) continue;
      const f = Math.min(1, (C.clumps * g) / N[k]);
      if (f >= 1 || (c.seed * 7.13) % 1 < f) continue;
      if (c.vi >= 0 && c.att < c.t0) {
        c.end = c.t0;
        c.tl = c.t0;
      } else c.end = c.t0;
    }
  }
  if (api.stat)
    api.stat.cap = Object.entries(info)
      .map(([k, v]) => `${k} ${v[0]}>${v[1]}`)
      .join(', ');
  return info;
}
