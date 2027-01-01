export const PLANTS = true;

export const PLANT = /* wgsl */ `
struct PV {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) pp: vec3f, @location(2) n: vec3f, @location(3) c: vec4f, @location(4) k: vec2f
};
fn psway(p: vec3f, k: f32, t: f32) -> vec3f {
  let g = windGust(p.xz, t);
  let ph = sin(t * 2.1 + p.x * 1.3 + p.z * 1.1) * 0.5 + sin(t * 4.3 + p.x * 5.1 + p.z * 3.7) * 0.2;
  let o = frame.windDir * (0.012 + 0.035 * g) * (0.7 + ph) * k * k;
  return p + vec3f(o.x, -length(o) * 0.2, o.y);
}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) k: vec2f) -> PV {
  let a = psway(p, k.x, frame.time); return PV(toClip(a), a, psway(p, k.x, frame.prevTime), n, c, k);
}
@fragment fn fs(v: PV) -> SurfaceOut {
  var s = makeSurface(v.p, normalize(v.n));
  s.prevPos = v.pp;
  var a = v.c.rgb * param_tuftGain();
  if (v.k.y < 0.05) {
    let g = noiseTex(v.p.xz * 9.0 + v.p.y * 5.0, 0.0);
    a *= 0.85 + 0.4 * g.g;
    s.normal = normalize(normalize(v.n) + (vec3f(g.r, g.b, g.a) - 0.5) * 0.8);
  }
  s.albedo = a;
  s.roughness = 0.6; s.specular = 0.03; s.wrap = 0.35;
  s.transmission = a * vec3f(0.9, 0.95, 0.5) * v.k.y;
  s.ao = v.c.w;
  return shade(s);
}`;
export const PLANT_VB = [
  {
    arrayStride: 48,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x4' },
      { shaderLocation: 3, offset: 40, format: 'float32x2' },
    ],
  },
];

const RAMP = [
  [0, [0.09, 0.135, 0.03]],
  [0.2, [0.13, 0.175, 0.038]],
  [0.4, [0.155, 0.17, 0.06]],
  [0.6, [0.22, 0.195, 0.095]],
  [0.8, [0.29, 0.235, 0.125]],
  [1, [0.34, 0.275, 0.16]],
];
function ramp(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < RAMP.length; i++)
    if (t <= RAMP[i][0]) {
      const [a, A] = RAMP[i - 1],
        [b, B] = RAMP[i],
        u = (t - a) / (b - a);
      return A.map((v, j) => v + (B[j] - v) * u);
    }
  return RAMP[RAMP.length - 1][1];
}
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function buildPlants(list, W, R, lod = 1, seat = null) {
  let out = new Float32Array(1 << 20),
    n = 0;
  const V = (p, nr, c, ao, sw, tr) => {
    if (n + 12 > out.length) {
      const o = new Float32Array(out.length * 2);
      o.set(out);
      out = o;
    }
    out[n++] = p[0];
    out[n++] = p[1];
    out[n++] = p[2];
    out[n++] = nr[0];
    out[n++] = nr[1];
    out[n++] = nr[2];
    out[n++] = c[0];
    out[n++] = c[1];
    out[n++] = c[2];
    out[n++] = ao;
    out[n++] = sw;
    out[n++] = tr;
  };
  const wk = 1 / Math.sqrt(lod);
  function strip(b, dx, dz, L, bend, droop, wd, seg, c0, c1, nr, ao0, sw, tr, prof) {
    const px = -dz,
      pz = dx;
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg,
        o = bend * t * t;
      const p = [b[0] + dx * o, b[1] + L * t - droop * t * t * t, b[2] + dz * o];
      const w = wd * (prof ? prof(t) : 1 - 0.75 * t),
        c = mixc(c0, c1, t),
        ao = ao0 + (1 - ao0) * Math.min(1, t * 1.3),
        s = sw * t;
      const l = [p[0] - px * w, p[1], p[2] - pz * w],
        r = [p[0] + px * w, p[1], p[2] + pz * w];
      const cur = [l, r, c, ao, s, p];
      if (prev) {
        if (i === seg && w < 1e-4) {
          V(prev[0], nr, prev[2], prev[3], prev[4], tr);
          V(prev[1], nr, prev[2], prev[3], prev[4], tr);
          V(p, nr, c, ao, s, tr);
        } else
          for (const [q, e] of [
            [prev[0], prev],
            [prev[1], prev],
            [r, cur],
            [prev[0], prev],
            [r, cur],
            [l, cur],
          ])
            V(q, nr, e[2], e[3], e[4], tr);
      }
      prev = cur;
    }
    return prev[5];
  }
  const tip = (t) => (t >= 1 ? 0 : 1 - 0.6 * t);
  const leaf = (t) => (t >= 1 ? 0 : Math.sin(Math.PI * (0.12 + 0.88 * t)));
  const flat = () => 1;
  function octa(c, r, h, col, ao, sw, tr) {
    const a = R() * 3,
      cx = Math.cos(a) * r,
      cz = Math.sin(a) * r;
    const ring = [
      [cx, cz],
      [-cz, cx],
      [-cx, -cz],
      [cz, -cx],
    ];
    const top = [c[0], c[1] + h, c[2]],
      bot = [c[0], c[1] - h, c[2]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = ring[i],
        [bx, bz] = ring[(i + 1) % 4];
      const A = [c[0] + ax, c[1], c[2] + az],
        B = [c[0] + bx, c[1], c[2] + bz],
        nr = [((ax + bx) / r) * 0.6, 1, ((az + bz) / r) * 0.6];
      V(A, nr, col, ao, sw, tr);
      V(B, nr, col, ao, sw, tr);
      V(top, nr, mul(col, 1.15), ao, sw, tr);
      V(B, nr, col, ao, sw, tr);
      V(A, nr, col, ao, sw, tr);
      V(bot, nr, mul(col, 0.8), ao * 0.8, sw, tr);
    }
  }
  for (const [x, y, f, kind, h, r, dry, dir] of list) {
    const c = W(x, y, f);
    c[1] -= 0.012;
    const at = (ox, oz) => [c[0] + ox, c[1] + (seat ? seat(c[0] + ox, c[2] + oz) - seat(c[0], c[2]) : 0), c[2] + oz];
    const tone = 0.85 + R() * 0.3;
    if (kind === 0) {
      const nb = Math.max(6, Math.round((16 + h * 110) * lod)),
        lean = R() * 6.283,
        seg = lod < 1 ? 2 : 3;
      const sw = Math.min(1.3, h / 0.22);
      for (let b = 0; b < nb; b++) {
        const a = R() * 6.283,
          d = Math.sqrt(R()) * r * 0.6;
        const base = at(Math.cos(a) * d, Math.sin(a) * d);
        const dd = R() < 0.45 ? lean + (R() - 0.5) * 1.8 : a + (R() - 0.5) * 1.2;
        const dx = Math.cos(dd),
          dz = Math.sin(dd);
        const L = h * (0.5 + 0.75 * R()),
          bend = L * (0.3 + 0.9 * R() * (0.5 + d / r));
        const dr = dry + (R() - 0.5) * 0.7,
          k = tone * (0.8 + 0.4 * R());
        const c0 = mul(ramp(dr - 0.3), k * 0.7),
          c1 = mul(ramp(dr + 0.15), k * 1.05);
        const nr = [dx * 0.5 + (R() - 0.5) * 0.6, 1, dz * 0.5 + (R() - 0.5) * 0.6];
        strip(
          base,
          dx,
          dz,
          L,
          bend,
          L * 0.35 * (bend / L),
          (0.0035 + 0.003 * R()) * wk,
          seg,
          c0,
          c1,
          nr,
          0.35,
          sw,
          0.7,
          tip,
        );
      }
      for (let b = 0; b < nb * 0.25; b++) {
        const dd = lean + (R() - 0.5) * 3,
          dx = Math.cos(dd),
          dz = Math.sin(dd),
          L = h * (0.6 + 0.5 * R());
        const col = mul(ramp(dry + 0.1 + (R() - 0.5) * 0.5), tone * 0.9);
        strip(
          c,
          dx,
          dz,
          L * 0.45,
          L,
          L * 0.4,
          0.004 * wk,
          2,
          mul(col, 0.7),
          col,
          [dx * 0.3, 1, dz * 0.3],
          0.5,
          0.2,
          0.5,
          tip,
        );
      }
      const ns = lod < 1 ? 0 : (R() * 3) | 0;
      for (let b = 0; b < ns; b++) {
        const dd = lean + (R() - 0.5) * 1.5,
          dx = Math.cos(dd),
          dz = Math.sin(dd),
          L = h * (1.15 + 0.5 * R()),
          bend = L * (0.15 + 0.3 * R());
        const col = mul(ramp(0.85 + R() * 0.15), tone),
          nr = [dx * 0.4, 1, dz * 0.4];
        const e = strip(c, dx, dz, L, bend, 0, 0.0018, 2, mul(col, 0.7), col, nr, 0.5, sw * 1.3, 0.5, flat);
        strip(e, dx, dz, 0.035, 0.015, 0.005, 0.005, 2, col, mul(col, 1.1), nr, 1, sw * 1.3, 0.5, leaf);
      }
    } else if (kind === 1) {
      const red = [0.16 + 0.025 * R(), 0.076 + 0.012 * R(), 0.037 + 0.006 * R()],
        green = [0.1, 0.105, 0.035],
        tan = [0.2, 0.13, 0.06];
      const nl = Math.max(4, Math.round(34 * lod));
      for (let b = 0; b < nl; b++) {
        const a = R() * 6.283,
          d = Math.sqrt(R()) * r,
          e = R() * 6.283,
          dx = Math.cos(e),
          dz = Math.sin(e),
          L = h * (0.6 + 0.9 * R()) + 0.012;
        const base = at(Math.cos(a) * d, Math.sin(a) * d);
        const col = mul(
          R() < 0.2 ? mixc(green, red, 0.6 * R()) : mixc(red, tan, 0.6 * R() * R()),
          tone * (0.8 + 0.4 * R()),
        );
        strip(
          base,
          dx,
          dz,
          L,
          L * (0.5 + 1.0 * R()),
          L * 0.2,
          (0.006 + 0.004 * R()) * wk,
          2,
          mul(col, 0.75),
          col,
          [dx * 0.3, 1, dz * 0.3],
          0.5,
          0.1,
          0.15,
          tip,
        );
      }
    } else if (kind === 2) {
      const NU = lod < 1 ? 6 : 9,
        NV = 3,
        rot = R() * 6.28,
        el = 1 + R() * 0.5;
      const col = mul(mixc([0.11, 0.13, 0.045], [0.17, 0.16, 0.07], R()), tone);
      const bump = Array.from({ length: NU }, () => 0.55 + R() * 0.8);
      const cr = Math.cos(rot),
        sr = Math.sin(rot);
      const pt = (i, j) => {
        const u = ((i % NU) / NU) * 6.283,
          v = j / NV,
          k = bump[i % NU],
          rr = Math.cos(v * 1.5708) * k;
        const lx = Math.cos(u) * rr * el,
          lz = Math.sin(u) * rr,
          ly = Math.sin(v * 1.5708);
        const wx = lx * cr - lz * sr,
          wz = lx * sr + lz * cr;
        return [
          [c[0] + wx * r, c[1] + ly * h * (0.8 + 0.3 * k), c[2] + wz * r],
          [wx * 0.7, 0.6 + ly, wz * 0.7],
          mul(col, 0.8 + 0.4 * v),
          0.7 + 0.3 * v,
        ];
      };
      for (let j = 0; j < NV; j++)
        for (let i = 0; i < NU; i++) {
          const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
          for (const e of [0, 1, 2, 0, 2, 3]) V(q[e][0], q[e][1], q[e][2], q[e][3], 0, 0);
        }
    } else {
      const nl = Math.max(4, Math.round((8 + R() * 6) * lod));
      const base = mul(mixc([0.07, 0.12, 0.03], [0.13, 0.15, 0.05], dry), tone);
      for (let b = 0; b < nl; b++) {
        const a = (b / nl) * 6.283 + R() * 0.6,
          dx = Math.cos(a),
          dz = Math.sin(a),
          L = h * (0.6 + 0.6 * R());
        const col = mul(base, 0.8 + 0.4 * R());
        strip(
          c,
          dx,
          dz,
          L * 0.8,
          L * (0.7 + 0.6 * R()),
          L * 0.35,
          L * 0.2 * wk,
          3,
          mul(col, 0.7),
          mul(col, 1.1),
          [dx * 0.4, 1, dz * 0.4],
          0.45,
          0.3,
          0.6,
          leaf,
        );
      }
      if (dry > 0.7 && lod >= 1)
        for (let b = 0; b < 3; b++) {
          const a = R() * 6.283,
            dx = Math.cos(a),
            dz = Math.sin(a),
            L = h * (1.4 + 0.8 * R());
          const e = strip(c, dx, dz, L, L * 0.4, 0, 0.002, 2, base, base, [0, 1, 0], 0.6, 0.6, 0.4, flat);
          octa(e, 0.011, 0.006, dry > 0.88 ? [0.5, 0.36, 0.05] : [0.55, 0.55, 0.5], 1, 0.6, 0.4);
        }
    }
  }
  return out.slice(0, n);
}

export async function loadPlants(ctx, meta = []) {
  if (!PLANTS) return {};
  try {
    const all = (await ctx.loadJSON('data/plants.json')) || {};
    await Promise.all(
      meta
        .filter((m) => all[m.name])
        .map(async (m) => {
          try {
            const bin = await ctx.load(`data/${m.name}.bin`),
              { nx, nf } = m,
              N = nx * nf;
            const buf = ArrayBuffer.isView(bin)
              ? bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)
              : bin;
            const Q = new Uint16Array(buf, 0, N);
            all[m.name].seat = (wx, wz) => {
              const dx = wx - m.o[0],
                dz = wz - m.o[1];
              const u = Math.min(nx - 1.001, Math.max(0, ((dx * m.r[0] + dz * m.r[1] - m.x0) / m.W) * (nx - 1))),
                v = Math.min(nf - 1.001, Math.max(0, ((dx * m.f[0] + dz * m.f[1] - m.f0) / m.D) * (nf - 1)));
              const i = u | 0,
                j = v | 0,
                a = u - i,
                b = v - j,
                o = j * nx + i;
              return (
                (((Q[o] * (1 - a) + Q[o + 1] * a) * (1 - b) + (Q[o + nx] * (1 - a) + Q[o + nx + 1] * a) * b) / 65535) *
                (m.hi - m.lo)
              );
            };
          } catch {}
        }),
    );
    return all;
  } catch {
    return {};
  }
}

export function outsideView(V, stride, pad = 1) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += stride)
    for (let k = 0; k < 3; k++) {
      const x = V[i + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  const c = lo.map((l, k) => (l + hi[k]) / 2),
    e = lo.map((l, k) => (hi[k] - l) / 2 + pad);
  return (v) => {
    if (!v || v.kind !== 'main' || v.bake || v.fixed || !v.planes || globalThis.__vkDspeedCuts?.keep?.noting)
      return false;
    for (let i = 0; i < 4 && i < v.planes.length; i++) {
      const q = v.planes[i];
      if (
        q[0] * c[0] + q[1] * c[1] + q[2] * c[2] + q[3] <
        -(Math.abs(q[0]) * e[0] + Math.abs(q[1]) * e[1] + Math.abs(q[2]) * e[2])
      )
        return true;
    }
    return false;
  };
}

export function addPlants(ctx, add, all, m, W, R, visible) {
  const e = all[m.name];
  if (!e?.list?.length) return 0;
  const P = buildPlants(e.list, W, R, e.lod || 1, e.seat);
  if (!P.length) return 0;
  const b = ctx.buffer(P, 'vertex'),
    n = P.length / 12,
    out = outsideView(P, 12, 2);
  add({
    label: m.name + '-plants',
    code: PLANT,
    buffers: PLANT_VB,
    cull: 'none',
    shadow: 'static',
    maxCascade: 0,
    reflect: false,
    contactClass: 'turf',
    visible,
    draw(pass, v) {
      if (out(v)) return;
      pass.setVertexBuffer(0, b);
      pass.draw(n);
    },
  });
  return P.length / 36;
}
