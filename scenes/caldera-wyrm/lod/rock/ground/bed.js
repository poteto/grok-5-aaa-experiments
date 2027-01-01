import { LOD_WGSL } from '../../shared.js';
import OPT from './opt.js';

const f = (x) => (+x).toFixed(7);
export const BEDLOOK = {
  bump: 1.0,
  keep: 1.0,
  cav: 1.2,
  shadow: 0.75,
  tone: 0.8,
  gain: 1.0,
  sunGain: 1.0,
  errK: 0.8,
  shotK: { 4: 1.3, 5: 1.2, 6: 1.6, 7: 1.3 },
  ...(OPT.look || {}),
};

export const bedCommon = (M) => /* wgsl */ `
@in tex rg_a; @in tex rg_b;
struct rg_U { r: vec4f, o: vec4f, t: vec4f, g: vec4f };
@in uniform rg_u: rg_U; //
const rg_O = vec2f(${f(M.x0)}, ${f(M.z0)});
const rg_S = vec2f(${f(M.w)}, ${f(M.h)});
const rg_C = ${f(1 / M.tpm)};
fn rg_uv(p: vec2f) -> vec2f { return ((p - rg_O) / rg_C + 0.5) / rg_S; }
`;

export const bedVertex = () => /* wgsl */ `
fn rg_snapAt(ij: vec2i) -> vec2f {
  let c = clamp(ij, vec2i(0), vec2i(320)); return unpack2x16float(w_snapT[c.y * 321 + c.x]);
}

fn rg_vert(p0: vec2f, P: vec4f) -> vec3f {
  if (P.w > -1.5) { let c = w_snap(p0); return vec3f(p0 + c, 0.0); }
  let lv = i32(-P.w - 2.0 + 0.5); let q = P.z;
  let o = w_BC - w_BS * 0.5;
  var p = p0;
  let y0 = w_bedAt(p).x;
  let d = distance(vec3f(p.x, y0, p.y), rg_u.o.xyz);
  if (lv < 3) {
    let end = rg_u.r[lv]; let mk = sat((d - end * 0.72) / (end * 0.26));
    let gi = round((p - o) / q); let odd = fract(gi * 0.5) * 2.0; p -= odd * q * mk;
  }
  let g = (p - o) / w_BQ; let i0 = vec2i(floor(g + 0.001)); let fr = clamp(g - vec2f(i0), vec2f(0), vec2f(1));
  var s = rg_snapAt(i0);
  if (fr.x + fr.y > 0.001) {
    s = mix(mix(s, rg_snapAt(i0 + vec2i(1, 0)), fr.x), mix(rg_snapAt(i0 + vec2i(0, 1)), rg_snapAt(i0 + vec2i(1, 1)), fr.x), fr.y);
  }
  let t = vec2i(round((p - rg_O) / rg_C));
  var h = 0.0;
  if (all(t >= vec2i(0)) && all(t < vec2i(rg_S))) { h = textureLoad(rg_a, t, 0).x; }

  h *= 1.0 - sat((d - rg_u.r.z * 1.5) / (rg_u.r.z * 1.0));
  return vec3f(p + s, h);
}
`;

export function bedLook(code, M) {
  const L = BEDLOOK;
  const a = 'fn b_bed(s: SurfacePoint) -> Material {',
    b = 'T.g *= 1.0 - 0.75 * K.w; T.sh = mix(T.sh, 1.0, K.w);',
    c = 'return b_finish(s, T, col, s.occ * 1.0 * (1.0 - 0.3 * K.y), 0.92, sun);';
  if (!code.includes(a) || !code.includes(b) || !code.includes(c)) return code;
  const pre =
    LOD_WGSL.replace(/lodColor/g, 'rg_lodColor').replace(/lodPx/g, 'rg_lodPx') +
    /* wgsl */ `
struct rg_R { g: vec2f, ao: f32, sun: f32, tone: f32, w: f32, h: f32, steep: f32 };
fn rg_relief(s: SurfacePoint, K: vec4f) -> rg_R {
  var r = rg_R(vec2f(0), 1.0, 1.0, 0.0, 0.0, 0.0, 0.0);
  if (rg_u.r.w < 0.5) { return r; }
  let uv = rg_uv(s.p.xz);
  if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { return r; }
  let lod = clamp(log2(max(s.fp, 1e-4) / rg_C) + rg_u.o.w, 0.0, 5.0);
  let A = textureSampleLevel(rg_a, sLin, uv, lod); let B = textureSampleLevel(rg_b, sLin, uv, lod);
  let w = B.z * (1.0 - 0.7 * sat(K.w * smoothstep(0.3, 0.7, K.y)));
  r.w = w; r.h = A.x; r.g = A.yz * w * rg_u.t.x; r.steep = smoothstep(0.25, 0.7, length(A.yz)) * w;
  r.ao = mix(1.0, clamp(1.0 + (A.w / ${f(M.ao)} - 1.0) * rg_u.t.z, 0.35, 1.5), w);
  r.sun = mix(1.0, mix(1.0, B.x, rg_u.t.w) / mix(1.0, ${f(M.sun)}, rg_u.t.w * 0.8) * rg_u.g.z, w);
  r.tone = (B.y - 0.5) * w * rg_u.g.x;
  return r;
}
`;
  return code
    .replace(a, pre + a)
    .replace('let K = m_contact(s);', 'let K = m_contact(s); let R = rg_relief(s, K);')
    .replace(
      'let A = sc_mat(M_CLINKER, 1, 0, 0.0, 0.4);',
      'let A = sc_mat(M_CLINKER, 1, 0, 0.0, 0.4 * (1.0 - R.steep));',
    )
    .replace(
      b,
      `T.g *= mix(1.0, rg_u.t.y, R.w); T.sh = mix(T.sh, 1.0, 0.3 * R.w);
  //
  if (R.steep > 0.01) { let sd = m_pick(-R.g, 0.0); let Q = b_tap(B_CLINK, sd.a, 2.6, vec2f(0.31, 0.11), 1.3); let Q2 = b_tap(B_FACE, sd.a, 1.8, vec2f(0.41, 0.83), 0.8);
    T.g = mix(T.g, Q.g + Q2.g, R.steep); T.h = mix(T.h, Q.h + Q2.h * 0.5, R.steep); T.t = mix(T.t, Q.t * mix(1.0, Q2.t, 0.6), R.steep); T.sh = mix(T.sh, clamp(0.85 + Q.h * 0.8, 0.5, 1.0), R.steep); } \n  ${b}`,
    )
    .replace(
      c,
      `col *= mix(1.0, rg_u.g.y, R.w) * (1.0 + R.tone);
  var rgM = b_finish(s, T, col, s.occ * 1.0 * (1.0 - 0.3 * K.y), 0.92, sun);
  {
    var nn = normalize(rgM.n - vec3f(R.g.x, 0.0, R.g.y) * inverseSqrt(1.0 + dot(R.g, R.g) * 0.15)); let nv = dot(nn, s.v);
    if (nv < 0.05) { nn = normalize(nn + s.v * (0.05 - nv)); } rgM.n = nn;
  }
  rgM.occ *= R.ao; rgM.sunOcc *= R.sun;
  if (rg_u.g.w > 0.5 && rg_u.r.w > 0.5) {
    let d = distance(s.p, rg_u.o.xyz);
    let lv = select(select(select(3.0, 2.0, d < rg_u.r.z), 1.0, d < rg_u.r.y), 0.0, d < rg_u.r.x);
    rgM.albedo = vec3f(0); rgM.emission = rg_lodColor(lv) * (0.6 + 0.4 * sat(dot(rgM.n, SUN) + 0.5)); }
  return rgM;`,
    );
}

function f16(src) {
  if (typeof Float16Array !== 'undefined') return new Uint16Array(Float16Array.from(src).buffer);
  const out = new Uint16Array(src.length),
    a = new Float32Array(1),
    u = new Uint32Array(a.buffer);
  for (let i = 0; i < src.length; i++) {
    a[0] = src[i];
    const x = u[0],
      s = (x >>> 23) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112,
      m = x & 0x7fffff;
    out[i] = e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | (m >>> 13);
  }
  return out;
}

export function buildReliefArrays(data) {
  const M = data.meta,
    F = data.fields,
    W = M.w,
    H = M.h,
    N = W * H,
    C = 1 / M.tpm;
  const h = F.h,
    A = new Float32Array(N * 4),
    B = new Uint8Array(N * 4);
  const up = (arr, i, j, k) => {
    const w = W >> k,
      hh = H >> k,
      x = Math.min(w - 1.001, Math.max(0, (i + 0.5) / (1 << k) - 0.5)),
      y = Math.min(hh - 1.001, Math.max(0, (j + 0.5) / (1 << k) - 0.5)),
      a = x | 0,
      b = y | 0,
      u = x - a,
      v = y - b,
      o = b * w + a;
    return (arr[o] * (1 - u) + arr[o + 1] * u) * (1 - v) + (arr[o + w] * (1 - u) + arr[o + w + 1] * u) * v;
  };
  const half = (n) => (F[n].length === N ? 0 : 1);
  const ka = half('ao'),
    ks = half('sun'),
    kt = half('tone'),
    km = half('mask');
  const get = (arr, k, i, j) => (k ? up(arr, i, j, k) : arr[j * W + i]);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i,
        o = k * 4,
        m = get(F.mask, km, i, j);
      if (m <= 0.001) {
        A[o + 3] = M.ao;
        B[o] = 255;
        B[o + 1] = 128;
        continue;
      }
      const l = h[i > 0 ? k - 1 : k],
        r = h[i < W - 1 ? k + 1 : k],
        u = h[j > 0 ? k - W : k],
        d = h[j < H - 1 ? k + W : k];
      A[o] = h[k];
      A[o + 1] = (r - l) / (2 * C);
      A[o + 2] = (d - u) / (2 * C);
      A[o + 3] = M.ao + (get(F.ao, ka, i, j) - M.ao) * m;
      B[o] = Math.round(255 * get(F.sun, ks, i, j));
      B[o + 1] = Math.round(255 * Math.min(1, Math.max(0, get(F.tone, kt, i, j))));
      B[o + 2] = Math.round(255 * m);
      B[o + 3] = 255;
    }
  return { a16: f16(A), B };
}

export function makeRelief(E, D, bed, data) {
  const { g, device } = E,
    M = data.meta,
    F = data.fields,
    W = M.w,
    H = M.h,
    N = W * H,
    C = 1 / M.tpm,
    t0 = performance.now();
  let h = F.h;
  const { a16, B } = data._relief || buildReliefArrays(data);
  const ta = g.tex(W, H, 'rgba16float', { mips: 6 }),
    tb = g.tex(W, H, 'rgba8unorm', { mips: 6 });
  device.queue.writeTexture({ texture: ta.t }, a16, { bytesPerRow: W * 8 }, [W, H]);
  device.queue.writeTexture({ texture: tb.t }, B, { bytesPerRow: W * 4 }, [W, H]);
  g.mips(ta);
  g.mips(tb);
  const ubo = g.ubo(64),
    U = new Float32Array(16);
  Object.assign(g.named, { rg_a: ta, rg_b: tb, rg_u: ubo });
  Object.assign(bed.bind, { rg_a: ta, rg_b: tb, rg_u: ubo });
  bed.consts += bedCommon(M) + bedVertex();
  const G = D.gB,
    ox = G.cx - G.size / 2,
    oz = G.cz - G.size / 2,
    orig = bed.tiles.slice();
  const cover = (x, z, s) => {
    const n = Math.max(2, Math.ceil(s / 0.125));
    for (let j = -1; j <= n + 1; j++)
      for (let i = -1; i <= n + 1; i++) if (D.gL.at(x + (i / n) * s, z + (j / n) * s) > 0.015) return true;
    return false;
  };
  const relief = (x, z, s) => {
    const i0 = Math.max(0, Math.floor((x - M.x0) / C)),
      j0 = Math.max(0, Math.floor((z - M.z0) / C)),
      i1 = Math.min(W - 1, Math.ceil((x + s - M.x0) / C)),
      j1 = Math.min(H - 1, Math.ceil((z + s - M.z0) / C));
    for (let j = j0; j <= j1; j += 2) for (let i = i0; i <= i1; i += 2) if (Math.abs(h[j * W + i]) > 0.002) return true;
    return false;
  };
  let src = 0;
  const node = (x, z, lv) => {
    const s = 32 * C * (1 << lv);
    if (lv < 3 && !cover(x, z, s)) return null;
    let lo = 1e9,
      hi = -1e9;
    for (let j = 0; j <= 4; j++)
      for (let i = 0; i <= 4; i++) {
        const y = G.at(x + (i / 4) * s, z + (j / 4) * s);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    const n = { x, z, s, lv, lo: lo - 0.5, hi: hi + 0.8, t: [x, z, C * (1 << lv), -2 - lv], kids: null };
    if (lv > 0) {
      n.kids = [];
      for (let k = 0; k < 4; k++) {
        const c = node(x + ((k & 1) * s) / 2, z + ((k >> 1) * s) / 2, lv - 1);
        if (c) n.kids.push(c);
      }
    } else if (relief(x, z, s)) src += 2048;
    return n;
  };
  const roots = orig.map((t) => node(t[0], t[1], 3));
  h = null;
  const look = { ...BEDLOOK },
    range = [0, 0, 0],
    st = {
      sourceTris: src,
      tris: 0,
      levels: [0, 0, 0, 0],
      clusters: 0,
      memMB: (N * 12 * 1.34) / 1048576,
      loadMs: 0,
      active: false,
    };
  const tiles = bed.tiles;
  const api = {
    stats: st,
    look,
    meta: M,
    update(fr, tau, k, on, dbg, shot = 5) {
      tiles.length = 0;
      st.levels.fill(0);
      st.tris = 0;
      st.clusters = 0;
      st.active = on;
      if (!on) {
        for (const t of orig) tiles.push(t);
        U[3] = 0;
        device.queue.writeBuffer(ubo, 0, U);
        return;
      }
      const cam = fr.cam,
        e = cam.eye;
      let prev = 0;
      for (let l = 0; l < 3; l++) {
        const s = 32 * C * (2 << l);
        range[l] = prev = Math.max(
          (M.err[l + 1] * look.errK * (look.shotK?.[shot] ?? 1) * k) / tau,
          prev / 0.72 + s * 1.5 + 1,
        );
      }
      U.set([
        range[0],
        range[1],
        range[2],
        1,
        e[0],
        e[1],
        e[2],
        look.bias ?? 0,
        look.bump,
        look.keep,
        look.cav,
        look.shadow,
        look.tone,
        look.gain,
        look.sunGain,
        dbg,
      ]);
      device.queue.writeBuffer(ubo, 0, U);
      const tx = Math.hypot(...cam.r),
        ty = Math.hypot(...cam.u),
        cr = cam.r.map((v) => v / tx),
        cu = cam.u.map((v) => v / ty),
        sx = Math.hypot(1, tx),
        sy = Math.hypot(1, ty);
      const visit = (n) => {
        const cx = n.x + n.s / 2 - e[0],
          cy = (n.lo + n.hi) / 2 - e[1],
          cz = n.z + n.s / 2 - e[2],
          R = Math.hypot(n.s * 0.71, (n.hi - n.lo) / 2) + 0.5;
        const zc = cx * cam.f[0] + cy * cam.f[1] + cz * cam.f[2];
        if (
          zc < -R ||
          Math.abs(cx * cr[0] + cy * cr[1] + cz * cr[2]) - zc * tx > R * sx ||
          Math.abs(cx * cu[0] + cy * cu[1] + cz * cu[2]) - zc * ty > R * sy
        )
          return;
        if (n.kids) {
          const dx = Math.max(n.x - e[0], 0, e[0] - n.x - n.s),
            dz = Math.max(n.z - e[2], 0, e[2] - n.z - n.s),
            dy = Math.max(n.lo - e[1], 0, e[1] - n.hi);
          if (Math.hypot(dx, dy, dz) < range[n.lv - 1]) {
            for (const c of n.kids) visit(c);
            return;
          }
        }
        tiles.push(n.t);
        st.levels[n.lv] += 2048;
        st.tris += 2048;
        st.clusters++;
      };
      for (const r of roots) visit(r);
    },
    dispose() {
      ta.destroy();
      tb.destroy();
      ubo.destroy();
    },
  };
  st.loadMs = performance.now() - t0;
  return api;
}
