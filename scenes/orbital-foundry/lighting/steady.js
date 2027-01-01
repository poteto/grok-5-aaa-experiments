//
//
//
import { luminance } from './lamps.js';

const ss = (x, a, b) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const segLen = (l) => (l.end ? Math.hypot(l.end[0] - l.pos[0], l.end[1] - l.pos[1], l.end[2] - l.pos[2]) : 0);
export const reachOf = (l) => {
  if (l.spillR) return l.range;
  const r = Math.max(Math.sqrt(Math.max((luminance(l.color) * (l.end ? 0.5 : 1)) / 0.008, 1)), (l.radius || 0.5) * 3);
  return Math.min(l.range, r);
};

const isLamp = (l) => l.kind !== 'melt' && l.kind !== 'weld' && l.kind !== 'plume' && !l.work && l.id != null;
const by = (a, b) => b.s - a.s || (a.l.id < b.l.id ? -1 : a.l.id > b.l.id ? 1 : 0);
const grade = (A, n) => {
  const c = A[n]?.s ?? 0;
  A.forEach((x, i) => {
    x.t = i >= n ? 0 : c <= 0 ? 1 : ss(x.s / c, 1, 1.8);
  });
};
//
const leadOf = (A) =>
  A.forEach((x, i) => {
    x.lead = i ? 0 : A[1] ? ss(x.s / A[1].s, 1.05, 1.6) : 1;
  });

function rank(L, focus, at) {
  const pad = focus ? (focus.pad ?? focus.radius * 0.5) : 0;
  const melt = [],
    rest = [];
  for (const l of L) {
    const I = luminance(l.color);
    if (!(I > 1e-4)) continue;
    const mid = l.end ? [(l.pos[0] + l.end[0]) / 2, (l.pos[1] + l.end[1]) / 2, (l.pos[2] + l.end[2]) / 2] : l.pos;
    const d = Math.max(0, Math.hypot(mid[0] - at[0], mid[1] - at[1], mid[2] - at[2]) - pad - segLen(l) * 0.5);
    const near = 1 / (1 + (d / (l.range * 0.5 + 1)) ** 2);
    const far = ss(d / (l.range + 1), 1.6, 1.0);
    if (far <= 0 && l.kind !== 'melt') continue;
    const boost = (1 + (l.priority || 0)) * (l.kind === 'weld' ? 3 : l.work ? 4 : l.fixed ? 1.5 : 1);
    (l.kind === 'melt' ? melt : rest).push({ l, s: boost * I * near * (0.05 + far), far, near });
  }
  melt.sort(by);
  rest.sort(by);
  return { melt, rest };
}

//
//
//
export function holdLamps(samples, focus, sharp) {
  const n = Math.max(1, Math.round(sharp)),
    H = new Map(),
    P = new Map(),
    cut = [];
  samples.forEach((L, k) => {
    const { rest } = rank(L, focus, focus.center);
    grade(rest, n);
    leadOf(rest);
    cut.push(rest[n]?.s ?? 0);
    for (const x of rest) {
      const M = isLamp(x.l) ? H : P;
      let h = M.get(x.l.id);
      if (!h) M.set(x.l.id, (h = { l: x.l, t: 0, lead: 0, k: 0, s: 0, peak: 0, on: [] }));
      h.t += x.t;
      h.lead += x.lead;
      h.s += x.s;
      h.k++;
      h.peak = Math.max(h.peak, x.s);
      h.on.push(k);
    }
  });
  for (const h of H.values()) {
    h.t /= h.k;
    h.lead /= h.k;
    h.s /= h.k;
    if (h.t < 0.1) {
      h.t = 0;
      h.lead = 0;
    }
  }
  const kept = [...H.values()].filter((h) => h.t > 0).sort(by),
    most = Math.max(1, n - 2); //
  kept.slice(most).forEach((h) => {
    h.t = 0;
    h.lead = 0;
  });
  const used = kept.slice(0, most),
    free = n - used.length,
    top = Math.max(0, ...used.map((h) => h.s)),
    low = (cut.sort((a, b) => a - b)[cut.length >> 1] || 0) * 0.6;
  //
  const load = new Array(samples.length).fill(0),
    lead = new Array(samples.length).fill(0);
  let taken = false;
  for (const h of P.values()) {
    const w = new Set();
    for (const k of h.on) for (let j = k - 1; j <= k + 1; j++) if (j >= 0 && j < load.length) w.add(j);
    h.on = [...w];
    h.s = h.peak;
    h.t = 0;
    h.lead = 0;
  }
  for (const h of [...P.values()].sort(by)) {
    if (h.s < low || h.on.some((k) => load[k] > free)) continue;
    h.t = 1;
    h.on.forEach((k) => load[k]++);
    if (h.s > top * 1.3 && !h.on.some((k) => lead[k])) {
      h.lead = 1;
      h.on.forEach((k) => lead[k]++);
      taken = true;
    }
  }
  if (taken) for (const h of H.values()) h.lead = 0;
  for (const [id, h] of P) H.set(id, h);
  //
  return { held: H, spare: load.some((v) => v > free) ? 0 : 1 };
}

//
export function tierLights(L, focus, at, sharp, max, hold) {
  const { melt, rest } = rank(L, focus, at);
  grade(melt, 6);
  let order = rest;
  if (hold) {
    for (const x of rest) {
      const h = hold.held.get(x.l.id);
      x.t = h ? h.t : hold.spare;
      x.lead = h ? h.lead : 0;
    }
    order.sort((a, b) => (b.t > 0) - (a.t > 0) || by(a, b));
  } else {
    grade(rest, Math.max(1, Math.round(sharp)));
    leadOf(rest);
  }
  leadOf(melt);
  const hot = melt.reduce((a, x) => Math.max(a, ss(x.near, 0.05, 0.2) * ss(x.s, 0, 40)), 0);
  const out = [];
  for (const [A, isM] of [
    [melt, 1],
    [order, 0],
  ])
    A.forEach((x) => {
      //
      const fade = isM ? 1 : x.far;
      out.push({
        l: fade < 1 ? { ...x.l, color: x.l.color.map((v) => v * fade) } : x.l,
        tier: x.t,
        lead: isM ? x.lead : x.lead * (1 - hot),
      });
    });
  return out.slice(0, max);
}

//
//
export function slideLights(cur, at, t, { hz = 20, half = 0.15, keep = 0.3 } = {}) {
  const acc = new Map(),
    c0 = t * hz,
    w = half * hz;
  let tot = 0;
  for (let q = Math.ceil(c0 - w); q <= c0 + w; q++) {
    const k = 1 - Math.abs(q - c0) / w;
    if (k <= 0) continue;
    tot += k;
    for (const l of at(q)) {
      let A = acc.get(l.id);
      if (!A) acc.set(l.id, (A = { l, c: [0, 0, 0], d: 1e9 }));
      if (Math.abs(q - c0) < A.d) {
        A.d = Math.abs(q - c0);
        A.l = l;
      }
      for (let j = 0; j < 3; j++) A.c[j] += l.color[j] * k;
    }
  }
  const now = new Map(cur.map((l) => [l.id, l]));
  for (const l of cur) if (!acc.has(l.id)) acc.set(l.id, { l, c: [0, 0, 0] });
  return [...acc].map(([id, A]) => {
    const l = now.get(id);
    return { ...(l || A.l), color: A.c.map((v, j) => (v / (tot || 1)) * (1 - keep) + (l ? l.color[j] * keep : 0)) };
  });
}
