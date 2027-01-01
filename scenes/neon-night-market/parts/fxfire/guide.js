import { guideOf } from '../wokfire/setup.js';
import { tex3, sbuf, c5, v3 } from './core.js';
export const GB = 16,
  GH = 0.07;

function blurAxis(a, b, s, len, total) {
  const blk = s * len;
  for (let o = 0; o < total; o += blk) {
    const e = o + blk - s;
    if (len === 1) {
      for (let i = o; i < o + s; i++) b[i] = 0.5 * a[i] + 0 + 0;
      continue;
    }
    for (let i = o; i < o + s; i++) b[i] = 0.5 * a[i] + 0 + 0.25 * a[i + s];
    for (let i = o + s; i < e; i++) b[i] = 0.5 * a[i] + 0.25 * a[i - s] + 0.25 * a[i + s];
    for (let i = e; i < e + s; i++) b[i] = 0.5 * a[i] + 0.25 * a[i - s] + 0;
  }
}
function blur3(a, n, ch = 1, it = 1) {
  const [nx, ny, nz] = n,
    total = nx * ny * nz * ch,
    b = new Float32Array(a.length);
  let src = a,
    dst = b;
  for (let r = 0; r < it; r++) {
    blurAxis(src, dst, ch, nx, total);
    blurAxis(dst, src, nx * ch, ny, total);
    blurAxis(src, dst, nx * ny * ch, nz, total);
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== a) a.set(src);
  return a;
}

export async function makeGuide(d, fire) {
  fire = guideOf(fire);
  const M = fire.meta,
    st = fire.store(false);
  await st.ready;
  if (!st.F) throw new Error('fxfire: unsupported fire layout');
  const B = M.burner,
    fw = M.fwd,
    sd = [-fw[2], 0, fw[0]],
    y0 = B.top + 0.02,
    size = M.n.map((v) => v * M.h);
  let pk = 0;
  for (let f = 0; f < M.nF; f++) if (M.power[f] > M.power[pk]) pk = f;
  let a0 = 0,
    a1 = M.nF - 1;
  while (a0 < pk && M.power[a0] < 0.01) a0++;
  while (a1 > pk && M.power[a1] < 0.01) a1--;
  const unpack = (G, key, f, D, out, two) => {
    const n = G.n.map((v) => Math.ceil(v / D)),
      seg = st.got.find((s) => f >= s[key].f0 && f < s[key].f1)[key],
      data = seg.data,
      box = [1e9, 1e9, 1e9, -1, -1, -1];
    for (let b = 0; b < G.NB; b++) {
      const id = seg.table[(f - seg.f0) * G.NB + b];
      if (id < 0) continue;
      const bx = (b % G.bn[0]) * 8,
        by = (Math.floor(b / G.bn[0]) % G.bn[1]) * 8,
        bz = Math.floor(b / (G.bn[0] * G.bn[1])) * 8;
      box[0] = Math.min(box[0], (bx / D) | 0);
      box[1] = Math.min(box[1], (by / D) | 0);
      box[2] = Math.min(box[2], (bz / D) | 0);
      box[3] = Math.max(box[3], ((bx + 7) / D) | 0);
      box[4] = Math.max(box[4], ((by + 7) / D) | 0);
      box[5] = Math.max(box[5], ((bz + 7) / D) | 0);
      for (let z = 0, s = (id - seg.b0) * 1024; z < 8; z++)
        for (let y = 0; y < 8; y++) {
          const row = n[0] * ((((by + y) / D) | 0) + n[1] * (((bz + z) / D) | 0));
          if (two)
            for (let x = 0; x < 8; x++, s += 2) {
              const i = (row + (((bx + x) / D) | 0)) * 2;
              out[i] += data[s] * data[s];
              out[i + 1] += data[s + 1] * data[s + 1];
            }
          else for (let x = 0; x < 8; x++, s += 2) out[row + (((bx + x) / D) | 0)] += data[s];
        }
    }
    return box[3] < 0 ? null : box;
  };
  const GF = st.F,
    D = Math.max(1, Math.round(0.024 / M.h)),
    fn_ = GF.n.map((v) => Math.ceil(v / D)),
    FN = fn_[0] * fn_[1] * fn_[2];
  const has = (f) => M.grids.flame.idx[f][1] > 0;
  let f0 = 0,
    f1 = GF.frames - 1;
  while (f0 < f1 && !has(f0)) f0++;
  while (f1 > f0 && !has(f1)) f1--;
  f0 = Math.max(0, f0 - 1);
  f1 = Math.min(GF.frames - 1, f1 + 1);
  const nf = f1 - f0 + 1;
  const fl = new Uint8Array(FN * nf * 2),
    acc = new Float32Array(FN),
    cell = M.h * D;
  const prof = new Float32Array(M.nF * GB * 4);
  let pmax = 1e-6;
  for (let f = f0; f <= f1; f++) {
    acc.fill(0);
    const box = unpack(GF, 'F', f, D, acc, false);
    if (!box) continue;
    const lo = [0, 1, 2].map((k) => Math.max(0, box[k] - 4)),
      cn = [0, 1, 2].map((k) => Math.min(fn_[k] - 1, box[k + 3] + 4) - lo[k] + 1),
      CN = cn[0] * cn[1] * cn[2];
    const at = (y, z) => lo[0] + fn_[0] * (lo[1] + y + fn_[1] * (lo[2] + z));
    const near = new Float32Array(CN),
      k = 1 / (255 * D * D * D);
    for (let z = 0, i = 0; z < cn[2]; z++)
      for (let y = 0; y < cn[1]; y++) {
        const o = at(y, z);
        for (let x = 0; x < cn[0]; x++, i++) near[i] = acc[o + x] * k;
      }
    const P = new Float64Array(GB * 5);
    for (let z = 0, i = 0; z < cn[2]; z++)
      for (let y = 0; y < cn[1]; y++) {
        const b = Math.floor((M.org[1] + (lo[1] + y + 0.5) * cell - y0) / GH);
        if (b < 0 || b >= GB) {
          i += cn[0];
          continue;
        }
        for (let x = 0; x < cn[0]; x++, i++) {
          const v = near[i];
          if (v < 0.03) continue;
          const px = M.org[0] + (lo[0] + x + 0.5) * cell - B.x,
            pz = M.org[2] + (lo[2] + z + 0.5) * cell - B.z,
            a = px * fw[0] + pz * fw[2],
            c = px * sd[0] + pz * sd[2],
            o = b * 5;
          P[o] += v;
          P[o + 1] += v * a;
          P[o + 2] += v * c;
          P[o + 3] += v * (a * a + c * c);
        }
      }
    for (let b = 0; b < GB; b++) {
      const o = b * 5,
        s = P[o],
        g = (f * GB + b) * 4;
      if (s < 0.2) continue;
      const a = P[o + 1] / s,
        c = P[o + 2] / s;
      prof[g] = s;
      prof[g + 1] = a;
      prof[g + 2] = c;
      prof[g + 3] = Math.sqrt(Math.max(0, P[o + 3] / s - a * a - c * c) / 2);
      pmax = Math.max(pmax, s);
    }
    const wide = near.slice();
    blur3(near, cn, 1, 1);
    blur3(wide, cn, 1, 4);
    for (let z = 0, i = 0; z < cn[2]; z++)
      for (let y = 0; y < cn[1]; y++) {
        let o = ((f - f0) * FN + at(y, z)) * 2;
        for (let x = 0; x < cn[0]; x++, i++, o += 2) {
          fl[o] = Math.min(255, Math.sqrt(near[i]) * 255);
          fl[o + 1] = Math.min(255, Math.sqrt(wide[i] * 1.5) * 255);
        }
      }
  }
  const mean = [];
  for (let b = 0; b < GB; b++) {
    let s = 0,
      a = 0,
      c = 0,
      r = 0;
    for (let f = f0; f <= f1; f++) {
      const g = (f * GB + b) * 4,
        w = prof[g];
      s += w;
      a += w * prof[g + 1];
      c += w * prof[g + 2];
      r += w * prof[g + 3];
    }
    mean.push(s > pmax * 0.05 ? [a / s, c / s, r / s] : mean[b - 1] || [0.08, 0, 0.1]);
  }
  const G = new Float32Array((M.nF * GB + M.nF + 1) * 4);
  for (let f = 0; f < M.nF; f++)
    for (let b = 0; b < GB; b++) {
      const s = [0, 0, 0, 0];
      let w = 0,
        w2 = pmax * 0.3;
      for (let c = 0; c < 3; c++) s[c + 1] = mean[b][c] * w2;
      for (let df = -3; df <= 3; df++)
        for (let db = -1; db <= 1; db++) {
          const ff = Math.min(M.nF - 1, Math.max(0, f + df)),
            bb = Math.min(GB - 1, Math.max(0, b + db)),
            g = (ff * GB + bb) * 4,
            k = 1 / (1 + df * df * 0.5 + db * db);
          s[0] += prof[g] * k;
          w += k;
          const k2 = k * prof[g];
          for (let c = 1; c < 4; c++) s[c] += (prof[g + c] - mean[bb][c - 1] + mean[b][c - 1]) * k2;
          w2 += k2;
        }
      const g = (f * GB + b) * 4;
      G[g] = s[0] / w / pmax;
      for (let c = 1; c < 4; c++) G[g + c] = s[c] / w2;
    }
  for (let f = 0; f <= M.nF; f++) G[(M.nF * GB + f) * 4] = M.power[Math.min(f, M.nF - 1)];
  const GS = st.S,
    SD = 2,
    sn = GS.n.map((v) => Math.ceil(v / SD)),
    SN = sn[0] * sn[1] * sn[2],
    sm = new Uint8Array(SN * 2 * GS.frames),
    sa = new Float32Array(SN * 2);
  for (let f = 0; f < GS.frames; f++) {
    sa.fill(0);
    if (!unpack(GS, 'S', f, SD, sa, true)) continue;
    blur3(sa, sn, 2, 1);
    for (let i = 0; i < SN * 2; i++) sm[f * SN * 2 + i] = Math.min(255, Math.sqrt(sa[i] / 8));
  }
  const VN = st.V.n,
    VQ = VN[0] * VN[1] * VN[2],
    vel = new Int8Array(VQ * 4 * st.V.frames);
  for (const s of st.got) vel.set(s.V.data, s.V.v0 * VQ * 4);
  const FD = Math.max(1, Math.round(0.012 / M.h)),
    per = 8 / FD,
    blo = [1e9, 1e9, 1e9],
    bhi = [0, 0, 0];
  const each = (f, fn) => {
    const seg = st.got.find((s) => f >= s.F.f0 && f < s.F.f1).F;
    for (let b = 0; b < GF.NB; b++) {
      const id = seg.table[(f - seg.f0) * GF.NB + b];
      if (id < 0) continue;
      fn(
        b % GF.bn[0],
        Math.floor(b / GF.bn[0]) % GF.bn[1],
        Math.floor(b / (GF.bn[0] * GF.bn[1])),
        seg.data,
        (id - seg.b0) * 1024,
      );
    }
  };
  for (let f = f0; f <= f1; f++)
    each(f, (x, y, z) => {
      const c = [x, y, z];
      for (let k = 0; k < 3; k++) {
        if (c[k] < blo[k]) blo[k] = c[k];
        if (c[k] > bhi[k]) bhi[k] = c[k];
      }
    });
  const hn = blo.map((v, k) => (bhi[k] - v + 1) * per),
    HN = hn[0] * hn[1] * hn[2],
    fine = new Uint8Array(HN * nf * 2);
  if (FD === 1) {
    const out = fine;
    for (let f = f0; f <= f1; f++)
      each(f, (bx, by, bz, data, off) => {
        const o = (f - f0) * HN + (bx - blo[0]) * 8 + hn[0] * ((by - blo[1]) * 8 + hn[1] * (bz - blo[2]) * 8);
        for (let z = 0, i = off; z < 8; z++)
          for (let y = 0; y < 8; y++) {
            const r = (o + hn[0] * (y + hn[1] * z)) * 2;
            for (let x = 0; x < 16; x++) out[r + x] = data[i++];
          }
      });
  } else {
    const tmp = new Uint16Array(HN * 2);
    for (let f = f0; f <= f1; f++) {
      tmp.fill(0);
      each(f, (bx, by, bz, data, off) => {
        const o = (bx - blo[0]) * per + hn[0] * ((by - blo[1]) * per + hn[1] * (bz - blo[2]) * per);
        for (let z = 0, i = off; z < 8; z++)
          for (let y = 0; y < 8; y++) {
            const r = o + hn[0] * (((y / FD) | 0) + hn[1] * ((z / FD) | 0));
            for (let x = 0; x < 8; x++, i += 2) {
              const o2 = (r + ((x / FD) | 0)) * 2;
              tmp[o2] += data[i];
              tmp[o2 + 1] += data[i + 1];
            }
          }
      });
      const k = 1 / (FD * FD * FD),
        base = (f - f0) * HN * 2;
      for (let i = 0; i < HN * 2; i++) fine[base + i] = tmp[i] * k;
    }
  }
  const hOrg = blo.map((v, k) => M.org[k] + v * 8 * M.h),
    hSize = hn.map((v) => v * FD * M.h);
  const T = {
    fl: tex3(d, [fn_[0], fn_[1], fn_[2] * nf], 'rg8unorm', fl, 2),
    sm: tex3(d, [sn[0], sn[1], sn[2] * GS.frames], 'rg8unorm', sm, 2),
    hi: tex3(d, [hn[0], hn[1], hn[2] * nf], 'rg8unorm', fine, 2),
    vel: tex3(d, [VN[0], VN[1], VN[2] * st.V.frames], 'rgba8snorm', vel, 4),
  };
  const buf = sbuf(d, G);
  const stack = (name, tx, n, first, cnt, rate) => `
fn ${name}(w: vec3f, t: f32) -> vec4f {
  let q = (w - GORG) / GSIZE; if (any(q < vec3f(0)) || any(q > vec3f(1))) { return vec4f(0); }
  let x = clamp(t * ${c5(rate)} - ${c5(first)}, 0.0, ${c5(cnt - 1)}); let i = floor(x); let j = min(i + 1.0, ${c5(cnt - 1)}); let z = clamp(q.z, ${c5(0.5 / n[2])}, ${c5(1 - 0.5 / n[2])});
  return mix(textureSampleLevel(${tx}, gsm, vec3f(q.xy, (z + i) / ${c5(cnt)}), 0.0), textureSampleLevel(${tx}, gsm, vec3f(q.xy, (z + j) / ${c5(cnt)}), 0.0), x - i);
}
`;
  const g = { fire, M, B, fw, sd, y0, t0: a0 / M.fps, t1: a1 / M.fps, tp: pk / M.fps, T, buf, mean, size };
  g.frame = `
const ORG0 = ${v3([B.x, y0, B.z])}; const FWD = ${v3([fw[0], 0, fw[2]])}; const SIDE = ${v3([sd[0], 0, sd[2]])};
const GORG = ${v3(M.org)}; const GSIZE = ${v3(size)}; const T0 = ${c5(g.t0)}; const T1 = ${c5(g.t1)}; const TP = ${c5(g.tp)};
fn w2(l: vec3f) -> vec3f { return ORG0 + FWD * l.x + vec3f(0, l.y, 0) + SIDE * l.z; }
fn d2w(l: vec3f) -> vec3f { return FWD * l.x + vec3f(0, l.y, 0) + SIDE * l.z; }
fn d2l(w: vec3f) -> vec3f { return vec3f(dot(w, FWD), w.y, dot(w, SIDE)); }
fn l2(w: vec3f) -> vec3f { return d2l(w - ORG0); }
@group(0) @binding(1) var<storage, read> GD: array<vec4f>;
fn guide(t: f32, h: f32) -> vec4f { let x = clamp(t * ${c5(M.fps)}, 0.0, ${c5(M.nF - 1.001)}); let i = i32(x); let fx = x - f32(i);
  let y = clamp(h / ${c5(GH)} - 0.5, 0.0, ${c5(GB - 1.001)}); let j = i32(y); let fy = y - f32(j);
  return mix(mix(GD[i * ${GB} + j], GD[i * ${GB} + j + 1], fy), mix(GD[(i + 1) * ${GB} + j], GD[(i + 1) * ${GB} + j + 1], fy), fx);
}
fn power(t: f32) -> f32 {
  let x = clamp(t * ${c5(M.fps)}, 0.0, ${c5(M.nF - 1.001)}); let i = i32(x); let o = ${M.nF * GB}; return mix(GD[o + i].x, GD[o + i + 1].x, x - f32(i));
}
`;
  g.fields = `
@group(0) @binding(2) var gF: texture_3d<f32>;
@group(0) @binding(3) var gS: texture_3d<f32>;
@group(0) @binding(4) var gV: texture_3d<f32>;
@group(0) @binding(5) var gsm: sampler;
@group(0) @binding(11) var gH: texture_3d<f32>;
${stack('gFlame', 'gF', fn_, f0, nf, M.fps)}
${stack('gVap', 'gS', sn, 0, GS.frames, M.fps / GS.step)}
${stack('gVel0', 'gV', VN, 0, st.V.frames, M.fps / st.V.step)}
${stack('gFine', 'gH', hn, f0, nf, M.fps).replace('(w - GORG) / GSIZE', `(w - ${v3(hOrg)}) / ${v3(hSize)}`)}
fn gVel(w: vec3f, t: f32) -> vec3f { return gVel0(w, t).xyz * 6.35; }
`;
  g.hOrg = hOrg;
  g.hSize = hSize;
  g.f0 = f0 / M.fps;
  g.f1 = f1 / M.fps;
  g.only = (code) => code;
  g.res = (lin) => [buf, T.fl.v, T.sm.v, T.vel.v, lin];
  g.destroy = () => {
    for (const k in T) T[k].t.destroy();
    buf.destroy();
  };
  return g;
}
