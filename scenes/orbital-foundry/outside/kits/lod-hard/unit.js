import {
  Kit,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  perp,
  anyPerp,
  rng,
  noise,
  fbm,
  hash,
  samples,
  resample,
  frames,
  gauss,
  TAU,
} from './kit.js';
import { record } from './record.js';
import { formShell, webbing, pack } from './form.js';
import { slab, turn, block, screw } from './machined.js';
import { Field, facet, dimple, tension, fold, adaptGrid, ambient, relief } from './cloth.js';
import { dress as x13dress } from './x13cargo-unit.js';
export function recordUnit(soft, b) {
  return record(soft.Mesh, () => soft.bagMesh(b.spec, b.shape, b.straps, { lod: 0, name: 'rec' }));
}
/*                                                                              */
export function denseUnit(soft, b, rec, o = {}) {
  const { spec, shape, straps } = b,
    { h, core, collar, z0, bay, H: HS } = shape.layout;
  const q = o.q ?? 1,
    K = new Kit(q),
    full = o.full ?? q >= 0.75,
    amp = o.amp ?? 1,
    sun = o.sun || [0, 0.5, 0.85];
  const seen = o.seen || (() => 1),
    inFrame = o.inFrame || (() => 1);
  const FACES = soft.FACES,
    faceOf = (id) => FACES.find((f) => f.id === id);
  const ops = rec.ops;
  const grp = (key) => (key?.mount != null ? 'h' + key.mount : key?.strap != null ? 'h' + key.strap : 'root');
  const foot = {};
  for (const F of FACES) foot[F.id] = [];
  const axes = (F) => [F.u, F.v];
  const addFoot = (F, c, ext, lift, name) =>
    foot[F.id].push({
      u: c[F.u],
      v: c[F.v],
      hu: ext[F.u],
      hv: ext[F.v],
      lift,
      top: clamp(lift + 2 * ext[F.a], 0.004, 0.02),
      name,
    });
  const worldExt = (op) =>
    [0, 1, 2].map(
      (i) => Math.abs(op.E[0][i]) * op.h[0] + Math.abs(op.E[1][i]) * op.h[1] + Math.abs(op.E[2][i]) * op.h[2],
    );
  for (const op of ops) {
    if (op.t === 'box') {
      const ext = worldExt(op);
      if (op.c[2] < z0 - 0.005 && ext[0] > h[0] * 0.5) continue;
      for (const F of FACES) {
        if (F.a === 2) continue;
        const d = op.c[F.a] * F.s - h[F.a];
        if (d - ext[F.a] < 0.02 && d > -0.03) addFoot(F, op.c, ext, d - ext[F.a], op.name);
      }
    } else if (op.t === 'grid' && !/^(cloth|cush)/.test(op.name) && op.key?.strap == null) {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (const v of op.V)
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i], v[0][i]);
          hi[i] = Math.max(hi[i], v[0][i]);
        }
      const c = mix(lo, hi, 0.5),
        ext = mul(sub(hi, lo), 0.5);
      if (ext[0] > h[0] * 0.95 && ext[1] > h[1] * 0.95) continue;
      for (const F of FACES) {
        if (F.a === 2) continue;
        const d = c[F.a] * F.s - h[F.a];
        if (Math.abs(d) < 0.03 && ext[F.a] < 0.03) addFoot(F, c, ext, d - ext[F.a], op.name);
      }
    } else if (op.t === 'lathe') {
      const r = Math.max(...op.prof.map((p) => p[1]));
      for (const F of FACES) {
        if (F.a === 2) continue;
        const d = op.c[F.a] * F.s - h[F.a];
        if (Math.abs(d) < 0.02 && op.ax[F.a] * F.s > 0.7) addFoot(F, op.c, [r, r, r], d);
      }
    }
  }
  const clear = (F, u, v) => {
    let d = 1;
    for (const f of foot[F.id]) {
      const du = Math.abs(u - f.u) - f.hu,
        dv = Math.abs(v - f.v) - f.hv;
      d = Math.min(d, Math.max(du, dv));
    }
    return d;
  };
  const fields = o.fields || {};
  const seed0 = Math.floor((spec.seed ?? 3) * 100);
  const panel = (F, kind) => {
    const id = kind + F.id;
    if (fields[id]) return fields[id];
    const R = rng(seed0 + FACES.indexOf(F) * 17 + (kind === 'cush' ? 5 : 0));
    const front = F.a === 2;
    const ka = front ? 0 : F.a === 0 ? 1 : 0,
      kb = front ? 1 : 2;
    const a0 = -h[ka],
      a1 = h[ka],
      b0 = front ? -h[1] : kind === 'cloth' ? z0 : core,
      b1 = front ? h[1] : kind === 'cloth' ? core : h[2];
    const W = a1 - a0,
      Hh = b1 - b0,
      Fd = new Field(W, Hh, front ? 0.002 : 0.0025);
    const s = (R() * 999) | 0;
    const L = [sun[ka], sun[kb], sun[F.a] * F.s];
    const shade = 1 - smooth(0.02, 0.3, L[2]);
    const fill = o.fill ? [o.fill[ka], o.fill[kb]] : front ? [L[0] * 0.5, -1] : [L[0], L[1] || 1];
    const light = shade > 0.5 ? fill : [L[0], L[1]];
    const clr = (x, y) => {
      const p = [0, 0, 0];
      p[ka] = x + a0;
      p[kb] = y + b0;
      return clear(F, p[F.u], p[F.v]);
    };
    const tight = (x, y) => {
      if (!o.inFrame) return 1;
      const p = [0, 0, 0];
      p[ka] = x + a0;
      p[kb] = y + b0;
      p[F.a] = F.s * h[F.a];
      return inFrame(p, true);
    };
    if (front) {
      const gain = amp * (1 + (o.shadeGain ?? 0.45) * shade);
      Fd.fill((x, y) => {
        const d = Math.min(x, W - x, y, Hh - y);
        let v = 0.0022 * gauss((d - 0.034) / 0.009) - 0.0034 * gauss((d - 0.049) / 0.007);
        v +=
          ((noise(x * 3.4, y * 3.4, s + 3) - 0.5) * 0.012 + (noise(x * 8, y * 8, s + 4) - 0.5) * 0.003) *
          smooth(0.05, 0.16, d);
        return v * gain * smooth(0.012, 0.03, d);
      });
      const m = 0.055,
        C = [];
      const pull = (x, y, a, Lc, k = 1, oo = {}) => {
        const wd = (0.013 + R() * 0.006) * (0.8 + 0.25 * k),
          A = (0.0068 + R() * 0.002) * k * gain;
        const lit = -Math.sin(a) * light[0] + Math.cos(a) * light[1];
        tension(Fd, x, y, a, Lc, wd, A, R, {
          rise: 0.12,
          fall: 0.55,
          steep: Math.max(0.7, 0.011 / wd),
          trough: 0.4,
          reach: 3.2,
          side: Math.abs(lit) > 0.1 ? Math.sign(lit) : undefined,
          ...oo,
        });
        C.push([x, y, a, Lc]);
      };
      let flip = R() < 0.5 ? 1 : -1,
        up = 1,
        part = false;
      if (o.inFrame) {
        const Q = [0, 0, 0, 0];
        let tot = 0;
        for (let i = 0; i < 10; i++)
          for (let jj = 0; jj < 10; jj++) {
            const w = tight(((i + 0.5) / 10) * W, ((jj + 0.5) / 10) * Hh);
            Q[(i < 5 ? 0 : 1) + (jj < 5 ? 2 : 0)] += w;
            tot += w;
          }
        if (tot < 85 && tot > 0) {
          part = true;
          const k = Q.indexOf(Math.max(...Q));
          flip = k & 1 ? -1 : 1;
          up = k & 2 ? -1 : 1;
        }
      }
      const X = (x) => (flip > 0 ? x : W - x),
        Y = (y) => (up > 0 ? y : Hh - y),
        AN = (a) => Math.atan2(Math.sin(a) * up, Math.cos(a) * flip);
      const P = (x, y, a, Lc, k, oo) => pull(X(x), Y(y), AN(a), Lc, k, oo);
      const j = (v) => (R() - 0.5) * v;
      const sideOf = (a) => {
        const l = -Math.sin(a) * light[0] + Math.cos(a) * light[1];
        return Math.abs(l) > 0.1 ? Math.sign(l) : undefined;
      };
      const soft = (x0, y0, x1, y1, k = 1, oo = {}) => {
        const x = X(x0),
          y = Y(y0),
          dx = X(x1) - x,
          dy = Y(y1) - y,
          a = Math.atan2(dy, dx);
        fold(Fd, x, y, a, Math.hypot(dx, dy), (0.021 + R() * 0.005) * (0.8 + 0.25 * k), 0.0066 * k * gain, R, {
          side: sideOf(a),
          ...oo,
        });
      };
      const tack = (x, y, k = 1, a) =>
        dimple(Fd, X(x), Y(y), 0.02 + R() * 0.006, 0.0062 * k * gain, R, {
          a: a === undefined ? undefined : AN(a),
          e: 1.3 + R() * 0.5,
        });
      const c0 = m + 0.005,
        top = Hh - c0;
      if (part) {
        P(m, Hh - m - 0.02, -0.22 + j(0.06), 0.48 + R() * 0.04, 1.4, {
          fall: 0.45,
          bend: 0.03 * flip * up,
          steep: 0.85,
        });
        soft(c0, top - 0.07, c0 + 0.34 + j(0.04), top - 0.17 + j(0.03), 1.3, { bend: 0.08 * flip * up });
      } else {
        P(m, Hh - m - 0.01, -0.5 + j(0.2), 0.4 + R() * 0.06, 1.15, { steep: 0.85 });
        P(W - m, Hh * (0.62 + j(0.1)), Math.PI + 0.42 + j(0.2), 0.34 + R() * 0.06, 1.05, { steep: 0.85 });
        soft(c0, top - 0.06, c0 + 0.26, top - 0.1, 0.8);
      }
      const t1 = [W * 0.36 + j(0.03), Hh * 0.36 + j(0.03)],
        t2 = [W * 0.68 + j(0.03), Hh * 0.42 + j(0.03)],
        t3 = [W * 0.56 + j(0.03), Hh * 0.66 + j(0.02)];
      const past = (p, q, k = 0.25) => [q[0] + (q[0] - p[0]) * k, q[1] + (q[1] - p[1]) * k];
      const out = (p, a, L, k, oo) =>
        soft(p[0], p[1], p[0] + Math.cos(a) * L, p[1] + Math.sin(a) * L, k, { rise: 0.18, ...oo });
      const A0 = [c0, c0 + 0.004],
        A1 = [W - c0, c0 + 0.004],
        a0 = Math.atan2(t1[1] - A0[1], t1[0] - A0[0]),
        a1 = Math.atan2(t2[1] - A1[1], t2[0] - A1[0]);
      soft(...A0, ...past(A0, t1, 0.35), 1.1);
      out([c0 + 0.03, c0], a0 - 0.42, 0.3, 0.7, { rise: 0.14 });
      soft(...A1, ...past(A1, t2, 0.4), 1.0);
      out([c0, c0 + 0.05], a0 + 0.5, 0.2, 0.6, { rise: 0.14 });
      out(t1, a0 + 0.25 + j(0.2), 0.2, 0.6);
      out(t2, a1 - 0.35 + j(0.2), 0.19, 0.65);
      out(t3, 0.15 + j(0.3), 0.2, 0.55);
      tack(...t1, 1.1, a0);
      tack(...t2, 1, a1);
      tack(...t3, 0.9, 0.15);
      const T = [t1, t2, t3];
      for (let k = 0; k < 400 && T.length < 11; k++) {
        const x = lerp(0.12, W - 0.12, R()),
          y = lerp(0.11, Hh - 0.13, R());
        if (T.some((t) => Math.hypot(t[0] - x, t[1] - y) < 0.11) || Math.abs(Fd.at(X(x), Y(y))) > 0.006 * gain)
          continue;
        T.push([x, y]);
        tack(x, y, 0.35 + 0.6 * R(), Math.atan2(Hh / 2 - y, W / 2 - x) + j(1.2));
      }
      const po = { gap: 0.07, len: 0.08, wd: 0.012, amp: 0.0018 * gain, lean: 0.6, sharp: 0.2 };
      if (up > 0) Fd.puckers(W - m, Hh - m, m, Hh - m, 1, R, po);
      else Fd.puckers(m, m, W - m, m, 1, R, po);
      const lim = 0.012 * Math.max(1, amp);
      for (let i = 0; i < Fd.H.length; i++) Fd.H[i] = lim * Math.tanh(Fd.H[i] / lim);
    } else if (kind === 'cush') {
      Fd.fill((x, y) => {
        const d = Math.min(x, W - x, y, Hh - y),
          inside = smooth(0.015, 0.04, d);
        return (-0.0022 * gauss((d - 0.049) / 0.008) + (noise(x * 5, y * 5, s) - 0.5) * 0.005 * inside) * amp;
      });
      for (let x = 0.1 + R() * 0.06; x < W - 0.08; x += 0.1 + R() * 0.12)
        dimple(Fd, x, Hh * (0.35 + R() * 0.2), 0.012, 0.0034 * (0.4 + R() * 0.8) * amp, R, { a: (R() - 0.5) * 0.8 });
      for (let x = 0.08 + R() * 0.1; x < W - 0.08; x += 0.14 + R() * 0.14)
        tension(Fd, x, Hh * (0.3 + R() * 0.4), (R() - 0.5) * 0.7, 0.08 + R() * 0.06, 0.012, 0.002 * amp, R, {
          steep: 1,
          trough: 0.3,
          rise: 0.3,
        });
      Fd.puckers(0.03, 0.02, W - 0.03, 0.02, 1, R, { gap: 0.04, len: 0.04, wd: 0.008, amp: 0.0015 * amp });
    } else {
      Fd.fill((x, y) => {
        const d = Math.min(x, W - x, y, Hh - y);
        return (-0.0018 * gauss((d - 0.033) / 0.006) + (noise(x * 5, y * 5, s) - 0.5) * 0.004) * amp;
      });
      const nF = Math.round((W * Hh) / 0.02);
      const across = Math.atan2(light[1], light[0]) + Math.PI / 2,
        sideOf = (a) => {
          const l = -Math.sin(a) * light[0] + Math.cos(a) * light[1];
          return Math.abs(l) > 0.1 ? Math.sign(l) : undefined;
        };
      for (let k = 0; k < nF; k++) {
        const x = lerp(0.05, W - 0.05, R()),
          y = lerp(0.04, Hh - 0.04, R()),
          a = R() < 0.7 ? across + (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 1.3 : R() * TAU;
        tension(Fd, x, y, a, 0.1 + R() * 0.12, 0.009 + R() * 0.005, (0.0032 + R() * 0.0016) * amp, R, {
          steep: 0.7,
          side: sideOf(a),
        });
      }
      for (let k = 0; k < nF; k++)
        facet(
          Fd,
          R() * W,
          R() * Hh,
          R() * TAU,
          0.05 + R() * 0.08,
          0.008,
          (R() < 0.6 ? 1 : -1) * (0.0012 + R() * 0.0012) * amp,
          R,
        );
      const T = [];
      for (let k = 0; k < 120; k++) {
        const x = lerp(0.06, W - 0.06, R()),
          y = lerp(0.06, Hh - 0.05, R());
        if (clr(x, y) < 0.02 || T.some((t) => Math.hypot(t[0] - x, t[1] - y) < 0.08 + R() * 0.07)) continue;
        T.push([x, y]);
        dimple(Fd, x, y, 0.012, 0.0034 * (0.4 + R() * 0.8) * amp, R);
      }
      Fd.puckers(0.03, 0.036, W - 0.03, 0.036, 1, R, { gap: 0.03, len: 0.035, wd: 0.006, amp: 0.002 * amp });
      Fd.puckers(W - 0.03, Hh - 0.036, 0.03, Hh - 0.036, 1, R, { gap: 0.03, len: 0.035, wd: 0.006, amp: 0.002 * amp });
      for (const f of foot[F.id]) {
        const c = [0, 0, 0],
          e = [0, 0, 0];
        c[F.u] = f.u;
        c[F.v] = f.v;
        e[F.u] = f.hu;
        e[F.v] = f.hv;
        const x = c[ka] - a0,
          y = c[kb] - b0,
          ex = e[ka],
          ey = e[kb];
        if (ey > ex * 2.5) {
          Fd.puckers(x + ex, y - ey, x + ex, y + ey, -1, R, {
            gap: 0.045,
            len: 0.06,
            wd: 0.007,
            amp: 0.0025 * amp,
            lean: 1.4,
          });
          Fd.puckers(x - ex, y - ey, x - ex, y + ey, 1, R, {
            gap: 0.045,
            len: 0.06,
            wd: 0.007,
            amp: 0.0025 * amp,
            lean: 1.4,
          });
        } else if (ex > ey * 2.5) {
          Fd.puckers(x - ex, y - ey, x + ex, y - ey, -1, R, {
            gap: 0.045,
            len: 0.06,
            wd: 0.007,
            amp: 0.0025 * amp,
            lean: 1.4,
          });
        } else if (ex > 0.02)
          for (const [sx, sy] of [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
          ])
            if (R() < 0.6)
              tension(
                Fd,
                x + sx * ex,
                y + sy * ey,
                Math.atan2(sy, sx) + (R() - 0.5) * 0.6,
                0.07 + R() * 0.07,
                0.009,
                0.0035 * amp,
                R,
                { rise: 0.08, steep: 0.7 },
              );
      }
      for (let j = 0; j < Fd.ny; j++)
        for (let i = 0; i < Fd.nx; i++) {
          const x = i * Fd.cell,
            y = j * Fd.cell,
            k = j * Fd.nx + i,
            d = Math.min(x, W - x, y, Hh - y),
            c = clr(x, y);
          let v = Fd.H[k] * smooth(0.012, 0.03, d);
          const hold = smooth(0.0, 0.025, c);
          v = v > 0 ? v * hold : v * (0.3 + 0.7 * hold);
          Fd.H[k] = clamp(v, -0.006, 0.006);
          if (Fd.T) Fd.T[k] *= hold;
        }
    }
    if (!o.bare) Fd.bake(L, { k: front ? 45 : 80, r1: 0.01, r2: 0.035 });
    const N = Fd.H.length,
      S = (Fd.S = new Float32Array(N)),
      T = Fd.T || new Float32Array(N);
    const amb = shade > 0.05 ? ambient(Fd, fill, { occ: o.occ ?? 1.5, dir: o.dir ?? 0.9 }) : null;
    let mean = 0;
    if (amb) {
      for (let i = 0; i < N; i++) mean += amb[i];
      mean /= N;
    }
    const rel = shade < 0.95 ? relief(Fd, L, (o.relief ?? (front ? 1.7 : 0.7)) * (0.6 + 0.27 * amp)) : null;
    for (let i = 0; i < N; i++)
      S[i] = clamp(
        T[i] * (front ? 0.15 : 0.12) +
          (amb ? (amb[i] - mean) * shade * (o.amb ?? 1) : 0) +
          (rel ? rel[i] * (1 - shade) : 0),
        -0.6,
        1,
      );
    for (let i = 0; i < N; i++) S[i] = 0.9 * Math.tanh(S[i] / 0.9);
    return (fields[id] = { Fd, ka, kb, a0, a1, b0, b1, shade });
  };
  const baseGrid = new Map(
    ops.filter((op) => op.t === 'grid' && /^(cloth|cush)/.test(op.name)).map((op) => [op.name, op]),
  );
  K.kept = new Set();
  const form = o.form
    ? formShell({ spec, shape, FACES, sun, seen, inFrame: o.inFrame, feet: (id) => foot[id], o: o.form, cache: fields })
    : null;
  if (form && o.form.map) pack(form);
  K.form = form;
  K.detail = form ? (o.detail ?? 1) : 1;
  const plain = !!form && !!o.form.plain;
  const shell = (F, kind) => {
    const w = seen(F.id),
      name = kind + F.id;
    if (form?.has(name)) return;
    if ((w <= 0 || form) && baseGrid.has(name)) {
      const op = baseGrid.get(name);
      K.kept.add(name);
      if (form && o.live) return;
      K.grid(name, op.nu, op.nv, (i, j) => {
        const v = op.V[j * (op.nu + 1) + i];
        return [v[0], v[1], v[2], v[3], v[5] ?? 1, 100];
      });
      return;
    }
    const { Fd, ka, kb, a0, a1, b0, b1, shade } = panel(F, kind),
      front = F.a === 2;
    const step = (w > 0.5 ? (front ? 0.014 : 0.012) : 0.016) / q;
    const hem = kind === 'cush' ? [0.012, 0.024, 0.034, 0.042, 0.049, 0.056] : [0.01, 0.02, 0.027, 0.033, 0.039];
    const W = a1 - a0,
      Hh = b1 - b0,
      forced = (L) => (q < 0.5 ? [] : hem.flatMap((m) => [m, L - m]).filter((v) => v > 0 && v < L));
    const fA = forced(W),
      fB = forced(Hh);
    if (F.a === 0 && kind === 'cloth') {
      fA.push(...[bay.y0 - 0.006, bay.y0 + 0.01, bay.y1 - 0.01, bay.y1 + 0.006].map((v) => v - a0));
      fB.push(...[bay.z0 - 0.006, bay.z0 + 0.01, bay.z1 - 0.01, bay.z1 + 0.006].map((v) => v - b0));
    }
    const pt = (x, y) => {
      const p3 = [0, 0, 0];
      p3[ka] = x + a0;
      p3[kb] = y + b0;
      p3[F.a] = F.s * h[F.a];
      return p3;
    };
    const mask = o.inFrame ? (x, y) => inFrame(pt(x, y)) : null;
    const thin = (L, at) =>
      !mask
        ? L
        : L.filter(
            (v, i) =>
              i === 0 ||
              i === L.length - 1 ||
              i % 3 === 0 ||
              [0.1, 0.3, 0.5, 0.7, 0.9].some((t) => mask(...at(v, t)) > 0.02),
          );
    const A = thin(samples(0, W, step, fA, step * 0.4), (v, t) => [v, t * Hh]),
      B = thin(samples(0, Hh, step, fB), (v, t) => [t * W, v]);
    const out = [0, 0, 0];
    out[F.a] = F.s;
    const e1 = (front ? 0.0035 : 0.0045) / Math.max(q, 0.6),
      e0 = 0.008,
      tilt = 1 + 0.5 * shade;
    const fadeAt = (p3) =>
      smooth(0.004, 0.02, Math.min(h[ka] - Math.abs(p3[ka]), front ? h[1] - Math.abs(p3[1]) : h[2] - p3[2]));
    const H = (x, y) => Fd.at(x, y) * fadeAt(pt(x, y)) + Fd.at(x, y, Fd.S) * 0.004;
    const fine = w > 0.5;
    adaptGrid(
      K,
      name,
      A,
      B,
      (x, y) => {
        const p3 = pt(x, y),
          fd = fadeAt(p3),
          { p, n: n0 } = shape.at(p3, Fd.at(x, y) * fd);
        if (o.bare) return [p, n0, 0, 0, 1, 0];
        const xa = Math.max(0, x - e0),
          xb = Math.min(W, x + e0),
          ya = Math.max(0, y - e0),
          yb = Math.min(Hh, y + e0);
        const du = sub(shape.at(pt(xb, y)).p, shape.at(pt(xa, y)).p),
          dv = sub(shape.at(pt(x, yb)).p, shape.at(pt(x, ya)).p);
        let n = norm(cross(du, dv), n0);
        if (dot(n, n0) < 0) n = mul(n, -1);
        if (fd > 0) {
          const ga = ((Fd.at(x + e1, y) - Fd.at(x - e1, y)) / (2 * e1)) * fd * tilt,
            gb = ((Fd.at(x, y + e1) - Fd.at(x, y - e1)) / (2 * e1)) * fd * tilt;
          n = norm(mad(mad(n, norm(du), -ga), norm(dv), -gb));
        }
        const ao0 = 0.82 + 0.18 * smooth(0, 0.04, Math.min(h[F.u] - Math.abs(p3[F.u]), h[F.v] - Math.abs(p3[F.v])));
        let ao = ao0 * Fd.at(x, y, Fd.AO);
        if (kind === 'cloth') ao *= 0.6 + 0.4 * smooth(-0.002, 0.02, clear(F, p3[F.u], p3[F.v]));
        const sh = clamp(
          Fd.at(x, y, Fd.S) * fd + Fd.at(x, y, Fd.SH) * 0.45 + (front ? 0 : clamp(Fd.at(x, y, Fd.C) * 120) * 0.2),
          -1,
          1,
        );
        return [p, n, p3[F.u] * F.us, p3[F.v] * F.vs, ao, 20 + 8 * sh];
      },
      H,
      out,
      ((front ? 0.00045 : 0.0007) * Math.max(0.7, amp)) / q,
      fine ? (q > 0.8 && (front || mask) ? 2 : 1) : 0,
      mask,
    );
  };
  for (const F of FACES) {
    if (F.id === '-z') continue;
    if (F.id === '+z') {
      shell(F, 'cush');
      continue;
    }
    shell(F, 'cloth');
    shell(F, 'cush');
  }
  K.fields = fields;
  const web = (op, idx) => {
    const W4 = op.nu + 1,
      n = op.nv,
      C = [],
      N = [],
      A = [],
      Ls = [];
    for (let j = 0; j <= n; j++) {
      const l = op.V[j * W4 + 1],
        r = op.V[j * W4 + 2];
      C.push(mix(l[0], r[0], 0.5));
      N.push(l[1]);
      A.push(norm(sub(r[0], l[0])));
      Ls.push(l[3]);
    }
    const hw = Math.abs(op.V[0][2]),
      thick = Math.max(0.002, -dot(sub(op.V[0][0], op.V[1][0]), N[0]) / 1.5);
    const L = Ls[n],
      ring = dist(C[0], C[n]) < 0.01,
      seam = /seam/.test(op.name);
    const vis = (c) => {
      const e = c.map((v, i) => v / h[i]);
      const k = Math.abs(e[0]) > Math.abs(e[1]) ? 0 : 1;
      return inFrame(c) > 0 ? seen((e[k] > 0 ? '+' : '-') + 'xy'[k]) : 0;
    };
    if (Math.max(...C.map(vis)) <= 0) return copy(op);
    if (plain) return copy(op);
    if (form)
      return webbing(K, op, idx, {
        fine: (c) => vis(c) > 0.5,
        step: 0.03 / K.detail,
        plain: seam || K.detail < 0.6,
        thick,
        room: o.form.room,
      });
    const pitch = 0.016;
    const st = [];
    for (let j = 0; j < n; j++) {
      const seg = Ls[j + 1] - Ls[j],
        sp = vis(C[j]) > 0.5 ? (seam ? 0.022 : ring ? 0.016 : 0.011) / q : 1,
        m = Math.max(1, Math.round(seg / sp));
      for (let i = 0; i < m; i++) st.push([j, i / m]);
    }
    st.push([n - 1, 1]);
    const cols =
      !full || q < 0.5
        ? [-1, -0.88, -0.72, 0, 0.72, 0.88, 1]
        : seam
          ? [-1, -0.85, -0.6, -0.45, -0.3, 0.3, 0.45, 0.6, 0.85, 1]
          : [-1, -0.9, -0.8, -0.72, -0.64, 0, 0.64, 0.72, 0.8, 0.9, 1];
    const R = rng(idx * 31 + 7),
      ph = R() * 10;
    K.grid(
      op.name,
      cols.length - 1,
      st.length - 1,
      (i, jj) => {
        const [j, t] = st[jj];
        let c = mix(C[j], C[j + 1], t),
          nn = norm(mix(N[j], N[j + 1], t)),
          a = norm(mix(A[j], A[j + 1], t));
        const s = lerp(Ls[j], Ls[j + 1], t),
          x = cols[i],
          ax = Math.abs(x);
        let y = 0,
          ao = 1,
          e = 0;
        if (ax > 0.99) {
          y = -thick * 1.5;
          ao = 0.6;
        } else {
          y = -thick * 0.5 * smooth(0.82, 1, ax);
          if (q >= 0.5) {
            if (seam) {
              const g = gauss((ax - 0.45) / 0.12);
              y += 0.0012 * (1 - ax * ax) - 0.0012 * g;
              ao = 1 - 0.4 * g;
              e = g * 0.6;
            } else {
              const fine = vis(c) > 0.5 && full ? 1 : 0;
              const tw = Math.sin(((s + ax * hw * 0.9) / pitch) * TAU),
                warp = Math.sin(((x * hw) / 0.008) * TAU);
              y += 0.0008 * (1 - ax * ax) + fine * (0.00025 * tw * (0.5 + 0.5 * warp) + 0.0002 * warp);
              const g = gauss((ax - 0.72) / 0.07);
              y -= 0.001 * g;
              y += (noise(s * 18, ph, 3) - 0.5) * 0.0016 * (0.4 + ax);
              ao = 1 - 0.3 * g - 0.06 * fine * (0.5 - 0.5 * tw);
              e = g * 0.4;
            }
          }
        }
        const p = mad(mad(c, a, x * hw), nn, y);
        return [p, q < 0.5 ? norm(mad(nn, a, ax > 0.99 ? x * 0.8 : 0)) : null, x * hw, s, ao, e];
      },
      {
        out: (p) => {
          let best = 0,
            bd = 1e9;
          for (let j = 0; j <= n; j++) {
            const d = dist(p, C[j]);
            if (d < bd) {
              bd = d;
              best = j;
            }
          }
          return N[best];
        },
      },
    );
  };
  const ringAt = (s, z) => {
    let x, y;
    if (s < 2 * h[0]) {
      x = -h[0] + s;
      y = h[1];
    } else if ((s -= 2 * h[0]) < 2 * h[1]) {
      x = h[0];
      y = h[1] - s;
    } else if ((s -= 2 * h[1]) < 2 * h[0]) {
      x = h[0] - s;
      y = -h[1];
    } else {
      s -= 2 * h[0];
      x = -h[0];
      y = -h[1] + s;
    }
    return [x, y, z];
  };
  const pipe = (op, idx) => {
    const r = op.r,
      closed = dist(op.pts[0], op.pts[op.pts.length - 1]) < 0.01;
    const metal = op.name === 'metal';
    let pts = op.pts;
    if (!closed && !pts.some((p) => inFrame(p) > 0)) return copy(op);
    if (!closed) {
      const c = pts[pts.length >> 1],
        e = c.map((v, i) => v / h[i]);
      if (
        Math.max(
          Math.abs(e[0]) > 0.8 ? seen(e[0] > 0 ? '+x' : '-x') : 0,
          Math.abs(e[1]) > 0.8 ? seen(e[1] > 0 ? '+y' : '-y') : 0,
        ) <= 0
      )
        return copy(op);
    }
    if (plain) {
      if (!closed || metal) return copy(op);
      const per = 4 * (h[0] + h[1]),
        m = 96,
        P = [];
      for (let i = 0; i <= m; i++) {
        const c = ringAt((i / m) * per, h[2] - 0.006);
        P.push(shape.at(c, -0.003 + form.lift(c)).p);
      }
      K.lifted = op.name;
      return K.tube(op.name, P, r, 6, { e: () => 100 });
    }
    if (closed && !metal) {
      const per = 4 * (h[0] + h[1]),
        m = Math.round(per / (0.02 / q)),
        z = h[2] - 0.006;
      pts = [];
      for (let i = 0; i <= m; i++) {
        let s = (i / m) * per,
          x,
          y;
        if (s < 2 * h[0]) {
          x = -h[0] + s;
          y = h[1];
        } else if ((s -= 2 * h[0]) < 2 * h[1]) {
          x = h[0];
          y = h[1] - s;
        } else if ((s -= 2 * h[1]) < 2 * h[0]) {
          x = h[0] - s;
          y = -h[1];
        } else {
          s -= 2 * h[0];
          x = -h[0];
          y = -h[1] + s;
        }
        pts.push(shape.at([x, y, z], -0.003 + (form ? form.lift([x, y, z]) : 0)).p);
      }
    } else pts = resample(pts, (metal ? 0.008 : 0.014) / q);
    if (metal) {
      K.tube(op.name, pts, r, K.n(12, 6));
      return;
    }
    const sd = idx * 3.1,
      S = [0];
    for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i], pts[i - 1]));
    const fr = pts.map((p, j) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, j + 1)], pts[Math.max(0, j - 1)]));
      const k = p.map((v, i) => clamp(v, -h[i] + 0.05, h[i] - 0.05));
      const o2 = norm(perp(sub(p, k), t), anyPerp(t));
      return { o: o2, a: cross(t, o2) };
    });
    const prof =
      !full || q < 0.5 ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.88, -0.74, -0.6, -0.46, 0, 0.46, 0.6, 0.74, 0.88, 1];
    K.grid(
      op.name,
      prof.length - 1,
      pts.length - 1,
      (i, j) => {
        const x = prof[i],
          ax = Math.abs(x),
          p = pts[j],
          { o: o2, a } = fr[j],
          sl = S[j];
        const corner = closed ? smooth(0.75, 0.95, Math.min(Math.abs(p[0]) / h[0], Math.abs(p[1]) / h[1])) : 0;
        const g = (noise(sl * 60, sd + (x > 0 ? 5 : 0), 1) - 0.5) * (0.0022 + 0.003 * corner) * (0.4 + ax);
        const st = gauss((ax - 0.6) / 0.1);
        const ang = x * 1.3,
          R0 = r * 1.15;
        const rad = r * 0.55 - ax * ax * r * 0.4 + g - st * 0.0012 - (ax > 0.99 ? 0.004 : 0);
        const pos = mad(mad(p, a, Math.sin(ang) * R0), o2, rad + (Math.cos(ang) - 1) * R0 * 0.8);
        return [pos, null, x * r, sl, 1 - 0.35 * st - (ax > 0.99 ? 0.4 : 0), st * 0.5];
      },
      {
        out: (p) => {
          let best = 0,
            bd = 1e9;
          for (let j = 0; j < pts.length; j++) {
            const dd = dist(p, pts[j]);
            if (dd < bd) {
              bd = dd;
              best = j;
            }
          }
          return fr[best].o;
        },
      },
    );
  };
  const patch = (op) => {
    if (plain) return copy(op);
    const W = op.nu + 1,
      at = (u, v) => {
        const fu = clamp(u) * op.nu,
          fv = clamp(v) * op.nv,
          i = Math.min(op.nu - 1, fu | 0),
          j = Math.min(op.nv - 1, fv | 0),
          s = fu - i,
          t = fv - j;
        const A = op.V[j * W + i],
          B = op.V[j * W + i + 1],
          C = op.V[(j + 1) * W + i],
          D = op.V[(j + 1) * W + i + 1];
        return {
          p: mix(mix(A[0], B[0], s), mix(C[0], D[0], s), t),
          n: norm(mix(A[1], D[1], 0.5)),
          u: lerp(A[2], B[2], s),
          v: lerp(A[3], C[3], t),
        };
      };
    const w = dist(op.V[0][0], op.V[op.nu][0]),
      hh = dist(op.V[0][0], op.V[op.nv * W][0]);
    const nu = K.n(w / 0.02, 2),
      nv = K.n(hh / 0.02, 2),
      lift = op.name === 'label' ? 0.012 : op.name === 'velcro' ? 0.004 : 0.01;
    const sink = op.name === 'velcro' ? 0 : lift - 0.005;
    const curl = (u, v) => -sink + 0.0008 * smooth(0.75, 1.4, Math.hypot(u, v)) + 0.0003 * noise(u * 4, v * 3, 9);
    K.grid(op.name, nu, nv, (i, j) => {
      const u = i / nu,
        v = j / nv,
        r = at(u, v);
      return [mad(r.p, r.n, curl(u, v)), r.n, r.u, r.v, 1];
    });
    const edge = [];
    for (let i = 0; i < nu; i++) edge.push([i / nu, 0]);
    for (let j = 0; j < nv; j++) edge.push([1, j / nv]);
    for (let i = nu; i > 0; i--) edge.push([i / nu, 1]);
    for (let j = nv; j > 0; j--) edge.push([0, j / nv]);
    edge.push([0, 0]);
    const ctr = at(0.5, 0.5).p,
      look = op.name === 'velcro' ? 'velcro' : 'web';
    if (op.name === 'stencil') return;
    K.grid(look, edge.length - 1, 1, (i, j) => {
      const [u, v] = edge[i],
        r = at(u, v),
        o2 = norm(perp(sub(r.p, ctr), r.n));
      const pp = mad(r.p, r.n, j ? curl(u, v) : -lift - 0.004);
      return [j ? pp : mad(pp, o2, 0.001), norm(add(o2, r.n)), 0, i * 0.02, j ? 0.75 : 0.5];
    });
  };
  const copy = (op) => {
    if (op.t === 'grid')
      K.grid(op.name, op.nu, op.nv, (i, j) => {
        const v = op.V[j * (op.nu + 1) + i];
        return [v[0], v[1], v[2], v[3], v[5] ?? 1];
      });
    else if (op.t === 'box') K.rbox(op.name, op.c, op.h, Math.max(op.ch, 0.0005), op.E, { seg: 1 });
    else if (op.t === 'lathe') K.lathe(op.name, op.c, op.ax, op.prof, op.n, { crease: 2, u0: op.u0 });
    else if (op.t === 'tube') K.tube(op.name, op.pts, op.r, op.n);
  };
  const near = (a, b, e = 1e-4) => Math.abs(a - b) < e;
  const frameFor = (op, dir) => {
    let k = 0;
    for (let i = 1; i < 3; i++) if (Math.abs(dot(op.E[i], dir)) > Math.abs(dot(op.E[k], dir))) k = i;
    const z = mul(op.E[k], Math.sign(dot(op.E[k], dir)) || 1);
    let i = (k + 1) % 3,
      j = (k + 2) % 3;
    if (op.h[j] > op.h[i]) [i, j] = [j, i];
    const x = op.E[i],
      y = cross(z, x);
    return { F: { c: op.c, x, y, z }, hw: op.h[i], hh: op.h[j], ht: op.h[k] };
  };
  const outOf = (c) => {
    const e = c.map((v, i) => Math.abs(v) - h[i]);
    const k = e.indexOf(Math.max(...e));
    const d = [0, 0, 0];
    d[k] = Math.sign(c[k]);
    return d;
  };
  const faceId = (c) => {
    const d = outOf(c),
      k = d.findIndex((v) => v);
    return (d[k] > 0 ? '+' : '-') + 'xyz'[k];
  };
  const at = (F, x, y, z) => mad(mad(mad(F.c, F.x, x), F.y, y), F.z, z);
  const boltC = [0.1, h[1] + 0.004, lerp(z0, core, 0.42)];
  const TOP = (c) => ({ c, x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] }),
    ALONG = (c) => ({ c, x: [0, 0, 1], y: [1, 0, 0], z: [0, 1, 0] });
  const made = (op, sorted) => {
    const { name, c, h: hs, ch, E } = op;
    if (name === 'plate' && hs[0] > h[0]) {
      block(K, name, [c[0], c[1] - 0.004, c[2]], [hs[0], hs[1] - 0.004, hs[2]], 0.004, E);
      const pk = [];
      for (let i = 0; i < 7; i++) {
        const x = lerp(-0.27, 0.27, i / 6);
        if (shape.straps.some((s) => Math.abs(s - x) < 0.07)) continue;
        pk.push({ x, y: 0.002, w: 0.036, h: 0.012, r: 0.006, d: 0.007, look: 'anod', b: 0.0015 });
      }
      slab(K, name, TOP([c[0], c[1] + hs[1] - 0.005, c[2]]), hs[0], hs[2], 0.005, { ch: 0.002, r: 0.006, pockets: pk });
      return true;
    }
    if (c[1] < h[1] - 0.02) {
      if (c[2] < -h[2] + 0.002) {
        if (name === 'yellow') {
          block(K, name, c, hs, 0.0008, E);
          return true;
        }
        if (ch > 0 && name !== 'anod') {
          const { F, hw, hh, ht } = frameFor(op, [0, 0, -1]);
          slab(K, name, F, hw, hh, ht, { ch: Math.min(ch, 0.002), r: Math.max(0.004, ch * 1.5) });
          return true;
        }
        return false;
      }
      const { F, hw, hh, ht } = frameFor(op, outOf(c));
      if (name === 'plate' && Math.abs(c[0]) > h[0] - 0.02) {
        slab(K, name, F, hw, hh, ht, {
          ch: 0.002,
          r: 0.008,
          pockets: [-1, 1].map((s) => ({
            x: s * hw * 0.9,
            y: 0,
            w: 0.003,
            h: hh * 0.45,
            r: 0.003,
            d: 0.006,
            look: 'dark',
          })),
        });
        return true;
      }
      if (name === 'anod' && near(sorted[0], 0.006) && near(sorted[1], 0.014)) {
        const n = Math.max(1, Math.floor((2 * hw - 0.05) / 0.036)),
          pk = [];
        for (let i = 0; i < n; i++)
          pk.push({ x: (i - (n - 1) / 2) * 0.036, y: 0, w: 0.014, h: 0.0075, r: 0.005, d: 0.01, look: 'dark' });
        slab(K, name, F, hw, hh, ht, { ch: 0.0015, r: 0.005, pockets: pk });
        return true;
      }
      if (name === 'gold' && op.key?.mount != null) {
        slab(K, name, F, hw, hh, ht, { ch: 0.0018, r: 0.004 });
        return true;
      }
      if (name === 'anod' && near(ch, 0.006)) {
        block(K, name, c, hs, 0.005, E);
        return true;
      }
      return false;
    }
    if (name === 'plate' && dist(c, boltC) < 0.01) {
      const pk = [-1, 1].map((s) => ({ x: s * 0.0415, y: 0, w: 0.0045, h: 0.026, r: 0.0045, d: 0.008, look: 'anod' }));
      pk.push({ x: 0, y: -0.0415, w: 0.026, h: 0.0045, r: 0.0045, d: 0.008, look: 'anod' });
      slab(K, name, TOP(c), hs[0], hs[2], hs[1], { ch: 0.0018, r: 0.0035, pockets: pk });
      return true;
    }
    if (name === 'metal' && near(hs[2], 0.016) && near(hs[0], spec.strapW * 0.62)) {
      slab(K, name, TOP(c), hs[0], hs[2], hs[1], {
        ch: 0.0015,
        r: 0.004,
        pockets: [{ x: 0, y: 0, w: hs[0] * 0.62, h: 0.006, r: 0.005, d: 0.012, look: 'dark' }],
      });
      for (const s of [-1, 1])
        screw(K, 'anod', [c[0] + s * hs[0] * 0.81, c[1] + hs[1], c[2]], [0, 1, 0], 0.0035, 0.0025);
      return true;
    }
    if (name === 'gold' && near(hs[2], 0.03) && near(hs[1], 0.009)) {
      const F = TOP(c),
        [hw, ht, hh] = hs;
      for (const s of [-1, 1])
        slab(K, name, { c: at(F, s * (hw - 0.004), 0, 0), x: [0, 0, 1], y: [0, s, 0], z: [s, 0, 0] }, hh, ht, 0.004, {
          ch: 0.0012,
          r: 0.004,
          cs: 3,
          pockets: [{ x: 0.006, y: 0, w: 0.013, h: 0.0035, r: 0.0035, d: 0.006, look: 'anod' }],
        });
      block(K, 'anod', at(F, 0, 0, -ht + 0.002), [hw - 0.004, hh, 0.002], 0.0008, [F.x, F.y, F.z]);
      for (const y of [-hh + 0.006, hh - 0.006])
        turn(
          K,
          'metal',
          at(F, -hw + 0.006, y, 0),
          [1, 0, 0],
          [
            [0, 0.005],
            [2 * hw - 0.012, 0.005],
          ],
          24,
        );
      for (const s of [-1, 1]) screw(K, 'metal', at(F, s * hw, -0.016, 0), [s, 0, 0], 0.004, 0.002);
      return true;
    }
    if (name === 'anod' && near(hs[1], 0.004) && near(hs[2], 0.017)) {
      slab(K, name, TOP(c), hs[0], hs[2], hs[1], {
        ch: 0.0012,
        r: 0.004,
        pockets: [-1, 1].map((i) => ({
          x: 0,
          y: i * 0.0065,
          w: hs[0] * 0.75,
          h: 0.0038,
          r: 0.003,
          d: 0.007,
          look: 'dark',
        })),
      });
      return true;
    }
    if (name === 'anod' && near(sorted[0], 0.006) && near(sorted[1], 0.014)) {
      const n = Math.max(1, Math.floor((2 * hs[2] - 0.05) / 0.036)),
        pk = [];
      for (let i = 0; i < n; i++)
        pk.push({ x: (i - (n - 1) / 2) * 0.036, y: 0, w: 0.014, h: 0.0075, r: 0.005, d: 0.01, look: 'dark' });
      slab(K, name, ALONG(c), hs[2], hs[0], hs[1], { ch: 0.0015, r: 0.005, pockets: pk });
      return true;
    }
    if (name === 'gold' && op.key?.mount != null && near(sorted[0], 0.007)) {
      const pk =
        hs[2] > 0.017
          ? [-1, 1].map((s) => ({
              x: s * (hs[2] - 0.0055),
              y: 0,
              w: 0.0022,
              h: hs[0] * 0.6,
              r: 0.002,
              d: 0.006,
              look: 'anod',
              b: 0.0008,
            }))
          : [];
      slab(K, name, ALONG(c), hs[2], hs[0], hs[1], { ch: 0.0018, r: 0.004, pockets: pk });
      return true;
    }
    if (name === 'anod' && near(ch, 0.006)) {
      block(K, name, [c[0], c[1] - 0.004, c[2]], [hs[0], hs[1] - 0.004, hs[2]], 0.004, E);
      slab(K, name, ALONG([c[0], c[1] + hs[1] - 0.005, c[2]]), hs[2], hs[0], 0.005, {
        ch: 0.002,
        r: 0.006,
        pockets: [{ x: -0.006, y: 0, w: hs[2] * 0.5, h: hs[0] * 0.5, r: 0.005, d: 0.008, look: 'dark', b: 0.0015 }],
      });
      screw(K, 'metal', [c[0], c[1] + hs[1], c[2] + hs[2] * 0.62], [0, 1, 0], 0.004, 0.002);
      return true;
    }
    if (name === 'yellow') {
      block(K, name, c, hs, 0.0008, E);
      return true;
    }
    return false;
  };
  const turned = (op, rmax, amax) => {
    const { name, c, ax, prof: P, n } = op,
      m = P.length;
    if (m === 3 && rmax <= 0.0085 && P[2][1] === 0) {
      screw(K, name, c, ax, rmax, amax * 1.1, { washer: name === 'anod' ? 'metal' : 'anod' });
      return true;
    }
    if (name === 'metal' && m === 4 && near(P[0][1], 0.036) && near(P[3][1], 0.02)) {
      turn(
        K,
        name,
        c,
        ax,
        [
          [-0.001, 0.0365, 0.6],
          [0.0045, 0.0365],
          [0.006, 0.035],
          [0.006, 0.0325, 0.55],
          [0.0105, 0.0325],
          [0.012, 0.031],
          [0.012, 0.0285],
        ],
        64,
      );
      turn(
        K,
        'anod',
        c,
        ax,
        [
          [0.012, 0.0285, 0.7],
          [0.0085, 0.028, 0.4],
          [0.0085, 0.0255, 0.4],
          [0.012, 0.025, 0.7],
        ],
        64,
      );
      turn(
        K,
        name,
        c,
        ax,
        [
          [0.012, 0.025],
          [0.012, 0.0225],
          [0.0095, 0.02, 0.8],
        ],
        64,
      );
      return true;
    }
    if (name === 'dark' && m === 3 && n === 6) {
      const [a1, r1] = P[0],
        r0 = P[1][1];
      turn(
        K,
        'metal',
        c,
        ax,
        [
          [0.0095, r1, 0.7],
          [0.006, r1, 0.5],
          [0.006, r1 * 0.8, 0.5],
        ],
        48,
      );
      turn(
        K,
        name,
        c,
        ax,
        [
          [0.0095, r1, 0.6],
          [0.002, r0, 0.3],
          [0.002, 0, 0.3],
        ],
        6,
        { crease: 2 },
      );
      turn(
        K,
        'gold',
        c,
        ax,
        [
          [0.002, r0 * 0.55, 0.5],
          [a1 - 0.0045, r0 * 0.55, 0.9],
          [a1 - 0.003, r0 * 0.46],
          [a1 - 0.003, 0],
        ],
        6,
        { crease: 2 },
      );
      return true;
    }
    if (name === 'gold' && op.key?.mount != null && m === 4 && P[2][0] > 0.03) {
      const f = P[1][0],
        r0 = P[0][1],
        r = P[2][1],
        L = P[2][0],
        pr = [
          [-0.002, r0, 0.7],
          [0.003, r0],
          [0.0045, r0 - 0.0015],
        ];
      for (let i = 0; i <= 6; i++) {
        const t = ((i / 6) * Math.PI) / 2,
          R0 = r0 - 0.0015 - r;
        pr.push([0.0045 + (f - 0.0045) * Math.sin(t), r + R0 * Math.cos(t), 0.85 + (0.15 * i) / 6]);
      }
      pr.push(
        [L - 0.014, r],
        [L - 0.013, r * 0.82, 0.5],
        [L - 0.009, r * 0.82, 0.5],
        [L - 0.008, r],
        [L - 0.0015, r],
        [L, r * 0.88],
        [L, 0],
      );
      turn(K, name, c, ax, pr, 32);
      return true;
    }
    return false;
  };
  const box = (op, idx) => {
    const { name, c, h: hs, ch, E } = op,
      back = c[2] < -h[2] + 0.002;
    if (plain) return copy(op);
    if (back && seen('-z') < 0.5 && !(name === 'plate' && hs[0] > h[0])) return copy(op);
    if (!(name === 'plate' && hs[0] > h[0]) && seen(faceId(c)) < 0.5 && !back) return copy(op);
    if (!full && !(name === 'plate')) return copy(op);
    if (!(name === 'plate' && hs[0] > h[0]) && inFrame(c) <= 0) return copy(op);
    const sorted = [...hs].sort((a, b) => a - b);
    if (form && made(op, sorted)) return;
    if (name === 'plate' && hs[0] > h[0]) {
      K.rbox(name, c, hs, ch, E, { seg: 3 });
      if (q >= 0.5 && seen('+y') > 0.5)
        for (let i = 0; i < 9; i++) {
          const x = lerp(-h[0] + 0.06, h[0] - 0.06, i / 8);
          if (shape.straps.some((s) => Math.abs(s - x) < 0.05)) continue;
          K.plate(
            'anod',
            { c: [x, hs[1] - 0.0005, c[2] - 0.004], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] },
            0.018,
            0.007,
            0.001,
            {
              ch: 0.0005,
              r: 0.004,
              pockets: [{ x: 0, y: 0, w: 0.014, h: 0.0035, r: 0.0035, d: 0.0015, look: 'dark' }],
            },
          );
        }
      return;
    }
    if (name === 'plate' && dist(c, boltC) < 0.01) {
      const { F, hw, hh, ht } = frameFor(op, [0, 1, 0]);
      const pk = [];
      for (const s of [-1, 1]) {
        const along = F.x[0] !== 0;
        pk.push(
          along
            ? { x: s * 0.042, y: 0, w: 0.004, h: 0.022, r: 0.004, d: 0.004, look: 'dark' }
            : { x: 0, y: s * 0.042, w: 0.022, h: 0.004, r: 0.004, d: 0.004, look: 'dark' },
        );
      }
      K.plate(name, F, hw, hh, ht, { ch: 0.002, r: 0.01, pockets: pk });
      return;
    }
    if (name === 'plate' && Math.abs(c[0]) > h[0] - 0.02) {
      const { F, hw, hh, ht } = frameFor(op, [Math.sign(c[0]), 0, 0]);
      const pk = [];
      for (const s of [-1, 1])
        pk.push({ x: s * hw * 0.905, y: 0, w: 0.003, h: hh * 0.45, r: 0.003, d: 0.004, look: 'dark' });
      K.plate(name, F, hw, hh, ht, { ch: 0.003, r: 0.01, pockets: pk });
      return;
    }
    if (name === 'anod' && Math.abs(c[0]) > h[0] && sorted[0] < 0.003 && sorted[2] > 0.04) {
      const { F, hw, hh, ht } = frameFor(op, [Math.sign(c[0]), 0, 0]);
      K.plate(name, { ...F, c: at(F, 0, 0, 0.001) }, hw, hh, ht + 0.001, {
        ch: 0.001,
        r: 0.006,
        pockets: [{ x: 0, y: 0, w: hw - 0.004, h: hh - 0.004, r: 0.004, d: 0.0035, ao: 0.6 }],
      });
      if (q >= 0.5)
        for (const s of [1]) {
          const pts = [];
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            pts.push(at(F, lerp(-hw * 0.3, hw * 0.3, t), s * (hh * 0.78 - 0.002 * Math.sin(t * Math.PI)), ht + 0.002));
          }
          K.bundle(['blue', 'gold', 'yellow'], pts, 0.004, 3, {
            tie: 'dark',
            every: 0.03,
            step: 0.01,
            up: F.z,
            twist: 30,
          });
          for (const e of [pts[0], pts[12]])
            K.rbox('metal', e, [0.004, 0.005, 0.005], 0.001, [F.x, F.y, F.z], { seg: 1 });
        }
      return;
    }
    if (name === 'metal' && near(hs[2], 0.016) && near(hs[0], spec.strapW * 0.62)) {
      const { F, hw, hh, ht } = frameFor(op, [0, Math.sign(c[1]), 0]);
      K.plate(name, F, hw, hh, ht, {
        ch: 0.002,
        r: 0.005,
        pockets: [{ x: 0, y: 0, w: hw * 0.62, h: hh * 0.3, r: hh * 0.3, d: ht * 0.9, look: 'dark' }],
      });
      for (const s of [-1, 1]) K.bolt('anod', at(F, s * hw * 0.82, 0, ht), F.z, 0.0035, 0.0025, { dark: 'dark' });
      return;
    }
    if (name === 'gold' && near(hs[2], 0.03) && near(hs[1], 0.009)) {
      const F = { c, x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] },
        [hw, ht, hh] = hs;
      for (const s of [-1, 1])
        K.plate(name, { c: at(F, s * (hw - 0.004), 0, 0), x: [0, 0, 1], y: [0, s, 0], z: [s, 0, 0] }, hh, ht, 0.004, {
          ch: 0.0015,
          r: 0.006,
          pockets: [{ x: 0.008, y: 0, w: 0.012, h: 0.004, r: 0.004, d: 0.003 }],
        });
      K.rbox(name, at(F, 0, 0, -ht + 0.002), [hw - 0.004, hh, 0.002], 0.001, [F.x, F.y, F.z]);
      for (const y of [-hh + 0.006, hh - 0.006])
        K.lathe(
          'metal',
          at(F, -hw + 0.006, y, 0),
          [1, 0, 0],
          [
            [0, 0.005],
            [2 * hw - 0.012, 0.005],
          ],
          K.n(14, 6),
        );
      K.knurl('metal', at(F, -hw + 0.008, 0.004, 0.003), [1, 0, 0], 0, 2 * hw - 0.016, 0.0065, K.n(14, 8), 0.001);
      for (const s of [-1, 1]) K.bolt('metal', at(F, s * hw, -0.012, 0.001), [s, 0, 0], 0.004, 0.002, { dark: 'dark' });
      return;
    }
    if (name === 'anod' && near(hs[1], 0.004) && near(hs[2], 0.017)) {
      const F = { c, x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] };
      K.plate(name, F, hs[0], hs[2], hs[1], {
        ch: 0.0015,
        r: 0.005,
        pockets: [-1, 0, 1].map((i) => ({ x: 0, y: i * 0.009, w: hs[0] * 0.75, h: 0.0025, r: 0.0025, d: 0.003 })),
      });
      return;
    }
    if (name === 'anod' && near(sorted[0], 0.006) && near(sorted[1], 0.014)) {
      const { F, hw, hh, ht } = frameFor(op, outOf(c));
      const n = Math.max(1, Math.floor((2 * hw - 0.05) / 0.03)),
        pk = [];
      for (let i = 0; i < n; i++)
        pk.push({ x: (i - (n - 1) / 2) * 0.03, y: 0, w: 0.011, h: 0.006, r: 0.005, d: 0.006, look: 'dark' });
      K.plate(name, F, hw, hh, ht, { ch: 0.002, r: 0.008, pockets: pk });
      return;
    }
    if (name === 'gold' && op.key?.mount != null && near(sorted[0], 0.007)) {
      const U = HS[op.key.mount],
        { F, hw, hh, ht } = frameFor(op, U.fn);
      const pk =
        hw > 0.017 ? [-1, 1].map((s) => ({ x: s * hw * 0.72, y: 0, w: 0.0025, h: hh * 0.6, r: 0.0025, d: 0.004 })) : [];
      K.plate(name, F, hw, hh, ht, { ch: 0.0025, r: 0.007, pockets: pk });
      if (hw > 0.017 && q >= 0.5)
        for (const s of [-1, 1])
          K.bolt('metal', at(F, 0, s * hh, -0.001), mul(F.y, s), 0.0045, 0.003, { dark: 'dark', hex: true });
      return;
    }
    if (name === 'anod' && near(ch, 0.006)) {
      const sx = Math.sign(c[0]),
        sy = Math.sign(c[1]);
      K.rbox(name, c, hs, 0.008, E, { seg: 2 });
      if (q >= 0.5) {
        const top = { c: [c[0], c[1] + sy * (hs[1] - 0.0005), c[2]], x: [0, 0, 1], y: [sy, 0, 0], z: [0, sy, 0] };
        K.plate(name, top, hs[2] - 0.008, hs[0] - 0.008, 0.0018, {
          ch: 0.0008,
          r: 0.005,
          pockets: [{ x: -0.006, y: 0, w: 0.009, h: 0.006, r: 0.004, d: 0.0025, look: 'dark' }],
        });
        K.bolt('metal', at(top, 0.012, 0, 0.0018), top.z, 0.004, 0.002, { dark: 'dark' });
        const side = { c: [c[0] + sx * (hs[0] - 0.0005), c[1], c[2]], x: [0, 0, 1], y: [0, -sx, 0], z: [sx, 0, 0] };
        K.plate(name, side, hs[2] - 0.008, hs[1] - 0.008, 0.0018, {
          ch: 0.0008,
          r: 0.005,
          pockets: [{ x: 0, y: 0, w: 0.014, h: 0.005, r: 0.004, d: 0.0025, look: 'dark' }],
        });
      }
      return;
    }
    if (op.t === 'box' && ch === 0) {
      const k = hs.indexOf(sorted[0]),
        dir = mul(E[k], Math.sign(dot(E[k], c)) || 1),
        { F, hw, hh, ht } = frameFor(op, dir);
      K.rbox(name, c, hs, 0.0005, E, { seg: 1 });
      if (q >= 0.5 && seen(k === 0 ? (c[0] > 0 ? '+x' : '-x') : '-z') > 0.1)
        for (let i = -1; i <= 1; i++)
          K.rbox('metal', at(F, i * hw * 0.55, 0, ht), [0.0015, hh, 0.0012], 0.0005, [F.x, F.y, F.z], {
            seg: 1,
            skip: (a, s) => a === 2 && s < 0,
          });
      return;
    }
    if (back && sorted[0] < sorted[1] * 0.6 && sorted[1] > 0.02 && name !== 'yellow') {
      const { F, hw, hh, ht } = frameFor(op, [0, 0, -1]);
      K.plate(name, F, hw, hh, ht, {
        ch,
        r: ch * 2,
        pockets: name === 'anod' ? [] : [{ x: 0, y: 0, w: hw * 0.8, h: hh * 0.8, r: 0.006, d: ht * 0.5 }],
      });
      return;
    }
    K.rbox(name, c, hs, Math.max(ch, 0.001), E);
  };
  const lathe = (op, idx) => {
    const { name, c, ax, prof, n } = op,
      P = prof,
      m = P.length,
      rmax = Math.max(...P.map((p) => p[1])),
      amax = P[m - 1][0];
    if (plain) return copy(op);
    if (ax[2] < -0.9 && c[2] < -h[2] && seen('-z') < 0.5) return copy(op);
    if (!full && !(m === 3 && rmax <= 0.0085)) return copy(op);
    if (c[2] > -h[2] && seen(faceId(c)) < 0.5) return copy(op);
    if (inFrame(c) <= 0) return copy(op);
    const seg = K.n(rmax > 0.025 ? 28 : rmax > 0.014 ? 18 : 12, 8);
    if (form && turned(op, rmax, amax)) return;
    if (form && K.detail < 0.8 && m === 4 && (name === 'gold' || name === 'blue') && P[3][1] < P[2][1]) {
      const a0 = P[0][0],
        a1 = P[1][0],
        a2 = P[2][0],
        r = P[0][1],
        ri = P[3][1],
        L = a1 - a0;
      return turn(
        K,
        name,
        c,
        ax,
        [
          [a0, r * 0.9, 0.6],
          [a0 + L * 0.3, r * 0.9, 0.7],
          [a0 + L * 0.35, r],
          [a1, r],
          [a2, P[2][1]],
          [a2, ri * 1.05],
          [a2 - 0.001, ri, 0.8],
        ],
        24,
      );
    }
    if (m === 3 && rmax <= 0.0085 && P[2][1] === 0)
      return K.bolt(name, c, ax, rmax, amax * 1.1, {
        dark: 'dark',
        washer: name === 'anod' ? 'metal' : 'anod',
        hex: name === 'metal',
      });
    if (name === 'metal' && m === 4 && near(P[0][1], 0.036) && near(P[3][1], 0.02)) {
      K.lathe(
        name,
        c,
        ax,
        [
          [-0.001, 0.0365, 0.6],
          [0.003, 0.0365],
          [0.004, 0.035, 0.7],
          [0.005, 0.035, 0.7],
          [0.006, 0.036],
          [0.008, 0.036],
          [0.011, 0.032],
          [0.012, 0.03],
          [0.012, 0.027],
          [0.011, 0.0265, 0.6],
          [0.011, 0.0245, 0.6],
          [0.012, 0.024],
          [0.012, 0.0215],
          [0.0105, 0.02, 0.8],
        ],
        seg,
      );
      return;
    }
    if (name === 'dark' && m === 3 && n === 6) {
      const [a1, r1] = P[0],
        [a0, r0] = P[1],
        d = a1 - a0;
      K.lathe(
        'metal',
        c,
        ax,
        [
          [a1, r1, 0.8],
          [a1 - d * 0.35, r1 * 0.93, 0.6],
        ],
        seg,
      );
      K.thread('metal', c, ax, a1 - d * 0.7, a1 - d * 0.35, r1 * 0.93, 0.0018, 0.0007, {
        inside: true,
        ao: 0.6,
        n: 20,
      });
      K.lathe(
        name,
        c,
        ax,
        [
          [a1 - d * 0.7, r1 * 0.95, 0.5],
          [a0 - 0.002, r0 * 0.95, 0.3],
          [a0 - 0.002, 0, 0.3],
        ],
        6,
        { crease: 2, e: 0.5 },
      );
      K.lathe(
        'gold',
        c,
        ax,
        [
          [a0 - 0.002, r0 * 0.55, 0.5],
          [a0 + d * 0.45, r0 * 0.55, 0.9],
          [a0 + d * 0.55, r0 * 0.47],
          [a0 + d * 0.55, 0],
        ],
        6,
        { crease: 2 },
      );
      return;
    }
    if (m === 3 && n === 6 && P[2][1] > 0) {
      const r = P[0][1],
        a = P[1][0],
        hex = (t) => 0.866 / Math.cos((((t % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6);
      K.lathe(
        name,
        c,
        ax,
        [
          [0, r * 1.08, 0.6],
          [a * 0.25, r * 1.08],
          [a * 0.3, r * 0.95, 0.7],
        ],
        seg,
      );
      K.lathe(
        name,
        c,
        ax,
        [
          [a * 0.3, r, 0.7],
          [a * 0.85, r],
          [a, r * 0.86],
          [a, P[2][1]],
        ],
        18,
        { shape: (t, k) => (k < 2 ? hex(t) : 1), crease: 0.3 },
      );
      return;
    }
    if (m === 4 && (name === 'gold' || name === 'blue') && P[3][1] < P[2][1]) {
      const a0 = P[0][0],
        a1 = P[1][0],
        a2 = P[2][0],
        r = P[0][1],
        ri = P[3][1],
        L = a1 - a0;
      K.lathe(
        name,
        c,
        ax,
        [
          [a0, r * 0.9, 0.6],
          [a0 + L * 0.1, r * 0.9, 0.7],
        ],
        seg,
      );
      K.thread(name, c, ax, a0 + L * 0.1, a0 + L * 0.35, r * 0.92, 0.0025, 0.0009, { n: 18 });
      K.lathe(
        name,
        c,
        ax,
        [
          [a0 + L * 0.35, r * 0.9, 0.6],
          [a0 + L * 0.4, r],
        ],
        seg,
      );
      K.knurl(name, c, ax, a0 + L * 0.4, a1, r * 1.02, K.n(16, 10), 0.0012, { square: true });
      K.lathe(
        name,
        c,
        ax,
        [
          [a1, r],
          [a2, P[2][1]],
          [a2, ri * 1.05],
          [a2 - 0.001, ri, 0.8],
        ],
        seg,
      );
      return;
    }
    if (name === 'dark' && m === 3 && P[2][1] === 0) {
      const [a1, r1] = P[0],
        [a0, r0] = P[1];
      K.lathe(
        name,
        c,
        ax,
        [
          [a1, r1, 0.7],
          [a0, r0, 0.4],
          [a0, 0, 0.4],
        ],
        16,
        { e: 0.5 },
      );
      if (q >= 0.5) {
        const u = anyPerp(ax),
          v = cross(ax, u);
        for (let i = 0; i < 7; i++) {
          const a = (i / 6) * TAU,
            rr = i === 6 ? 0 : r0 * 0.55,
            p = mad(mad(mad(c, ax, a0), u, Math.cos(a) * rr), v, Math.sin(a) * rr);
          K.lathe(
            'gold',
            p,
            ax,
            [
              [0, r0 * 0.11, 0.6],
              [(a1 - a0) * 0.7, r0 * 0.11],
              [(a1 - a0) * 0.8, 0],
            ],
            6,
          );
        }
      }
      return;
    }
    if (name === 'gold' && op.key?.mount != null && m === 4) {
      const f = P[1][0],
        r0 = P[0][1],
        r = P[2][1],
        L = P[2][0],
        prof2 = [
          [-0.002, r0, 0.7],
          [0.002, r0],
        ];
      for (let i = 1; i <= 4; i++) {
        const t = i / 4;
        prof2.push([0.002 + (f - 0.002) * t, r + (r0 - r) * (1 - t) ** 2, 0.8 + 0.2 * t]);
      }
      prof2.push(
        [L - 0.012, r],
        [L - 0.011, r * 0.9, 0.6],
        [L - 0.009, r * 0.9, 0.6],
        [L - 0.008, r * 1.08],
        [L - 0.002, r * 1.08],
        [L, r * 0.9],
        [L, 0],
      );
      K.lathe(name, c, ax, prof2, seg);
      return;
    }
    K.lathe(name, c, ax, prof, n <= 8 && n !== 6 ? seg : n === 6 ? 6 : seg, { u0: op.u0 });
  };
  const cr = (P, u) => {
    const n = P.length - 1,
      x = clamp(u) * n,
      i = Math.min(n - 1, x | 0),
      t = x - i,
      a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(n, i + 2)];
    return [0, 1, 2].map(
      (k) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t),
    );
  };
  const handle = (St, si) => {
    K.group = 'h' + si;
    let L = 0;
    for (let i = 1; i < St.pts.length; i++) L += dist(St.pts[i], St.pts[i - 1]);
    const w = St.w / 2,
      th = 0.0045,
      n = K.n(16, 8);
    for (const [u0, u1, look] of [
      [0, 0.4, 'handle'],
      [0.4, 0.6, 'grip'],
      [0.6, 1, 'handle'],
    ]) {
      const grip = look === 'grip',
        m = Math.max(4, Math.round(((u1 - u0) * L) / ((grip ? 0.0025 : 0.007) / q)));
      const fr = [];
      for (let j = 0; j <= m; j++) {
        const u = lerp(u0, u1, j / m),
          p = cr(St.pts, u),
          t = norm(sub(cr(St.pts, u + 0.03), cr(St.pts, u - 0.03))),
          a = norm(perp(St.across, t), anyPerp(t));
        fr.push({ u, p, a, n: cross(t, a) });
      }
      K.grid(
        look,
        n,
        m,
        (i, j) => {
          const f = fr[j],
            ang = ((i % n) / n) * TAU,
            ca = Math.cos(ang),
            sa = Math.sin(ang),
            s = f.u * L;
          const e = grip ? 0.6 : 0.45;
          let x = Math.sign(ca) * Math.abs(ca) ** e * w,
            y = Math.sign(sa) * Math.abs(sa) ** e * th,
            ao = 1,
            sh = 0;
          if (grip) {
            const ph = (s / 0.01 + i / n) % 1,
              g = smooth(0, 0.25, ph) * (1 - 0.3 * ph),
              k = 1 - 0.12 * (1 - g);
            x *= 1 - 0.05 * (1 - g);
            y *= k;
            ao = 0.6 + 0.4 * g;
            sh = (1 - g) * 0.6;
            const end = smooth(0, 0.003, Math.min(f.u - u0, u1 - f.u) * L);
            x *= 0.96 + 0.04 * end;
            y *= 0.9 + 0.1 * end;
          } else {
            const g = gauss(x / (w * 0.3)) * smooth(0.02, 0.1, (Math.min(f.u - u0, u1 - f.u) / (u1 - u0)) * 0.5);
            y *= 1 - 0.3 * g;
            ao = 1 - 0.4 * g;
            sh = g * 0.5;
          }
          return [mad(mad(f.p, f.a, x), f.n, y), null, x, s, ao, sh];
        },
        {
          wrap: true,
          out: (p) => {
            let b = fr[0],
              bd = 1e9;
            for (const f of fr) {
              const d = dist(p, f.p);
              if (d < bd) {
                bd = d;
                b = f;
              }
            }
            return sub(p, b.p);
          },
        },
      );
    }
    K.group = 'root';
  };
  const held = (op) => {
    const S = op.src,
      room = o.form?.room;
    if (!S || !room) return false;
    const { P, I } = S.g;
    for (let i = S.i0; i < S.i1; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3;
      const L = Math.max(
        Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]),
        Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
        Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]),
      );
      const n = Math.min(40, Math.max(1, Math.ceil(L / 0.015))),
        q = [0, 0, 0];
      for (let u = 0; u <= n; u++)
        for (let v = 0; v <= n - u; v++) {
          const s = u / n,
            t = v / n,
            w = 1 - s - t;
          q[0] = P[a] * w + P[b] * s + P[c] * t;
          q[1] = P[a + 1] * w + P[b + 1] * s + P[c + 1] * t;
          q[2] = P[a + 2] * w + P[b + 2] * s + P[c + 2] * t;
          if (room(q) < 0.015) return true;
        }
    }
    return false;
  };
  const exact = (op) => {
    const { g: S, i0, i1 } = op.src,
      g = K.g(op.name),
      map = new Map();
    K.held = (K.held || 0) + 1;
    for (let i = i0; i < i1; i++) {
      const v = S.I[i];
      let w = map.get(v);
      if (w === undefined)
        map.set(
          v,
          (w = K.v(
            g,
            [S.P[v * 3], S.P[v * 3 + 1], S.P[v * 3 + 2]],
            [S.N[v * 3], S.N[v * 3 + 1], S.N[v * 3 + 2]],
            S.U[v * 2],
            S.U[v * 2 + 1],
            S.A[v],
            100,
          )),
        );
      g.I.push(w);
    }
  };
  const was = form && o.was,
    spans = o.bare ? (K.spans = []) : null;
  const track = (i, f) => {
    if (!spans) return f();
    const m0 = new Map();
    for (const [k, g] of K.b) m0.set(k, g.I.length);
    f();
    const L = (spans[i] = []);
    for (const [k, g] of K.b) {
      const i0 = m0.get(k) || 0;
      if (g.I.length > i0) L.push({ g, i0, i1: g.I.length });
    }
  };
  const again = (i) => {
    K.held = (K.held || 0) + 1;
    for (const { g: S, i0, i1 } of was.spans[i] || []) {
      const map = new Map();
      K.group = S.group;
      const G = K.g(S.name);
      for (let j = i0; j < i1; j++) {
        const v = S.I[j];
        let w = map.get(v);
        if (w === undefined)
          map.set(
            v,
            (w = K.v(
              G,
              [S.P[v * 3], S.P[v * 3 + 1], S.P[v * 3 + 2]],
              [S.N[v * 3], S.N[v * 3 + 1], S.N[v * 3 + 2]],
              S.U[v * 2],
              S.U[v * 2 + 1],
              S.A[v],
              S.E[v],
            )),
          );
        G.I.push(w);
      }
    }
    K.group = 'root';
  };
  ops.forEach((op, i) => track(i, () => one(op, i)));
  function one(op, i) {
    if (op.t === 'grid' && /^(cloth|cush)/.test(op.name)) return;
    if (plain && op.name !== 'seam') return;
    if (was && op.key?.mount != null) return again(i);
    if (form && op.key?.mount != null) {
      if (!o.live) {
        K.group = grp(op.key);
        copy(op);
      }
      return;
    }
    if (op.key?.strap != null && straps[op.key.strap]?.rooted) {
      if (plain) copy(op);
      else if (form) K.kept.add(op.name);
      return;
    }
    K.group = grp(op.key);
    if (was && held(op)) return again(i);
    if (form && !plain && !(op.t === 'grid' && op.nu === 3 && /web|band|trim|seam/.test(op.name)) && held(op))
      return exact(op);
    if (op.t === 'grid') {
      if (op.nu === 3 && op.key?.strap == null && /web|band|trim|seam/.test(op.name)) web(op, i);
      else if (/label|tag|stencil|velcro/.test(op.name)) patch(op);
      else copy(op);
    } else if (op.t === 'tube') pipe(op, i);
    else if (op.t === 'box') box(op, i);
    else if (op.t === 'lathe') lathe(op, i);
  }
  K.group = 'root';
  if (!form)
    straps.forEach((St, si) => {
      if (St.rooted) track(ops.length + si, () => handle(St, si));
    });
  if (was) {
    K.kept.delete('handle');
    K.kept.delete('grip');
    straps.forEach((St, si) => {
      if (St.rooted) again(ops.length + si);
    });
  }
  if (plain)
    for (const g of K.b.values()) {
      if (g.name !== K.lifted) K.kept.add(g.name);
      else g.E.fill(100);
    }
  if (form) {
    let used = 0;
    for (const g of K.b.values()) if (!K.kept.has(g.name)) used += g.I.length / 3;
    K.fitted = used;
    K.tol = form.mesh(K, Math.max(12000, (o.budget ?? 100000) - used));
    try {
      x13dress(K, { spec, shape, ops, form, o, plain, seen, foot, exact });
    } catch (e) {
      console.warn('[outside] x13cargo unit: ' + (e?.stack || e));
    }
  }
  return K;
}
