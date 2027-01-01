//
//
//
//
import { PAL, JOINTS, v3, f4, clamp, sat, ss, blur, noise, hash, norm, cross, dot, add } from './kit.js';
import { halfArray } from '../../../core/util.js';

//
export const TUNE = {
  gain: 0.8,
  relief: 1.15,
  tone: 1.0,
  brk: -0.1,
  scale: 1.0,
  stain: 0.9,
  turf: 1.0,
  veg: 1.6,
  warm: 1.0,
  amb: 1.75,
  shade: 1.0,
  shadow: 0.7,
  graze: 0.16,
  far: 1.0,
  cr: 1.6,
  cs: 36,
  ct: 1.15,
  cg: 0.25,
  cc: 0.9,
  cb: 0.97,
  csh: 1.0,
  cu: 0.7,
  cv: 0.5,
  dbg: 0,
  nkm: 0.5,
  skr: 0.6,
  skt: 0.75,
};
const TN = 1024,
  LV = 10,
  NC = 4,
  TILE = 50,
  CTILE = 54,
  STILE = 20,
  SLOPE = 1.6,
  HOR = 2.5,
  SUNA = 0.5;

//
let early = null;
export function preMat() {
  if (early) return early;
  const url = new URL('./mat-rock.bin', import.meta.url).href,
    st = { ms: 0, t0: performance.now() };
  const one = (blobs) =>
    new Promise((ok, no) => {
      const here = async () => {
        const t = performance.now(),
          { decodeClass } = await import('./mat-load.js');
        const L = await decodeClass(blobs, TN, LV);
        st.ms = Math.max(st.ms, performance.now() - t);
        return L;
      };
      if (typeof Worker === 'undefined') return here().then(ok, no);
      const w = new Worker(new URL('./mat-load.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        w.terminate();
        if (e.data.err) no(new Error(e.data.err));
        else {
          st.ms = Math.max(st.ms, e.data.ms);
          ok(e.data.L);
        }
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate();
        here().then(ok, no);
      };
      w.postMessage({ blobs, N: TN, LV });
    });
  st.job = (async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('mat-rock.bin ' + r.status);
    const buf = await r.arrayBuffer(),
      hl = new DataView(buf).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    let off = 4 + hl;
    const imgs = head.meta.map((m) => {
      const b = new Blob([new Uint8Array(buf, off, m.len)], { type: 'image/webp' });
      off += m.len;
      return b;
    });
    const L = await Promise.all(Array.from({ length: NC }, (_, c) => one(imgs.slice(c * 3, c * 3 + 3))));
    st.wall = performance.now() - st.t0;
    return L;
  })();
  st.job.catch(() => {});
  return (early = st);
}

//
//
//
//
function siteMaps(G, K) {
  const { site, form, top } = G,
    st = 2,
    w = (site.nx / st) | 0,
    h = (site.nz / st) | 0,
    n = w * h,
    c = site.cell * st;
  const F = () => new Float32Array(n);
  const H = F(),
    T = F(),
    Fr = F(),
    Dm = F();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * st * site.nx + i * st,
        o = j * w + i;
      H[o] = top[k];
      T[o] = form.turf?.[k] || 0;
      Fr[o] = form.fresh?.[k] || 0;
      Dm[o] = form.dmg?.[k] ?? 0.3;
    }
  const Hs = blur(H, w, h, 1),
    nz = noise(31).n2;
  //
  let lo = 1e9,
    hi = -1e9;
  for (let o = 0; o < n; o++) {
    if (Hs[o] < lo) lo = Hs[o];
    if (Hs[o] > hi) hi = Hs[o];
  }
  const NB = 4096,
    cnt = new Int32Array(NB + 1),
    key = new Uint16Array(n),
    ord = new Int32Array(n),
    sc = (NB - 1) / Math.max(1, hi - lo);
  for (let o = 0; o < n; o++) {
    key[o] = NB - 1 - (((Hs[o] - lo) * sc) | 0);
    cnt[key[o] + 1]++;
  }
  for (let b = 0; b < NB; b++) cnt[b + 1] += cnt[b];
  for (let o = 0; o < n; o++) ord[cnt[key[o]]++] = o;
  const nb = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
  const acc = F().fill(1),
    lip = Float32Array.from(Hs),
    src = F(),
    tf = Float32Array.from(T),
    steep = new Uint8Array(n),
    got = new Uint8Array(n);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const o = j * w + i;
      steep[o] = Math.hypot(Hs[o + 1] - Hs[o - 1], Hs[o + w] - Hs[o - w]) > 2 * c ? 1 : 0;
    }
  for (let a = 0; a < n; a++) {
    const o = ord[a],
      i = o % w,
      j = (o / w) | 0;
    if (i < 1 || j < 1 || i >= w - 1 || j >= h - 1) continue;
    let best = -1,
      bd = 0;
    for (let d = 0; d < 8; d++) {
      const q = o + nb[d],
        s = (Hs[o] - Hs[q]) * (d < 4 ? 1 : 0.7071);
      if (s > bd) {
        bd = s;
        best = q;
      }
    }
    if (best >= 0) acc[best] += acc[o];
    if (!steep[o]) {
      if (best < 0 || !steep[best]) continue;
      src[o] = sat(
        Math.log2(acc[o]) / 8 + nz((site.x0 + i * c) / 15, (site.z0 + j * c) / 15) * 0.8 + T[o] * 0.15 - 0.2,
      );
    } else if (!got[o]) continue;
    for (let d = 0; d < 8; d++) {
      const q = o + nb[d];
      if (!steep[q] || Hs[q] >= Hs[o]) continue;
      if (!got[q]) {
        got[q] = 1;
        lip[q] = lip[o];
        src[q] = src[o];
        tf[q] = tf[o];
      } else if (src[o] > src[q]) src[q] = src[o] * 0.95;
    }
  }
  //
  const scars = (G.scars || [])
    .filter((s) => s.p && (s.age ?? 1) < 0.5)
    .sort((a, b) => a.age - b.age || b.vol - a.vol)
    .slice(0, 2);
  for (const s of scars) {
    const R = clamp((s.w || 12) * 0.4, 4, 10),
      ci = (s.p[0] - site.x0) / c,
      cj = (s.p[2] - site.z0) / c,
      e = Math.ceil((R * 1.6) / c);
    for (let j = Math.max(0, (cj - e) | 0); j < Math.min(h, cj + e); j++)
      for (let i = Math.max(0, (ci - e) | 0); i < Math.min(w, ci + e); i++) {
        const o = j * w + i;
        Fr[o] = Math.max(Fr[o], sat(1.25 - (Math.hypot(i - ci, j - cj) * c) / R));
      }
  }
  //
  const pl = (v) => {
    const l = Math.hypot(v[0], v[2]);
    return [v[0] / l, v[2] / l];
  };
  const JA = pl(JOINTS[0].n),
    JB = pl(JOINTS[1].n);
  const cellOf = (x, sp, s) => {
    const q = x / sp,
      o = (k) => k + (hash(k, s) - 0.5) * 0.7;
    let k = Math.floor(q);
    if (q < o(k)) k--;
    else if (q >= o(k + 1)) k++;
    return k;
  };
  const S2 = blur(src, w, h, 1),
    T2 = tf,
    F2 = blur(Fr, w, h, 2),
    D2 = blur(Dm, w, h, 1);
  const A = new Float32Array(n * 4),
    B = new Uint8Array(n * 4),
    C = new Uint8Array(n * 4),
    u8 = (v) => sat(v) * 255 + 0.5;
  for (let o = 0; o < n; o++) {
    const q = o * 4;
    A[q] = lip[o];
    A[q + 1] = S2[o];
    A[q + 2] = T2[o];
    A[q + 3] = F2[o];
    B[q + 3] = u8(D2[o]);
  }
  for (let j = 0; j < h; j += 2)
    for (let i = 0; i < w; i += 2) {
      const x = site.x0 + i * c,
        z = site.z0 + j * c;
      const wob = nz(x / 9, z / 9) * 2,
        ka = cellOf(x * JA[0] + z * JA[1] + wob, 22, 1),
        kb = cellOf(x * JB[0] + z * JB[1] + wob + hash(ka, 7) * 20, 18, 2);
      const tone = u8(0.5 + (hash(ka, 4) - 0.5) * 0.4 + (hash(ka, kb, 5) - 0.5) * 0.3 + nz(x / 70, z / 70) * 0.4);
      const col = u8(ss(-0.15, 0.35, nz(x / 22 + 50, z / 22))),
        ir = hash(ka, kb, 8) > 0.6 ? 255 : 64,
        li = u8(ss(0.0, 0.4, nz(x / 30 + 90, z / 30 + 40)) * (0.5 + hash(ka, kb, 9)));
      const wm = u8(0.5 + nz(x / 40 + 17, z / 40 + 70) * 0.9 + (hash(ka, kb, 11) - 0.5) * 0.4);
      for (let e = 0; e < 4; e++) {
        const ii = i + (e & 1),
          jj = j + (e >> 1);
        if (ii >= w || jj >= h) continue;
        const q = (jj * w + ii) * 4;
        B[q] = col;
        B[q + 1] = ir;
        B[q + 2] = tone;
        C[q] = li;
        C[q + 1] = wm;
      }
    }
  //
  const mid = [0, 0, 0, 1e-6];
  if (form.bare)
    for (let o = 0; o < n; o++) {
      const i = o % w,
        j = (o / w) | 0;
      if (form.bare[j * st * site.nx + i * st] > 0.5) {
        mid[0] += site.x0 + i * c;
        mid[1] += H[o];
        mid[2] += site.z0 + j * c;
        mid[3]++;
      }
    }
  return { A, B, C, w, h, mid: mid.slice(0, 3).map((v) => v / mid[3]) };
}

//
//
function frames(sun, G) {
  const out = [],
    a0 = Math.atan2(JOINTS[0].n[2], JOINTS[0].n[0]);
  const P = new Float32Array(G.mesh.vb),
    S8 = new Int8Array(G.mesh.vb),
    C = Array.from({ length: 6 }, () => [0, 0, 0, 1e-6]);
  for (let v = 0, n = P.length / 8, e = Math.max(1, (n / 4000) | 0); v < n; v += e) {
    const y = S8[v * 32 + 13] / 127;
    if (y < 0.3 || y > 0.8) continue;
    const w = 0.1 + (G.px ? G.px(P[v * 8], P[v * 8 + 1], P[v * 8 + 2]) : 1),
      c = C[(Math.round((Math.atan2(S8[v * 32 + 14], S8[v * 32 + 12]) - a0) / (Math.PI / 3)) + 12) % 6];
    for (let i = 0; i < 3; i++) c[i] += P[v * 8 + i] * w;
    c[3] += w;
  }
  for (const lean of [0.35, 0.85])
    for (let k = 0; k < 6; k++) {
      const ch = Math.cos(lean),
        sh = Math.sin(lean);
      const a = a0 + (k * Math.PI) / 3,
        dn = [Math.cos(a), 0, Math.sin(a)],
        N = [dn[0] * ch, sh, dn[2] * ch];
      let T = [dn[2], 0, -dn[0]],
        V = [-dn[0] * sh, ch, -dn[2] * sh];
      //
      let tr = norm(cross(N, JOINTS[2].n));
      if (dot(tr, T) < 0) tr = tr.map((v) => -v);
      const dip = clamp(Math.atan2(dot(tr, V), dot(tr, T)) * 0.5, -0.18, 0.18),
        c = Math.cos(dip),
        s = Math.sin(dip);
      [T, V] = [
        add(
          T.map((v) => v * c),
          V.map((v) => v * s),
        ),
        add(
          V.map((v) => v * c),
          T.map((v) => -v * s),
        ),
      ];
      if (dot(sun, T) < 0) T = T.map((v) => -v);
      const m = C[k].slice(0, 3).map((v) => v / C[k][3]),
        o = out[k];
      out.push({ N, T, V, O: o ? [dot(m, o.T) - dot(m, T), dot(m, o.V) - dot(m, V)] : [0, 0] });
    }
  const sa = Math.atan2(sun[2], sun[0]) + SUNA;
  out.push({ N: [0, 1, 0], T: [Math.cos(sa), 0, Math.sin(sa)], V: [Math.sin(sa), 0, -Math.cos(sa)], O: [0, 0] });
  return out;
}

export async function makeMaterial(ctx, G) {
  const t0 = performance.now(),
    dev = ctx.device,
    K = { ...TUNE };
  for (const k in K) {
    const v = ctx.tune?.['m_' + k] ?? (ctx.dev ? ctx.query?.get?.('m_' + k) : null);
    if (v != null) K[k] = +v;
  }
  const tex = dev.createTexture({
    label: 'ledge-mat',
    size: [TN, TN, NC],
    format: 'rgba8unorm',
    mipLevelCount: LV,
    usage: 6,
  });
  const tex2 = dev.createTexture({
    label: 'ledge-mat2',
    size: [TN >> 1, TN >> 1, NC],
    format: 'rgba8unorm',
    mipLevelCount: LV - 1,
    usage: 6,
  });
  let dead = false;
  //
  const pre = preMat();
  early = null;
  const job = pre.job
    .then((L) => {
      const t1 = performance.now();
      L.forEach((cls, k) =>
        cls.forEach((lv, m) =>
          lv.forEach((a, l) => {
            const n = (TN >> m) >> l;
            dev.queue.writeTexture(
              { texture: m ? tex2 : tex, mipLevel: l, origin: [0, 0, k] },
              a,
              { bytesPerRow: n * 4 },
              [n, n, 1],
            );
          }),
        ),
      );
      G.stats.matLoad = (pre.ms + performance.now() - t1) | 0;
      G.stats.matWall = (performance.now() - pre.t0) | 0;
      G.stats.matWait = ctx.engine?.loadStages?.lateInit != null ? 1 : 0;
    })
    .catch((e) => {
      if (!dead) {
        console.warn('ledge material failed', e);
        G.stats.matErr = String(e);
      }
    });
  if (ctx.track) ctx.track(job);
  else await job;
  const M = siteMaps(G, K),
    { site } = G;
  const mk = (fmt, data, bpp) => {
    const t = dev.createTexture({ size: [M.w, M.h], format: fmt, usage: 6 });
    dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: M.w * bpp }, [M.w, M.h]);
    return t;
  };
  const maps = [mk('rgba16float', halfArray(M.A), 8), mk('rgba8unorm', M.B, 4), mk('rgba8unorm', M.C, 4)];
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  G.stats.mat = (performance.now() - t0) | 0;
  const P = { ...PAL, ...(G.pal || {}) };
  const k = (n) => f4(K[n]);
  const sun = G.sun || [-0.65, 0.24, 0.72],
    FR = frames(sun, G);
  const arr = (key) => `array<vec3f, 13>(${FR.map((f) => v3(f[key])).join(', ')})`;
  const pick = `array<vec3f, 13>(${FR.map((f, i) => v3(i < 6 ? norm([f.N[0], 0.25, f.N[2]]) : f.N)).join(', ')})`;
  const dbg = [
    '',
    'vec3f(f32(cls) / 3.0, f32(f0) / 12.0, calm)',
    'vec3f(ta.w)',
    'vec3f(fresh, stain, tb.z)',
    'vec3f(turf, screeK, wet)',
  ][K.dbg];
  const view = (t) => ({
    layout: { texture: { viewDimension: '2d-array' } },
    resource: t.createView({ dimension: '2d-array' }),
  });
  return {
    ready: job,
    bindings: [
      view(tex),
      { layout: { sampler: {} }, resource: smp },
      ...maps.map((t) => ({ layout: { texture: {} }, resource: t.createView() })),
      view(tex2),
    ],
    dispose() {
      dead = true;
      job.then(() => {
        tex.destroy();
        tex2.destroy();
      });
      maps.forEach((t) => t.destroy());
    },
    wgsl: /*wgsl*/ `
@group(1) @binding(4) var lmT: texture_2d_array<f32>;
@group(1) @binding(5) var lmS: sampler;
@group(1) @binding(6) var lmM: texture_2d<f32>;
@group(1) @binding(7) var lmB: texture_2d<f32>;
@group(1) @binding(8) var lmG: texture_2d<f32>;
@group(1) @binding(9) var lmU: texture_2d_array<f32>;
const LM_O = vec2f(${f4(site.x0 - site.cell)}, ${f4(site.z0 - site.cell)});
const LM_S = vec2f(${f4(1 / (M.w * site.cell * 2))}, ${f4(1 / (M.h * site.cell * 2))});
var<private> LM_N: array<vec3f, 13> = ${pick};
var<private> LM_T: array<vec3f, 13> = ${arr('T')};
var<private> LM_V: array<vec3f, 13> = ${arr('V')};
var<private> LM_F: array<vec2f, 13> = array<vec2f, 13>(${FR.map((f) => `vec2f(${f4(f.O[0])}, ${f4(f.O[1])})`).join(', ')});
const LM_C = ${v3(M.mid)};
fn lmC(r: f32, c: f32, w: f32) -> f32 { return saturate((r - (1.0 - c)) / w + 0.5) * saturate(c * 8.0); }
fn lmH(x: f32) -> f32 { return fract(sin(x * 12.9898) * 43758.5453); }
struct LmS { g: vec3f, a: vec4f, b: vec4f };
fn lmGet(f: i32, cls: i32, p: vec3f, dx: vec3f, dy: vec3f) -> LmS {
  let T = LM_T[f]; let V = LM_V[f];
  let sc = select(select(select(${(1 / (TILE * K.scale)).toFixed(5)}, ${(1 / (CTILE * K.scale)).toFixed(5)}, cls == 1), ${(1 / STILE).toFixed(5)}, cls == 2), ${(1 / K.cs).toFixed(5)}, cls == 3);
  let uv = (vec2f(dot(p, T), dot(p, V)) + LM_F[f]) * sc + select(vec2f(0.37, 0.61) * f32(f % 6), vec2f(${f4(K.cu)}, ${f4(K.cv)}) - vec2f(dot(LM_C, T), dot(LM_C, V)) * sc + 0.29 * f32(f % 6), cls == 3);
  let gx = vec2f(dot(dx, T), dot(dx, V)) * sc; let gy = vec2f(dot(dy, T), dot(dy, V)) * sc;
  var r: LmS;
  r.a = textureSampleGrad(lmT, lmS, uv, cls, gx * 0.8, gy * 0.8);
  r.b = textureSampleGrad(lmU, lmS, uv, cls, gx, gy);
  let sl = (r.a.xy - 0.5) * ${f4(2 * SLOPE)};
  r.g = T * sl.x + V * sl.y;
  return r;
}

fn lgShade(i: LgIn) -> LgOut {
  var o: LgOut;
  let p = i.p; let gn = i.n; let fp = i.px; let L = frame.sunDir.xyz;
  let lim = fp * 4.0;
  let dx = i.dx * min(1.0, lim / max(length(i.dx), 1e-6)); let dy = i.dy * min(1.0, lim / max(length(i.dy), 1e-6));
  let mu = (p.xz - LM_O) * LM_S;
  let M = textureSampleLevel(lmM, sLin, mu, 0.0); let S = textureSampleLevel(lmB, sLin, mu, 0.0); let Q = textureSampleLevel(lmG, sLin, mu, 0.0);
  let nz = lgNoise(p / 23.0); let nb = lgNoise(p / 90.0 + 0.37);

  let screeK = step(0.5, i.scree + nz.y * 0.1);
  // sound faces (vertex damage near zero) read their own tile
  let calm = step(i.dmg, 0.05) * (1.0 - screeK);
  // ---- one plane per point, no blending; talus follows the slope as a whole
  let fh = lmH(i.id * 57.3 + 1.7);
  let sn = normalize(gn + i.bn * (mix(0.15, 3.0, screeK) + 0.25 * calm) + nb.xyz * 0.04);
  var f0 = 0; var s0 = -9.0;
  for (var f = 0; f < 13; f++) {
    let s = dot(sn, LM_N[f]);
    if (s > s0) { s0 = s; f0 = f; }
  }
  let nearF = 1.0 - smoothstep(0.5, 3.5, i.foot + nz.z * 0.8);
  // beds through the whole gorge, of uneven thickness, so no tile repeats
  let hq = (dot(p, normalize(mix(vec3f(0.0, 1.0, 0.0), LG_JC, 0.6))) + nb.x * 3.0 + nz.w * 0.4) / 7.0;
  let sto = floor(hq + 0.35 * sin(hq * 1.7));
  let sr = lmH(sto + 3.1);

  // calm rock holds the sound masses; broken rock takes the damaged ones
  let dmg = saturate(mix(i.dmg, S.w, 0.3) + ${k('brk')});
  let bk = dmg - 0.55 + nz.x * 0.05 + (sr - 0.5) * 0.12 + nearF * 0.1;
  let cls = select(select(select(1, 0, bk > 0.0), 2, screeK > 0.5), 3, calm > 0.5);
  var R = lmGet(f0, cls, p, dx, dy);
  if (calm > 0.5) { R.g *= ${k('cr')}; R.a.z = mix(0.5, R.a.z, ${k('ct')}); }
  // up close, a finer pass of the same rock fills in the grain
  let nk = mix((1.0 - smoothstep(0.05, 0.11, fp)) * (0.15 + 0.25 * fh) * (1.0 - screeK) * ${k('nkm')}, ${k('cg')} * (1.0 - smoothstep(0.12, 0.3, fp)), calm);
  if (nk > 0.0) { let D = lmGet(f0, 0, p * 3.3, dx * 3.3, dy * 3.3); R.g += D.g * nk; R.a.z += (D.a.z - 0.5) * nk; }
  let ta = R.a; let tb = R.b;
  let far = smoothstep(0.1, 0.35, fp);
  let rock = 1.0 - screeK;
  let dk = mix(mix(0.95, 1.05, smoothstep(0.1, 0.8, dmg)), ${k('skr')}, screeK);
  let tv = (ta.z - 0.5) * 2.0 * (1.0 + 0.5 * far);
  let steep = 1.0 - smoothstep(0.55, 0.8, gn.y);

  // ---- colour
  let fresh = lmC(0.5 + tv * 1.3 + (sr - 0.5) * 0.4, max(i.fresh, M.w * steep * (1.0 - calm)) * 1.05, 0.08 + fp * 0.3);
  let mass = (i.tone - 0.5) * 0.3 + (S.z - 0.5) * 0.22 + (sr - 0.5) * 0.1 * steep * (1.0 - calm) + nb.y * 0.05 + (fh - 0.5) * 0.08;
  var c = ${v3(P.mid)} * max(0.35, 1.0 + (mass + tv) * ${k('tone')});
  c *= mix(vec3f(0.97, 1.0, 1.04), vec3f(1.04, 1.0, 0.95), saturate(Q.y + (sr - 0.5) * 0.4));
  c *= mix(1.0, ${k('cb')}, calm);
  c = mix(c, mix(${v3(P.screeOld)}, ${v3(P.scree)} * 1.1, saturate(i.tone + 0.2)) * max(0.5, 1.0 + tv * ${k('skt')} + (S.z - 0.5) * 0.3), screeK);
  c = mix(c, ${v3(P.fresh)} * 0.85 * (1.0 + tv * 0.6), fresh);
  c *= mix(vec3f(1.0), ${v3(P.iron)}, saturate(tb.w * S.y * 1.3) * (1.0 - fresh));
  let drop = M.x - p.y;
  let hang = saturate(1.0 - drop / (10.0 + 30.0 * M.y)) * smoothstep(-0.5, 1.0, drop);
  let srcS = max(smoothstep(0.3, 0.8, M.y) * hang, smoothstep(0.2, 0.6, i.flow) * 0.6);
  let stain = saturate(tb.y * mix(0.4 + 1.3 * srcS, 0.9 + 0.4 * srcS, calm) * ${k('stain')}) * steep * (1.0 - fresh * 0.9);
  c *= mix(vec3f(1.0), mix(vec3f(0.58, 0.56, 0.54), vec3f(0.62, 0.62, 0.63), calm), stain);
  c = mix(c, ${v3(P.lichenG)} * (1.0 + tv), Q.x * saturate(tv * 3.0 + 0.3) * 0.4 * rock * (1.0 - 0.7 * calm) * (1.0 - fresh) * (1.0 - stain));
  c = mix(c, mix(${v3(P.soil)} * 1.4, ${v3(P.scree)} * 1.15, saturate(0.5 + tv * 2.0)), nearF * saturate(0.5 + nz.x + tv) * 0.4);

  // ---- growth on treads and in joints; turf on benches, spilling over rims
  let tw = 0.06 + fp * 0.4;
  let seat = saturate(0.3 + (-R.g.y) * 1.5 + (0.8 - ta.w) * 2.5);
  let veg = lmC(tb.z, (0.01 + 0.06 * S.x) * ${k('veg')} * (1.0 - fresh) * (1.0 - nearF) * (1.0 - 0.5 * steep) * (1.0 - 0.8 * calm), tw) * rock * seat;
  let spill = M.z * (1.0 - smoothstep(0.0, 0.6 + tb.z * 2.0, drop)) * step(-0.5, drop);
  let tk = max(i.turf * smoothstep(0.45, 0.7, gn.y), spill * 0.6) * (1.0 - nearF * 0.8) * ${k('turf')};
  let tr = tb.z * 0.75 + 0.125 + nz.y * 0.12;
  let turf = max(lmC(tr, tk * 1.05, tw), veg);
  let soil = lmC(tr, tk * 1.05 + 0.1 * step(0.02, tk), tw) * (1.0 - turf);
  let damp = saturate(0.3 + S.x * 0.4 + nz.z * 0.25 - i.edge * 0.3 + i.wet + veg * 0.3);
  c = mix(c, ${v3(P.soil)}, soil * 0.7);
  c = mix(c, mix(${v3(P.turfDry)} * 1.1, ${v3(P.turfDamp)} * 1.2, damp) * mix(1.0, 0.85, veg) * clamp(1.0 + tv * 1.4 + nz.w * 0.15, 0.4, 1.8), turf);

  let wet = max(i.wet, (1.0 - smoothstep(0.3, 1.5 + tb.z * 2.5, i.above)) * (1.0 - smoothstep(6.0, 14.0, lgMapA(p.xz).w)));
  c *= mix(1.0, 0.52, wet) * (1.0 + 0.16 * i.edge) * clamp(1.0 + (ta.w - 0.75) * 0.5, 0.8, 1.1);

  // ---- relief and light
  let rk = ${k('relief')} * (1.0 - 0.5 * turf) * dk;
  var g = R.g * rk * (1.0 + 0.4 * far);
  g -= gn * dot(g, gn);
  let n = normalize(gn - g);
  let nl = dot(gn, L);
  // how much of this point stands in sun, for the balance between sun and sky
  var lit = smoothstep(0.0, 0.4, nl);
  if (lit > 0.0) { let q = p + gn * 0.6 + vec3f(0.0, 0.4, 0.0); lit *= terrainVisN(q + gn * 1.5, gn); if (lit > 0.0) { lit *= objShadow1(p + gn * 0.5 + L * 0.3); } }
  let dist = smoothstep(120.0, 280.0, length(p - frame.camPos.xyz));
  let tint = mix(mix(vec3f(1.22, 1.08, 0.86), vec3f(1.27, 1.06, 0.82), dist), mix(vec3f(1.0), vec3f(0.98, 1.0, 1.03), dist), lit);
  c *= mix(vec3f(1.0), vec3f(0.94, 0.97, 1.03), calm * lit * ${k('cc')});
  o.alb = c * ${k('gain')} * mix(vec3f(1.0), tint, ${k('warm')} * (1.0 - turf * 0.7));
  o.n = n;
  let resp = clamp(1.0 + dot(n - gn, vec3f(L.x * 0.9, 1.6, L.z * 0.9)) * ${k('shade')}, 0.55, 1.7);
  let occ = clamp(ta.w * 1.25, 0.45, 1.25);
  o.ao = mix(mix(1.0, occ * sqrt(occ) * resp, ${k('shade')}), 0.95, turf * 0.5) * ${k('amb')} * mix(1.0, ${k('far')}, dist) * (1.0 - 0.12 * calm)
    * (1.0 + clamp(dot(n, normalize(vec3f(L.x, 1.2, L.z))) - 0.4, -0.5, 0.6) * 0.4 * (1.0 - lit)) * (1.0 + 0.2 * lgMapB(p.xz).w * (1.0 - lit) * (1.0 - dist));
  // cast shadows of ledges; at a grazing sun they thin out instead of swallowing the face
  let rise = max(nl, 0.0) * inverseSqrt(max(1.0 - nl * nl, 0.05));
  let sh = smoothstep(-0.05, 0.25, tb.x * tb.x * ${f4(HOR)} * rk - 0.12 - max(rise, 0.3));
  o.vis = 1.0 - ${k('shadow')} * mix(1.0, ${k('csh')}, calm) * sh * (1.0 - 0.5 * turf) * mix(0.4, 1.0, smoothstep(0.05, 0.4, nl));
  o.rough = mix(0.9, 0.5, wet);
  o.wrap = mix(${k('graze')} * (1.0 - smoothstep(0.1, 0.6, nl)), 0.25, turf);
  ${dbg ? `o.alb = (${dbg}) * 0.25;` : ''}
  return o;
}`,
  };
}
