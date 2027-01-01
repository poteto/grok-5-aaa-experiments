//
import { clamp, sat, ss, mix, vnoise, rng } from './util.js';

//
function sphere(n) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const nz = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  V = V.map(nz);
  for (let s = 0; s < n; s++) {
    const m = new Map(),
      G = [];
    const mid = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let i = m.get(k);
      if (i === undefined) {
        i = V.length;
        V.push(nz(V[a].map((x, c) => x + V[b][c])));
        m.set(k, i);
      }
      return i;
    };
    for (const [a, b, c] of F) {
      const ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = G;
  }
  return { V, F };
}

export const RSTRIDE = 12;
//
export function rockMesh(C) {
  const Q = C.cascade;
  if (!Q?.rocks?.length) return null;
  const { NZ, dx, fr } = C,
    S1 = sphere(1),
    S2 = sphere(2),
    S3 = sphere(3);
  const V = [],
    I = [],
    chunks = [];
  const list = Q.rocks.filter((o) => !o.sub).sort((a, b) => a.s - b.s);
  let ch = null;
  for (const o of list) {
    const f = clamp((o.s + C.mid) / dx - 0.5, 0, NZ - 1.001),
      j = f | 0,
      t = f - j,
      q = 4 * j;
    const cx = mix(fr[q], fr[q + 4], t),
      cz = mix(fr[q + 1], fr[q + 5], t);
    let fx = mix(fr[q + 2], fr[q + 6], t),
      fz = mix(fr[q + 3], fr[q + 7], t);
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    const X = cx + fz * o.a,
      Zw = cz - fx * o.a;
    if (!ch || o.s - ch.s0 > 40) {
      ch = { s0: o.s, s: I.length, n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] };
      chunks.push(ch);
    }
    const S = o.r > 2 ? S3 : o.r > 0.9 ? S2 : S1,
      R = rng(o.seed + 5);
    const ca = Math.cos(o.rot),
      sa = Math.sin(o.rot),
      down = Math.min(o.depth + 0.4, 1.2 + o.r),
      ph = R() * 50;
    const tone = R(),
      moss = o.r > 2.5 && R() < 0.3 ? 0.3 + 0.4 * R() : 0.05 * R();
    //
    const cuts = [];
    const nc = 4 + Math.floor(R() * 4);
    for (let c = 0; c < nc; c++) {
      const a = R() * 6.283,
        y = c === 0 ? 0.8 + 0.2 * R() : -0.1 + 0.8 * R(),
        h = Math.sqrt(1 - y * y);
      cuts.push([Math.cos(a) * h, y, Math.sin(a) * h, 0.62 + 0.22 * R()]);
    }
    const lean = (R() - 0.5) * 0.4,
      base = V.length / RSTRIDE,
      P = [],
      Nn = new Float32Array(S.V.length * 3);
    for (const d of S.V) {
      let r = 1.2;
      for (const c of cuts) {
        const e = d[0] * c[0] + d[1] * c[1] + d[2] * c[2];
        if (e > 0.05) {
          const lim = (c[3] / e) * 1.2;
          const k = 0.05,
            hh = sat(0.5 + (0.5 * (lim - r)) / k);
          r = mix(lim, r, hh) - k * hh * (1 - hh);
        }
      }
      r *=
        0.9 +
        0.2 * vnoise(d[0] * 1.7 + ph, d[2] * 1.7 + d[1] * 1.3, 77) +
        0.07 * (vnoise(d[0] * 4 + ph, d[2] * 4 - d[1] * 3, 78) - 0.5);
      //
      const u = d[0] * r * o.r * o.el * 1.05,
        w = ((d[2] * r * o.r) / o.el) * 1.05;
      const a = u * ca - w * sa,
        s = u * sa + w * ca + lean * d[1] * o.r;
      const y = d[1] >= 0 ? d[1] * r * o.top * 1.25 : d[1] * r * down;
      P.push([
        X + fz * a + fx * s,
        o.y + y,
        Zw - fx * a + fz * s,
        y,
        -(fx * (fx * s + fz * a) + fz * (fz * s - fx * a)) / (Math.hypot(a, s) + 0.3 * o.r),
      ]);
    }
    const F = S.F.filter((fc) => fc.some((i) => P[i][3] > -0.6));
    for (const [a, b, c] of F) {
      const A = P[a],
        B = P[b],
        Cc = P[c],
        ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2],
        vx = Cc[0] - A[0],
        vy = Cc[1] - A[1],
        vz = Cc[2] - A[2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nzz = ux * vy - uy * vx;
      for (const i of [a, b, c]) {
        Nn[3 * i] += nx;
        Nn[3 * i + 1] += ny;
        Nn[3 * i + 2] += nzz;
      }
      I.push(base + a, base + b, base + c);
    }
    P.forEach((p, i) => {
      let nx = Nn[3 * i],
        ny = Nn[3 * i + 1],
        nzz = Nn[3 * i + 2];
      const l = Math.hypot(nx, ny, nzz) || 1;
      nx /= l;
      ny /= l;
      nzz /= l;
      const occ = 0.55 + 0.45 * ss(-0.2, 0.6 + 0.5 * o.top, p[3]);
      V.push(p[0], p[1], p[2], p[3], nx, ny, nzz, tone, sat(0.5 + 0.7 * p[4]), occ, moss, o.r);
      for (let c = 0; c < 3; c++) {
        ch.b[c] = Math.min(ch.b[c], p[c]);
        ch.b[c + 3] = Math.max(ch.b[c + 3], p[c]);
      }
    });
    ch.n = I.length - ch.s;
  }
  if (!I.length) return null;
  return { V: new Float32Array(V), I: new Uint32Array(I), chunks: chunks.map(({ s, n, b }) => ({ s, n, b })) };
}

const CODE = /*wgsl*/ `
struct CRI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct CRO { @builtin(position) pos: vec4f, @location(0) w: vec4f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) amb: vec3f, @location(4) sky: vec3f };
fn crN(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
@vertex fn vs(i: CRI) -> CRO {
  let p = i.a.xyz; let n = i.b.xyz; let up = vec3f(0.0, 1.0, 0.0);
  let lp = p + vec3f(0.0, 1.5 - min(i.a.w, 0.0), 0.0);
  let F = field(lp);
  let g = mix(groundAmbient(lp, up, up), fieldE(F, up), 0.35);
  let r = clamp((fieldE(F, n) + 1e-4) / (fieldE(F, up) + 1e-4), vec3f(0.35), vec3f(1.6));
  var o: CRO; o.pos = frame.viewProj * vec4f(p, 1.0); o.w = i.a; o.n = i.b; o.c = i.c;
  o.amb = g * r; o.sky = g;
  return o;
}
@fragment fn fs(i: CRO) -> GOut {
  let p = i.w.xyz; let h = i.w.w; let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let m = frame.viewProj; let px = dist * 2.0 / (length(vec3f(m[0].y, m[1].y, m[2].y)) * frame.res.y);
  let k1 = 1.0 - smoothstep(0.25, 0.7, px); let k2 = 1.0 - smoothstep(0.06, 0.2, px);
  let n1 = crN(p / 9.0); let n2 = crN(p / 2.6 + 0.3) * k1; let n3 = crN(p / 0.7 + 0.6) * k2;
  var N = normalize(i.n.xyz + vec3f(n2.x, n2.y, n2.z) * 0.16 + vec3f(n3.x, n3.y, n3.z) * 0.14 + vec3f(n1.y, 0.0, n1.z) * 0.1);
  let tone = i.n.w;
  // grey granite to warm gneiss, banded along the bedding
  var alb = mix(vec3f(0.3, 0.3, 0.3), vec3f(0.38, 0.36, 0.33), tone) * (0.85 + 0.3 * fract(tone * 7.3));
  let band = sin((p.y * 2.2 + p.x * 0.8 + n1.x * 0.8)) * k1;
  alb *= max(1.0 + 0.18 * n1.x + 0.14 * n2.w + 0.12 * n3.w + 0.07 * band, 0.5);
  let crack = smoothstep(0.12, 0.0, abs(n2.y)) * k1;
  alb *= 1.0 - 0.35 * crack;
  // wet to the splash line, higher on the face the current strikes
  let reach = 0.5 + 0.5 * i.c.x + 0.15 * i.c.w + 0.2 * n1.w + 0.1 * n2.x;
  let wet = 1.0 - smoothstep(reach * 0.5, reach + 0.15, h);
  let moss = i.c.z * smoothstep(0.55, 0.85, N.y) * smoothstep(-0.2, 0.6, n1.z + 0.5 * n2.z) * (1.0 - wet);
  alb = mix(alb, vec3f(0.07, 0.085, 0.035), moss * 0.8);
  alb *= mix(1.0, 0.75, wet);
  let rough = mix(0.8, 0.32, wet);
  var sh = sunVisVolume(p + N * 0.3); if (sh > 0.001) { sh *= sunAtt(p); }
  let amb = i.amb * i.c.y;
  // froth around the foot throws light back onto the flanks
  let bounce = i.sky * 0.25 * (1.0 - smoothstep(0.0, 1.5, h)) * (1.0 - 0.6 * saturate(N.y));
  var col = shadeStdOcc(p, N, V, alb, rough, vec3f(0.03), sh, amb + bounce, 0.6 + 0.4 * i.c.y);
  // wash climbing the waterline in pulses
  let t = frameTime();
  let pulse = 0.5 + 0.5 * sin(t * 2.3 + p.x * 0.9 + p.z * 0.7 + 1.5 * sin(t * 0.7 + p.z));
  let wash = (0.12 + 0.4 * i.c.x * i.c.x) * (0.6 + 0.7 * pulse) + 0.12 * n2.w + 0.08 * n1.y;
  let foam = (1.0 - smoothstep(wash * 0.4, wash + px, h)) * (0.55 + 0.45 * i.c.x);
  col = mix(col, vec3f(0.95) * (i.sky * 1.1 + frame.sunE.rgb * sh * 0.2), saturate(foam) * 0.45);
  return makeOut(col, p, p);
}`;

export function drawRocks(ctx, M, own) {
  if (!M || !ctx.addDrawable) return null;
  const dev = ctx.device;
  const buf = (d, u) => {
    const b = own(dev.createBuffer({ size: d.byteLength, usage: u, mappedAtCreation: true }));
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
    b.unmap();
    return b;
  };
  const vb = buf(M.V, 32),
    ib = buf(M.I, 16);
  const vis = (pl, b) =>
    !pl ||
    pl.every(
      (p) =>
        p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] >= 0,
    );
  return ctx.addDrawable({
    label: 'water-rocks',
    code: CODE,
    order: 1.5,
    vertexBuffers: [
      {
        arrayStride: 4 * RSTRIDE,
        attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
      },
    ],
    draw(p, view) {
      let set = false;
      for (const c of M.chunks)
        if (vis(view.planes, c.b)) {
          if (!set) {
            p.setVertexBuffer(0, vb);
            p.setIndexBuffer(ib, 'uint32');
            set = true;
          }
          p.drawIndexed(c.n, 1, c.s);
        }
    },
  });
}
