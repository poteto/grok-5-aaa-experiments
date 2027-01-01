export const HF = { x0: -110, z0: -96, s: 0.75, nx: 304, nz: 216 };
export const TB = { x0: -216, z0: -204, cell: 3, nx: 144, nz: 128, na: 32, y0: 1.0, reach: 200, near: 80, far: 120 };

export const L_DIF = 0,
  L_AZ = 2,
  LAYERS = L_AZ + 2 * (TB.na + 1);

export function decodeHeights(u8) {
  const n = HF.nx * HF.nz,
    h = new Float32Array(n);
  if (u8.length !== n * 2) throw new Error('height field has the wrong size');
  let q = 0;
  for (let k = 0; k < n; k++) {
    if (k % HF.nx === 0) q = 0;
    q = (q + (u8[k] | (u8[n + k] << 8))) & 0xffff;
    h[k] = q / 20 - 4;
  }
  return h;
}
export const hAt = (h, x, z) => {
  const i = Math.floor((x - HF.x0) / HF.s),
    j = Math.floor((z - HF.z0) / HF.s);
  return i >= 0 && j >= 0 && i < HF.nx && j < HF.nz ? h[i + j * HF.nx] : -4;
};
const sm = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function cellOrigins(h) {
  const { nx, nz, cell, x0, z0 } = TB,
    n = nx * nz;
  const dist = new Float32Array(n).fill(1e9);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell,
        z = z0 + j * cell;
      if (x < HF.x0 - cell || z < HF.z0 - cell || x > HF.x0 + HF.nx * HF.s || z > HF.z0 + HF.nz * HF.s) continue;
      let m = -4;
      for (let s = 0; s < 16; s++)
        m = Math.max(m, hAt(h, x + (((s & 3) + 0.5) / 4) * cell, z + (((s >> 2) + 0.5) / 4) * cell));
      if (m > 1.5) dist[i + j * nx] = 0;
    }
  const D = Math.SQRT2 * cell;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = i + j * nx;
      let d = dist[k];
      if (i) d = Math.min(d, dist[k - 1] + cell);
      if (j) {
        d = Math.min(d, dist[k - nx] + cell);
        if (i) d = Math.min(d, dist[k - nx - 1] + D);
        if (i < nx - 1) d = Math.min(d, dist[k - nx + 1] + D);
      }
      dist[k] = d;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = i + j * nx;
      let d = dist[k];
      if (i < nx - 1) d = Math.min(d, dist[k + 1] + cell);
      if (j < nz - 1) {
        d = Math.min(d, dist[k + nx] + cell);
        if (i < nx - 1) d = Math.min(d, dist[k + nx + 1] + D);
        if (i) d = Math.min(d, dist[k + nx - 1] + D);
      }
      dist[k] = d;
    }
  const o = new Float32Array(n * 4);
  const free = (x, z) =>
    hAt(h, x, z) < 0.3 &&
    hAt(h, x + 1.5, z) < 1 &&
    hAt(h, x - 1.5, z) < 1 &&
    hAt(h, x, z + 1.5) < 1 &&
    hAt(h, x, z - 1.5) < 1;
  const C = Array.from({ length: 16 }, (_, a) => [Math.cos(a * 0.3927), Math.sin(a * 0.3927)]);
  const lost = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = i + j * nx;
      let x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell,
        ok = true;
      if (dist[k] < 6 && !free(x, z)) {
        ok = false;
        search: for (let r = 1.5; r <= 12; r += 1.5)
          for (const [c, s] of C)
            if (free(x + r * c, z + r * s)) {
              x += r * c;
              z += r * s;
              ok = true;
              break search;
            }
      }
      const edge = Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell;
      o[k * 4] = x;
      o[k * 4 + 1] = z;
      o[k * 4 + 2] = dist[k];
      o[k * 4 + 3] = sm(3, 30, edge);
      if (!ok) lost.push(k);
    }
  const bad = new Uint8Array(n);
  for (const k of lost) bad[k] = 1;
  let front = lost;
  while (front.length) {
    const next = [],
      got = [];
    for (const k of front) {
      const nb = [k - 1, k + 1, k - nx, k + nx].find((m) => m >= 0 && m < n && !bad[m]);
      if (nb === undefined) next.push(k);
      else got.push([k, nb]);
    }
    if (!got.length) break;
    for (const [k, m] of got) {
      o[k * 4] = o[m * 4];
      o[k * 4 + 1] = o[m * 4 + 1];
      bad[k] = 0;
    }
    front = next;
  }
  return o;
}

export function probes(h, F) {
  const open = [],
    wall = [];
  for (let z = F.lo[2] + 6; z < F.lo[2] + F.size[2] - 6; z += 5)
    for (let x = F.lo[0] + 6; x < F.lo[0] + F.size[0] - 6; x += 5) {
      const c = hAt(h, x, z);
      if (c < 0) {
        let m = -4;
        for (let a = 0; a < 12; a++)
          for (const r of [10, 20, 30])
            m = Math.max(m, hAt(h, x + r * Math.cos(a * 0.5236), z + r * Math.sin(a * 0.5236)));
        if (m < 0) open.push([x, 3, z, 0]);
      }
    }
  for (let z = HF.z0; z < HF.z0 + HF.nz * HF.s; z += 2.5)
    for (let x = HF.x0; x < HF.x0 + HF.nx * HF.s; x += 2.5) {
      const c = hAt(h, x, z);
      if (c < 8) continue;
      for (let a = 0; a < 8; a++) {
        const dx = Math.cos(a * 0.7854),
          dz = Math.sin(a * 0.7854);
        if (hAt(h, x + dx * 2, z + dz * 2) < 2 && hAt(h, x + dx * 7, z + dz * 7) < 2) {
          wall.push([x + dx, Math.min(c * 0.5, 10), z + dz, a * 0.7854]);
          break;
        }
      }
    }
  const thin = (l, n) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]));
  return { open: thin(open, 128), wall: thin(wall, 128) };
}

const f = (v) => (+v).toFixed(4);
const head = (F) => /* wgsl */ `
const FLO = vec3f(${F.lo.map(f)}); const FSIZE = vec3f(${F.size.map(f)}); const FDIM = vec3f(${F.dim.map(f)});
const NA = ${TB.na}; const NX = ${TB.nx}; const NZ = ${TB.nz}; const Y0 = ${f(TB.y0)};
const HLO = vec2f(${f(HF.x0)}, ${f(HF.z0)}); const HEXT = vec2f(${f(HF.nx * HF.s)}, ${f(HF.nz * HF.s)});
//
//
struct U { k: vec4f, k2: vec4f, key: array<vec4f, 2>, fb: vec4f };
struct Cal { up: array<vec4f, 2>, amb: array<vec4f, 2>, sky: array<vec4f, 2>, mean: array<vec4f, 2>, misc: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var fieldT: texture_3d<f32>;
@group(0) @binding(2) var hT: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<storage, read> org: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> geo: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> rad: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> dif: array<vec4f>;
@group(0) @binding(8) var outT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var<storage, read_write> cal: Cal;
@group(0) @binding(10) var<storage, read> prb: array<vec4f>;

fn fslab(p: vec3f, s: f32, r: i32) -> vec4f {
  var q = clamp((p - FLO) / FSIZE, 0.5 / FDIM, 1.0 - 0.5 / FDIM);
  q.y = (q.y + s + f32(r) * 4.0) / 8.0;
  return textureSampleLevel(fieldT, smp, q, 0.0);
}
fn hgt(p: vec2f) -> f32 {
  let q = (p - HLO) / HEXT;
  if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return -4.0; }
  return textureSampleLevel(hT, smp, q, 0.0).r;
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;

export const traceWGSL = (F) =>
  head(F) +
  /* wgsl */ `
@compute @workgroup_size(1) fn calibrate() {
  let no = i32(u.k2.z); let nw = i32(u.k2.w);
  var prof = array<f32, 5>(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var r = 0; r < 2; r++) {
    var up = vec3f(0.0); var amb = vec3f(0.0); var dir = vec3f(0.0);
    var top = 0.0;
    for (var i = 0; i < no; i++) { top += lum(fslab(prb[i].xyz, 3.0, r).rgb); }
    top /= max(f32(no), 1.0);
    var n = 0.0;
    for (var i = 0; i < no; i++) {
      let p = prb[i].xyz; let v = fslab(p, 3.0, r).rgb;
      if (lum(v) < 0.8 * top) { continue; }
      up += v; amb += fslab(p, 0.0, r).rgb; dir += fslab(p, 1.0, r).xyz; n += 1.0;
    }
    n = max(n, 1.0); up /= n; amb /= n; dir /= n;
    if (lum(up) < 1e-5) { up = vec3f(max(u.fb[r], 0.05)); }
    if (lum(amb) < 1e-4) { amb = vec3f(1.0); }
    cal.up[r] = vec4f(max(up, vec3f(1e-4)), 1.0); cal.amb[r] = vec4f(max(amb, vec3f(1e-3)), 1.0);
    var kd = normalize(u.key[r].xy); var lean = 0.5 * u.k2.x;
    let hl = length(dir.xz);
    if (hl > 0.05 && dot(dir.xz / hl, kd) > 0.5) { kd = dir.xz / hl; lean = min(hl * u.k2.x, 0.95); }
    cal.sky[r] = vec4f(kd, lean, u.k2.y);
    for (var i = 0; i < nw; i++) {
      let w = prb[no + i]; let d = vec3f(cos(w.w), 0.0, sin(w.w));
      for (var s = 0; s < 5; s++) { prof[s] += lum(fslab(w.xyz + d * (f32(s) * 1.0 - 0.5), 2.0, r).rgb); }
    }
  }
  var best = 0.0; for (var s = 0; s < 5; s++) { best = max(best, prof[s]); }
  var off = 1.0;
  for (var s = 4; s >= 0; s--) { if (prof[s] >= 0.85 * best) { off = f32(s) * 1.0 - 0.5; } }
  off = max(off, 0.3);
  cal.misc = vec4f(off, 0.0, 0.0, 0.0);
  for (var r = 0; r < 2; r++) {
    var m = vec3f(0.0);
    for (var i = 0; i < nw; i++) { let w = prb[no + i]; m += fslab(w.xyz + vec3f(cos(w.w), 0.0, sin(w.w)) * off, 2.0, r).rgb; }
    m = m / max(f32(nw), 1.0) / cal.up[r].rgb;
    if (lum(m) < 1e-4) { m = vec3f(0.1); }
    cal.mean[r] = vec4f(m, 1.0);
  }
}

fn solid(p: vec3f, n: vec3f, r: i32) -> vec3f {
  var c = fslab(p + n * cal.misc.x, 2.0, r).rgb / cal.up[r].rgb;
  if (lum(c) < 0.15 * lum(cal.mean[r].rgb)) {
    c = max(c, max(fslab(p + n * (cal.misc.x + 1.75), 2.0, r).rgb, fslab(p + n * (cal.misc.x - 1.75), 2.0, r).rgb) / cal.up[r].rgb);
  }
  return min(c, vec3f(3.0));
}
fn below(e: f32, r: i32, d: vec2f) -> f32 {
  let c = dot(d, cal.sky[r].xy);
  let iso = saturate(u.k.z + u.k.w * c);
  return mix(e * e, e, iso);
}

const SUB = 4;
@compute @workgroup_size(8, 8, 1) fn trace(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(NX) || g.y >= u32(NZ)) { return; }
  let k = i32(g.x) + i32(g.y) * NX; let a = i32(g.z); let o = org[k];
  let idx = k + a * NX * NZ;
  if (o.z > ${f(TB.far)}) { geo[idx] = vec4f(0.0, 0.0, 0.0, 60.0); rad[idx] = vec4f(0.0); dif[idx] = vec4f(0.0); return; }
  var lo = 1.0; var hi = 0.0; var mean = 0.0;
  var rr = vec2f(0.0); var rw = 0.0; var dsum = 0.0;
  var bb = vec4f(0.0);
  for (var s = 0; s < SUB; s++) {
    let ang = (f32(a) + (f32(s) + 0.5) / f32(SUB) - 0.5) * 6.2831853 / f32(NA);
    let d = vec2f(cos(ang), sin(ang));
    let inv = 1.0 / select(d, vec2f(1e-5), abs(d) < vec2f(1e-5));
    let ta = (HLO - o.xy) * inv; let tb = (HLO + HEXT - o.xy) * inv;
    let t0 = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), 0.0);
    let t1 = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), ${f(TB.reach)});
    var e = 0.0; var w0 = 0.0; var w1 = 0.0; var t = max(t0, 0.75); var lastE = -1.0; var cc = vec2f(0.0); var lastT = -100.0;
    for (var i = 0; i < 200; i++) {
      if (t > t1) { break; }
      let p = o.xy + d * t; let dy = hgt(p) - Y0;
      if (dy > 0.0) {
        let en = dy * inverseSqrt(dy * dy + t * t);
        if (en > e) {
          if (en - lastE > 0.05 || t - lastT > 6.0) {
            let em = 0.5 * (e + en); let y = Y0 + em * t / sqrt(max(1.0 - em * em, 0.02));
            let gx = hgt(p + vec2f(1.5, 0.0)) - hgt(p - vec2f(1.5, 0.0)); let gz = hgt(p + vec2f(0.0, 1.5)) - hgt(p - vec2f(0.0, 1.5));
            let n = normalize(normalize(vec3f(-gx, 3.0, -gz)) - vec3f(d.x, 0.0, d.y) * 0.6);
            let hp = vec3f(p.x, max(y, 1.5), p.y);
            cc = vec2f(lum(solid(hp, n, 0)), lum(solid(hp, n, 1))); lastE = en; lastT = t;
          }
          let n0 = below(en, 0, d); let n1 = below(en, 1, d);
          bb += vec4f(cc.x, 1.0, 0.0, 0.0) * (n0 - w0) + vec4f(0.0, 0.0, cc.y, 1.0) * (n1 - w1); w0 = n0; w1 = n1;
          let wr = (en - e) * (1.0 - 0.7 * e);
          rr += cc * wr; rw += wr; dsum += t * wr;
          e = en;
        }
      }
      t += max(0.6, t * 0.03);
    }
    lo = min(lo, e); hi = max(hi, e); mean += e / f32(SUB);
  }
  geo[idx] = vec4f(lo, hi, mean, select(60.0, dsum / max(rw, 1e-6), rw > 0.0));
  rad[idx] = vec4f(rr / max(rw, 1e-6), rw / f32(SUB), 0.0);
  dif[idx] = bb / f32(SUB);
}
`;

export const resolveWGSL = (F) =>
  head(F) +
  /* wgsl */ `
fn at(i: i32, j: i32, a: i32) -> i32 { return clamp(i, 0, NX - 1) + clamp(j, 0, NZ - 1) * NX + ((a + NA) % NA) * NX * NZ; }
fn skyW(d: vec2f, r: i32) -> f32 { let s = cal.sky[r]; let c = dot(d, s.xy); return max(1.0 + s.z * c + s.w * (c * c - 0.5), 0.1); }
fn fadeAt(o: vec4f) -> f32 { return (1.0 - smoothstep(${f(TB.near)}, ${f(TB.far)}, o.z)) * o.w; }

@compute @workgroup_size(8, 8, 1) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(NX) || g.y >= u32(NZ)) { return; }
  let i = i32(g.x); let j = i32(g.y); let a = i32(g.z);
  let o = org[i + j * NX]; let fade = fadeAt(o);
  let G = geo[at(i, j, a)];
  var ds = 0.0; var dw = 0.0; var cs = vec2f(0.0);
  for (var b = -1; b <= 1; b++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let m = at(i + x, j + y, a + b);
    let v0 = rad[m];
    let ww = v0.z * select(0.3, 1.0, b == 0) * select(0.25, 1.0, x == 0 && y == 0);
    cs += v0.xy * ww; ds += geo[m].w * ww; dw += ww;
  } } }
  let dist = (ds + 60.0 * 0.002) / (dw + 0.002);
  let spread = (G.y - G.x) * 0.5;
  for (var r = 0; r < 2; r++) {
    let c = (cs[r] + lum(cal.mean[r].rgb) * 0.003) / (dw + 0.003);
    let v = vec4f(G.z * fade, spread * fade, 1.0 / max(dist, 2.0), c);
    let L = ${L_AZ} + r * (NA + 1);
    textureStore(outT, vec3i(i, j, L + a), v);
    if (a == 0) { textureStore(outT, vec3i(i, j, L + NA), v); }
  }
}

@compute @workgroup_size(8, 8, 1) fn gather(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(NX) || g.y >= u32(NZ)) { return; }
  let i = i32(g.x); let j = i32(g.y);
  let o = org[i + j * NX]; let fade = fadeAt(o);
  for (var r = 0; r < 2; r++) {
    var top = 0.0; var tot = 0.0; var sky = 0.0; var bnc = 0.0; var m0 = vec2f(0.0); var m1 = vec2f(0.0); var t1 = 0.0;
    for (var a = 0; a < NA; a++) {
      let ang = f32(a) * 6.2831853 / f32(NA); let d = vec2f(cos(ang), sin(ang));
      var v4 = dif[at(i, j, a)] * 0.5;
      v4 += (dif[at(i + 1, j, a)] + dif[at(i - 1, j, a)] + dif[at(i, j + 1, a)] + dif[at(i, j - 1, a)]) * 0.125;
      let v = select(v4.xy, v4.zw, r == 1);
      for (var q = 0; q < 4; q++) { let G = geo[at(i + (q & 1) * 2 - 1, j + (q >> 1) * 2 - 1, a)]; top = max(top, G.z + 0.5 * (G.y - G.x)); }
      { let G = geo[at(i, j, a)]; top = max(top, G.z + 0.5 * (G.y - G.x)); }
      let s = skyW(d, r);
      let l = s * (1.0 - v.y) + v.x * u.k.x;
      tot += s; sky += s * (1.0 - v.y); bnc += v.x * u.k.x;
      m0 += d * s; m1 += d * l; t1 += l;
    }
    var rel = (sky + bnc) / tot;
    let lean = (m1 / max(t1, 1e-3) - m0 / tot);
    let p = vec3f(o.x, 3.5, o.y);
    let q = (p - FLO) / FSIZE; let edge = min(min(q.x, 1.0 - q.x) * FSIZE.x, min(q.z, 1.0 - q.z) * FSIZE.z);
    var inside = smoothstep(4.0, 20.0, edge) * u.k.y;
    if (inside > 0.0) {
      inside *= smoothstep(1.5, 4.0, fslab(p, 2.0, r).w);
      let fr = lum(fslab(p, 3.0, r).rgb / cal.up[r].rgb);
      rel = mix(rel, clamp(fr, rel * 0.6, rel * 1.4 + 0.02), inside);
    }
    rel = mix(1.0, min(rel, 1.1), fade);
    textureStore(outT, vec3i(i, j, ${L_DIF} + r), vec4f(rel, lean * fade, 0.02 + min(top * fade, 1.0)));
  }
}
`;
