import { movedBox, staged, tightPlanes } from '../../../core/eng/open-spread-cull.js';
import { woodFar } from '../open-wood-fill.js';
/*bk:*/ import * as __bk from '../../../core/eng/brisk-forest-kept.js';
/*kb*/ import { buildAtlas, TW, TH, MIPS, SPAN, GSPAN, NCON, NSINGLE, NGROUP, NTILE } from './atlas.js';
import { canopyField, CS } from './canopy.js';
import { coreOpts, coreStands, NONE } from './stands.js';
import { volumeWGSL } from './volume.js';
import { clamp, ss, ih } from '../snoise.js';
import { camera, keyAt } from '../vista.js';
import { treeSeat, hasSeams } from '../seams.js';
import * as FILM from '../../../vista/stage.js';

const SPN = ['larch', 'fir', 'spruce', 'pine'];
const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(',')})`;

export const KNOBS = {
  macro: 0.6,
  expo: 0.4,
  skyK: 0.6,
  lift: 0.1,
  tone: 0.2,
  turn: 0.55,
  turnL: 0.4,
  deep: 0.3,
  skySide: 0.45,
  vfill: 1.0,
  gain: 0.98,
  dim: 0.25,
  flank: 0.5,
  castK: 0.1,
  vL: 0.95,
  vC: 0.85,
  vA: 0.75,
  vwide: 1.04,
  vfull: 0.08,
  vtaper: 0.1,
  vrag: 1.1,
  vgrain: 1.1,
  vsoft: 0.05,
  width: 1.0,
  gwidth: 0.9,
  fill: 0.2,
  sunL: 0.57,
  sunC: 0.52,
  ambL: 0.8,
  ambC: 0.62,
  relief: 1.0,
  cut: 0.48,
  skyRel: 1.0,
  lod: -0.6,
  bias: 0.0,
  occ: 0.5,
  farK: -0.3,
  calm: 0.3,
  lsat: 1.05,
  csat: 1.0,
  lgold: 0.4,
  lvary: 0.4,
  vvary: 0.6,
  vopen: 0.05,
  dbg: 0,
};
const KN = Object.keys(KNOBS);

export function coreFarOn(ctx) {
  return ctx.quality !== 'ref' && +(ctx.param?.('cf_on', 1) ?? 1) > 0;
}
/*bk:export%20function%20coreFarStands*/ function __bk_coreFarStands /*kb*/(ctx, all, E) {
  return coreFarOn(ctx) ? coreStands(ctx, all, { ...E, shots: filmShots(E) }, coreOpts(ctx)) : all;
}

function screenSize(shots) {
  const eyes = [];
  for (const s of shots || [])
    for (let k = 0; k <= 6; k++) {
      const c = camera(keyAt(s, k / 6)),
        hl = Math.hypot(c.f[0], c.f[2]) || 1;
      eyes.push({
        x: c.p[0],
        z: c.p[2],
        th: c.th,
        fx: c.f[0] / hl,
        fz: c.f[2] / hl,
        half: Math.atan(c.tw) + 0.2,
        cs: Math.cos(Math.min(3.1, Math.atan(c.tw) + 0.3)),
      });
    }
  return (t) => {
    let a = 1e9;
    for (const e of eyes) {
      const dx = t.x - e.x,
        dz = t.z - e.z,
        d = Math.sqrt(dx * dx + dz * dz) || 1,
        q = d * e.th;
      if (q >= a) continue;
      if (d > 80) {
        const cs = (dx * e.fx + dz * e.fz) / d;
        if (cs < e.cs && d > 200) continue;
        if (Math.acos(clamp(cs, -1, 1)) > e.half + 10 / d) continue;
      }
      a = q;
    }
    return eyes.length ? (t.height * 540) / Math.max(a, 1) : (t.height * 540) / Math.max(1, Math.hypot(t.x, t.z) * 0.3);
  };
}

function filmShots(E, M = FILM) {
  const F = M.FILM_SHOTS,
    cam = M.filmCamera;
  if (!Array.isArray(F) || typeof cam !== 'function') return E.shots || [];
  const out = [];
  F.forEach((S, i) => {
    const keys = [],
      n = Math.max(4, Math.ceil((S.t1 - S.t0) / 0.5));
    for (let k = 0; k <= n; k++) {
      const t = S.t0 + 0.02 + ((S.t1 - S.t0 - 0.04) * k) / n;
      try {
        const c = cam(t);
        if (c?.position && c.target)
          keys.push({ t, p: Array.from(c.position), q: Array.from(c.target), fov: c.fovY || S.fov || 40 });
      } catch {}
    }
    if (keys.length) out.push({ i, t0: S.t0, t1: S.t1, keys });
  });
  return out.length ? out : E.shots || [];
}

function shotFinder(shots) {
  const ALL = 0x7fffffff,
    segs = [];
  shots.forEach((s, i) =>
    s.keys.forEach((k, j) => {
      const n = s.keys[Math.min(j + 1, s.keys.length - 1)],
        A = k.p,
        B = n.p,
        f = camera(k).f,
        g = camera(n).f;
      const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      segs.push({ i, A, d, L: d[0] * d[0] + d[1] * d[1] + d[2] * d[2], f, g, a: k.fov, b: n.fov });
    }),
  );
  return (v) => {
    if (!v || v.kind !== 'main' || !v.camPos || !v.viewProj) return ALL;
    const p = v.camPos,
      m = v.viewProj,
      ml = Math.hypot(m[3], m[7], m[11]) || 1,
      fx = m[3] / ml,
      fy = m[7] / ml,
      fz = m[11] / ml,
      fov = v.fovY * 57.2958;
    let best = 1e9,
      bit = ALL;
    for (const s of segs) {
      const A = s.A,
        d = s.d,
        x = p[0] - A[0],
        y = p[1] - A[1],
        z = p[2] - A[2];
      if (Math.abs(x) + Math.abs(z) > 400) continue;
      const u = s.L > 1e-6 ? clamp((x * d[0] + y * d[1] + z * d[2]) / s.L, 0, 1) : 0;
      const r = Math.hypot(x - d[0] * u, y - d[1] * u, z - d[2] * u);
      if (r > 8) continue;
      const df = Math.abs(fov - (s.a + (s.b - s.a) * u)) || 0;
      if (df > 5) continue;
      const gx = s.f[0] + (s.g[0] - s.f[0]) * u,
        gy = s.f[1] + (s.g[1] - s.f[1]) * u,
        gz = s.f[2] + (s.g[2] - s.f[2]) * u;
      const c = (gx * fx + gy * fy + gz * fz) / (Math.hypot(gx, gy, gz) || 1);
      if (c < 0.95) continue;
      const e = r + 2 * df + 200 * (1 - c);
      if (e < best) {
        best = e;
        bit = 1 << s.i;
      }
    }
    return bit;
  };
}

/*bk:export%20function%20coreFar*/ function __bk_coreFar /*kb*/(ctx, all, E, K) {
  const t0 = performance.now(),
    O = coreOpts(ctx);
  const dev = ctx.device,
    P = (k, d) => +(ctx.param?.(k, d) ?? d);
  /*bk:*/ const { t1, atlas, t2, idx, shots, per, data, chunks, nvol } = woodFar(
    ctx,
    ((o) =>
      o.idx ? o : { ...o, t1: t0, t2: t0, idx: { length: o.n }, atlas: o.atlas || buildAtlas(P('cf_keep', 0.6)) })(
      __bk.call(
        'far',
        () => {
          /*kb*/ const near = (ctx.forest?.trees || []).filter((t) => !t.skip);
          let F = canopyField(all, near.concat(all), ctx.layout.SUN_DIR);
          let SL = K.crownLight(all, ctx.layout.SUN_DIR);
          const t1 = performance.now();
          const atlas = buildAtlas(P('cf_keep', 0.6));
          const t2 = performance.now();
          const idx = [];
          const film = filmShots(E);
          const seen = K.seen && P('ffull', 0) < 1 ? K.seen(all, film) : null;
          for (let i = 0; i < all.length; i++) {
            const t = all[i];
            if (!seen || seen[i] || (t.id * 0.7548777) % 1 < (t.x * t.x + t.z * t.z > 2.5e6 ? 0.35 : 0.6)) idx.push(i);
          }
          const vpx = O.vol,
            shots = film.slice(0, 30),
            per = O.perShot > 0 && shots.length > 1;
          const sizes = per ? shots.map((s) => screenSize([s])) : [screenSize(shots)];
          const px = new Float32Array(all.length);
          let MK = new Int32Array(all.length);
          const lims = sizes.map((_, j) => (per && shots[j].t0 < 20 ? Math.max(vpx, O.volEarly) : vpx));
          for (const i of idx) {
            const t = all[i],
              lim = 0.9 + 0.2 * ((t.id * 0.37) % 1);
            for (let j = 0; j < sizes.length; j++) {
              const p = sizes[j](t);
              if (p > px[i]) px[i] = p;
              if (vpx > 0 && p > lim * lims[j]) MK[i] |= 1 << j;
            }
          }
          const subK = O.sub,
            T = ctx.terrain,
            Q = ctx.forest?.valley,
            H0 = Q?.groundAt || T?.heightAt;
          let PX = px;
          if (subK > 0 && H0) {
            const seat = T && hasSeams(ctx);
            const n0 = all.length,
              extra = [],
              ef = [],
              es = [],
              ep = [],
              em = [];
            for (const i of idx) {
              const t = all[i],
                f = i * CS,
                dens = F[f + 4],
                cf = t.cf || NONE;
              if (!cf[4] || cf[3] || dens < 0.4 || t.height < 10 || (seen && !seen[i]) || px[i] < 12) continue;
              if (ih(t.id, 71, 1) > subK * ss(0.4, 0.75, dens) * (0.3 + 1.3 * cf[6])) continue;
              const a = ih(t.id, 73, 2) * 6.2832,
                d = 3.5 + 3 * ih(t.id, 79, 3),
                x = t.x + Math.cos(a) * d,
                z = t.z + Math.sin(a) * d;
              const y = H0(x, z) + (t.y - H0(t.x, t.z));
              if (!(Math.abs(y - t.y) < 5)) continue;
              const h = t.height * (0.5 + 0.25 * ih(t.id, 83, 4));
              if (Q?.fits && Q.owns?.(x, z) && !Q.fits(x, y, z, h)) continue;
              const e = {
                x,
                y,
                z,
                id: t.id * 3 + 1000003,
                species: t.species,
                height: h,
                radius: (t.radius || t.height * 0.2) * 0.85,
                hue: t.hue,
                s2f: t.s2f,
                fill: t.fill,
                skip: true,
                sub: 1,
                src: t.src || t,
                cf: [cf[0] * 0.95, cf[1], cf[2], 0, 0, cf[5], cf[6]],
              };
              if (seat) {
                e.y = H0(x, z) - 1;
                const s = treeSeat(ctx, e);
                if (s == null) continue;
                e.y = s;
              }
              extra.push(e);
              ef.push(Math.min(1, F[f] + 0.35), -0.6, F[f + 2], F[f + 3] * 0.85, dens, F[f + 5]);
              es.push([Math.min(0.95, SL[i][0] + 0.3), SL[i][1]]);
              ep.push((px[i] * h) / t.height);
              em.push(MK[i]);
            }
            const F2 = new Float32Array(F.length + ef.length);
            F2.set(F);
            F2.set(ef, F.length);
            F = F2;
            PX = new Float32Array(n0 + ep.length);
            PX.set(px);
            PX.set(ep, n0);
            const M2 = new Int32Array(n0 + em.length);
            M2.set(MK);
            M2.set(em, n0);
            MK = M2;
            SL = SL.concat(es);
            all = all.concat(extra);
            for (let i = 0; i < extra.length; i++) idx.push(n0 + i);
          }
          const TS = 200,
            groups = new Map();
          for (const i of idx) {
            const t = all[i],
              tx = Math.floor(t.x / TS),
              tz = Math.floor(t.z / TS),
              k = ((tx + 512) * 1024 + tz + 512) * 1073741824 + MK[i];
            let g = groups.get(k);
            if (!g) groups.set(k, (g = { m: MK[i], r: Math.hypot((tx + 0.5) * TS, (tz + 0.5) * TS - 200), l: [] }));
            g.l.push(i);
          }
          const order = [...groups.values()].sort((a, b) => a.r - b.r || b.m - a.m);
          const STR = 20,
            data = new Float32Array(Math.max(1, idx.length) * STR),
            chunks = [];
          let o = 0,
            nvol = 0;
          for (const { m, l: g } of order) {
            const c = { start: o, n: g.length, m, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] },
              vol = m > 0;
            g.sort((a, b) => all[b].z - all[a].z);
            for (const i of g) {
              const t = all[i],
                f = i * CS,
                sp = Math.max(0, SPN.indexOf(t.species)),
                cf = t.cf || NONE;
              const r = t.radius || t.height * 0.2;
              c.lo[0] = Math.min(c.lo[0], t.x - 16);
              c.lo[1] = Math.min(c.lo[1], t.y - 2);
              c.lo[2] = Math.min(c.lo[2], t.z - 16);
              c.hi[0] = Math.max(c.hi[0], t.x + 16);
              c.hi[1] = Math.max(c.hi[1], t.y + t.height + 2);
              c.hi[2] = Math.max(c.hi[2], t.z + 16);
              const h1 = ih(t.id, 17, 3),
                h2 = ih(t.id, 29, 5),
                h3 = ih(t.id, 41, 7);
              const dens = F[f + 4];
              let v = (h1 * 8) | 0;
              const grp = cf[4] > 0 && ih(t.id, 53, 9) < O.cards;
              if (grp) v = NSINGLE + (cf[4] > 1 ? 2 + ((h1 * (NGROUP - 2)) | 0) : (h1 * 3) | 0);
              else if (dens < 0.35 && h3 < 0.6) v = [1, 3, 5, 0][(h1 * 4) | 0];
              else if (dens > 0.7 && h3 < 0.5) v = [2, 6, 4, 0][(h1 * 4) | 0];
              const tile = (sp ? 0 : NCON) + v;
              const sw = K.SW ? K.SW(t.src || t) : 0;
              const shade = clamp(SL[i][0] + (Math.min(0.95, F[f]) - SL[i][0]) * O.cast - 0.6 * cf[5], 0, 0.97);
              data.set(
                [
                  t.x,
                  t.y,
                  t.z,
                  t.height,
                  r,
                  Math.min((t.id * 0.6180339) % 1, 0.9999),
                  sp + clamp(t.hue ?? 0.5, 0, 1) * 0.99,
                  shade,
                  clamp(F[f + 1] + 1.5 * cf[5], -1.5, 1.5),
                  F[f + 2],
                  F[f + 3] * cf[2] * (1 + 0.6 * cf[5]),
                  dens,
                  F[f + 5],
                  tile + (h2 < 0.5 ? 32 : 0) + (grp ? 64 : 0),
                  sw,
                  SL[i][1] * 0.5,
                  cf[0],
                  cf[1],
                  cf[3],
                  clamp(+t.fill || 0, 0, 1.9),
                ],
                o * STR,
              );
              o++;
              if (vol) nvol++;
            }
            chunks.push(c);
          }
          /*bk:*/
          return { t1, atlas, t2, idx, shots, per, data, chunks, nvol };
        },
        [ctx, all, K, P, E, O],
      ),
    ),
    all.length ? all : __bk.trim('crowns', all),
    E,
  );
  /*kb*/ const buf = ctx.buffer(data, GPUBufferUsage.STORAGE);
  const tex = dev.createTexture({
    size: [TW, TH, NTILE],
    mipLevelCount: MIPS,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  atlas.levels.forEach((L, m) =>
    dev.queue.writeTexture({ texture: tex, mipLevel: m }, L, { bytesPerRow: (TW >> m) * 4, rowsPerImage: TH >> m }, [
      TW >> m,
      TH >> m,
      NTILE,
    ]),
  );
  const samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const U = new Float32Array(Math.ceil(KN.length / 4) * 4);
  KN.forEach((k, i) => (U[i] = P('cfk_' + k, KNOBS[k])));
  const ub = dev.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(ub, 0, U);
  const kn = (s) =>
    s.replace(/\$(\w+)/g, (m, k) => {
      const i = KN.indexOf(k);
      return i < 0 ? m : `cfU[${i >> 2}].${'xyzw'[i & 3]}`;
    });
  const { cal, sf, GAIN, AMB, fm } = K;
  const two = (a) => `select(${(+a[1]).toFixed(3)}, ${(+a[0]).toFixed(3)}, larch)`,
    pair = (a) => `select(${v3(a[1])}, ${v3(a[0])}, larch)`;
  const head =
    K.fol +
    K.light +
    K.FAR +
    K.shade +
    /*wgsl*/ `
@group(1) @binding(0) var<storage, read> cfT: array<vec4f>;
@group(1) @binding(1) var cfA: texture_2d_array<f32>;
@group(1) @binding(2) var cfS: sampler;
@group(1) @binding(3) var<uniform> cfU: array<vec4f, ${U.length / 4}>;
fn cfTint(S: vec4f, larch: bool) -> vec3f {
  let w = S.y;
  var t = select(vec3f(1.0 + 0.16 * w, 1.0 + 0.03 * w, 1.0 - 0.2 * w), vec3f(1.0 + 0.1 * w, 1.0 - 0.08 * w, 1.0 - 0.1 * w), larch) * S.x;
  if (S.z > 0.0) { t = mix(t, select(select(vec3f(1.25, 1.0, 1.25), vec3f(1.9, 1.0, 0.8), S.z > 0.75), vec3f(0.6, 0.65, 1.3), larch), 0.75); }
  return t;
}
` +
    kn(`
fn cfPack(S: vec4f, larch: bool) -> f32 { return select(0.0, 1.0, larch) + 2.0 * floor(saturate(S.y * 0.5 + 0.5) * 31.0 + 0.5) + 64.0 * floor(S.z * 2.0 + 0.5); }
fn cfGrade(c: vec3f, p: f32) -> vec3f {
  let q = u32(p + 0.5); let larch = (q & 1u) == 1u; let w = f32((q >> 1u) & 31u) / 15.5 - 1.0; let dead = f32(q >> 6u) * 0.5;
  let y = lum(c); var o = c; var s = $csat;
  if (larch) {
    let g = $lgold - w * 0.6 * $lvary;
    o = c * max(vec3f(1.0 - 0.12 * g, 1.0 + 0.14 * g, 1.0 - 0.05 * g), vec3f(0.2));
    o *= y / max(lum(o), 1e-5);
    s = $lsat * (1.0 + 0.15 * w * $lvary) * select(1.0, 0.35, dead > 0.25);
  } else if (dead > 0.25 && dead < 0.75) { o = mix(c, y * vec3f(1.1, 1.04, 0.96) * 1.25, 0.8); s = 1.0; }
  let y2 = lum(o);
  return max(y2 + (o - y2) * s, vec3f(0.0));
}`);
  const light = (gs, ga) => `
  ${K.colFn}
  let ag = ${two(cal.fill)};
  let tint = cfTint(S, larch) * ${fm};
  f.t *= tint; let a = f.c * tint;
  let smp = A.xyz + vec3f(0.0, H * 0.85, 0.0);
  var hi = vec3f(0.0); var lo = vec3f(0.0);
  let sun = stfSun(smp);
  let macroK = max(0.3, 1.0 + $macro * C.y) * max(0.4, 1.0 + $expo * C.x) * (1.0 + $tone * D.x) * $gain;
  if (sun > 0.01) { let L = frame.sunDir.xyz; let fit = ${GAIN} * mix(${pair(cal.rear)}, ${pair(cal.front)}, saturate((dot(normalize(frame.camPos.xyz - smp), L) + 0.55) / 1.35)) * mix(vec3f(1.0), ${pair(sf.sun)}, sw) * macroK * ${gs};
    hi = stfLight(a, f.t, normalize(L + vec3f(0.0, 0.2, 0.0)), smp, sun, vec3f(0.0), 1.0, f.wax) * fit;
    lo = stfLight(a, f.t, normalize(vec3f(-L.x, 0.1, -L.z)), smp, sun, vec3f(0.0), 0.5, f.wax) * fit * ${two(cal.flank)} * mix(1.0, ${two(sf.flank)}, sw) * $flank; }
  var am = stfLight(a, f.t, vec3f(0.0, 1.0, 0.0), smp, 0.0, ambientAvg(smp) * ${AMB} * ag, 1.0, f.wax) * mix(vec3f(1.0), ${pair(sf.amb)}, sw) * ${ga};
  am *= max(0.3, mix(1.0, C.z * 1.25, $skyK)) * (1.0 + $lift * (1.0 - sun)) * (1.0 + 0.5 * $tone * D.x);
  var shade = saturate(B.w + $castK * C.w);
  let vf = max(S.w * $vfill, $dim * select(1.0, 0.6, larch) * clamp(C.z * 1.2, 0.5, 1.5));
  if (vf > 0.0) { let vk = vf * (1.0 - saturate(sun * 2.0)); let vx = am * 1.8 * vk + a * frame.sunE.rgb * 0.01 * vk * vec3f(0.8, 0.95, 1.2);
    am += vx * 0.75; hi += vx * 1.3; lo += vx * 0.15; }
`;
  const volCode =
    head +
    kn(
      volumeWGSL(light('select($vC, $vL, larch)', '$vA'), two, sf, cal).replace(
        '$turn,',
        'select($turn, $turnL, larch),',
      ),
    );
  const code =
    head +
    kn(/*wgsl*/ `
struct CFV { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) w: vec3f,
  @location(2) @interpolate(flat) hi: vec4f, @location(3) @interpolate(flat) lo: vec4f, @location(4) @interpolate(flat) am: vec4f,
  @location(5) @interpolate(flat) q: vec4f, @location(6) @interpolate(flat) g: vec4f, @location(7) @interpolate(flat) m: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CFV {
  let A = cfT[ii * 5u]; let B = cfT[ii * 5u + 1u]; let C = cfT[ii * 5u + 2u]; let D = cfT[ii * 5u + 3u]; let S = cfT[ii * 5u + 4u];
  let sp = floor(B.z); let hue = fract(B.z); let larch = sp < 0.5; let sw = D.z;
  let grp = D.y > 63.5; let ty = D.y - select(0.0, 64.0, grp); let flip = ty > 31.5; let tile = ty - select(0.0, 32.0, flip);
  let H = A.w * mix(1.0, ${two(sf.h)}, sw); let R = B.x * select($width, $gwidth, grp) * ${two(cal.w)} * mix(1.0, ${two(sf.w)}, sw);
  let mid = A.xyz + vec3f(0.0, 0.5 * H, 0.0);
  let toC = frame.camPos.xyz - mid; let dist = length(toC); let V = toC / dist;
  let rgt = normalize(vec3f(V.z, 0.0, -V.x) + vec3f(1e-5, 0.0, 0.0));
  let up = normalize(mix(vec3f(0.0, 1.0, 0.0), cross(V, rgt), 0.6));
  var lut = array<vec2f, 6>(vec2f(-0.9, 0.0), vec2f(0.9, 0.0), vec2f(-1.0, 0.4), vec2f(1.0, 0.4), vec2f(-0.35, 1.0), vec2f(0.35, 1.0));
  var c = lut[vi];
  if (grp) { c.x = sign(c.x) * select(1.0, 0.85, c.y > 0.9); }
  let widen = 1.0 + $fill * C.w * (1.0 - c.y);
  let hw = R * select(${SPAN.toFixed(2)}, ${GSPAN.toFixed(2)}, grp) * widen;
  let P = A.xyz + rgt * (c.x * hw) + up * (c.y * H) + V * R * 0.3;
  let tu = select(c.x, -c.x, flip) * 0.5 + 0.5;
  ${light('select($sunC, $sunL, larch)', 'select($ambC, $ambL, larch)')}
  let L = frame.sunDir.xyz;
  let fpx = dist * frame.res.w * 2.0 / length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y));
  let small = saturate(1.0 - (H / fpx - 8.0) / 24.0);
  let ck = $calm * small; let mean = mix(lo, hi, 0.45); hi = mix(hi, mean, ck); lo = mix(lo, mean, ck); shade *= 1.0 - 0.6 * ck;
  let lod = max(0.0, log2(${TH}.0 * fpx / H) + $lod);
  let vh = normalize(V.xz + vec2f(1e-4)); let lh = normalize(L.xz + vec2f(1e-4));
  let hl = length(L.xz);
  let across = dot(lh, rgt.xz); let along = dot(lh, vh);
  let fd = normalize(vec2f(across * 1.15, along * 0.55) + vec2f(1e-4, 0.0));
  var o: CFV;
  o.pos = frame.viewProj * vec4f(P, 1.0); o.uv = vec4f(tu, 1.0 - c.y, lod, c.x); o.w = P;
  o.hi = vec4f(hi, shade); o.lo = vec4f(lo, D.w); o.am = vec4f(am, tile);
  o.q = vec4f(select(1.0, -1.0, flip), across * hl, along * hl, cfPack(S, larch));
  o.m = vec4f(fd, max(select($turn, $turnL, larch), sw * ${two(sf.turn)}), L.y);
  o.g = vec4f(B.y, small, sun, C.x);
  if ($dbg > 0.5) { o.hi = vec4f(vec3f(0.6, 0.1, 0.05), shade); }
  return o;
}
@fragment fn fs(i: CFV) -> GOut {
  let s = textureSampleLevel(cfA, cfS, i.uv.xy, i32(i.am.w), i.uv.z);
  if (s.r < $cut + 0.3 * (ign(i.pos.xy) - 0.5)) { discard; }
  if ($dbg > 0.5) { return makeOut(i.hi.rgb, i.w, i.w); }
  let u = 1.0 - i.uv.y; let lar = (u32(i.q.w + 0.5) & 1u) == 1u;
  let fk = 1.0 + $farK * i.g.y;
  let rel = (s.g - 0.52) * 2.0 * $relief * fk; let open = s.b; let face = clamp((s.a * 2.0 - 1.0) * i.q.x, -1.0, 1.0);
  let nz = sqrt(max(1.0 - face * face, 0.0));
  let nr = normalize(vec3f(face, 0.35, nz));
  let wl = saturate((dot(nr, vec3f(i.q.y, i.m.w, i.q.z)) + 0.4) / 1.4 + rel * 0.4 + $bias);
  let side = dot(vec2f(face, nz), i.m.xy);
  let lit = mix(wl * wl, smoothstep(0.35 - $vsoft, 1.0 - $vsoft, side + rel * 0.5 + (u - 0.5) * 0.4 + $bias), i.m.z);
  let outside = saturate((u - i.hi.w + rel * 0.09) * 5.0 + 0.5) * 0.95 + 0.05;
  let body = mix($deep, 1.05, smoothstep(0.1, 0.9, u)) * (1.0 - i.lo.w * (1.0 - u)) * clamp(0.95 + 0.45 * rel * $skyRel, 0.45, 1.35) * mix(1.0, 0.4 + 1.05 * open, $occ);
  let sky = mix(0.5, 1.0, u) * max(0.2, 1.0 + $skySide * clamp(side, -1.0, 1.0) * (1.0 - 0.6 * i.g.z));
  var xc = (mix(i.lo.rgb, i.hi.rgb, lit) * outside + i.am.rgb * sky) * body;
  if (x_leaf_onF()) { xc = x_leaf_farC(xc, lar, rel, u, i.g.x); }
  xc = cfGrade(xc, i.q.w);
  return makeOut(xc, i.w, i.w);
}`);
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: buf } },
      { binding: 1, resource: tex.createView({ dimension: '2d-array' }) },
      { binding: 2, resource: samp },
      { binding: 3, resource: { buffer: ub } },
    ],
  });
  const inView = (c, pl0, pl = tightPlanes(pl0)) => {
    const b = movedBox((c.owb ||= [...c.lo, ...c.hi]));
    for (const p of pl) {
      const x = p[0] > 0 ? b[3] : b[0],
        y = p[1] > 0 ? b[4] : b[1],
        z = p[2] > 0 ? b[5] : b[2];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
    }
    return true;
  };
  const st = {
    ...(ctx.forest?.coreFar || {}),
    n: idx.length,
    vol: nvol,
    fieldMs: Math.round(t1 - t0),
    atlasMs: Math.round(t2 - t1),
    totalMs: Math.round(performance.now() - t0),
  };
  const find0 = per ? shotFinder(shots) : () => 1,
    find1 = per && FILM.FILM_VIEWS ? shotFinder(filmShots(E, FILM.FILM_VIEWS.slots)) : find0,
    find = (v) => {
      const b = find0(v);
      return b === 0x7fffffff ? find1(v) : b;
    };
  let lastV = null,
    lastT = -1,
    bit = 1;
  if (per) st.perShot = shots.map((s, j) => chunks.reduce((a, c) => a + ((c.m >> j) & 1 ? c.n : 0), 0));
  [volCode, code].forEach((cd, j) => {
    const list = j ? chunks : chunks.filter((c) => c.m);
    if (!list.length) return;
    ctx.addDrawable({
      label: 'stands-far',
      order: 1.5,
      code: cd,
      topology: 'triangle-strip',
      bindGroupLayout: bgl,
      bindGroup: bg,
      draw: (pass, view) => {
        if (view !== lastV || view.t !== lastT) {
          lastV = view;
          lastT = view.t;
          bit = find(staged(view));
          st.bit = bit;
        }
        let s = -1,
          n = 0;
        const flush = () => {
          if (n) pass.draw(6, n, 0, s);
          n = 0;
        };
        for (const c of list) {
          if (((c.m & bit) !== 0) === !j && (!view.planes || inView(c, view.planes))) {
            if (n && s + n !== c.start) flush();
            if (!n) s = c.start;
            n += c.n;
          } else flush();
        }
        flush();
      },
    });
  });
  if (ctx.forest) ctx.forest.coreFar = st;
  globalThis.__coreFar = {
    st,
    set(o) {
      for (const k in o) {
        const i = KN.indexOf(k);
        if (i >= 0) U[i] = o[k];
      }
      dev.queue.writeBuffer(ub, 0, U);
    },
    get: () => Object.fromEntries(KN.map((k, i) => [k, U[i]])),
  };
  return {
    dispose: () => {
      buf.destroy();
      tex.destroy();
      ub.destroy();
    },
  };
}
/*bk:*/
export function coreFarStands(ctx, all, E) {
  return __bk.call('crowns', __bk_coreFarStands, [ctx, all, E], null, () => [
    all.length,
    all[0]?.x,
    all.at(-1)?.z,
    coreOpts(ctx),
    coreFarOn(ctx),
    ctx.param?.('ffull', 0),
    ctx.param?.('smdepth', 1300),
    ctx.param?.('smspare', 0),
    !!ctx.forest?.valley,
  ]);
}
/*kb*/ /*bk:*/
export function coreFar(...a) {
  const r = __bk_coreFar(...a);
  __bk.trimIn('crowns', a[1]);
  return r;
}
/*kb*/
