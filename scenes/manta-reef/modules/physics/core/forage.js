const TAU = 6.283185307179586;
const ss = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const mod = (a, n) => ((a % n) + n) % n;
function rng(seed) {
  let a = (Math.imul(seed | 0 || 1, 0x9e3779b1) ^ 0x2545f491) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FINES = { d: 30e-6, density: 2400, ws: 0.00065, kh: 2.5e-3, kv: 3e-4 };

const KINDS = {
  forage: {
    count: 12,
    radius: 0.8,
    L: [0.22, 0.32],
    every: 4,
    dig: 0.9,
    jet: 0.7,
    r: 0.04,
    dur: 0.35,
    mass: 0.5e-3,
    s0: 0.06,
    sv0: 0.035,
    h0: 0.07,
    throwD: 0.12,
    life: 16,
  },
  burst: {
    count: 1,
    radius: 1.5,
    L: [0.5, 0.7],
    every: 9,
    dig: 0,
    jet: 1.3,
    r: 0.09,
    dur: 0.3,
    mass: 1.2e-3,
    s0: 0.11,
    sv0: 0.05,
    h0: 0.12,
    throwD: 0.3,
    life: 14,
  },
};

export function sandEvents(o = {}) {
  const kind = o.kind === 'burst' ? 'burst' : 'forage',
    C = KINDS[kind];
  const [cx, cz] = o.center || [0, 0],
    R = o.radius ?? C.radius,
    n = Math.max(0, Math.round(o.count ?? C.count));
  const t0 = o.t0 ?? 0,
    t1 = o.t1 ?? t0 + 36,
    D = Math.max(1, t1 - t0),
    seed = o.seed ?? 1;
  const ground = o.ground || (() => 0),
    loop = o.loop ?? D <= 36 + 1e-6;
  const period = loop ? D : 0,
    rnd = rng(seed * 7919 + (kind === 'burst' ? 17 : 3));
  const hz = hazeConfig(o.haze);
  const wrap = (t) => (loop ? mod(t - t0, D) : Math.min(D, Math.max(0, t - t0)));
  const emitters = [],
    fish = [],
    events = [];
  const addEvent = (tl, x, z, dx, dz, scale, y = 0.03) =>
    events.push({
      t: t0 + (loop ? mod(tl, D) : tl),
      p: [x, ground(x, z) + y, z],
      bed: ground(x, z),
      dir: [dx, dz],
      mass: C.mass * scale,
      s0: C.s0,
      sv0: C.sv0,
      h0: C.h0,
      throwD: C.throwD,
      life: Math.min(C.life, loop ? D : 1e9),
      period,
      kind,
      cfg: hz,
      id: events.length,
    });
  for (let i = 0; i < n; i++) {
    const L = o.length ?? C.L[0] + (C.L[1] - C.L[0]) * rnd();
    const stops = Math.max(kind === 'burst' ? 2 : 3, Math.round(D / C.every));
    const seg = D / stops,
      off = ((i + rnd() * 0.8) / Math.max(1, n)) * seg * (kind === 'burst' ? 1 : 1.0);
    const ga = i * 2.39996 + rnd(),
      gr = n > 1 ? R * 0.6 * Math.sqrt((i + 0.5) / n) : 0;
    const hx = cx + Math.cos(ga) * gr,
      hzz = cz + Math.sin(ga) * gr;
    const cr =
      kind === 'burst'
        ? Math.max(0.3, Math.min(R * 0.6, 0.35 * seg))
        : Math.min(R * (n > 1 ? 0.35 : 0.8), ((0.12 * D) / 6.28) * 1.5 + 0.1);
    const spin = rnd() < 0.5 ? 1 : -1,
      a0 = rnd() * TAU,
      pts = [];
    for (let k = 0; k < stops; k++) {
      const a = a0 + (spin * TAU * (k + 0.3 * (rnd() - 0.5))) / stops,
        rr = cr * (0.75 + 0.4 * rnd());
      pts.push([hx + Math.cos(a) * rr, hzz + Math.sin(a) * rr]);
    }
    const scale = [];
    for (let k = 0; k < stops; k++) scale.push(0.7 + 0.6 * rnd());
    const side = rnd() < 0.5 ? 1 : -1;
    const hold = L * 0.32,
      low = L * 0.14;
    const local = (t) => {
      const u = wrap(t) - off;
      const q = loop ? mod(u, D) : u;
      let k = Math.floor(q / seg);
      if (!loop) k = Math.max(0, Math.min(stops - 1, k));
      return [k, q - k * seg];
    };
    const P = (k) => pts[loop ? mod(k, stops) : Math.max(0, Math.min(stops - 1, k))];
    const heading = (k) => {
      const a = P(k),
        b = P(k + 1);
      let dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz);
      if (l < 1e-6) {
        dx = 1;
        dz = 0;
        l = 1;
      }
      return [dx / l, dz / l, l];
    };
    const dip = Math.min(1.3, seg * 0.45),
      dip0 = 0.15;
    const dash = Math.min(seg * 0.7, 2.6);
    const path = (t) => {
      const [k, u] = local(t),
        a = P(k),
        b = P(k + 1);
      let s, hgt;
      if (kind === 'forage') {
        s = ss(dip0 + dip, seg, u);
        const d = ss(dip0 - 0.1, dip0 + 0.35, u) * (1 - ss(dip0 + dip - 0.35, dip0 + dip + 0.1, u));
        hgt = hold + (low - hold) * d + 0.12 * L * Math.sin(Math.PI * s);
      } else {
        const q = Math.min(1, Math.max(0, (u - 0.2) / dash));
        s = (0.3 * ss(0, 1, q) + 0.7 * (1 - (1 - q) ** 3)) * ss(0, 0.06, q);
        hgt = low + 0.6 * L * Math.sin(Math.PI * Math.pow(q, 0.7));
      }
      const x = a[0] + (b[0] - a[0]) * s,
        z = a[1] + (b[1] - a[1]) * s;
      return [x, ground(x, z) + hgt, z];
    };
    const rel = kind === 'forage' ? dip0 + dip * 0.5 : 0.25;
    const relPos = (k) => {
      const a = P(k);
      if (kind === 'forage') {
        const [dx, dz] = heading(k);
        return [a[0] + dx * 0.25 * L, a[1] + dz * 0.25 * L, dx, dz];
      }
      const [dx, dz] = heading(k);
      return [a[0] - dx * 0.35 * L, a[1] - dz * 0.35 * L, dx, dz];
    };
    const bursts = [];
    for (let k = 0; k < stops; k++) {
      let tl = off + k * seg + rel;
      if (loop) tl = mod(tl, D);
      else if (tl > D - C.dur || (kind === 'burst' && k === stops - 1)) continue;
      bursts.push(t0 + tl);
      const [x, z, dx, dz] = relPos(k);
      if (kind === 'forage') addEvent(tl, x, z, -dz * side, dx * side, scale[k]);
      else {
        const [, , l] = heading(k);
        for (let j = 0; j < 5; j++) {
          const sd = (j % 2 ? 1 : -1) * 0.5,
            along = Math.min(l, 1.2) * (j / 5);
          const ex = -dx - dz * sd,
            ez = -dz + dx * sd,
            el = Math.hypot(ex, ez);
          addEvent(tl + j * 0.1, x + dx * along, z + dz * along, ex / el, ez / el, scale[k] * (1 - 0.15 * j));
        }
      }
    }
    bursts.sort((p, q) => p - q);
    const out = [cx, 0, cz, 0, 0, 0, C.r];
    const track = (t) => {
      out[3] = out[4] = out[5] = 0;
      if (!loop && (t < t0 || t > t1)) return out;
      const [k, u] = local(t),
        q = (u - rel) / C.dur;
      const [x, z, dx, dz] = relPos(k);
      out[0] = x;
      out[1] = ground(x, z) + 0.03;
      out[2] = z;
      out[6] = C.r;
      if (q <= 0 || q >= 1 || (!loop && kind === 'burst' && k === stops - 1)) return out;
      const sp = C.jet * Math.sin(Math.PI * q) * (0.8 + 0.2 * scale[k]);
      let ex, ez;
      if (kind === 'forage') {
        ex = -0.5 * dx - side * 0.85 * dz;
        ez = -0.5 * dz + side * 0.85 * dx;
      } else {
        const w = 0.5 * Math.sin(q * TAU * 1.5);
        ex = -dx - dz * w;
        ez = -dz + dx * w;
      }
      const el = Math.hypot(ex, ez, 0.15);
      out[3] = (ex / el) * sp;
      out[4] = (-0.15 / el) * sp;
      out[5] = (ez / el) * sp;
      return out;
    };
    emitters.push({ track: (t) => track(t).slice(), strength: 1 });
    fish.push({ length: L, path, bursts });
  }
  events.sort((p, q) => p.t - q.t);
  const K = Math.min(o.clusters ?? 8, events.length),
    cl = [];
  for (let k = 0; k < K; k++) {
    const e = events[Math.floor(((k + 0.5) * events.length) / K)];
    cl.push([e.p[0], e.p[2]]);
  }
  if (kind === 'burst')
    events.forEach((e, i) => {
      e.cluster = Math.floor(i / 2.5) % Math.max(1, K);
    });
  else
    for (let it = 0; it < 6; it++) {
      const acc = cl.map(() => [0, 0, 0]);
      for (const e of events) {
        let b = 0,
          bd = 1e9;
        cl.forEach((c, k) => {
          const d = (c[0] - e.p[0]) ** 2 + (c[1] - e.p[2]) ** 2;
          if (d < bd) {
            bd = d;
            b = k;
          }
        });
        e.cluster = b;
        acc[b][0] += e.p[0];
        acc[b][1] += e.p[2];
        acc[b][2]++;
      }
      acc.forEach((a, k) => {
        if (a[2]) cl[k] = [a[0] / a[2], a[1] / a[2]];
      });
    }
  events.forEach((e, i) => {
    e.id = i;
  });
  events.period = period;
  return { emitters, fish, events, period, sprites: makeSprites(events, ground) };
}

function hazeConfig(h = {}) {
  const c = h.current || [0.03, 0, 0],
    s = h.surge || { period: 9, peak: 0.2, heading: 0, phase: 0 };
  const peak = s.peak ?? 0.2,
    per = s.period || 9;
  return {
    cx: c[0],
    cz: c[2],
    om: TAU / per,
    amp: (peak * per) / TAU,
    sx: Math.cos(s.heading || 0),
    sz: Math.sin(s.heading || 0),
    ph: s.phase || 0,
    near: h.nearBed ?? 0.6,
    kh: h.kh ?? FINES.kh,
    kv: h.kv ?? FINES.kv,
    gain: h.gain ?? 1,
    carry: h.carry ?? 8,
    offset: typeof h.offset === 'function' ? h.offset : null,
  };
}

export function puffAt(e, t, o) {
  let age = t - e.t;
  if (e.period > 0) age = mod(age, e.period);
  if (age < 0 || age >= e.life) return false;
  const c = e.cfg;
  const dr = c.carry * (1 - Math.exp(-age / c.carry)) * c.near,
    th = e.throwD * (1 - Math.exp(-age / 0.5));
  let sx, sz;
  if (c.offset) {
    const a = c.offset(t),
      b = c.offset(t - age);
    sx = a[0] - b[0];
    sz = a[2] - b[2];
  } else {
    const d = c.amp * (Math.sin(c.om * t + c.ph) - Math.sin(c.om * (t - age) + c.ph));
    sx = d * c.sx;
    sz = d * c.sz;
  }
  const sh = Math.sqrt(e.s0 * e.s0 + 2 * c.kh * age),
    sv = Math.sqrt(e.sv0 * e.sv0 + 2 * c.kv * age);
  o[0] = e.p[0] + e.dir[0] * th + c.cx * dr + sx * c.near;
  o[2] = e.p[2] + e.dir[1] * th + c.cz * dr + sz * c.near;
  o[1] = e.bed + Math.max(0.02, 0.03 + e.h0 * (1 - Math.exp(-age / 0.4)) + 0.5 * sv - FINES.ws * age);
  o[3] = sh;
  o[4] = sv;
  o[5] = e.mass * ss(0, 0.25, age) * Math.exp(-age / 12) * (1 - ss(0.6 * e.life, e.life, age)) * c.gain;
  o[6] = age;
  return o[5] > 0;
}

const SPEC_EXT = 3 / (FINES.d * FINES.density);

export function hazeAt(events, t) {
  if (events && !Array.isArray(events)) events = events.events || [];
  const G = new Map(),
    o = new Float64Array(7);
  for (const e of events || []) {
    if (!puffAt(e, t, o)) continue;
    const k = e.cluster || 0;
    let g = G.get(k);
    if (!g) G.set(k, (g = new Float64Array(7)));
    const m = o[5];
    g[0] += m;
    g[1] += m * o[0];
    g[2] += m * o[1];
    g[3] += m * o[2];
    g[4] += m * (o[3] ** 2 + o[0] ** 2);
    g[5] += m * (o[4] ** 2 + o[1] ** 2);
    g[6] += m * (o[3] ** 2 + o[2] ** 2);
  }
  return [...G.keys()]
    .sort((a, b) => a - b)
    .map((id) => {
      const g = G.get(id),
        m = g[0],
        c = [g[1] / m, g[2] / m, g[3] / m];
      const s = [0, 1, 2].map((i) => Math.sqrt(Math.max(1e-6, g[4 + i] / m - c[i] ** 2)));
      const A = m * SPEC_EXT,
        ext = A / (Math.pow(TAU, 1.5) * s[0] * s[1] * s[2]);
      return { id, c, s, mass: m, ext, opacity: 1 - Math.exp(-A / (TAU * 0.5 * (s[0] + s[2]) * s[1])) };
    });
}

export const finesCrossSection = (kg) => kg * SPEC_EXT;

function makeSprites(events, ground) {
  let N = -1,
    R = 0,
    offs = null,
    slot = null;
  const o = new Float64Array(7);
  return (t, out, first, n) => {
    const E = events.length,
      life = E ? events[0].life : 1,
      per = E ? events[0].period : 0;
    if (n !== N) {
      N = n;
      const conc =
        per > 0
          ? Math.max(1, (E * life) / per)
          : Math.max(1, E * Math.min(1, life / Math.max(life, events[E - 1]?.t - events[0]?.t + life)));
      R = Math.max(1, Math.floor(n / (conc * 1.15)));
      R = Math.min(R, 64);
      const r = rng(99);
      offs = new Float32Array(Math.max(1, n) * 3);
      for (let i = 0; i < offs.length; i++) offs[i] = (r() + r() + r() - 1.5) * 2;
      const groups = Math.max(1, Math.floor(n / R)),
        busy = new Array(groups).fill(-1e9),
        start = new Array(groups).fill(1e9);
      slot = new Int32Array(E).fill(-1);
      events.forEach((e, j) => {
        for (let g = 0; g < groups; g++)
          if (e.t >= busy[g] + 0.3 && (!(per > 0) || e.t + e.life + 0.3 <= start[g] + per)) {
            slot[j] = g;
            busy[g] = e.t + e.life;
            start[g] = Math.min(start[g], e.t);
            break;
          }
      });
    }
    out.fill(0, first * 4, (first + n) * 4);
    for (let j = 0; j < E; j++) {
      const e = events[j],
        g = slot[j];
      if (g < 0) continue;
      if (!puffAt(e, t, o)) continue;
      const w = Math.min(1, (1.6 * finesCrossSection(o[5])) / (R * 0.04));
      const sh = Math.min(o[3], 0.22);
      for (let k = 0; k < R; k++) {
        const s = g * R + k,
          q = (first + s) * 4;
        const x = o[0] + offs[3 * s] * sh,
          z = o[2] + offs[3 * s + 2] * sh,
          b = ground(x, z);
        out[q] = x;
        out[q + 1] = b + Math.max(0.01, o[1] - e.bed + 0.8 * offs[3 * s + 1] * o[4]);
        out[q + 2] = z;
        out[q + 3] = w * (0.7 + 0.3 * ((k * 0.618) % 1));
      }
    }
  };
}
