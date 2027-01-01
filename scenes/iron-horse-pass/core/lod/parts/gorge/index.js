//
//
import { buildWall } from './build.js';
import { findWalls } from './walls.js';

const AMP = 5,
  PX = 0.25;
export async function relief(env) {
  const P = (k, d) => +env.param('lod.gorge.' + k, d);
  const pc = env.pieces?.find((p) => p.name === 'crag');
  if (!pc?.sheet?.crag) return null;
  const FR = await import('../../../../parts/terrain/flint-gorge-frame.js');
  const S = pc.sheet,
    t0 = performance.now();
  const grow = [...(S.grow || []), ...(S.ledges || [])];
  //
  const G0 = env.gorge || {},
    site = G0.site,
    falls = (env.ctx?.terrain?.falls || []).filter((f) => f?.lip && f.foot);
  const hold =
    site?.Hold && site.k && site.inside ? (x, z) => (site.inside(x, z) ? site.Hold[site.k(x, z)] : 0) : () => 0;
  const sm = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const wet = (x, y, z, pad) => {
    let w = 1;
    for (const f of falls) {
      const dx = Math.max(0, Math.abs(x - f.lip[0]) - (f.halfWidth || 10)),
        dz = Math.max(0, Math.min(f.lip[2], f.foot[2]) - z, z - Math.max(f.lip[2], f.foot[2])),
        dy = Math.max(0, y - f.lip[1]) * 1.5;
      w = Math.min(w, sm(pad, pad + 6, Math.hypot(dx, dy, dz)));
    }
    return w;
  };
  const clear = falls.length ? (x, y, z) => wet(x, y, z, 2) : (x, y, z) => (env.clear ? env.clear(x, y, z) : 1);
  const stand = falls.length
    ? (x, y, z) => {
        const w = wet(x, y, z, 6);
        return w > 0
          ? w * (1 - sm(0.2, 0.7, Math.max(hold(x, z), hold(x + 2, z), hold(x - 2, z), hold(x, z + 2), hold(x, z - 2))))
          : 0;
      }
    : clear;
  const room = (x, y, z) => {
    let r = stand(x, y, z);
    if (r > 0)
      for (const g of grow) {
        const dx = x - g[0],
          dy = y - g[1],
          dz = z - g[2],
          q = g[3] + 3;
        if (Math.abs(dx) < q && Math.abs(dy) < q && Math.abs(dz) < q)
          r = Math.min(r, Math.max(0, Math.min(1, (Math.hypot(dx, dy, dz) - g[3] * 0.7) / (q - g[3] * 0.7))));
      }
    return r;
  };
  const W = Math.round(S.Wm / PX),
    H = Math.round(S.Hm / PX),
    A = new Float32Array(W * H * 4),
    B = new Uint8Array(W * H * 4),
    M = new Float32Array(W * H),
    Q = new Uint8Array(W * H);
  const gain = P('gain', 1),
    opt = { room, clear, amp: AMP, px: PX };
  const found = pc.dir ? findWalls(S, pc, FR) : null;
  if (found?.W.some((w) => w.Wl.found && !w.none) && P('low', 1) > 0) {
    const G = env.gorge || {};
    opt.ground = {
      clear: pc.near || (() => 1),
      floor: (x, z) => {
        const g = G.landAt ? G.landAt(x, z) : -1e9;
        return G.waterDist && G.waterAt && G.waterDist(x, z) < 8 ? Math.max(g, G.waterAt(x, z)) : g;
      },
    };
  }
  const mask = new Float32Array(pc.pos.length / 3),
    fine = new Uint8Array(mask.length);
  let fields = [];
  const fill = (more) => {
    A.fill(0);
    M.fill(0);
    Q.fill(0);
    for (let k = 0; k < W * H; k++) {
      B[k * 4] = 255;
      B[k * 4 + 1] = 128;
      B[k * 4 + 2] = 128;
      B[k * 4 + 3] = 0;
    }
    fields = [];
    for (const w of found ? found.W : S.crag.map((c) => ({ c, Wl: FR.WALLS.find((w) => w.name === c.name) }))) {
      const { c, Wl } = w;
      if (!Wl || w.none || (Wl.found && !opt.ground)) continue;
      let F;
      try {
        F = (more?.build || buildWall)(S, c, Wl, FR, env.sun, { ...opt, ...more, wall: found ? w : null });
      } catch (e) {
        console.warn('lod: gorge wall ' + c.name, e);
        continue;
      }
      if (!F) continue;
      fields.push(F);
      const i0 = Math.round(Wl.u0 / PX),
        j0 = Math.round(Wl.v0 / PX);
      for (let j = 0; j < F.h && j0 + j < H; j++)
        for (let i = 0; i < F.w && i0 + i < W; i++) {
          const k = j * F.w + i,
            o = (j0 + j) * W + i0 + i;
          A[o * 4] = F.Hs[k] * gain;
          A[o * 4 + 1] = F.gu[k] * gain;
          A[o * 4 + 2] = F.gv[k] * gain;
          A[o * 4 + 3] = F.K[k];
          B[o * 4] = F.sun[k] * 255;
          B[o * 4 + 1] = Math.min(255, F.cav[k] * 128);
          B[o * 4 + 2] = Math.max(0, Math.min(255, 128 + Math.log2(1 + F.T[k]) * 50));
          B[o * 4 + 3] = F.Q ? F.Q[k] * 255 : 0;
          M[o] = F.mask[k];
          Q[o] = F.fine[k];
        }
    }
    for (let v = 0; v < mask.length; v++) {
      if (found && found.of[v] < 0) continue;
      const i = Math.floor(pc.uv[v * 2] / PX),
        j = Math.floor(pc.uv[v * 2 + 1] / PX);
      if (i >= 0 && j >= 0 && i < W && j < H) {
        mask[v] = M[j * W + i];
        fine[v] = Q[j * W + i];
      }
    }
    return fields;
  };
  fill(globalThis.__gorgeMore);
  const lows = found ? found.W.filter((w) => w.Wl.found).map((w) => w.Wl.v0) : [],
    low0 = (lows.length ? Math.min(...lows) - 1 : 1e5).toFixed(1);
  const inv = `vec2f(${(1 / S.Wm).toFixed(7)}, ${(1 / S.Hm).toFixed(7)})`;
  const R = {
    edge: P('edge', 0.2),
    amp: AMP,
    err: P('err', 0.85),
    reach: 6,
    tilt: 0,
    shadow: 0,
    occ: 0,
    smooth: 0,
    gain: 1,
    fadeW: 3,
    formDepth: 2,
    form: P('form', 1),
    ownRoom: true,
    look: { calm: P('calm', 0.5), mip: 3, key: P('key', 0.8), cs: P('cs', 0.2), post: P('post', 1) },
    params: new Float32Array([
      P('k', 1),
      P('tilt', 0.8),
      P('cav', 0.8),
      P('bright', 1.0),
      P('tone', 1),
      P('sun', 0.5),
      0,
      0,
      P('hush', 0.15),
      P('lhush', 0.15),
    ]),
    textures: [
      { w: W, h: H, format: 'rgba16float', data: A },
      { w: W, h: H, format: 'rgba8unorm', data: B },
    ],
    weight: (i) => (i.name === 'crag' ? 1 : 0),
    mask: () => (globalThis.__gorgeAll ? null : mask),
    fine: () => (globalThis.__gorgeAll ? null : fine),
    wgsl: /*wgsl*/ `
fn lodRelief(I: LodIn) -> LodOut {
  var o = lodOut();
  let q = I.uv * ${inv}; let m = max(log2(I.foot / 0.25) - 0.5, 0.0);
  let a = textureSampleLevel(lodT0, lodS, q, 0, m); let b = textureSampleLevel(lodT1, lodS, q, 0, m);
  let cn = normalize(vec3f(I.bn.x, 0.0, I.bn.z) + vec3f(1e-5, 0.0, 0.0)); let T = vec3f(cn.z, 0.0, -cn.x);
  let K = lodP[0]; let K2 = lodP[1];
  o.side = cn * (a.x * K.x);
  o.tilt = -(T * a.y + vec3f(0.0, a.z, 0.0)) * K.y;
  o.cav = max(1.0 + (b.y * 2.0 - 1.0) * K.z, 0.1);
  o.tone = exp2((b.z * 255.0 - 128.0) / 50.0 * K2.x) * K.w;
  o.sun = mix(1.0, b.x, K2.y);
  o.form = a.w;
  return o;
    }`,
    map:
      P('map', 1) > 0
        ? /*wgsl*/ `
fn lodMap(uv: vec2f, gx: vec2f, gy: vec2f, cn: vec3f) -> LodMap {
  let q = uv * ${inv}; let ax = gx * ${inv}; let ay = gy * ${inv};
  let a = textureSampleGrad(lodT0, lodS, q, 0, ax, ay); let b = textureSampleGrad(lodT1, lodS, q, 0, ax, ay);
  let T = vec3f(cn.z, 0.0, -cn.x); let K = lodP[0]; let K2 = lodP[1];
  var t = -(T * a.y + vec3f(0.0, a.z, 0.0)) * K.y; let tl = length(t); if (tl > 2.5) { t *= 2.5 / tl; }
  let cv = max(1.0 + (b.y * 2.0 - 1.0) * K.z, 0.1); let sv = mix(1.0, b.x, K2.y);
  let tn = exp2((b.z * 255.0 - 128.0) / 50.0 * K2.x) * mix(1.0, K.w, saturate(a.w));
  return LodMap(t, cv, sv, tn, a.w, b.w * select(lodP[2].x, lodP[2].y, uv.y > ${low0}));
}`
        : null,
    info: {
      ms: Math.round(performance.now() - t0),
      sites: fields.map((f) => f.c.name + ':' + f.sites + '/' + Math.round(f.ms) + 'ms').join(' '),
    },
  };
  globalThis.__gorgeLod = { fields, R, refill: (more) => fill(more) };
  return R;
}
