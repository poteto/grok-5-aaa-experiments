import { noise, clamp, sat, mix, rand } from '../range/rutil.js';
import { ss, boxBlur, sortByHeight } from '../range/grid.js';
import { param } from './cover.js';
import * as L from '../../../layout.js';
import * as D from './plan.js';
export const RIM = { reach: 100, step: 0.7, gain: 1.4 };
const N = 512,
  NN = N * N,
  nz = noise(515),
  OFF = [1, -1, N, -N, N + 1, N - 1, -N + 1, -N - 1];
const F = () => new Float32Array(NN);
export function rimField(H, eye) {
  const size = 128,
    c = size / N,
    hl = Math.hypot(eye.f[0], eye.f[2]) || 1;
  const box = { x0: eye.p[0] + (eye.f[0] / hl) * 60 - 64, z0: eye.p[2] + (eye.f[2] / hl) * 60 - 64, size };
  const X = (k) => box.x0 + ((k & 511) + 0.5) * c,
    Z = (k) => box.z0 + ((k >> 9) + 0.5) * c;
  const [h, hold, rule, lip, scrub, drop, sl, top, fall] = Array.from({ length: 9 }, F);
  for (let k = 0; k < NN; k++) h[k] = H(X(k), Z(k));
  const hs = boxBlur(h, N, 2, 1),
    hb = boxBlur(h, N, 12, 2),
    deck = L.trackAt(D.CROSS.s0 - 10, 0, 0)[1];
  const inner = (k) => (k & 511) > 2 && (k & 511) < 509 && k > 3 * N && k < NN - 3 * N;
  for (let k = 0; k < NN; k++)
    if (inner(k)) {
      sl[k] = Math.hypot(hs[k + 2] - hs[k - 2], hs[k + 2 * N] - hs[k - 2 * N]) / (4 * c);
      fall[k] = ss(0.9, 1.5, sl[k]);
    }
  const ord = sortByHeight(h);
  for (let q = NN - 1; q >= 0; q--) {
    const k = ord[q];
    top[k] = h[k];
    if (sl[k] < 0.8 || !inner(k)) continue;
    let b = k,
      bs = 0;
    for (let o = 0; o < 8; o++) {
      const d = (h[k + OFF[o]] - h[k]) * (o < 4 ? 1 : 0.707);
      if (d > bs) {
        bs = d;
        b = k + OFF[o];
      }
    }
    top[k] = Math.min(top[b], h[k] + 30);
  }
  const tp = boxBlur(top, N, 4, 2),
    near = boxBlur(fall, N, 16, 2),
    map = new Uint8Array(NN * 4);
  for (let k = 0; k < NN; k++) {
    const i = k & 511,
      j = k >> 9,
      x = X(k),
      z = Z(k);
    const w =
      ss(2, 14, Math.min(i, j, N - 1 - i, N - 1 - j) * c) *
      ss(deck - 28, deck - 18, h[k]) *
      (1 - ss(D.CROSS.s0 + 10, D.CROSS.s0 + 30, D.alongS(x, z)));
    if (w <= 0) continue;
    rule[k] = w;
    const cv = clamp((hb[k] - hs[k]) / 0.8, -1, 1),
      dr = (drop[k] = sl[k] < 0.8 ? 0 : Math.max(0, tp[k] - h[k])),
      lp = (lip[k] = sat(near[k] * 2.5));
    const a = nz.n2(x / 5, z / 5),
      b = nz.n2(x / 1.8 + 30, z / 1.8);
    const col = (scrub[k] = sat(0.5 + 1.3 * nz.n2(x / 6 + 70, z / 6) + 0.4 * cv + 0.2 * lp));
    const shelf = 0.62 + (0.9 - sl[k]) * 0.6 + 0.15 * cv + 0.25 * a + 0.15 * b - 0.15 * lp;
    const reach = 0.3 + 4 * sat(0.45 + 2.2 * a + 0.8 * cv + 0.8 * b) ** 1.5;
    const tongue = 0.5 + 0.3 * (reach - dr) + 0.12 * nz.n2(x / 0.9, z / 0.9 + 50) - ss(deck - 10, deck - 16, tp[k]);
    hold[k] = sat(mix(shelf, tongue, ss(0.7, 1.1, sl[k])));
    map[k * 4] = hold[k] * 255;
    map[k * 4 + 1] = w * 255;
    map[k * 4 + 2] = lp * 255;
    map[k * 4 + 3] = col * 255;
  }
  const at = (A) => (x, z) => {
    const i = ((x - box.x0) / c) | 0,
      j = ((z - box.z0) / c) | 0;
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : A[j * N + i];
  };
  return { box, map, hold: at(hold), rule: at(rule), lip: at(lip), scrub: at(scrub), drop: at(drop) };
}
const KINDS = [
  [
    'hummock',
    1,
    [
      [0.19, 0.15, 0.085],
      [0.14, 0.13, 0.058],
      [0.11, 0.125, 0.035],
      [0.17, 0.135, 0.078],
    ],
  ],
  [
    'kinnikinnick',
    1,
    [
      [0.065, 0.078, 0.032],
      [0.115, 0.072, 0.042],
      [0.09, 0.085, 0.035],
      [0.11, 0.085, 0.042],
    ],
  ],
  [
    'bush',
    2,
    [
      [0.05, 0.062, 0.03],
      [0.075, 0.06, 0.034],
      [0.08, 0.078, 0.038],
      [0.048, 0.06, 0.03],
    ],
  ],
  [
    'stone',
    2,
    [
      [0.13, 0.125, 0.118],
      [0.1, 0.097, 0.093],
    ],
  ],
];
const pk = (c, t) => c.reduce((s, v) => s * 256 + Math.round(sat(v * t * 3) * 255), 0);
async function templates() {
  const S = await import('../../cover/shapes.js'),
    V = [],
    I = [],
    T = [];
  KINDS.forEach(([name, lod, pal], kind) => {
    for (let v = 0; v < 2; v++) {
      const k = S.KINDS[S.K[name]],
        m = k.make(100 + k.i * 10 + v, lod),
        base = V.length / 12,
        s = I.length,
        a = m.v;
      if (m.v.length !== m.n * 12) throw new Error('plant layout changed');
      for (let i = 0; i < m.n * 12; i += 12) {
        const part = a[i + 11] | 0,
          r = a[i + 11] - part,
          t = 0.65 + 0.7 * r,
          o = Math.hypot(a[i + 4], a[i + 5], a[i + 6]);
        const w = o > 0 ? clamp(0.012 / o, 1, 2) : 1,
          wood = part > 1 && part < 5,
          q = part === 1 ? 2 : 0;
        const c0 = wood ? [0.1, 0.085, 0.07] : pal[q],
          c1 = wood ? c0 : pal[q + 1];
        V.push(
          a[i] + a[i + 4] * w,
          a[i + 1] + a[i + 5] * w,
          a[i + 2] + a[i + 6] * w,
          a[i + 7],
          a[i + 8],
          a[i + 9],
          a[i + 10],
          kind,
          pk(c0, t),
          pk(c1, t),
          0,
          0,
        );
      }
      for (let i = m.rug || 0; i < m.i.length; i++)
        if (kind || (a[m.i[i] * 12 + 11] * 31) % 1 > 0.4) I.push(base + m.i[i]);
      T.push([s, I.length - s]);
    }
  });
  return { V: new Float32Array(V), I: new Uint32Array(I), T };
}
const CODE = `
struct RI { @location(0) p: vec4f, @location(1) n: vec4f, @location(2) k: vec4f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f };
struct RO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) c: vec3f };
fn rmK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x); }
fn rmC(v: f32) -> vec3f { return unpack4x8unorm(u32(v)).zyx / 3.0; }
@vertex fn vs(i: RI) -> RO {
  let cs = i.b.xy; let q = vec3f(i.p.x * cs.x - i.p.z * cs.y, i.p.y * i.b.z, i.p.x * cs.y + i.p.z * cs.x) * vec3f(i.a.w, 1.0, i.a.w);
  // c.xy: slope under the plant; c.w: how far it leans out over the lip
  let g = i.c.xy; let out = -g / max(length(g), 0.05);
  let w = i.a.xyz + q + vec3f(out.x, 0.0, out.y) * q.y * i.c.w + vec3f(0.0, dot(q.xz, g) - 0.3 * i.c.w * max(dot(q.xz, out), 0.0), 0.0);
  let n = normalize(vec3f(i.n.x * cs.x - i.n.z * cs.y, i.n.y, i.n.x * cs.y + i.n.z * cs.x) + vec3f(0.0, 1e-3, 0.0));
  let up = vec3f(0.0, 1.0, 0.0); let lp = i.a.xyz + vec3f(out.x * 0.4, 0.5, out.y * 0.4);
  var s = terrainVisN(lp, up); if (s > 0.0) { s *= objShadow1(lp) * dynShadow1(lp) * sunAtt(lp); }
  let amb = groundAmbient(lp, up, up);
  let E = frame.sunE.rgb * s; let L = frame.sunDir.xyz; let cv = dot(normalize(frame.camPos.xyz - w), L);
  let alb = mix(rmC(i.k.x), rmC(i.k.y), i.b.w) * i.c.z;
  var c: vec3f;
  if (i.n.w > 2.5) { c = alb * (amb * mix(0.4, 1.0, i.p.w) + E * max(dot(n, L), 0.0)); } else {
    let bush = i.n.w > 0.5; let tr = alb * select(vec3f(0.52, 0.44, 0.31), vec3f(0.6, 0.5, 0.3), bush);
    let fl = saturate(dot(n, L) * 1.1 + 0.35); let deep = smoothstep(0.15, 0.95, i.p.w);
    let side = mix(select(0.85, 0.6, bush), select(1.1, 1.05, bush), saturate(0.55 + 0.9 * dot(normalize(q + vec3f(0.0, 0.05, 0.0)), L)));
    c = (alb + tr * 0.5) * amb * mix(0.25, 1.1, deep) * (0.7 + 0.3 * saturate(n.y))
      + E * mix(alb * fl * fl * 1.4 + tr * 0.25 * saturate(-cv), (alb * rmK(cv) + tr * rmK(-cv)), 0.55) * mix(0.12, 1.35, deep) * side * ${RIM.gain.toFixed(2)};
  }
  return RO(frame.viewProj * vec4f(w, 1.0), w, c);
}
@fragment fn fs(i: RO) -> GOut { return makeOut(i.c, i.w, i.w); }`;
function plant(ctx, M, eyes) {
  const T = ctx.terrain,
    H = (x, z) => T.rockTopAt?.(x, z) ?? T.heightAt(x, z),
    R = rand(9191);
  const sets = Array.from({ length: 8 }, () => []),
    deck = L.trackAt(D.CROSS.s0, 0, 0)[1],
    e0 = eyes[1],
    RR = RIM.reach,
    st = RIM.step;
  const posts = (ctx.forest?.trees || []).filter(
    (t) => !t.skip && t.height > 3 && Math.hypot(t.x - e0.p[0], t.z - e0.p[2]) < RR + 20,
  );
  const free = (x, z) =>
    Math.abs(D.alongL(x, z)) > 4.5 &&
    !((ctx.works?.footprintAt?.(x, z) || 0) > 0.1) &&
    !((T.rockClaim?.(x, z) || 0) > 0.5) &&
    !posts.some((t) => Math.abs(t.x - x) < 0.8 && Math.abs(t.z - z) < 0.8);
  const add = (kind, x, y, z, s, sy, gx, gz, sel, lean = 0) => {
    const a = R() * 6.283;
    sets[kind * 2 + ((R() * 2) | 0)].push(
      x,
      y,
      z,
      s,
      Math.cos(a),
      Math.sin(a),
      sy,
      sat(sel),
      gx,
      gz,
      0.8 + 0.4 * R(),
      lean,
    );
  };
  const sees = (x, y, z) =>
    eyes.some((e) => {
      const a = x - e.p[0],
        b = y - e.p[1],
        c = z - e.p[2],
        d = (v) => a * v[0] + b * v[1] + c * v[2],
        w = d(e.f);
      return w > 5 && w < RR && Math.abs(d(e.r)) < w * e.th * 1.85 + 3 && Math.abs(d(e.u)) < w * e.th * 1.15 + 3;
    });
  const { x0, z0, size } = M.box;
  for (let zz = z0; zz < z0 + size; zz += st)
    for (let xx = x0; xx < x0 + size; xx += st) {
      const x = xx + R() * st,
        z = zz + R() * st,
        q = R(),
        q2 = R(),
        q3 = R(),
        q4 = R();
      const lip = M.lip(x, z);
      if (lip < 0.1 || M.rule(x, z) < 0.5) continue;
      const y = H(x, z);
      if (y > deck + 6 || !sees(x, y, z) || !free(x, z)) continue;
      const r = 0.8,
        gx = (H(x + r, z) - H(x - r, z)) / (2 * r),
        gz = (H(x, z + r) - H(x, z - r)) / (2 * r),
        sl = Math.hypot(gx, gz) || 1e-3;
      const hold = M.hold(x, z) + (q2 - 0.5) * 0.15,
        col = M.scrub(x, z),
        drop = M.drop(x, z),
        k = Math.min(sl, 0.5) / sl;
      const tone = sat(0.4 + 1.5 * nz.n2(x / 14, z / 14 + 70) + (q4 - 0.5) * 0.3),
        s = 0.7 + 0.5 * R();
      if (sl < 0.95 && drop < 0.5) {
        if (q < 0.025 * lip + 0.06 * (1 - ss(0.45, 0.65, hold))) {
          for (let j = 0; j < 2 + q2 * 4; j++) {
            const px = x + (j ? (R() - 0.5) * 2.4 : 0),
              pz = z + (j ? (R() - 0.5) * 2.4 : 0),
              py = H(px, pz),
              b = j ? 0.08 + 0.12 * R() : 0.2 + 0.22 * R();
            if (Math.abs(py - y) < 0.7) add(3, px, py - b * 0.25, pz, b * 1.3, b * 0.8, gx * k, gz * k, R());
          }
          continue;
        }
        if (hold < 0.5 || q3 > 0.2 + 1.3 * lip) continue;
        if (q4 < 0.12 * col) add(2, x, y - 0.2, z, s * 0.9, s * 0.65, gx * k, gz * k, 1 - tone, 0.3 * lip);
        else if (q4 < 0.45 * col) add(1, x, y - 0.02, z, s, s * 1.4, gx * k, gz * k, tone);
        else add(0, x, y - 0.04, z, s, s * mix(1.15, 0.9, lip), gx * k, gz * k, 0.6 - 0.5 * lip + (R() - 0.5) * 0.5);
      } else if (hold > 0.5 && sl < 6 && drop < 6) {
        const ox = -gx / sl,
          oz = -gz / sl;
        for (let j = 0; j < Math.min(3, sl); j++) {
          const t = (0.7 + 0.5 * R()) * (1 - 0.4 * ss(0, 5, drop)),
            px = x + (R() - 0.5) * st + ox * 0.15,
            pz = z + (R() - 0.5) * st + oz * 0.15,
            py = H(px, pz);
          if (R() < 0.12 + 0.3 * col) add(2, px, py - 0.4 * t, pz, t * 0.95, t * 0.8, gx * k, gz * k, 1 - tone, 0.5);
          else add(0, px, py - 0.2, pz, t * 0.8, t, gx * k, gz * k, 0.4 * R(), 0.6);
        }
      }
    }
  return sets;
}
export async function drawRim(ctx, M, eyes, t0, t1) {
  if (!param(ctx, 'dressrim', 1) || ctx.baking) return;
  const tp = await templates(),
    vb = ctx.buffer(tp.V, 32),
    ib = ctx.buffer(tp.I, 16);
  let G = null;
  const build = () => {
    const S = plant(ctx, M, eyes),
      runs = [],
      all = new Float32Array(S.reduce((a, s) => a + s.length, 12));
    let n = 0;
    S.forEach((s, i) => {
      if (s.length) {
        all.set(s, n * 12);
        runs.push([...tp.T[i], s.length / 12, n]);
        n += s.length / 12;
      }
    });
    ctx.terrain.dressRim = { n };
    return { ab: ctx.buffer(all, 32), runs };
  };
  const A = (l) => [0, 1, 2].map((i) => ({ shaderLocation: l + i, offset: i * 16, format: 'float32x4' }));
  ctx.addDrawable({
    label: 'dress-rim',
    code: CODE,
    order: 1.5,
    vertexBuffers: [
      { arrayStride: 48, attributes: A(0) },
      { arrayStride: 48, stepMode: 'instance', attributes: A(3) },
    ],
    draw(p, view) {
      if (!(view.t >= t0 && view.t < t1)) return;
      G ||= build();
      p.setVertexBuffer(0, vb);
      p.setVertexBuffer(1, G.ab);
      p.setIndexBuffer(ib, 'uint32');
      for (const [s, c, n, f] of G.runs) p.drawIndexed(c, n, s, 0, f);
    },
  });
}
