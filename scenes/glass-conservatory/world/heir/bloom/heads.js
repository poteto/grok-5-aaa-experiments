import { rng, clamp, mix } from '../plant/util.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const q16 = (v) => (v > 32767 ? v - 65536 : v) / 32767;
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qax = (ax, t) => {
  const s = Math.sin(t / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(t / 2)];
};
const qrot = (q, v) => {
  const t = cross(q, v).map((x) => 2 * x),
    u = cross(q, t);
  return [v[0] + q[3] * t[0] + u[0], v[1] + q[3] * t[1] + u[1], v[2] + q[3] * t[2] + u[2]];
};
const qenc = (q) => {
  const l = Math.hypot(...q) * (q[3] < 0 ? -1 : 1);
  return [0, 1, 2].map((i) => Math.round(clamp(q[i] / l, -1, 1) * 32767) & 65535);
};

function glaze(K, S = 0.9) {
  const q = Math.max(K, 1e-4) / S,
    b = Math.sqrt(q * (q + 2)),
    a = 1 + q,
    e = Math.exp(-Math.min(b * S, 20)),
    e2 = e * e;
  return (1 - e2) / (a + b - (a - b) * e2);
}
const SHAPE = { red: [0.03, 1, 0.6], orange: [0.02, 0.3, 1] };
export const pigment = (kind, dose, white = 0.3) =>
  (SHAPE[kind] || SHAPE.red).map((s) => white * glaze(dose * s + 0.01));

export function redose(baked, dose, hold = 0) {
  if (!baked || !SHAPE[baked[0]]) return [1, 1, 1];
  const a = pigment(...baked),
    b = pigment(baked[0], dose, baked[2]);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    k = (lum(a) / lum(b)) ** hold;
  return a.map((v, i) => (b[i] / v) * k);
}

const AGE = { young: 0.32, half: 0.55, open: 0.8, old: 1.05 };

export function varyHeads(D, L, bin, V) {
  const S = D.S,
    groups = D.H.groups.filter((g) => g.bin === bin);
  if (!groups.length || !V) return D;
  const seen = new Map(),
    hasPetal = (id) => {
      if (seen.has(id)) return seen.get(id);
      const o = L.lib[id];
      let p = false;
      if (o) for (let i = 0; i < o.n && !p; i++) p = L.X[L.E[o.v0 + i] * 4] === 1;
      seen.set(id, p);
      return p;
    };
  const used = new Map();
  for (const g of groups)
    for (let r = g.r0; r < g.r0 + g.nr; r++) {
      const id = S.rec[r * 12];
      if (!used.has(id)) used.set(id, S.tint[S.rec[r * 12 + 9] * 8 + 3]);
    }
  const petals = [...used.keys()].filter(hasPetal).sort((a, b) => a - b);
  if (!petals.length) return D;
  let f0 = petals[0] - 2;
  while (f0 > petals[0] - 10 && hasPetal(f0 - 1)) f0--;
  const lib =
    f0 >= 0 &&
    f0 + 10 < L.lib.length &&
    !hasPetal(f0) &&
    !hasPetal(f0 + 1) &&
    [2, 3, 4, 5, 6, 7, 8, 9].every((i) => hasPetal(f0 + i)) &&
    petals[petals.length - 1] <= f0 + 10;
  let cell0 = 0;
  if (lib) {
    const o = L.lib[f0 + 3];
    for (let i = 0; i < o.n; i++) {
      const a = o.v0 + i;
      if (L.X[L.E[a] * 4] === 1) {
        cell0 = Math.min(7, (L.U[a * 2 + 1] * 8) | 0) * 8 + Math.min(7, (L.U[a * 2] * 8) | 0);
        break;
      }
    }
  }
  const young = used.get(f0 + 2) ?? cell0 + 1,
    old = used.get(f0 + 9) ?? cell0 + 2;
  const isFloret = (id) => (lib ? id >= f0 && id <= f0 + 10 : petals.includes(id));
  const baked = (D.H.drifts || []).find((d) => d.id === bin)?.dose;
  const rec = S.rec.slice(),
    spts = S.spts.slice(),
    tint = Array.from(S.tint),
    r = rng(V.seed || 5),
    out = new Map(),
    list = [];
  const deck = V.deck || [],
    size = V.size || [0.8, 1.1];
  let n = 0;
  for (const g of groups) {
    const bx = g.box,
      at = (A, o) => [0, 1, 2].map((k) => bx[k] + (A[o + k] / 65535) * bx[3 + k]);
    const stems = [];
    for (let s = g.s0; s < g.s0 + g.ns; s++) {
      const c = S.stem[s * 8],
        st = S.sstart[s];
      stems.push({
        st,
        r0: S.stem[s * 8 + 4] * 5e-5,
        P: Array.from({ length: c }, (_, i) => at(S.spts, (st + i) * 3)),
      });
    }
    const heads = [];
    for (const s of stems) {
      if (s.P.length !== 2) continue;
      if (s.r0 > 0.0015) heads.push({ base: s.P[0], hub: s.P[1], d: norm(sub(s.P[1], s.P[0])), stems: [], fl: [] });
      else if (heads.length) heads[heads.length - 1].stems.push(s);
    }
    const recs = [],
      fl = [];
    for (let i = g.r0; i < g.r0 + g.nr; i++) {
      const o = i * 12,
        x = q16(rec[o + 4]),
        y = q16(rec[o + 5]),
        z = q16(rec[o + 6]);
      const e = {
        o,
        id: rec[o],
        p: at(rec, o + 1),
        q: [x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))],
        s: rec[o + 7] / 8192,
      };
      recs.push(e);
      if (isFloret(e.id) && heads.length) fl.push(e);
    }
    const far = (e, h) => len(sub(e.p, add(h.hub, h.d, 0.02)));
    for (const e of fl) {
      e.h = -1;
      heads.forEach((h, j) => {
        for (const s of h.stems)
          if (len(sub(s.P[1], e.p)) < 0.002) {
            e.h = j;
            e.st = s;
          }
      });
    }
    let lo = 0;
    for (let i = 0; i < fl.length; i++) {
      const e = fl[i];
      if (e.h < 0) {
        let hi = heads.length - 1;
        for (let j = i + 1; j < fl.length; j++)
          if (fl[j].h >= 0) {
            hi = Math.max(lo, fl[j].h);
            break;
          }
        e.h = lo;
        for (let j = lo + 1; j <= hi; j++) if (far(e, heads[j]) < far(e, heads[e.h])) e.h = j;
      }
      lo = Math.max(lo, e.h);
      if (far(e, heads[e.h]) < 0.1) heads[e.h].fl.push(e);
    }
    for (const h of heads) {
      if (!h.fl.length) continue;
      let [stage, k0 = 1, tilt0 = 0, dose0 = 0, turn] = deck[n % Math.max(1, deck.length)] || ['open'];
      n++;
      if (stage === 'young' && h.fl.length > (V.youngMax ?? 40)) {
        stage = 'half';
        k0 = Math.max(k0, 0.92);
      }
      const k = clamp(k0 * mix(0.96, 1.04, r()), size[0], size[1]);
      const az = turn != null ? (turn * Math.PI) / 180 + (r() - 0.5) * 0.5 : r() * 6.283,
        to = [Math.sin(az), 0, Math.cos(az)];
      const side = norm(cross(h.d, to)),
        Q = qmul(qax(side, (tilt0 * Math.PI) / 180), qax(h.d, (r() - 0.5) * 3));
      const piv = h.hub,
        flat = mix(0.9, 1.12, r()),
        wide = 1 / Math.sqrt(flat);
      const X = norm(cross(h.d, [0.3, 0.1, 1])),
        Z = cross(h.d, X),
        oval = mix(0.93, 1.07, r());
      const shape = (v) => {
        const a = dot(v, h.d);
        return add(
          add(
            X.map((c) => c * dot(v, X) * wide * oval),
            Z,
            (dot(v, Z) * wide) / oval,
          ),
          h.d,
          a * flat,
        );
      };
      const move = (p, f = 1) => add(piv, qrot(Q, shape(sub(p, piv))), k * f);
      const dose = (V.dose ?? baked?.[1] ?? 3) + dose0 + (r() - 0.5) * (V.spread ?? 0.6),
        f = redose(baked, dose, V.hold ?? 0.6),
        gain = (V.gain ?? 1) * mix(0.96, 1.04, r());
      const warm = (r() - 0.5) * (V.warm ?? 0.1);
      const lag = r() * 6.283,
        lagK = mix(0.1, 0.3, r()),
        la = r() * 6.283,
        m = h.fl.length,
        A = (AGE[stage] ?? 0.78) + (r() - 0.5) * 0.08;
      const pull = new Map();
      h.fl.forEach((e, i) => {
        const u = (i + 0.5) / m,
          v = sub(e.p, piv),
          a = Math.atan2(dot(v, Z), dot(v, X)),
          dl = Math.atan2(Math.sin(a - lag), Math.cos(a - lag));
        let age = e.id - f0,
          reach = 1;
        const was = age;
        if (lib) {
          let t =
            A + 0.1 - u * 0.7 - lagK * Math.exp((-dl * dl) / 0.5) + (r() - 0.5) * 0.2 + 0.08 * Math.sin(a * 2 + la);
          if (t > 1.12) t = 0.95;
          age =
            t < -0.18
              ? 0
              : t < 0
                ? 1
                : t < 0.2
                  ? 2
                  : t < 0.82
                    ? was >= 3 && was <= 8
                      ? was
                      : r() < 0.1
                        ? 7 + ((r() * 2) | 0)
                        : 3 + ((r() * 4) | 0)
                    : t < 1.12
                      ? 9
                      : 10;
          if (age < 2 && was >= 2) reach = 0.92;
        }
        if (e.st) pull.set(e.st, reach);
        e.p = move(e.p, reach);
        e.q = qmul(Q, qmul(qax(norm([r() - 0.5, 0.2, r() - 0.5]), (r() - 0.5) * 0.25), e.q));
        e.s *= mix(1, k, 0.9);
        const t = rec[e.o + 9] * 8;
        let cell = S.tint[t + 3],
          j = 1;
        if (lib) {
          e.id = f0 + age;
          cell = age === 2 ? young : age === 9 ? old : -1;
          j = age < 3 ? 0.95 : age > 8 ? 1.06 : 1;
        }
        rec[e.o + 9] = tint.length / 8;
        const c = [
          S.tint[t] * f[0] * gain,
          S.tint[t + 1] * f[1] * gain * j * (1 + warm),
          S.tint[t + 2] * f[2] * gain * j * (1 - warm),
        ];
        tint.push(...c, cell, ...c, S.tint[t + 7]);
      });
      for (const s of h.stems) s.P = [move(s.P[0]), move(s.P[1], pull.get(s) ?? 1)];
      list.push({ plant: groups.indexOf(g), stage, k, dose, at: add(piv, qrot(Q, h.d), 0.03), n: m });
    }
    const nb = [bx[0] - 0.1, bx[1] - 0.1, bx[2] - 0.1, bx[3] + 0.2, bx[4] + 0.2, bx[5] + 0.2];
    const put = (A, o, p) => {
      for (let k = 0; k < 3; k++) A[o + k] = Math.round(clamp((p[k] - nb[k]) / nb[3 + k]) * 65535);
    };
    for (const e of recs) {
      rec[e.o] = e.id;
      put(rec, e.o + 1, e.p);
      rec.set(qenc(e.q), e.o + 4);
      rec[e.o + 7] = Math.round(clamp(e.s * 8192, 1, 65535));
    }
    for (const s of stems) s.P.forEach((p, i) => put(spts, (s.st + i) * 3, p));
    out.set(g, { ...g, box: nb });
  }
  return {
    H: { ...D.H, groups: D.H.groups.map((g) => out.get(g) || g) },
    S: { ...S, rec, spts, tint: Float32Array.from(tint) },
    heads: list,
  };
}
