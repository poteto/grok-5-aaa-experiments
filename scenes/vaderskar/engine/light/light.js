import { buildSky, SKY_MAP_WGSL } from './sky.js';
import { toHalf } from '../half.js';
import { COVER } from '../terrain.js';
import { SLICES } from './shade.js';

export const LIGHT_PARAMS = {
  'light.sun': { value: 1.08, min: 0, max: 3 },
  'light.ambient': { value: 1.0, min: 0, max: 3 },
  'light.ao': { value: 1.2, min: 0.5, max: 2.5 },
  'light.ambientSat': { value: 0.5, min: 0, max: 1.5 },
  'light.haze': { value: 1, min: 0, max: 20 },
  'light.hazeGain': { value: 1, min: 0, max: 2 },
  'light.shadows': { value: 1, min: 0, max: 1 },
  'light.shadowSoftness': { value: 1.1, min: 0.5, max: 6 },
  'light.penumbra': { value: 1.1, min: 0, max: 6 },
  'light.sunWarmth': { value: 0, min: -2, max: 3 },
  'light.hazeEase': { value: 1500, min: 100, max: 3000 },
  'light.hazeBlue': { value: 0.5, min: 0, max: 3 },
  'light.ambientCool': { value: 0, min: -1, max: 2 },
  'light.meter': { value: 0.6, min: 0, max: 1 },
};

export const LO = {
  sh: 0,
  casc: 36,
  cascInfo: 132,
  shadow: 156,
  air: 160,
  air2: 164,
  misc: 168,
  misc2: 172,
  clip: 176,
  gi: 180,
  ext: 212,
  sky: 276,
  shx: 308,
  brdf: 340,
  screen: 372,
  gi2: 404,
  gi3: 436,
  cv: 564,
  size: 628,
};

export const COVER_ALBEDO = {
  rock: [0.2, 0.19, 0.18],
  grass: [0.09, 0.12, 0.04],
  dry: [0.24, 0.2, 0.11],
  shrub: [0.06, 0.08, 0.04],
  forest: [0.05, 0.07, 0.04],
  path: [0.22, 0.19, 0.15],
  shore: [0.16, 0.15, 0.14],
  built: [0.15, 0.1, 0.08],
};

const sunTint = (w) => {
  const t = [Math.exp(0.1 * w), Math.exp(-0.01 * w), Math.exp(-0.16 * w)],
    l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  return t.map((v) => v / l);
};
const skyTint = (w) => {
  const t = [Math.exp(-0.12 * w), Math.exp(0.0), Math.exp(0.14 * w)],
    l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  return t.map((v) => v / l);
};
export async function createLight(E) {
  const { g, device, sun } = E;
  const EW = 128,
    EH = 64,
    MIPS = 6;
  const pre = await g.compute(
    'light/env',
    SKY_MAP_WGSL +
      `@in tex src; @in smp sm; @in uniform k: vec4f; @out tex dst: rgba16float;
  fn dirOf(uv: vec2f) -> vec3f {
    let az = (uv.x - 0.5) * TAU; var e = (0.5 - uv.y) * 2.0; e = sign(e) * e * e * 1.5707963;
    return vec3f(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  }
  @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
    let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; }
    let n = dirOf((vec2f(id.xy) + 0.5) / vec2f(sz)); let a = max(k.x * k.x, 0.01);
    let t = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.99), n)); let b = cross(n, t);
    var c = vec3f(0.0); var w = 0.0;
    for (var i = 0u; i < 96u; i++) {
      let u = (f32(i) + 0.5) / 96.0; let ph = f32(i) * 2.39996; let ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u));
      let st = sqrt(1.0 - ct * ct);
      let h = t * (cos(ph) * st) + b * (sin(ph) * st) + n * ct; let l = reflect(-n, h); let nl = dot(n, l);
      if (nl > 0.0) { c += textureSampleLevel(src, sm, vk_skyUV(l), 0.0).rgb * nl; w += nl; } }
    textureStore(dst, id.xy, vec4f(c / max(w, 1e-4), 1.0)); }`,
  );
  const sSky = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
  });
  const ks = Array.from({ length: MIPS }, (_, m) =>
    g.buf(16, GPUBufferUsage.UNIFORM, new Float32Array([m / (MIPS - 1), 0, 0, 0])),
  );
  const skies = new Map(),
    refSun = (E.suns && E.suns[0].dir) || sun.slice();
  const skyFor = (dir) => {
    const key = dir.map((v) => v.toFixed(4)).join();
    let S = skies.get(key);
    if (S) return S;
    const same = Math.hypot(dir[0] - refSun[0], dir[1] - refSun[1], dir[2] - refSun[2]) < 1e-3;
    const sky = buildSky(dir, { ...(E.look.sky || {}), ...(!same && { refSun }) });
    const skyTex = g.upload(sky.W, sky.H, sky.data, 'rgba16float'),
      env = g.tex(EW, EH, 'rgba16float', { mips: MIPS });
    if (device.vkLater)
      device.vkLater(pre.pipe, () =>
        g.run((e) => {
          const cp = e.beginComputePass();
          for (let m = 0; m < MIPS; m++)
            g.disp(cp, pre, pre.bind({ src: skyTex, sm: sSky, k: ks[m], dst: env.mip(m) }), EW >> m, EH >> m);
          cp.end();
        }),
      );
    else
      g.run((e) => {
        const cp = e.beginComputePass();
        for (let m = 0; m < MIPS; m++)
          g.disp(cp, pre, pre.bind({ src: skyTex, sm: sSky, k: ks[m], dst: env.mip(m) }), EW >> m, EH >> m);
        cp.end();
      });
    S = { sky, skyTex, env };
    skies.set(key, S);
    return S;
  };
  let cur = skyFor(sun),
    sky = cur.sky;
  const U = new Float32Array(LO.size),
    ubo = g.ubo(LO.size * 4);
  const L = {
    sky,
    U,
    ubo,
    sSky,
    textures: { vk_tSky: cur.skyTex.view, vk_tEnv: cur.env.view },
    sunColor: sky.sunColor.slice(),
    skyColor: sky.skyColor.slice(),
    exposure: 1,
    reflection: 0,
    hooks: [],
  };
  L.onUpdate = (fn) => L.hooks.push(fn);
  L.skyFor = (dir) => skyFor(dir).sky;
  const level = (dir) => {
    const S = skyFor(dir).sky,
      l = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return (
      l(S.sunColor) * (0.65 * Math.max(dir[1], 0) + 0.35 * Math.sqrt(Math.max(0, 1 - dir[1] * dir[1])) * 0.8) +
      l(S.skyColor)
    );
  };
  L.meter = (P) => {
    const k = P['light.meter'] ?? 0;
    if (!k || Math.hypot(sun[0] - refSun[0], sun[1] - refSun[1], sun[2] - refSun[2]) < 1e-3) return 1;
    return Math.min(1.25, Math.max(0.8, Math.pow(level(refSun) / level(sun), k)));
  };
  L.colorsFor = (dir, P) => {
    const S = skyFor(dir).sky,
      w = P['light.sunWarmth'],
      k = P['light.sun'],
      sat = P['light.ambientSat'],
      c = S.skyColor,
      l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const st = sunTint(w),
      ct = skyTint(P['light.ambientCool'] ?? 0);
    return {
      sun: S.sunColor.map((v, i) => v * k * st[i]),
      sky: c.map((v, i) => (l + (v - l) * sat) * ct[i] * P['light.ambient']),
      ground: S.groundColor.slice(),
    };
  };
  L.setSun = (dir) => {
    cur = skyFor(dir);
    sky = L.sky = cur.sky;
    L.textures.vk_tSky = cur.skyTex.view;
    L.textures.vk_tEnv = cur.env.view;
    L.sunColor = sky.sunColor.slice();
    L.skyColor = sky.skyColor.slice();
    if (!L.ground) return;
    if (L.textures.vk_tGround === L.ground.view) {
      if (cur.ground) {
        L.ground = cur.ground;
        L.textures.vk_tGround = cur.ground.view;
      } else {
        L.ground = null;
        L.bakeGround();
      }
    }
  };
  L.bakeGround = () => {
    const T = E.terrain,
      n = 256,
      data = new Uint16Array(n * n * 4),
      c = {},
      H = new Float32Array(n * n);
    const at = (i, j) => [T.bounds.minX + ((i + 0.5) / n) * T.sizeX, T.bounds.minZ + ((j + 0.5) / n) * T.sizeZ];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = Math.max(0, T.height(...at(i, j)));
    const cell = T.sizeX / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [x, z] = at(i, j),
          h = T.height(x, z);
        T.cover(x, z, c);
        c.dry *= c.grass;
        c.grass -= c.dry;
        let alb = [0, 0, 0],
          w = 0;
        for (const k of COVER)
          if (c[k] > 0) {
            w += c[k];
            for (let q = 0; q < 3; q++) alb[q] += COVER_ALBEDO[k][q] * c[k];
          }
        alb = h < 0 ? [0.02, 0.035, 0.05] : w > 0.01 ? alb.map((v) => v / w) : [0.15, 0.14, 0.12];
        let occ = 0;
        for (let a = 0; a < 8; a++) {
          const dx = Math.cos(a * 0.785),
            dz = Math.sin(a * 0.785);
          let mx = 0;
          for (let s = 1; s < 24; s *= 1.6) {
            const ii = Math.round(i + dx * s),
              jj = Math.round(j + dz * s);
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) break;
            mx = Math.max(mx, (H[jj * n + ii] - H[j * n + i]) / (s * cell));
          }
          occ += 1 - 1 / (1 + mx * mx);
        }
        const o = (j * n + i) * 4;
        for (let q = 0; q < 3; q++)
          data[o + q] = toHalf(alb[q] * (sky.sunColor[q] * Math.max(sun[1], 0) * 0.8 + sky.skyColor[q]));
        data[o + 3] = toHalf(1 - occ / 8);
      }
    if (L.ground) {
      for (const S of skies.values()) {
        S.ground?.destroy();
        S.ground = null;
      }
    }
    L.ground = cur.ground = g.upload(n, n, data, 'rgba16float');
    L.textures.vk_tGround = L.ground.view;
  };
  L.bakeGround();
  L.update = (P, shadows, dbg) => {
    const w = P['light.sunWarmth'],
      k = P['light.sun'];
    const st = sunTint(w),
      ct = skyTint(P['light.ambientCool'] ?? 0);
    L.sunColor = sky.sunColor.map((v, i) => v * k * st[i]);
    L.skyTint = ct;
    const sat = P['light.ambientSat'];
    for (let i = 0; i < 9; i++) {
      const r = sky.sh[i * 4],
        gg = sky.sh[i * 4 + 1],
        b = sky.sh[i * 4 + 2],
        l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      U.set([(l + (r - l) * sat) * ct[0], (l + (gg - l) * sat) * ct[1], (l + (b - l) * sat) * ct[2], 0], i * 4);
    }
    const B = shadows.basis;
    U.set(
      [
        ...B.r,
        0.0047 * P['light.penumbra'],
        ...B.u,
        0,
        -B.f[0] / B.range,
        -B.f[1] / B.range,
        -B.f[2] / B.range,
        1 + B.zNear / B.range,
      ],
      LO.ext,
    );
    shadows.cascades.forEach((c, i) => {
      if (c.view) {
        U.set(c.view.viewProj, LO.casc + i * 16);
        U.set([0.5 / c.R, -0.5 / c.R, 0.5 - (0.5 * c.at[0]) / c.R, 0.5 + (0.5 * c.at[1]) / c.R], LO.ext + 12 + i * 4);
      }
      U.set([c.texel, c.range, c.R, c.enabled && c.view ? 1 : 0], LO.cascInfo + i * 4);
    });
    U.set([shadows.count, 1 / shadows.size, P['light.shadowSoftness'], P['light.shadows']], LO.shadow);
    const hz = P['light.haze'],
      hb = P['light.hazeBlue'] ?? 0.5,
      ext = sky.extinction.map((v) => (v * hb + 2.8e-5 + 1.0e-5 * (1 - hb / 0.5) * 0.5) * hz);
    U.set([...ext, 1200], LO.air);
    U.set([P['light.hazeGain'], P['light.hazeEase'] ?? 1500, 2.5, hz > 0 ? 20 : 1e9], LO.air2);
    {
      const c = sky.skyColor,
        l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      L.skyColor = c.map((v, i) => (l + (v - l) * sat) * ct[i] * P['light.ambient']);
    }
    U.set([dbg, P['light.ambient'], MIPS - 1, L.reflection], LO.misc);
    U.set([k, P['light.ao'], 0, 0], LO.misc2);
    for (const [m, k] of SLICES) m.update?.(U.subarray(LO[k], LO[k] + 32), P, L, shadows);
    for (const fn of L.hooks) fn(U, P);
    device.queue.writeBuffer(ubo, 0, U);
  };
  return L;
}
