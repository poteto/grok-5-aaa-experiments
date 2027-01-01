export const TK = 8;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTracks(stats, G, poolY, O) {
  const [cx, cy, cz] = stats.cdims,
    h = stats.cdx,
    A = stats.raw,
    NS = stats.NS,
    F = stats.flow,
    o = G.origin;
  const n = cx * cy * cz;
  let V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = A[i * 8 + 3] / NS;
    V[i * 4] = F[i * 4] * w;
    V[i * 4 + 1] = F[i * 4 + 1] * w;
    V[i * 4 + 2] = F[i * 4 + 2] * w;
    V[i * 4 + 3] = w;
  }
  const fill = (i) => A[i * 8 + 4] / NS,
    aer = (i) => (A[i * 8 + 4] > 1e-5 ? A[i * 8 + 5] / A[i * 8 + 4] : 0);
  const samp = (x, y, z, out) => {
    let fx = (x - o[0]) / h - 0.5,
      fy = (y - o[1]) / h - 0.5,
      fz = (z - o[2]) / h - 0.5;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= cx - 1 || fy >= cy - 1 || fz >= cz - 1) {
      out[3] = 0;
      return out;
    }
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k;
    out[0] = out[1] = out[2] = out[3] = out[4] = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        d = c >> 2,
        wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w),
        q = i + a + cx * (j + b + cy * (k + d));
      out[0] += V[q * 4] * wt;
      out[1] += V[q * 4 + 1] * wt;
      out[2] += V[q * 4 + 2] * wt;
      out[3] += V[q * 4 + 3] * wt;
      out[4] += (A[q * 8 + 4] / NS) * wt;
    }
    if (out[3] > 1e-5) {
      out[0] /= out[3];
      out[1] /= out[3];
      out[2] /= out[3];
    }
    return out;
  };
  const R = rng(11),
    tmp = [0, 0, 0, 0, 0];
  const make = (count, life, weight, kind) => {
    const cdf = new Float64Array(n);
    let tot = 0;
    for (let k = 0; k < cz; k++)
      for (let j = 0; j < cy; j++)
        for (let i = 0; i < cx; i++) {
          const q = i + cx * (j + cy * k),
            y = o[1] + (j + 0.5) * h,
            sp = Math.hypot(F[q * 4], F[q * 4 + 1], F[q * 4 + 2]);
          tot += Math.max(0, weight(fill(q), aer(q), sp, y, q));
          cdf[q] = tot;
        }
    const data = new Float32Array(count * TK * 4);
    if (tot <= 0) return { data, count: 0, life };
    for (let t = 0; t < count; t++) {
      const r = R() * tot;
      let a = 0,
        b = n - 1;
      while (a < b) {
        const c = (a + b) >> 1;
        if (cdf[c] < r) a = c + 1;
        else b = c;
      }
      const i = a % cx,
        j = ((a / cx) | 0) % cy,
        k = (a / (cx * cy)) | 0;
      let x = o[0] + (i + R()) * h,
        y = o[1] + (j + R()) * h,
        z = o[2] + (k + R()) * h;
      const jit = [R() - 0.5, R() - 0.5, R() - 0.5],
        rise = 0.1 + 0.25 * R(),
        ph = R() * 6.28;
      const sub = 3,
        dt = life / (TK - 1) / sub;
      const adv = (s) => {
        samp(x, y, z, tmp);
        if (tmp[3] < 0.01) return false;
        let vx = tmp[0],
          vy = tmp[1],
          vz = tmp[2];
        const sp = Math.hypot(vx, vy, vz);
        if (kind === 1) {
          vy += rise;
          vx += 0.08 * Math.sin(ph + y * 40);
          vz += 0.08 * Math.cos(ph * 1.3 + y * 35);
        } else {
          vx += jit[0] * 0.06 * sp;
          vy += jit[1] * 0.06 * sp;
          vz += jit[2] * 0.06 * sp;
        }
        x += vx * dt * s;
        y += vy * dt * s;
        z += vz * dt * s;
        return true;
      };
      for (let s = 0; s < ((TK - 1) * sub) / 2; s++) if (!adv(-1)) break;
      let alive = 1;
      for (let s = 0; s < TK; s++) {
        samp(x, y, z, tmp);
        data.set([x, y, z, alive], (t * TK + s) * 4);
        for (let u = 0; u < sub && alive; u++) {
          if (!adv(1) || (kind === 1 && y > poolY) || (kind === 0 && y < poolY - 0.03)) alive = 0;
        }
      }
    }
    return { data, count, life };
  };
  const froth = make(
    O.frothTracks,
    0.16,
    (f, a, sp, y) =>
      y > poolY - 0.01 && f > 0.08 ? f * (0.15 + a * 1.5) * Math.min(1, sp / 1.5) * (f > 0.9 ? 0.4 : 1) : 0,
    0,
  );
  const bub = make(
    O.bubbleTracks,
    0.7,
    (f, a, sp, y) => (y < poolY - 0.01 && f > 0.5 ? (a * a + 0.002 * Math.min(sp, 1)) * (0.5 + Math.min(sp, 2)) : 0),
    1,
  );
  return { froth, bub };
}

export const TRACKS = /* wgsl */ `
@group(0) @binding(12) var<storage, read> TR: array<vec4f>;
@group(0) @binding(13) var zT: texture_2d<f32>;
struct TO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) e: vec4f };
fn trk(i: u32, u: f32) -> vec4f {
  let x = clamp(u, 0.0, 0.9999) * f32(TK - 1u); let s = u32(x); return mix(TR[i * TK + s], TR[i * TK + s + 1u], fract(x));
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> TO {
  var o: TO; o.pos = vec4f(2, 2, 2, 1);
  let h0 = hash3(vec3u(ii, 77u, KIND));
  let life = LIFE * (0.7 + 0.6 * h0.y);
  let tt = now() / life + h0.x * 10.0; let cyc = u32(floor(tt)); let u = fract(tt);
  let h = hash3(vec3u(ii, cyc, KIND + 5u)); let h2 = hash3(vec3u(ii, cyc, KIND + 9u));
  let id = u32(h.x * f32(NTR)) % NTR;
  let s0 = trk(id, u); let s1 = trk(id, min(u + 0.03, 1.0)); let sm = trk(id, max(u - 0.03, 0.0));
  if (s0.w < 0.99) { return o; }
  let du = (min(u + 0.03, 1.0) - max(u - 0.03, 0.0)) * life;
  let v = (s1.xyz - sm.xyz) / du;
  let p = s0.xyz + (h2 - 0.5) * JIT;
  let b = body(p);
  var fade = smoothstep(0.0, 0.15, u) * (1.0 - smoothstep(0.8, 1.0, u));
  let l = light(p);
  var r: f32; var c: vec3f; var a: f32;
  let toC = p - F.cam.xyz; let dist = length(toC); let vd = toC / dist; let z = dot(toC, F.fwd.xyz);
  let vis = l.w * exp(-l.x * 0.5);
  if (KIND == 0u) {
    // froth grain riding in the falling water; only where the live field holds aerated water near its surface
    let gate = smoothstep(0.08, 0.35, b.x) * saturate(b.y * 1.8 + F.k5.z);
    if (gate < 0.02) { return o; }
    r = (0.0005 + 0.0016 * h.y * h.y * h.y) * F.k5.w;
    c = radAt(p).rgb * F.k0.z * (0.6 + 0.9 * h.z);
    c += SUNC * step(0.96, h2.z) * 2.5 * vis;
    a = gate * F.k5.x * (0.4 + 0.6 * h2.x);
  } else {
    let gate = smoothstep(0.3, 0.6, b.x) * saturate(b.y * 3.0 + 0.05);
    if (gate < 0.02) { return o; }
    r = (0.001 + 0.003 * h.y * h.y * h.y) * F.k5.w;
    let depth = max(POOLY - p.y, 0.0);
    c = (SUNC * 0.35 * vis + SKYC * 0.9) * exp(-vec3f(0.6, 0.35, 0.3) * depth * 3.0) * F.k0.z * (0.5 + h.z);
    a = gate * F.k5.y * exp(-depth * 6.0);
  }
  let px = 2.0 * z * F.right.w * F.res.w;
  let rr = max(r, px * 0.75);
  let tv = v - vd * dot(v, vd); let tl = length(tv);
  let ax = select(F.up.xyz, tv / max(tl, 1e-5), tl > 1e-3);
  let sd = normalize(cross(vd, ax));
  let hl = rr + tl * SHUTTER * 0.5;
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = cs[vi];
  o.pos = F.vp * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  o.q = q; o.c = vec4f(c, a * fade * (r * r) / (rr * rr) * mix(1.0, rr / hl, 0.6)); o.e = vec4f(dist, hl / rr, 0, 0);
  return o;
}
@fragment fn fs(i: TO) -> @location(0) vec4f {
  let uv = i.pos.xy * F.res.zw;
  let zz = textureSampleLevel(zT, clp, uv, 0.0);
  let dz = i.e.x - zz.x;
  var vis: f32;
  if (KIND == 0u) { vis = select(saturate(1.0 - dz / 0.004), exp(-max(dz, 0.0) / 0.02) * step(-0.03, dz), zz.y > 0.5); }
  else { vis = zz.y * step(-0.01, dz) * exp(-max(dz, 0.0) * 5.0) * (1.0 - 0.6 * zz.z); }
  let y = max(abs(i.q.y) * i.e.y - (i.e.y - 1.0), 0.0);
  let d = length(vec2f(i.q.x, y));
  let a = saturate(1.0 - d * d) * i.c.a * vis;
  return vec4f(i.c.rgb * a, a);
}`;
