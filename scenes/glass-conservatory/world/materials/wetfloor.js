import * as PLAN from '../layout.js';
import * as CLOUDS from '../lighting/clouds.js';
import * as SRF from '../focus/surfaces/floor-wet.js';

const LOOK = { rest: 0.22, reach: 1.05, slab: 0.2, shine: 1.25, sheen: 0.7, dark: 0.9, level: 0.03, grain: 0.8 };
const f = (v) => (+v).toFixed(4),
  v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const TUNE = {
  A: `vec4f(${f(LOOK.rest)}, ${f(LOOK.reach)}, ${f(LOOK.slab)}, ${f(LOOK.shine)})`,
  B: `vec4f(${f(LOOK.sheen)}, ${f(LOOK.dark)}, ${f(LOOK.level)}, ${f(LOOK.grain)})`,
};

const { L, pathPoints, poolSD, CORRIDOR } = PLAN;
const RUNS = (CLOUDS.RUNS || []).filter((r) => Number.isFinite(r?.x) && Number.isFinite(r?.z));
const OPENS = CLOUDS.OPENS || { door: [0.35, 2.05, 9.0, 2.5], bays: [] };

function onPath(x, z) {
  let bi = 0,
    bd = 1e9;
  pathPoints.forEach((p, i) => {
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (d < bd) {
      bd = d;
      bi = i;
    }
  });
  const a = pathPoints[Math.max(0, bi - 4)],
    b = pathPoints[Math.min(pathPoints.length - 1, bi + 4)],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { d: bd, dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}

const SRC = [];
const add = (x, z, dir, len, wid, k, rings = 0, back = 1) => {
  const l = Math.hypot(...dir) || 1;
  SRC.push({ x, z, dir: [dir[0] / l, dir[1] / l], len, wid, k, rings, back });
};

{
  const [x0, x1, z] = OPENS.door,
    cx = (x0 + x1) / 2;
  add(cx, z + 0.1, [0.08, -1], 3.8, (x1 - x0) / 2 + 0.5, 1.1, 0, 0.3);
  add(cx, z, [0.0, -1.0], 1.9, (x1 - x0) / 2 + 0.1, 1.2, 1, 0.3);
}

for (const [z0, z1] of OPENS.bays || []) add(L.x1 - 0.4, (z0 + z1) / 2, [-0.6, -0.8], 2.6, (z1 - z0) / 2, 0.8);

const leaks = RUNS.filter((r) => !r.pool && poolSD(r.x, r.z) > 0);
for (const r of leaks) {
  const s = Math.min(1.15, Math.max(0.55, 0.4 + (r.n ?? 90) / 130)),
    P = onPath(r.x, r.z),
    narrow = r.z > CORRIDOR.shopZ;
  add(r.x, r.z, P.dir, (narrow ? 1.9 : 1.7) * s, (narrow ? 1.2 : 1.8) * s, 0.95 * Math.min(1, s + 0.2));
  add(r.x, r.z, P.dir, narrow ? 1.25 : 1.0, narrow ? 0.95 : 1.25, 1.45, 1);
}

for (const r of PLAN.ROOF_LEAKS || [])
  if (!leaks.some((q) => Math.hypot(q.x - r.x, q.z - r.z) < 1)) add(r.x + 0.5, r.z, [1, 0], 1.9, 1.1, 0.85);
for (const r of PLAN.LEAKS || []) {
  if (r.kind === 'vent-drip') add(r.x, r.z, onPath(r.x, r.z).dir, 2.2, 1.2, 0.9);
  else if (r.kind === 'hose') add(r.x, r.z, [-1, 0], 1.8, 0.9, 0.8);
}
{
  const T = CORRIDOR.tank;
  add(T.c[0] + T.size[0] / 2 - 0.2, T.c[1], [1, 0.15], 1.7, 1.2, 1.1);
}

add(CORRIDOR.end.x, CORRIDOR.end.z + 0.2, [0, 1], 1.5, 1.2, 0.95, 0, 0.3);

const FIELD = /* wgsl */ `
fn fwSrc(p: vec2f, c: vec2f, d: vec2f, e: vec2f, k: vec3f, o: vec2f) -> vec2f {
  let q = p - c; let a = dot(q, d); let b = dot(q, vec2f(-d.y, d.x));
  let r2 = vec2f(a / (e.x * select(1.0, k.z, a < 0.0)), b / e.y);
  let g = exp(-dot(r2, r2)) * k.x;
  return vec2f(max(o.x, g) + 0.25 * min(o.x, g), max(o.y, k.y * saturate(g * 1.6 - 0.3)));
}
fn fwIn(p: vec2f, reach: f32) -> vec2f {
  var o = vec2f(0.0);
  ${SRC.map((s) => `  o = fwSrc(p, ${v2(s.x, s.z)}, ${v2(...s.dir)}, ${v2(s.len, s.wid)} * reach, vec3f(${f(s.k)}, ${f(s.rings)}, ${f(s.back)}), o);`).join('\n')}
  return o;
}`;

const WET0 =
  FIELD +
  /* wgsl */ `
fn fwLookA() -> vec4f { return ${TUNE.A}; }
fn fwLookB() -> vec4f { return ${TUNE.B}; }
fn fwHash(r: f32, k: f32) -> f32 { return fract(sin(floor(r * 2048.0 + 0.5) * 0.1371 + k * 3.17) * 437.585) - 0.5; }
fn fwClay(wp: vec3f) -> f32 { return select(0.0, 1.0, wp.z < ${f(CORRIDOR.shopZ - 0.17)}); }
fn fwFloor(wp: vec3f, ex: vec4f, clay: f32, far: f32) -> vec4f {
  let A = fwLookA(); let B = fwLookB(); let rnd = ex.w;
  let p = wp.xz;
  let big = tnoise4(p * 0.16 + 0.37) - 0.5;
  let src = fwIn(p + big.xy * 1.8, A.y);
  let own = clamp((ex.z - 0.15) * 0.6, 0.0, 0.4);
  let water = src.x + own + (A.x) + B.z;
  let near = 1.0 - 0.75 * smoothstep(0.1, 0.6, far);
  let jit = fwHash(rnd, 1.0) * A.z * (1.0 - clay) * near;
  let ang = fwHash(rnd, 2.0) * 12.0;
  let mid = tnoise4(mat2x2f(0.8, 0.6, -0.6, 0.8) * p * mix(0.42, 0.3, clay) + 0.11) - 0.5;
  let dish0 = tnoise4(p * 0.62 + vec2f(ang, floor(rnd * 512.0) * 0.0173) * (1.0 - clay)) - 0.5;
  let dish = mix((tnoise4(p * 0.62) - 0.5), dish0, near);
  let fine = (tnoise4(p * 1.9 + 0.5) - 0.5) * (1.0 - 0.75 * far);
  let grit = (tnoise(p.yx * 6.0) - 0.5) * (1.0 - far);
  let low = clamp(-wp.y * 12.0, -0.1, 0.15) * (1.0 - clay) * near;
  let basin = big.z * 0.8 + mid.x * mix(1.0, 1.7, clay) + dish.x * 0.8 + jit + low;
  let lev0 = water + basin - 0.95 + clay * 0.05;
  let lev = lev0 + (fine.x * 0.4 + grit * 0.22) * B.w * mix(1.0, 0.6, clay);
  let e = 0.01 + 0.035 * far;
  let pool = smoothstep(-e, e, lev);
  let shore = water + basin * 0.75 - 0.5 + (fine.y * 0.4 + grit * 0.2) * B.w + mid.y * 0.5 + (fwHash(rnd, 5.0) * mix(0.4, 0.8, clay)) * A.z;
  let damp = max(pool, smoothstep(-0.06, 0.12, shore) * 0.7 + 0.3 * smoothstep(0.05, 0.45, shore));
  return vec4f(saturate(damp), pool, lev0, src.y);
}`;
export const WETFLOOR_WGSL = SRF.field(WET0);

const POST0 = /* wgsl */ `
if (up && si.n.y > 0.7) {
  let fclay = fwClay(wp);
  let fdist = length(wp - F.camPos.xyz);
  let ffar = smoothstep(4.0, 14.0, fdist);
  let W4 = fwFloor(wp, si.extra, fclay, ffar);
  let LB = fwLookB();
  let fdamp = W4.x * (1.0 - mk * 0.7); let fpool = W4.y * (1.0 - mk);
  alb = mix(alb, wetAlbedo(alb, 0.5 + 0.3 * fclay), max(fdamp * LB.y - wet * 0.8, 0.0));
  alb *= mix(0.88, 1.0, fdamp) * (1.0 - mix(0.45, 0.65, fclay) * fpool);
  let skin = saturate((W4.z + 0.45) * 2.5 + (0.5 - Q.h) * 2.0 * LB.w + (B.r - 0.5)) * fdamp * (1.0 - mk);
  let dry = max(rough, 0.62);
  rough = mix(dry, mix(0.5, 0.62, fclay), fdamp);
  rough = mix(rough, 0.38 + 0.12 * B.g, skin * saturate(LB.x * 1.6) * mix(1.0, 0.6, fclay));
  rough = mix(rough, 0.3, fpool);
  n = norm_safe(mix(n, norm_safe(vec3f(0.0, 1.0, 0.0) + (si.n - vec3f(0.0, 1.0, 0.0)) * 0.5), fpool * 0.9));
  spec *= 1.0 - 0.8 * fpool;
  s.model = vec4f(skin, fpool, 0.0, 5.0);
} else { s.model = vec4f(0.0, 0.0, 0.0, 5.0); }`;
export const WETFLOOR_POST = SRF.post(POST0);

const LIFT = 0.003;

function paverSheet(tris, P, C, E, I, nv0) {
  const G = 0.2,
    X0 = L.wx0 - 0.1,
    Z0 = L.wz0 - 0.1,
    NX = Math.ceil((L.wx1 - L.wx0 + 0.2) / G),
    NZ = Math.ceil((CORRIDOR.shopZ - L.wz0 + 0.3) / G);
  const top = new Float32Array(NX * NZ).fill(-9),
    ex = new Float32Array(NX * NZ * 3);
  for (const [X, Q, v] of tris) {
    const i = Math.floor((X[3 * v] - X0) / G),
      k = Math.floor((X[3 * v + 2] - Z0) / G);
    if (i < 0 || k < 0 || i >= NX || k >= NZ) continue;
    const c = k * NX + i;
    if (X[3 * v + 1] > top[c]) {
      top[c] = X[3 * v + 1];
      ex[3 * c] = Q[4 * v];
      ex[3 * c + 1] = Q[4 * v + 1];
      ex[3 * c + 2] = Q[4 * v + 2];
    }
  }
  const idx = new Int32Array((NX + 1) * (NZ + 1)).fill(-1);
  let nv = nv0;
  const vert = (i, k) => {
    const c0 = k * (NX + 1) + i;
    if (idx[c0] >= 0) return idx[c0];
    let h = -9,
      n = 0;
    const m = [0, 0, 0];
    for (let a = -1; a <= 0; a++)
      for (let b = -1; b <= 0; b++) {
        const u = i + a,
          w = k + b;
        if (u < 0 || w < 0 || u >= NX || w >= NZ) continue;
        const c = w * NX + u;
        if (top[c] < -8) continue;
        h = Math.max(h, top[c]);
        n++;
        for (let q = 0; q < 3; q++) m[q] += ex[3 * c + q];
      }
    P.push(X0 + i * G, h + LIFT, Z0 + k * G);
    C.push(1, 1, 1, 1);
    E.push(m[0] / n, m[1] / n, m[2] / n, 0.5);
    return (idx[c0] = nv++);
  };
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++)
      if (top[k * NX + i] > -8) {
        const a = vert(i, k),
          b = vert(i, k + 1),
          c = vert(i + 1, k + 1),
          d = vert(i + 1, k);
        I.push(a, b, c, a, c, d);
      }
  return nv;
}

function filmMesh(parts) {
  const P = [],
    C = [],
    E = [],
    I = [],
    pavers = [];
  let nv = 0;
  for (const part of parts) {
    if (part.mat !== 'pave' || part.instances) continue;
    const g = part.geometry;
    if (!g?.position || !g.extra || !g.color) continue;
    const map = new Int32Array(g.position.length / 3).fill(-1),
      X = g.position,
      N = g.normal,
      idx = g.index;
    const take = (v) => {
      if (map[v] >= 0) return map[v];
      P.push(X[3 * v], X[3 * v + 1] + LIFT, X[3 * v + 2]);
      C.push(g.color[4 * v], g.color[4 * v + 1], g.color[4 * v + 2], 1);
      for (let k = 0; k < 4; k++) E.push(g.extra[4 * v + k]);
      return (map[v] = nv++);
    };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2];
      if (Math.min(N[3 * a + 1], N[3 * b + 1], N[3 * c + 1]) < 0.7 || X[3 * a + 1] > 0.25) continue;
      if (X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2] < 3 * (CORRIDOR.shopZ - 0.17)) {
        if (X[3 * a + 1] < 0.05) pavers.push([X, g.extra, a], [X, g.extra, b], [X, g.extra, c]);
        continue;
      }
      I.push(take(a), take(b), take(c));
    }
  }
  if (pavers.length) nv = paverSheet(pavers, P, C, E, I, nv);
  if (!nv) return null;
  const N = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) N[3 * i + 1] = 1;
  return {
    position: new Float32Array(P),
    normal: N,
    uv: new Float32Array(nv * 2),
    color: new Float32Array(C),
    wind: new Float32Array(nv * 4),
    extra: new Float32Array(E),
    index: new Uint32Array(I),
  };
}

const CW = CLOUDS.CLOUD_WGSL || '',
  RINGS =
    /fn rainRings\(/.test(CW) && /fn rainNow\(/.test(CW)
      ? 'sl += rainRings(p, t, W4.w * rainNow() * still, dist) * pool * 0.8;'
      : '';
const QUIET = (PLAN.QUIET || []).map(([a, b]) => `(t >= ${f(a)} && t < ${f(b)})`).join(' || ') || 'false';
const FILM0 = /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn transparentShade(si: SurfaceIn) -> vec4f {
  let clay = fwClay(si.wp);
  var wp = si.wp - vec3f(0.0, ${LIFT.toFixed(4)}, 0.0);
  if (clay > 0.5) {
    let toE = F.camPos.xyz - si.wp; let vz = -dot(toE, F.camFwd.xyz); let sd = sDepth(si.fragCoord * F.viewport.zw);
    let gap = (sd - vz) * (toE.y / max(vz, 0.01));
    if (gap > 0.05 || gap < -0.02) { return vec4f(0.0); }
    wp = F.camPos.xyz - toE * (sd / max(vz, 0.01));
  }
  let dist = length(F.camPos.xyz - wp); let far = smoothstep(4.0, 14.0, dist);
  let W4 = fwFloor(wp, si.extra, clay, far); let A = fwLookA(); let B = fwLookB();
  let p = wp.xz; let t = si.time;
  let g4 = tnoise4(p * 1.7 + 0.3) - 0.5;
  let film = smoothstep(-0.05, 0.2, W4.z + 0.22 + g4.x * 0.7 * B.w) * W4.x * B.x * 0.3;
  let pool = W4.y;
  let wet = max(pool, film) * (1.0 - 0.7 * smoothstep(0.4, 0.9, si.extra.y));
  if (wet < 0.01) { return vec4f(0.0); }
  let rough = 1.0 - pool;
  let still = select(1.0, 0.0, ${QUIET});
  let g8 = tnoise4(p.yx * 1.3) - 0.5;
  var sl = g8.xy * 0.015 * pool + g4.zw * 0.12 * rough * (1.0 - 0.6 * far);
  ${RINGS}
  sl += vec2f(fwHash(si.extra.w, 3.0), fwHash(si.extra.w, 4.0)) * 0.012 * (1.0 - clay) * (1.0 - smoothstep(0.0, 0.4, far));
  let jt = hash12(si.fragCoord + F.camFwd.w * 7.3) - 0.5;
  let n = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let NoV = max(dot(n, si.v), 0.03);
  let Fr = min(0.025 + 0.975 * pow(1.0 - NoV, 4.0), 0.8);
  var R = reflect(-si.v, normalize(n + vec3f(si.v.x, 0.0, si.v.z) * jt * (0.012 + 0.08 * rough))); R.y = max(R.y, 0.03); R = normalize(R);
  var refl: vec3f;
  if (F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) { refl = reflectScene(si.wp + vec3f(0.0, 0.03, 0.0), R, 22); }
  else { refl = skyRadiance(R) * 0.6; }
  refl = min(refl, vec3f(16.0));
  refl /= 1.0 + luma(refl) * 0.05;
  let a = saturate(Fr * wet * A.w * mix(1.0, 1.15, clay));
  return vec4f(refl * a * 1.1, a);
}`;
const FILM = SRF.film(FILM0);

export function addFloorFilm(engine, parts, screen) {
  if (!/fn reflectScene\(/.test(screen) || !/fn sDepth\(/.test(screen)) return false;
  const geometry = filmMesh(parts);
  if (!geometry) return false;
  engine.addObject({
    name: 'puddles',
    geometry,
    layer: 'particle',
    sortKey: -1,
    noLod: true,
    noGI: true,
    castShadow: false,
    noCull: true,
    material: {
      kind: 'custom',
      name: 'puddle',
      wgsl: screen + WETFLOOR_WGSL + FILM,
      sceneCopy: true,
      noMerge: true,
      params: [0, 0, 0, 0],
    },
  });
  return true;
}
