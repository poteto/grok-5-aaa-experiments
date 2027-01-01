//
//
//
//
//
import { rand, sat } from './range/rutil.js';
import { noiseTile } from './range/grid.js';
import { upload } from './range/gpu.js';

const N = 512,
  M = N - 1,
  NN = N * N,
  SLOPE = 2.0,
  HOR = 3.0;
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const at = (i, j) => (j & M) * N + (i & M);

function wblur(a, r) {
  const t = new Float32Array(NN),
    o = new Float32Array(NN),
    w = 1 / (2 * r + 1),
    acc = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    let s = 0;
    const q = j * N;
    for (let k = -r; k <= r; k++) s += a[q + (k & M)];
    for (let i = 0; i < N; i++) {
      t[q + i] = s * w;
      s += a[q + ((i + r + 1) & M)] - a[q + ((i - r) & M)];
    }
  }
  for (let k = -r; k <= r; k++) for (let i = 0; i < N; i++) acc[i] += t[(k & M) * N + i];
  for (let j = 0; j < N; j++) {
    const p = ((j + r + 1) & M) * N,
      q = ((j - r) & M) * N;
    for (let i = 0; i < N; i++) {
      o[j * N + i] = acc[i] * w;
      acc[i] += t[p + i] - t[q + i];
    }
  }
  return o;
}

export function graniteTile(seed = 77) {
  const R = rand(seed),
    H = new Float32Array(NN),
    T = new Float32Array(NN),
    G = new Float32Array(NN),
    F = new Float32Array(NN);
  const n1 = noiseTile(seed + 1, N, 4, 4, 0.55).a,
    n2 = noiseTile(seed + 2, N, 16, 5, 0.6).a,
    n3 = noiseTile(seed + 3, N, 64, 3, 0.6).a;
  const st = noiseTile(seed + 4, N, 32, 4, 0.55, 8).a,
    st2 = noiseTile(seed + 5, N, 8, 3, 0.5, 4).a;
  const J0 = 1.42,
    J1 = 0.35; //
  //
  //
  const joint = (cx, cy, an, len, w, h, o = {}) => {
    const ux = Math.cos(an),
      uy = Math.sin(an),
      sg = R() < 0.5 ? 1 : -1,
      nx = -uy * sg,
      ny = ux * sg;
    const back = o.back ?? 0.35,
      cleft = o.cleft ?? 0,
      tone = o.tone ?? 0,
      fresh = o.fresh ?? 0,
      lip = o.lip ?? 1.2;
    const t0 = 0.1 + 0.3 * R(),
      t1 = 0.1 + 0.3 * R(),
      bow = (o.bow ?? 0.04) * len * (R() - 0.5) * 2;
    //
    const L = Math.ceil(len) + 2,
      jog = new Float32Array(L);
    let a = 0,
      v = 0,
      sl = 0,
      next = 0;
    for (; a < L; a++) {
      if (a >= next) {
        next = a + 6 + R() * len * 0.3;
        sl = (R() - 0.5) * 0.15;
        if (R() < 0.3) v += (R() - 0.5) * Math.min(6, len * 0.06);
      }
      v = v * 0.995 + sl;
      jog[a] = v;
    }
    const wb = w * back,
      ext = Math.max(w, wb) + Math.abs(bow) + 12;
    const rx = Math.ceil((Math.abs(ux) * len) / 2 + Math.abs(nx) * ext),
      ry = Math.ceil((Math.abs(uy) * len) / 2 + Math.abs(ny) * ext);
    const ox = Math.round(cx),
      oy = Math.round(cy);
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++) {
        const s = (x * ux + y * uy) / len + 0.5;
        if (s <= 0 || s >= 1) continue;
        let d = x * nx + y * ny - jog[(s * len) | 0] - bow * 4 * s * (1 - s);
        if (d > w || d < -wb - 6) continue;
        const k = at(ox + x, oy + y);
        d += n3[k] * 0.4 + n2[k] * 0.6;
        const e = Math.min(1, s / t0, (1 - s) / t1),
          env = e * e * (3 - 2 * e);
        let z;
        if (d >= 0) {
          const q = 1 - d / w;
          z = h * q * Math.min(1, d / lip);
          if (d < w) {
            T[k] += tone * env * Math.min(1, q * 2);
            if (fresh) F[k] = Math.max(F[k], fresh * env * Math.min(1, q * 1.5));
          }
        } else {
          const q = Math.max(0, 1 + d / wb);
          z = -h * 0.5 * q * q * Math.min(1, -d / lip);
        }
        H[k] += z * env;
        if (cleft) {
          const c = Math.max(0, 1 - Math.abs(d + 1) / (1.5 + cleft * 3)) * env;
          H[k] -= c * cleft * 6;
          if (c * cleft > G[k]) G[k] = c * cleft;
        }
      }
  };
  //
  const faces = (P, Q, amp, tilt, tone, wgt) => {
    const sx = N / P,
      sy = N / Q,
      C = P * Q,
      px = [],
      py = [],
      ph = [],
      pa = [],
      pb = [],
      pt = [],
      pf = [];
    for (let c = 0; c < C; c++) {
      px.push(((c % P) + 0.1 + 0.8 * R()) * sx);
      py.push((((c / P) | 0) + 0.1 + 0.8 * R()) * sy);
      ph.push((R() - 0.5) * amp);
      pa.push((R() - 0.5) * tilt);
      pb.push((R() - 0.5) * tilt * 0.6);
      pt.push((R() - 0.5) * tone);
      pf.push(R() < 0.1 ? 1 : 0);
    }
    const asp = sy / sx;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          x = i + n3[k] * 0.5,
          y = j + n3[(k + 99991) & (NN - 1)] * 0.5;
        const ci = Math.floor(x / sx),
          cj = Math.floor(y / sy);
        let best = 1e9,
          bc = 0,
          bx = 0,
          by = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const u = ci + a,
              v = cj + b,
              c = (((v % Q) + Q) % Q) * P + (((u % P) + P) % P);
            const dx = x - (px[c] + (u - (((u % P) + P) % P)) * sx),
              dy = y - (py[c] + (v - (((v % Q) + Q) % Q)) * sy);
            //
            const ex = dx - 0.2 * dy,
              ey = (dy + 0.3 * dx) / asp,
              d = ex * ex + ey * ey;
            if (d < best) {
              best = d;
              bc = c;
              bx = dx;
              by = dy;
            }
          }
        const w = wgt ? wgt(k) : 1;
        H[k] += (ph[bc] + pa[bc] * bx + pb[bc] * by) * w;
        T[k] += pt[bc] * w;
        if (pf[bc] && !wgt) F[k] = 0.8;
      }
  };
  faces(8, 4, 18, 0.5, 0.5);
  faces(16, 8, 6, 0.35, 0.25, (k) => 0.3 + 0.7 * sat(0.6 - 0.7 * n1[(k + 50021) & (NN - 1)]));
  faces(32, 16, 3.0, 0.45, 0.2, (k) => 0.15 + 0.85 * sat(0.3 + 0.8 * n1[k]));
  const pick = () => {
    for (let i = 0; i < 8; i++) {
      const x = R() * N,
        y = R() * N;
      if (R() < sat(0.55 + 0.5 * n1[at(x | 0, y | 0)])) return [x, y];
    }
    return [R() * N, R() * N];
  };
  const dir = () => (R() < 0.75 ? J0 : J1) + (R() - 0.5) * 0.25;
  for (let i = 0; i < 7; i++) {
    const len = 120 + 160 * R();
    joint(R() * N, R() * N, J0 + (R() - 0.5) * 0.3, len, 50 + 50 * R(), 6 + 6 * R(), {
      cleft: R() < 0.6 ? 0.5 + 0.5 * R() : 0.1,
      tone: (R() - 0.5) * 0.3,
      lip: 2.5,
    });
  }
  for (let i = 0; i < 24; i++) {
    const [x, y] = pick(),
      len = 40 + 70 * R();
    joint(x, y, dir(), len, 20 + 25 * R(), 2.5 + 3 * R(), {
      cleft: R() < 0.3 ? 0.4 : 0.05,
      tone: (R() - 0.5) * 0.2,
      lip: 1.5,
    });
  }
  for (let i = 0; i < 300; i++) {
    const [x, y] = pick(),
      len = 6 + 14 * R();
    joint(x, y, dir() + (R() - 0.5) * 0.6, len, 3 + 5 * R(), 0.6 + 1.0 * R(), { lip: 0.8, bow: 0 });
  }
  for (let k = 0; k < NN; k++) H[k] += n1[k] * 4 + n2[k] * 0.4 + n3[k] * 0.2;
  const b1 = wblur(wblur(H, 14), 14),
    b2 = wblur(H, 3);
  //
  const S = new Float32Array(NN);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let q = 2 * N - 1; q >= 0; q--) {
      const j = q & M,
        k = j * N + i,
        up = at(i, j + 3);
      const src = sat((H[up] - H[k] - 1.5) / 6 + G[k] * 0.5) * sat(st[k] * 0.7 + 0.2);
      s = Math.max(s * 0.99, src);
      if (q < N) S[k] = s;
    }
  }
  const S2 = wblur(S, 1),
    Tb = wblur(T, 1);
  const A = new Uint8Array(NN * 4),
    B = new Uint8Array(NN * 4),
    C = new Uint8Array(NN * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        q = k * 4;
      const gx = (H[at(i + 1, j)] - H[at(i - 1, j)]) / 2,
        gy = (H[at(i, j + 1)] - H[at(i, j - 1)]) / 2;
      const rel = (H[k] - b1[k]) / 10 + (H[k] - b2[k]) / 3;
      A[q] = e8(0.5 + gx / (2 * SLOPE));
      A[q + 1] = e8(0.5 + gy / (2 * SLOPE));
      A[q + 2] = e8(0.5 + 0.3 * rel);
      const streak = sat(Math.max(S2[k] * 1.4, sat((st[k] + 0.8 * st2[k] - 1.0) * 0.7)));
      A[q + 3] = e8(0.5 + 0.3 * Tb[k] + 0.05 * n2[k] + 0.05 * n3[k] + 0.2 * F[k] - 0.18 * streak * (1 - 0.6 * F[k]));
      C[q] = e8(streak);
      C[q + 1] = e8(0.5 + 0.22 * n1[k] + 0.1 * n2[k]);
      C[q + 2] = e8(G[k]);
      C[q + 3] = e8(F[k]);
    }
  //
  const D = new Uint8Array(NN * 4),
    steps = [1, 2, 3, 5, 8, 12, 18, 27];
  for (let c = 0; c < 8; c++) {
    const a = Math.cos((c * Math.PI) / 4),
      b = Math.sin((c * Math.PI) / 4),
      out = c < 4 ? B : D,
      ch = c & 3;
    const ox = steps.map((s) => Math.round(a * s)),
      oy = steps.map((s) => Math.round(b * s)),
      inv = steps.map((s, i) => 1 / Math.max(1, Math.hypot(ox[i], oy[i])));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const h0 = H[j * N + i];
        let mx = 0;
        for (let s = 0; s < 8; s++) {
          const t = (H[((j + oy[s]) & M) * N + ((i + ox[s]) & M)] - h0) * inv[s];
          if (t > mx) mx = t;
        }
        out[(j * N + i) * 4 + ch] = e8(mx / HOR);
      }
  }
  return { A, B, C, D, H, N };
}

const f = (v) => (+v).toFixed(4);
export const GRANITE = {
  big: 300,
  mid: 64,
  fine: 12,
  relief: 1.0,
  shadow: 0.8,
  tone: 1.1,
  gain: 1.1,
  streak: 0.3,
  moss: 0.5,
  crag: 0,
  far: 1.15,
  farSh: 0.8,
};

export function graniteWGSL(K = GRANITE, b = 16) {
  return /*wgsl*/ `
@group(1) @binding(${b}) var grTex: texture_2d_array<f32>;
struct GrF { T: vec3f, V: vec3f, sel: vec4f, lay: i32, rise: f32 };
struct GrS { g: vec3f, rel: f32, tone: f32, sh: f32, c: vec4f };
fn grTap(F: GrF, I: DgRockIn, s: f32, off: vec2f, k: f32) -> GrS {
  let uv = vec2f(dot(I.p, F.T), dot(I.p, F.V)) / s + off;
  let a = vec2f(dot(I.dx, F.T), dot(I.dx, F.V)) / s * 0.7; let b = vec2f(dot(I.dy, F.T), dot(I.dy, F.V)) / s * 0.7;
  let t = textureSampleGrad(grTex, rgRep, uv, 0, a, b) - 0.5;
  var hz = 0.0; if (F.rise < 2.0) { hz = dot(textureSampleGrad(grTex, rgRep, uv, F.lay, a, b), F.sel) * ${f(HOR)}; }
  var o: GrS;
  o.g = (F.T * t.x + F.V * t.y) * ${f(2 * SLOPE)} * k; o.rel = t.z * 3.0; o.tone = t.w * 2.0;
  o.sh = smoothstep(-0.08, 0.15, hz * k - F.rise);
  o.c = textureSampleLevel(grTex, rgRep, uv, 2, max(9.0 + log2(max(min(length(a), length(b)) * 1.6, 1e-6)), 0.0));
  return o;
}
fn rockShade(I: DgRockIn) -> DgRockOut {
  let p = I.p; let L = frame.sunDir.xyz;
  let dist = distance(p, frame.camPos.xyz);
  let farK = smoothstep(250.0, 1400.0, dist);
  // broad variation, from one world-space lookup
  let m = (textureSampleLevel(rgDet, rgRep, (p.xz + p.y * vec2f(0.4, -0.3)) / 420.0, 3, max(log2(I.fw * 1.2), 0.0)).zw - 0.5) * 4.0;
  let m0 = (textureSampleLevel(rgDet, rgRep, (p.xz + p.y * vec2f(-0.5, 0.6) + 400.0) / 1500.0, 3, 0.0).zw - 0.5) * 4.0;
  // one of four fixed bearings and two fixed leans, so the tile keeps its size in metres on every face
  var F: GrF;
  let nb = I.nb; let jit = 0.1 * m.x;
  // bearings sit between the axes near the crossing, where the escarpment turns
  let an = (round((atan2(nb.z, nb.x) - 0.5) / 1.5707963 + jit * 0.5) * 1.5707963) + 0.5; let dn = vec3f(cos(an), 0.0, sin(an));
  F.T = vec3f(dn.z, 0.0, -dn.x);
  let lean = select(0.45, 1.0, nb.y + jit * 0.5 > 0.8);
  F.V = vec3f(0.0, cos(lean), 0.0) - dn * sin(lean);
  let q = (i32(round(atan2(dot(L, F.V), dot(L, F.T)) / 0.7853982)) + 8) % 8;
  F.lay = select(1, 3, q > 3); let ch = q % 4;
  F.sel = vec4f(f32(ch == 0), f32(ch == 1), f32(ch == 2), f32(ch == 3));
  let nl = dot(I.n, L); let rs = max(nl, 0.0) / sqrt(max(1.0 - nl * nl, 0.05));
  F.rise = select(9.0, 0.15 + 1.3 * rs / (1.0 + 0.8 * rs), nl > -0.1);
  // far off, ease the relief where the fixed projection meets the face obliquely and would draw it out into grooves
  let face = abs(dot(I.n, cross(F.T, F.V)));
  let calm = mix(1.0, mix(0.6, 1.0, smoothstep(0.6, 0.9, face)), farK);
  let K = ${f(K.relief)} * mix(1.0, ${f(K.far)}, farK) * calm; let ks = mix(1.0, ${f(K.farSh)}, farK) * calm;
  let A = grTap(F, I, ${f(K.big)}, vec2f(0.13, 0.37), K);
  let brk = mix(0.6, 1.3, smoothstep(0.3, 0.7, A.c.y));
  let B = grTap(F, I, ${f(K.mid)}, vec2f(0.61, 0.17), K * brk);
  var g = A.g + B.g; var rel = (A.rel * mix(0.6, 0.85, farK) + B.rel * 0.6) * calm; var tone = (A.tone + B.tone * 0.8) * mix(1.0, 0.9, farK);
  var sh = (1.0 - (1.0 - A.sh * mix(0.6, 1.0, farK)) * (1.0 - B.sh * 0.9)) * ks;
  var streak = max(A.c.x, B.c.x * 0.8); var gap = max(A.c.z, B.c.z) * mix(1.0, 0.7 * calm, farK); let fresh = max(A.c.w, B.c.w * 0.7);
  // larger crag relief of the range carries the far walls
  if (${K.crag > 0}) {
    var R = rgCragFrame(rgDir(nb), rgDir(I.n), jit * 0.6); R.V *= 1.3;
    let ck = ${f(K.crag)} * mix(0.35, 1.3, farK);
    let Q = rgCrag(R, rgPos(p), rgPos(I.dx) * 0.7, rgPos(I.dy) * 0.7, 1.0 / 420.0, vec2f(0.1, 0.3), ck);
    g += rgDir(Q.g); rel += Q.h * 0.4 * ck; tone += Q.aux * 0.3 * ck; sh = 1.0 - (1.0 - sh) * (1.0 - Q.sh * 0.8);
  }
  let fk = 1.0 - smoothstep(0.06, 0.12, min(length(I.dx), length(I.dy)));
  if (fk > 0.0) {
    let C = grTap(F, I, ${f(K.fine)}, vec2f(0.29, 0.71), K * 0.8 * fk * brk);
    g += C.g; rel += C.rel * 0.4 * fk; tone += C.tone * 0.6 * fk; sh = 1.0 - (1.0 - sh) * (1.0 - C.sh * 0.7 * fk); gap = max(gap, C.c.z * fk);
  }
  let steep = 1.0 - smoothstep(0.6, 0.85, I.n.y);
  streak *= steep;
  var val = ${f(K.gain)} * mix(1.0, 0.88, farK) * (1.0 + ${f(K.tone)} * tone + 0.2 * rel + 0.18 * m.y + 0.2 * m0.x);
  val *= (1.0 - ${f(K.streak)} * streak) * (1.0 - 0.35 * saturate(I.cav)) * (1.0 + 0.2 * saturate(-I.cav)) * (1.0 - 0.4 * gap);
  var c = I.base * max(val, 0.35);
  c *= mix(vec3f(0.97, 1.0, 1.04), vec3f(1.08, 1.0, 0.9), saturate(0.5 + 0.5 * m0.y + 0.4 * m.x + 0.5 * fresh));
  // lichen and moss gather in hollows and on gentler faces
  let moss = ${f(K.moss)} * smoothstep(0.55, 0.85, 0.5 * m.x + 0.5 * I.cav + 1.2 * (I.n.y - 0.5) - 0.25 * rel + (B.c.y - 0.5) * 2.0 + 0.4 * streak) * (1.0 - farK) * (1.0 - smoothstep(300.0, 500.0, p.y));
  c = mix(c, vec3f(0.07, 0.08, 0.04) * (1.0 + 0.3 * rel), 0.8 * moss);
  var o: DgRockOut;
  o.albedo = c; o.n = normalize(I.n - (g - I.n * dot(g, I.n)));
  o.rough = mix(0.9, 0.75, streak);
  o.ao = clamp(1.0 - 0.45 * saturate(-rel) - 0.3 * gap + 0.1 * saturate(rel), 0.4, 1.15);
  o.vis = 1.0 - ${f(K.shadow)} * sh;
  return o;
}`;
}

export function graniteShade(ctx, b = 16) {
  const K = { ...GRANITE };
  for (const k in K) K[k] = ctx.param?.('gr_' + k, K[k]) ?? K[k];
  const t = graniteTile();
  const view = upload(ctx.device, 'granite', N, [t.A, t.B, t.C, t.D], 10);
  return {
    wgsl: graniteWGSL(K, b),
    bindings: [
      {
        binding: b,
        layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        resource: view,
      },
    ],
  };
}
