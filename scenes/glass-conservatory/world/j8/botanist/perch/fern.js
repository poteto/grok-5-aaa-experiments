import {
  VS,
  TAU,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  nrm,
  mix,
  mix3,
  clamp,
  ss,
  rot,
  perp,
  P4,
  rng,
  wave,
  tab,
  resample,
  smooth,
} from './core.js';
import { pinnae, tagOf, ageOf } from './read.js';
import { template, refArea, COST } from './pinnule.js';

const TAPER = tab(
  [0, 0.08, 0.2, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1],
  [0.88, 1, 1, 0.98, 0.95, 0.88, 0.76, 0.6, 0.42, 0.22, 0.1],
);
let TMEAN = 0;
for (let i = 0; i < 50; i++) TMEAN += TAPER((i + 0.5) / 50) / 50;

const FORMS = {
  athyrium: {
    kind: 'athyrium',
    asp: 2.9,
    sweep: 0.6,
    fill: 0.95,
    hang: 0.22,
    droop: 0.1,
    form: { id: 'a', vee: 0.4, dome: 0.5, rib: 0.1, arch: 0.2, twist: 0.12, tooth: 0.1, curl: 0.25 },
  },
  dryopteris: {
    kind: 'dryopteris',
    asp: 2.7,
    sweep: 0.45,
    fill: 1.0,
    hang: 0.2,
    droop: 0.08,
    form: { id: 'd', vee: 0.34, dome: 0.55, rib: 0.12, arch: 0.18, twist: 0.08, tooth: 0.08, curl: 0.2 },
  },
  davallia: {
    kind: 'davallia',
    asp: 2.5,
    sweep: 0.65,
    fill: 0.95,
    hang: 0.2,
    droop: 0.08,
    form: { id: 'v', vee: 0.4, dome: 0.45, rib: 0.1, arch: 0.2, twist: 0.14, tooth: 0.12, curl: 0.3 },
  },
};

const tagAt = (age, tag) => clamp(age) + 128 + 2 * tag;
const NB = 6,
  KA = 12;

export function plan(F, o) {
  const g = F.g,
    r = rng(o.seed),
    S = FORMS[o.kind] || FORMS.athyrium,
    pins = pinnae(F);
  const form = {
    ...S.form,
    id: S.form.id + (o.relief ?? 1),
    vee: S.form.vee * (o.relief ?? 1),
    dome: S.form.dome * (o.relief ?? 1),
    arch: S.form.arch * (o.relief ?? 1),
  };
  const form2 = { ...form, id: form.id + 'b', twist: -form.twist * 1.6, arch: form.arch * 1.4, curl: form.curl * 1.8 };
  const form3 = { ...form, id: form.id + 'c', twist: form.twist * 2, arch: form.arch * 0.5, curl: -form.curl * 0.6 };
  const K = F.o.length - 1;
  const T0 = F.o.map((_, i) => nrm(sub(F.o[Math.min(K, i + 1)], F.o[Math.max(0, i - 1)])));
  const Nacc = F.o.map(() => [0, 0, 0]);
  for (const p of pins) {
    const i = Math.round(p.u * K);
    for (let j = -3; j <= 3; j++) {
      const q = i + j;
      if (q >= 0 && q <= K) Nacc[q] = mad(Nacc[q], p.n, p.area);
    }
  }
  let lastN = F.n;
  const N0 = Nacc.map((n, i) => {
    if (len(n) > 1e-9) lastN = nrm(n);
    return perp(lastN, T0[i]);
  });
  {
    const f0 = Nacc.findIndex((n) => len(n) > 1e-9);
    for (let i = 0; i < f0; i++) N0[i] = perp(N0[f0], T0[i]);
  }
  const O = F.o,
    T = T0,
    Nf = N0;
  const at = (u) => {
    const x = clamp(u) * K,
      i = Math.min(K - 1, x | 0),
      w = x - i,
      t = nrm(mix3(T[i], T[i + 1], w));
    return { p: mix3(O[i], O[i + 1], w), T: t, N: perp(mix3(Nf[i], Nf[i + 1], w), t) };
  };
  const tg = tagOf(F.ex[1]),
    age = ageOf(F.ex[1]);
  let tag = -1,
    tagP = -1;
  if (tg >= 1000 && tg < 1500) {
    tag = tg;
    const look = ((tg - 1000) / 32) | 0;
    tagP = look & 2 ? tg : tg + 64;
    if (look & 2) tag = tg - 64;
  } else if (o.veins) {
    const tile = Math.round(clamp(o.age ?? age) * 15 * 0.6);
    tag = 1000 + tile + 32 * (o.veins > 1 ? 8 : 4) + (o.firm ? 32 : 0);
    tagP = tag + 64;
  }
  const exY = tag >= 0 ? tagAt(age, tag) : F.ex[1],
    exP = tag >= 0 ? tagAt(age, tagP) : F.ex[1];
  const u0 = Math.min(...pins.map((p) => p.u)),
    Lmax = Math.max(...pins.map((p) => p.L));
  const wv = [wave(r), wave(r)],
    wv2 = [wave(r), wave(r)];
  const ev = o.event ?? (r() < 0.45 ? Math.floor(pins.length * r.r(0.25, 0.7)) : -1),
    evKind = r();
  const tone = o.tone || [1, 1, 1],
    calm = o.calm ?? 0.6;
  const out = {
    F,
    S,
    form,
    form2,
    form3,
    at,
    pins: [],
    tag,
    exY,
    exP,
    o,
    u0,
    Lmax,
    count: 0,
    r0: clamp(F.L * 0.0042, 0.0014, 0.003) * (o.stalk ?? 1),
  };
  const side = pins.map((p) => {
    const f = at(p.u),
      A = cross(f.N, f.T);
    return dot(sub(p.tip, p.base), A) >= 0 ? 1 : -1;
  });
  const loose = o.loose ?? 1,
    calmK = o.calmK ?? 1,
    droopK = (o.droop ?? 1) * S.droop,
    sweepF = (o.sweep ?? 1) * r.r(0.85, 1.2),
    sickle = (o.sickle ?? 0.06) * r.r(0.3, 1.6),
    pitchF = (o.pitch ?? 1) * r.r(0.93, 1.08),
    swell = template(S.kind, 2, form, Math.round(S.asp * 2)).swell;
  const mid = o.mid ?? 0,
    px = o.px ?? 0.0008,
    wv3 = [wave(r), wave(r)],
    wv4 = [wave(r), wave(r)];
  const hand = r() < 0.5 ? -1 : 1,
    wv5 = [wave(r), wave(r)],
    tph = r() * 6;
  const lay = new Map();
  let gainA = 1;
  if (mid > 0) {
    let all = 0,
      kept = 0;
    for (const sd of [-1, 1]) {
      const S1 = pins
        .map((p, i) => i)
        .filter((i) => side[i] === sd)
        .sort((i, j) => pins[i].u - pins[j].u);
      const body = S1.filter(
        (i) => (pins[i].u - u0) / (1 - u0) < 0.72 && dot(nrm(sub(pins[i].tip, pins[i].base)), at(pins[i].u).T) < 0.9,
      );
      const drop = Math.min(0.3, (o.thin ?? 0) * mid);
      let acc = r() * 0.8 + 0.3;
      const keep = [];
      for (const i of body) {
        all += pins[i].area;
        acc += drop;
        if (drop > 0 && acc >= 1 && keep.length && i !== body[body.length - 1]) {
          acc -= 1 + r() * 0.4 - 0.2;
          lay.set(i, null);
          continue;
        }
        keep.push(i);
        kept += pins[i].area;
      }
      if (keep.length < 3) continue;
      const ua = pins[body[0]].u,
        ub = pins[body[body.length - 1]].u,
        w = [0];
      for (let k = 1; k < keep.length; k++) {
        const x = k / keep.length;
        w.push(
          Math.max(
            0.55,
            1 +
              mid * (o.uneven ?? 1) * (0.32 * wv3[sd > 0 ? 1 : 0](x * 5) + r.s(0.22)) +
              (r() < 0.1 * mid ? 0.3 * mid : 0),
          ),
        );
      }
      const tot = w.reduce((s, v) => s + v, 0);
      let q = 0;
      keep.forEach((i, k) => {
        q += w[k];
        const even = ua + ((ub - ua) * q) / tot;
        lay.set(i, drop > 0 ? even : mix(pins[i].u, even, Math.min(1, mid)));
      });
    }
    gainA = kept > 0 ? Math.min(1.3, Math.pow(all / kept, o.regain ?? 0.75)) : 1;
  }
  const TW = new Float32Array(pins.length);
  if (mid > 0) {
    let m = 0,
      wsum = 0;
    pins.forEach((p, i) => {
      const x = clamp((p.u - u0) / Math.max(0.05, 1 - u0)),
        si = side[i] > 0 ? 1 : 0;
      TW[i] = Math.tanh(3 * (Math.sin(x * 9 + tph + si * 1.7) * 0.6 + wv5[si](x * 6) * 0.8)) + r.s(0.3);
      m += TW[i] * p.area;
      wsum += p.area;
    });
    m /= wsum || 1;
    for (let i = 0; i < TW.length; i++) TW[i] = (TW[i] - m) * hand + (o.bias ?? 0);
  }
  pins.forEach((p, i) => {
    const sd = side[i],
      x = clamp((p.u - u0) / Math.max(0.05, 1 - u0)),
      si = sd > 0 ? 1 : 0;
    if (lay.get(i) === null) return;
    const g1 = wv[si](x * 4),
      g2 = wv2[si](x * 5),
      g3 = wv3[si](x * 3.5),
      g4 = wv4[si](x * 7);
    const f0 = at(p.u),
      c0 = nrm(sub(p.tip, p.base));
    const apex = (i === pins.length - 1 && dot(c0, f0.T) > 0.93) || (p.nc === 1 && p.u > 0.9 && dot(c0, f0.T) > 0.85);
    const own = r.s(0.5) * loose,
      free = apex ? 0 : mid * (1 - ss(0.6, 0.95, x));
    const u = lay.get(i) ?? p.u,
      f = at(u);
    const swing = free * (0.1 * g3 + r.s(0.07)) * sd,
      lk = apex ? 1 : 1 + free * (0.05 * g1 + r.s(0.04));
    const b0 = f0.p,
      place = (q) => add(f.p, mul(rot(sub(q, b0), f.N, swing), lk));
    const P0 = free ? p.pts.map(place) : p.pts,
      chord = nrm(sub(P0[NB], P0[0])),
      pL = p.L * lk;
    const dr = droopK * (0.6 + (0.4 * p.L) / Lmax) * (1 + 0.3 * loose * g1) * (apex ? 0.5 : 1);
    const bend = apex ? 0 : sickle * pL * (1 + 0.6 * g2 + free * 0.5 * g4),
      dr2 = dr * Math.max(0.2, 1 + own * 0.6);
    const size = clamp(pL / 0.13, 0.35, 1.25),
      bow = free * size * px * (o.bow ?? 14) * clamp(1 + 0.3 * g4 + r.s(0.2), 0.7, 1.4),
      bs = Math.sin(x * 11 + tph * 2 + si * 2.3) + 0.6 * g4 > (o.rise ?? 0.35) ? -0.8 : 1;
    let pts = P0.map((q, k) => {
      const a = k / NB,
        w = dr2 * pL * a * a,
        b = bend * a * a,
        c = bow * bs * (a * a - 0.25 * Math.sin(Math.PI * a)),
        dn = bs > 0 ? 0.3 * c : 0,
        cn = bs > 0 ? 0.8 * c : c;
      return [
        q[0] - f.N[0] * (w * 0.5 + cn) + f.T[0] * b,
        Math.min(q[1], q[1] - w * 0.6 - f.N[1] * w * 0.5 + f.T[1] * b) - dn - f.N[1] * cn,
        q[2] - f.N[2] * (w * 0.5 + cn) + f.T[2] * b,
      ];
    });
    const hook = (o.curl || 0) * ss(0.4, 0.9, x);
    const R = resample(o.strips ? pts : smooth(pts, 3), KA),
      L = R.L;
    if (hook > 0.05) {
      const q = [R.o[0]];
      let ang = 0;
      const ax = nrm(cross(chord, mul(f.N, -1)));
      for (let k = 1; k <= KA; k++) {
        const a = k / KA;
        if (a > 0.6) ang += hook * 0.75 * ss(0.6, 1, a);
        q.push(add(q[k - 1], rot(sub(R.o[k], R.o[k - 1]), ax, ang)));
      }
      R.o = q;
    }
    const fr = new Float32Array((KA + 1) * 12);
    const fs = dot(cross(f.N, chord), f.T) >= 0 ? 1 : -1,
      shingle = (o.shingle ?? 0.12) * fs;
    const tw2 = clamp(free * (o.twist ?? 0.6) * fs * TW[i], -0.7, 0.7);
    let tw = (o.ptwist ?? 0.12) * (g2 + own * 0.8) + (i === ev && evKind < 0.5 ? 0.6 * (r() < 0.5 ? -1 : 1) : 0);
    for (let k = 0; k <= KA; k++) {
      const a = k / KA,
        t = nrm(sub(R.o[Math.min(KA, k + 1)], R.o[Math.max(0, k - 1)]));
      const b = a * NB,
        bi = Math.min(NB - 1, b | 0);
      let n = nrm(mix3(mix3(p.nrms[bi], p.nrms[bi + 1], b - bi), f.N, o.even ?? 0.35));
      if (hook > 0.05 && k > 0)
        n = nrm(mix3(n, [fr[(k - 1) * 12 + 9], fr[(k - 1) * 12 + 10], fr[(k - 1) * 12 + 11]], ss(0.5, 0.7, a)));
      let A = perp(cross(n, t), t);
      A = rot(A, t, shingle + tw * a * a * (i === ev ? 1.5 : 1) + tw2 * (0.35 + 0.65 * a));
      n = cross(t, A);
      fr.set([...R.o[k], ...t, ...A, ...n], k * 12);
    }
    const fwd = dot([fr[6 * 12 + 6], fr[6 * 12 + 7], fr[6 * 12 + 8]], f.T) >= 0 ? 1 : -1;
    const target = p.area * (o.area ?? 1) * (lay.has(i) ? gainA : 1) * (lk === 1 ? 1 : lk * (0.5 + 0.5 * lk));
    const fillA = refArea(S.kind) / 2;
    const fill0 = S.fill * (o.fill ?? 1),
      cover = fill0 * fillA * 1.05;
    let hw = target / (2 * L * TMEAN * cover);
    const slim = 1 - (o.slim ?? 0.1) * Math.min(1.3, free);
    if (p.hw > 0.003)
      hw =
        clamp(
          mix(hw, p.hw * (o.reach ?? 0.92) * (0.5 + 0.5 * lk) * (lay.has(i) ? Math.sqrt(gainA) : 1), 0.6),
          hw * 0.85,
          hw * 1.25,
        ) * slim;
    hw = Math.min(hw, L * 0.22);
    const deep = hw / slim > (o.deep ?? 0.0165);
    const fill = clamp((fill0 * (target / (2 * L * TMEAN * cover))) / hw, 0.6, deep ? 1.0 : 1.12);
    const col = mix3(p.col, F.col, calm),
      kk = 1 + 0.03 * g1;
    const hang0 = clamp(mix(S.hang, clamp(p.hang, 0, 0.5), 0.3), 0.1, 0.5) * (o.hang ?? 1),
      fk = (o.fold ?? 0.5) * (0.85 + 0.3 * g3),
      hang1 = mix(hang0, g2 > (o.over ?? 0.4) ? fk : -fk, Math.min(1, free));
    const Q = {
      p,
      i,
      x,
      sd,
      L,
      hw,
      fr,
      kind: deep ? 'deep' : S.kind,
      asp: deep ? 8 : Math.round(S.asp * 2),
      fwd,
      apex,
      target,
      list: [],
      col: [col[0] * tone[0] * kk, col[1] * tone[1] * kk, col[2] * tone[2] * kk],
      gain:
        mix(p.gain, F.gain, o.calmG ?? 0.3) +
        (o.gain || 0) +
        (o.cav ?? 0.12) *
          (o.shade ?? 1) *
          Math.min(1.3, mid) *
          (-0.45 * bs * Math.min(1, bow / (12 * px)) - 0.5 * (1 - ss(0, 0.35, x))),
      tw2,
      bow,
      grad: 1 + (o.grad ?? 0.8) * Math.min(1.3, free),
      tr: clamp(mix(p.tr, F.tr, calm) * (o.tr ?? 1) * mix(0.94, 1.1, x), 0.05, 1.2),
      z: p.ex[2],
      mode: p.ex[0],
      hang: hang1,
      v0: p.v1 > 1.01 || p.v0 < 0 ? 0.14 : clamp(p.v0, 0, 0.4),
      v1: p.v1 > 1.01 ? 0.64 : clamp(p.v1, 0.5, 1),
      us: p.uv > 1 ? 0.36 : clamp(p.uv * 2.6, 0.3, 0.46),
    };
    if (o.strips) {
      out.pins.push(Q);
      out.count += 1;
      return;
    }
    const asp = (deep ? 3.6 : S.asp) * (o.asp ?? 1),
      pitch0 =
        Math.max(
          o.minPitch ?? 0.0055,
          Math.max(((hw * 1.15) / asp / Math.max(0.8, fill)) * 1.1, L * (deep ? 0.045 : 0.055)),
        ) * pitchF;
    const end = apex ? 0.7 : clamp(1 - Math.max(0.18, (2.6 * pitch0) / L), 0.62, 0.82);
    let np = Math.round((L * end) / pitch0);
    np = clamp(np, 0, 30);
    if (np < 3 || hw < 0.0035) {
      Q.solid = true;
      out.pins.push(Q);
      out.count += 1;
      return;
    }
    const qs = [];
    {
      let q = 0.02;
      const w = [];
      while (q < end) {
        w.push(q);
        q += (pitch0 / L) * mix(1, 0.75, ss(0.45, 1, q)) * (1 + 0.1 * wv2[si](q * 6 + i));
      }
      qs.push(...w);
    }
    const n = qs.length;
    Q.n = n;
    const lift = i === ev && evKind >= 0.5 ? Math.floor(n * r.r(0.2, 0.5)) : -9;
    let area = 0;
    for (const e of [-1, 1])
      for (let j = 0; j < n; j++) {
        const gap = (j < n - 1 ? qs[j + 1] - qs[j] : qs[j] - qs[j - 1]) * L;
        const q = qs[j] + ((e > 0 ? 0.45 : 0.1) * gap) / L;
        if (q > end + 0.02) continue;
        const tp = TAPER(q),
          sw =
            S.sweep * sweepF * (1 + 0.1 * g1 + 0.25 * free * g4) +
            0.6 * q * q +
            0.12 * loose * wv2[1 - si](j * 0.25 + i * 7 + e * 3);
        const asym = 1 + (e === fwd ? (j === 0 ? 0.2 : 0.07) : -0.04) * (1 - q) + e * p.asym * 0.5;
        const reach = hw * tp * asym * (1 + r.s(0.035) + 0.05 * loose * wv[si](j * 0.4 + i * 5 + e * 7));
        const ln = reach * Math.sqrt(1 + sw * sw) * 0.98;
        const wid = Math.min((gap * fill) / Math.sqrt(1 + sw * sw * 0.6), ln / (asp * 0.8));
        const gg = wv[1 - si](j * 0.3 + i * 3 + e * 11);
        let tilt = ((o.tilt ?? 0.12) + 0.12 * gg + r.s(0.04)) * calmK;
        if (e === 1 && j >= lift && j < lift + 4) tilt += 0.45;
        const miss = o.wear && r() < o.wear * 0.08;
        const it = {
          q,
          e,
          ln: miss ? ln * 0.6 : ln,
          w: wid / 2,
          sw,
          tilt,
          tp,
          alt: gg > 0.3 ? 1 : gg < -0.35 ? 2 : 0,
          k: 1 + 0.025 * gg,
          rise: 0.1 * gg * calmK + hook * 0.3 * ss(0.4, 0.8, q),
        };
        if (miss && r() < 0.5) continue;
        area += refArea(Q.kind) * it.ln * it.w;
        Q.list.push(it);
      }
    Q.tw = hw * TAPER(end) * 0.95;
    const tailA = 2 * Q.tw * L * (1 - end + 0.02) * 0.42;
    const webA = L * end * hw * 0.22;
    const s = clamp((target / (1 + (swell - 1) * 0.3) - tailA - webA) / Math.max(area, 1e-9), 0.55, 1.6),
      sl = clamp(Math.pow(s, s > 1 ? (free ? 0.35 : 0.6) : 0.4), 0.85, 1.25),
      sw2 = clamp(s / sl, 0.7, Math.max(1, ((deep ? 1.05 : 1.15) * (free ? 1.12 : 1)) / fill));
    for (const it of Q.list) {
      it.ln *= sl;
      it.w = Math.min(it.w * sw2, it.ln / (asp * (free ? 0.68 : 0.75)) / 2);
    }
    Q.tw *= sl;
    Q.end = end;
    Q.pitch = pitch0;
    Q.scale = s;
    out.count += Q.list.length + 1;
    out.pins.push(Q);
  });
  out.scales = [];
  const ns = Math.round(26 * (o.scales ?? 1));
  for (let i = 0; i < ns; i++) {
    const u = Math.pow(r(), 1.6) * Math.min(0.6, u0 + 0.25);
    out.scales.push({
      u,
      a: u > u0 * 0.7 ? (i & 1 ? 1 : -1) * r.r(1.0, 2.2) : i * 2.39996 + r(),
      l: r.r(0.005, 0.011) * (1 - u),
      w: r.r(0.0008, 0.0015),
      k: r.r(0.8, 1.2),
      lift: r.r(0.25, 0.6),
    });
  }
  return out;
}

function frame(FR, Q, a) {
  const x = clamp(a) * KA,
    i = x < KA ? x | 0 : KA - 1,
    w = x - i,
    f = Q.fr,
    o = i * 12;
  for (let k = 0; k < 12; k++) FR[k] = f[o + k] + (f[o + 12 + k] - f[o + k]) * w;
  if (a > 1) {
    const d = (a - 1) * Q.L;
    FR[0] += FR[3] * d;
    FR[1] += FR[4] * d;
    FR[2] += FR[5] * d;
  }
  return FR;
}

function windAt(M, Q, a) {
  const p = Q.p,
    b = clamp(a) * NB,
    i = Math.min(NB - 1, b | 0),
    w = b - i,
    A = p.winds[i],
    B = p.winds[i + 1],
    s = M.st;
  s[4] = A[0] + (B[0] - A[0]) * w;
  s[5] = A[1];
  s[6] = A[2] + (B[2] - A[2]) * w;
  s[7] =
    A[3] === B[3]
      ? A[3]
      : Math.floor(A[3] * 15.999) === Math.floor(B[3] * 15.999) && A[3] < 1
        ? A[3] + (B[3] - A[3]) * w
        : A[3];
  s[12] = p.reps[w < 0.5 ? i : i + 1];
}

function stamp(M, T, ox, oy, oz, X, Y, Z, hw, ln, keep, k0, g0, g1, cav, t0 = 0) {
  const D = T.D,
    b = M.n,
    s = M.st,
    kk = 1 - keep,
    X0 = X[0],
    X1 = X[1],
    X2 = X[2],
    Y0 = Y[0],
    Y1 = Y[1],
    Y2 = Y[2],
    Z0 = Z[0],
    Z1 = Z[1],
    Z2 = Z[2];
  const UV = M.uvs,
    mode = UV[0],
    u0 = UV[1],
    u1 = UV[2],
    u2 = UV[3],
    u3 = UV[4],
    u4 = UV[5];
  M.room(T.n, T.I.length);
  const O = M.d,
    c0 = s[0] * k0,
    c1 = s[1] * k0,
    c2 = s[2] * k0,
    gb = s[3] + g0,
    gd = g1 - g0,
    w0 = s[4],
    w1 = s[5],
    w2 = s[6],
    w3 = s[7],
    e0 = s[8],
    e1 = s[9],
    e2 = s[10],
    e3 = s[11],
    sr = s[12];
  for (let i = 0, d = 0, o = b * VS; i < T.n; i++, d += 8, o += VS) {
    const t = D[d + 1],
      x = D[d] * hw,
      y = t * ln,
      z = D[d + 2] * hw,
      ac = D[d + 6];
    let nx = D[d + 3] * kk,
      ny = D[d + 4] * kk,
      nz = D[d + 5] * kk + keep;
    const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx *= il;
    ny *= il;
    nz *= il;
    O[o] = ox + X0 * x + Y0 * y + Z0 * z;
    O[o + 1] = oy + X1 * x + Y1 * y + Z1 * z;
    O[o + 2] = oz + X2 * x + Y2 * y + Z2 * z;
    O[o + 3] = X0 * nx + Y0 * ny + Z0 * nz;
    O[o + 4] = X1 * nx + Y1 * ny + Z1 * nz;
    O[o + 5] = X2 * nx + Y2 * ny + Z2 * nz;
    if (mode === 0) {
      const p = 0.5 + 0.5 * ac;
      O[o + 6] = u0 + 0.9 * (p < 0 ? 0 : p > 1 ? 1 : p);
      O[o + 7] = u1 + 0.9 * (t > 1 ? 1 : t);
    } else {
      const q = u0 + t * 0.06,
        p = 0.12 + t * u4 + ac * 0.04;
      O[o + 7] = u1 + u2 * (q > 1 ? 1 : q);
      O[o + 6] = 0.5 + u3 * (p < 0.05 ? 0.05 : p > 1.05 ? 1.05 : p);
    }
    O[o + 8] = c0;
    O[o + 9] = c1;
    O[o + 10] = c2;
    O[o + 11] = gb + gd * t + cav * D[d + 7];
    O[o + 12] = w0;
    O[o + 13] = w1;
    O[o + 14] = w2;
    O[o + 15] = w3;
    O[o + 16] = e0;
    O[o + 17] = e1;
    O[o + 18] = e2;
    O[o + 19] = t0 ? t0 * (0.9 + 0.22 * t) : e3;
    O[o + 20] = sr;
  }
  M.n += T.n;
  const flip = (X1 * Y2 - X2 * Y1) * Z0 + (X2 * Y0 - X0 * Y2) * Z1 + (X0 * Y1 - X1 * Y0) * Z2 < 0,
    I = T.I,
    J = M.I;
  let n = M.ni;
  if (flip)
    for (let i = 0; i < I.length; i += 3) {
      J[n++] = b + I[i];
      J[n++] = b + I[i + 2];
      J[n++] = b + I[i + 1];
    }
  else for (let i = 0; i < I.length; i++) J[n++] = b + I[i];
  M.ni = n;
  M.area += T.area * T.swell * hw * ln;
}
const cellU = (q, e) => 2 * Math.round(clamp(q) * 31) + (e > 0 ? 1 : 0) + 0.05,
  cellV = (tp) => clamp(Math.round((tp - 0.4) / 0.2), 0, 3) + 0.05;
const cell = (q, e, tp) => {
  const cu = cellU(q, e),
    cv = cellV(tp);
  return (ac, t, c) => (c ? cv + 0.9 * clamp(t) : cu + 0.9 * clamp(0.5 + 0.5 * ac));
};
const setCell = (UV, q, e, tp) => {
  UV[0] = 0;
  UV[1] = cellU(q, e);
  UV[2] = cellV(tp);
};

export const pinCost = (Q, grade) =>
  grade >= 5
    ? 26
    : Q.solid
      ? grade <= 2
        ? 34
        : grade <= 3
          ? 18
          : 6
      : Q.list.length *
          COST[grade] *
          (grade < 1 ? 0.85 : 0.95) *
          (Q.kind === 'deep' && (grade === 0 || grade === 2) ? 1.2 : 1) +
        (grade <= 1 ? 70 : 30);

export function emit(M, P, lod) {
  const { F, o, S } = P,
    s = M.st,
    g = F.g,
    UV = M.uvs,
    X = [0, 0, 0],
    Y = [0, 0, 0],
    Z = [0, 0, 0];
  const grade0 = lod.grade,
    merge = lod.merge || 1,
    keep = lod.keep ?? 0.3,
    cav = o.cav ?? 0.12;
  rachis(M, P, grade0);
  for (const Q of P.pins) {
    const grade = Math.min(5, grade0 + (Q.grade || 0));
    M.leaf = true;
    M.col(Q.col);
    s[3] = Q.gain;
    if (Q.solid || grade >= 5) {
      strip(M, P, Q, grade);
      continue;
    }
    M.ex(Q.mode, P.exP, Q.z, Q.tr * 0.7);
    {
      const segs = grade <= 1 ? 6 : grade <= 2 ? 4 : 3,
        cw = Math.max(0.0006, Q.hw * 0.1);
      let pa = -1;
      const ridge = grade <= 1;
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * (Q.end + 0.02),
          f = frame(M.fr, Q, a),
          w = cw * (1 - 0.4 * a) * Math.min(1, 0.5 + a * 8) + Q.tw * 0.4 * ss(0.55, Q.end, a);
        windAt(M, Q, a);
        const v = Q.v0 + (Q.v1 - Q.v0) * a,
          h = ridge ? cw * 0.7 * (1 - 0.5 * a) : 0;
        const A = M.v(
          f[0] - f[6] * w,
          f[1] - f[7] * w,
          f[2] - f[8] * w,
          f[9] - f[6] * 0.7 * !!ridge,
          f[10] - f[7] * 0.7 * !!ridge,
          f[11] - f[8] * 0.7 * !!ridge,
          0.46,
          v,
          1,
          -cav,
        );
        if (ridge) M.v(f[0] + f[9] * h, f[1] + f[10] * h, f[2] + f[11] * h, f[9], f[10], f[11], 0.5, v, 1.2, 0);
        M.v(
          f[0] + f[6] * w,
          f[1] + f[7] * w,
          f[2] + f[8] * w,
          f[9] + f[6] * 0.7 * !!ridge,
          f[10] + f[7] * 0.7 * !!ridge,
          f[11] + f[8] * 0.7 * !!ridge,
          0.54,
          v,
          1,
          -cav,
        );
        if (pa >= 0) {
          M.q(pa, pa + 1, A + 1, A);
          if (ridge) M.q(pa + 1, pa + 2, A + 2, A + 1);
        }
        pa = A;
      }
    }
    M.ex(Q.mode, P.exY, Q.z, Q.tr);
    const asp = Q.asp,
      kind = Q.kind;
    const L = Q.list;
    let cnt = [0, 0];
    const TA = template(kind, Math.min(4, grade), P.form, asp),
      TB = template(kind, Math.min(4, grade), P.form2, asp),
      TC = template(kind, Math.min(4, grade + 1), P.form, asp),
      TD = template(kind, Math.min(4, grade), P.form3, asp),
      tagged = P.tag >= 0;
    for (let j = 0; j < L.length; j++) {
      const it = L[j];
      let w = it.w,
        q = it.q;
      if (merge > 1) {
        const c = cnt[it.e > 0 ? 1 : 0]++;
        if (c % merge) continue;
        let tot = 0,
          m = 0;
        for (let k = j; k < Math.min(L.length, j + merge) && L[k].e === it.e; k++) {
          tot += L[k].w * L[k].ln;
          m++;
        }
        w = (tot / it.ln) * (lod.trim ?? 0.92);
        q += ((m - 1) * 0.5 * Q.pitch) / Q.L;
      }
      const f = frame(M.fr, Q, q);
      windAt(M, Q, q);
      const Tx = f[3],
        Ty = f[4],
        Tz = f[5],
        Ax = f[6] * it.e,
        Ay = f[7] * it.e,
        Az = f[8] * it.e,
        Nx = f[9],
        Ny = f[10],
        Nz = f[11];
      const hg = Q.hang - it.rise;
      let yx = Ax + Tx * it.sw - Nx * hg,
        yy = Ay + Ty * it.sw - Ny * hg,
        yz = Az + Tz * it.sw - Nz * hg;
      let l = 1 / Math.sqrt(yx * yx + yy * yy + yz * yz);
      yx *= l;
      yy *= l;
      yz *= l;
      const d = Tx * yx + Ty * yy + Tz * yz;
      let xx = Tx - yx * d,
        xy = Ty - yy * d,
        xz = Tz - yz * d;
      l = 1 / Math.sqrt(xx * xx + xy * xy + xz * xz);
      xx *= l;
      xy *= l;
      xz *= l;
      let zx = xy * yz - xz * yy,
        zy = xz * yx - xx * yz,
        zz = xx * yy - xy * yx;
      if (zx * Nx + zy * Ny + zz * Nz < 0) {
        zx = -zx;
        zy = -zy;
        zz = -zz;
      }
      const ct = Math.cos(it.tilt),
        st = Math.sin(it.tilt);
      X[0] = xx * ct + zx * st;
      X[1] = xy * ct + zy * st;
      X[2] = xz * ct + zz * st;
      Z[0] = zx * ct - xx * st;
      Z[1] = zy * ct - xy * st;
      Z[2] = zz * ct - xz * st;
      Y[0] = yx;
      Y[1] = yy;
      Y[2] = yz;
      const gr = grade < 3 && (it.tp < 0.6 || it.ln < 0.009 || (grade < 1 && it.ln < 0.014)) ? grade + 1 : grade;
      const T = gr > grade ? TC : it.alt === 1 ? TB : it.alt ? TD : TA;
      const off = Q.hw * 0.04,
        k = it.k;
      if (tagged) setCell(UV, q, it.e, it.tp);
      else {
        UV[0] = 1;
        UV[1] = q;
        UV[2] = Q.v0;
        UV[3] = Q.v1 - Q.v0;
        UV[4] = it.e * Q.us;
        UV[5] = it.tp * 0.88;
      }
      stamp(
        M,
        T,
        f[0] + Ax * off,
        f[1] + Ay * off,
        f[2] + Az * off,
        X,
        Y,
        Z,
        w,
        it.ln,
        keep,
        k,
        -cav * 0.7 + (q - 0.4) * cav * Q.grad,
        cav * 0.6 + (q - 0.4) * cav * Q.grad,
        cav * 0.6,
        gr <= 2 ? Q.tr : 0,
      );
    }
    {
      const a0 = Q.end - 0.02,
        lobes = grade <= 1 ? 5 : grade <= 2 ? 4 : grade === 3 ? 2 : 1,
        n = lobes * 2;
      s[11] = Q.tr;
      windAt(M, Q, 1);
      if (tagged) setCell(UV, 0.95, 1, 0.6);
      else {
        UV[0] = 2;
        UV[2] = Q.v0 + (Q.v1 - Q.v0) * 0.82;
        UV[3] = (Q.v1 - Q.v0) * 0.18;
        UV[4] = 0.22;
      }
      const uv = (ac, t, c) =>
        UV[0] === 0 ? (c ? UV[2] + 0.9 * t : UV[1] + 0.9 * (0.5 + 0.5 * ac)) : c ? UV[2] + UV[3] * t : 0.5 + ac * UV[4];
      let pa = -1;
      const lob = lobes > 1 ? 0.5 : 0.8;
      for (let j = 0; j < n; j++) {
        const t = j / n,
          crest = j & 1,
          a = a0 + (1.02 - a0) * t,
          f = frame(M.fr, Q, a);
        const w = Q.tw * (1 - t * 0.92) * (crest ? 1.05 : lob) * (j === 0 ? 1.3 : 1),
          h = w * Q.hang,
          sh = crest ? w * 0.9 : 0,
          dg = cav * (0.4 + 0.4 * t);
        const A = M.v(
          f[0] - f[6] * w - f[9] * h + f[3] * sh,
          f[1] - f[7] * w - f[10] * h + f[4] * sh,
          f[2] - f[8] * w - f[11] * h + f[5] * sh,
          f[9] - f[6] * 0.35,
          f[10] - f[7] * 0.35,
          f[11] - f[8] * 0.35,
          uv(-1, t, 0),
          uv(-1, t, 1),
          1,
          dg,
        );
        M.v(f[0], f[1], f[2], f[9], f[10], f[11], uv(0, t, 0), uv(0, t, 1), 1, dg - cav * 0.3);
        M.v(
          f[0] + f[6] * w - f[9] * h + f[3] * sh,
          f[1] + f[7] * w - f[10] * h + f[4] * sh,
          f[2] + f[8] * w - f[11] * h + f[5] * sh,
          f[9] + f[6] * 0.35,
          f[10] + f[7] * 0.35,
          f[11] + f[8] * 0.35,
          uv(1, t, 0),
          uv(1, t, 1),
          1,
          dg,
        );
        if (pa >= 0) {
          M.q(pa, pa + 1, A + 1, A);
          M.q(pa + 1, pa + 2, A + 2, A + 1);
        }
        pa = A;
      }
      const f = frame(M.fr, Q, 1.02),
        t = M.v(f[0], f[1], f[2], f[9], f[10], f[11], uv(0, 1, 0), uv(0, 1, 1), 1, cav * 0.8);
      M.t(pa, pa + 1, t);
      M.t(pa + 1, pa + 2, t);
    }
  }
}

function strip(M, P, Q, grade) {
  const s = M.st,
    cav = P.o.cav ?? 0.12;
  const n = Q.solid ? (grade <= 2 ? 8 : grade <= 3 ? 4 : 2) : (P.o.lobes ?? 6);
  const tagged = P.tag >= 0;
  M.ex(Q.mode, tagged ? P.exY : P.exP, Q.z, Q.tr);
  const uvf = tagged
    ? cell(Q.apex ? Q.x : 0.5, Q.sd, 0.8)
    : (ac, t, c) => (c ? Q.v0 + (Q.v1 - Q.v0) * t : 0.5 + ac * Q.us);
  const lob = n >= 4 ? 0.62 : 1,
    mean = (1 + lob) / 2,
    w0 = (Q.target / (2 * Q.L * TMEAN * mean)) * (Q.solid ? 1 : 0.9);
  const mid = grade <= 3 || (!Q.solid && n > 2);
  let pa = -1;
  for (let j = 0; j <= n; j++) {
    const a = (j / n) * 0.9,
      f = frame(M.fr, Q, a),
      w = w0 * TAPER(a) * (j & 1 ? lob : 1),
      h = w * Q.hang * 0.8,
      k = 1,
      dg = (a - 0.4) * cav * Q.grad;
    windAt(M, Q, a);
    const sh = j & 1 ? 0 : w * 0.5;
    const A = M.v(
      f[0] - f[6] * w - f[9] * h + f[3] * sh,
      f[1] - f[7] * w - f[10] * h + f[4] * sh,
      f[2] - f[8] * w - f[11] * h + f[5] * sh,
      f[9] - f[6] * Q.hang,
      f[10] - f[7] * Q.hang,
      f[11] - f[8] * Q.hang,
      uvf(-1, a, 0),
      uvf(-1, a, 1),
      k,
      dg + cav * 0.4,
    );
    if (mid) M.v(f[0], f[1], f[2], f[9], f[10], f[11], uvf(0, a, 0), uvf(0, a, 1), k, dg - cav * 0.4);
    M.v(
      f[0] + f[6] * w - f[9] * h + f[3] * sh,
      f[1] + f[7] * w - f[10] * h + f[4] * sh,
      f[2] + f[8] * w - f[11] * h + f[5] * sh,
      f[9] + f[6] * Q.hang,
      f[10] + f[7] * Q.hang,
      f[11] + f[8] * Q.hang,
      uvf(1, a, 0),
      uvf(1, a, 1),
      k,
      dg + cav * 0.4,
    );
    if (pa >= 0) {
      M.q(pa, pa + 1, A + 1, A);
      if (mid) M.q(pa + 1, pa + 2, A + 2, A + 1);
    }
    pa = A;
  }
  const f = frame(M.fr, Q, 1);
  windAt(M, Q, 1);
  const t = M.v(f[0], f[1], f[2], f[9], f[10], f[11], uvf(0, 1, 0), uvf(0, 1, 1), 1, cav * 0.6);
  M.t(pa, pa + 1, t);
  if (mid) M.t(pa + 1, pa + 2, t);
}

function rachis(M, P, grade) {
  const { F, o } = P,
    g = F.g,
    s = M.st,
    segs = [16, 12, 10, 8, 6, 4][Math.min(5, grade)],
    sides = [7, 7, 4, 3, 3, 2][Math.min(5, grade)];
  M.leaf = false;
  const sx = F.sex;
  M.ex(sx[0], sx[1], sx[2], sx[3]);
  const sv = F.sv,
    nS = sv.length - 1;
  const setW = (u) => {
    const v = sv[Math.round(clamp(u) * nS)];
    M.wind(P4(g.wind, v));
    s[12] = v;
    s[3] = g.gain[v] + (o.gain || 0) * 0.6;
    return v;
  };
  const rad = (u) => P.r0 * (1 - 0.82 * u) * (1 + 0.5 * (1 - ss(0, 0.08, u)));
  const top = mix3(F.scol, F.col, 0.4).map((c) => c * (o.rachis ?? 1.25));
  const b = M.n;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs,
      f = P.at(u),
      A = cross(f.N, f.T),
      r = rad(u),
      v = setW(u);
    const c0 = [g.color[v * 4], g.color[v * 4 + 1], g.color[v * 4 + 2]];
    M.col(mix3(c0, top, ss(0.05, P.u0 + 0.2, u)));
    for (let k = 0; k < sides; k++) {
      if (sides === 2) {
        const e = k ? 1 : -1;
        M.v(
          f.p[0] + A[0] * r * e,
          f.p[1] + A[1] * r * e,
          f.p[2] + A[2] * r * e,
          f.N[0],
          f.N[1],
          f.N[2],
          0.45 + 0.1 * k,
          0.4,
        );
        continue;
      }
      const a = ((k + (sides & 1 ? 0 : 0.5)) / sides) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        groove = sides >= 7 ? (k === 0 ? 0.55 : k === 1 || k === sides - 1 ? 1.12 : 1) : 1;
      const dx = f.N[0] * ca + A[0] * sa,
        dy = f.N[1] * ca + A[1] * sa,
        dz = f.N[2] * ca + A[2] * sa;
      M.v(
        f.p[0] + dx * r * groove,
        f.p[1] + dy * r * groove,
        f.p[2] + dz * r * groove,
        dx + f.N[0] * 0.3,
        dy + f.N[1] * 0.3,
        dz + f.N[2] * 0.3,
        0.4 + (0.2 * k) / sides,
        0.4,
      );
    }
  }
  for (let i = 0; i < segs; i++)
    for (let k = 0; k < (sides === 2 ? 1 : sides); k++) {
      const a = b + i * sides + k,
        c = b + i * sides + ((k + 1) % sides);
      M.q(a, c, c + sides, a + sides);
    }
  if (grade <= 1) {
    M.ex(3, 0.6, sx[2], 0.2);
    if (sx[1] > 100) s[9] = sx[1];
    for (const c of P.scales) {
      if (grade === 1 && c.k > 1.05) continue;
      const f = P.at(c.u),
        A = cross(f.N, f.T),
        r = rad(c.u) * 0.9;
      setW(c.u);
      const D = add(mul(f.N, Math.cos(c.a)), mul(A, Math.sin(c.a))),
        W = cross(f.T, D),
        p = mad(f.p, D, r);
      const m = mad(mad(p, f.T, c.l * 0.5), D, c.l * c.lift * 0.5),
        e = mad(mad(p, f.T, c.l), D, c.l * c.lift * 1.3);
      M.col([0.075, 0.05, 0.026], c.k);
      const a0 = M.v(...mad(p, W, -c.w), ...D, 0.45, 0.4),
        a1 = M.v(...mad(p, W, c.w), ...D, 0.45, 0.4),
        b0 = M.v(...mad(m, W, -c.w * 0.8), ...D, 0.45, 0.4, 1.2),
        b1 = M.v(...mad(m, W, c.w * 0.8), ...D, 0.45, 0.4, 1.2),
        t = M.v(...e, ...D, 0.5, 0.4, 1.4);
      M.q(a0, a1, b1, b0);
      M.t(b0, b1, t);
    }
  }
  M.leaf = true;
}
