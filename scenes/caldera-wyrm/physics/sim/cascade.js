import { G, clamp, len, norm, rng, sub } from '../solver/common.js';
import { findEdges, viewAt } from './ejecta.js';

export const CASCADE_TUNE = {
  sites: 5,
  rocks: 10,
  grit: 200,
  puffs: 22,
  dur: 1.1,
  rMin: 0.06,
  rMax: 0.26,
  trails: 34,
  trailA: 0.65,
  arcs: 6,
  arcRocks: 6,
  veils: 20,
  veilA: 0.08,
};

const jit = (R, s) => [(R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s];
const randQ = (R) => {
  const u = R(),
    a = R() * 6.2832,
    b = R() * 6.2832,
    s = Math.sqrt(1 - u),
    t = Math.sqrt(u);
  return [s * Math.sin(a), s * Math.cos(a), t * Math.sin(b), t * Math.cos(b)];
};

const power = (R, a, b, e = 2.2) => Math.min(b, a * Math.pow(1 - R() * (1 - Math.pow(a / b, e)), -1 / e));

export function addCascade({ I, film, gnd, heavy, light, surface, events, seed = 1, grow = 1, spray, body }) {
  const C = CASCADE_TUNE,
    R = rng(seed * 977 + 41),
    gs = () => (R() + R() + R() - 1.5) * 1.4,
    P = I.perch;
  const strikes = I.strikes.filter((s) => !s.gentle);
  if (!strikes.length) return;
  const c = [0, 0, 0];
  for (const s of strikes) for (let i = 0; i < 3; i++) c[i] += s.position[i] / strikes.length;
  const edges = [];
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * 6.2832,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let d = 4; d < 34; d += 0.5) {
      const x = c[0] + ca * d,
        z = c[2] + sa * d,
        y = gnd(x, z);
      if (y > c[1] + 6) break;
      const fall = y - gnd(x + ca * 6, z + sa * 6);
      if (fall > 2.6 && y > c[1] - 6) {
        const drop = y - Math.min(gnd(x + ca * 12, z + sa * 12), gnd(x + ca * 18, z + sa * 18));
        const gx = gnd(x - 3, z) - gnd(x + 3, z),
          gz = gnd(x, z - 3) - gnd(x, z + 3),
          gl = Math.hypot(gx, gz) || 1,
          o = norm([ca + gx / gl, 0, sa + gz / gl], [ca, 0, sa]);
        if (drop > 5) edges.push({ x, y, z, a, d, drop, o: [o[0], o[2]] });
        break;
      }
      if (y < c[1] - 7) break;
    }
  }
  if (edges.length < 4) edges.push(...findEdges(gnd, c));
  const VK = Math.sqrt(grow);
  for (const kind of ['contact', 'release']) {
    const ss = strikes.filter((s) => s.kind === kind);
    if (!ss.length) continue;
    const push = kind === 'release',
      t0 = ss[0].t,
      V = viewAt(film, t0 + 1.0, gnd);
    const graded = edges
      .map((e) => {
        let q = 0.06 * Math.min(e.drop, 25) - 0.03 * e.d + 0.3 * R();
        const al = e.o[0] * P.forward[0] + e.o[1] * P.forward[2];
        if (push) q += 0.8 * -al;
        if (V) {
          const m = [e.x + e.o[0] * 5, e.y - 4, e.z + e.o[1] * 5],
            s = V.screen(m),
            toC = norm([V.p[0] - e.x, 0, V.p[2] - e.z]);
          const face = toC[0] * e.o[0] + toC[2] * e.o[1],
            cs = V.screen([c[0], c[1], c[2]]);
          if (!s || Math.abs(s[0]) > 0.9 || s[1] < -0.95) q -= 5;
          else {
            q += V.seen(m, 1.0) ? 2 : V.seen([e.x, e.y + 1, e.z], 1.0) ? 0.8 : -1;
            q += 1.2 * (1 - Math.abs(face - 0.3)) + (cs ? 1.5 * Math.min(0.5, Math.abs(s[0] - cs[0])) : 0);
            if (!push && face > 0.75) q -= 1;
          }
        }
        return { e, q };
      })
      .sort((a, b) => b.q - a.q);
    const sites = [];
    for (const { e, q } of graded)
      if (sites.length < C.sites && q > -4 && sites.every((u) => Math.hypot(u.x - e.x, u.z - e.z) > 5)) sites.push(e);
    sites.forEach((e, si) => {
      const [ox, oz] = e.o,
        tx = -oz,
        tz = ox,
        ts = t0 + 0.03 + e.d / 80 + si * 0.06 + R() * 0.06,
        W = 2.2 + 1.5 * R(),
        dur = C.dur * (0.7 + 0.6 * R());
      const lanes = [gs() * W * 0.6, gs() * W * 0.6, gs() * W * 0.6],
        lt = [0, 0.25 * R(), 0.5 * R()];
      const at = (l, f, up) => {
        const x = e.x + tx * l + ox * f,
          z = e.z + tz * l + oz * f;
        return [x, Math.max(gnd(x, z), e.y - 1.5) + up, z];
      };
      const clear = 3 + 0.25 * Math.min(e.drop, 16);
      let mass = 0;
      for (let i = 0; i < C.rocks; i++) {
        const j = i % 3,
          r = i === 0 ? C.rMax * (0.8 + 0.2 * R()) : power(R, C.rMin * 1.3, C.rMax),
          u = i === 0 ? 0.02 : R() ** 1.8;
        const p = at(lanes[j] + gs() * 0.8, 0.6 + R(), r + 0.1);
        if (surface(p[0], p[2]).absorb) continue;
        const v = (clear * 0.6 + 3 * R()) * VK * (1.15 - 0.5 * r),
          s = gs() * 0.8,
          stone = r > 0.16 || R() < 0.4;
        const b = body(heavy, stone ? 'stone' : 'cinder', {
          name: 'clods',
          noKin: true,
          position: p,
          velocity: [ox * v + tx * s, (0.8 + 2.0 * R()) * VK, oz * v + tz * s],
          spin: jit(R, 5 / (0.5 + r * 3)),
          radius: r,
          t0: ts + lt[j] + u * dur,
          quat: randQ(R),
          density: stone ? 1900 : 1000,
          drag: 0.3,
          restitution: 0.35,
          embed: 0.1,
        });
        b.user.thrown = true;
        b.user.cascade = true;
        b.user.reports = i === 0 ? 0 : 1;
        b.user.cause = ts;
        mass += b.mass;
      }
      for (let i = 0; i < 8; i++) {
        const j = i % 3,
          r = power(R, 0.05, 0.14),
          p = at(lanes[j] + gs(), 0.8 + R(), 0.2),
          v = (clear * 0.6 + 3.5 * R()) * VK,
          s = gs();
        body(light, 'grit', {
          name: 'grit',
          simple: true,
          noKin: true,
          position: p,
          velocity: [ox * v + tx * s, 0.5 + 1.8 * R(), oz * v + tz * s],
          spin: jit(R, 12),
          radius: r,
          t0: ts + lt[j] + R() ** 1.3 * dur,
          quat: randQ(R),
          drag: 0.4,
        }).user.thrown = true;
      }
      for (let i = 0; i < C.grit; i++) {
        const j = i % 3,
          u = R() ** 1.3,
          p = at(lanes[j] + gs() * (0.5 + u), 0.5 + 1.5 * R(), 0.25),
          v = (clear * 0.5 + 3.5 * R()) * VK,
          s = gs() * 0.9;
        spray.grit(
          p,
          [ox * v + tx * s, 0.3 + 1.8 * R(), oz * v + tz * s],
          ts + lt[j] + u * dur * 1.2,
          0.04 + 0.09 * R() ** 3,
          { max: 2.6, wt: 0.9, k: 0.15 + 0.2 * R(), tone: R() * 0.8 },
        );
      }
      for (let i = 0; i < C.puffs; i++) {
        const j = i % 3,
          u = R(),
          f = 1 + 7 * R() ** 1.2,
          p = at(lanes[j] + gs() * 1.2, f, 0);
        p[1] = Math.max(gnd(p[0], p[2]), e.y - 14) + 0.8 + 1.5 * R();
        const v = 2 + 3 * R();
        spray.puff(
          p,
          [ox * v * 1.5, -1 - 3 * R(), oz * v * 1.5],
          ts + lt[j] + u * dur + f * 0.12,
          (1.0 + 1.4 * R()) * (0.7 + 0.3 * grow),
          {
            k: 1.2,
            life: 1.8 + R(),
            wt: 0.12 + 0.08 * R(),
            tone: 0.4 + 0.4 * R(),
            sink: 1.5 + 2.5 * R(),
            w: [ox * 1.2, 0, oz * 1.2],
          },
        );
      }
      if (mass > 0 && si < 2)
        events.push({
          t: ts,
          kind: 'slide',
          duration: 2.5,
          position: [e.x, e.y, e.z],
          normal: [0, 1, 0],
          velocity: [ox * 3, -2, oz * 3],
          impulse: [0, 0, 0],
          mass: mass * 2,
          energy: Math.min(30000, mass * G * 4),
          radius: 3,
          surface: surface(e.x, e.z).kind,
          source: 'stones',
        });
    });
    for (let j = 0; j < C.arcs; j++) {
      const s = ss[j % ss.length],
        pad = I.pads[s.pad],
        q = pad.track?.at?.(s.t + (push ? -0.1 : 0.1)),
        [x0, y0, z0] = q && Math.hypot(q[0] - s.position[0], q[2] - s.position[2]) < 12 ? q : s.position;
      let a = R() * 6.2832;
      if (V) {
        const side = push
          ? (V.r[0] * P.forward[0] + V.r[2] * P.forward[2] > 0 ? -1 : 1) * (j >= C.arcs - 2 ? -1 : 1)
          : j % 2
            ? 1
            : -1;
        a = Math.atan2(V.r[2] * side, V.r[0] * side) + gs() * 0.45;
      } else if (push) a = Math.atan2(-P.forward[2], -P.forward[0]) + gs() * 0.5;
      const el = (push ? 0.95 : 0.8) + 0.25 * R(),
        sp = (9 + 3 * R()) * VK,
        tj = s.t + 0.02 + 0.25 * R() * (j / C.arcs + 0.3);
      const vel = (k, w) => {
        const b = a + gs() * w,
          e = el + gs() * w * 0.6,
          v = sp * k;
        return [Math.cos(b) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(b) * Math.cos(e) * v];
      };
      const x = x0 + Math.cos(a) * pad.halfWidth * 1.2,
        z = z0 + Math.sin(a) * pad.halfWidth * 1.2,
        y = Math.max(gnd(x, z), y0 - 1) + 0.4;
      for (let i = 0; i < C.arcRocks; i++) {
        const r = i < 2 ? 0.17 + 0.07 * R() : power(R, 0.09, 0.22),
          u = R();
        const b = body(heavy, R() < 0.5 ? 'stone' : 'cinder', {
          name: 'clods',
          noKin: true,
          position: [x + gs() * 0.5, y + r, z + gs() * 0.5],
          velocity: vel(0.7 + 0.35 * u, 0.1),
          spin: jit(R, 8),
          radius: r,
          t0: tj + (1 - u) * 0.15,
          quat: randQ(R),
          density: 1200,
          drag: 0.25,
          restitution: 0.2,
          embed: 0.4,
        });
        b.user.thrown = true;
        b.user.cascade = true;
        b.user.arc = i < 3;
        b.user.settle = true;
        b.user.reports = 1;
      }
      for (let i = 0; i < 90; i++) {
        const u = R();
        spray.grit(
          [x + gs() * 0.6, y, z + gs() * 0.6],
          vel(0.55 + 0.5 * u, 0.13),
          tj + (1 - u) * 0.2,
          0.04 + 0.08 * R() ** 3,
          { max: 2.2, wt: 1, k: 0.12 + 0.15 * R(), tone: R() < 0.5 ? R() * 0.2 : 0.7 + 0.3 * R() },
        );
      }
    }
    const toC = V ? norm([V.p[0] - c[0], 0, V.p[2] - c[2]]) : [0, 0, 0];
    for (let i = 0, n = 0; i < C.veils * 3 && n < C.veils; i++) {
      const a = R() * 6.2832,
        ca = Math.cos(a),
        sa = Math.sin(a),
        face = ca * toC[0] + sa * toC[2];
      if (face > (push ? 0.5 : -0.1)) continue;
      if (push && ca * P.forward[0] + sa * P.forward[2] > 0.5) continue;
      const d = (7 + 12 * R()) * (0.6 + 0.4 * grow),
        x = c[0] + ca * d,
        z = c[2] + sa * d,
        y = Math.max(gnd(x, z), c[1] - 4);
      if (y > c[1] + 6) continue;
      n++;
      const v = 3 + 4 * R();
      spray.puff(
        [x, y + 1.2 + 3.5 * R() * grow * 0.8, z],
        [ca * v * 1.6, 0.8 + 1.5 * R(), sa * v * 1.6],
        t0 + 0.25 + d * 0.05 + R() * 0.8,
        (1.8 + 1.8 * R()) * (0.7 + 0.3 * grow),
        {
          k: 1.0,
          life: 2.6 + 1.2 * R(),
          wt: C.veilA * (0.6 + 0.8 * R()),
          tone: 0.5 + 0.4 * R(),
          sink: 0.1 * R(),
          w: [ca * 1.5 + 0.6, 0.25, sa * 1.5 + 0.4],
        },
      );
    }
  }
}

export function shedTrails({ bodies, tr, freed, spray, gnd, floor, stretch: FS, seed = 1, grow = 1 }) {
  const C = CASCADE_TUNE,
    R = rng(seed * 613 + 7),
    o = new Float32Array(10),
    o2 = new Float32Array(10);
  const start = new Map(freed.map((f) => [f.B, f.t]));
  const cand = [];
  bodies.forEach((b, i) => {
    const B = tr.list[i],
      t0 = b.t0 > -1e8 ? b.t0 : start.get(b);
    if (t0 === undefined || !B.spans.length) return;
    const sp = B.spans[0],
      end = sp.t0 + (sp.n - 1) / tr.hz;
    let t = Math.max(t0, sp.t0) + 0.05;
    if (!tr.get(i, t, o)) return;
    const p0 = [o[0], o[1], o[2]];
    tr.get(i, t + 0.1, o2);
    const v0 = [(o2[0] - o[0]) / 0.1, (o2[1] - o[1]) / 0.1, (o2[2] - o[2]) / 0.1];
    const g = G / (FS * FS);
    let T = 0.1,
      fall = 0,
      far = 0;
    for (; T < 4 && t + T < end; T += 0.1) {
      if (!tr.get(i, t + T, o2) || o2[1] < floor) break;
      const ex = p0[0] + v0[0] * T,
        ey = p0[1] + v0[1] * T - 0.5 * g * T * (T - 0.1),
        ez = p0[2] + v0[2] * T;
      if (Math.hypot(ex - o2[0], ey - o2[1], ez - o2[2]) > 0.6 + 0.25 * T) break;
      fall = Math.max(fall, p0[1] - o2[1]);
      far = Math.max(far, len(sub([o2[0], o2[1], o2[2]], p0)));
    }
    if (T < 0.6) return;
    T = Math.min(T, 2.4);
    v0[1] += 0.5 * g * 0.1;
    cand.push({
      i,
      b,
      t,
      T,
      p0,
      v0,
      end,
      q: b.radius * 4 + far * 0.1 + (b.user.arc ? 3 : b.user.cascade || b.user.edge ? 1 : 0) + R() * 0.3,
    });
  });
  cand.sort((a, b) => b.q - a.q);
  const mid = cand.length ? (Math.min(...cand.map((c) => c.t)) + Math.max(...cand.map((c) => c.t))) / 2 : 0,
    used = [0, 0];
  for (const c of cand) {
    const ph = c.t > mid ? 1 : 0;
    if (used[ph] >= C.trails) continue;
    used[ph]++;
    const r = clamp(c.b.radius * 3.0, 0.4, 0.8) * (0.8 + 0.2 * grow),
      v = c.v0.map((x) => x * FS),
      tone = 0.6 + 0.4 * R();
    spray.trail(c.p0, v, c.t, r, c.T / FS, C.trailA * (0.7 + 0.5 * R()), tone);
    const n = Math.min(5, Math.floor(c.T / 0.35));
    for (let k = 1; k <= n; k++) {
      const t = c.t + (k / (n + 0.5)) * c.T;
      if (!tr.get(c.i, t, o)) continue;
      spray.puff([o[0], o[1], o[2]], [o[7] * 0.25 * FS, o[8] * 0.25 * FS, o[9] * 0.25 * FS], t, r * (0.9 + 0.6 * R()), {
        k: 2.2,
        life: 0.9 + 0.6 * R(),
        wt: 0.14,
        tone,
        sink: 0.6,
      });
    }
    if (tr.get(c.i, c.t + c.T, o) && o[1] > floor && o[1] - gnd(o[0], o[2]) < 2)
      for (let k = 0; k < 3; k++)
        spray.puff(
          [o[0], o[1] + 0.3, o[2]],
          [(R() - 0.5) * 5, 1.5 + 2.5 * R(), (R() - 0.5) * 5],
          c.t + c.T,
          r * (1.4 + R()),
          { k: 2.0, life: 1.3, wt: 0.16, tone, sink: 0.3 },
        );
  }
}
