import { L, poolSD, groundH, roofAt, inMain, inWing, WIND_DIR, sheltered, QUIET } from '../layout.js';
import { RUNS, runAt, leakAt, OPENS } from '../lighting/clouds.js';
import { GUSTPAW_WGSL } from '../lighting/carry.js';
import { SCREEN } from '../water.js';
import { addFloorFilm } from '../materials/wetfloor.js';
import { Mesh } from '../gen/kit.js';
import { makeRng } from '../../engine/math.js';

const K = 1.25,
  VT = 9.81 / K;
const fallT = (h, v0) => {
  let lo = 0,
    hi = 4;
  for (let i = 0; i < 18; i++) {
    const t = (lo + hi) / 2,
      y = VT * t - ((VT - v0) * (1 - Math.exp(-K * t))) / K;
    if (y < h) lo = t;
    else hi = t;
  }
  return lo;
};
const carry = (v, t) => (v * (1 - Math.exp(-K * t))) / K;

function survey(parts, rng) {
  const G = 0.25,
    X0 = -12,
    Z0 = -34,
    NX = 100,
    NZ = 200,
    top = new Float32Array(NX * NZ).fill(-9),
    pave = new Float32Array(NX * NZ).fill(-9),
    cnt = new Uint8Array(NX * NZ);
  const cellOf = (x, z) => {
    const i = Math.floor((x - X0) / G),
      k = Math.floor((z - Z0) / G);
    return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i;
  };
  for (const p of parts) {
    if (p.far) continue;
    const g = p.geometry?.position ? p.geometry : p.previewGeometry;
    if (!g?.position) continue;
    const P = g.position,
      n = P.length / 3;
    if (p.mat === 'pave' && !p.instances) {
      const N = g.normal;
      for (let v = 0; v < n; v++) {
        if (N && N[3 * v + 1] < 0.8) continue;
        const y = P[3 * v + 1];
        if (y > 0.25) continue;
        const c = cellOf(P[3 * v], P[3 * v + 2]);
        if (c >= 0) {
          if (y > pave[c]) pave[c] = y;
          if (cnt[c] < 255) cnt[c]++;
        }
      }
      const I = g.index;
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3,
          b = I[i + 1] * 3,
          c = I[i + 2] * 3;
        if (N && N[a + 1] < 0.8) continue;
        for (const [u, w] of [
          [0.33, 0.33],
          [0.6, 0.2],
          [0.2, 0.6],
          [0.2, 0.2],
        ]) {
          const q = 1 - u - w,
            x = P[a] * u + P[b] * w + P[c] * q,
            y = P[a + 1] * u + P[b + 1] * w + P[c + 1] * q,
            z = P[a + 2] * u + P[b + 2] * w + P[c + 2] * q;
          if (y > 0.25) continue;
          const k = cellOf(x, z);
          if (k >= 0) {
            if (y > pave[k]) pave[k] = y;
            if (cnt[k] < 255) cnt[k]++;
          }
        }
      }
      continue;
    }
    if (p.mat !== 'leaf' && p.mat !== 'blade') continue;
    const put = (x, y, z) => {
      if (y > 1.7 || y < 0.05) return;
      const c = cellOf(x, z);
      if (c >= 0 && y > top[c]) top[c] = y;
    };
    if (p.instances && p.instances.length) {
      const M = p.instances,
        st = Math.max(1, (n / 8) | 0);
      for (let o = 0; o < M.length; o += 16)
        for (let v = (rng() * st) | 0; v < n; v += st) {
          const x = P[3 * v],
            y = P[3 * v + 1],
            z = P[3 * v + 2];
          put(
            M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3],
            M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7],
            M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11],
          );
        }
    } else {
      const st = Math.max(3, (n / 3000) | 0);
      for (let v = 0; v < n; v += st) put(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
    }
  }
  return { G, X0, Z0, NX, NZ, top, pave, cnt, cellOf };
}

const VS =
  GUSTPAW_WGSL +
  /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let per = v.extra.x; let tt = vTime / per + v.extra.y; let cyc = floor(tt); let a = fract(tt) * per;
  let life = v.wind.x; let kind = v.wind.z;
  let hs = hash33(vec3f(v.extra.z * 91.7, cyc * 0.731, v.extra.y * 13.1));
  let on = smoothstep(v.wind.y - 0.08, v.wind.y + 0.08, rainNow() * (0.85 + 0.15 * sin(vTime * 0.7 + v.pos.x * 0.4)));
  let hush = select(0.0, 1.0, ${QUIET.map(([a, b]) => `(vTime >= ${a.toFixed(2)} && vTime < ${b.toFixed(2)})`).join(' || ')});
  if (a > life || on <= 0.0 || hush > 0.5) { vVary = vec4f(0.0); return v.pos; }
  let k = ${K.toFixed(3)}; let vt = ${VT.toFixed(3)};
  var st = v.pos + vec3f(hs.x - 0.5, 0.0, hs.y - 0.5) * v.col.a;
  var c: vec3f; var vel: vec3f;
  if (kind < 0.5) { let e = exp(-k * a); let f = (1.0 - e) / k;
    let gk = select(0.7 + 1.1 * gustPaw(st.xz, vTime - a * 0.5), 1.0, v.col.a < 0.1);
    let hv = v.col.xy * gk;
    c = st + vec3f(hv.x * f, -(vt * a - (vt - v.col.z) * f), hv.y * f);
    vel = vec3f(hv.x * e, -(vt - (vt - v.col.z) * e), hv.y * e);
  } else {
    c = st + vec3f(v.col.x, v.col.z, v.col.y) * a - vec3f(0.0, select(4.9, 0.0, kind > 1.5) * a * a, 0.0);
    vel = vec3f(v.col.x, v.col.z - 9.8 * a, v.col.y);
  }
  let toC = F.camPos.xyz - c; let d = max(length(toC), 0.05); let fw = toC / d;
  let px = d * F.viewport.w / F.proj[1][1] * M.p[0].y;
  let r0 = v.extra.w; let r = max(r0, px);
  let sp = length(vel); let ax = vel / max(sp, 0.1) ;
  let fade = smoothstep(0.9, 2.4, d) * on;
  var o: vec3f; var cov: f32;
  if (kind > 1.5) {
    let u = a / life; let rr = max(r0 * (0.35 + 0.9 * u), px * 1.5);
    o = c + vec3f(v.uv.x * rr, 0.015, v.uv.y * rr); cov = (1.0 - u) * (1.0 - u) * fade;
  } else {
    let sd = norm_safe(cross(ax, fw));
    let hl = sp * M.p[0].z * (0.7 + 0.6 * hs.z) * select(1.0, 1.4, v.col.a < 0.1);
    o = c + sd * v.uv.x * r + ax * v.uv.y * (r + hl);
    cov = pow(r0 / r, 0.6) * fade * smoothstep(0.0, 0.03, a) * (1.0 - smoothstep(life - 0.03, life, a));
  }
  if (vPrev < 0.5) {
    let ins = glassHouseMask(c);
    let fwd = 0.35 + 1.6 * pow(saturate(dot(-fw, F.sunDir.xyz)), 3.0);
    let sky = shIrradiance(vec3f(0.0, 1.0, 0.0)) * stormAmb();
    let amb = probeAmbientMean(c).rgb;
    let base = mix(sky * 1.1, mix(amb, sky, 0.45) * 1.1, ins);
    let sun = F.sunColor.rgb * ssvQuick(c) * fwd * mix(0.06, 0.09, ins);
    let g = (0.45 + mix(1.3, 0.7, ins) * hs.z * hs.z * hs.z) * v.wind.w;
    vVary = vec4f((base + sun) * cov * g * M.p[0].x, cov * select(0.25, 0.1, kind > 1.5));
  }
  return o;
}`;
const FS = /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  var m: f32;
  if (si.extra.z < -0.5 || (si.col.x == 0.0 && si.col.y == 0.0 && si.col.z == 0.0)) {
    let l = length(si.uv);
    m = (1.0 - smoothstep(0.8, 1.0, l)) * smoothstep(0.55, 0.8, l) * (0.5 + 0.5 * hash12(floor(si.uv * 5.0) + floor(si.wp.xz * 20.0)));
  } else { m = saturate(1.0 - abs(si.uv.x)) * (1.0 - smoothstep(0.2, 1.0, abs(si.uv.y))) * (0.75 + 0.25 * si.uv.y); }
  return vec4f(gVary.rgb * m, gVary.a * m);
}`;

const PUDDLE =
  SCREEN +
  GUSTPAW_WGSL +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  let uv = si.fragCoord * F.viewport.zw; let toE = F.camPos.xyz - si.wp; let dist = length(toE);
  let vz = -dot(toE, F.camFwd.xyz);
  let gap = (sDepth(uv) - vz) * (toE.y / max(vz, 0.01));
  let p = si.wp.xz; let t = si.time;
  let edge = si.col.r;
  if (gap > 0.09 || gap < -0.02) { return vec4f(0.0); }
  let big = tnoise4(p * 0.23 + 0.37); let mid = tnoise4(p.yx * 0.8 + 0.11); let fine = tnoise(p * 3.1);
  let lev = (big.r - 0.5) * 1.8 + (mid.g - 0.5) * 0.9 + ((fine - 0.5) * 0.45 + (tnoise(p * 9.0) - 0.5) * 0.25) * (1.0 - 0.7 * smoothstep(8.0, 16.0, dist)) + si.col.g * 0.5 + M.p[0].x;
  let pool = smoothstep(0.25, 0.36, lev);
  let mask = smoothstep(0.15, 0.75, edge + (mid.r - 0.5) * 0.6) * (1.0 - smoothstep(0.06, 0.085, gap));
  let wet = (M.p[0].y + (1.0 - M.p[0].y) * pool) * mask;
  if (wet < 0.01) { return vec4f(0.0); }
  let px = dist * F.viewport.w * 2.0 / F.proj[1][1];
  var sl = (tnoise4(p * 2.2).xy - 0.5) * 0.05 * (1.0 - pool * 0.8) + (vec2f(fine, tnoise(p.yx * 4.3)) - 0.5) * 0.06 * (1.0 - pool) * (1.0 - smoothstep(0.01, 0.03, px));
  sl += rainRings(p, t, si.col.b * rainNow(), dist) * (0.3 + 0.7 * pool) * 1.3;
  let rough = 1.0 - pool;
  let jt = hash12(si.fragCoord + F.camFwd.w * 7.3) - 0.5;
  let n = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let NoV = max(dot(n, si.v), 0.03);
  let Fr = min(0.03 + 0.97 * pow(1.0 - NoV, 4.0), 0.85);
  var R = reflect(-si.v, normalize(n + vec3f(si.v.x, 0.0, si.v.z) * jt * (0.035 + 0.08 * rough))); R.y = max(R.y, 0.03);
  R = normalize(R);
  var refl: vec3f;
  if (F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) { refl = reflectScene(si.wp + vec3f(0.0, 0.03, 0.0), R, 22); }
  else { refl = skyRadiance(R) * 0.6; }
  refl = min(refl, vec3f(20.0));
  let Ld = F.sunDir.xyz; let h = normalize(Ld + si.v);
  let gl = min(D_GGX(saturate(dot(n, h)), mix(0.04, 0.12, rough)) * 0.25 / max(NoV, 0.15), 6.0);
  var spec = vec3f(0.0); if (gl > 0.02) { spec = F.sunColor.rgb * gl * ssvQuick(si.wp + vec3f(0.0, 0.05, 0.0)) * 0.05; }
  let a = Fr * wet;
  let dark = M.p[0].z * mask * (0.6 + 0.4 * pool);
  return vec4f(refl * a * M.p[0].w + spec * wet, 1.0 - (1.0 - a) * (1.0 - dark));
}`;

export function build({ engine, parts }) {
  const tune = engine.options.tune || {},
    rng = makeRng(4711),
    S = survey(parts, rng),
    gain = tune.down ?? 1;
  const drops = [];
  const floor = (x, z) => {
    const c = S.cellOf(x, z);
    const inside = inMain(x, z) || inWing(x, z);
    if (!inside) return [L.outsideY, false];
    if (poolSD(x, z) < 0) return [L.water, false];
    const g = Math.max(0, groundH(x, z)),
      t = c >= 0 ? S.top[c] : -9;
    return t > g + 0.15 ? [t * 0.8, false] : [c >= 0 && S.pave[c] > -1 ? S.pave[c] : g, c >= 0 && S.pave[c] > -1];
  };
  const gust = (s) => [WIND_DIR[0] * s + (rng() - 0.5) * 0.4, WIND_DIR[1] * s + (rng() - 0.5) * 0.4];
  const add = (
    x,
    y,
    z,
    vx,
    vz,
    v0,
    { rate = 1, thr = null, r = 0.0022 + 0.0016 * rng() * rng(), jit = 0.3, g = 1, stop = null, splash = 0.5 } = {},
  ) => {
    let [fy] = floor(x, z);
    let T = fallT(y - fy, v0);
    let lx = x + carry(vx, T),
      lz = z + carry(vz, T),
      hard;
    [fy, hard] = floor(lx, lz);
    if (stop != null) {
      fy = stop;
      hard = false;
    }
    if (y - fy < 0.4 || sheltered(lx, lz, -0.2)) return;
    T = fallT(y - fy, v0);
    lx = x + carry(vx, T);
    lz = z + carry(vz, T);
    const per = (T * (1 + rng() * 0.8)) / rate,
      ph = rng(),
      sd = rng(),
      th = thr ?? 0.1 + 0.85 * rng();
    drops.push([x, y, z, vx, vz, v0, jit, per, ph, sd, r, T, th, 0, g]);
    if (hard && rng() < splash) {
      const ph2 = (((ph - T / per) % 1) + 1) % 1,
        an = rng() * 6.28,
        cs = Math.cos(an),
        sn = Math.sin(an),
        u = 0.5 + 0.5 * rng(),
        up = 0.9 + 0.7 * rng();
      drops.push([lx, fy + 0.005, lz, 0, 0, 0, jit, per, ph2, sd, 0.03 + 0.03 * rng(), 0.2, th, 2, g * 0.3]);
      drops.push([lx, fy, lz, cs * u, sn * u, up, jit, per, ph2, sd, 0.0025, up / 4.9, th, 1, g * 0.7]);
    }
  };
  const scale = (n) => Math.round(n * gain);
  const outV = 2.6;
  const outdoors = (n, x0, x1, z0, z1, y0, y1, stop) => {
    for (let i = 0; i < scale(n); i++) {
      const x = x0 + (x1 - x0) * rng(),
        z = z0 + (z1 - z0) * rng();
      const [vx, vz] = gust(outV * (0.8 + 0.4 * rng()));
      add(x, y0 + (y1 - y0) * rng(), z, vx, vz, 6.5 + rng(), {
        jit: 1.0,
        g: 1.5,
        stop,
        splash: 0.1,
        rate: 1.1,
        r: 0.003 + 0.002 * rng(),
      });
    }
  };
  outdoors(4200, 8.6, 18, -14, 18, 6, 11);
  outdoors(3200, -6, 10, 12.6, 22, 6, 11);
  outdoors(1800, 4.5, 14, -36, -12, 6, 10);
  outdoors(700, -10, 8, -44, -29.5, 6, 10);
  {
    const [x0, x1, z, hd] = OPENS.door;
    for (let i = 0; i < scale(70); i++) {
      const sp = 1.0 + 1.4 * rng();
      add(
        x0 + 0.2 + (x1 - x0 - 0.4) * rng(),
        1.0 + (hd - 1.0) * Math.sqrt(rng()),
        z + 0.4,
        -sp * 0.3,
        -sp,
        4.5 + rng(),
        { jit: 0.15, r: 0.0018 + 0.0012 * rng(), rate: 0.6, g: 0.6 },
      );
    }
  }
  const kept = drops.length;
  for (const { x, z, y, n, w } of RUNS) {
    const y0 = y ?? roofAt(x, z) - 0.12,
      pts = [0, 1, 2, 3].map((k) => [x + (k ? (rng() - 0.5) * 2 * w : 0), z + (k ? (rng() - 0.5) * w * 0.6 : 0)]);
    for (let k = 0; k < scale(n); k++) {
      const core = rng() < 0.86,
        q = core ? pts[0] : pts[1 + ((rng() * 3) | 0)],
        j = core ? 0.05 : 0.015;
      add(
        q[0] + (rng() - 0.5) * j,
        y0,
        q[1] + (rng() - 0.5) * j,
        (rng() - 0.5) * (core ? 0.16 : 0.05) + 0.001,
        (rng() - 0.5) * (core ? 0.16 : 0.05),
        core ? 2.5 : 0.6,
        {
          jit: core ? 0.035 : 0.015,
          r: core ? 0.0035 + 0.002 * rng() : 0.0035,
          rate: core ? 1.4 : 1.1,
          thr: 0.6 * rng(),
          g: (z < -9 ? 0.9 : 1.05) * (core ? 1 : 0.8),
          splash: 1,
        },
      );
    }
  }
  drops.length = kept;
  for (let i = 0; i < scale(50); i++)
    add([0.62, 1.75][i % 2] + (rng() - 0.5) * 0.05, 2.55, 9.08, -0.1, -0.2, 0.3, {
      jit: 0.02,
      r: 0.0035,
      thr: 0.2,
      g: 1.1,
      stop: 0,
    });
  for (let i = 0; i < scale(160); i++)
    add(
      5.8,
      L.eave - 0.15,
      [-2.5, 1.0, 4.2, 7.0, -6.8][(rng() * 5) | 0] + (rng() - 0.5) * 0.2,
      -0.3 * rng(),
      -0.2 * rng(),
      1.0,
      { jit: 0.05, r: 0.004, thr: 0.1, g: 1.3, splash: 0.2 },
    );
  const groups = new Map();
  for (const d of drops) {
    const key = Math.floor(d[0] / 6) + ',' + Math.floor(d[2] / 8);
    (groups.get(key) || groups.set(key, []).get(key)).push(d);
  }
  const material = {
    kind: 'custom',
    name: 'downpour',
    wgsl: FS,
    vertexWgsl: VS,
    noMerge: true,
    params: [tune.dglow ?? 1.0, tune.dpx ?? 0.75, tune.dlen ?? 0.013, 0],
  };
  for (const [key, list] of groups) {
    const m = new Mesh(list.length * 4);
    let lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const [x, y, z, vx, vz, v0, jit, per, ph, sd, r, T, th, kind, g] of list) {
      m.col = [vx, vz, v0];
      m.ao = jit;
      m.ex = [per, ph, sd, r];
      m.wind = [T, th, kind, g];
      const b = m.n;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        m.v(x, y, z, 0, 1, 0, u, v);
      m.quad(b, b + 1, b + 2, b + 3);
      lo = [Math.min(lo[0], x), Math.min(lo[1], kind ? y : 0), Math.min(lo[2], z)];
      hi = [Math.max(hi[0], x), Math.max(hi[1], y), Math.max(hi[2], z)];
    }
    const c = lo.map((v, i) => (v + hi[i]) / 2);
    engine.addObject({
      name: 'downpour' + key,
      geometry: m.build(),
      layer: 'particle',
      sortKey: 6,
      noLod: true,
      dynamic: true,
      noGI: true,
      castShadow: false,
      bounds: { center: c, radius: Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2]) + 5 },
      material,
    });
  }
  if (tune.puddle !== 0 && !addFloorFilm(engine, parts, SCREEN)) {
    const { G, X0, Z0, NX, NZ, pave, cnt } = S,
      m = new Mesh(8000),
      idx = new Int32Array(NX * NZ).fill(-1);
    const has = (i, k) => i >= 0 && k >= 0 && i < NX && k < NZ && cnt[k * NX + i] > 0;
    const vert = (i, k) => {
      const c = k * NX + i;
      if (idx[c] >= 0) return idx[c];
      let h = -9,
        e = 0;
      for (let a = -1; a <= 0; a++)
        for (let b = -1; b <= 0; b++)
          if (has(i + a, k + b)) {
            e += 0.25;
            h = Math.max(h, pave[(k + b) * NX + i + a]);
          }
      let e2 = 0;
      for (let a = -2; a <= 1; a++) for (let b = -2; b <= 1; b++) if (has(i + a, k + b)) e2 += 1 / 16;
      const x = X0 + i * G,
        z = Z0 + k * G,
        ins = inMain(x, z, -0.05) || inWing(x, z, -0.05) || (z < -8.9 && z > -9.6 && Math.abs(x + 2.3) < 1.4);
      const near = Math.max(0, 1 - Math.hypot(x - 1.2, z - 9) / 4),
        run = ins ? Math.max(runAt(x, z), 1 - Math.min(1, Math.max(0, Math.hypot(x - 1.2, z - 9) - 1) / 1.2)) : 1;
      const wet = ins ? Math.min(1, Math.max(leakAt(x, z), near, run > 0.5 ? 1.6 : run)) : 1;
      m.col = [e * Math.min(1, e2 * 1.3), 0.25 + 0.6 * wet, run];
      return (idx[c] = m.v(x, h + 0.012, z, 0, 1, 0, x, z));
    };
    for (let k = 0; k < NZ - 1; k++)
      for (let i = 0; i < NX - 1; i++)
        if (has(i, k)) {
          const x = X0 + i * G,
            z = Z0 + k * G;
          if (inMain(x, z) && poolSD(x + G / 2, z + G / 2) < 0.2) continue;
          m.quad(vert(i, k), vert(i, k + 1), vert(i + 1, k + 1), vert(i + 1, k));
        }
    if (m.ni)
      engine.addObject({
        name: 'puddles',
        geometry: m.build(),
        layer: 'particle',
        sortKey: -1,
        noLod: true,
        noGI: true,
        castShadow: false,
        noCull: true,
        material: {
          kind: 'custom',
          name: 'puddle',
          wgsl: PUDDLE,
          sceneCopy: true,
          params: [tune.plev ?? 0.15, tune.pwet ?? 0.42, tune.pdark ?? 0.28, tune.pglow ?? 1.2],
        },
      });
  }
  return null;
}
