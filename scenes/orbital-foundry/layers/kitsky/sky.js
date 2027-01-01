//
import { SLOTS, MAIN, MIP } from './shader.js';
import { resolve } from './stage.js';

const D2R = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => a.map((v) => v * k);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return mad(mad(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
const perp = (v, ax) => {
  const p = mad(v, ax, -dot(v, ax));
  return len(p) > 1e-6 ? norm(p) : norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
export const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) o[k] = isObj(b[k]) && isObj(a[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};
const AT = Object.fromEntries(SLOTS.map((n, i) => [n, i * 4]));

//
async function load(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('sky: cannot load ' + url);
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  return b;
}
function unpackDeck(b) {
  const n = b.length / 4,
    h = Math.round(Math.sqrt(n / 2)),
    w = n / h,
    o = new Uint8Array(n * 4);
  for (let c = 0; c < 4; c++)
    for (let y = 0; y < h; y++) {
      let v = 0,
        k = y * w;
      const src = c * n;
      for (let x = 0; x < w; x++, k++) {
        v = (v + b[src + k]) & 255;
        o[k * 4 + c] = v;
      }
    }
  return { w, h, o };
}
const _f = new Float32Array(1),
  _i = new Uint32Array(_f.buffer);
function toHalf(src) {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    _f[0] = src[i];
    const x = _i[0],
      e = ((x >>> 23) & 0xff) - 112,
      m = x & 0x7fffff;
    if (e <= 0) {
      if (e >= -10) out[i] = (m | 0x800000) >> (14 - e);
      continue;
    }
    out[i] = Math.min(0x7bff, ((e << 10) | (m >> 13)) + ((m >> 12) & 1));
  }
  return out;
}
function tex1D(device, layers) {
  const n = layers[0].length / 4,
    mips = Math.floor(Math.log2(n)) + 1;
  const tex = device.createTexture({
    size: [n, 1, layers.length],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  layers.forEach((a, l) => {
    let w = n;
    for (let m = 0; m < mips; m++) {
      device.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, toHalf(a), { bytesPerRow: w * 8 }, [
        w,
        1,
        1,
      ]);
      if (w === 1) break;
      const o = new Float32Array(w * 2);
      for (let i = 0; i < w * 2; i++) {
        const j = (i >> 2) * 8 + (i & 3);
        o[i] = 0.5 * (a[j] + a[j + 4]);
      }
      a = o;
      w >>= 1;
    }
  });
  return tex;
}

//
//
//
const RN = 8192,
  K0 = 64000,
  K1 = 150000,
  RS = 60268;
const MUS = [0, 1, 2, 3].map((i) => 0.08 * 2 ** (1.2 * i));
//
const LANES = (() => {
  const o = new Float32Array(RN);
  let s = 77;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const [w0, w1, k] of [
    [150, 600, 0.45],
    [30, 140, 0.35],
    [6, 24, 0.2],
  ]) {
    let i = 0,
      prev = r();
    while (i < RN) {
      const w = Math.round(w0 * (w1 / w0) ** r()),
        v = r();
      for (let j = 0; j < w && i < RN; j++, i++) o[i] += k * mix(prev, v, ss(0, w * 0.5, j));
      prev = v;
    }
  }
  return o.map((v) => clamp((v - 0.5) * 2.2 + 0.5));
})();
//
const ZONES = [
  [64000, 0.3],
  [74500, 0.4],
  [84000, 0.7],
  [91500, 1.1],
  [93000, 1.9],
  [96000, 1.3],
  [98500, 0.5],
  [101000, 0.9],
  [102500, 1.3],
  [104500, 0.35],
  [109000, 0.3],
  [111000, 0.8],
  [113000, 0.6],
  [115500, 1.3],
  [117400, 2.1],
  [118000, 0.4],
  [122000, 0.5],
  [122800, 1.8],
  [126000, 1.0],
  [131000, 0.5],
  [135000, 0.7],
  [136600, 1.1],
  [150000, 0.6],
];
const zoneAt = (km) => {
  let k = 1;
  while (k < ZONES.length - 1 && ZONES[k][0] < km) k++;
  const [a, va] = ZONES[k - 1],
    [b, vb] = ZONES[k];
  return mix(va, vb, ss(a, b, km));
};
function ringTable(P, R, mu0, unlit) {
  if (R.span) {
    //
    const Q = new Float32Array(P.length),
      [a, b] = R.span;
    for (let i = 0; i < RN; i++) {
      const j = clamp(Math.floor((a + ((b - a) * (i + 0.5)) / RN) * RN), 0, RN - 1);
      for (let c = 0; c < 4; c++) Q[i * 4 + c] = P[j * 4 + c];
    }
    P = Q;
  }
  const kmAt = (i) => K0 + (R.span ? R.span[0] + ((R.span[1] - R.span[0]) * i) / RN : i / RN) * (K1 - K0);
  const con = R.contrast ?? 1,
    layers = [];
  const cool = R.cool || [0.86, 0.85, 0.84],
    warm = R.warm || [1.0, 0.88, 0.7];
  const lit = (t, mu, w) => {
    const s = (mu0 / (mu + mu0)) * (1 - Math.exp(-t * (1 / mu + 1 / mu0)));
    const ms = ((1 - Math.exp(-t * 0.8)) * w * 0.9 * mu0) / (mu0 + 0.3);
    return w * s * 1.6 + ms;
  };
  const thru = (t, mu, w) => {
    const m1 = Math.abs(mu - mu0) < 0.01 ? mu + 0.02 : mu;
    const s = (mu0 / (m1 - mu0)) * (Math.exp(-t / m1) - Math.exp(-t / mu0));
    const ms = 0.25 * (1 - Math.exp(-t * 1.5)) * Math.exp(-t * (1 - w * 0.6) * 1.2);
    return w * s * 3.0 + w * ms;
  };
  for (const mu of MUS) {
    const o = new Float32Array(RN * 4),
      v = new Float32Array(RN);
    const mv = mix(0.45, mu, R.slant ?? 0.5);
    for (let i = 0; i < RN; i++) {
      const t = P[i * 4] * (R.depth ?? 1),
        w = P[i * 4 + 1],
        d = P[i * 4 + 3];
      const body = 0.55 + 0.45 * Math.min(1, Math.log1p(t * 1.5) / Math.log1p(7));
      v[i] =
        mix(lit(t, mv, w) * body * (0.4 + 0.75 * w), thru(t, mv, w), unlit) + d * (R.dust ?? 1) * (0.6 + 2.0 * unlit);
      o[i * 4 + 3] = Math.exp(-(t + d * 0.3) / Math.max(mv, 0.15));
      if (R.lanes) {
        //
        const lane = LANES[i],
          km = kmAt(i + 0.5);
        v[i] *= mix(1, (0.45 + 1.1 * lane) * (km > 92000 && km < 136770 ? 0.75 + 0.3 * zoneAt(km) : 1), R.lanes);
        if (R.thin) o[i * 4 + 3] = mix(o[i * 4 + 3], Math.exp((-t * (0.5 + lane) * 0.5) / Math.max(mv, 0.2)), R.thin);
      }
      if (R.sheer) {
        //
        const km = kmAt(i + 0.5),
          lane = LANES[i];
        const tt = t * (0.6 + 0.8 * lane);
        const glow = (1 - Math.exp(-tt * 2.5)) * (0.55 + 0.45 * Math.exp(-tt * 0.35)) * (0.6 + 0.6 * w);
        v[i] = mix(v[i], glow * zoneAt(km) * (0.35 + 1.3 * lane) + d * (R.dust ?? 1) * 0.8, R.sheer);
        o[i * 4 + 3] = mix(o[i * 4 + 3], Math.exp((-tt * 0.25) / Math.max(mv, 0.2)), R.sheer);
      }
    }
    //
    let ref = 0,
      cnt = 0;
    for (let i = 0; i < RN; i += 8) {
      const km = kmAt(i);
      if (km > 100000 && km < 116000) {
        ref += v[i];
        cnt++;
      }
    }
    ref = Math.max(ref / cnt, 0.02);
    const norm1 = mix(ref, 0.75, unlit * (R.keepDark ?? 0.5) * (1 - (R.sheer || 0))) * (R.sheer ? 1.6 : 1);
    const cw = R.conW ?? 150;
    const acc = new Float64Array(RN + 1);
    for (let i = 0; i < RN; i++) acc[i + 1] = acc[i] + v[i];
    for (let i = 0; i < RN; i++) {
      const a = Math.max(0, i - cw),
        b = Math.min(RN, i + cw),
        mean = (acc[b] - acc[a]) / (b - a);
      const km = kmAt(i + 0.5);
      let g = Math.max(0, mean + (v[i] - mean) * con) / norm1;
      if (R.range) g = Math.pow(g, R.range); //
      if (R.cap && g > R.cap * 0.6) {
        const k = R.cap * 0.6,
          s = R.cap - k;
        g = k + s * (1 - Math.exp(-(g - k) / s));
      }
      if (km < 92000) g *= mix(R.inner ?? 1, 1, ss(90000, 92000, km));
      if (R.fadeIn) g *= ss(R.fadeIn[0], R.fadeIn[1], i / RN);
      let h = P[i * 4 + 2];
      if (R.sheer) h = mix(h, clamp(0.25 + 0.45 * g + 0.3 * (LANES[i] - 0.5)), R.sheer);
      for (let c = 0; c < 3; c++) o[i * 4 + c] = g * mix(cool[c], warm[c], h);
    }
    layers.push(o);
  }
  return layers;
}
//
function shadowTable(P, S) {
  const n = 2048,
    o = new Float32Array(n * 4),
    mu0 = S.mu ?? 0.35;
  const at = (km) => P[clamp(Math.floor(((km - K0) / (K1 - K0)) * RN), 0, RN - 1) * 4];
  if (S.true) {
    for (let i = 0; i < n; i++) {
      let T = 0;
      for (let j = 0; j < 4; j++) T += Math.exp((-P[(i * 4 + j) * 4] * (S.depth ?? 1)) / mu0);
      o[i * 4] = T / 4;
      o[i * 4 + 3] = 1;
    }
    return o;
  }
  //
  //
  const L = S.lines || [
    [0.06, 0.012, 0.25],
    [0.11, 0.008, 0.3],
    [0.15, 0.02, 0.35],
    [0.2, 0.01, 0.3],
    [0.27, 0.03, 0.6],
    [0.325, 0.012, 0.55],
    [0.4, 0.09, 0.92],
    [0.475, 0.03, 0.8],
    [0.525, 0.04, 0.88],
    [0.68, 0.07, 0.62],
    [0.745, 0.02, 0.5],
    [0.8, 0.05, 0.55],
    [0.93, 0.008, 0.3],
  ];
  const soft = S.soft ?? 0.006;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n;
    let T = 1;
    for (const [c, w, k] of L) T *= 1 - k * (1 - ss(-soft, soft, Math.abs(x - c) - w / 2));
    //
    const km = 80000 + x * 58000;
    T *= 1 - 0.12 * (1 - Math.exp(-at(km) * 0.5)) * ss(0, 0.1, x) * ss(1, 0.9, x);
    o[i * 4] = T;
    o[i * 4 + 3] = 1;
  }
  return o;
}

//
function camBasis(c) {
  const f = norm(mad(c.target, c.position, -1)),
    r = norm(cross(f, c.up || [0, 1, 0]));
  return { f, r, u: cross(r, f), ty: Math.tan((c.fovY * D2R) / 2) };
}
const rayOf = (B, x, y) => norm(mad(mad(B.f, B.r, (x * B.ty * 16) / 9), B.u, y * B.ty));

export function stage(K, film, s, plan, aim) {
  const P = plan?.planet || { center: [0, -69e6, 0], radius: 6e7, axis: [-0.45, 0.42, 0.78] };
  const Rm = s.planet?.rotation || [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const toW = (v) => [0, 1, 2].map((j) => Rm[0][j] * v[0] + Rm[1][j] * v[1] + Rm[2][j] * v[2]);
  const D0 = len(P.center) / P.radius;
  const camAt = (f) => {
    const c = film.cameraAt(s.start + s.duration * f);
    return camBasis(aim ? aim(c, 16 / 9) : c);
  };
  const B = camAt(K.at ?? 0.5),
    ray = (x, y) => rayOf(B, x, y);
  const sunAt = (t) => norm(film.sunAt(s.start + clamp(t, 0, s.duration)).dir);
  const G = K.planet || {},
    Q = K.sun || {};
  let RISE = K.rise || null;
  const fov = (2 * Math.atan(B.ty)) / D2R,
    view = (v) => norm(mad(mad(mul(B.r, v[0]), B.u, v[1]), B.f, -v[2]));
  //
  //
  const size =
    G.size ??
    (G.fill
      ? clamp(
          fov <= 30
            ? G.fill * fov
            : Math.atan((Math.tan(Math.min(G.fill * 30, 80) * D2R) * B.ty) / Math.tan(15 * D2R)) / D2R,
          3,
          G.max ?? 62,
        )
      : null);
  const D = Math.max(1.02, size ? 1 / Math.sin(size * D2R) : (G.dist ?? D0));
  const dip0 = Math.acos(1 / D0),
    dip = Math.acos(1 / D);
  let up = norm(toW(mul(norm(P.center), -1)));
  const up0 = up;
  let tb = 0;
  const la0 = Math.asin(1 / D);
  //
  const behind = (p, ang, C = B) => {
    const d = rayOf(C, p[0], p[1]),
      a = ang * D2R,
      dn = perp(mad(mul(C.r, Math.cos(a)), C.u, Math.sin(a)), d);
    return norm(mad(mul(d, Math.cos(la0)), dn, Math.sin(la0)));
  };
  const riseC = RISE ? camAt(RISE.brk ?? 0.3) : B;
  if (RISE?.auto) {
    //
    const Lr = sunAt(s.duration * (RISE.brk ?? 0.3)),
      z = dot(Lr, riseC.f);
    if (z > 0.1) {
      const x = dot(Lr, riseC.r) / z / ((riseC.ty * 16) / 9),
        y = dot(Lr, riseC.u) / z / riseC.ty;
      if (Math.abs(x) < 0.95 && Math.abs(y) < 0.9) RISE = { ...RISE, at: [x, y] };
    }
  }
  if (G.dir) up = mul(norm(G.dir), -1);
  else if (G.limb && Array.isArray(G.limb[0])) {
    //
    const a = ray(...G.limb[0]),
      b = ray(...G.limb[1]),
      m = norm(mad(a, b));
    let n = norm(cross(a, b));
    const want = G.side ? ray(...G.side) : mul(B.u, -1);
    if (dot(n, G.side ? mad(want, m, -dot(want, m)) : want) < 0) n = mul(n, -1);
    const c = clamp(Math.cos(la0) / dot(a, m), -1, 1);
    up = mul(norm(mad(mul(m, c), n, Math.sqrt(1 - c * c))), -1);
  } else if (G.limb) up = mul(behind(G.limb, G.toward ?? -90), -1);
  else if (RISE?.at && !G.center && G.horizon == null) up = mul(behind(RISE.at, G.toward ?? -90, riseC), -1);
  else if (G.center) up = mul(ray(...G.center), -1);
  else if (RISE && G.horizon == null) {
    tb = s.duration * (RISE.brk ?? 0.3);
    const Lb = sunAt(tb);
    let dn = perp(mul(up0, -1), Lb);
    dn = rot(dn, Lb, (G.roll || 0) * D2R);
    const la = Math.asin(1 / D);
    up = mul(norm(mad(mul(Lb, Math.cos(la)), dn, Math.sin(la))), -1);
  } else if (G.horizon != null || G.roll) {
    const cu = G.roll ? rot(B.u, B.f, G.roll * D2R) : B.u;
    const hz = G.horizon ?? Math.tan(-Math.asin(clamp(dot(B.f, up0), -1, 1)) - dip0) / B.ty;
    const e = -dip - Math.atan(hz * B.ty);
    up = norm(mad(mul(cu, Math.cos(e)), B.f, Math.sin(e)));
  } else if (D !== D0) up = norm(rot(up0, norm(cross(up0, B.f)), -(dip - dip0)));
  if (RISE) tb = s.duration * (RISE.brk ?? 0.3);
  if (G.turn) {
    //
    const [a, e] = G.turn;
    up = norm(rot(rot(up, B.u, -a * D2R), B.r, e * D2R));
  }
  const o = mul(up, D),
    e1 = perp(B.f, up),
    e2 = cross(e1, up);
  const hit = (x, y, C = B) => {
    const d = rayOf(C, x, y),
      t = -dot(o, d),
      b2 = D * D - t * t;
    return t > 0 && b2 < 1 ? norm(mad(o, d, t - Math.sqrt(1 - b2))) : null;
  };
  const hitC = (x, y) => hit(x, y) || norm(mad(o, ray(x, y), Math.max(0, -dot(o, ray(x, y)))));
  //
  const L0 = sunAt(s.duration * (K.at ?? 0.5));
  let L = L0;
  if (Q.dir) L = norm(Q.dir);
  if (Q.view) L = view(Q.view);
  if (Q.follow) {
    //
    const F = isObj(Q.follow) ? Q.follow : {};
    let x = dot(L0, B.r),
      y = dot(L0, B.u);
    if (Math.hypot(x, y) < 0.05) {
      x = 1;
      y = 0.3;
    }
    let a = Math.atan2(y, x);
    const sg = x >= 0 ? 1 : -1;
    let el = Math.atan2(y, Math.abs(x)) / D2R;
    el = clamp(el + (F.raise ?? 20), F.min ?? 15, F.max ?? 70) * D2R;
    if (F.clock != null) a = F.clock * D2R;
    else a = sg > 0 ? el : Math.PI - el;
    const ph = (F.phase ?? clamp(Math.acos(clamp(-dot(L0, B.f), -1, 1)) / D2R, 50, 75)) * D2R;
    L = view([Math.cos(a) * Math.sin(ph), Math.sin(a) * Math.sin(ph), Math.cos(ph)]);
  }
  if (Q.phase != null) {
    //
    const v = up;
    let side = perp(L0, v);
    if (Q.clock != null) side = perp(mad(mul(B.r, Math.cos(Q.clock * D2R)), B.u, Math.sin(Q.clock * D2R)), v);
    L = norm(mad(mul(v, Math.cos(Q.phase * D2R)), side, Math.sin(Q.phase * D2R)));
  }
  if (Q.turn) {
    const [a = 0, e = 0] = Q.turn;
    L = rot(L, up, -a * D2R);
    L = norm(rot(L, norm(cross(L, up)), e * D2R));
  }
  if (Q.el != null) {
    const e = Q.el * D2R - dip;
    L = norm(mad(mul(perp(L, up), Math.cos(e)), up, Math.sin(e)));
  }
  //
  const R = K.rings || {};
  let front = R.front;
  let ax = norm(toW(norm(P.axis || [0, 1, 0])));
  if (len(cross(up0, up)) > 1e-6 && !R.keepAxis)
    ax = norm(rot(ax, norm(cross(up0, up)), Math.acos(clamp(dot(up0, up), -1, 1))));
  let r0 = R.r0 ?? K0 / RS,
    r1 = R.r1 ?? K1 / RS;
  const axisAt = (lat, h) => {
    const sl = Math.sin(lat * D2R),
      cl = Math.cos(lat * D2R),
      a = h * D2R;
    return norm(mad(mul(up, sl), mad(mul(e1, Math.cos(a)), e2, Math.sin(a)), cl));
  };
  if (R.axis) ax = norm(R.axis);
  else if (R.tilt) ax = axisAt(R.tilt[0], R.tilt[1]);
  else if (R.through && R.exact && through(R.rmin ?? 1.25, R.rmax ?? 4, false)) {
  } else if (R.through && through(R.rmin ?? 1.25, R.rmax ?? 3.2, true)) {
  } else if (R.through && through(1.1, 8, false)) {
  } else if (R.auto && autoRings()) {
  } else if (R.pole || R.through || R.auto) {
    //
    const [pa, po] = R.pole || [20, 15],
      a = pa * D2R,
      op = po * D2R,
      c = mul(up, -1),
      cr = norm(cross(c, B.u)),
      cu = cross(cr, c);
    ax = norm(
      mad(
        mad(mul(cr, -Math.sin(a)), cu, Math.cos(a)).map((v) => v * Math.cos(op)),
        c,
        -Math.sin(op),
      ),
    );
    if (!R.r0 && r0 === K0 / RS) {
      r0 = 1.15;
      r1 = 2.0;
    }
  }
  function autoRings() {
    //
    const c = mul(up, -1),
      z = dot(c, B.f);
    if (z < 0.05) return false;
    const tx = (B.ty * 16) / 9,
      cx = dot(c, B.r) / z / tx,
      cy = dot(c, B.u) / z / B.ty;
    const rs = Math.tan(Math.min(la0, 1.3)) / B.ty; //
    if (rs < 0.75 && Math.abs(cx) < 1.1 && Math.abs(cy) < 1.1) {
      r0 = 1.15;
      r1 = 2.2;
      front = R.autoFront ?? 1;
      return false;
    }
    const sg = cx > 0.05 ? -1 : 1,
      x0 = clamp(cx, -1.3, 1.3);
    let top = -1;
    for (let j = 20; j >= -20; j--)
      if (hit(clamp(x0, -0.95, 0.95), j / 20)) {
        top = j / 20;
        break;
      }
    if (top > 0.55) {
      //
      const pts = [
        [clamp(x0 + sg * 0.5, -1, 1), 0.95],
        [clamp(x0 + sg * 1.0, -1.05, 1.05), 0.6],
        [clamp(x0 + sg * 1.25, -1.1, 1.1), 0.0],
      ].filter((p) => !hit(...p));
      return pts.length > 1 && through(1.2, 4, true, pts);
    }
    const y = clamp(top + 0.45, 0.35, 0.8),
      sp = clamp(rs / 1.78, 0.5, 1.4);
    const pts = [
      [x0 - sg * sp * 0.5, Math.max(top - 0.1, y - 0.5)],
      [x0 + sg * sp * 0.05, y - 0.04],
      [x0 + sg * sp * 0.6, y],
    ].map((p) => [clamp(p[0], -1.3, 1.3), p[1]]);
    return through(1.25, 3.2, true, pts) || through(1.1, 8, false, pts);
  }
  function through(rmin, rmax, safe, P3 = R.through) {
    //
    const rays = P3.map((p) => ray(...p)),
      pref = R.prefer ?? (safe ? 1.8 : 0),
      pw = safe ? 0.08 : 0.02;
    let best = null;
    const test = (lat, h) => {
      const a = axisAt(lat, h),
        oh = dot(o, a);
      let lo = 1e9,
        hi = 0;
      for (const d of rays) {
        const t = -oh / dot(d, a);
        if (!(t > 0)) return;
        if (safe && !R.near && t < -dot(o, d)) return;
        const r = len(mad(o, d, t));
        lo = Math.min(lo, r);
        hi = Math.max(hi, r);
      }
      if (lo < rmin || hi > rmax) return;
      const err = hi / lo - 1 + (pref ? pw * Math.abs(Math.log((lo + hi) / 2 / pref)) : 0);
      if (!best || err < best.err) best = { err, lat, h, a, r: (lo + hi) / 2 };
    };
    for (let lat = safe ? 12 : 3; lat <= (safe ? 70 : 85); lat += 2) for (let h = -180; h < 180; h += 3) test(lat, h);
    if (!best) return false;
    const b0 = best;
    for (let i = -2; i <= 2; i += 0.25) for (let j = -3; j <= 3; j += 0.5) test(b0.lat + i, b0.h + j);
    if (R.exact && !safe && best.lat < 10) return false;
    ax = best.a;
    const w = best.r * (R.width ?? 0.6);
    r0 = best.r - w * (R.mid ?? 0.5);
    r1 = r0 + w;
    return true;
  }
  if (R.turn) ax = norm(rot(ax, up, R.turn * D2R));
  if (dot(ax, up) < 0) ax = mul(ax, -1);
  //
  const C = K.clouds || {};
  const seen = [];
  for (let j = 0; j <= 16; j++)
    for (let i = 0; i <= 24; i++) {
      const n = hit(i / 12 - 1, j / 8 - 1);
      if (n) seen.push(n);
    }
  let anchor = C.at && hit(...C.at);
  if (!anchor) {
    //
    let acc = [0, 0, 0],
      all = [0, 0, 0];
    for (const n of seen) {
      all = mad(all, n);
      acc = mad(acc, n, Math.max(0, dot(n, L)) ** 2);
    }
    anchor = len(acc) > 1e-3 ? norm(acc) : len(all) > 0 ? norm(all) : up;
  }
  const axisOf = (A) => {
    const t = A[0] * D2R,
      r = (A[1] || 0) * D2R;
    return norm(mad(mul(up, Math.cos(t)), mad(mul(e1, Math.cos(r)), e2, Math.sin(r)), Math.sin(t)));
  };
  //
  const screenAxis = (ang, open = 20) => {
    const a = ang * D2R,
      td = mad(mul(B.r, Math.cos(a)), B.u, Math.sin(a)),
      v = norm(mad(o, anchor, -1));
    let pole = norm(cross(v, td));
    if (dot(pole, B.u) < 0) pole = mul(pole, -1);
    pole = perp(pole, anchor);
    return norm(mad(mul(pole, Math.cos(open * D2R)), anchor, Math.sin(open * D2R)));
  };
  let bax = C.axis ? axisOf(C.axis) : C.angle != null ? screenAxis(C.angle, C.open) : ax;
  if (C.leanLimb != null && len(cross(anchor, up)) > 1e-4) {
    //
    const t0 = norm(cross(anchor, up)),
      t = rot(t0, anchor, C.leanLimb * D2R),
      op = (C.open ?? 20) * D2R;
    bax = norm(mad(mul(norm(cross(t, anchor)), Math.cos(op)), anchor, Math.sin(op)));
  }
  if (C.lean != null) {
    const t0 = norm(cross(ax, anchor));
    let t1 = norm(cross(bax, anchor));
    if (dot(t0, t1) < 0) t1 = mul(t1, -1);
    const c0 = dot(anchor, bax),
      t = norm(mad(mul(t0, 1 - C.lean), t1, C.lean));
    bax = norm(mad(mul(anchor, c0), cross(anchor, t), Math.sqrt(Math.max(0, 1 - c0 * c0))));
  }
  if (C.align) {
    const ra = dot(ax, bax) < 0 ? mul(ax, -1) : ax;
    bax = norm(mad(mul(bax, 1 - C.align), ra, C.align));
  }
  //
  let riseAt = null;
  if (RISE && (RISE.at || RISE.onLimb)) {
    const d = RISE.at ? rayOf(riseC, RISE.at[0], RISE.at[1]) : rayOf(riseC, 0, 0),
      c = mul(up, -1),
      sd = perp(d, c);
    riseAt = norm(mad(mul(c, Math.cos(la0)), sd, Math.sin(la0)));
  }
  return {
    B,
    fov,
    view,
    riseAt,
    camAt,
    ray,
    D,
    dip,
    up,
    o,
    e1,
    e2,
    hit,
    hitC,
    L,
    L0,
    sunAt,
    tb,
    ax,
    r0,
    r1,
    front,
    anchor,
    bax,
    axisOf,
    screenAxis,
    seen,
  };
}

//
let shared = null;
export function prepare(device, base = new URL('./assets/', import.meta.url)) {
  if (shared && shared.device === device) return shared.p;
  const mod = (code) => device.createShaderModule({ code, label: 'sky-kit' });
  const mf = mod(MAIN),
    mm = mod(MIP);
  const ok = (m) =>
    m.getCompilationInfo().then((i) => {
      const e = i.messages.find((x) => x.type === 'error');
      if (e) throw new Error(`sky kit ${e.lineNum}: ${e.message}`);
    });
  const p = Promise.race([
    new Promise((_, no) => setTimeout(() => no(new Error('sky kit: setup timed out')), 20000)),
    Promise.all([ok(mf), ok(mm)]).then(() =>
      Promise.all([
        device.createRenderPipelineAsync({
          label: 'sky-kit',
          layout: 'auto',
          vertex: { module: mf, entryPoint: 'vs' },
          fragment: { module: mf, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
        }),
        device.createComputePipelineAsync({ layout: 'auto', compute: { module: mm, entryPoint: 'mip' } }),
        load(new URL('deck.bin', base)).then(unpackDeck),
        load(new URL('rings.bin', base)).then((b) => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)),
      ]),
    ),
  ])
    .then(([pipe, mip, dk, prof]) => {
      const n = Math.floor(Math.log2(dk.w)) + 1;
      const tex = device.createTexture({
        size: [dk.w, dk.h],
        format: 'rgba8unorm',
        mipLevelCount: n,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.STORAGE_BINDING,
      });
      device.queue.writeTexture({ texture: tex }, dk.o, { bytesPerRow: dk.w * 4 }, [dk.w, dk.h]);
      const enc = device.createCommandEncoder(),
        cp = enc.beginComputePass(),
        v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
      cp.setPipeline(mip);
      for (let m = 1; m < n; m++) {
        cp.setBindGroup(
          0,
          device.createBindGroup({
            layout: mip.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: v(m - 1) },
              { binding: 1, resource: v(m) },
            ],
          }),
        );
        cp.dispatchWorkgroups(Math.ceil(Math.max(1, dk.w >> m) / 8), Math.ceil(Math.max(1, dk.h >> m) / 8));
      }
      cp.end();
      device.queue.submit([enc.finish()]);
      return { pipe, tex, prof };
    })
    .catch(async (e) => {
      for (const m of [mf, mm])
        for (const x of (await m.getCompilationInfo()).messages) console.error('sky kit', x.lineNum, x.message);
      throw e;
    });
  shared = { device, p };
  return p;
}

/*                                                                                                    */
export async function createSky(device, { film, plan, aim, want, base, scale = 1 }) {
  const { pipe, tex, prof } = await prepare(device, base);
  const F = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
  const lin = device.createSampler(F),
    aniso = device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 16 });
  const shots = [];
  function setup(i, more, bare) {
    const s = film.shots[i];
    shots[i]?.own.forEach((x) => x.destroy());
    shots[i] = null;
    const list = want(s);
    if (!list && !more) return null;
    const tm = s.start + s.duration / 2,
      c0 = film.cameraAt(tm),
      B0 = camBasis(aim ? aim(c0, 16 / 9) : c0);
    const K = resolve([...(bare ? [{}] : list || []), more], dot(norm(film.sunAt(tm).dir), B0.r) >= -0.05);
    if (!K) return null;
    const G = stage(K, film, s, plan, aim),
      { o, D, up, L, ax } = G;
    const U = new Float32Array(SLOTS.length * 4),
      put = (k, v, w = 0) => {
        U.set(v, AT[k]);
        U[AT[k] + 3] = w;
      },
      set = (k, v) => U.set(v, AT[k]);
    const C = K.clouds,
      A = K.air,
      R = K.rings || { gain: 0 },
      S = K.shadow,
      RISE = K.rise;
    //
    const gain =
      K.exposure * (K.gain ?? 0.4) * scale * (K.hold === false ? 1 : clamp(1.1 / (s.exposure || 1.1), 0.25, 4));
    const lens = clamp(G.B.ty / 0.335, 0.3, 1.5); //
    put('obs', o, D);
    put('sun', L, gain);
    set('look', [C.lift, C.limbDark, C.relief, C.night]);
    set('air', [A.limb, A.px ? (A.px * 2 * G.B.ty) / 1080 : A.width, A.haze, K.stars]);
    //
    const by = G.bax,
      bc = perp(G.anchor, by),
      bx = cross(by, bc),
      lat0 = Math.asin(clamp(dot(G.anchor, by), -1, 1));
    let ls = Math.max(0.35, Math.cos(lat0)) * (C.stretch ?? 1);
    let sc = C.scale; //
    if (C.fit && G.seen.length > 4) {
      //
      const la = G.seen.map((n) => Math.asin(clamp(dot(n, by), -1, 1))).sort((a, b) => a - b);
      const ext = Math.max(la[Math.floor(la.length * 0.95)] - la[Math.floor(la.length * 0.05)], 0.02);
      sc = clamp(C.fit / ext, 0.3, C.fitMax ?? 12);
    }
    if (C.whole) ls = Math.max(1, Math.round(Math.PI * ls * sc)) / (Math.PI * sc); //
    let off = [C.offset[0], C.offset[1] - lat0 * sc];
    if (C.hero) {
      //
      const n = (C.heroAt && G.hit(...C.heroAt)) || G.anchor;
      off = [
        C.hero[0] - Math.atan2(dot(n, bx), dot(n, bc)) * 0.5 * ls * sc,
        C.hero[1] - Math.asin(clamp(dot(n, by), -1, 1)) * sc,
      ];
    }
    put('bc', bc, sc);
    put('bx', bx, off[0]);
    put('by', by, off[1]);
    //
    let meter = 1;
    if (C.meter && G.seen.length > 4) {
      const v = G.seen
        .map((n) => {
          const m0 = dot(n, L) + (C.shift ?? 0),
            m = Math.max(m0, 0),
            mu = Math.max(dot(n, norm(mad(o, n, -1))), 0.03);
          return (
            mix(m, (1 - Math.exp(-m * 3)) / (1 - Math.exp(-3)), C.lift) *
            mix(1, ss(0, 0.9, m0) * 1.15, C.dusk ?? 0) *
            mix(1, Math.sqrt(mu), C.edge ?? 0)
          );
        })
        .sort((a, b) => a - b);
      const p = v[Math.floor(v.length * 0.85)];
      meter = clamp(C.meter / Math.max(p, 0.05), 0.25, 6);
    }
    set('deck', [C.contrast, C.detail, C.saturation, C.filter]);
    put('tint', C.tint, C.warm);
    //
    let RL = L;
    const beta = dot(ax, L);
    const unlit = R.unlit ?? (beta < 0 ? 1 : 0),
      mu0 = R.mu0 ?? clamp(Math.abs(beta), 0.2, 0.6);
    if (R.light) RL = G.view(R.light);
    if (R.eclipse) {
      const d = G.ray(...R.eclipse),
        q = mad(o, d, -dot(o, ax) / dot(d, ax)),
        r = len(q),
        qd = mul(q, 1 / r);
      let side = norm(cross(ax, qd));
      if (dot(side, L) < 0 !== !!R.flip) side = mul(side, -1);
      RL = norm(mad(mul(qd, -Math.sqrt(Math.max(0, 1 - 1 / (r * r)))), side, 1 / r));
    }
    const own = [];
    const rt = tex1D(device, ringTable(prof, R, mu0, unlit));
    own.push(rt);
    put('rax', ax, G.r0);
    set('rpar', [G.r1, R.gain ?? 0, R.shade ?? 0, R.opacity ?? 1]);
    put('rl', RL, R.planetShadow ?? 1);
    put('rf', R.toward ? G.ray(...R.toward) : L, R.fall ?? 0);
    set('rf2', [(R.fallW ?? 0.5) * (R.fallFit ? lens : 1), G.front ?? 1, R.forward ?? 0.3, R.floor ?? 0.3]);
    //
    const st = tex1D(device, [shadowTable(prof, S || {})]);
    own.push(st);
    if (S) {
      if (S.true) {
        let sl = L;
        if (S.beta != null) sl = norm(mad(mul(perp(L, ax), Math.cos(S.beta * D2R)), ax, Math.sin(S.beta * D2R)));
        put('sl', sl, 1);
        set('spar', [1, S.k ?? 1, 0, S.fill ?? 0.1]);
      } else {
        let n = (S.at && G.hit(...S.at)) || G.anchor;
        const zk = S.fit
          ? clamp(G.B.ty / 0.45, 0.3, 1.5)
          : S.fitView
            ? clamp((len(mad(o, n, -1)) * G.B.ty) / 0.45, 0.1, 6)
            : 1; //
        if (S.shift) n = norm(rot(n, norm(cross(n, by)), S.shift * zk));
        let sax = S.axis ? G.axisOf(S.axis) : by;
        if (S.turn) sax = norm(rot(sax, n, S.turn * D2R));
        const la = dot(L, sax),
          na = dot(n, sax),
          lp = mad(L, sax, -la),
          np = mad(n, sax, -na),
          a2 = dot(lp, lp),
          bq = dot(np, lp),
          c2 = dot(np, np) - 2.25;
        const t = (-bq + Math.sqrt(Math.max(bq * bq - a2 * c2, 0))) / Math.max(a2, 1e-4),
          lean = S.lean ?? 0;
        put('sax', sax, na + t * la * lean);
        set('spar', [(S.w ?? 0.012) * zk, S.k ?? 1, lean, S.fill ?? 0.12]);
        put('sl', L, 0);
      }
    }
    put('L', L, 0);
    put('S', perp(cross(L, up), L), 0.2);
    put('T', perp(L, up), 0);
    set('K', [0, 0, K.sunDisk ?? 0, 0]);
    if (!RISE && K.sunDisk) put('L', G.L0, 1);
    set('z', [ls, (C.deep ?? 0) * (C.deepFit ? lens : 1), C.deepFloor ?? 0.3, C.sharpen ?? 0]);
    set('w', [R.clear ? (R.clearK ?? 0.85) : 0, C.hue ?? 1, C.fine ?? 1, 0]);
    set('u4', [RISE?.halo ?? 0, C.cool ?? 0, 0, 0]);
    const zk2 = RISE ? (RISE.zoom ?? clamp(lens, 0.4, 1.6) * (RISE.scale ?? 1)) : 1;
    set('v', [C.dusk ?? 0, C.edge ?? 0, zk2, RISE ? clamp(1 / D / 0.87, 0.15, 1.2) : 1]);
    set('g', [0, RISE?.glowW ?? 0.004, RISE?.warmth ?? 0, (RISE?.glowReach ?? 0.5) * zk2]);
    set('u3', [R.penumbra ?? 1, R.umbra ?? 0.006, R.filter ?? 1, A.pale ?? 0]);
    set('u2', [R.fine ?? 1, K.starGrid ?? clamp((110 * 0.335) / G.B.ty, 80, 400), R.drift ?? 0.8, C.tone ?? 0]);
    if (R.clear) put('clr', G.ray(R.clear[0], R.clear[1]), (R.clear[2] ?? 10) * D2R);
    const cg = (C.gain ?? 1) * meter;
    set('M', [RISE ? 1 : 0, cg, C.twilight, K.knee ?? 5]);
    (K.moons || [])
      .slice(0, 2)
      .forEach(([x, y, ang, dist = 3], k) => put('m' + k, mad(o, G.ray(x, y), dist), ang * dist));
    set('x', [A.nightRim, C.soft, C.detailScale, A.warm ?? 0]);
    set('y', [C.ringshine, C.shift ?? 0, 1.5, RISE?.far ?? 0.025]);
    const ub = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    own.push(ub);
    const views = [
      { buffer: ub },
      lin,
      aniso,
      tex.createView(),
      rt.createView({ dimension: '2d-array' }),
      st.createView(),
    ];
    return (shots[i] = {
      s,
      K,
      G,
      U,
      ub,
      own,
      views,
      cache: new WeakMap(),
      cg,
      zk2,
      gain,
      info: {
        D,
        sc,
        meter,
        beta: Math.asin(beta) / D2R,
        lat: Math.asin(dot(ax, up)) / D2R,
        phase: Math.acos(dot(L, up)) / D2R,
        r: [G.r0, G.r1],
      },
    });
  }
  film.shots.forEach((s, i) => {
    try {
      setup(i);
    } catch (e) {
      //
      console.warn('sky kit: staging of ' + s.id + ' failed, using defaults', e);
      try {
        setup(i, null, true);
      } catch (e2) {
        shots[i] = null;
        console.warn('sky kit:', e2);
      }
    }
  });
  function animate(q, f) {
    const { s, K, G, U } = q,
      t = clamp(f.t != null ? f.t - s.start : (f.local ?? 0), 0, s.duration),
      u = t / s.duration;
    const put = (k, v, w = 0) => {
      U.set(v, AT[k]);
      U[AT[k] + 3] = w;
    };
    const R = K.rise;
    if (K.hold !== false && Array.isArray(s.exposureKeys))
      U[AT.sun + 3] =
        (q.gain * clamp(1.1 / (film.sunAt(s.start + Math.min(t, s.duration - 1e-3)).exposure || 1.1), 0.25, 4)) /
        clamp(1.1 / (s.exposure || 1.1), 0.25, 4);
    if (K.ramp) {
      const w = mix(K.ramp[0], K.ramp[1], u);
      U[AT.M + 1] = q.cg * w;
      U[AT.air] = K.air.limb * w;
    }
    if (!R) return;
    const { up, dip, tb } = G,
      dur = s.duration;
    let L = norm(f.sunDir || G.sunAt(t));
    const z = q.zk2;
    //
    if (G.riseAt) L = G.riseAt;
    if (G.riseAt || len(mad(G.sunAt(dur), G.sunAt(0), -1)) < 0.004)
      L = norm(rot(L, norm(cross(L, up)), (t - tb) * (R.rate ?? 0.4) * z * D2R));
    let el = Math.asin(clamp(dot(L, up), -1, 1)) + dip;
    if (R.climb && el > 0) {
      //
      const c = R.climb * D2R * z,
        e2 = c * (1 - Math.exp(-el / c));
      L = norm(rot(L, norm(cross(L, up)), e2 - el));
      el = e2;
    }
    const pre = ss(tb - (R.lead ?? 2.2), tb, t),
      post = clamp((t - tb) / Math.max(dur - tb, 0.1));
    const brk = ss(-0.004 * z, 0.004 * z, el),
      burst = Math.exp(-Math.max(t - tb - 0.2, 0) / 1.1) * ss(tb - 0.1, tb + 0.2, t);
    const grow = 1 - (1 - clamp(post * 1.05 + pre * 0.12)) ** 1.6;
    let lift = R.lift * (0.25 + 0.75 * grow);
    if (R.band) {
      //
      const h = R.band * G.B.ty * (0.35 + 0.65 * grow),
        b = G.D * Math.sin(Math.max(Math.asin(1 / G.D) - h, 0));
      lift = 0.12 + Math.acos(clamp(b)) * 0.9;
    }
    const le = -dip - 0.12 + lift,
      hz = perp(L, up);
    put('L', L, el);
    put('sun', norm(mad(mul(hz, Math.cos(le)), up, Math.sin(le))), U[AT.sun + 3]);
    U[AT.M + 1] = R.deck * (0.12 + 0.88 * grow);
    const rp = R.ringPre ?? 0.56;
    U[AT.rpar + 1] = (K.rings?.gain ?? 0) * (rp + (1 - rp) * (0.3 * pre + 0.7 * ss(tb - 0.3, tb + 1.8, t)));
    if (!K.rings?.toward) U.set(L, AT.rf);
    const l0 = R.limb0 ?? 0.3;
    put('T', hz, R.limb * (l0 + (0.9 - l0) * pre * pre + 0.3 * brk + 0.3 * burst));
    put('S', norm(cross(L, up)), R.reach * z * (0.45 + 0.55 * (0.5 * pre + 0.5 * ss(0, 0.8, post))));
    if (R.glow)
      U[AT.g] =
        R.glow *
        ((R.glow0 ?? 0.6) + (1 - (R.glow0 ?? 0.6)) * (0.6 * pre + 0.4 * ss(0, 0.3, post))) *
        (1 - 0.25 * ss(0.2, 0.9, post));
    U.set([brk, u, R.sun ?? 1, (R.flare ?? 0.6) * (0.9 + 0.6 * burst)], AT.K);
  }
  function render(f) {
    const i = f.shotIndex ?? film.shotIndexAt(f.t),
      q = shots[i];
    if (!q || !f.depth?.texture || !f.camera?.forward) return false;
    const { U } = q,
      c = f.camera,
      w = f.width,
      h = f.height,
      ty = Math.tan((c.fovY * D2R) / 2);
    U.set(c.right, 0);
    U[3] = (ty * w) / h;
    U.set(c.up, 4);
    U[7] = ty;
    U.set(c.forward, 8);
    U[11] = (2 * ty) / h;
    U[12] = w;
    U[13] = h;
    U[14] = f.jitter ? (f.jitter[0] * 2) / w : 0;
    U[15] = f.jitter ? (-f.jitter[1] * 2) / h : 0;
    animate(q, f);
    device.queue.writeBuffer(q.ub, 0, U);
    let g = q.cache.get(f.depth.texture);
    if (!g) {
      g = device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [...q.views, f.depth.texture.createView({ aspect: 'depth-only' })].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
      q.cache.set(f.depth.texture, g);
    }
    const enc = f.encoder || device.createCommandEncoder();
    const rp = enc.beginRenderPass({
      label: 'sky',
      colorAttachments: [{ view: f.targetView || f.target.createView(), loadOp: 'load', storeOp: 'store' }],
    });
    rp.setPipeline(pipe);
    rp.setBindGroup(0, g);
    rp.draw(3);
    rp.end();
    if (!f.encoder) device.queue.submit([enc.finish()]);
    return true;
  }
  /*                                                                      */
  function glare(i) {
    const q = shots[i];
    if (!q) return 1;
    const { K, G } = q;
    if (K.glare != null) return +K.glare;
    if (K.rise) return G.riseAt && dot(G.riseAt, G.L0) < Math.cos(0.03 * q.zk2) ? 0 : 1;
    return dot(G.L0, G.up) < -Math.cos(Math.asin(1 / G.D)) ? 0 : 1; //
  }
  return {
    render,
    setup,
    shots,
    glare,
    has: (i) => !!shots[i],
    /*                                                                               */
    info: (i) => {
      const q = shots[i];
      return (
        q && {
          center: mul(q.G.up, -1),
          radius: Math.asin(1 / q.G.D) / D2R,
          light: q.G.L,
          ringAxis: q.G.ax,
          rise: q.G.riseAt,
          breakAt: q.K.rise ? q.G.tb : null,
        }
      );
    },
    dispose() {
      shots.forEach((q) => q?.own.forEach((x) => x.destroy()));
    },
  };
}
