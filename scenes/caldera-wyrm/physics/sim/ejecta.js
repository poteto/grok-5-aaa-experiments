import { G, clamp, sub, len, norm, cross, dot, mul, madd, rng, fin } from '../solver/common.js';

export const CLOD_TUNE = {
  speed: 0.9,
  elevLand: 0.85,
  elevPush: 0.7,
  spread: 0.16,
  clodSize: 0.65,
  clodMax: 0.18,
  gritSize: 0.75,
  trail: 3,
  scatter: 16,
  drag: 0.5,
  towardCam: 0.8,
};

Object.assign(CLOD_TUNE, {
  speed: 1.05,
  elevLand: 0.9,
  elevPush: 0.75,
  clodSize: 0.85,
  clodMax: 0.22,
  gritSize: 0.95,
  trail: 4,
  scatter: 16,
  drag: 0.6,
});
Object.assign(CLOD_TUNE, {
  speed: 1.0,
  elevLand: 0.9,
  elevPush: 0.85,
  spread: 0.4,
  clodMax: 0.2,
  trail: 0,
  scatter: 10,
  drag: 0.35,
  towardCam: 1.6,
});

Object.assign(CLOD_TUNE, { speed: 1.05, elevLand: 0.8, elevPush: 0.76, spread: 0.5, drag: 0.3, light: 80, cap: 11.5 });

export const IMPACT_LAW = { elev: 0.9, elevSd: 0.07, share: 0.03, nExp: 0.7, vExp: 0.18, eRef: 150000, vRef: 9 };

export function strikeEnergy(I) {
  if (!I?.body?.at) return;
  const B = (t) => {
    const b = I.body.at(t);
    return [b[3], b[4], b[5]];
  };
  for (const s of I.strikes) {
    const P = I.pads[s.pad],
      push = s.kind === 'release';
    const mates = I.strikes.filter((o) => o.kind === s.kind && Math.abs(o.t - s.t) < 0.4).length;
    const share = I.mass / Math.max(2, mates);
    let E, v;
    if (!push) {
      const a = B(s.t - 0.05),
        b = B(s.t + 0.5),
        f = P.track.at(s.t - 0.08),
        fv = Math.hypot(f[3], f[4], f[5]);
      const dv = Math.max(0, -a[1]),
        dh2 = Math.max(0, a[0] ** 2 + a[2] ** 2 - b[0] ** 2 - b[2] ** 2);
      E = 0.5 * share * (dv * dv + 0.5 * dh2);
      E = Math.max(E, 0.5 * 0.04 * I.mass * Math.min(fv, 15) ** 2);
      v = Math.sqrt((2 * E) / share);
    } else {
      const b = B(s.t + 0.05);
      v = len(b);
      E = s.gentle ? 0.5 * 0.04 * I.mass * 4 : 0.5 * share * v * v;
    }
    s.energy = Math.max(E, 200);
    s.vImpact = v;
    s.eRel = s.energy / IMPACT_LAW.eRef;
  }
}
export const eCount = (s) => Math.pow(clamp(s.eRel ?? 1, 0.002, 3), IMPACT_LAW.nExp);
export const eSpeed = (s) => IMPACT_LAW.vRef * Math.pow(clamp(s.eRel ?? 1, 0.002, 3), IMPACT_LAW.vExp);

const randQ = (R) => {
  const u = R(),
    a = R() * 6.2832,
    b = R() * 6.2832,
    s = Math.sqrt(1 - u),
    t = Math.sqrt(u);
  return [s * Math.sin(a), s * Math.cos(a), t * Math.sin(b), t * Math.cos(b)];
};
const yawQ = (R) => {
  const a = R() * 6.2832,
    q = [(R() - 0.5) * 0.3, Math.sin(a / 2), (R() - 0.5) * 0.3, Math.cos(a / 2)],
    l = Math.hypot(...q);
  return q.map((v) => v / l);
};

function clearSpeed(gnd, x, z, ox, oz, vy, v) {
  const y = gnd(x, z);
  let d = 0;
  for (; d < 7; d += 0.5) if (y - gnd(x + ox * (d + 1), z + oz * (d + 1)) > 4) break;
  const T = vy / G + Math.sqrt((2 * (1.5 + (vy * vy) / (2 * G))) / G);
  return clamp(Math.max(v, (d + 2) / T), 2, 8);
}
const jit = (R, s) => [(R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s];

export function viewAt(film, t, gnd) {
  let c;
  try {
    c = film?.camera?.(t);
  } catch {
    return null;
  }
  if (!c || !fin(c.position) || !fin(c.target)) return null;
  const fov = c.fovY > 3.2 ? (c.fovY * Math.PI) / 180 : c.fovY || 0.7,
    p = [...c.position].slice(0, 3),
    f = norm(sub(c.target, p), [1, 0, 0]),
    r = norm(cross(f, [0, 1, 0]), [0, 0, 1]),
    u = cross(r, f),
    ty = Math.tan(fov / 2);
  const screen = (q) => {
    const d = sub(q, p),
      z = dot(d, f);
    return z < 0.5 ? null : [dot(d, r) / (z * ty * 1.78), dot(d, u) / (z * ty), z];
  };
  const clear = (q) => {
    const d = sub(q, p),
      l = len(d);
    for (let s = Math.max(2, l - 60); s < l - 1.2; s += 1) {
      const o = madd(p, d, s / l);
      if (gnd(o[0], o[2]) > o[1] + 0.1) return false;
    }
    return true;
  };
  return {
    p,
    f,
    r,
    screen,
    mpp: (q) => (2 * ty * len(sub(q, p))) / 1080,
    seen(q, m = 0.95) {
      const s = screen(q);
      return !!s && Math.abs(s[0]) < m && Math.abs(s[1]) < m && clear(q);
    },
  };
}

export function findEdges(gnd, c, n = 72) {
  const out = [],
    [cx, cy, cz] = c;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let d = 3; d < 26; d += 0.4) {
      const x = cx + ca * d,
        z = cz + sa * d,
        y = gnd(x, z);
      if (y - cy > 5) break;
      if (y - cy < -5) break;
      const fall = Math.max(y - gnd(x + ca * 3, z + sa * 3), (y - gnd(x + ca * 6, z + sa * 6)) * 0.6);
      if (fall > 2.6 && y - gnd(x + ca * 1.6, z + sa * 1.6) > 0.5) {
        const drop = y - Math.min(gnd(x + ca * 8, z + sa * 8), gnd(x + ca * 12, z + sa * 12));
        const gx = gnd(x - 2, z) - gnd(x + 2, z),
          gz = gnd(x, z - 2) - gnd(x, z + 2),
          gl = Math.hypot(gx, gz) || 1,
          o = norm([ca + gx / gl, 0, sa + gz / gl], [ca, 0, sa]);
        if (drop > 4) out.push({ x, y, z, a, d, drop, o: [o[0], o[2]] });
        break;
      }
    }
  }
  return out;
}

export function addEjecta({
  I,
  film,
  bed,
  gnd,
  body,
  heavy,
  light,
  surface,
  events,
  shaken,
  seed = 1,
  gain = 1,
  edgesToo = true,
  jetsToo = true,
  tail,
  spray = null,
}) {
  let R = rng(seed * 101 + 77);
  const strikes = I.strikes.filter((s) => !s.gentle),
    P = I.perch;
  if (!strikes.length) return;
  const gs = () => (R() + R() + R() - 1.5) * 1.4;
  const c = [0, 0, 0];
  for (const s of strikes) for (let i = 0; i < 3; i++) c[i] += s.position[i] / strikes.length;
  const edges = findEdges(gnd, c);
  const onLip = (e) => [e.x + e.o[0] * 2.5, e.y - Math.min(e.drop, 8) * 0.45, e.z + e.o[1] * 2.5];
  const phases = ['contact', 'release']
    .map((kind) => {
      const ss = strikes.filter((s) => s.kind === kind);
      const t = ss[0]?.t;
      return { kind, ss, view: ss.length ? viewAt(film, t + 0.6, gnd) : null };
    })
    .filter((ph) => ph.ss.length);
  const used = [];
  for (const ph of phases) {
    const v = ph.view,
      near = (e) =>
        ph.ss.reduce((a, b) =>
          Math.hypot(a.position[0] - e.x, a.position[2] - e.z) < Math.hypot(b.position[0] - e.x, b.position[2] - e.z)
            ? a
            : b,
        );
    ph.merit = (e) => {
      const s = near(e),
        gap = Math.hypot(s.position[0] - e.x, s.position[2] - e.z);
      let q = 1.2 * Math.exp(-gap / 9) + 0.04 * Math.min(e.drop, 20);
      if (ph.kind === 'release') q += 0.35 * -(e.o[0] * P.forward[0] + e.o[1] * P.forward[2]);
      if (v) {
        const vis = v.seen(onLip(e)) ? 1.6 : v.seen([e.x, e.y + 0.6, e.z]) ? 0.7 : 0;
        const toC = norm([v.p[0] - e.x, 0, v.p[2] - e.z]);
        const sc = v.screen([e.x, e.y, e.z]),
          side = sc ? Math.abs(sc[0]) : 0,
          face = toC[0] * e.o[0] + toC[2] * e.o[1];
        q +=
          2 * vis +
          (ph.kind === 'release'
            ? 1.0 * Math.max(0, 1 - Math.abs(face - 0.45) * 1.6) + 1.2 * clamp(side * 1.6) * (side < 0.85 ? 1 : 0)
            : 0.6 * Math.max(0, face + 0.3));
      }
      return q;
    };
    const ranked = edges.map((e) => ({ e, q: ph.merit(e) })).sort((a, b) => b.q - a.q);
    ph.sites = [];
    for (const { e } of ranked)
      if (
        ph.sites.length < (ph.kind === 'release' ? 4 : 3) &&
        used.every((u) => Math.hypot(u.x - e.x, u.z - e.z) > 4.5)
      ) {
        const s = near(e);
        if (Math.hypot(s.position[0] - e.x, s.position[2] - e.z) > 18) continue;
        ph.sites.push(e);
        used.push(e);
      }
    ph.near = near;
  }
  const read = (v, p) => (v ? clamp(v.mpp(p) / 0.012, 0.85, 2.6) : 1);
  const clod = (w, kind, p, v, r, t0, o = {}) => {
    if (!fin(p)) return null;
    const b = body(w, kind, {
      name: kind === 'stone' ? 'stones' : kind === 'grit' ? 'grit' : 'clods',
      simple: w === light,
      noKin: true,
      position: p,
      velocity: v,
      spin: jit(R, kind === 'stone' ? 9 : 11),
      radius: r,
      t0: Math.max(0.01, t0),
      quat: randQ(R),
      density: kind === 'stone' ? 1700 : 800,
      drag: CLOD_TUNE.drag,
      restitution: kind === 'stone' ? 0.35 : 0.12,
      embed: kind === 'stone' ? 0.2 : 0.45,
      ...o,
    });
    b.user.thrown = true;
    return b;
  };
  if (jetsToo)
    for (const ph of phases)
      for (const s of ph.ss) {
        const pad = I.pads[s.pad],
          [x0, , z0] = s.position,
          cov = bed.cover(x0, z0),
          push = s.kind === 'release';
        if (cov < 0.03) continue;
        const y0 = gnd(x0, z0),
          k = read(ph.view, s.position),
          grow = Math.min(1.75, 1 + 0.5 * (k - 1)) * Math.min(1.4, 0.6 + 0.4 * gain);
        const str = clamp(0.55 + 0.5 * (s.strength ?? 0.7), 0.6, 1.1) * clamp(cov / 0.12, 0.5, 1);
        const vin = clamp(len(s.impulse) / Math.max(1, s.mass || 1000), 3, 8),
          vmax = Math.min(push ? 10 : 11.5, (push ? 6 + 0.6 * vin : 5.5 + 1.2 * vin) * (0.85 + 0.15 * gain));
        let hd = norm([s.impulse[0], 0, s.impulse[2]], push ? mul(P.forward, -1) : P.forward);
        if (push && dot(hd, P.forward) > -0.3) hd = mul(P.forward, -1);
        const base = Math.atan2(hd[2], hd[0]),
          out = Math.atan2(z0 - c[2], x0 - c[0]);
        const cand = [];
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * 6.2832 + R() * 0.2,
            al = Math.cos(a - base);
          if (push && al < -0.25) continue;
          let q = (push ? 1.3 : 0.6) * al + 0.6 * Math.cos(a - out) + 0.35 * R();
          if (ph.view) {
            const across = Math.abs(Math.cos(a) * ph.view.r[0] + Math.sin(a) * ph.view.r[2]);
            q += 0.9 * across;
            const tc = norm([ph.view.p[0] - x0, 0, ph.view.p[2] - z0]);
            q -= CLOD_TUNE.towardCam * Math.max(0, Math.cos(a) * tc[0] + Math.sin(a) * tc[2]) ** 3;
            const m = [x0 + Math.cos(a) * 3, y0 + 1.2, z0 + Math.sin(a) * 3];
            if (!ph.view.seen(m, 0.9)) q -= 1;
          }
          if (gnd(x0 + Math.cos(a) * 2.5, z0 + Math.sin(a) * 2.5) > y0 + 1.5) q -= 2;
          cand.push({ a, q });
        }
        cand.sort((a, b) => b.q - a.q);
        const jets = [];
        for (const j of cand)
          if (
            jets.length < (push && s !== ph.ss[0] && s.strength < 0.6 ? 2 : 3) &&
            jets.every((o) => Math.cos(o.a - j.a) < 0.75)
          )
            jets.push(j);
        const lip = edges
          .map((e) => ({ e, d: Math.hypot(e.x - x0, e.z - z0), a: Math.atan2(e.z - z0, e.x - x0) }))
          .filter((l) => l.d < ((vmax * vmax) / G) * 0.75 && l.d > 2 && (!push || Math.cos(l.a - base) > -0.6))
          .sort((a, b) => ph.merit(b.e) - b.d * 0.15 - (ph.merit(a.e) - a.d * 0.15))[0];
        if (lip && jets.length && (!ph.view || ph.view.seen(onLip(lip.e))))
          jets[jets.length - 1] = { a: lip.a, reach: lip.d + 2.5 };
        const lead = 0;
        const CT = CLOD_TUNE,
          soil = clamp(cov / 0.12, 0.5, 1),
          nc = eCount(s) * soil * Math.min(1.3, 0.7 + 0.3 * gain),
          ve = Math.min(12, eSpeed(s)) * CT.speed;
        const nHeavy = Math.round(16 * nc),
          nLight = Math.round(CT.light * nc),
          el0 = push ? CT.elevPush : CT.elevLand;
        const toC = ph.view ? Math.atan2(ph.view.p[2] - z0, ph.view.p[0] - x0) : null;
        const budget = IMPACT_LAW.share * (s.energy || IMPACT_LAW.eRef) * 4;
        let spent = 0;
        const throwOne = (w, kind, r, i, n, heavyOne) => {
          const j = jets[i % jets.length] || { a: base };
          let a =
            j.a +
            ((Math.floor(i / jets.length) + R()) / Math.ceil(n / jets.length) - 0.5) * 2.4 * CT.spread +
            gs() * 0.08;
          if (toC !== null && Math.cos(a - toC) > 0.75 && R() < 0.8) a += 1.2 * (Math.sin(a - toC) >= 0 ? 1 : -1);
          const e = clamp(el0 + gs() * IMPACT_LAW.elevSd * 1.3, 0.55, 1.1);
          const u = R() ** 0.8;
          let sp = Math.min(CT.cap, ve * (0.5 + 0.7 * u) * (heavyOne ? clamp(0.12 / r, 0.7, 1.1) ** 0.5 : 1.1));
          const far = (sp * sp * Math.sin(2 * e)) / G;
          if (gnd(x0 + Math.cos(a) * far, z0 + Math.sin(a) * far) < y0 - 3 && R() < 0.7) sp *= 0.7;
          const rr = pad.halfWidth * (0.9 + 0.6 * R()),
            x = x0 + Math.cos(a) * rr,
            z = z0 + Math.sin(a) * rr;
          const v = [Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp];
          const ke = 0.5 * (kind === 'stone' ? 1700 : 800) * 4.19 * r ** 3 * sp * sp;
          if (heavyOne && spent + ke > budget && i > 3) return null;
          spent += ke;
          const b = clod(
            w,
            kind,
            [x, Math.max(y0 - 0.5, gnd(x, z)) + r * 0.6, z],
            v,
            r,
            t0s + (1 - u) * 0.14 + R() * 0.03,
          );
          if (b) b.user.settle = true;
          return b;
        };
        const t0s = s.t;
        for (let i = 0; i < nHeavy; i++) {
          const stone = R() < 0.25,
            r = Math.min(CT.clodMax, (0.07 + 0.13 * R() ** 2) * grow * CT.clodSize * (stone ? 0.85 : 1));
          const b = throwOne(heavy, stone ? 'stone' : 'cinder', r, i, nHeavy, true);
          if (b && !stone && R() < 0.3) b.user.crumbles = true;
        }
        for (let i = 0; i < nLight; i++)
          throwOne(light, 'grit', (0.04 + 0.07 * R() ** 2) * grow * CT.gritSize, i, nLight, false);
      }
  if (jetsToo)
    for (const s of I.strikes) {
      if (!s.gentle || s.kind !== 'contact' || !(s.eRel > 0.01)) continue;
      const [x0, , z0] = s.position,
        cov = bed.cover(x0, z0);
      if (cov < 0.03) continue;
      const pad = I.pads[s.pad],
        n = Math.round(40 * eCount(s)),
        ve = eSpeed(s),
        hd = Math.atan2(s.impulse[2], s.impulse[0]);
      const V = viewAt(film, s.t + 0.3, gnd),
        toC = V ? Math.atan2(V.p[2] - z0, V.p[0] - x0) : null;
      for (let i = 0; i < n; i++) {
        const a = hd + (R() - 0.5) * 3.6;
        if (toC !== null && Math.cos(a - toC) > 0.6) continue;
        const e = IMPACT_LAW.elev + gs() * 0.1,
          sp = ve * (0.4 + 0.6 * R()),
          big = i < n / 6,
          r = big ? 0.07 + 0.06 * R() : 0.035 + 0.04 * R();
        const x = x0 + Math.cos(a) * pad.halfWidth,
          z = z0 + Math.sin(a) * pad.halfWidth;
        const b = clod(
          big ? heavy : light,
          big ? 'cinder' : 'grit',
          [x, gnd(x, z) + r * 0.6, z],
          [Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp],
          r,
          s.t + R() * 0.1,
        );
        if (b) b.user.settle = true;
      }
    }
  R = rng(seed * 101 + 78);
  const tj = tail?.joints || I.tail?.joints;
  if (jetsToo && tj && I.TO > I.TD) {
    let n = 0;
    for (let t = I.TD + 1; t < Math.min(I.TO, I.duration) && n < 16; t += 0.2) {
      const A = [...tj.at(t - 0.1)],
        B = [...tj.at(t)];
      for (let g = 7; g <= 13; g += 2) {
        const i = g * 3,
          r = I.tail.radii[g],
          dx = (B[i] - A[i]) * 10,
          dz = (B[i + 2] - A[i + 2]) * 10,
          sp = Math.hypot(dx, dz);
        if (
          sp < 0.8 ||
          sp > 15 ||
          bed.cover(B[i], B[i + 2]) < 0.06 ||
          B[i + 1] - gnd(B[i], B[i + 2]) - r > 0.4 ||
          R() < 0.6
        )
          continue;
        const x = B[i] + (dx / sp) * (r + 0.2),
          z = B[i + 2] + (dz / sp) * (r + 0.2);
        n++;
        clod(heavy, 'cinder', [x, gnd(x, z) + 0.1, z], [dx * 1.1, 0.6 + R() * 0.8, dz * 1.1], 0.07 + 0.09 * R(), t);
      }
    }
  }
  if (edgesToo)
    for (const ph of phases)
      ph.sites.forEach((e, si) => {
        const s0 = ph.ss.find((q) => Math.hypot(q.position[0] - e.x, q.position[2] - e.z) < 15) || ph.near(e),
          s = si === 2 ? ph.near(e) : s0,
          gap = Math.hypot(s.position[0] - e.x, s.position[2] - e.z),
          k = Math.min(1.45, 1 + 0.3 * (read(ph.view, [e.x, e.y, e.z]) - 1));
        const t0 = s.t + 0.08 + gap / 60 + si * 0.12 + R() * 0.15,
          [ox, oz] = e.o,
          tx = -oz,
          tz = ox;
        let mass = 0;
        const nb = ph.kind === 'release' ? 4 : 2;
        for (let i = 0; i < nb; i++) {
          const l = (R() - 0.5) * 3.5,
            back = -0.1 + R() * 0.6,
            x = e.x + tx * l - ox * back,
            z = e.z + tz * l - oz * back;
          if (surface(x, z).absorb) continue;
          const stone = i < 3,
            r = (stone ? (i === 0 ? 0.32 + 0.14 * R() : 0.22 + 0.12 * R()) : 0.2 + 0.1 * R()) * k;
          const b = body(heavy, stone ? 'stone' : 'cinder', {
            name: stone ? 'stones' : 'clods',
            position: [x, gnd(x, z) + r * 0.55, z],
            radius: r,
            quat: yawQ(R),
            density: stone ? 1900 : 1000,
            embed: 0.2,
            noKin: true,
            friction: 0.5,
          });
          b.user.edge = true;
          b.user.cause = t0;
          b.user.thrown = !stone;
          const v = (2.5 + 1.5 * R() + back) * clamp(eSpeed(s) / IMPACT_LAW.vRef, 0.8, 1.2);
          mass += b.mass;
          const sp = clearSpeed(gnd, x, z, ox, oz, 1.8, v);
          shaken.push({
            B: b,
            t: t0 + i * 0.1 + R() * 0.35,
            v: [ox * sp + tx * gs() * 0.6, 1.5 + R() * 0.7, oz * sp + tz * gs() * 0.6],
            w: 5,
          });
        }
        if (spray && mass > 0 && si < 3) spray.pour(e.x, e.z, ox, oz, t0, 400);
        const burst = [gs() * 1.2, gs() * 1.2, gs() * 1.2];
        for (let i = 0, nf = Math.round(40 * clamp(eCount(s), 0.5, 1.3)); i < nf; i++) {
          const l = burst[i % 3] + gs() * 1.1,
            x = e.x + tx * l + ox * 0.4,
            z = e.z + tz * l + oz * 0.4,
            u = R() ** 1.5,
            v = 2 + 3 * R(),
            r = (0.05 + 0.1 * R() ** 2) * k;
          const ck = i < 3 ? (ph.kind === 'release' ? 2.3 : 1.6) : i < 9 ? (ph.kind === 'release' ? 1.5 : 1.2) : 1;
          clod(
            i < 9 ? heavy : light,
            i < 3 ? 'stone' : i < 9 ? 'cinder' : 'grit',
            [x, Math.max(gnd(x, z), e.y - 0.3) + r, z],
            [ox * v + tx * gs() * 0.7, 0.5 + R() * 1.3, oz * v + tz * gs() * 0.7],
            i < 9 ? (0.1 + 0.06 * R()) * k * ck : r,
            t0 + (i % 3) * 0.25 + u * (ph.kind === 'release' ? 0.9 : 0.6),
            { restitution: 0.3 },
          );
        }
        if (mass > 0)
          events.push({
            t: t0,
            kind: 'slide',
            duration: 2.5,
            position: [e.x, e.y, e.z],
            normal: [0, 1, 0],
            velocity: [ox * 3, -2, oz * 3],
            impulse: [0, 0, 0],
            mass,
            energy: Math.min(30000, mass * G * 3),
            radius: 2.5,
            surface: surface(e.x, e.z).kind,
            source: 'stones',
          });
      });
}

export function crumble(heavy, gnd, seed = 1) {
  const R = rng(seed * 7 + 991),
    open = heavy.bodies.filter((b) => b.user.crumbles),
    out = [];
  let left = open.length;
  return {
    out,
    step(t) {
      if (!left) return;
      for (const b of open) {
        if (b.dead || b.landed === null || b.user.kept) continue;
        left--;
        const sp = b.user.v0 ? Math.hypot(...b.user.v0) : 0;
        if (sp < 4.5 || t - b.t0 < 0.2) {
          b.user.kept = true;
          continue;
        }
        b.dead = true;
        b.awake = false;
        const [x, y, z] = b.p,
          v = b.user.v0;
        for (let m = 0; m < 5; m++) {
          const a = R() * 6.283,
            k = 0.8 + 1.6 * R(),
            r = b.radius * (0.25 + 0.2 * R());
          const px = x + Math.cos(a) * b.radius * 0.6,
            pz = z + Math.sin(a) * b.radius * 0.6;
          out.push({
            p: [px, Math.max(gnd(px, pz) + r, y), pz],
            v: [v[0] * 0.3 + Math.cos(a) * k, 1 + 1.8 * R(), v[2] * 0.3 + Math.sin(a) * k],
            r,
            t,
          });
        }
      }
    },
    before() {
      for (const b of open) if (b.awake && b.alive && b.landed === null) b.user.v0 = [b.v[0], b.v[1], b.v[2]];
    },
  };
}
