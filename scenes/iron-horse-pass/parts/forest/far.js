import { seamWeights, seamFit } from './farseam.js';
import { FAR } from '../../core/x/leaf/hosts.js';
import { valleyFar, valleySolid, VALLEY_FAR_IN, VALLEY_FAR_LIT } from './valleylook.js';

//
//
const DEF = {
  larch: [0.36, 0.235, 0.07],
  fir: [0.042, 0.068, 0.04],
  spruce: [0.04, 0.062, 0.038],
  pine: [0.055, 0.08, 0.045],
};
const TR = {
  larch: [0.4, 0.24, 0.06],
  fir: [0.032, 0.058, 0.016],
  spruce: [0.03, 0.055, 0.015],
  pine: [0.04, 0.065, 0.02],
};
const SPN = ['larch', 'fir', 'spruce', 'pine'];
import { coreFar, coreFarOn, coreFarStands } from './corefar/index.js';
//
//
const FIT = {
  flank: [0.5, 0.4],
  fill: [0.8, 1.0],
  w: [1.0, 1.25],
  front: [
    [0.653, 0.746, 1.356],
    [0.257, 0.346, 0.217],
  ],
  rear: [
    [2.926, 2.51, 0.761],
    [2.488, 3.024, 1.752],
  ],
};
const FIT_HULL = {
  flank: [0.5, 0.4],
  fill: [0.9, 1.0],
  w: [1.0, 1.25],
  front: [
    [1.78, 2.045, 4.049],
    [0.945, 1.223, 0.763],
  ],
  rear: [
    [1.386, 1.363, 3.166],
    [1.466, 1.598, 0.904],
  ],
};
const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(',')})`;

//
const FITTED = { larch: [0.2533, 0.1773, 0.0374], fir: [0.0474, 0.0736, 0.0313] };
//
export async function farMatch(ctx) {
  let own = null;
  try {
    const m = await import('./trees/index.js');
    if (typeof m.farHint === 'function') own = await m.farHint(ctx);
  } catch {}
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));
  return ['larch', 'fir'].map((s) => {
    const h = own?.[s] || (s === 'fir' ? own?.spruce || own?.pine : null),
      k = [1, 1, 1, 1];
    if (!h) return k;
    for (let i = 0; i < 3; i++) {
      if (h.albedo?.length >= 3) k[i] = lim(h.albedo[i] / FITTED[s][i], 0.35, 2.5);
      const g = typeof h.gain === 'number' ? h.gain : h.gain?.[i];
      if (g > 0) k[i] *= lim(g, 0.4, 2.5);
    }
    if (h.width > 0) k[3] = lim(h.width, 0.5, 1.5);
    return k.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  });
}

function shadeFns(ctx) {
  const w = ctx.commonWGSL || '';
  const att = /fn\s+sunAtt\s*\(/.test(w) ? 'sunAtt(p)' : '1.0';
  return `fn stfSun(p: vec3f) -> f32 { let v = terrainSunVis(p); if (v <= 0.001) { return 0.0; } return v * ${att}; }`;
}

//
function crownLight(trees, sun) {
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = sun[1] / hl,
    C = 5.5,
    W = 2000,
    O = 5500;
  const top = new Float32Array(W * W).fill(-1e4),
    den = new Float32Array(W * W);
  const cell = (u, v) => {
    const i = Math.floor((u + O) / C),
      j = Math.floor((v + O) / C);
    return i < 1 || j < 1 || i >= W - 1 || j >= W - 1 ? -1 : j * W + i;
  };
  for (const t of trees) {
    const k = cell(t.x * dx + t.z * dz, t.z * dx - t.x * dz);
    if (k < 0) continue;
    const h = t.y + t.height * 0.9,
      wgt = Math.min(2, ((t.radius * t.radius) / (C * C)) * 3.14);
    top[k] = Math.max(top[k], h);
    den[k] += wgt;
    if (t.radius > C * 0.8) for (const o of [1, -1, W, -W]) top[k + o] = Math.max(top[k + o], h - t.height * 0.4);
  }
  return trees.map((t) => {
    const u = t.x * dx + t.z * dz,
      v = t.z * dx - t.x * dz;
    let sh = t.y + t.height * 0.1,
      sh2 = sh;
    const k0 = cell(u, v);
    if (k0 < 0) return [0.3, 0.3];
    for (let i = 1; i <= 16; i++) {
      const k = k0 + i;
      if (k % W === 0) break;
      const drop = i * C * rise,
        o = top[k] - drop,
        o2 = Math.max(top[k + W], top[k - W]) - drop - t.height * 0.15;
      if (o > sh) sh = o;
      if (o2 > sh2) sh2 = o2;
    }
    let d = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) d += den[k0 + j * W + i] || 0;
    return [
      Math.min(0.95, Math.max(0.05, (0.7 * sh + 0.3 * sh2 - t.y) / t.height)),
      Math.min(0.99, 1 - Math.exp(-d / 25)),
    ];
  });
}

//
function seenCrowns(trees, shots) {
  const seen = new Uint8Array(trees.length).fill(shots.length ? 0 : 1);
  for (const sh of shots)
    for (const u of [0, 0.5, 1]) {
      const k = sh.keys[Math.round(u * (sh.keys.length - 1))],
        az = Math.atan2(k.q[2] - k.p[2], k.q[0] - k.p[0]);
      const half = Math.atan((Math.tan((k.fov * Math.PI) / 360) * 16) / 9) + 0.12,
        NB = Math.ceil((half * 2) / 0.004) + 1,
        hor = new Float32Array(NB).fill(-9);
      const D = new Float32Array(trees.length),
        Az = new Float32Array(trees.length),
        list = [];
      for (let i = 0; i < trees.length; i++) {
        const dx = trees[i].x - k.p[0],
          dz = trees[i].z - k.p[2];
        let a = Math.atan2(dz, dx) - az;
        a -= 6.283185 * Math.round(a / 6.283185);
        if (Math.abs(a) < half) {
          D[i] = Math.hypot(dx, dz);
          Az[i] = (a + half) / 0.004;
          list.push(i);
        }
      }
      const keysF = Float64Array.from(list, (i) => Math.floor(D[i] * 4) * 1048576 + i).sort();
      for (let j = 0; j < keysF.length; j++) list[j] = keysF[j] % 1048576;
      for (const i of list) {
        const t = trees[i],
          d = Math.max(1, D[i]),
          b = Az[i] | 0,
          y = t.y - k.p[1];
        if ((y + t.height) / d > hor[b] - 0.002) seen[i] = 1;
        const occ = (y + t.height * 0.5) / d,
          w = Math.min(20, (t.radius * 0.5) / d / 0.004);
        for (let j = Math.max(0, Math.round(Az[i] - w)); j <= Math.min(NB - 1, Math.round(Az[i] + w)); j++)
          if (occ > hor[j]) hor[j] = occ;
      }
    }
  return seen;
}

export async function farLayer(ctx, all, E) {
  if (!all.length) return {};
  all = coreFarStands(ctx, all, E);
  let trees = all;
  let M = null;
  try {
    M = await import('../../lib/materials/index.js');
  } catch {}
  const alb = SPN.map((s) => M?.ALBEDO?.[s] || DEF[s]),
    tr = SPN.map((s) => M?.TRANSMIT?.[s] || TR[s]);
  const bk = (s) => M?.BAKE?.[s] || { albedo: alb[SPN.indexOf(s)].slice(), transmit: tr[SPN.indexOf(s)].slice() };
  const bake = () => {
    //
    const cells = new Map();
    for (const t of trees) {
      if (!E.G.inside(t.x, t.z)) continue;
      const key = Math.floor(t.x / 40) * 1000 + Math.floor(t.z / 40) + (t.species === 'larch' ? 0 : 1e6);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { x: 0, y: 0, z: 0, h: 0, a: 0, n: 0, l: t.species === 'larch' }));
      c.x += t.x;
      c.y += t.y;
      c.z += t.z;
      c.h += t.height;
      c.a += 3.14 * t.radius * t.radius;
      c.n++;
    }
    const pos = [0, 1, 0],
      nor = [0, 1, 0],
      idx = [];
    for (let i = 0; i < 6; i++) {
      const a = i * 1.0472;
      pos.push(Math.cos(a), 0.15, Math.sin(a));
      nor.push(Math.cos(a), 0.3, Math.sin(a));
      idx.push(0, 1 + i, 1 + ((i + 1) % 6));
    }
    const g = [[], []];
    for (const c of cells.values()) {
      const r = Math.min(22, Math.sqrt(c.a / 3.14)),
        h = c.h / c.n;
      g[c.l ? 0 : 1].push(r, 0, 0, 0, h, 0, 0, 0, r, c.x / c.n, c.y / c.n, c.z / c.n);
    }
    return {
      meshes: g
        .map(
          (x, i) =>
            x.length && {
              positions: new Float32Array(pos),
              normals: new Float32Array(nor),
              indices: new Uint32Array(idx),
              ...bk(SPN[i]),
              coverage: i ? 0.75 : 0.6,
              transforms: new Float32Array(x),
            },
        )
        .filter(Boolean),
    };
  };
  //
  const trace = () => {
    const pos = [0, 1, 0],
      nor = [0, 1, 0],
      idx = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566;
      pos.push(Math.cos(a) * 0.8, 0.2, Math.sin(a) * 0.8);
      nor.push(Math.cos(a), 0.4, Math.sin(a));
      idx.push(0, 1 + ((i + 1) % 5), 1 + i);
    }
    const g = { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx) },
      L = [[], [], [], [], [], []];
    for (const t of trees) {
      const sp = SPN.indexOf(t.species);
      L[sp ? sp + 2 : Math.min(2, (t.hue * 3) | 0)].push(t.radius, 0, 0, 0, t.height, 0, 0, 0, t.radius, t.x, t.y, t.z);
    }
    const tint = [
      [0.95, 1.06, 0.96],
      [1.1, 1.0, 0.9],
      [0.97, 0.77, 0.83],
    ];
    return {
      meshes: L.map((x, i) => {
        const sp = i < 3 ? 0 : i - 2,
          k = i < 3 ? tint[i] : [1, 1, 1];
        const lc = !sp && M?.larchColor && M?.larchTrans;
        return (
          x.length && {
            ...g,
            positions: g.positions.slice(),
            albedo: lc ? M.larchColor(0.25 + 0.25 * i) : alb[sp].map((c, j) => c * k[j]),
            transmit: lc ? M.larchTrans(0.25 + 0.25 * i) : tr[sp].map((c, j) => c * k[j]),
            coverage: sp ? 0.85 : 0.7,
            transforms: new Float32Array(x),
          }
        );
      }).filter(Boolean),
    };
  };
  if (ctx.baking || !ctx.device) return { bakeInput: bake, traceInput: trace };
  const cfAll = coreFarOn(ctx) ? all : null;
  if (cfAll) all = trees = [];
  const shade = crownLight(all, ctx.layout.SUN_DIR);
  //
  let lit = shade;
  if (ctx.quality !== 'ref' && (ctx.param?.('ffull', 0) ?? 0) < 1) {
    const seen = seenCrowns(all, E.shots || []);
    trees = [];
    lit = [];
    all.forEach((t, i) => {
      if (seen[i] || (t.id * 0.7548777) % 1 < (t.x * t.x + t.z * t.z > 2.5e6 ? 0.35 : 0.6)) {
        trees.push(t);
        lit.push(shade[i]);
      }
    });
  }
  //
  const order = trees.map((t, i) => i),
    SEC = 16;
  //
  const eyes = (E.shots || [])
    .flatMap((s) => [s.keys[0], s.keys.at(-1)])
    .map((k) => [k.p[0], k.p[2], Math.tan((k.fov * Math.PI) / 360)]);
  const solidPx = ctx.param?.('fhull', ctx.quality === 'ref' ? 16 : 30) ?? 30;
  let solid = (t) => {
    let a = 1e9;
    for (const e of eyes) {
      const ex = e[0] - t.x,
        ez = e[1] - t.z,
        q = Math.sqrt(ex * ex + ez * ez) * e[2];
      if (q < a) a = q;
    }
    if (!eyes.length) a = Math.hypot(t.x, t.z) * 0.3;
    return ((t.h0 || t.height) * 540) / Math.max(a, 1) < solidPx * (0.9 + 0.2 * ((t.id * 0.37) % 1));
  };
  solid = valleySolid(ctx, E.shots, solidPx) || solid;
  const SPLIT = SEC * 8,
    sec = (t) =>
      (solid(t) ? SPLIT : 0) +
      (Math.floor((Math.atan2(t.z, t.x) / 6.2832 + 0.5) * SEC) % SEC) +
      SEC * Math.min(7, (Math.hypot(t.x, t.z) / 400) | 0);
  const keys = Int32Array.from(trees, sec);
  order.sort((a, b) => keys[a] - keys[b]);
  const data = new Float32Array(trees.length * 8),
    chunks = [],
    SW = ctx.forest ? seamWeights(ctx, E) : null;
  order.forEach((i, o) => {
    const t = trees[i],
      s = keys[i];
    let c = chunks.at(-1);
    if (!c || c.s !== s) chunks.push((c = { s, start: o, n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    c.n++;
    [t.x - 16, t.y - 2, t.z - 16].forEach((v, a) => {
      c.lo[a] = Math.min(c.lo[a], v);
    });
    [t.x + 16, t.y + t.height + 2, t.z + 16].forEach((v, a) => {
      c.hi[a] = Math.max(c.hi[a], v);
    });
    const sp = SPN.indexOf(t.species);
    //
    data.set(
      [
        t.x,
        t.y,
        t.z,
        t.height,
        t.radius,
        Math.min((t.id * 0.6180339) % 1, 0.9999) + (SW ? Math.round(SW(t) * 31) : 0),
        sp + t.hue * 0.99,
        Math.floor(lit[i][1] * 63) + lit[i][0],
      ],
      o * 8,
    );
    data[o * 8 + 7] += valleyFar(t);
  });
  const buf = ctx.buffer(data, 128);
  let fol = '';
  try {
    fol = M?.matWGSL?.(ctx, ['foliage']) || '';
  } catch {}
  if (!/fn matFoliageLight\(/.test(fol) || !/fn matFoliageCol\(/.test(fol)) fol = '';
  const light = fol
    ? /*wgsl*/ `
fn stfLight(a: vec3f, t: vec3f, n: vec3f, w: vec3f, s: f32, amb: vec3f, o: f32, x: f32) -> vec3f { return ${/fn matFLight0\(/.test(fol) ? 'matFLight0' : 'matFoliageLight'}(a, t, n, w, s, amb, o, x); }`
    : /*wgsl*/ `
struct MatFol { c: vec3f, t: vec3f, wax: f32 };
fn stfK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
fn stfLight(a: vec3f, t: vec3f, n: vec3f, w: vec3f, s: f32, amb: vec3f, o: f32, x: f32) -> vec3f {
  let c = dot(normalize(frame.camPos.xyz - w), frame.sunDir.xyz); let wl = saturate((dot(n, frame.sunDir.xyz) + 0.5) / 1.5);
  return (a + t * 0.8) * amb * o + frame.sunE.rgb * s * (a * mix(stfK(c), wl * 0.6, 0.3) + t * stfK(-c)) * exp(-((1.0 - o) * (2.2 + 1.5 * x) + (1.0 - wl) * (1.3 + 1.2 * x))); }`;
  const pick = (A, v) =>
    `select(select(select(${v3(A[3])}, ${v3(A[2])}, ${v} < 2.5), ${v3(A[1])}, ${v} < 1.5), ${v3(A[0])}, ${v} < 0.5)`;
  const GAIN = ((ctx.param?.('fgain', 3.0) ?? 3.0) / 3).toFixed(3),
    AMB = (ctx.param?.('famb', 1.15) ?? 1.15).toFixed(3);
  const FM = await farMatch(ctx),
    fm = `select(${v3(FM[1].slice(0, 3))}, ${v3(FM[0].slice(0, 3))}, larch)`;
  const fit = (c) => ({ ...c, w: [c.w[0] * FM[0][3], c.w[1] * FM[1][3]] });
  let cal = fit(FIT),
    sf = seamFit(ctx, false);
  //
  if (cfAll) {
    trees = cfAll;
    buf?.destroy?.();
    return {
      bakeInput: bake,
      traceInput: trace,
      ...coreFar(ctx, cfAll, E, {
        seen: seenCrowns,
        crownLight,
        SW,
        cal,
        sf,
        GAIN,
        AMB,
        fm,
        fol,
        light,
        FAR,
        shade: shadeFns(ctx),
        colFn: fol
          ? `var f: MatFol; let Bq = vec4f(0.0, B.y, 0.0, 0.0);
  if (larch) { f = matFoliageCol(MAT_larch, 0.15 + hue * 0.85, Bq.y); } else if (sp < 1.5) { f = matFoliageCol(MAT_fir, hue * 2.0 - 1.0, Bq.y); } else if (sp < 2.5) { f = matFoliageCol(MAT_spruce, hue * 2.0 - 1.0, Bq.y); } else { f = matFoliageCol(MAT_pine, hue * 2.0 - 1.0, Bq.y); }`
          : `var f = MatFol(${pick(alb, 'sp')} * mix(vec3f(1.0), mix(vec3f(0.8, 1.0, 1.0), vec3f(0.9, 0.7, 0.9), hue), select(0.0, 1.0, larch)), ${pick(tr, 'sp')}, select(0.9, 0.12, larch));`,
      }),
    };
  }
  const two = (a) => `select(${(+a[1]).toFixed(3)}, ${(+a[0]).toFixed(3)}, larch)`,
    pair = (a) => `select(${v3(a[1])}, ${v3(a[0])}, larch)`;
  const ref = ctx.quality === 'ref',
    NV = 6;
  const code =
    fol +
    light +
    FAR +
    /*wgsl*/ `
@group(1) @binding(0) var<storage, read> stfT: array<vec4f>;
${shadeFns(ctx)}
struct SFV { @builtin(position) pos: vec4f, @location(0) o: vec4f,
  @location(1) @interpolate(flat) A: vec4f, @location(2) @interpolate(flat) B: vec4f,
  @location(3) @interpolate(flat) hi: vec4f, @location(4) @interpolate(flat) lo: vec4f, @location(5) @interpolate(flat) am: vec4f,
  @location(6) @interpolate(flat) D: vec4f };
fn stfN(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SFV {
  let A = stfT[ii * 2u]; var B = stfT[ii * 2u + 1u];
  let sw = floor(B.y) / 31.0; B.y = B.y - floor(B.y);
  ${VALLEY_FAR_IN}
  let sp = floor(B.z); let hue = fract(B.z); let larch = sp < 0.5;
  let H = A.w * mix(1.0, ${two(sf.h)}, sw); let R = B.x * 1.15 * ${two(cal.w)} * mix(1.0, ${two(sf.w)}, sw); let base = select(0.0, 0.08, larch) + 0.06 * fract(B.y * 17.1);
  let foot = H * base; let mid = A.xyz + vec3f(0.0, 0.5 * (H + foot), 0.0);
  let toC = frame.camPos.xyz - mid; let dist = length(toC); let V = toC / dist;
  let rgt = normalize(vec3f(V.z, 0.0, -V.x) + vec3f(1e-5, 0.0, 0.0)); let up = cross(V, rgt);
  let hs = max(sqrt(max(1.0 - V.y * V.y, 0.0)), 0.15);
  // tapered outline hugging the crown: narrow tip and foot keep shaded pixels down
  let hh = 0.5 * (H - foot) * 1.04; let bulge = R * abs(V.y);
  var lut = array<vec2f, 6>(vec2f(-0.9, 0.0), vec2f(0.9, 0.0), vec2f(-1.3, 0.3), vec2f(1.3, 0.3), vec2f(-0.4, 1.0), vec2f(0.4, 1.0));
  let c = lut[vi]; let fl = saturate(abs(V.y) * 1.6 - 0.3); 
  let qx = c.x * mix(1.0, 1.25 / abs(c.x), fl) * R; let qy = mix(-hh * hs - bulge, hh * hs + bulge * 0.8, c.y);
  let off = rgt * qx + up * qy + V * R * 0.4;
  ${
    fol
      ? `var f: MatFol;
  if (larch) { f = matFoliageCol(MAT_larch, 0.15 + hue * 0.85, B.y); } else if (sp < 1.5) { f = matFoliageCol(MAT_fir, hue * 2.0 - 1.0, B.y); } else if (sp < 2.5) { f = matFoliageCol(MAT_spruce, hue * 2.0 - 1.0, B.y); } else { f = matFoliageCol(MAT_pine, hue * 2.0 - 1.0, B.y); }`
      : `
  var f = MatFol(${pick(alb, 'sp')} * mix(vec3f(1.0), mix(vec3f(0.8, 1.0, 1.0), vec3f(0.9, 0.7, 0.9), hue), select(0.0, 1.0, larch)), ${pick(tr, 'sp')}, select(0.9, 0.12, larch));`
  }
  let ag = ${two(cal.fill)};
  f.t *= ${fm}; let a = f.c * ${fm};
  let smp = A.xyz + vec3f(0.0, H * 0.85, 0.0);
  var hi = vec3f(0.0); var lo = vec3f(0.0);
  let sun = stfSun(smp);
  if (sun > 0.01) { let L = frame.sunDir.xyz; let fit = ${GAIN} * mix(${pair(cal.rear)}, ${pair(cal.front)}, saturate((dot(normalize(frame.camPos.xyz - smp), L) + 0.55) / 1.35)) * mix(vec3f(1.0), ${pair(sf.sun)}, sw);
    hi = stfLight(a, f.t, normalize(L + vec3f(0.0, 0.2, 0.0)), smp, sun, vec3f(0.0), 1.0, f.wax) * fit;
    lo = stfLight(a, f.t, normalize(vec3f(-L.x, 0.1, -L.z)), smp, sun, vec3f(0.0), 0.5, f.wax) * fit * ${two(cal.flank)} * mix(1.0, ${two(sf.flank)}, sw); }
  var am = stfLight(a, f.t, vec3f(0.0, 1.0, 0.0), smp, 0.0, ambientAvg(smp) * ${AMB} * ag, 1.0, f.wax) * mix(vec3f(1.0), ${pair(sf.amb)}, sw);
  ${VALLEY_FAR_LIT}
  let fpx = dist * frame.res.w * 2.0 / length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let k1 = saturate(R * 0.9 / fpx - 0.4);
  let o = off + vec3f(0.0, 0.5 * (H - foot), 0.0);
  return SFV(frame.viewProj * vec4f(mid + off, 1.0), vec4f(o, k1), vec4f(A.x, A.y + foot, A.z, 1.0 / (H - foot)), vec4f(R, B.y, select(0.0, 1.0, larch), 1.0 / max(fpx * 1.2, R * 0.08)),
    vec4f(hi, saturate((fract(B.w) * H - foot) / (H - foot))), vec4f(lo, floor(B.w) / 63.0 * 0.5), vec4f(am, sw), vec4f(-V, 1.0 / (hs * hs)));
}
fn stfProf(u: f32, l: f32) -> f32 { let x = saturate(u); let w = 1.0 - x; return mix(w * 1.08, sqrt(w) * (0.9 + 0.5 * saturate(x * 3.0)) * mix(1.0, w, 0.7), l) * saturate(u * 12.0 + 0.4); }
// one noise fetch per pixel: x = raggedness of the outline, y = light on the bough, z = gaps
fn stfBough(q: vec3f, sc: f32, lar: f32, seed: f32) -> vec3f {
  let p = vec3f(q.x, q.y + length(q.xz) * 0.6, q.z) * sc;
  let n = stfN(vec3f(p.x, p.y * mix(1.7, 1.2, lar), p.z) * 0.36 + seed * vec3f(13.7, 7.3, 3.1));
  let ph = fract((p.y + 0.22 * n.x + 0.15 * n.w) * mix(3.6, 2.4, lar) + seed * 9.0);
  let tier = mix(1.0, 0.75, lar); let lobe = mix(0.8, 1.1, lar);
  return vec3f((0.5 - ph) * 0.45 * tier + (n.x * 0.3 + n.w * 0.25) * lobe, (ph - 0.45) * 1.5 * tier + (n.w * 0.7 + n.z * 0.5) * lobe, n.y * 0.7 - n.w * 0.4 + (ph - 0.5) * tier);
}
@fragment fn fs(i: SFV) -> GOut {
  let d = i.D.xyz; let R = i.B.x; let lar = i.B.z; let inv = i.A.w; let dd = i.D.w;
  let s = -dot(i.o.xz, d.xz) * dd; let m = i.o.xyz + d * s; let lat = length(m.xz);
  // the widest part of the crown along this ray, which lies in front when seen from above
  let ihh = sqrt(dd);
  let front = saturate(-d.y * 2.0);
  let mf = m - d * (R * ihh * 0.6 * front);
  let r0 = R * max(stfProf(m.y * inv, lar), stfProf(mf.y * inv, lar) * 0.85 * min(1.0, front * 4.0));
  if (lat > r0 * 1.35) { discard; }
  let k1 = i.o.w * mix(1.0, select(${(+sf.grain[1]).toFixed(3)}, ${(+sf.grain[0]).toFixed(3)}, lar > 0.5), i.am.w); let sc = 1.0 / max(R, 2.0);
  let ch = sqrt(max(r0 * r0 - lat * lat, 0.0)) * ihh;
  let q = mix(m - d * ch, mf - d * ch * 0.3, front);
  let bq = stfBough(q, sc, lar, i.B.y) * k1;
  ${ref ? 'var b2 = stfBough(q * 2.3 + 1.7, sc, lar, i.B.y + 0.3) * k1; let bb = bq + b2 * 0.45;' : 'let bb = bq;'}
  let edge = r0 * (1.0 + bb.x * 0.85 - i.am.w * select(${(+sf.taper[1]).toFixed(3)}, ${(+sf.taper[0]).toFixed(3)}, lar > 0.5) * saturate(m.y * inv)) - lat;
  if (edge * i.B.w + 0.45 - max(bb.z - 0.5, 0.0) * mix(0.8, 1.6, lar) - x_leaf_farGap(lar > 0.5, max(bb.z + 0.2, 0.0) * 1.5) < 0.5 + 0.3 * (ign(i.pos.xy) - 0.5)) { discard; }
  let u = saturate(q.y * inv); let cl = bb.y;
  let nr = normalize(vec3f(q.x, 0.35 * r0 + 1e-3, q.z));
  let wl = saturate((dot(nr, frame.sunDir.xyz) + 0.4) / 1.4 + cl * 0.3);
  let outside = saturate((u - i.hi.w + cl * 0.07) * 5.0 + 0.5) * 0.95 + 0.05;
  let open = mix(0.45, 1.05, smoothstep(0.1, 0.9, u)) * (1.0 - i.lo.w * (1.0 - u)) * clamp(0.95 + 0.35 * cl, 0.45, 1.35);
  let w = i.A.xyz + q;
  let hard = wl * wl; var lit = hard;
  let turn = i.am.w * select(${(+sf.turn[1]).toFixed(3)}, ${(+sf.turn[0]).toFixed(3)}, lar > 0.5);
  if (turn > 0.0) { let vh = -normalize(d.xz + vec2f(1e-4)); let lh = normalize(frame.sunDir.xz + vec2f(1e-4)); let fd = normalize(lh - vh * dot(lh, vh) * 0.6 + lh * 0.15 + vec2f(1e-4));
    lit = mix(hard, smoothstep(0.35, 1.0, dot(q.xz / max(r0, 0.3), fd) + cl * 0.4 + (u - 0.5) * 0.4), turn); }
  var xc = (mix(i.lo.rgb, i.hi.rgb, lit) * outside + i.am.rgb * mix(0.5, 1.0, u)) * open;
  if (x_leaf_onF()) { xc = x_leaf_farC(xc, lar > 0.5, cl, u, i.B.y); }
  return makeOut(xc, w, w);
}`;
  const inView = (c, pl) => {
    for (const p of pl) {
      const x = p[0] > 0 ? c.hi[0] : c.lo[0],
        y = p[1] > 0 ? c.hi[1] : c.lo[1],
        z = p[2] > 0 ? c.hi[2] : c.lo[2];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
    }
    return true;
  };
  const bgl = ctx.device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }],
  });
  const bg2 = ctx.device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: buf } }] });
  const drawer = (nv, hull) => {
    const list = chunks.filter((c) => c.s >= SPLIT === hull);
    return (pass, view) => {
      let s = -1,
        n = 0;
      const flush = () => {
        if (n) pass.draw(nv, n, 0, s);
        n = 0;
      };
      for (const c of list) {
        if (!view.planes || inView(c, view.planes)) {
          if (!n) s = c.start;
          n += c.n;
        } else flush();
      }
      flush();
    };
  };
  ctx.addDrawable({
    label: 'stands-far',
    order: 1.5,
    code,
    topology: 'triangle-strip',
    bindGroupLayout: bgl,
    bindGroup: bg2,
    draw: drawer(NV, false),
  });
  //
  cal = fit(FIT_HULL);
  sf = seamFit(ctx, true);
  const code2 =
    fol +
    light +
    FAR +
    /*wgsl*/ `
@group(1) @binding(0) var<storage, read> stfT: array<vec4f>;
${shadeFns(ctx)}
struct SHV { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) c: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SHV {
  let A = stfT[ii * 2u]; var B = stfT[ii * 2u + 1u];
  let sw = floor(B.y) / 31.0; B.y = B.y - floor(B.y);
  ${VALLEY_FAR_IN}
  let sp = floor(B.z); let hue = fract(B.z); let larch = sp < 0.5; let H = A.w * mix(1.0, ${two(sf.h)}, sw); let R = B.x * 1.1 * ${two(cal.w)} * mix(1.0, ${two(sf.w)}, sw);
  // three crossed upright fins with a stepped outline; normals follow the crown they stand for
  let fin = vi / 9u; let tri = (vi % 9u) / 3u; let cn = vi % 3u; let ang = B.y * 6.283 + f32(fin) * 1.0472;
  let dir = vec3f(cos(ang), 0.0, sin(ang)); let jit = fract(sin(B.y * 71.0 + f32(fin) * 5.3) * 4375.85) - 0.5;
  let mid = select(0.42, 0.45, larch); let wm = select(0.6, 0.66, larch) * (1.0 + 0.3 * jit); let wb = select(1.0, 0.95, larch);
  var P: array<vec2f, 9>;
  P[0] = vec2f(-wb, 0.0); P[1] = vec2f(wb, 0.0); P[2] = vec2f(wm, mid); P[3] = P[0]; P[4] = P[2]; P[5] = vec2f(-wm, mid + jit * 0.1); P[6] = P[5]; P[7] = P[2]; P[8] = vec2f(jit * 0.2, 1.0);
  let pv = P[tri * 3u + cn]; let q = dir * (pv.x * R) + vec3f(0.0, pv.y * H, 0.0);
  let nr = normalize(dir * pv.x + vec3f(0.0, 0.45, 0.0));
${
  fol
    ? `var f: MatFol;
  if (larch) { f = matFoliageCol(MAT_larch, 0.15 + hue * 0.85, B.y); } else if (sp < 1.5) { f = matFoliageCol(MAT_fir, hue * 2.0 - 1.0, B.y); } else if (sp < 2.5) { f = matFoliageCol(MAT_spruce, hue * 2.0 - 1.0, B.y); } else { f = matFoliageCol(MAT_pine, hue * 2.0 - 1.0, B.y); }`
    : `
  var f = MatFol(${pick(alb, 'sp')} * mix(vec3f(1.0), mix(vec3f(0.8, 1.0, 1.0), vec3f(0.9, 0.7, 0.9), hue), select(0.0, 1.0, larch)), ${pick(tr, 'sp')}, select(0.9, 0.12, larch));`
}
  let ag = ${two(cal.fill)};
  f.t *= ${fm}; let a = f.c * ${fm};
  let smp = A.xyz + vec3f(0.0, H * 0.85, 0.0);
  var hi = vec3f(0.0); var lo = vec3f(0.0);
  let sun = stfSun(smp);
  if (sun > 0.01) { let L = frame.sunDir.xyz; let fit = ${GAIN} * mix(${pair(cal.rear)}, ${pair(cal.front)}, saturate((dot(normalize(frame.camPos.xyz - smp), L) + 0.55) / 1.35)) * mix(vec3f(1.0), ${pair(sf.sun)}, sw);
    hi = stfLight(a, f.t, normalize(L + vec3f(0.0, 0.2, 0.0)), smp, sun, vec3f(0.0), 1.0, f.wax) * fit;
    lo = stfLight(a, f.t, normalize(vec3f(-L.x, 0.1, -L.z)), smp, sun, vec3f(0.0), 0.5, f.wax) * fit * ${two(cal.flank)} * mix(1.0, ${two(sf.flank)}, sw); }
  var am = stfLight(a, f.t, vec3f(0.0, 1.0, 0.0), smp, 0.0, ambientAvg(smp) * ${AMB} * ag, 1.0, f.wax) * mix(vec3f(1.0), ${pair(sf.amb)}, sw);
  ${VALLEY_FAR_LIT}
  let u = q.y / H; let enc = floor(B.w) / 63.0 * 0.5;
  let wl = saturate((dot(nr, frame.sunDir.xyz) + 0.4) / 1.4);
  let outside = saturate((u - fract(B.w)) * 4.0 + 0.5) * 0.95 + 0.05;
  let open = mix(0.55, 1.05, smoothstep(0.0, 0.9, u)) * (1.0 - enc * (1.0 - u));
  let w = A.xyz + q;
  var xc = (mix(lo, hi, select(pow(max(wl * wl, 1e-4), mix(1.0, ${two(sf.turn.map((v) => 1 + 1.5 * v))}, sw)), wl * wl, sw <= 0.0) * 0.9) * outside + am * mix(0.5, 1.0, u)) * open;
  if (x_leaf_onF()) { xc = x_leaf_farC(xc, larch, jit, u, B.y); }
  return SHV(frame.viewProj * vec4f(w, 1.0), w, xc);
}
@fragment fn fs(i: SHV) -> GOut { return makeOut(i.c, i.w, i.w); }`;
  ctx.addDrawable({
    label: 'stands-far',
    order: 1.5,
    code: code2,
    bindGroupLayout: bgl,
    bindGroup: bg2,
    draw: drawer(27, true),
  });
  return { bakeInput: bake, traceInput: trace, dispose: () => buf.destroy() };
}
