import { makeDrive } from './drive.js';
import { loadFood, loadPack } from './food.js';
import { Geo, MAT, foodGeo, dropGeo, stuckGeo } from './geo.js';
import { toEngine, addHandle, toolProxy, foodProxy } from './proxy.js';
import { wokMesh, ladleMesh } from './wok.js';
import { stationMesh, burnerMesh, span, RAIL, hasRail } from './station.js';
import { chooseStation, stationInfo } from './handover.js';
import { clearCounter } from './station/clear.js';
import { fallbackFire } from './fire0.js';
import { KLOOK, UNLIFTED } from './look.js';
import { FITTED } from './fitted.js';
import { FITTED_FIRE } from './fitted-fire.js';
import { STEEL_LOOK, steelBits } from './surf-steel.js';
import { FOOD_LOOK } from './surf-food.js';
import { QUALITY, DEFAULT_QUALITY, levelOf } from './quality.js';
import { DROP2, pickFire, tune, tuneFire } from './drop2.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export async function scene(S) {
  const opt = S.opts?.kitchen;
  if (opt === 0 || opt === false) return;
  const x = S.opts?.ext;
  if (
    x !== undefined &&
    x !== null &&
    !(
      x === true ||
      x === 1 ||
      x === 'all' ||
      (typeof x === 'object' && !Array.isArray(x)
        ? x.kitchen !== 0 && x.kitchen !== false
        : [].concat(typeof x === 'string' ? x.split(',') : x).includes('kitchen'))
    )
  )
    return;
  let food, kit;
  try {
    [food, kit] = await Promise.all([
      loadFood(undefined, typeof opt === 'object' ? opt : {}),
      loadPack(new URL('./tools.bin', import.meta.url)),
    ]);
  } catch (e) {
    console.warn('kitchen: no baked food');
    return;
  }
  const U = typeof opt === 'object' ? opt : {},
    q = levelOf(U.quality ?? S.opts?.quality ?? DEFAULT_QUALITY),
    QL = QUALITY[q] || {};
  const O = {
    ...KLOOK,
    ...FITTED,
    ...FITTED_FIRE,
    ...STEEL_LOOK,
    ...FOOD_LOOK,
    ...DROP2,
    ...QL,
    ...U,
    quality: q,
    fireLook: { ...KLOOK.fireLook, ...FITTED.fireLook, ...FITTED_FIRE.fireLook, ...QL.fireLook, ...U.fireLook },
    fireOpts: { quality: q, stream: U.stream ?? QL.stream ?? (S.opts?.capture ? 0 : 1), ...QL.fireOpts, ...U.fireOpts },
  };
  tune(O, U);
  const unlift = () => {
    for (const k in UNLIFTED) if (!(k in U) && O[k] === KLOOK[k]) O[k] = UNLIFTED[k];
  };
  if (O.lift === 0 || O.lift === false) unlift();
  else if (O.lift === undefined) {
    const lo = S.opts?.light;
    if (!(lo === 0 || lo === false || lo === '0' || (lo && (lo.room === 0 || lo.room === false || lo.set === 0))))
      try {
        const L = await import('../light.js'),
          T = await import('../index.js');
        if (L.world && T.tracks(S).includes(L)) unlift();
      } catch (e) {}
  }
  const drive = makeDrive();
  let fireMod = null,
    fire = null;
  const fstyle = pickFire(O.fireStyle);
  if (!O.fire0 && fstyle)
    try {
      fireMod = await fstyle();
      fire = await fireMod.loadFire(S, drive, O.fireOpts || {});
    } catch (e) {
      console.warn('kitchen: no fire style ' + O.fireStyle, e);
      fireMod = fire = null;
    }
  if (!fire) fire = fallbackFire(drive);
  else tuneFire(O, U, fire);
  const K = (S.kitchen = { O, drive, food, fire, fireMod, user: typeof opt === 'object' ? opt : {} });
  K.over = { ...QL, fireLook: { ...QL.fireLook } };
  S.fireLights = (t) => fire.lights(t);
  {
    const sum = (t) => {
      const s = [0, 0, 0];
      for (const l of fire.lights(t) || []) for (let c = 0; c < 3; c++) s[c] += l.I[c];
      return s;
    };
    let tp = 0,
      top = -1;
    for (let i = 0; i <= Math.round(drive.dur * 60); i++) {
      const v = lum(sum(i / 60));
      if (v > top) {
        top = v;
        tp = i / 60;
      }
    }
    const M = fire.meta || {};
    Object.assign(fire, {
      peak: tp,
      peakI: sum(tp),
      peakLum: top,
      ign: M.ign ?? null,
      ref: 9,
      total: sum,
      level: (t) => sum(t)[0] / 9,
      pulses: M.burst ? M.burst.pulses : [{ t: tp, k: 1, accent: true }],
    });
  }
  const live = !(S.opts?.clay || S.opts?.preview) && typeof GPUBufferUsage !== 'undefined';
  K.handles = kit.meta.handles;
  const to = { worn: O.worn ?? 1, lod: O.lod || 0 };
  K.tools = [
    addHandle(wokMesh(K.handles[0], to), kit.wokV, kit.wokI, MAT.wood),
    addHandle(ladleMesh(K.handles[1], drive.cup, to), kit.ladleV, kit.ladleI, MAT.wood),
  ];
  const fo = {
    thick: O.thick,
    sub: O.sub,
    sides: O.sides,
    col: O.col,
    twins: O.twins,
    fan: O.fan,
    wander: O.wander,
    crimp: O.crimp,
    crimpF: O.crimpF,
    flat: O.flat,
    tuck: O.tuck,
    veg: O.veg,
    lod: O.lod || 0,
    geo: O.geo || {},
  };
  if (O.proxy !== 0) {
    S.mover(toolProxy(K.tools, drive, live));
    S.mover(foodProxy(food, drive, fo, live));
  }
  if (fireMod) {
    let peak = 1e-3;
    const col = [0, 0, 0];
    const total = (t) => {
      let s = 0;
      for (const l of fire.lights(t)) s += lum(l.I);
      return s;
    };
    for (let t = 0; t <= drive.dur; t += 0.05) {
      const s = total(t);
      if (s > peak) {
        peak = s;
        col.fill(0);
        for (const l of fire.lights(t)) for (let c = 0; c < 3; c++) col[c] += l.I[c];
      }
    }
    const mx = Math.max(...col, 1e-6);
    const B = drive.burner,
      at = (t) => {
        const c = fire.centroid(t);
        return [c[0], Math.max(c[1], B.top + 0.1) + 0.35, c[2]];
      };
    const sf = O.setFire ?? 1,
      pw0 = (peak / lum(col.map((c) => c / mx)) / Math.PI) * O.firePower;
    if (sf > 0) {
      S.light({
        pos: at(0),
        at,
        color: col.map((c) => c / mx),
        power: pw0 * sf,
        keep: true,
        radius: 0.3,
        role: 'fire',
        anim: (t) => total(t) / peak,
        kitchen: true,
        ...(O.setFireOpts || {}),
      });
      K.setLight = S.lights[S.lights.length - 1];
    }
  }
  K.station = stationInfo(S, K, await chooseStation(S, U));
  if (!live) return;
  K.makePass = async (host) => {
    if (
      ((S.__lightSet && S.__lightSet.on) || (S.lightRig && S.lightRig.on && !S.lightRig.noRoom)) &&
      O.lift === undefined
    )
      unlift();
    const G = new Geo(1 << 18);
    if (K.station.mode === 'full' && !O.noStation && !(S.opts.skip || []).includes('set'))
      G.addMesh(stationMesh(drive, S.layout, O), 0);
    else if (K.station.mode === 'burner') G.addMesh(burnerMesh(drive, S.layout, K.station), 0);
    G.addMesh(K.tools[0], 1);
    G.addMesh(K.tools[1], 2);
    if (O.stuck) (steelBits || stuckGeo)(G, food, 1, O.stuck);
    K.nHard = G.ni;
    K.vHard = G.nv;
    K.f0 = 3;
    foodGeo(G, food, K.f0, fo);
    K.castGeo = K.velGeo = null;
    if (O.cheapCast || O.livePost !== 0) {
      const C = new Geo(1 << 15);
      foodGeo(C, food, K.f0, { ...fo, sub: 1, sides: 4, twins: Math.min(1, fo.twins ?? 0), coarse: 1 });
      if (C.ni > 0 || G.ni === K.nHard) {
        K.velGeo = C.data();
        if (O.cheapCast) K.castGeo = K.velGeo;
      }
    }
    K.nCast = G.ni;
    K.d0 = 3 + food.N;
    K.nDrops = 600;
    dropGeo(G, K.nDrops, K.d0);
    K.dropIdx = (G.ni - K.nCast) / K.nDrops;
    K.nFrames = K.d0 + K.nDrops;
    K.geo = G.data();
    const { makeKitchenPass } = await import('./render.js');
    return makeKitchenPass(host, K);
  };
}

export function ext(ctx) {
  const K = ctx.S.kitchen;
  if (!K || !K.makePass) return null;
  const S = ctx.S,
    w0 = K.wallOff;
  K.wallOff = () =>
    !!((w0 && w0()) || (S.__lightSet && S.__lightSet.on && S.__lightSet.fl && S.__lightSet.C?.wall > 0));
  return { passes: [K.makePass] };
}

export function world(S) {
  const K = S.kitchen;
  if (!K) return;
  const { O, drive } = K,
    B = drive.burner;
  if (O.mirror && S.lightMirror === undefined) S.lightMirror = O.mirror;
  if (K.station.from !== 'opts' && (S.kitchenStation ?? S.opts?.kitchenStation) != null)
    K.station.set(S.kitchenStation ?? S.opts.kitchenStation);
  const ST = K.station,
    other = ST.mode !== 'full' && !ST.legacy && !O.noStation && ST.from !== 'default';
  if (other) {
    if (ST.wall === undefined && K.user.wall === undefined) O.wall = 0;
    else if (ST.wall !== undefined && K.user.wall === undefined) O.wall = ST.wall;
    if (ST.dim === 0 || ST.dim === false) {
      if (K.user.setK === undefined) O.setK = 1;
      if (K.user.bgK === undefined) O.bgK = 1;
    }
    if (!ST.clear && !K.makePass && O.proxy !== 0 && ST.mode === 'burner')
      toEngine(burnerMesh(drive, S.layout, ST), S.mesh);
  }
  if ((ST.mode === 'full' || (other && ST.clear)) && !O.noStation && !(S.opts.skip || []).includes('set')) {
    const s = span(B, S.layout.stall.counter);
    if (O.rail !== 0 && !other && hasRail(S.mesh)) {
      S.carve(...RAIL.box);
      O.rail = 1;
    } else O.rail = 0;
    const box = [s.x0 - 0.01, s.y - 0.012, s.z0, s.x1 + 0.01, 1.6, s.z1];
    if (O.cutShare === 0) S.carve(...box);
    else K.cutProps = clearCounter(S, S.layout.stall.counter, box, O.cutShare ?? 0.1);
    S.carve(s.x0 - 0.01, 0.7, B.z - 0.5, s.x1 + 0.01, s.y, B.z + 0.5);
    if (other) {
      if (!K.makePass && O.proxy !== 0 && ST.mode === 'burner') toEngine(burnerMesh(drive, S.layout, ST), S.mesh);
    } else if (!K.makePass && O.proxy !== 0)
      toEngine(stationMesh(drive, S.layout, O), S.mesh, (v, o) => v[o + 11] !== MAT.raw && v[o + 11] !== MAT.liquid);
    S.emitters = S.emitters.filter(
      (e) =>
        e.keep || !e.pos || !(e.pos[0] > s.x0 - 0.1 && e.pos[0] < s.x1 + 0.1 && e.pos[2] > s.z0 && e.pos[2] < s.z1),
    );
  }
  for (const l of S.lights) {
    if (l.role === 'fire' || l.kitchen) continue;
    const d = Math.hypot(l.pos[0] - B.x, l.pos[2] - B.z);
    if (l.role === 'key' && d < 3) l.setK = (l.setK ?? 1) * O.setK;
    else if (d < 2.5) l.setK = (l.setK ?? 1) * O.setK;
    else if (d < 7 && l.pos[0] < 0.5) l.setK = (l.setK ?? 1) * O.bgK;
  }
}
