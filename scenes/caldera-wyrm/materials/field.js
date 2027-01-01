import { PALETTE, RULES } from './palette.js';
import { flowMap, flowMapFinish } from './flowmap.js';
import { lanes, lanesFinish } from './braid.js';
import { takeStateJob } from '../fast/world/start.js';

const has = (L, k) => {
  const a = L[k];
  if (!a) return false;
  for (let i = 0; i < a.length; i += 97) if (a[i] !== 0) return true;
  return false;
};

export async function buildField(G, W, heightMap, macro, lavaWgsl, velScale, extra = [], X = {}) {
  const d = G.d,
    L = W.layers,
    n = W.n,
    N2 = n * n,
    ext = W.extent;
  const z = new Float32Array(N2),
    lay = (k) => L[k] || z;
  const own = {
    snow: has(L, 'snow'),
    sulfur: has(L, 'sulfur'),
    lichen: has(L, 'lichen'),
    grain: has(L, 'grain'),
    strata: has(L, 'strata'),
    shelter: has(L, 'shelter'),
  };
  own.hard = has(L, 'hardness');
  if (own.strata) {
    let ints = 0,
      ds = 0,
      dh = 0;
    for (let k = n; k < N2 - n; k += 211) {
      if (Number.isInteger(L.strata[k])) ints++;
      if (W.h) {
        ds += Math.abs(L.strata[k + 1] - L.strata[k]);
        dh += Math.abs(W.h[k + 1] - W.h[k]);
      }
    }
    const cnt = Math.ceil((N2 - 2 * n) / 211);
    own.strata = ints < cnt * 0.8 && (!W.h || (ds > dh * 0.4 && ds < dh * 3));
  }
  let sulf = own.sulfur ? lay('sulfur') : lay('fracture');
  if (W.fumaroles?.length) {
    sulf = Float32Array.from(sulf);
    for (const f of W.fumaroles) {
      const R = 45 * (0.5 + (f.strength ?? 1));
      const c = ext / n,
        ci = Math.floor((f.position[0] / ext + 0.5) * n),
        cj = Math.floor((f.position[2] / ext + 0.5) * n),
        r = Math.ceil(R / c);
      for (let j = Math.max(0, cj - r); j < Math.min(n, cj + r); j++)
        for (let i = Math.max(0, ci - r); i < Math.min(n, ci + r); i++)
          sulf[j * n + i] = Math.max(
            sulf[j * n + i],
            Math.max(0, 1 - (Math.hypot(i - ci, j - cj) * c) / R) * (f.strength ?? 1),
          );
    }
  }
  const pack = (ks, scale) => {
    const o = new Uint8Array(N2 * 4);
    if (!scale && ks.length === 4) {
      const a0 = ks[0],
        a1 = ks[1],
        a2 = ks[2],
        a3 = ks[3];
      for (let i = 0, q = 0; i < N2; i++, q += 4) {
        let v = Math.round(a0[i] * 255);
        o[q] = v < 0 ? 0 : v > 255 ? 255 : v;
        v = Math.round(a1[i] * 255);
        o[q + 1] = v < 0 ? 0 : v > 255 ? 255 : v;
        v = Math.round(a2[i] * 255);
        o[q + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
        v = Math.round(a3[i] * 255);
        o[q + 3] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      return o;
    }
    ks.forEach((a, k) => {
      const s = scale?.[k];
      if (s) for (let i = 0; i < N2; i++) o[i * 4 + k] = Math.max(0, Math.min(255, Math.round(s(a[i]) * 255)));
      else
        for (let i = 0, q = k; i < N2; i++, q += 4) {
          const v = Math.round(a[i] * 255);
          o[q] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
    });
    return o;
  };
  const src = G.tex(n, n, 'rgba8unorm', { layers: 5, storage: false });
  let soff = null;
  if (own.strata && W.h) {
    const D = new Float32Array(L.strata.length);
    for (let i = 0; i < D.length; i++) D[i] = L.strata[i] - W.h[i];
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < N2; i++) {
      lo = Math.min(lo, D[i]);
      hi = Math.max(hi, D[i]);
    }
    const span = Math.max(hi - lo, 1),
      per = Math.max(64, span / 12);
    soff = { lo, span, per };
    const q = (v) => ((v - lo) / per) * Math.PI * 2;
    G.upload(
      src,
      pack([D, D, D], [(v) => (v - lo) / span, (v) => 0.5 + 0.45 * Math.cos(q(v)), (v) => 0.5 + 0.45 * Math.sin(q(v))]),
      4,
      4,
    );
  } else G.upload(src, new Uint8Array(N2 * 4), 4, 4);
  G.upload(src, pack([lay('oldFlow'), lay('scoria'), lay('debris'), lay('ash')]), 4, 0);
  G.upload(src, pack([lay('snow'), lay('age'), sulf, lay('lichen')]), 4, 1);
  G.upload(src, pack([lay('drain'), lay('grain'), lay('sediment'), lay('shelter')]), 4, 2);
  G.upload(
    src,
    pack(
      [lay('lavaDist'), lay('hardness'), lay('fracture'), lay('cavity')],
      [(v) => Math.max(v, 0) / 600, null, null, (v) => v * 0.5 + 0.5],
    ),
    4,
    3,
  );
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
    rep = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
  const hview = heightMap.tex.view || heightMap.view || heightMap.tex.t?.createView() || heightMap.tex.createView(),
    hc = heightMap.center || [0, 0],
    hs = heightMap.size || ext;
  const wind = W.wind || [0.8, 0.6],
    F = 2048;
  const HDR = `const EXT = ${ext.toFixed(1)}; const HC = vec2f(${hc[0].toFixed(1)}, ${hc[1].toFixed(1)}); const HS = ${hs.toFixed(1)}; const WD = vec2f(${wind[0].toFixed(3)}, ${wind[1].toFixed(3)});
  fn H(p: vec2f, fp: f32) -> f32 { return textureSampleLevel(tH, sL, (p - HC) / HS + 0.5, max(log2(fp / HS * f32(textureDimensions(tH).x)), 0.0)).x; }
  fn mac(p: vec2f, sc: f32) -> vec4f { return textureSampleLevel(tM, sR, p / sc, 1.0) - 0.5; }`;
  const bake = await G.kernel(
    'place',
    [
      ['tH', 'tex'],
      ['tS', 'arr'],
      ['tM', 'tex'],
      ['sL', 'smp'],
      ['sR', 'smp'],
      ['O', '[]rgba8unorm'],
      ['tT', 'tex'],
      ['OA', 'rgba8unorm'],
    ],
    HDR +
      PALETTE +
      RULES +
      `
  @main {
    let uv = (vec2f(id.xy) + 0.5) / ${F}.0; let p = (uv - 0.5) * EXT;
    let m0 = mac(p, 3100.0); let m1 = mac(p.yx + 77.0, 870.0); let m2 = mac(p + 310.0, 230.0);
    let wuv = uv + (m2.xy * 16.0 + m1.xy * 20.0) / EXT;
    let s0 = textureSampleLevel(tS, sL, wuv, 0, 0.0); let s1 = textureSampleLevel(tS, sL, wuv, 1, 0.0);
    let s2 = textureSampleLevel(tS, sL, wuv, 2, 0.0); let s3 = textureSampleLevel(tS, sL, uv, 3, 0.0);
    let h = H(p, 8.0); let e = 12.0;
    let g = vec2f(H(p + vec2f(e, 0), 12.0) - H(p - vec2f(e, 0), 12.0), H(p + vec2f(0, e), 12.0) - H(p - vec2f(0, e), 12.0)) / (2.0 * e);
    let sl = length(g);
    let cav = (h - H(p, 60.0)) / 8.0; let cav2 = (h - H(p, 250.0)) / 40.0;
    let heat = s3.x * 600.0; let age = s1.y; let nz = m0.x * 0.6 + m1.y * 0.6 + m2.x * 0.4;
    var a = s0; a = vec4f(a.xyz / max(a.x + a.y + a.z, 1.0), a.w);

    let ash = saturate(smoothstep(0.2, 0.9, s0.w * 1.0 + (m0.y * 0.5 + m1.x * 0.6 + m2.y * 0.25 - cav * 0.15) * saturate(s0.w * 4.0)) * (1.0 - smoothstep(0.6, 1.1, sl)) * smoothstep(4.0, 30.0, heat) - max(cav, 0.0) * 0.08 * step(0.01, s0.w)) * (1.0 - a.x * (1.0 - smoothstep(0.1, 0.4, age)) * 0.7);
    let fresh = a.x * (1.0 - smoothstep(0.05, 0.35, age));
    var snow = ${X.legacySnow ? 'textureSampleLevel(tT, sL, uv, 0.0).y' : own.snow ? 's1.x' : `saturate(0.42 + (h - 400.0) / 600.0 + m0.x * 0.5 - max(sl - 0.45, 0.0) * 0.9) * smoothstep(20.0, 70.0, heat) * (1.0 - fresh * 0.8)`};

    let lee = ${own.shelter ? '(s2.w - 0.5) * 0.35' : 'clamp(-dot(g, WD), -0.6, 0.6) * 0.3'};
    snow = saturate(snow ${X.legacySnow ? '- s1.z * 0.5 - max(cav, 0.0) * 0.05' : '+ ('} ${X.legacySnow ? '' : `clamp(-cav, -1.5, 1.5) * 0.14 + clamp(-cav2, -1.0, 1.0) * 0.14 + lee + (s2.x - 0.2) * 0.2 + m1.y * 0.2 + m2.x * 0.12) * smoothstep(0.0, 0.15, snow) - s1.z * 0.5`});

    let f0 = saturate(1.0 - smoothstep(0.25, 0.75, sl) - cav * 0.4 + m1.x * 0.5);
    let fines = ${own.grain ? 'saturate(max(s2.z, mix(f0, 1.0 - smoothstep(0.15, 0.6, s2.y), saturate(a.z * 1.5) * step(0.01, s2.y))))' : 'f0'};
    let ropy = smoothstep(0.1, 0.3, m1.x + m0.y * 0.7) * (1.0 - smoothstep(0.15, 0.35, sl));
    let ox = saturate(0.15 + nz * 1.2 + a.y * (0.15 + m0.y * 0.6 + m1.y * 0.4) + 0.3 * exp(-heat / 25.0) * saturate(m2.y * 3.0 + 0.4) + 0.15 * age * a.x);

    let lite = saturate(0.45 + m0.x * 1.1 + m1.y * 0.6 + s2.x * 0.3 + ${own.hard ? '(s3.y - 0.5) * -0.5' : '0.0'});
    let lich = ${own.lichen ? 's1.w' : 'smoothstep(0.65, 0.9, age) * (1.0 - smoothstep(0.4, 0.7, sl)) * (1.0 - smoothstep(300.0, 500.0, h)) * (1.0 - smoothstep(0.1, 0.4, s0.w)) * smoothstep(100.0, 250.0, heat) * (0.4 + 0.6 * a.x)'} * smoothstep(-0.15, 0.2, nz);
    let alt = saturate(s1.z * 1.3 * saturate(0.75 + m1.x * 1.5) + m2.y * 0.3 * step(0.03, s1.z));
    let A = vec4f(a.xyz, ash); let B = vec4f(snow, age, alt, lich);
    let C = vec4f(ropy, fines * (0.7 + 0.3 * age), ox, lite);
    let sb = m_substrate(m_expose(A, age, sl), C, sl, 0.0);
    var col = mix(m_col(sb.id, m_warm(sb.id, C, 0.0)) * m_tint(sb.id, A, B, C), m_col(sb.id2, m_warm(sb.id2, C, 0.0)) * m_tint(sb.id2, A, B, C), sb.mixw);
    col = mix(col, m_ashCol(age), ash * 0.85); col = mix(col, vec3f(0.10, 0.11, 0.08), lich * 0.35);
    col = mix(col, vec3f(0.22, 0.19, 0.14), alt * 0.6);
    let sn = smoothstep(0.42, 0.58, snow) * (1.0 - smoothstep(1.0, 1.7, sl));
    col = mix(col, mix(M_CA[M_SNOW], M_CB[M_SNOW], saturate(s0.w * s0.w * 4.0)), sn);
    let e2 = 40.0;
    let gb = vec2f(H(p - vec2f(e2, 0), 50.0) - H(p + vec2f(e2, 0), 50.0), H(p - vec2f(0, e2), 50.0) - H(p + vec2f(0, e2), 50.0)) / (2.0 * e2);
    textureStore(O, id.xy, 4, vec4f(gb / 1.6 / max(1.0, max(abs(gb.x), abs(gb.y)) / 1.6) * 0.5 + 0.5, saturate(s2.x), clamp(0.5 + cav * 0.35 + cav2 * 0.25, 0.0, 1.0)));
    ${soff ? 'textureStore(O, id.xy, 7, textureSampleLevel(tS, sL, uv, 4, 0.0));' : ''}
    textureStore(O, id.xy, 0, A); textureStore(O, id.xy, 1, B); textureStore(O, id.xy, 2, C);
    textureStore(OA, id.xy, vec4f(sqrt(col), saturate(s0.w * 1.6)));
  }`,
  );
  const place = G.tex(F, F, 'rgba8unorm', { layers: 8, mips: 8 }),
    alb = G.tex(F, F, 'rgba8unorm', { mips: 8 }),
    tint = G.tex(F >> 3, F >> 3, 'rgba8unorm', { storage: false });
  bake.run([hview, src, macro, smp, rep, place, X.legacySnow?.view || hview, alb], F, F);
  await G.mips(place);
  await G.mips(alb);
  src.destroy();
  {
    const e = d.createCommandEncoder();
    e.copyTextureToTexture({ texture: alb.t, mipLevel: 3 }, { texture: tint.t }, [F >> 3, F >> 3]);
    d.queue.submit([e.finish()]);
  }
  const copy0 = (a, la, b, lb) => {
    const e = d.createCommandEncoder();
    e.copyTextureToTexture({ texture: a.t, origin: [0, 0, la] }, { texture: b.t, origin: [0, 0, lb] }, [F, F]);
    d.queue.submit([e.finish()]);
  };
  const held = soff ? G.tex(F, F, 'rgba8unorm', { storage: false }) : null;
  if (held) copy0(place, 7, held, 0);
  const seal = () => {
    if (held) {
      copy0(held, 0, place, 4);
      held.destroy();
    }
  };
  const preFL = await takeStateJob('flowAndBraidPre');
  let lc,
    cs,
    cn,
    cell,
    maxIn,
    d0,
    d1,
    fm,
    br,
    fl = null;
  if (preFL) {
    ({ lc, cs, cn, cell, maxIn, d0, d1, fl } = preFL);
    const hf = W.terrainHeight || W.height,
      o0 = [lc[0] - cs / 2, lc[1] - cs / 2];
    fm = flowMapFinish(preFL.fmCore, (x, z) => (hf ? hf(o0[0] + x, o0[1] + z) : 0));
    const lk = { level: 0.3, cal: 0.78, shear: 2.2, exY: 0.3, bank: 1.5, ...(X.lava || {}) };
    const sm1 = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const meanL = (o, s, sl, ey, d) => {
      const l =
        lk.level *
        (0.12 + 3.3 * Math.min(1, Math.max(0, o))) *
        (0.85 + 0.5 * sm1(0.08, 0.4, sl)) *
        (1.1 - 0.15 * sm1(0, 1500, s)) *
        sm1(0.3, lk.bank, d) *
        (1 + 0.45 * lk.shear * Math.exp(-(((d - 4.5) / 2.6) ** 2))) *
        (1 + lk.exY * ey) *
        lk.cal;
      return (l / (1 + l / 2.2)) * 1.1;
    };
    br = lanesFinish(preFL.brCore, fm, meanL);
  } else {
    const bounds = (G0) => {
      const lo = [G0.n, G0.n],
        hi = [-1, -1],
        D = G0.L.lavaDist;
      for (let k = 0; k < D.length; k++)
        if (D[k] < 0) {
          const i = k % G0.n,
            j = (k / G0.n) | 0;
          if (i < lo[0]) lo[0] = i;
          if (i > hi[0]) hi[0] = i;
          if (j < lo[1]) lo[1] = j;
          if (j > hi[1]) hi[1] = j;
        }
      return { lo, hi };
    };
    let S0 = { L, n, s: ext, c: [0, 0] },
      B0 = bounds(S0);
    const wcN = (W.core?.n || 0) ** 2;
    if (
      wcN &&
      W.core.center &&
      W.core.layers?.lavaDist?.length === wcN &&
      W.core.layers.flowX?.length === wcN &&
      W.core.layers.flowZ?.length === wcN
    ) {
      const wc = W.core,
        S1 = { L: wc.layers, n: wc.n, s: wc.size, c: wc.center.length > 2 ? [wc.center[0], wc.center[2]] : wc.center },
        B1 = bounds(S1);
      const to = (G0, a, i) => G0.c[a] + ((i + 0.5) / G0.n - 0.5) * G0.s;
      const holds =
        B1.hi[0] >= 0 &&
        (B0.hi[0] < 0 ||
          [0, 1].every(
            (a) => to(S0, a, B0.lo[a]) > S1.c[a] - S1.s / 2 - 20 && to(S0, a, B0.hi[a]) < S1.c[a] + S1.s / 2 + 20,
          ));
      if (holds) {
        S0 = S1;
        B0 = B1;
      }
    }
    const { lo, hi } = B0,
      ln = S0.n,
      c0 = S0.s / ln;
    if (hi[0] < 0) {
      lo[0] = lo[1] = 0;
      hi[0] = hi[1] = 8;
    }
    maxIn = 0;
    for (let k = 0; k < ln * ln; k++) maxIn = Math.min(maxIn, S0.L.lavaDist[k]);
    const spanM = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * c0 + 96;
    const step = Math.max(c0, spanM / 1536);
    cell = step;
    cn = Math.ceil(spanM / cell / 8) * 8;
    cs = cn * cell;
    lc = [0, 1].map((a) => S0.c[a] + (((lo[a] + hi[a]) / 2 + 0.5) / ln - 0.5) * S0.s);
    d0 = new Float32Array(cn * cn * 4);
    const VX = new Float32Array(cn * cn),
      VZ = new Float32Array(cn * cn);
    const src0 = (k) =>
      S0.L[k]?.length === ln * ln
        ? (a, b) => S0.L[k][b * ln + a]
        : L[k]
          ? (a, b, x, z) =>
              L[k][
                Math.min(n - 1, Math.max(0, ((z / ext + 0.5) * n) | 0)) * n +
                  Math.min(n - 1, Math.max(0, ((x / ext + 0.5) * n) | 0))
              ]
          : () => 0;
    const [gD, gO, gS, gH, gX, gZ] = ['lavaDist', 'open', 'flowS', 'shear', 'flowX', 'flowZ'].map(src0);
    for (let j = 0; j < cn; j++)
      for (let i = 0; i < cn; i++) {
        const u = (i + 0.5) * cell - cs / 2 + lc[0],
          v = (j + 0.5) * cell - cs / 2 + lc[1];
        const a = Math.floor((u - S0.c[0]) / c0 + ln / 2),
          b = Math.floor((v - S0.c[1]) / c0 + ln / 2),
          q = j * cn + i,
          o = q * 4;
        if (a < 0 || b < 0 || a >= ln || b >= ln) {
          d0[o] = 400;
          continue;
        }
        const dd = gD(a, b, u, v);
        d0[o] = Math.max(-64, Math.min(400, dd));
        d0[o + 1] = gO(a, b, u, v);
        d0[o + 2] = gS(a, b, u, v);
        d0[o + 3] = gH(a, b, u, v);
        if (dd < 60) {
          const vx = gX(a, b, u, v),
            vz = gZ(a, b, u, v),
            s = velScale(vx, vz);
          VX[q] = vx * s;
          VZ[q] = vz * s;
        }
      }
    for (let it = 0; it < 3; it++)
      for (let k = cn; k < cn * cn - cn; k++)
        if (d0[4 * k + 1] === 0 && d0[4 * k] < 40)
          for (const o of [1, -1, cn, -cn])
            if (d0[4 * (k + o) + 1] > 0) {
              d0[4 * k + 1] = d0[4 * (k + o) + 1];
              if (!d0[4 * k + 2]) d0[4 * k + 2] = d0[4 * (k + o) + 2];
              break;
            }
    const its = cell < 4 ? 4 : 2;
    const sm = (A) => {
      for (let it = 0; it < its; it++) {
        const t = A.slice();
        for (let k = cn; k < cn * cn - cn; k++)
          if (d0[4 * k] < 40) A[k] = 0.4 * t[k] + 0.15 * (t[k - 1] + t[k + 1] + t[k - cn] + t[k + cn]);
      }
      return A;
    };
    sm(VX);
    sm(VZ);
    d1 = new Float32Array(cn * cn * 4);
    let osum = 0,
      ocnt = 0;
    for (let k = 0; k < cn * cn; k++)
      if (d0[4 * k] < 0) {
        osum += d0[4 * k + 1];
        ocnt++;
      }
    const gam = 1 + Math.min(0.9, Math.max(0, osum / Math.max(ocnt, 1) - 0.35) * 3);
    for (let k = 0; k < cn * cn; k++) {
      const o = 4 * k,
        sh = Math.min(1, d0[o + 3]);
      d0[o + 1] = Math.min(
        1,
        (gam > 1 ? Math.pow(Math.min(Math.max(d0[o + 1], 0), 1), gam) * (0.7 + 0.4 * sh) : d0[o + 1]) + 0.1 * sh,
      );
      d1[o] = VX[k];
      d1[o + 1] = VZ[k];
      d1[o + 2] = d0[o + 2];
      d1[o + 3] = d0[o + 1];
    }
    const dist = new Float32Array(cn * cn);
    for (let k = 0; k < cn * cn; k++) dist[k] = d0[4 * k];
    const hf = W.terrainHeight || W.height,
      o0 = [lc[0] - cs / 2, lc[1] - cs / 2];
    fm = flowMap({ n: cn, cell, dist, vx: VX, vz: VZ, height: (x, z) => (hf ? hf(o0[0] + x, o0[1] + z) : 0) });
    const lk = { level: 0.3, cal: 0.78, shear: 2.2, exY: 0.3, bank: 1.5, ...(X.lava || {}) };
    const sm1 = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const meanL = (o, s, sl, ey, d) => {
      const l =
        lk.level *
        (0.12 + 3.3 * Math.min(1, Math.max(0, o))) *
        (0.85 + 0.5 * sm1(0.08, 0.4, sl)) *
        (1.1 - 0.15 * sm1(0, 1500, s)) *
        sm1(0.3, lk.bank, d) *
        (1 + 0.45 * lk.shear * Math.exp(-(((d - 4.5) / 2.6) ** 2))) *
        (1 + lk.exY * ey) *
        lk.cal;
      return (l / (1 + l / 2.2)) * 1.1;
    };
    br = lanes(fm, cn, cell, d0, meanL, X.braid || {});
  }
  const o0 = [lc[0] - cs / 2, lc[1] - cs / 2];
  const lavaObj = await lavaWgsl({
    braid: br.ok ? br.out : null,
    len: br.smax || 1000,
    c: [o0[0] + (fm.n * fm.f * cell) / 2, o0[1] + (fm.n * fm.f * cell) / 2],
    size: fm.n * fm.f * cell,
    n: fm.n,
    a: fm.a,
    b: fm.b,
    win: { cn, cell, d0, f: fm.f },
    _flowLayer: fl,
  });
  extra = lavaObj.extra;
  lavaWgsl = lavaObj.lavaWgsl;
  const bakeIn = G.tex(cn, cn, 'rgba32float', { layers: 2, storage: false }),
    lava = G.tex(cn, cn, 'rgba32float', { storage: false });
  G.upload(lava, d1, 16);
  G.upload(bakeIn, d0, 16, 0);
  G.upload(bakeIn, d1, 16, 1);
  const E = 1024,
    efp = cs / E;
  const emk = await G.kernel(
    'emit',
    [['tH', 'tex'], ['tV', 'arr'], ['sL', 'smp'], ['O', 'rgba16float'], ...extra.map((e) => [e.name, e.type])],
    `
  const LC = vec2f(${lc[0].toFixed(2)}, ${lc[1].toFixed(2)}); const LS = ${cs.toFixed(2)};
` +
      HDR.replace(/fn mac[^\n]*/, '') +
      lavaWgsl +
      `
  @main { let uv = (vec2f(id.xy) + 0.5) / ${E}.0; var acc = vec4f(0);
    let c0 = textureSampleLevel(tV, sL, uv, 0, 0.0);
    if (c0.x < ${(cell * 1.5).toFixed(1)}) {
      let p = (uv - 0.5) * LS + LC;
      let g = vec2f(H(p + vec2f(10, 0), 10.0) - H(p - vec2f(10, 0), 10.0), H(p + vec2f(0, 10), 10.0) - H(p - vec2f(0, 10), 10.0)) / 20.0;
      let h = H(p, 10.0); let nrm = normalize(vec3f(-g.x, 1.0, -g.y));
      for (var k = 0; k < 4; k++) { let o = (vec2f(f32(k % 2), f32(k / 2)) - 0.5) * 0.5 / ${E}.0;
        let v = textureSampleLevel(tV, sL, uv + o, 0, 0.0);
        if (v.x < 0.0) { let v1 = textureSampleLevel(tV, sL, uv + o, 1, 0.0); let q = p + o * LS; let fp = ${efp.toFixed(3)};
          var li: LvIn; li.p = vec3f(q.x, h, q.y); li.v = normalize(vec3f(0.1, 1.0, 0.4)); li.n = nrm; li.fp = fp;
          li.dx = vec2f(fp, 0); li.dy = vec2f(0, fp);
          li.t = 3.0 + f32(k) * 6.1 + m_r1(vec2i(id.xy), 5) * 6.0; li.depth = ${maxIn > -cell ? 'max(-v.x, 8.0)' : '-v.x + 0.3'}; li.open = saturate(v.y); li.s = v.z;
          li.vel = v1.xy; li.gain = 1.0;
          let r = lvShade(li); acc += vec4f(min(max(r.emit, vec3f(0)), vec3f(80)) * r.cover, 1.0) * 0.25; } } }
    textureStore(O, id.xy, acc); }`,
  );
  const emit = G.tex(E, E, 'rgba16float', { mips: 8 });
  emk.run([hview, bakeIn, smp, emit, ...extra.map((e) => e.res)], E, E);
  await G.mips(emit);
  bakeIn.destroy();
  const res = {
    lavaObj,
    place,
    alb,
    tint,
    seal,
    lava,
    emit,
    ext,
    lc,
    ls: cs,
    own,
    legacyRatio: 1,
    legacyRGB: [1, 1, 1],
    meanLum: 0,
    soff,
  };
  const readP = G.readHalf(emit, 6);
  let wsum = 0,
    cnt = 0;
  for (let k = 0; k < cn * cn; k++)
    if (d0[4 * k] < 0) {
      wsum += 0.06 + 0.4 * d0[4 * k + 1];
      cnt++;
    }
  res.ready = readP.then((r) => {
    const sum = [0, 0, 0];
    let cv = 0;
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (let i = 0; i < r.length; i += 4) {
      for (let k = 0; k < 3; k++) sum[k] += r[i + k];
      cv += r[i + 3];
    }
    const bb = (T) => {
      const u = 1000 / T,
        v = (T - 1000) / 1000,
        g = Math.max(0.00995 + 0.23682 * v + 0.01826 * v * v, 0) * 1.35 + 0.008,
        l = ((Math.exp(25.6735 - 25.8615 * u + 1.1764 * u * u) / 3230) ** 0.8 * 6) / (0.2126 + 0.7152 * g);
      return [l, g * 1.15 * l, 0.03 * g * l];
    };
    const hot = bb(1420),
      cool = bb(1150);
    if (cnt && cv > 0 && lum(sum) > 0) {
      const mine = sum.map((x) => x / cv),
        ref = hot.map((x, k) => (x * wsum) / cnt + cool[k] * 0.3);
      res.meanLum = lum(mine);
      res.legacyRatio = Math.min(6, Math.max(0.5, (0.85 * lum(ref)) / res.meanLum));
      res.legacyRGB = mine.map((x, k) =>
        Math.min(
          res.legacyRatio * 2,
          Math.max(res.legacyRatio * 0.5, res.legacyRatio * (ref[k] / lum(ref) / Math.max(x / res.meanLum, 1e-4))),
        ),
      );
    }
  });
  res.ready.catch(() => {});
  return res;
}
