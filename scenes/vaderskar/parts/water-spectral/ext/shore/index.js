import { SECTIONS } from '../../sections.js';
import { bakeShore } from './map.js';
import { createRipples, RIP } from './ripples.js';
import * as W from './wgsl.js';
import { createGeo, compileGeo } from './geo.js';
import { shoreHidden } from './hidden.js';

export const knobs = {
  srOn: 1,
  srFar: 160,
  srOpen: 0.6,
  srDbg: 0,
  srReact: 0.7,
  srRip: 1.0,
  srRipS: 1.4,
  srPatch: 1.0,
  srCalm: 0.3,
  srLee: 0.6,
  srSharp: 0.8,
  srBack: 0.6,
  srKeep: 0.5,
  srFoot: 0.55,
  srAniso: 4.0,
  srWarp: 0.5,
  srGrp: 0.6,
  srFine: 0.5,
  srBig: 1.1,
  srLullS: 30.0,
  srLullB: 0.0,
  srHush: 0.65,
  srHushA: 0.19,
  srHushB: 0.28,
  srHushC: 0.65,
  srF: 1.05,
  srCon: 2.0,
  srKnee: 1.2,
  srSky: 0.38,
  srSkyG: 2.0,
  srSkyMax: 1.5,
  srSkySat: 1.1,
  srLand: 1.3,
  srLandF: 2.4,
  srRD: 1.0,
  srRD0: 1.5,
  srSpread: 0.0,
  srStretch: 1.0,
  srLat: 0.5,
  srPull: 0.9,
  srLandSat: 0.75,
  srLandCap: 1.0,
  srFarR: 1.0,
  srFarA: 8.0,
  srFarB: 13.0,
  srFarMu: 0.18,
  srRes: 0.6,
  srSRes: 1.0,
  srARes: 0.75,
  srTrans: 0.9,
  srRefr: 0.35,
  srDepth: 1.0,
  srChan: 1.0,
  srMac: 0.6,
  srKd: 1.0,
  srAz: 0.5,
  srAmb: 0.7,
  srScat: 0.8,
  srVeil: 0.45,
  srBodySat: 0.7,
  srOlive: 0.7,
  srWarm: 0.0,
  srDeepB: 0.6,
  srBedCap: 0.25,
  srGeoK: 1.0,
  srTint: 0.15,
  srBedS: 1.6,
  srBlur: 0.01,
  srRel: 0.8,
  srSteps: 14,
  srNrm: 1.0,
  srAO: 1.0,
  srAlb: 1.05,
  srBedSat: 1.0,
  srShadow: 1.0,
  srDir: 1.0,
  srCaus: 0.5,
  srAir: 1.0,
  srBedFar: 4.0,
  srAirG: 1.2,
  srAirS: 0.9,
  srAirK: 1.3,
  srAirW: 0.6,
  srAirCap: 0.065,
  srAirRel: 4.2,
  srAirM: 1.5,
  srAirSat: 0.8,
  srAirDs: 0.25,
  srTopG: 1.9,
  srTopD: 0.1,
  srTopK: 1.6,
  srTopCap: 0.12,
  srAlg: 0.8,
  srAirFoam: 0.0,
  srRun: 0.1,
  srDry: 2.5,
  srGloss: 0.6,
  srCav: 1.0,
  srBand: 0.3,
  srBandK: 0.8,
  srBandX: 0.5,
  srFringe: 0.6,
  srFleck: 0.35,
  srLapF: 0.3,
  srCut: 1.0,
  srLift: 0.2,
  srCutM: 0.055,
  srCutA: 0.15,
  srCutE: 1.5,
  srWash: 2,
  fxOn: 1,
  fxX: 0,
  fxZ: 0,
  fxR: 0,
  fxRip: 0.42,
  fxLull: 0.6,
  fxFine: 0.3,
  fxCon: 0.65,
  fxLat: 0.5,
  fxCalm: 1.6,
  fxSpread: 0.015,
  fxReach: 11,
  fxSide: 0.6,
  fxVar: 0.6,
  fxRel: 0.65,
  fxM: 0.4,
  fxG: 1.12,
  fxDs: 0.3,
  fxTint: 0.6,
  fxK: 1.05,
  fxAlg: 0.5,
  fxRim: 0.3,
  skOn: 1.0,
  skLift: 0.16,
  skM: 0.02,
  skA: 0.09,
  skS: 1.0,
  skW: 0.5,
  skE: 1.5,
  skSee: 0.7,
  skD: 0.15,
  skG: 0.9,
  skSat: 0.8,
  skFloor: -0.12,
  skRing: 0.8,
  skF: 0.75,
  skFH: 0.15,
  skFG: 1.8,
  skFV: 0.8,
  skFK: 0.6,
  skFS: 0.55,
};

export function place(L) {
  const hb = (L.buildings || []).find((b) => b.id === 'boathouse-h1');
  return hb ? { fxX: hb.x - 8, fxZ: hb.z + 11, fxR: 26 } : {};
}

export const rests = true;

export const hooks = {
  common: W.COMMON,
  vertex: `if (abs(f.y) < 30.0 && srU.surf.w > 0.0 && skW(p) > 0.0) { d = mix(d, $skLift * fade, skW(p)); } else if (abs(f.y) < 12.0 && (srU.surf.w > 0.0 || srU.misc.w > 0.0)) { let q = vec3f(p.x, 0.0, p.y); let dd = max(distance(q, U.cam.xyz), 1.0); let w = srWeight(p, f, dd, U.cam.y / dd);
    let lw = srLiftW(p, f, dd) * (1.0 - w); if (lw > 0.0) { d = mix(d, $srLift * fade, lw); }
    if (w > 0.0) { d = mix(d, srLevel(p, f) * fade, w); } }`,
  color: W.COLOR,
  early: W.EARLY,
  out: `react = mix(react, $srReact, srG);`,
};

export const sections = {
  FOAM: `if (srU.surf.z <= 0.0 || $srAirFoam > 0.0) {\n${SECTIONS.FOAM}\n}\n`,
  EDGE: `if (srG > 0.5) {
  if (hasBed && gapV < 0.012 + minor * 0.5) { col = mix(aerialPerspective(sceneColor(uvS) * 0.4, i.w), col, saturate(gapV / (0.012 + minor * 0.5))); }
} else if (skGap < 1e2) {
  let a = smoothstep(0.0, 1.0, skGap / max(minor * $skE, 0.004));
  if (a < 1.0) { col = mix(aerialPerspective(sceneColor(uvS), i.w), col, a); }
} else if (srGap < 1e2) {
  let a = smoothstep(0.0, 1.0, srGap / max(minor * $srCutE, 0.006));
  if (a < 1.0) { col = mix(aerialPerspective(sceneColor(uvS) * 0.55, i.w), col, a); }
} else {\n${SECTIONS.EDGE.replace('mix(1.0, 0.6, $wet)', 'mix(1.0, 0.6, $wet * (1.0 - $fxOn * smoothstep(14.0, 30.0, U.misc.w)))').replace('let a = saturate(gapV / (0.03 * $edge + minor));', 'let a = mix(saturate(gapV / (0.03 * $edge + minor)), 1.0, 0.4 * $fxOn * smoothstep(14.0, 30.0, U.misc.w));')}\n}\n`,
  WET: W.WET,
};

const img = async (name) => {
  const r = await fetch(new URL(name, import.meta.url));
  if (!r.ok) throw new Error('missing ' + name);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
};

const PREP = /* wgsl */ `
@group(0) @binding(0) var hc: texture_2d<f32>;
@group(0) @binding(1) var cc: texture_2d<f32>;
@group(0) @binding(2) var wc: texture_2d<f32>;
@group(0) @binding(3) var oN: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var oC: texture_storage_2d<rgba8unorm, write>;
fn H(p: vec2i) -> f32 { return textureLoad(hc, (p + 1024) % 1024, 0).r * 1.2; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let h = H(p);
  let dx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) / 0.02; let dz = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) / 0.02;
  let n = normalize(vec3f(-dx, 1.0, -dz));
  var occ = 0.0;
  for (var a = 0; a < 8; a++) {
    let an = f32(a) * 0.785398; let d = vec2f(cos(an), sin(an)); var mx = 0.0;
    var r = 2.0;
    for (var k = 0; k < 6; k++) { mx = max(mx, (H(p + vec2i(round(d * r))) - h) / (r * 0.01)); r *= 1.75; }
    occ += mx / sqrt(1.0 + mx * mx);
  }
  let ao = 1.0 - occ / 8.0;
  textureStore(oN, p, vec4f(n.x * 0.5 + 0.5, n.z * 0.5 + 0.5, h / 1.2, ao));
  let w = textureLoad(wc, p / 2, 0).r;
  textureStore(oC, p, vec4f(textureLoad(cc, p, 0).rgb, w));
}`;

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function activeCells(map, open) {
  const M = 256,
    st = map.N / M,
    cs = map.ext / M,
    out = [];
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      let w = 0;
      for (let v = 0; v < st; v++)
        for (let u = 0; u < st; u++) {
          const k = ((j * st + v) * map.N + i * st + u) * 4,
            d = map.data[k];
          if (d > -1) w = Math.max(w, map.data[k + 3], (1 - sm(3, 12, d)) * open);
        }
      if (w > 0.05) out.push(map.x0 + (i + 0.5) * cs, map.z0 + (j + 0.5) * cs, w);
    }
  return { c: Float32Array.from(out), r: cs * 0.75 };
}
function anyVisible(A, f, far) {
  const [x, y, z] = f.camPos,
    m = f.viewProjStable || f.viewProj;
  const sx = m ? Math.hypot(m[0], m[4], m[8]) : 0,
    sy = m ? Math.hypot(m[1], m[5], m[9]) : 0;
  const reach = Math.min(far, Math.max(y, 0) / 0.035) + A.r;
  for (let i = 0; i < A.c.length; i += 3) {
    const cx = A.c[i],
      cz = A.c[i + 1],
      dx = cx - x,
      dz = cz - z;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    const dist = Math.max(Math.hypot(Math.max(Math.hypot(dx, dz) - A.r * 0.5, 0), y), 0.1);
    if (A.c[i + 2] * (1 - sm(far * 0.6, far, dist)) * sm(0.035, 0.075, y / dist) < 0.05) continue;
    if (!m) return true;
    const w = m[3] * cx + m[11] * cz + m[15];
    if (w < -A.r) continue;
    const X = m[0] * cx + m[8] * cz + m[12],
      Y = m[1] * cx + m[9] * cz + m[13];
    if (Math.abs(X) - A.r * sx <= w && Math.abs(Y) - A.r * sy <= w) return true;
  }
  return false;
}

export async function init(ctx, env) {
  const t0 = performance.now();
  const { device } = ctx,
    { K, fld, cpipe, half, windAng, seed, rep, clp, refl } = env;
  const owned = [];
  const own = (o) => (owned.push(o), o);
  const unz = (b) => {
    const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
    return h[0] === 0x1f && h[1] === 0x8b
      ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : b;
  };
  const bin = async (n) => new Uint16Array(await unz(await (await fetch(new URL(n, import.meta.url))).arrayBuffer()));
  const loads = Promise.all([
    bin('./transport.bin'),
    bin('./swash.bin'),
    ...[0, 1, 2, 3].flatMap((k) => [img(`./bed${k}c.webp`), img(`./bed${k}h.png`), img(`./bed${k}w.jpg`)]),
  ]);
  const pipes = compileGeo(ctx, W.BED, W.SURF);
  const prep = cpipe(device, PREP, 'w.srPrep');
  const rip = own(createRipples(device, cpipe, seed));
  device.queue.submit([]);
  await new Promise((r) => setTimeout(r, 0));
  const map = bakeShore(ctx, fld, 768);
  const mapT = own(device.createTexture({ size: [map.N, map.N, 4], format: 'rgba16float', usage: 6 }));
  device.queue.writeTexture(
    { texture: mapT },
    typeof Float16Array === 'function' ? new Float16Array(map.data) : half(map.data),
    { bytesPerRow: map.N * 8, rowsPerImage: map.N },
    [map.N, map.N, 4],
  );
  const [lut, swash, ...ims] = await loads;
  const lutT = own(device.createTexture({ size: [24, 48, 6], format: 'rgba16float', usage: 6 }));
  device.queue.writeTexture({ texture: lutT }, lut, { bytesPerRow: 24 * 8, rowsPerImage: 48 }, [24, 48, 6]);
  const swT = own(device.createTexture({ size: [256, 33, 4], format: 'rgba16float', usage: 6 }));
  device.queue.writeTexture({ texture: swT }, swash, { bytesPerRow: 256 * 8, rowsPerImage: 33 }, [256, 33, 4]);
  const BN = 1024,
    mips = 11;
  const bedN = own(
    device.createTexture({ size: [BN, BN, 4], format: 'rgba8unorm', mipLevelCount: mips, usage: 4 | 8 | 16 | 2 }),
  );
  const bedC = own(
    device.createTexture({
      size: [BN, BN, 4],
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: 4 | 8 | 16 | 2,
      viewFormats: ['rgba8unorm-srgb'],
    }),
  );
  const tmp = [];
  const up = (im) => {
    const t = device.createTexture({ size: [im.width, im.height], format: 'rgba8unorm', usage: 4 | 2 | 16 });
    device.queue.copyExternalImageToTexture({ source: im }, { texture: t }, [im.width, im.height]);
    tmp.push(t);
    im.close?.();
    return t.createView();
  };
  const enc = device.createCommandEncoder(),
    cp = enc.beginComputePass();
  cp.setPipeline(prep.pipe);
  for (let k = 0; k < 4; k++) {
    const lv = (t) =>
      t.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: k, arrayLayerCount: 1 });
    cp.setBindGroup(0, prep.group([up(ims[k * 3 + 1]), up(ims[k * 3]), up(ims[k * 3 + 2]), lv(bedN), lv(bedC)]));
    cp.dispatchWorkgroups(BN / 8, BN / 8);
  }
  cp.end();
  device.queue.submit([enc.finish()]);
  ctx.genMips(bedN);
  ctx.genMips(bedC);
  device.queue.onSubmittedWorkDone().then(() => tmp.forEach((t) => t.destroy()));
  const reflScale = refl?.scale ?? 0.5;
  const U = new Float32Array([
    map.x0,
    map.z0,
    1 / map.ext,
    map.cell,
    Math.cos(windAng),
    Math.sin(windAng),
    1 / RIP.size,
    rip.mss,
    reflScale,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
  const ub = own(device.createBuffer({ size: 64, usage: 64 | 8 }));
  device.queue.writeBuffer(ub, 0, U);
  const arr = (t, format) => t.createView({ dimension: '2d-array', ...(format ? { format, usage: 4 } : {}) });
  const views = [arr(mapT), arr(bedC, 'rgba8unorm-srgb'), arr(bedN), arr(lutT), rip.view];
  const swV = arr(swT);
  const hT = own(device.createTexture({ size: [map.M, map.M], format: 'r16float', usage: 6 }));
  device.queue.writeTexture(
    { texture: hT },
    typeof Float16Array === 'function' ? new Float16Array(map.house) : half(map.house),
    { bytesPerRow: map.M * 2 },
    [map.M, map.M],
  );
  const geo = own(
    await createGeo(ctx, map, seed, {
      ub,
      views,
      rep,
      clp,
      pipes,
      K,
      mirror: !!refl,
      waveInv: 1 / env.spec.bands[0].size,
      fld: [fld.x0, fld.z0, 1 / fld.ext, fld.ext],
      extra: [swV, env.nzT.createView(), env.fldT.createView(), env.waves.compView, hT.createView()],
    }),
  );
  const main = [views[0], views[2], swV, geo.view, geo.airView];
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      ...main.map((v, i) => ({
        binding: i + 1,
        visibility: 3,
        texture: { viewDimension: i >= 3 ? '2d' : '2d-array' },
      })),
    ],
  });
  const bindGroup = device.createBindGroup({
    layout,
    entries: [{ binding: 0, resource: { buffer: ub } }, ...main.map((v, i) => ({ binding: i + 1, resource: v }))],
  });
  const cells = activeCells(map, K.srOpen);
  const ms = performance.now() - t0;
  if (!ctx.options?.waterDev) map.data = map.house = null;
  if (ctx.options?.waterDev)
    globalThis.__shore = {
      ms,
      geo: geo.count,
      map: { x0: map.x0, z0: map.z0, ext: map.ext, cell: map.cell },
      at: (x, z) => {
        const i = ((x - map.x0) / map.cell) | 0,
          j = ((z - map.z0) / map.cell) | 0,
          k = j * map.N + i,
          o = map.N * map.N * 4;
        const fi = (((x - fld.x0) / fld.ext) * fld.N) | 0,
          fj = (((z - fld.z0) / fld.ext) * fld.N) | 0;
        return [
          ...map.data.slice(k * 4, k * 4 + 4),
          ...map.data.slice(o + k * 4, o + k * 4 + 4),
          ...fld.data.slice((fj * fld.N + fi) * 4, (fj * fld.N + fi) * 4 + 4),
        ].map((v) => +v.toFixed(2));
      },
    };
  return {
    layout,
    bindGroup,
    lent: geo.lent,
    apply(K, base, P) {
      const g = (k) => P[k] ?? 1;
      K.srRip = base.srRip * g('chop');
      K.srCon = base.srCon * g('contrast');
      K.srSkySat = base.srSkySat * g('saturation');
      K.srGrp = base.srGrp * Math.min(g('gusts'), 1.5);
    },
    update(f, e, t, seen = true) {
      const eye = (f.lodEye || f.camPos)[1];
      const on = seen && K.srOn > 0 && eye < 30 && anyVisible(cells, f, K.srFar) && !shoreHidden(f);
      geo.state.ashore = K.fast ? Math.max(K.srLift, K.skLift, K.srRun * 3) + 0.1 : 0;
      if (on) rip.update(e, t, K.srSharp);
      geo.state.t = t;
      const air = seen && K.srOn > 0 && K.srAir > 0 && eye > 14;
      const [sx, sy, tx, ty] = geo.size(f, on, air);
      U.set([sx, sy, on ? 1 : 0, tx, ty, air ? 1 : 0, K.srOn > 0 && K.srCut > 0 && eye < 30 ? 1 : 0], 9);
      device.queue.writeBuffer(ub, 0, U);
    },
    dispose() {
      owned.forEach((o) => (o.destroy ? o.destroy() : o.dispose()));
    },
  };
}
