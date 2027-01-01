import { Mesh } from './kit.js';
import * as PLAN from '../layout.js';
const { clamp, ss, mix, noise } = PLAN;
import { Chain } from './phys-chain.js';
import { LEGACY_ON, WIND_DIR, SPILLS, GRAV, WATER, DUR, HZ, NF, wx, wz, dx, dz, gust, flowRate } from './phys-env.js';
import { fallTime, knotShift } from './phys-drop.js';
import { FLANK, FLANK_CUT } from './phys-fall.js';
import { CROWN, buildCrown } from './phys-plant.js';

const NP = 4,
  NB = 5,
  N = NP + NB;
const LB = [0.085, 0.09, 0.09, 0.085, 0.08],
  AB = [-0.3, -0.14, 0.0, 0.0, -0.26];
const CUM = [0];
for (const l of LB) CUM.push(CUM[CUM.length - 1] + l);
const TIP = CUM[NB],
  LOBE = 0.155,
  WMAX = 0.2;

const C = {
  yaw: 1.85,
  a: 0.11,
  b: -0.09,
  lift: 0.1,
  root: [0.56, 0.2, 0.96],
  kj: 0.23,
  kp: 15,
  kb: 1.2,
  z: 0.034,
  lin: 1.0,
  Vm: 0.062,
  period: 4.0,
  lead: SPILLS[0],
};

const SPILL_AT = SPILLS;

export function halfW(a) {
  const c = 0.05;
  if (a <= c) {
    const q = Math.min(1, (c - a) / (c + LOBE + 0.02));
    return WMAX * Math.sqrt(Math.max(0.05, 1 - 0.75 * q * q));
  }
  const q = Math.min(1, (a - c) / (TIP - c));
  return Math.max(0.0015, WMAX * Math.pow(1 - Math.pow(q, 1.6), 0.85) * (1 - 0.35 * ss(0.75, 1, q)));
}
const asym = (a, v) => (v < 0 ? 0.86 : 1.04);

function cupH(a, v) {
  const av = Math.abs(v),
    sc = clamp(halfW(a) / WMAX, 0, 1);
  const depth = 0.062 * (0.05 + 0.95 * ss(-0.12, 0.12, a)) * (v < 0 ? 0.8 : 1) * (1 - 0.75 * ss(0.18, 0.4, a));
  return sc * (depth * Math.pow(av, 1.8) + 0.006 * ss(0, 0.25, av) - 0.014 * ss(0.82, 1.0, av));
}

const S_ROLL = N,
  S_SWAY = N + 1,
  S_FL = N + 2,
  S_FR = N + 3,
  S_V = N + 4,
  S_OUT = N + 5,
  S_HA = N + 6,
  S_HB = N + 7,
  S_DENT = N + 8,
  NS = N + 9;

export function buildHero(rng, drops, field, memo) {
  if (!LEGACY_ON) return null;
  const cyw = Math.cos(C.yaw),
    syw = Math.sin(C.yaw);
  const Dx = dx(syw, -cyw),
    Dz = dz(syw, -cyw),
    Bx = -Dz,
    Bz = Dx;
  const from = FLANK.from,
    sv = FLANK.v0,
    Tf = FLANK.time;
  const hit = [from[0] + sv[0] * Tf, from[1] - 0.5 * GRAV * Tf * Tf, from[2] + sv[2] * Tf];
  let adv = 0,
    rise = 0;
  for (let i = 0; i < NB; i++) {
    const l = clamp(C.a - CUM[i], 0, LB[i]);
    adv += l * Math.cos(AB[i]);
    rise += l * Math.sin(AB[i]);
  }
  const J = [hit[0] - Dx * adv - Bx * C.b, hit[1] - rise + C.lift, hit[2] - Dz * adv - Bz * C.b];
  const R = [wx(C.root[0], C.root[2]), C.root[1], wz(C.root[0], C.root[2])];
  const p1 = [mix(R[0], J[0], 0.05), R[1] + 0.48, mix(R[2], J[2], 0.05)];
  const rl = Math.hypot(J[0] - R[0], J[2] - R[2]);
  let ex2 = mix((J[0] - R[0]) / rl, Dx, 0.4),
    ez2 = mix((J[2] - R[2]) / rl, Dz, 0.4);
  const el2 = Math.hypot(ex2, ez2);
  ex2 /= el2;
  ez2 /= el2;
  const p2 = [J[0] - ex2 * 0.22, J[1] - 0.03, J[2] - ez2 * 0.22];
  const bez = (t) => {
    const m = 1 - t;
    return [0, 1, 2].map((k) => m * m * m * R[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t * t * t * J[k]);
  };
  const pts = [],
    len = [],
    th0 = [],
    head = [];
  for (let i = 0; i <= NP; i++) pts.push(bez(i / NP));
  for (let i = 0; i < NP; i++) {
    const e = [0, 1, 2].map((k) => pts[i + 1][k] - pts[i][k]),
      hl = Math.hypot(e[0], e[2]);
    len.push(Math.hypot(hl, e[1]));
    th0.push(Math.atan2(e[1], hl));
    head.push([e[0] / hl, e[2] / hl]);
  }
  for (let i = 0; i < NB; i++) {
    len.push(LB[i]);
    th0.push(AB[i]);
    head.push([Dx, Dz]);
  }
  const mass = [0.012, 0.01, 0.009, 0.012, 0.008, 0.009, 0.007, 0.0045, 0.0025];
  const PX = [0];
  for (let i = 0; i < NP; i++) PX.push(PX[i] + len[i] * Math.cos(th0[i]));
  const rel = [2.4, 1.7, 1.25, 1.0];
  let comp = 0;
  for (let i = 0; i < NP; i++) comp += (PX[NP] - PX[i] + 0.15) ** 2 / rel[i];
  const stiff = rel.map((v) => v * comp * C.kp).concat([C.kj, ...[1.0, 0.8, 0.5, 0.3].map((v) => v * C.kb)]);
  const ch = new Chain(
    len,
    th0,
    mass,
    stiff,
    stiff.map((v, i) => v * C.z * (i < NP ? 1.3 : 1)),
  );
  ch.preload();
  const pitch = () => Math.atan2(ch.y[NP + 4] - ch.y[NP], ch.x[NP + 4] - ch.x[NP]);
  const pitch0 = pitch();
  const wAlong = WIND_DIR[0] * Dx + WIND_DIR[1] * Dz,
    wAcross = WIND_DIR[0] * Bx + WIND_DIR[1] * Bz;
  const K = new Float64Array((N + 1) * 3),
    na = new Float64Array(NB + 1);
  const MS = 48,
    MA0 = -LOBE - 0.02,
    MA1 = TIP + 0.01,
    MSK = MS / (MA1 - MA0),
    mid = new Float64Array((MS + 1) * 8);
  let gRoll = 0,
    gFL = 0,
    gFR = 0,
    gHA = 0,
    gHB = 0,
    gDent = 0;
  function skel(th, o, sway) {
    K[0] = R[0];
    K[1] = R[1];
    K[2] = R[2];
    for (let i = 0; i < N; i++) {
      const c = Math.cos(th[o + i]) * len[i],
        s = Math.sin(th[o + i]) * len[i];
      const q = i < NP ? sway * ((i + 1) / NP) ** 2 - sway * (i / NP) ** 2 : 0;
      K[i * 3 + 3] = K[i * 3] + c * head[i][0] + Bx * q;
      K[i * 3 + 4] = K[i * 3 + 1] + s;
      K[i * 3 + 5] = K[i * 3 + 2] + c * head[i][1] + Bz * q;
    }
    for (let i = 0; i <= NB; i++)
      na[i] = i === 0 ? th[o + NP] - 0.1 : i === NB ? th[o + N - 1] - 0.1 : 0.5 * (th[o + NP + i - 1] + th[o + NP + i]);
    for (let j = 0; j <= MS; j++) {
      const a = MA0 + j / MSK,
        m = j * 8;
      let px, py, pz, an;
      if (a <= 0) {
        const e = ss(0, -0.15, a),
          aa = mix(th[o + NP] - 0.1, 0.15 + 0.5 * (th[o + NP] + 0.2), e),
          l = -a;
        an = aa;
        px = K[NP * 3] - Dx * l * Math.cos(aa);
        py = K[NP * 3 + 1] - l * Math.sin(aa);
        pz = K[NP * 3 + 2] - Dz * l * Math.cos(aa);
      } else {
        let i = 0;
        while (i < NB - 1 && a > CUM[i + 1]) i++;
        const l = LB[i],
          u = (a - CUM[i]) / l,
          t0 = na[i],
          t1 = na[i + 1];
        an = mix(t0, t1, u);
        const A = (NP + i) * 3,
          B = A + 3,
          u2 = u * u,
          u3 = u2 * u,
          h00 = 2 * u3 - 3 * u2 + 1,
          h10 = u3 - 2 * u2 + u,
          h01 = 3 * u2 - 2 * u3,
          h11 = u3 - u2;
        const hy = l * (h10 * Math.sin(t0) + h11 * Math.sin(t1)),
          hx = l * (h10 * Math.cos(t0) + h11 * Math.cos(t1));
        px = h00 * K[A] + h01 * K[B] + hx * Dx;
        py = h00 * K[A + 1] + h01 * K[B + 1] + hy;
        pz = h00 * K[A + 2] + h01 * K[B + 2] + hx * Dz;
      }
      const r = gRoll * (0.5 + 0.5 * clamp((a + 0.1) / 0.3, 0, 1));
      mid[m] = px;
      mid[m + 1] = py;
      mid[m + 2] = pz;
      mid[m + 3] = Math.sin(an);
      mid[m + 4] = Math.cos(an);
      mid[m + 5] = Math.cos(r);
      mid[m + 6] = Math.sin(r);
    }
  }
  function surf(a, b, h, out, o = 0) {
    let f = (a - MA0) * MSK;
    f = f < 0 ? 0 : f > MS - 1e-4 ? MS - 1e-4 : f;
    const j = f | 0;
    f -= j;
    const q = j * 8,
      w = q + 8;
    const av = Math.min(1.2, Math.abs(b) / WMAX);
    const da = a - gHA,
      db = b - gHB,
      d2 = (da * da + db * db) * 600,
      dent = d2 < 1 ? gDent * (1 - d2) * (1 - d2) : 0;
    const hh = h + (b < 0 ? gFL : gFR) * av * av * 0.1 - dent,
      cr = mid[q + 5],
      sr = mid[q + 6];
    const bb = b * cr - hh * sr,
      n = b * sr + hh * cr,
      sn = mid[q + 3] + (mid[w + 3] - mid[q + 3]) * f,
      cs = mid[q + 4] + (mid[w + 4] - mid[q + 4]) * f,
      hc = -sn * n;
    out[o] = mid[q] + (mid[w] - mid[q]) * f + Bx * bb + Dx * hc;
    out[o + 1] = mid[q + 1] + (mid[w + 1] - mid[q + 1]) * f + cs * n;
    out[o + 2] = mid[q + 2] + (mid[w + 2] - mid[q + 2]) * f + Bz * bb + Dz * hc;
    return out;
  }
  const widAt = (a, b) => halfW(a) * asym(a, b);
  const onSurf = (a, b, out, lift = 0) => surf(a, b, cupH(a, b / widAt(a, b)) + lift, out);
  const SUB = 4,
    dt = 1 / (HZ * SUB);
  let st8;
  const tmp = [0, 0, 0];
  function reset(q) {
    st8 = {
      V: 0,
      dF: 0,
      spill: false,
      surge: 0,
      out: 0,
      ac: 0.14,
      q,
      ha: C.a,
      hb: C.b,
      on: 1,
      hitY: hit[1],
      due: 1e9,
      now: 0,
    };
  }
  function findHit(S) {
    skel(ch.th, 0, 0);
    for (let t = Tf * 0.75; t < Tf * 1.35; t += 0.003) {
      const x = from[0] + sv[0] * t,
        y = from[1] - 0.5 * GRAV * t * t,
        z = from[2] + sv[2] * t;
      const rx = x - K[NP * 3],
        rz = z - K[NP * 3 + 2],
        fwd = rx * Dx + rz * Dz,
        lat = rx * Bx + rz * Bz;
      let a = fwd,
        acc = 0;
      if (fwd >= 0) {
        a = 9;
        for (let i = 0; i < NB; i++) {
          const l = LB[i] * ch.cs[NP + i];
          if (fwd <= acc + l) {
            a = CUM[i] + (LB[i] * (fwd - acc)) / l;
            break;
          }
          acc += l;
        }
      }
      if (a > TIP || Math.abs(lat) > widAt(a, lat)) {
        if (t > Tf * 1.2) break;
        continue;
      }
      onSurf(a, lat, tmp);
      if (y < tmp[1]) {
        S.ha += (a - S.ha) * 0.4;
        S.hb += (lat - S.hb) * 0.4;
        S.hitY = tmp[1];
        S.on = 1;
        return;
      }
    }
    S.on = 0;
  }
  let spillNow = false;
  function step(S, t, fl, g, live) {
    const d = pitch0 - pitch();
    S.dF += (d - S.dF) * dt * 10;
    spillNow = false;
    let qIn = S.q * fl * (live && !S.on ? 0.5 : 1),
      out = 0;
    if (!S.spill) {
      S.surge = Math.max(0, S.surge - dt * 2);
      const cap = C.Vm * clamp(1.2 - S.dF * 0.6, 0.7, 1.2);
      let go = S.V + qIn * dt > cap;
      if (S.due < 1e8) {
        const left = S.due - S.now;
        qIn = clamp((cap - S.V) / Math.max(left, dt), S.q * 0.6, S.q * 1.5);
        go = left <= dt * 0.5;
      }
      S.V += qIn * dt;
      if (go) {
        S.spill = true;
        S.surge = 0;
        spillNow = true;
      }
    }
    if (S.spill) {
      S.surge = Math.min(1, S.surge + dt * 3.5);
      S.V += qIn * dt * 0.6;
      out = Math.min(S.V / dt, (0.015 + S.V * 5.5) * S.surge ** 3 * clamp(0.4 + S.dF * 2.5, 0.4, 1.6));
      S.V -= out * dt;
      if (S.V < 0.001 || (S.V < 0.006 && S.dF < 0.08)) S.spill = false;
    }
    S.out += (out - S.out) * Math.min(1, dt * 30);
    S.ac += (0.14 + 0.07 * ss(0.1, 0.4, S.dF) + 0.12 * S.surge - S.ac) * Math.min(1, dt * 9);
    ch.m.set(ch.m0);
    let i = 0;
    while (i < NB - 1 && S.ac > CUM[i + 1]) i++;
    const f = clamp((S.ac - CUM[i]) / LB[i], 0, 1);
    ch.m[NP + i - 1] += S.V * (1 - f);
    ch.m[NP + i] += S.V * f;
    if (live) {
      const buf = (noise(t * 9, 1.3, 77) - 0.5) * 0.05 + (noise(t * 23, 5.1, 78) - 0.5) * 0.03;
      if (S.on) ch.fy[NP + clamp((S.ha / 0.088) | 0, 0, NB - 1)] -= 0.006 * 3.0 * fl + buf * fl;
      if (g > 0) {
        const tb = g * (noise(t * 5, 0.3, 90) - 0.35);
        for (let k = NP; k < N; k++) {
          ch.fx[k] += g * wAlong * 0.015;
          ch.fy[k] += g * 0.004 + tb * 0.02;
        }
      }
    }
    ch.step(dt, C.lin);
  }
  const resetChain = () => {
    ch.th.set(th0);
    ch.w.fill(0);
    ch.fk();
  };
  let q = C.Vm / (C.period - 0.6);
  const rec = new Float32Array(NF * NS),
    held = memo?.take(rec);
  if (!held)
    for (let pass = 0; pass < 2; pass++) {
      resetChain();
      reset(q);
      let t = 0,
        first = -1,
        second = -1;
      while (second < 0 && t < 15) {
        step(st8, 0, 1, 0, false);
        t += dt;
        if (spillNow) {
          if (first < 0) {
            first = t;
            if (pass === 0) break;
          } else second = t;
        }
      }
      if (first < 0 || (pass && second < 0)) break;
      q *= (pass === 0 ? first + 0.45 : second - first) / C.period;
    }
  resetChain();
  reset(q);
  const S = st8;
  let tSched = 0,
    nSpill = 0,
    t0 = null,
    tPrev = 0,
    it = 0,
    frame = 0,
    roll = 0,
    rollV = 0,
    sway = 0,
    swayV = 0,
    fL = 0,
    fLv = 0,
    fR = 0,
    fRv = 0,
    accS = 0,
    dentV = 0,
    dent = 0;
  const spills = held || [],
    vel2 = [0, 0],
    P = [0, 0, 0],
    Q = [0, 0, 0];
  let eG = 0,
    eD = 0,
    eI = 0.012,
    drip = 0,
    nImp = 0;
  const LIGS = [
    [0, 1.0, 0, 0.0028, 0, 25],
    [-0.004, 0.9, -0.035, 0.0022, 0.45, 33],
    [0.004, 1.08, 0.03, 0.0022, 0.6, 29],
  ];
  const prevE = new Float64Array(7),
    curE = new Float64Array(7),
    sm = new Float64Array(6);
  let haveE = false,
    ligT = 0,
    flT = -0.7,
    eP = 0;
  const bind = () => {
    gRoll = roll;
    gFL = fL;
    gFR = fR;
    gHA = S.ha;
    gHB = S.hb;
    gDent = dent;
  };
  if (!held) {
    findHit(S);
    S.ha = C.a;
    S.hb = C.b;
  }
  while (!held && frame < NF) {
    const t = t0 === null ? -60 + it * dt : it * dt - t0;
    if ((it & 3) === 0) {
      bind();
      findHit(S);
    }
    const fl = flowRate(t, 1),
      g = t0 === null ? 0 : gust(hit[0], hit[2], t),
      was = S.spill;
    S.now = t;
    S.due = t0 !== null && tSched < SPILL_AT.length ? SPILL_AT[tSched] : 1e9;
    step(S, t, 0.88 + 0.12 * fl, g, true);
    if (spillNow) {
      nSpill++;
      const now = it * dt;
      if (t0 === null && nSpill === 2) t0 = (Math.ceil(it / SUB) + Math.round((now - tPrev - C.lead) * HZ)) / HZ;
      else if (t0 !== null) {
        spills.push(SPILL_AT[tSched]);
        tSched++;
      }
      tPrev = now;
    }
    if (was && !S.spill) drip = 1;
    let accV = 0;
    for (let i = 0; i < NP + 2; i++) accV += ch.acc[i] * len[i] * ch.cs[i];
    accS += (clamp(accV, -25, 25) - accS) * 0.25;
    const buf = noise(t * 6, 4.4, 79) - 0.5,
      jit = g * (noise(t * 4, 2.2, 91) - 0.4);
    const load = clamp(S.V / C.Vm, 0, 1.2);
    rollV += (-160 * (roll - (S.on ? 0.03 * fl : 0) - 0.12 * wAcross * jit) - 5 * rollV + 1.2 * accS + buf * 3) * dt;
    roll += rollV * dt;
    swayV += (-50 * sway - 2.0 * swayV + wAcross * g * 1.6) * dt;
    sway += swayV * dt;
    const cupK = -0.1 * load + 0.08 * S.surge;
    fLv += (-700 * (fL - cupK) - 8 * fLv - 5 * accS + g * 120 * (noise(t * 10, 2, 5) - 0.5) + buf * 25) * dt;
    fL += fLv * dt;
    fRv += (-560 * (fR - cupK) - 8 * fRv - 4.5 * accS + g * 120 * (noise(t * 11, 7, 6) - 0.5)) * dt;
    fR += fRv * dt;
    dentV += (-1500 * (dent - (S.on ? 0.008 * fl : 0) - buf * 0.008) - 25 * dentV) * dt;
    dent += dentV * dt;
    it++;
    if (t0 !== null && it % SUB === 0) {
      const tt = it * dt - t0;
      if (tt > -0.7) {
        gRoll = roll;
        gFL = fL;
        gFR = fR;
        gHA = S.ha;
        gHB = S.hb;
        gDent = dent;
        skel(ch.th, 0, sway);
        emit(tt, 1 / HZ, fl);
      }
      if (tt >= -1e-6) {
        const o = frame++ * NS;
        rec.set(ch.th, o);
        rec[o + S_ROLL] = roll;
        rec[o + S_SWAY] = sway;
        rec[o + S_FL] = fL;
        rec[o + S_FR] = fR;
        rec[o + S_V] = S.V;
        rec[o + S_OUT] = S.out;
        rec[o + S_HA] = S.ha;
        rec[o + S_HB] = S.hb;
        rec[o + S_DENT] = dent;
      }
    }
    if (it > 60 / dt) throw new Error('phys: hero leaf did not cycle');
  }
  if (!held) memo?.keep(rec, spills, NS);
  function emit(t, h, fl) {
    const land = (tb, x, y, z, vx, vy, vz, r, op, str = 0) => {
      const T = fallTime(y, vy, WATER);
      drops.add(tb, T, x, y, z, vx, vy, vz, r, op);
      if (str > 0) drops.hit(tb + T, x + vx * T, WATER, z + vz * T, str);
      return T;
    };
    const Th = S.on ? Math.sqrt((2 * (from[1] - S.hitY)) / GRAV) : fallTime(from[1], 0, WATER),
      Ts = FLANK_CUT - 0.05;
    const hl = Math.hypot(sv[0], sv[2]),
      sx = -sv[2] / hl,
      sz = sv[0] / hl;
    while (flT < t) {
      const ta = flT;
      flT += 0.003;
      const tb0 = ta - Th;
      for (let l = 0; l < 3; l++) {
        const w1 = noise(tb0 * 6, l * 3.1, 61) - 0.5,
          w2 = noise(tb0 * 5, l * 5.7, 62) - 0.5,
          pul = noise(tb0 * 11, l, 63);
        const o = (l - 1) * 0.0035 + w1 * 0.006,
          k = 1 + w2 * 0.03,
          vx = sv[0] * k,
          vz = sv[2] * k;
        drops.lig(
          tb0 + Ts,
          Th - Ts + 0.002,
          from[0] + vx * Ts + sx * o,
          from[1] - 0.5 * GRAV * Ts * Ts,
          from[2] + vz * Ts + sz * o,
          vx,
          -GRAV * Ts,
          vz,
          (l === 1 ? 0.0026 : 0.002) * (0.85 + 0.3 * pul),
          1,
          knotShift(tb0, 30 + l * 6, l) * (l === 1 ? 0.55 : 1),
          l === 1 ? 0.02 : 0.0,
        );
      }
    }
    if (S.on) {
      onSurf(S.ha, S.hb, P, 0.008);
      eG += 38 * fl * h;
      while (eG >= 1) {
        eG--;
        const an = rng() * 6.2832,
          sp = 0.15 + 0.6 * rng() ** 1.5,
          up = 0.35 + 0.7 * rng() ** 1.3;
        const vx = sv[0] * 0.6 + Math.cos(an) * sp - Bx * 0.15,
          vz = sv[2] * 0.6 + Math.sin(an) * sp - Bz * 0.15,
          tb = t + rng() * h;
        const back = fallTime(P[1], up, P[1] - 0.01),
          r = 0.001 + 0.0012 * rng() ** 2;
        const ea = S.ha + (vx * Dx + vz * Dz) * back,
          eb = S.hb + (vx * Bx + vz * Bz) * back;
        if (ea > TIP || ea < -0.08 || Math.abs(eb) > widAt(ea, eb)) {
          if (field(P[0] + vx * 0.5, P[2] + vz * 0.5).d < -0.1) land(tb, P[0], P[1], P[2], vx, up, vz, r, 0.9);
        } else drops.add(tb, back, P[0], P[1], P[2], vx, up, vz, r, 0.9);
      }
    }
    surf(TIP - 0.004, 0, 0, Q);
    ch.vel(N - 1, vel2);
    const flow = clamp(S.out / 0.16, 0, 1.2),
      sp = 0.3 + 0.18 * flow,
      th = ch.th[N - 1],
      lv = Math.cos(th) * sp;
    const tgt = [
      Q[0],
      Q[1],
      Q[2],
      vel2[0] * Dx * 0.4 + Dx * lv,
      clamp(vel2[1] * 0.4, -0.6, 0.15) + Math.sin(th) * sp - 0.2,
      vel2[0] * Dz * 0.4 + Dz * lv,
      flow,
    ];
    for (let k = 0; k < 7; k++) {
      prevE[k] = haveE ? curE[k] : tgt[k];
      curE[k] = k < 3 || k === 6 ? tgt[k] : prevE[k] + (tgt[k] - prevE[k]) * 0.25;
    }
    if (!haveE) {
      haveE = true;
      ligT = t - h;
    }
    const [wx0, wy0, wz0, vx0, vy0, vz0] = curE;
    if (S.out > 0.006) {
      for (let k = 0; k < 6; k++) sm[k] = (curE[k] - prevE[k]) / h;
      if (ligT < t - h) ligT = t - h;
      for (; ligT < t; ligT += flow > 0.3 ? 0.0035 : 0.005) {
        const u = (ligT - (t - h)) / h,
          E = (k) => prevE[k] + (curE[k] - prevE[k]) * u,
          f = Math.min(1, E(6));
        for (let l = 0; l < 3; l++) {
          const [o, kf, kl, r0, thr, kr] = LIGS[l];
          if (f < thr) continue;
          const g1 = noise(ligT * 5, l * 4.3, 71) - 0.5,
            g2 = noise(ligT * 5, l * 2.9, 72) - 0.5,
            pul = noise(ligT * 12, l * 1.7, 73);
          const vf = (kf - 1) * 0.45 + g1 * 0.05,
            vs = kl + g2 * 0.05,
            oo = o * (0.5 + 0.5 * f);
          const x = E(0) + Bx * oo,
            y = E(1) + 0.002,
            z = E(2) + Bz * oo;
          const amt = l ? ss(thr, thr + 0.25, f) : 0.55 + 0.45 * ss(0.03, 0.5, f);
          drops.lig(
            ligT,
            fallTime(y, E(4), WATER),
            x,
            y,
            z,
            E(3) + Dx * vf + Bx * vs,
            E(4),
            E(5) + Dz * vf + Bz * vs,
            Math.max(0.0015, r0 * amt * (0.85 + 0.25 * pul)),
            0.8 + 0.4 * f,
            knotShift(ligT, kr, l + 5),
            0.04 + 0.1 * f * amt + 0.012 * l + 0.03 * g1,
            sm,
          );
        }
      }
      const T = fallTime(wy0, vy0, WATER),
        lx = wx0 + vx0 * T,
        lz = wz0 + vz0 * T;
      eP += 130 * flow * h;
      while (eP >= 1) {
        eP--;
        const an = rng() * 6.28,
          s2 = 0.25 + 0.55 * rng(),
          up = 0.5 + 0.8 * rng();
        land(
          t + T + rng() * 0.02,
          lx + Math.cos(an) * 0.015,
          WATER + 0.003,
          lz + Math.sin(an) * 0.015,
          Math.cos(an) * s2,
          up,
          Math.sin(an) * s2,
          0.0012 + 0.0016 * rng() ** 2,
          0.9,
        );
      }
      eI += S.out * h;
      if (eI > 0.022) {
        drops.hit(t + T, lx, WATER, lz, nImp++ === 0 ? 1.0 : 0.85);
        eI = 0;
      }
    } else {
      eI = 0.014;
      nImp = 0;
    }
    if (drip > 0.08 && !S.spill) {
      drip *= Math.exp(-h * 1.4);
      eD += h * 6 * drip + (eD === 0 ? 0.9 : 0);
      if (eD > 1) {
        eD = 0.01 + rng() * 0.4;
        land(
          t,
          Q[0],
          Q[1],
          Q[2],
          vel2[0] * Dx * 0.5,
          vel2[1] * 0.5,
          vel2[0] * Dz * 0.5,
          0.0028,
          1,
          ++nImp % 2 ? 0.4 : 0,
        );
      }
    } else if (S.spill) eD = 0;
  }
  const m = new Mesh(3000),
    bindA = [];
  const NU = 36,
    NV = 60,
    SINUS = -0.035,
    NR = 14,
    SPLIT = 30;
  const join = -0.085;
  const shape = (ae, sg) =>
    sg > 0
      ? 1.05 + 0.07 * Math.exp(-(((ae - 0.02) / 0.09) ** 2)) - 0.1 * Math.exp(-(((ae - 0.27) / 0.07) ** 2))
      : 1.0 - 0.09 * Math.exp(-(((ae - 0.01) / 0.08) ** 2)) + 0.06 * Math.exp(-(((ae - 0.25) / 0.08) ** 2));
  const edge = (ae, sg) =>
    1 + (0.015 * Math.sin(ae * 45 + sg) + (noise(ae * 22 + 9, sg * 3 + 7, 44) - 0.5) * 0.06) * ss(-0.08, -0.03, ae);
  const rear = (u, sg) => {
    const ll = sg > 0 ? 0.165 : 0.135,
      lb = sg > 0 ? 0.118 : 0.108;
    const P0 = [SINUS, 0],
      P1 = [-0.06, 0.05],
      P2 = [-ll, lb],
      P3 = [-ll - 0.012, 0.17],
      P4 = [join, halfW(join) * shape(join, sg)],
      tg = (halfW(join + 0.01) - halfW(join)) * 6;
    if (u < 0.62) {
      const s = u / 0.62,
        w = 1 - s;
      return [0, 1].map((k) => w * w * P0[k] + 2 * w * s * P1[k] + s * s * P2[k]);
    }
    const s = (u - 0.62) / 0.38,
      w = 1 - s,
      C2 = [P4[0] - 0.06, P4[1] - tg];
    return [0, 1].map((k) => w * w * w * P2[k] + 3 * w * w * s * P3[k] + 3 * w * s * s * C2[k] + s * s * s * P4[k]);
  };
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) {
      const v = (i / NU) * 2 - 1,
        av = Math.abs(v),
        sg = v < 0 ? -1 : 1;
      let a,
        b,
        torn = 0;
      if (j <= NR) {
        const e = j / NR,
          r0 = rear(av, sg);
        const A1 = mix(0.03, join, av),
          B1 = av * halfW(join);
        a = mix(r0[0], A1, e);
        b = mix(r0[1], B1 * mix(1, shape(join, sg), ss(0.4, 1, av)), e);
      } else {
        let q = j - NR;
        if (sg > 0) {
          const dj = j - SPLIT - 0.5,
            near = Math.exp(-(dj * dj - 0.25) / 30),
            gap = Math.pow(ss(0.62, 1, av), 1.3);
          torn = (dj < 0 ? -1 : 1) * near * gap;
          q += torn * 1.5 - (Math.abs(dj) < 1 ? Math.sign(dj) * 0.45 * ss(0.6, 0.66, av) : 0);
        }
        const s = q / (NV - NR),
          ac0 = mix(0.03, TIP, s),
          ae = mix(join, TIP, s);
        a = mix(ac0, ae, av);
        b = av * halfW(ae) * mix(1, shape(ae, sg) * edge(ae, sg), ss(0.4, 1, av));
      }
      b *= asym(0, sg) * sg;
      const vv = clamp(b / (widAt(a, sg) * shape(a, sg)), -1, 1),
        uvv = clamp((a + LOBE) / (TIP + LOBE), 0, 1);
      const ph = uvv * 9 - av * 2.2 - av * av * 0.8 + 0.37 * 5,
        dq = Math.abs(ph - Math.floor(ph) - 0.5) * 2;
      const quilt = 0.004 * (1 - dq * dq) * ss(0.08, 0.3, av) * (1 - ss(0.75, 1, av));
      const wave =
        (0.006 * Math.sin(a * 48 + sg * 1.3) + 0.02 * (noise(a * 9 + 4, sg + 5, 45) - 0.5)) *
        ss(0.6, 1, av) *
        clamp(halfW(a) / 0.15, 0, 1);
      const h = cupH(a, vv) + quilt + wave + 0.012 * torn;
      bindA.push(a, b, h);
      const nz = noise(a * 14 + 3, b * 14, 3),
        rib = 1 - ss(0.0, 0.1, av),
        wetZ = (1 - ss(0.25, 0.7, av)) * ss(-0.02, 0.08, a);
      const dk = (0.88 + 0.24 * nz) * (1 - 0.25 * wetZ);
      m.col = [mix(0.03, 0.06, rib * 0.6) * dk, mix(0.082, 0.115, rib * 0.6) * dk, mix(0.02, 0.035, rib * 0.6) * dk];
      m.ao = 0.78 + 0.22 * ss(0, 0.9, av) - 0.1 * (1 - ss(0, 0.3, uvv));
      m.ex = [1.1, 0.2, 0.37, 0.7];
      m.v(0, 0, 0, 0, 1, 0, i / NU, uvv);
    }
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      if (j === SPLIT && i >= NU * 0.82) continue;
      const a = j * (NU + 1) + i,
        c = a + NU + 1;
      m.quad(a, a + 1, c + 1, c);
    }
  const nb = m.n,
    ib = m.ni,
    B3 = Float64Array.from(bindA);
  const PR = 44,
    MR = 14,
    PS = 8,
    TT = PR + MR;
  for (let j = 0; j <= TT; j++)
    for (let k = 0; k <= PS; k++) {
      const s = Math.min(1, j / PR);
      m.col = [mix(0.075, 0.07, s), mix(0.085, 0.11, s), mix(0.035, 0.04, s)];
      m.ao = 0.75 + 0.25 * ss(0, 0.5, s);
      m.ex = [0.02, 0.25, 0.37, 0.35];
      m.v(0, 0, 0, 0, 1, 0, 0.5 + 0.3 * Math.abs(k / PS - 0.5) + 0.12, 0.2 + 0.3 * s);
    }
  for (let j = 0; j < TT; j++)
    for (let k = 0; k < PS; k++) {
      const a = nb + j * (PS + 1) + k,
        c = a + PS + 1;
      m.quad(a, a + 1, c + 1, c);
    }
  const st = new Float64Array(NS),
    I0 = m.idx.slice(0, ib);
  function load(t) {
    let f = clamp(t, 0, DUR) * HZ;
    const i = Math.min(NF - 2, Math.floor(f));
    f -= i;
    const o = i * NS;
    for (let k = 0; k < NS; k++) st[k] = rec[o + k] + (rec[o + NS + k] - rec[o + k]) * f;
    gRoll = st[S_ROLL];
    gFL = st[S_FL];
    gFR = st[S_FR];
    gHA = st[S_HA];
    gHB = st[S_HB];
    gDent = st[S_DENT];
    skel(st, 0, st[S_SWAY]);
    return st;
  }
  const pc = new Float64Array((TT + 1) * 3),
    A1 = [0, 0, 0];
  const JM = [0, 0, 0];
  for (let i = 0; i < NF; i += 10) {
    load(i / HZ);
    surf(0, 0, -0.012, A1);
    for (let k = 0; k < 3; k++) JM[k] += A1[k] / Math.ceil(NF / 10);
  }
  const hl = Math.hypot(JM[0] - CROWN[0], JM[2] - CROWN[2]),
    hx = (JM[0] - CROWN[0]) / hl,
    hz = (JM[2] - CROWN[2]) / hl;
  const Q0 = [CROWN[0] + hx * 0.012, CROWN[1] - 0.15, CROWN[2] + hz * 0.012],
    Q1 = [CROWN[0] + (JM[0] - CROWN[0]) * 0.12, CROWN[1] + 0.55, CROWN[2] + (JM[2] - CROWN[2]) * 0.12];
  function deform(t, op, on) {
    load(t);
    for (let i = 0; i < nb * 3; i += 3) surf(B3[i], B3[i + 1], B3[i + 2], op, i);
    if (on) normals(op, on, I0, ib, nb * 3);
    surf(0, 0, -0.012, A1);
    const mx = mix(JM[0], A1[0], 0.7) - hx * 0.12,
      my = mix(JM[1], A1[1], 0.7) - 0.34,
      mz = mix(JM[2], A1[2], 0.7) - hz * 0.12;
    for (let j = 0; j <= PR; j++) {
      const u = j / PR,
        w = 1 - u,
        c0 = w * w * w,
        c1 = 3 * w * w * u,
        c2 = 3 * w * u * u,
        c3 = u * u * u;
      pc[j * 3] = c0 * Q0[0] + c1 * Q1[0] + c2 * mx + c3 * A1[0];
      pc[j * 3 + 1] = c0 * Q0[1] + c1 * Q1[1] + c2 * my + c3 * A1[1];
      pc[j * 3 + 2] = c0 * Q0[2] + c1 * Q1[2] + c2 * mz + c3 * A1[2];
    }
    for (let j = 1; j <= MR; j++) {
      const s = j / MR;
      surf(mix(0.02, TIP * 0.86, s), 0, -mix(0.009, 0.0025, s), pc, (PR + j) * 3);
    }
    let nx = hz,
      ny = 0,
      nz = -hx;
    for (let j = 0; j <= TT; j++) {
      const a = Math.max(0, j - 1) * 3,
        b = Math.min(TT, j + 1) * 3;
      let tx = pc[b] - pc[a],
        ty = pc[b + 1] - pc[a + 1],
        tz = pc[b + 2] - pc[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const d = nx * tx + ny * ty + nz * tz;
      nx -= d * tx;
      ny -= d * ty;
      nz -= d * tz;
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const cx = ty * nz - tz * ny,
        cyy = tz * nx - tx * nz,
        cz = tx * ny - ty * nx;
      const r = j <= PR ? mix(0.019, 0.0095, Math.pow(j / PR, 0.6)) : mix(0.01, 0.001, (j - PR) / MR);
      for (let k = 0; k <= PS; k++) {
        const an = (k / PS) * 6.2832,
          c = Math.cos(an),
          sn = Math.sin(an),
          o = (nb + j * (PS + 1) + k) * 3;
        const ex = nx * c + cx * sn,
          ey = ny * c + cyy * sn,
          ez = nz * c + cz * sn;
        op[o] = pc[j * 3] + ex * r;
        op[o + 1] = pc[j * 3 + 1] + ey * r;
        op[o + 2] = pc[j * 3 + 2] + ez * r;
        if (on) {
          on[o] = ex;
          on[o + 1] = ey;
          on[o + 2] = ez;
        }
      }
    }
  }
  const g = m.build();
  deform(0, g.position, g.normal);
  let gm = 0;
  for (let k = 1; k < g.color.length; k += 4) gm = Math.max(gm, g.color[k]);
  const crown = buildCrown(gm);
  const B1 = [0, 0, 0],
    B2 = [0, 0, 0];
  function rider(t, out, n, cap) {
    load(t);
    const fillv = clamp(st[S_V] / C.Vm, 0, 1),
      flow = clamp(st[S_OUT] / 0.12, 0, 1),
      ha = gHA,
      hb = gHB,
      PC = 0.2;
    const reach = (0.12 + fillv * 0.42) * (TIP + LOBE);
    const thread = (a0, b0, a1, b1, count, speed, r, op, wav, seed, fade = 1) => {
      const L = Math.hypot(a1 - a0, b1 - b0) + 1e-4;
      const at = (u, o) => {
        const e = Math.sin(Math.PI * u) * wav * Math.sin(u * 7 + seed + 0.6 * Math.sin(t * 3 + seed));
        const a = a0 + (a1 - a0) * u + ((b1 - b0) / L) * e,
          b = b0 + (b1 - b0) * u - ((a1 - a0) / L) * e;
        return onSurf(a, clamp(b, -widAt(a, b), widAt(a, b)), o, 0.005);
      };
      for (let i = 0; i < count && n < cap; i++) {
        const ph = (t * speed) / L + i / count,
          u = ph - Math.floor(ph),
          born = t - (u * L) / speed;
        const sg = u > 0.5 ? -1 : 1;
        at(u, B1);
        at(u + 0.03 * sg, B2);
        const k = (sg * speed) / (0.03 * L),
          o = n++ * 8;
        out[o] = B1[0];
        out[o + 1] = B1[1];
        out[o + 2] = B1[2];
        out[o + 3] = r * (0.8 + 0.4 * noise(born * 9, seed, 81));
        for (let c = 0; c < 3; c++) out[o + 4 + c] = (B2[c] - B1[c]) * k;
        out[o + 7] = op * (1 - fade * ss(0.7, 1, u)) * ss(0, 0.1, u);
      }
    };
    const end = Math.max(ha + 0.03, PC - (reach / 1.7) * 0.6);
    thread(ha, hb, end, -0.012, 28, 0.3, 0.0018, 0.75, 0.006, 1);
    thread(ha + 0.004, hb, end + 0.01, -0.016, 24, 0.27, 0.0015, 0.6, 0.004, 2);
    if (flow > 0.03) {
      const a0 = PC + 0.02;
      thread(a0, 0, TIP - 0.004, 0, 50, 0.6, 0.0015 + 0.0013 * flow, 0.5 + 0.6 * flow, 0.003, 3, 0);
      if (flow > 0.3) {
        thread(a0 + 0.03, 0.012, TIP - 0.004, 0.001, 44, 0.55, 0.0017, 0.8 * flow, 0.004, 4, 0);
        thread(a0 + 0.05, -0.01, TIP - 0.004, -0.001, 40, 0.5, 0.0017, 0.8 * flow, 0.004, 5, 0);
      }
    }
    return n;
  }
  load(1);
  const center = surf(0.14, 0, 0, [0, 0, 0]);
  return {
    geometry: g,
    deform,
    rider,
    center,
    spills,
    bytes: rec.byteLength + crown.bytes,
    root: CROWN,
    crown,
    fill: (t) => clamp(rec[Math.round(t * HZ) * NS + S_V] / C.Vm, 0, 1),
  };
}

function normals(P, N, I, ni, n3) {
  N.fill(0, 0, n3);
  for (let t = 0; t < ni; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let i = 0; i < n3; i += 3) {
    const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]);
    if (l < 1e-20) {
      N[i + 1] = 1;
      continue;
    }
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
}
