/*boats*/ import { attachBoats } from './boats/index.js';
/*end*/
import { buildVillage } from './village.js';
import { createRenderer } from './core/render.js';
import { bakeTextures } from './core/tex.js';
import { warmSurf } from './core/surf.js';

export const slot = 'buildings';
export const params = {
  albedo: { value: 1, min: 0.5, max: 1.6, label: 'Overall albedo' },
  wall: { value: 1, min: 0.4, max: 2, label: 'Wall paint brightness' },
  wallTint: [1, 1, 1],
  roof: { value: 1, min: 0.4, max: 2, label: 'Roof brightness' },
  roofTint: [1, 1, 1],
  saturation: { value: 1, min: 0.5, max: 1.6, label: 'Saturation' },
  weathering: { value: 1, min: 0, max: 1.8, label: 'Weathering' },
  occlusion: { value: 1, min: 0, max: 1.5, label: 'Ambient occlusion' },
  glass: { value: 1, min: 0.3, max: 2.5, label: 'Window reflection' },
  interior: { value: 1, min: 0.2, max: 3, label: 'Window interior light' },
};

const BASE = { wall: 1, wallTint: [1, 1, 1], roof: 1, roofTint: [1, 1, 1], sat: 1, age: 1 };

const HOST = /* wgsl */ `
fn hClip(p: vec3f) -> vec4f { return toClip(p); }
fn hShadowClip(p: vec3f) -> vec4f { return toClip(p); }
fn hCam() -> vec3f { return frame.camPos; }
fn hSunDir() -> vec3f { return frame.sunDir; }
fn hSunE() -> vec3f { return frame.sunColor; }
fn hSunVis(p: vec3f, n: vec3f) -> f32 { return sunShadow(p, n); }
fn hAmb(p: vec3f, n: vec3f) -> vec3f { return ambientLight(p, n); }
fn hEnv(p: vec3f, d: vec3f, r: f32) -> vec3f { return envRadiance(d, r); }
fn hView() -> u32 { return select(1u, 0u, frame.viewKind == VIEW_MAIN); }
fn hNoise(px: vec2f) -> f32 { return frameNoise(px); }
`;

const out = (full) =>
  full
    ? /* wgsl */ `
fn bOut(s: Surface) -> SurfaceOut { return shade(s); }`
    : /* wgsl */ `
fn bOut(s: Surface) -> SurfaceOut {
  //
  if (frame.viewKind == VIEW_BAKE) { return makeOutputLit((s.albedo + s.transmission * 0.5) * (frame.sunColor * 0.6 + frame.skyColor), s.alpha, s.pos, s.pos, 0.0, 0.0); }
  let o = lightSurface(s);
  var air = airLight(s.pos);
  if (s.pos.y < frame.seaLevel - 0.02 && frame.viewKind == VIEW_MAIN) { air.transmittance = vec3f(1.0); air.inscatter = vec3f(0.0); }
  let c = o.color * air.transmittance + air.inscatter;
  return makeOutputLit(c, s.alpha, s.pos, s.prevPos, s.reactive, vkLuma(o.direct * air.transmittance) / max(vkLuma(c), 1e-5));
}`;

const fs = (cut, full, bare, onlyGlass) =>
  onlyGlass
    ? /* wgsl */ `
@fragment fn fs(i: BV, @builtin(front_facing) ff: bool) -> SurfaceOut {
  bSetup(i, ff);
  if (frame.viewKind != VIEW_BAKE) {
    let c = xGlass();
    return makeOutputLit(aerialPerspective(c, i.w), 1.0, i.w, i.w, 0.1 + gReact, gGlassSun);
  }
  return makeOutputLit(vec3f(0.05) * (frame.sunColor * 0.6 + frame.skyColor), 1.0, i.w, i.w, 0.0, 0.0);
}`
    : /* wgsl */ `
@fragment fn fs(i: BV, @builtin(front_facing) ff: bool) -> SurfaceOut {
  bSetup(i, ff);
  ${cut ? 'let cov = bCover(i); alphaClip(cov, i.w);' : 'let cov = 1.0;'}
  var s = makeSurface(i.w, gN);
  ${
    cut || bare
      ? ''
      : `let glass = i.id.x == 11u;
  if (glass) {
    if (frame.viewKind != VIEW_BAKE) {
      let c = xGlass();
      return makeOutputLit(aerialPerspective(c, i.w), 1.0, i.w, i.w, 0.1 + gReact, gGlassSun);
    }
    s.albedo = vec3f(0.05);
  } else`
  } {
  let b = bEval(i);
  s = makeSurface(i.w, b.n);
  s.geoNormal = gGeo; s.wrap = gWrap; s.reactive = gReact; s.shadowOffset = gShOff;
  s.albedo = b.alb; s.roughness = b.rough; s.metalness = b.metal;
  s.specular = 0.04 * b.spec;
  let vis = mix(1.0, bSkyVis(gO, i.w, gN), gSkyK);
  let occ = mix(1.0, saturate(vis / 0.5) * b.ao * mix(1.0, gAO, 0.7), bU.k0.z);
  s.ao = clamp(occ, 0.03, 1.0);
  var sh = b.sh;
  if (sh > 0.0 && gFine > 0.5 && frame.viewKind != VIEW_BAKE && dot(gGeo, frame.sunDir) > -0.1 - gWrap) {
    sh *= bFine(gO, i.w, gGeo);
    s.shadowOffset = 0.3 + gShOff;
  }
  s.sunOcclusion = sh;
  if (b.trans > 0.0) { s.transmission = b.alb * b.trans; }
  s.sheen = b.sheen * 0.3;
  s.emission = b.emit;
  s.alpha = cov;
  }
  return bOut(s);
}`;

const FALLBACK_FS = /* wgsl */ `
@fragment fn fs(i: BV, @builtin(front_facing) ff: bool) -> SurfaceOut {
  var n = normalize(i.n); if (!ff) { n = -n; }
  let alb = i.c.rgb * bU.k0.x;
  if (frame.viewKind == VIEW_BAKE) {
    return makeOutputLit(alb * (frame.sunColor * 0.6 + frame.skyColor), 1.0, i.w, i.w, 0.0, 0.0);
  }
  let nl = max(dot(n, frame.sunDir), 0.0);
  let direct = alb * frame.sunColor * nl * 0.85;
  let amb = alb * frame.skyColor * (0.45 + 0.55 * max(n.y, 0.0)) * 0.55;
  let col = aerialPerspective(direct + amb, i.w);
  let share = vkLuma(direct) / max(vkLuma(direct + amb), 1e-5);
  return makeOutputLit(col, 1.0, i.w, i.w, 0.0, share);
}`;

const CFS = /* wgsl */ `
@fragment fn fs(i: COut) -> SurfaceOut {
  let c = bClothCol(i);
  var n = normalize(i.n); if (dot(n, viewDir(i.w)) < 0.0) { n = -n; }
  var s = makeSurface(i.w, n);
  s.prevPos = i.pp; s.albedo = c; s.roughness = 0.85; s.specular = 0.03; s.sheen = 0.3;
  let tc = c * mix(vec3f(1.0), c / max(max(c.r, max(c.g, c.b)), 0.05), 0.5);
  s.transmission = tc * gCT;
  s.shadowOffset = 0.1;
  return shade(s);
}`;

const SHARE = [];

export async function init(ctx) {
  const t0 = performance.now();
  const tex = bakeTextures(ctx.device);
  const L = ctx.layout,
    T = ctx.terrain;
  const layout = Object.create(null);
  for (const k of Object.keys(L)) layout[k] = L[k];
  if (L.default) for (const k of Object.keys(L.default)) if (!(k in layout)) layout[k] = L.default[k];
  if (!layout.height && T) layout.height = (x, z) => T.height(x, z);
  const sun0 = { dir: [-0.8236391035463319, 0.4999999999999999, 0.2676165673298176], azimuth: 252, elevation: 30 };
  layout.sun = {
    ...(L.sun || {}),
    dir: Array.from(sun0.dir),
    ...(sun0.azimuth != null ? { azimuth: sun0.azimuth, elevation: sun0.elevation } : {}),
  };
  layout.wind = ctx.wind || L.wind;
  const opt = (ctx.options && ctx.options.buildings) || {};
  const warn = (m) => (ctx.warn ? ctx.warn(m) : console.warn(m));
  const warm = warmSurf(ctx.device, ctx, { skip: opt.skip, options: opt.surf || {}, libRes: opt.libRes });
  const world = buildVillage(layout, {
    only: opt.only,
    allDetail: opt.allDetail,
    warn,
    dress: opt.dress,
    skip: opt.skip,
    surf: opt.surf,
    detailRange: opt.detailRange,
  });
  const B = world.bake({
    shadowSize: opt.fine === false ? 0 : opt.fineSize || 2048,
    fineTexel: opt.fineTexel,
    sun: Array.from(ctx.sun.dir),
  });
  const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
  const knobs = () => {
    const p = ctx.params;
    return {
      albedo: p.albedo,
      wall: p.wall * BASE.wall,
      tint: mul3(p.wallTint, BASE.wallTint),
      roof: p.roof * BASE.roof,
      roofTint: mul3(p.roofTint, BASE.roofTint),
      sat: p.saturation * BASE.sat,
      age: p.weathering * BASE.age,
      ao: p.occlusion,
      glass: p.glass,
      interior: p.interior,
    };
  };
  const cull = opt.cull !== false;
  const hostTex =
    ctx.wgsl && typeof ctx.wgsl.shared === 'string'
      ? (ctx.wgsl.shared.match(/@group\(0\)\s*@binding\(\d+\)\s*var\s+\w+\s*:\s*texture_(?!storage)/g) || []).length ||
        25
      : 25;
  const R = await createRenderer(
    ctx.device,
    B,
    { external: true, textures: hostTex, ...(cull ? {} : { pipes: ['both'] }) },
    {
      tex,
      ctx,
      warn,
      warm,
      open: !!opt.chapelOpen,
      surf: opt.surf,
      knobs: {
        ...knobs(),
        ...(opt.lod !== undefined ? { forceLod: opt.lod } : {}),
        ...(opt.lodScale ? { lodScale: opt.lodScale } : {}),
        off: opt.off || 0,
        x: opt.x,
      },
      split:
        cull && opt.split !== false && !(opt.off >= 128)
          ? { share: SHARE, deep: true, ...(opt.split === true ? {} : opt.split) }
          : null,
    },
  );
  const bound = (pipe) => {
    const g = R.groupFor(pipe);
    return { layouts: [g.layout], bindGroups: [g.bind] };
  };
  const lists = new Map();
  const listFor = (v, f) => {
    let e = lists.get(v.key);
    if (!e || e.v !== v || e.f !== f || v.kind === 'bake') {
      const refl = v.kind === 'reflection',
        eye = v.lodEye || v.camPos;
      const l =
        v.kind === 'bake'
          ? R.pick(eye, v.planes, 1, 2, false)
          : R.pick(eye, v.planes, (v.lodScale || 1) * (refl ? 2.5 : 1), refl ? 1 : 0, v.kind === 'main');
      e = { v, f, l };
      lists.set(v.key, e);
    }
    return e.l;
  };
  const inView = (v, b) => {
    if (!v.planes) return true;
    for (let k = 0; k < 4; k++) {
      const p = v.planes[k];
      if (p[0] * b.center[0] + p[1] * b.center[1] + p[2] * b.center[2] + p[3] < -b.radius) return false;
    }
    return true;
  };
  const draws = [];
  const code = (cut, full, src = R.code, bare, onlyGlass, chapel) =>
    HOST +
    src +
    out(full) +
    (chapel && full
      ? fs(cut, full, bare, onlyGlass).replace(
          'bSetup(i, ff);',
          'bSetup(i, ff); vk_ease = select(select(select(0u, 3u, i.id.x == 3u || i.id.x == 22u), 2u, i.id.x == 4u), 1u, i.id.x == 1u);',
        )
      : fs(cut, full, bare, onlyGlass));
  const full = opt.fullShade ?? (ctx.version || 1) >= 2;
  const solid = code(false, full, cull ? R.code : R.codeBoth),
    other = cull ? code(false, full, R.codeOther) : solid;
  const fallbackFor = (src) => HOST + src + out(false) + FALLBACK_FS;
  const drawShadow = (pass, v) => {
    const tx = v.texel || (v.fixed ? 0.5 : ([0.01, 0.03, 0.1][v.index] ?? 0.5));
    const lod = tx < 0.02 ? 0 : tx < 0.06 ? 1 : 2;
    R.drawCasters(
      pass,
      (b) => (b.info.hero && tx < 0.25 ? Math.min(lod, 1) : lod),
      (b) => inView(v, b) && !(tx > 0.2 && b.info.maxDist && b.info.maxDist < 300),
    );
  };
  const sides = [];
  let fallback = false,
    building = null;
  const side = (pipe, label, whole, one) => {
    const base = { ...bound(pipe), buffers: R.vertLayout, cull: one ? 'back' : 'none' };
    const caster = one ? { shadow: false } : { shadow: 'static', drawShadow };
    const all = (pass, v, f) => R.drawSolid(pass, listFor(v, f), cull ? one : undefined, v.kind === 'bake');
    const P = R.parts[pipe];
    if (!P) {
      draws.push(
        ctx.addDraw({
          ...base,
          ...caster,
          label,
          code: whole,
          fallbackCode: fallbackFor(cull && !one ? R.codeOther : R.code),
          draw: all,
        }),
      );
      return;
    }
    const mine = P.map((q, k) =>
      ctx.addDraw({
        ...base,
        ...(k ? { shadow: false } : caster),
        label: k ? `${label}-${q.name}` : label,
        code: R.direct(code(false, full, q.code, !q.glass, q.onlyGlass, q.name === 'chapel')),
        fallbackCode: fallbackFor(q.code),
        draw: (pass, v, f) => {
          if (k === 0 && fallback) all(pass, v, f);
          else if (!fallback) R.drawPart(pass, listFor(v, f), one, q.i, v.kind === 'bake');
        },
      }),
    );
    draws.push(...mine);
    sides.push({ base, label, whole, mine });
  };
  if (cull) side('houses', 'houses', solid, true);
  side(cull ? 'other' : 'both', 'village', other, false);
  if (R.hasCut)
    draws.push(
      ctx.addDraw({
        ...bound(R.cutPipe),
        label: 'nets',
        code: code(true, full, R.codeCut),
        fallbackCode: fallbackFor(R.codeCut),
        buffers: R.vertLayout,
        cull: 'none',
        alpha: 'coverage',
        shadow: false,
        reflect: false,
        draw: (pass, v, f) => R.drawCut(pass, listFor(v, f)),
      }),
    );
  if (R.hasCloth)
    draws.push(
      ctx.addDraw({
        ...bound('cloth'),
        label: 'flags',
        code: HOST + R.clothCode + CFS,
        buffers: R.clothLayout,
        cull: 'none',
        shadow: 'dynamic',
        maxCascade: 0,
        draw: (pass) => R.drawCloth(pass),
      }),
    );
  await R.surf.attach(ctx, { R, B, world, host: HOST });
  ctx.share &&
    ctx.share(
      'buildings.anchors',
      B.objs.flatMap((b) => b.anchors.map((a) => ({ ...a, id: b.name }))),
    );
  const ch = B.objs.find((b) => b.openings);
  const chapel = ch
    ? {
        origin: [ch.spec.x, ch.y, ch.spec.z],
        rotY: ch.rot,
        outer: ch.openings.outer,
        windows: ch.openings.windows.map(({ frame, ...w }) => w),
        door: ch.openings.door && (({ frame, id, ...w }) => w)(ch.openings.door),
        doorway: ch.openings.doorway && (({ frame, ...w }) => w)(ch.openings.doorway),
        open: !!opt.chapelOpen,
        setOpen: (on) => setChapelOpen(on),
      }
    : null;
  function setChapelOpen(on = true) {
    if (!chapel) return false;
    chapel.open = !!on;
    if (R.setOpen(chapel.open) && ctx.invalidateShadows) ctx.invalidateShadows();
    return chapel.open;
  }
  if (chapel && ctx.share) ctx.share('buildings.chapel', chapel);
  await Promise.all(draws.map((d) => d.ready));
  if (opt.debug) {
    const set = R.set;
    R.set = (k) => {
      set(k);
      if (k.off === undefined || !sides.length) return;
      const want = k.off >= 128;
      if (!want) {
        if (fallback) {
          fallback = false;
          for (const s of sides) s.mine[0].pipeline = s.own;
        }
        return;
      }
      building ||= Promise.all(
        sides.map((s) =>
          ctx.pipeline({
            layouts: s.base.layouts,
            label: s.label + '-all',
            code: s.whole,
            buffers: s.base.buffers,
            cull: s.base.cull,
          }),
        ),
      );
      return building.then((L) => {
        if (!(R.knobs.off >= 128)) return;
        L.forEach((r, i) => {
          const d = sides[i].mine[0];
          sides[i].own ||= d.pipeline;
          d.pipeline = r.pipeline;
        });
        fallback = true;
      });
    };
    globalThis.buildingsDebug = R;
  }
  R.stats.loadMs = Math.round(performance.now() - t0);
  /*boats*/ const boats = attachBoats(ctx, { R, B, draws, warn });
  /*end*/ B.vb = B.ib = B.pb = null;
  B.atlas = null;
  B.vol = null;
  /*boats*/ return boats.wrap({
    /*was:return%20%7B*/
    update(f) {
      R.update(f.t, false, f.reset || f.still ? f.t : f.prevT);
      R.tick(f.t);
      R.surf.update(f);
    },
    onParam() {
      R.set(knobs());
    },
    setChapelOpen,
    chapel,
    async setSun(sun) {
      R.setSun(sun.dir || sun);
    },
    stats() {
      return { ...R.stats };
    },
    dispose() {
      for (const d of draws) d.remove();
      R.dispose();
    },
    /*boats*/
  }); /*was:%7D%3B*/
}
