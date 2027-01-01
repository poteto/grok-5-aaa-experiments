//
import { SLOTS, MAIN, ATMO, BAKE, FILTER, MIP, MAIN_FAR, BAKE_FAR } from './shader.js';
import { EARTH } from './settings.js';
import { NOISE_BAKE, NOISE_MIP } from './fractal.js';
import { fitMirror, mirrorUniforms, MIRROR, TOEQ, VISOR } from './mirror.js';
import { prepareWorld, buildWorld } from './earth/world.js';
import { raise, groundOf, composeFar, packFar, gentle, farOf, HOLD } from './earth/far.js';
import { D2R, dot, mad, mul, cross, len, norm, clamp, rot, perp, merge, camBasis } from './util.js';

const AT = Object.fromEntries(SLOTS.map((n, i) => [n, i * 4]));
const TU = () => GPUTextureUsage;

async function load(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('outside look: cannot load ' + url);
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  // planar channels, delta coded along x
  const n = b.length / 4,
    w = Math.round(Math.sqrt(n)),
    o = new Uint8Array(b.length);
  for (let c = 0; c < 4; c++)
    for (let y = 0; y < w; y++) {
      let v = 0,
        k = y * w;
      const src = c * n;
      for (let x = 0; x < w; x++, k++) {
        v = (v + b[src + k]) & 255;
        o[k * 4 + c] = v;
      }
    }
  return o;
}
async function module_(device, code, label) {
  const m = device.createShaderModule({ code, label });
  const e = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length) {
    const L = code.split('\n');
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 5)
          .map((x) => `${x.lineNum}: ${x.message} | ${L[x.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return m;
}
const comp = (device, module, entryPoint) =>
  device.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module, entryPoint } });
const group = (device, p, list) =>
  device.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: list.map((resource, binding) => ({ binding, resource })),
  });

const NOISE = new WeakMap();
function noise(device) {
  if (NOISE.has(device)) return NOISE.get(device);
  const p = (async () => {
    const [mb, mm] = await Promise.all([
      module_(device, NOISE_BAKE, 'earth-noise'),
      module_(device, NOISE_MIP, 'earth-noise-mip'),
    ]);
    const [pb, pm] = await Promise.all([comp(device, mb, 'bake'), comp(device, mm, 'mip')]);
    const N = 2048,
      n = 12,
      t = device.createTexture({
        size: [N, N],
        format: 'rgba16float',
        mipLevelCount: n,
        usage: TU().TEXTURE_BINDING | TU().STORAGE_BINDING | TU().COPY_SRC,
      });
    const v = (m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const enc = device.createCommandEncoder(),
      c = enc.beginComputePass();
    c.setPipeline(pb);
    c.setBindGroup(0, group(device, pb, [v(0)]));
    c.dispatchWorkgroups(N / 8, N / 8);
    c.setPipeline(pm);
    for (let m = 1; m < n; m++) {
      c.setBindGroup(0, group(device, pm, [v(m - 1), v(m)]));
      const k = Math.ceil(Math.max(1, N >> m) / 8);
      c.dispatchWorkgroups(k, k);
    }
    c.end();
    //
    const M = 128,
      lv = 4,
      rb = device.createBuffer({ size: M * M * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    enc.copyTextureToBuffer({ texture: t, mipLevel: lv }, { buffer: rb, bytesPerRow: M * 8 }, [M, M]);
    device.queue.submit([enc.finish()]);
    let low = null;
    try {
      await rb.mapAsync(GPUMapMode.READ);
      const u = new Uint16Array(rb.getMappedRange());
      low = new Float32Array(u.length);
      for (let i = 0; i < u.length; i++) {
        const h = u[i],
          ex = (h >> 10) & 31,
          fr = h & 1023;
        low[i] = (h & 32768 ? -1 : 1) * (ex ? (1 + fr / 1024) * 2 ** (ex - 15) : (fr / 1024) * 2 ** -14);
      }
      rb.unmap();
    } catch (err) {
      low = null;
    }
    rb.destroy();
    return { t, low, M };
  })();
  NOISE.set(device, p);
  return p;
}

const SHARED = new WeakMap();
export function prepare(device, base = new URL('./assets/', import.meta.url)) {
  if (SHARED.has(device)) return SHARED.get(device);
  const p = (async () => {
    const [mM, mA, mB, mF, mP, w, d] = await Promise.all([
      module_(device, MAIN, 'earth'),
      module_(device, ATMO, 'earth-atmo'),
      module_(device, BAKE, 'earth-bake'),
      module_(device, FILTER, 'earth-filter'),
      module_(device, MIP, 'earth-mip'),
      load(new URL('weather.bin', base)),
      load(new URL('detail.bin', base)),
    ]);
    const nz = await noise(device);
    const [mirror, toeq] = await Promise.all([
      module_(device, MIRROR, 'earth-mirror').then((m) => comp(device, m, 'mirror')),
      module_(device, TOEQ, 'earth-eq').then((m) => comp(device, m, 'toeq')),
    ]);
    const visorEnv = await comp(device, await module_(device, VISOR, 'earth-visor'), 'visorEnv');
    const [main, atmo, bake, down, irr, mip] = await Promise.all([
      comp(device, mM, 'sky'),
      comp(device, mA, 'atmo'),
      comp(device, mB, 'bake'),
      comp(device, mF, 'down'),
      comp(device, mF, 'irr'),
      comp(device, mP, 'mip'),
    ]);
    const tex = (b) => {
      const n = Math.round(Math.sqrt(b.length / 4)),
        mips = Math.floor(Math.log2(n)) + 1;
      const t = device.createTexture({
        size: [n, n],
        format: 'rgba8unorm',
        mipLevelCount: mips,
        usage: TU().TEXTURE_BINDING | TU().COPY_DST | TU().STORAGE_BINDING,
      });
      device.queue.writeTexture({ texture: t }, b, { bytesPerRow: n * 4 }, [n, n]);
      const enc = device.createCommandEncoder(),
        cp = enc.beginComputePass(),
        v = (m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
      cp.setPipeline(mip);
      for (let m = 1; m < mips; m++) {
        cp.setBindGroup(0, group(device, mip, [v(m - 1), v(m)]));
        const k = Math.ceil(Math.max(1, n >> m) / 8);
        cp.dispatchWorkgroups(k, k);
      }
      cp.end();
      device.queue.submit([enc.finish()]);
      return t;
    };
    const F = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    return {
      mip,
      mirror,
      toeq,
      visorEnv,
      main,
      atmo,
      bake,
      down,
      irr,
      coarse: coarse(w),
      weather: tex(w),
      detail: tex(d),
      noise: nz.t,
      low: nz.low && { o: nz.low, N: nz.M },
      lin: device.createSampler(F),
      rep: device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 16 }),
    };
  })();
  SHARED.set(device, p);
  p.catch(() => SHARED.delete(device));
  return p;
}

const FARSH = new WeakMap();
function prepareFar(device) {
  if (FARSH.has(device)) return FARSH.get(device);
  const p = Promise.all([
    module_(device, MAIN_FAR, 'earth-far').then((m) => comp(device, m, 'sky')),
    module_(device, BAKE_FAR, 'earth-far-bake').then((m) => comp(device, m, 'bake')),
    module_(device, HOLD, 'earth-far-hold').then((m) => comp(device, m, 'level')),
  ]).then(([main, bake, hold]) => ({ main, bake, hold }));
  FARSH.set(device, p);
  p.catch(() => FARSH.delete(device));
  return p;
}
//
const wantsWorld = (K) =>
  !K.classic && (!K.far?.on || (+K.dusk || 0) > 0 || (K.sunEl != null && K.sunEl < 22 && K.duskAuto !== false));

/*                                                                                            */
function coarse(b) {
  const n = Math.round(Math.sqrt(b.length / 4)),
    N = 128,
    k = n / N,
    o = new Float32Array(N * N);
  for (let y = 0; y < n; y += 2)
    for (let x = 0; x < n; x += 2) {
      const i = (y * n + x) * 4;
      o[((y / k) | 0) * N + ((x / k) | 0)] += b[i] / ((255 * k * k) / 4);
    }
  return { N, o };
}

/*
 */
export function globeRadius(K, B) {
  let c = K.curve ?? 1;
  if (K.lens) c *= Math.min(1, K.lens / ((B.ty * 16) / 9));
  c = Math.max(c, K.minCurve ?? 0.5);
  const R = K.radius,
    h = K.altitude,
    t = gentle(K, (Math.sqrt((R + h) ** 2 - R * R) / R) * c); //
  const q = Math.sqrt(1 + t * t); //
  const mine = Math.abs(c - 1) < 1e-3 ? R : h / (q - 1);
  //
  return K.hostRadius ? Math.max(mine, K.hostRadius) : mine;
}

/*                                                                         */
export function place(K, B, L, H = B) {
  const R = globeRadius(K, B),
    D = R + K.altitude,
    dip = Math.acos(R / D),
    R0 = K.hostRadius || K.radius,
    dip0 = Math.acos(R0 / (R0 + K.altitude));
  let up = norm(K.up || [0, 1, 0]);
  //
  const limbY = (U, dp = dip) => {
    const hz = perp(B.f, U),
      r = mad(mul(hz, Math.cos(dp)), U, -Math.sin(dp)),
      z = dot(r, B.f);
    return z > 0.05 ? dot(r, B.u) / z / B.ty : dot(B.f, U) < 0 ? 9 : -9;
  };
  let target = K.horizon;
  if (target == null && !K.up) {
    const y = limbY(up, dip0);
    if (y < K.keep[0] || y > K.keep[1]) target = K.autoHorizon;
  }
  if (target != null && target !== false) {
    //
    const r = norm(mad(B.f, B.u, target * B.ty));
    let side = perp(B.u, r);
    if (K.roll) side = rot(side, r, K.roll * D2R);
    const a = Math.PI / 2 + dip; //
    up = norm(mad(mul(r, Math.cos(a)), side, Math.sin(a)));
  } else {
    if (K.roll) up = norm(rot(up, H.f, K.roll * D2R));
    //
    if (Math.abs(dip - dip0) > 1e-6 && K.holdLimb !== false) {
      const ax = cross(up, perp(H.f, up));
      if (len(ax) > 1e-4) up = norm(rot(up, norm(ax), dip0 - dip));
    }
  }
  //
  const L1 = K.light ? norm(K.light) : L;
  const el = Math.asin(clamp(dot(L1, up), -1, 1)),
    el2 = K.sunEl != null ? K.sunEl * D2R : clamp(el, K.minSun * D2R, K.maxSun * D2R);
  let hz = perp(L1, up);
  if (K.sunTurn) hz = rot(hz, up, K.sunTurn * D2R);
  const Le = norm(mad(mul(hz, Math.cos(el2)), up, Math.sin(el2)));
  //
  let fw = K.heading != null ? perp(rot(perp([1, 0, 0], up), up, K.heading * D2R), up) : perp(B.f, up);
  const bz = mul(fw, -1),
    bx = cross(up, bz);
  return { bx, by: up, bz, dip, R, L: Le, L0: L, el: el2, toE: (v) => [dot(v, bx), dot(v, up), dot(v, bz)] };
}

/*
 */
export function compose(K, G, B, C, hull, F) {
  const R = G.R,
    D = R + K.altitude,
    cc = K.altitude * (2 * R + K.altitude),
    tx = (B.ty * 16) / 9;
  const proj = (p) => {
    const d = [p[0] - B.p[0], p[1] - B.p[1], p[2] - B.p[2]],
      z = dot(d, B.f);
    return z > 0.1 ? [dot(d, B.r) / z / tx, dot(d, B.u) / z / B.ty, p[3] / z / B.ty] : null;
  };
  const discs = (hull || []).map(proj).filter(Boolean);
  const S = [];
  const NX = 24,
    NY = 14;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const x = ((i + 0.5) / NX) * 2 - 1,
        y = ((j + 0.5) / NY) * 2 - 1;
      const d = G.toE(norm(mad(mad(B.f, B.r, x * tx), B.u, y * B.ty)));
      const b = D * d[1],
        q = b * b - cc;
      if (q <= 0 || b > 0) continue;
      const t = cc / (-b + Math.sqrt(q)),
        p = [d[0] * t, D + d[1] * t, d[2] * t],
        n = norm(p);
      const mv = -dot(n, d);
      if (mv < 0.08) continue;
      const s = Math.hypot(n[0], n[2]),
        a = (Math.atan2(s, n[1]) * R) / Math.max(s, 1e-6);
      let near = 0,
        hid = false;
      for (const c of discs) {
        const e = Math.hypot(((x - c[0]) * 16) / 9, y - c[1]) - c[2];
        if (e < -0.03) {
          hid = true;
          break;
        }
        near = Math.max(near, 1 - clamp(e / 0.35));
      }
      if (!hid) S.push({ x, y, gx: n[0] * a, gy: n[2] * a, near });
    }
  if (S.length < 12) return { at: K.at || [0, 0], turn: 0 };
  const N = C.N,
    at = (u, v) => C.o[(((((v * N) | 0) % N) + N) % N) * N + (((((u * N) | 0) % N) + N) % N)];
  const fr = F && K.fractal > 0.5,
    fs = 1 / K.fractalKm;
  const fi = (u, v) => {
    const n = F.N;
    return ((Math.floor((v - Math.floor(v)) * n) % n) * n + (Math.floor((u - Math.floor(u)) * n) % n)) * 4;
  };
  const cover = (x, y) => {
    const c = at(x / K.weatherKm + 0.5, y / K.weatherKm + 0.5);
    if (!fr) return Math.min(1, c);
    const a = fi(x * fs + 0.13, y * fs + 0.71),
      wk = (220 * K.fractalKm) / 4200,
      wx = x + (F.o[a + 2] - 0.5) * wk,
      wy = y + (F.o[a + 3] - 0.5) * wk;
    const b = fi((0.8 * wx - 0.6 * wy) * fs * 4.3 + 1.02, (0.6 * wx + 0.8 * wy) * fs * 4.3 + 0.44);
    const f = 0.5 + (F.o[a] * 0.6 + F.o[b] * 0.4 - 0.5) * K.fractalOwn + (F.o[b + 1] - 0.5) * 0.26;
    const th = 0.5 + (0.5 - clamp(c * K.fractalLead + K.cover)) * K.fractalGain;
    return clamp((f - th + 0.03) / 0.15);
  };
  let seed = (K.seed ?? 1) * 9301 + 49297;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const want = K.compose ?? 0.32,
    val = new Float32Array(S.length);
  let best = { merit: -1e9, at: [0, 0], turn: 0 };
  for (let it = 0; it < 800; it++) {
    const ox = rnd(),
      oy = rnd(),
      turn = rnd() * Math.PI * 2,
      cs = Math.cos(turn),
      sn = Math.sin(turn);
    let sum = 0,
      sq = 0,
      nr = 0,
      nw = 0,
      mx = 0,
      my = 0,
      cx = 0,
      cy = 0,
      mid = 0;
    for (let i = 0; i < S.length; i++) {
      const s = S[i],
        v = cover(s.gx * cs - s.gy * sn + ox * K.weatherKm, s.gx * sn + s.gy * cs + oy * K.weatherKm);
      val[i] = v;
      sum += v;
      sq += v * v;
      nr += v * s.near;
      nw += s.near;
      mx += v * s.x;
      my += v * s.y;
      cx += s.x;
      cy += s.y;
      if (v > 0.15 && v < 0.6) mid++;
    }
    const n = S.length,
      mean = sum / n,
      sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
    const off = sum > 0 ? Math.hypot(mx / sum - cx / n, my / sum - cy / n) : 0;
    let merit = -4 * Math.abs(mean - want) + 3 * sd + 1.5 * Math.min(off, 0.5) - (0.5 * mid) / n;
    if (nw > 0.5) merit -= (K.clearSubject ?? 1.5) * (nr / nw - mean * 0.5);
    if (merit > best.merit) best = { merit, at: [ox * K.weatherKm, oy * K.weatherKm], turn, mean };
  }
  return best;
}

export async function createEarth(device, { film, want, aim, base, only, subject, hull, crew, sunE }) {
  const Ks = film.shots
    .map((s, i) => (only == null || i === only ? merge(EARTH, want(s, i) || {}) : null))
    .filter(Boolean);
  const fp = Ks.some((K) => farOf(K) && !wantsWorld(K))
    ? prepareFar(device).catch((e) => {
        console.error('outside look: far earth', e);
        return null;
      })
    : null;
  const P = await prepare(device, base),
    FP = await fp;
  let WX = null;
  if (Ks.some((K) => wantsWorld(K) || (fp && !FP && !K.classic)))
    try {
      WX = await prepareWorld(device, P.mip, P.noise, P.low);
    } catch (e) {
      console.error('outside look: earth world', e);
    }
  const shots = [];
  const run = (enc, p, list, x, y, z = 1, g) => {
    const c = enc.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, g || group(device, p, list));
    c.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8), z);
    c.end();
  };
  function setup(i, more) {
    const s = film.shots[i],
      w = want(s, i);
    shots[i]?.own.forEach((x) => x.destroy());
    shots[i] = null;
    if (!w && !more) return null;
    const K0 = merge(merge(EARTH, w || {}), more);
    const tm = s.start + s.duration / 2,
      c0 = film.cameraAt(tm),
      B = camBasis(aim ? aim(c0, 16 / 9) : c0);
    const L = norm(film.sunAt(tm).dir);
    //
    const ca = K0.placedAt != null ? film.cameraAt(s.start + clamp(K0.placedAt) * s.duration) : null;
    const G = place(K0, B, L, ca ? camBasis(aim ? aim(ca, 16 / 9) : ca) : B);
    const baked = !!WX && (wantsWorld(K0) || (!FP && !K0.classic)),
      K = baked || !FP ? K0 : raise(K0),
      V = K.farK ? groundOf(K, G) : null;
    const U = new Float32Array(SLOTS.length * 4),
      set = (k, v, a = 0) => {
        U.set(v, AT[k]);
        if (v.length === 3) U[AT[k] + 3] = a;
      };
    //
    const mu = Math.max(Math.sin(G.el), 0),
      Ec = mu + (Math.sqrt(mu) * 0.75 - mu) * 0.45;
    const meter = K.meter > 0 ? clamp(K.meter / Math.max(Ec * 0.8, 0.1), 0.5, 4) : 1;
    const str = clamp(s.sun?.strength ?? 1, 0.5, 2);
    //
    const ex = typeof s.exposure === 'number' && s.exposure > 0.2 && s.exposure < 4 ? s.exposure : 1;
    const gain = (K.gain * str) / Math.PI / Math.pow(ex, K.holdExposure ?? 0.7);
    set('bx', G.bx, K.altitude);
    set('by', G.by, G.R);
    set('bz', G.bz, gain);
    set('sun', G.toE(G.L), G.dip);
    set('sunT', G.toE(L), K.sunDisc);
    let M;
    if (V) {
      const ts = [0.5, 0.1, 0.3, 0.8].map((f) => s.duration * f),
        cams = ts.map((t) => {
          const c = film.cameraAt(s.start + t);
          return camBasis(aim ? aim(c, 16 / 9) : c);
        });
      let crewAt = null;
      try {
        crewAt = crew ? ts.map((t) => crew(t)) : null;
      } catch {}
      M = composeFar(K, G, V, cams, P.coarse, subject, crewAt, hull);
      const F = K.far;
      set('far0', [1, V.R, V.dip, V.ex]);
      set('far1', [F.cellKm, F.fineKm, F.gain, F.scatter]);
      set('far2', [F.crisp, F.relief, F.veil, F.bright]);
      set('far3', [V.sc, F.inner, F.sharp, F.pale]);
      set('far4', [F.calm, F.loose ?? 1, F.up || 0, 0]);
      set('far5', M.view, M.trim);
      packFar(M, set, F);
    } else M = K.at ? { at: K.at, turn: (K.turn || 0) * D2R } : compose(K, G, B, P.coarse, subject, P.low);
    set('map', [M.at[0], M.at[1], K.weatherKm, K.detailKm]);
    set('cl', [K.cover, K.meso, K.fine, K.thick]);
    set('cl2', [K.relief, K.shadow, K.cirrus, K.cloudKm]);
    set('cl3', [K.soft, K.breakup, K.fineW, K.deep]);
    set('sea', K.sea, K.glint);
    set('air', [K.haze, K.limb, K.rayleigh, K.mie]);
    set('air2', K.hazeTint, K.multi);
    set('misc', [K.stars, K.glintRough, meter, K.debug ? 1 : 0]);
    set('misc2', [K.albedo, K.ambient, K.forward, K.seaSky]);
    set('tone', [K.saturation, K.contrast, K.knee, 0]);
    set('drift', [0, 0, Math.cos(M.turn), Math.sin(M.turn)]);
    set('cl4', [K.warmth, K.selfShadow, K.cavity, 0]);
    set('sea2', K.sea2, K.seaVar);
    set('fr2', [K.softCloud, K.core, K.veil, K.grain]);
    set('fr3', [K.albLo, K.albRange, K.softRelief, K.topKm]);
    set('fr', [K.fractal, K.fractalKm, K.fractalOwn, K.fractalGain]);
    set('cl5', [K.mesoW, K.edge, K.toneVar, K.veilIn]);
    set('cl6', [K.fade, K.thin, K.fractalBlur, K.fractalLead]);
    set('envk', [K.envCover, K.envGain, K.envContrast, 0]);
    set('air3', [K.hazeNear, K.hazeReach, K.extinct, 0]);
    //
    const tl =
      Math.sqrt(G.R ** 2 + 2 * G.R * K.altitude + K.altitude ** 2 - G.R ** 2) /
      Math.sqrt(2 * K.radius * K.altitude + K.altitude ** 2);
    set('limb', [K.limbShape, K.limbKm * tl, K.limbGain, K.limbInner]);
    set('limb2', K.limbColor, K.hazeGrey);
    const own = [],
      keep = (x) => (own.push(x), x);
    const ub = keep(
      device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    );
    device.queue.writeBuffer(ub, 0, U);
    const use = TU().TEXTURE_BINDING | TU().STORAGE_BINDING;
    const aS = keep(device.createTexture({ size: [128, 320], format: 'rgba16float', usage: use })),
      aT = keep(device.createTexture({ size: [128, 320], format: 'rgba16float', usage: use }));
    const views = [
      { buffer: ub },
      P.lin,
      P.rep,
      P.weather.createView(),
      P.detail.createView(),
      aS.createView(),
      aT.createView(),
      P.noise.createView(),
    ];
    const enc = device.createCommandEncoder();
    run(enc, P.atmo, [views[0], views[5], views[6]], 128, 320);
    //
    const N = K.envSize,
      mips = Math.floor(Math.log2(N)) - 1;
    const env = keep(device.createTexture({ size: [N, N, 6], format: 'rgba16float', mipLevelCount: mips, usage: use }));
    const irr = keep(device.createTexture({ size: [16, 16, 6], format: 'rgba16float', usage: use }));
    const lv = (t, m, dimension) => t.createView({ dimension, baseMipLevel: m, mipLevelCount: 1 });
    let world = null;
    if (baked)
      try {
        const ts = [0.5, 0.06, 0.94, 0.28, 0.72].map((f) => s.duration * f),
          cams = ts.map((t) => {
            const c = film.cameraAt(s.start + t);
            return camBasis(aim ? aim(c, 16 / 9) : c);
          });
        let crewAt = null;
        try {
          crewAt = crew ? ts.map((t) => crew(t)) : null;
        } catch {}
        //
        const low = farOf(K),
          h0 = low ? K.far.from : K.altitude;
        world = buildWorld(device, WX, {
          K: low ? { ...K, altitude: h0 } : K,
          G: low ? { ...G, R: h0 / (1 / Math.cos(G.dip) - 1) } : G,
          cams,
          subject,
          crewAt,
          id: s.id,
          gain,
          keep,
          env,
          envN: N,
          hull,
        });
      } catch (e) {
        console.error('outside look: earth world for ' + s.id, e);
        world = null;
      }
    if (!world && V) {
      //
      const buf = (v, usage) => {
        const b = keep(device.createBuffer({ size: 16, usage: usage | GPUBufferUsage.COPY_DST }));
        device.queue.writeBuffer(b, 0, new Float32Array(v));
        return { buffer: b };
      };
      const probe = keep(device.createTexture({ size: [64, 64, 6], format: 'rgba16float', usage: use })),
        lvl = buf([1, 1, 1, 1], GPUBufferUsage.STORAGE);
      run(enc, FP.bake, [...views, lv(probe, 0, '2d-array'), buf([1, 1, 1, 1], GPUBufferUsage.STORAGE)], 64, 64, 6);
      run(
        enc,
        FP.hold,
        [
          probe.createView({ dimension: 'cube' }),
          P.lin,
          buf([...G.by, (K.far.shine || 0) / (gain / (K.envGain || 1))], GPUBufferUsage.UNIFORM),
          lvl,
        ],
        1,
        1,
      );
      run(enc, FP.bake, [...views, lv(env, 0, '2d-array'), lvl], N, N, 6);
    } else if (!world) run(enc, P.bake, [...views, lv(env, 0, '2d-array')], N, N, 6);
    for (let m = 1; m < mips; m++)
      run(enc, P.down, [lv(env, m - 1, 'cube'), P.lin, lv(env, m, '2d-array')], N >> m, N >> m, 6);
    const envV = env.createView({ dimension: 'cube' }),
      irrV = irr.createView({ dimension: 'cube' });
    run(enc, P.irr, [envV, P.lin, lv(irr, 0, '2d-array')], 16, 16, 6);
    device.queue.submit([enc.finish()]);
    //
    const t0 = G.toE(perp([1, 0, 0], G.by)),
      mc = Math.cos(M.turn),
      ms = Math.sin(M.turn),
      tr = [t0[0] * mc - t0[2] * ms, 0, t0[0] * ms + t0[2] * mc];
    let mir = null;
    //
    const O = K.mirror?.close
      ? { ...K.mirror, ...K.mirror.close, ...(more?.mirror || {}), beyond: K.mirror }
      : K.mirror;
    if (hull && O && O.on)
      try {
        const ts = [0.5, 0.08, 0.28, 0.72, 0.92].map((f) => s.duration * f),
          cams = ts.map((t) => {
            const c = film.cameraAt(s.start + t);
            return camBasis(aim ? aim(c, 16 / 9) : c);
          });
        const F = fitMirror(
          hull,
          cams,
          G,
          O,
          ts.map((t) => (crew ? crew(t) : [])),
        );
        if (F) {
          //
          const full = (sunE || str) / Math.PI,
            level = O.level * full;
          let hs = 0;
          for (const ch of String(s.id)) hs = (hs * 31 + ch.charCodeAt(0)) % 997;
          const { U: MU, Q, frame, calm } = mirrorUniforms(F, O, level, (O.seed || 1) + hs * 0.37, G, full, K, P.low);
          const U2 = U.slice(),
            at = (k, j, v) => {
              U2[AT[k] + j] = v;
            };
          if (V) {
            at('far0', 0, 0);
            at('map', 2, K0.weatherKm);
            at('map', 3, K0.detailKm);
            at('air', 0, K0.haze);
            at('air3', 0, K0.hazeNear);
            at('air3', 1, K0.hazeReach);
          }
          U2.set([1, 0, 0], AT.bx);
          U2.set([0, 1, 0], AT.by);
          U2.set([0, 0, 1], AT.bz);
          at('sunT', 3, 0);
          at('misc', 0, 0);
          at('sea', 3, 0);
          at('fr', 0, 1);
          at('fr', 1, K.fractalKm * (Q.scale ?? 1));
          at('fr', 2, K.fractalOwn * (Q.own ?? 0.8));
          at('fr', 3, Q.coverGain ?? 0.5);
          at('map', 0, M.at[0] + 1700 * ((hs % 7) / 7) + (Q.shift || 0));
          at('tone', 2, 4);
          const ub2 = keep(
            device.createBuffer({ size: U2.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
          );
          device.queue.writeBuffer(ub2, 0, U2);
          const mb = keep(
            device.createBuffer({ size: MU.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
          );
          device.queue.writeBuffer(mb, 0, MU);
          const n2 = O.size || 512,
            m2 = Math.floor(Math.log2(n2)) - 1;
          const tex = keep(
            device.createTexture({ size: [n2, n2, 6], format: 'rgba16float', mipLevelCount: m2, usage: use }),
          );
          const e2 = device.createCommandEncoder();
          run(e2, P.mirror, [{ buffer: ub2 }, ...views.slice(1), { buffer: mb }, lv(tex, 0, '2d-array')], n2, n2, 6);
          for (let m = 1; m < m2; m++)
            run(e2, P.down, [lv(tex, m - 1, 'cube'), P.lin, lv(tex, m, '2d-array')], n2 >> m, n2 >> m, 6);
          device.queue.submit([e2.finish()]);
          mir = { F, frame, calm, view: tex.createView({ dimension: 'cube' }), mips: m2, size: n2, level, full };
        }
      } catch (err) {
        console.warn('outside look: mirror', err);
      }
    let vis = null;
    const W = K.visorEnv;
    if (W && W.on) {
      const U2 = U.slice(),
        at = (k, j, v) => {
          U2[AT[k] + j] = v;
        };
      if (V) {
        at('far0', 0, 0);
        at('map', 2, K0.weatherKm);
        at('map', 3, K0.detailKm);
        at('air3', 0, K0.hazeNear);
        at('air3', 1, K0.hazeReach);
      }
      U2.set([1, 0, 0], AT.bx);
      U2.set([0, 1, 0], AT.by);
      U2.set([0, 0, 1], AT.bz);
      at('sunT', 3, 0);
      at('misc', 0, 0);
      at('sea', 3, 0);
      at('fr', 1, K.fractalKm * W.scale);
      at('fr', 2, W.own);
      at('fr', 3, 0.6);
      at('tone', 2, 4);
      at('air', 0, K0.haze * 0.6);
      const mk = (a) => {
        const b = keep(
          device.createBuffer({ size: a.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        );
        device.queue.writeBuffer(b, 0, a);
        return { buffer: b };
      };
      const WU = new Float32Array([
        W.cap * D2R,
        W.curve,
        W.reach,
        W.cover,
        ...W.sea,
        W.lead,
        ...W.cloud,
        W.gain,
        W.lo,
        W.hi,
        W.glow,
        W.glowW,
      ]);
      const n3 = W.size,
        m3 = 6,
        tex = keep(device.createTexture({ size: [n3, n3, 6], format: 'rgba16float', mipLevelCount: m3, usage: use }));
      const e3 = device.createCommandEncoder();
      run(e3, P.visorEnv, [mk(U2), ...views.slice(1), mk(WU), lv(tex, 0, '2d-array')], n3, n3, 6);
      for (let m = 1; m < m3; m++)
        run(e3, P.down, [lv(tex, m - 1, 'cube'), P.lin, lv(tex, m, '2d-array')], n3 >> m, n3 >> m, 6);
      device.queue.submit([e3.finish()]);
      vis = { view: tex.createView({ dimension: 'cube' }), dip: W.cap * D2R };
    }
    if (K.layered) {
      //
      const Y = { ...K, ...K.sky };
      set('air2', Y.hazeTint, K.multi);
      set('limb', [K.limbShape, K.limbKm * tl, Y.limbGain, (K.limbInner * B.ty) / 0.4]);
      set('limb2', Y.limbColor, Y.hazeGrey);
      set('air4', [1, K.veilK, K.veilReach * B.ty * 2, K.tail]);
      set('air5', K.veilColor, K.limbPale);
      set('air6', K.tailColor, K.cloudCool);
    }
    return (shots[i] = {
      world,
      s,
      K,
      G,
      B,
      M,
      U,
      ub,
      own,
      views,
      pipe: V ? FP.main : P.main,
      envV,
      irrV,
      mips,
      gain,
      meter: (world || V) && K.fillMeter ? K.fillMeter : meter,
      mir,
      vis,
      track: [tr[0], tr[2]],
      cache: new WeakMap(),
    });
  }
  film.shots.forEach((s, i) => {
    if (only != null && i !== only) return;
    try {
      setup(i);
    } catch (e) {
      console.error('outside look: earth for ' + s.id, e);
      shots[i] = null;
    }
  });
  function render(enc, f) {
    const i = f.shotIndex ?? film.shotIndexAt(f.t),
      q = shots[i];
    if (!q) return false;
    if (q.world) {
      q.world.render(enc, f, (f.local ?? f.t - q.s.start) - q.s.duration / 2);
      return true;
    }
    const { U, K } = q,
      c = f.camera,
      w = f.width,
      h = f.height,
      ty = c.tanHalfY ?? Math.tan((c.fovY * D2R) / 2),
      T = f.targets;
    U.set(c.right, 0);
    U[3] = ty * (c.aspect || w / h);
    U.set(c.up, 4);
    U[7] = ty;
    U.set(c.forward, 8);
    U[11] = (2 * ty) / h;
    U[12] = w;
    U[13] = h;
    U[14] = c.jitter ? (-c.jitter[0] * 2) / w : 0;
    U[15] = c.jitter ? (c.jitter[1] * 2) / h : 0;
    const t = (f.local ?? f.t - q.s.start) - q.s.duration / 2;
    U[AT.drift] = q.track[0] * K.speed * t;
    U[AT.drift + 1] = q.track[1] * K.speed * t;
    device.queue.writeBuffer(q.ub, 0, U);
    let g = q.cache.get(T);
    if (!g) {
      g = group(device, q.pipe, [...q.views, T.views.depth, T.views.hdr]);
      q.cache.set(T, g);
    }
    run(enc, q.pipe, null, w, h, 1, g);
    return true;
  }
  /*                                                                            */
  async function equirect(i, w = 1024, o = {}) {
    const q = shots[i];
    if (!q) return null;
    const mir = o.kind === 'true' ? null : q.mir;
    const h = w >> 1,
      bytes = w * h * 16,
      view = mir ? mir.view : q.envV,
      size = mir ? mir.size : q.K.envSize;
    const g = o.kind === 'true' ? q.gain / (q.K.envGain || 1) : q.gain * 2;
    const E4 = new Float32Array(48);
    E4.set([w, h, Math.max(0, Math.log2((size * 4) / w)), mir ? -1 : g]);
    if (mir) E4.set(mir.frame, 4);
    const ub = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub, 0, E4);
    const sb = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
      rb = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    run(enc, P.toeq, [view, P.lin, { buffer: sb }, { buffer: ub }], w, h);
    enc.copyBufferToBuffer(sb, 0, rb, 0, bytes);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const src = new Float32Array(rb.getMappedRange()),
      data = new Float32Array(w * h * 3);
    for (let k = 0; k < w * h; k++) {
      data[k * 3] = src[k * 4];
      data[k * 3 + 1] = src[k * 4 + 1];
      data[k * 3 + 2] = src[k * 4 + 2];
    }
    rb.unmap();
    sb.destroy();
    rb.destroy();
    ub.destroy();
    return { width: w, height: h, data };
  }
  return {
    render,
    setup,
    shots,
    equirect,
    has: (i) => !!shots[i],
    glare: (i) => {
      const q = shots[i];
      return q && Math.asin(clamp(dot(q.G.L0, q.G.by), -1, 1)) < -q.G.dip ? 0 : 1;
    },
    dispose() {
      shots.forEach((q) => q?.own.forEach((x) => x.destroy()));
    },
  };
}
