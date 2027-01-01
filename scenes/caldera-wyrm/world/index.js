import * as __ll from '../lod/land/index.js';

import { clamp } from '../engine/math.js';
import { readTexture } from '../engine/host/gpu.js';
import { loadWorld, EXT, FARX, CORE_C, CORE_S, NEAR_S, gridOf } from './data.js';
import { buildMaps, chunk, TERR } from './maps.js';
import { makeBed, sinkField, BED } from './bed.js';
import { makePatches } from './patches.js';
import { SETS, canVary, variantSource, makeClassifier } from './variants.js';
import { decodeRocks, makeRocks } from './rocks.js';
import { scatterBlocks } from './kit.js';

import { bedWgsl } from './basalt-look.js';
import { loadBasalt, prepareBasalt, buildBasalt } from './basalt.js';
import { startAfterWorldGenerate, startAfterWorldInit } from '../fast/world/start.js';

export async function generate() {
  const wP = loadWorld();
  const b = loadBasalt();
  const W = await wP;
  startAfterWorldGenerate(W);
  W._.basaltP = b;
  return W;
}

const TERRAIN = (own, hfn) => /* wgsl */ `
@in tex w_nF; @in tex w_nM; @in tex w_nC; @in tex w_nN;
@in ro w_patches: array<vec4f>;
struct WVO { @builtin(position) @invariant pos: vec4f, @location(0) w: vec3f,
  @location(1) @interpolate(flat) bed: f32 };
${BED}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WVO {
  let P = w_patches[ii]; let q = P.z;
  var p = P.xy + vec2f(f32(vi % 33u), f32(vi / 33u)) * q;
  if (P.w < 0.0) {
    let rgv = rg_vert(p, P); p = rgv.xy; let b = w_bedAt(p);
    let w = vec3f(p.x, b.x + b.z + w_dh(p, b) + rgv.z, p.y); return WVO(toClip(w), w, 1.0);
  }
  let cd = max(abs(p.x - F.eye.x), abs(p.y - F.eye.z)); let range = q * P.w;
  let mk = sat((cd - range * 0.8) / (range * 0.18));
  let gi = round(p / q); let odd = fract(gi * 0.5) * 2.0; p -= odd * q * mk;

  var y = ${hfn}Coarse(p, q * (1.0 + mk) * 0.75);
  if (w_inBed(p)) { y -= w_bedAt(p).w; }
  let w = vec3f(p.x, y, p.y);
  return WVO(toClip(w), w, 0.0);
}
@fragment fn fs(i: WVO) -> SurfaceOut {
  let p = i.w; var s = surfacePoint(p, vec3f(0, 1, 0), 1.0, SURFACE_GROUND); let fp = s.fp;
  let xz = p.xz; let lf = log2(max(fp, 0.01));
  let um = xz / w_MAIN + 0.5; let wm = w_ew(um); let uc = w_uv(xz, w_CC, w_CORE);
  let wc = w_ew(uc) * (1.0 - smoothstep(30.0, 60.0, fp));
  let un = w_uv(xz, w_NC, w_NEAR); let wn = w_ew(un) * (1.0 - smoothstep(4.0, 8.0, fp));
  var n4 = vec4f(0, 0, 0, 1);
  if (wn < 1.0) {
    if (wc < 1.0) {
      n4 = textureSampleLevel(w_nM, sLin, um, max(lf - 1.8, 0.0));
      if (wm < 1.0) {
        let f4 = textureSampleLevel(w_nF, sLin, xz / w_FAR + 0.5, max(lf - 5.3, 0.0));
        s.ext0 = vec4f(f4.z, length(f4.xy), 0, 0); n4 = select(f4, mix(f4, n4, wm), wm > 0.0);
      }
    }
    if (wc > 0.0) { n4 = mix(n4, textureSampleLevel(w_nC, sLin, uc, max(lf, 0.0)), wc); }
  }
  if (wn > 0.0) { n4 = mix(n4, textureSampleLevel(w_nN, sLin, un, max(lf + 1.19, 0.0)), wn); }
  var n = normalize(vec3f(n4.x, sqrt(max(1.0 - dot(n4.xy, n4.xy), 0.01)), n4.y));
  if (i.bed > 0.5) {
    let e = max(0.1, fp);
    n = normalize(vec3f(w_bedAt(xz - vec2f(e, 0)).x - w_bedAt(xz + vec2f(e, 0)).x, 2.0 * e, w_bedAt(xz - vec2f(0, e)).x - w_bedAt(xz + vec2f(0, e)).x));
    n = physicsDeformNormal(xz, n, F.eye.w);
    n4.w = 1.0 - sat(-w_dh(xz, w_bedAt(xz)) * 3.0) * 0.35; s.id = 6.0;
  }
  s.n = n; s.occ = n4.w;
  s.lavaDist = select(1500.0, worldLava(xz).x, wm > 0.0);
  ${own ? 's.ext1.w = select(0.0, 1.0, wm < 1.0);' : 's.ext0 = vec4f(0); s.snow = mix(textureSampleLevel(w_ly, sLin, xz / w_FAR + 0.5, 4, max(lf - 5.3, 0.0)).z, textureSampleLevel(w_ly, sLin, um, 1, max(lf - 2.8, 0.0)).w, wm);'}
  ${own ? '' : 'if (i.bed > 0.5 && w_TOPPED) { let q = worldPoint(p, n, fp, vec4f(0.09, 0.8, 0.568, 3.0)); s.kind = SURFACE_ROCK; s.attrs = q.attrs; s.snow = q.snow; s.lavaDist = q.lavaDist; s.occ *= 0.91; } //'}
  if (i.bed > 0.5) { return shadeSurface(s, b_bed(s), vec4f(0)); }
  return shadeSurface(s, evalMaterial(s), vec4f(0));
}`;

export async function init(E) {
  const { g, W, device } = E,
    D = W._;
  __ll.prepare?.(E);
  if (!D.basalt && D.basaltP) D.basalt = await D.basaltP;
  const BS = prepareBasalt(W, D.basalt);
  let N0 = (D.rawN ||= D.gN.data.slice()),
    up = D.toGrid(D.occF, 1024);
  D.gN.data.set(N0);
  if (D.top) D.top.data.set((D.rawTop ||= D.top.data.slice()).map((v, k) => (v > 0.05 ? v : -100)));
  const maps = await buildMaps(E, W, { occ: N0.map((v, k) => v + up[k]) });
  let fineP = maps.fineP || readTexture(device, (maps.tN || maps.hN).t, 4).then((b) => new Float32Array(b.buffer));
  const fcP = maps.fcP || readTexture(device, maps.hC.t, 4).then((b) => new Float32Array(b.buffer));
  fineP.then(
    (fine) => startAfterWorldInit(W, E, fine, N0, D.rawTop || D.top?.data),
    () => {},
  );
  D.sink = { ...sinkField(D) };
  D.gS = gridOf(D.sink.out, D.gD.n, D.gD.cx, D.gD.cz, D.gD.size);
  const RK = D.rocks._rk || decodeRocks(D.rocks);
  delete D.rocks._rk;
  {
    const keepI = [];
    for (let o = 0; o < RK.inst.length; o += 16)
      if (
        RK.inst[o + 14] < 2.5 &&
        BS.owns(RK.inst[o], RK.inst[o + 2]) < 0.15 &&
        (!W.groundKept || W.groundKept(RK.inst[o], RK.inst[o + 2]))
      )
        keepI.push(...RK.inst.subarray(o, o + 16));
    RK.inst = Float32Array.from(keepI);
  }
  const basalt = await buildBasalt(E, BS);
  const bed = makeBed(E, D);
  let [fine, fcArr] = await Promise.all([fineP, fcP]);
  const fc = gridOf(fcArr, 2048, CORE_C[0], CORE_C[1], CORE_S);
  let fn_ = gridOf(fine, 1024, D.gN.cx, D.gN.cz, NEAR_S);
  const lift = (x, z) => {
    const o = D.top && D.gN.w(x, z) > 0 ? D.top.at(x, z) : 0;
    if (o > 0.2) return 0;
    const wn = D.gN.w(x, z);
    return wn > 0.9 ? fn_.at(x, z) - D.gN.at(x, z) : D.gC.w(x, z) > 0.9 ? fc.at(x, z) - D.gC.at(x, z) : 0;
  };
  await __ll.load(E, maps, (x, z) => (fc.w(x, z) > 0.5 ? fc.at(x, z) : W.height(x, z)));
  const rocks = makeRocks(E, scatterBlocks(RK, W, BS.owns), W, (x, z) => lift(x, z) + __ll.seat(x, z));
  D.gN.data.set(fine);
  if (D.top)
    for (let k = 0; k < fine.length; k++) D.top.data[k] = (D.rawTop ||= D.top.data.slice())[k] - (fine[k] - N0[k]);
  N0 = up = fine = fineP = fn_ = null;
  const nc = [D.gN.cx, D.gN.cz];
  const P = makePatches(g, W, W.height, (x, z) => (fc.w(x, z) > 0.5 ? fc.at(x, z) : W.height(x, z)));
  let np = 0,
    own = false,
    cls = null;
  return {
    wgsl: chunk(W),
    heightMap: { tex: maps.hM, center: [0, 0], size: EXT },
    farMap: { tex: maps.hF, center: [0, 0], size: FARX },
    coreMap: { tex: maps.hC, center: CORE_C, size: CORE_S },
    nearMap: { tex: maps.hN, center: nc, size: NEAR_S },
    occluderMap: { tex: maps.oc, center: nc, size: NEAR_S },
    releaseBake() {
      const i = maps.all.indexOf(maps.oc);
      if (i >= 0) {
        maps.all.splice(i, 1);
        maps.oc.destroy();
      }
    },
    stoneMeshes: basalt.stones(rocks.stoneMeshes),
    hideLooseStones() {
      rocks.hideLoose();
    },
    appliesDeform: true,
    async ready() {
      await bed.rgReady?.();
      own = !!E.materials.legacyAlbedo;
      const base = E.wgsl('material', 'light', 'physics');
      const src = __ll.source(
        E,
        base + bed.consts + (maps.tN ? TERR : '') + bedWgsl() + TERRAIN(own, maps.tN ? 'w_terr' : 'worldHeight'),
      );
      const reach = E.materials.reach,
        vary = !own && reach && canVary(src) && E.ctx.options?.terrainVariants === true;
      const plain = src
        .replace('if (i.bed > 0.5) {', 'if (false) {')
        .replace('if (i.bed > 0.5 && w_TOPPED) {', 'if (false) {');
      const surf = (n, code, cls) =>
        E.shadeCache && !own && SETS.length <= 2
          ? E.shadeCache.surface(n, code, { cull: 'back' }, 'terrain', cls)
          : E.surface(n, code, { cull: 'back' });
      const leanP = vary ? Promise.all(SETS.map((s, i) => surf('terrain' + i, variantSource(plain, s), i))) : [];
      const [pt, , lean] = await Promise.all([surf('terrain', src, 2), rocks.ready(base, own), leanP]);
      const res = {
        w_patches: P.PB,
        w_tN: maps.tN,
        w_nF: maps.nF,
        w_nM: maps.nM,
        w_nC: maps.nC,
        w_nN: maps.nN,
        ...bed.bind,
      };
      const bt = pt.bind(res),
        lb = lean.map((p) => p.bind(res));
      if (vary) {
        cls = makeClassifier(W, reach, [reach.contact(), E.light?.contactArea].filter(Boolean));
        P.classify(cls);
      }
      const use = (rp, v) => {
        rp.setPipeline(v < 0 ? pt.pipe : lean[v].pipe);
        rp.setBindGroup(0, v < 0 ? bt : lb[v]);
      };
      E.draw({
        stage: 'opaque',
        name: 'rocks',
        draw(rp) {
          rocks.draw(rp);
        },
      });
      E.draw({
        stage: 'opaque',
        name: 'terrain',
        draw(rp) {
          P.draw(rp, use);
        },
      });
      await __ll.ready(E, res);
    },
    loaded() {
      D.rawM = D.rawN = D.rawTop = D.occF = D.strataOff = D.far = D.rocks = null;
      maps.fineP = maps.fcP = null;
      W.groundAux = null;
      D.loaded?.();
      basalt.loaded();
    },
    update(__f) {
      const { cam, T } = __f;
      __ll.update(E, __f);
      const up = clamp((cam.eye[1] - W.height(cam.eye[0], cam.eye[2]) - 40) / 160, 0, 1);
      cls?.begin(cam.eye, (2 * cam.ty) / Math.max(T.h, T.outH * 0.95));
      np = P.select(cam, Math.round(150 * clamp(Math.sqrt(0.4 / cam.ty), 1, 1.7) * (1 + up)), bed.tiles);
      rocks.update(cam, T.h);
    },
    stats: () => ({ patches: np, ...rocks.stats(), basalt: basalt.stats }),
    dispose() {
      maps.all.forEach((t) => t.destroy());
      __ll.dispose();
      bed.dispose();
      rocks.dispose();
      P.dispose();
      basalt.dispose();
    },
  };
}
