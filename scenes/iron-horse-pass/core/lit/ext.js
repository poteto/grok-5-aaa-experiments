import * as L from '../../layout.js';
import * as R from './route.js';
export const BODY_N = 12,
  STEAM_N = 4;
const FIELDS = [
  ['trkH', 1],
  ['mapH', 1],
  ['detA', 1],
  ['detB', 1],
  ['gs', 1],
  ['envH', 1],
  ['envR', 1],
  ['dyn', 1],
  ['bound', 1],
  ['tune', 1],
  ['sx', 1],
  ['sy', 1],
  ['sb', 1],
  ['trk', R.TRK_N],
  ['map', (R.MAP_N * R.MAP_N) / 4],
  ['gp', R.PATCH.max],
  ['env', R.ENV_MAX],
  ['body', BODY_N * 2],
  ['steam', STEAM_N * 2],
  ['mc', 17],
];
export const OFF = {};
let total = 0;
for (const [k, n] of FIELDS) {
  OFF[k] = total * 4;
  total += n;
}
export const LIT_FLOATS = total * 4;
const GT = R.GSTRIP,
  GH = R.GSTRIP.h + R.PATCH.atlasH;
export function makeMeta(heightAt) {
  const tab = R.trackTable(),
    mp = R.trackMap(tab),
    D = R.DET,
    e = R.envPlan();
  return {
    trk: [R.ROUTE.s0, R.TRK_DS],
    map: [...mp.o, ...mp.d],
    mapV: Array.from(mp.m, (v) => Math.round(v * 10) / 10),
    tab: tab.flatMap((p) => p.map((v) => Math.round(v * 100) / 100)),
    det: [D.s0, D.b0, D.b1, D.s1, D.u0, D.u1],
    gs: [GT.s0, GT.s1, GT.lat0, GT.lat1],
    patch: R.patches(heightAt),
    env: [...e.route, ...e.river].map((q) => [...q.p, q.s]),
    nr: e.route.length,
    nw: e.river.length,
  };
}
export function packMeta(M, u = new Float32Array(LIT_FLOATS), on = 1) {
  u.set([M.trk[0], 1 / M.trk[1], M.trk[0] + M.trk[1] * (R.TRK_N - 1), on], OFF.trkH);
  u.set([M.map[0], M.map[1], 1 / M.map[2], 1 / M.map[3]], OFF.mapH);
  u.set(M.det.slice(0, 4), OFF.detA);
  u.set([M.det[4], M.det[5], M.det[5] - M.det[4], 0], OFF.detB);
  u.set([M.gs[0], 1 / (M.gs[1] - M.gs[0]), M.gs[2], 1 / (M.gs[3] - M.gs[2])], OFF.gs);
  u.set(M.tab, OFF.trk);
  u.set(M.mapV, OFF.map);
  const np = Math.min(M.patch.length, R.PATCH.max);
  for (let i = 0; i < np; i++)
    u.set(
      [
        M.patch[i][0],
        M.patch[i][1],
        ((i % R.PATCH.perRow) * R.PATCH.n) / GT.w,
        (GT.h + Math.floor(i / R.PATCH.perRow) * R.PATCH.n) / GH,
      ],
      OFF.gp + i * 4,
    );
  let r0 = 1e9,
    r1 = -1e9;
  M.env.forEach((p, i) => {
    u.set(p, OFF.env + i * 4);
    if (i >= M.nr) {
      r0 = Math.min(r0, p[1]);
      r1 = Math.max(r1, p[1]);
    }
  });
  u.set([M.nr, M.nw, np, 1 / R.PATCH.size], OFF.envH);
  u.set([M.env[0][3], (M.nr - 1) / Math.max(1, M.env[M.nr - 1][3] - M.env[0][3]), 0, 0], OFF.envR);
  u.set([1, 1, 1, 1], OFF.tune);
  return u;
}
const USTRUCT = `struct TLitU { ${FIELDS.map(([k, n]) => (n > 1 ? `${k}: array<vec4f, ${n}>` : `${k}: vec4f`)).join(', ')} };`;
const decl = () => '@group(0) @binding(24) var<uniform> tLit: TLitU;';
export const EXT_WGSL = `
${USTRUCT}
${decl()}
// (arc length, lateral offset, rail height, validity) of a world point on the curved track
fn litTrk(i: i32) -> vec4f { return tLit.trk[clamp(i, 0, ${R.TRK_N - 1})]; }
fn litMapAt(i: i32, j: i32) -> f32 { let k = j * ${R.MAP_N} + i; return tLit.map[k >> 2u][k & 3]; }
fn litTrack(p: vec3f) -> vec4f {
  let g = (p.xz - tLit.mapH.xy) * tLit.mapH.zw;
  if (any(g < vec2f(0.0)) || any(g >= vec2f(${(R.MAP_N - 1).toFixed(1)}))) { return vec4f(0.0, 1e4, 0.0, 0.0); }
  let gi = vec2i(g); let gf = g - vec2f(gi);
  var s = mix(mix(litMapAt(gi.x, gi.y), litMapAt(gi.x + 1, gi.y), gf.x), mix(litMapAt(gi.x, gi.y + 1), litMapAt(gi.x + 1, gi.y + 1), gf.x), gf.y);
  let ds = 1.0 / tLit.trkH.y;
  for (var k = 0; k < 2; k++) {
    let i = clamp(i32((s - tLit.trkH.x) * tLit.trkH.y), 0, ${R.TRK_N - 2}); let a = litTrk(i); let b = litTrk(i + 1); let d = b.xz - a.xz;
    s = clamp(a.w + dot(p.xz - a.xz, d) / max(dot(d, d), 1e-4) * ds, tLit.trkH.x, tLit.trkH.z);
  }
  let q = (s - tLit.trkH.x) * tLit.trkH.y; let i = clamp(i32(q), 0, ${R.TRK_N - 2});
  let a = litTrk(i); let b = litTrk(i + 1); let c = mix(a, b, q - f32(i)); let d = normalize(b.xz - a.xz);
  return vec4f(s, dot(p.xz - c.xz, vec2f(-d.y, d.x)), c.y, 1.0);
}
fn trainTrack(p: vec3f) -> vec3f { return litTrack(p).xyz; }
`;
export function litBindings(dev, lt, eng) {
  const u = (lt.u = packMeta(lt.meta, new Float32Array(LIT_FLOATS), lt.fine));
  lt.ub = dev.createBuffer({ size: LIT_FLOATS * 4 + 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(lt.ub, 0, u);
  return [{ binding: 24, layout: { buffer: { type: 'uniform' } }, resource: { buffer: lt.ub } }];
}
let gKey, gVal, wind;
const v3 = (q) => q.position || q.pos || q;
function meanWind(eng) {
  const w = eng.train?.physics?.wind?.mean;
  if (w) return w;
  return (wind ||= L.makeWind ? Array.from(L.makeWind(L.WIND).mean) : Array.from(L.WIND || [1, 0, 2]));
}
export function steamChain(eng, t) {
  const tr = eng.train,
    W = meanWind(eng),
    out = [];
  const ages = [0.8, 2, 4, 7];
  const head = Array.from(v3(tr.stackAt(t))).slice(0, 3);
  let prev = head;
  let pr = 0.5;
  const pre = -(tr.preroll ?? 1e9);
  for (const age of ages) {
    const e = v3(tr.stackAt(Math.max(pre, t - age)));
    const rise = 7 * (1 - Math.exp(-age / 0.9)) + 0.5 * age,
      drift = 0.85 * age,
      carry = 0.4 / age;
    const p = [
        e[0] + W[0] * drift + (head[0] - e[0]) * carry,
        e[1] + rise,
        e[2] + W[2] * drift + (head[2] - e[2]) * carry,
      ],
      r = 0.5 + age * 0.9;
    out.push({ a: prev, b: p, ra: pr, rb: r, density: 0.55 * Math.exp(-(age - 0.8) / 3) });
    prev = p;
    pr = r;
  }
  return out;
}
export function makeLitExt(eng, { packGrade, LOOK }) {
  const lt = eng.light,
    P = (k, d) => (eng.params?.read ? eng.params.read(k, d) : d);
  eng.lighting = { steam: null, grade: null };
  let clearAt = [1e9, 1e9],
    clearR = 0;
  if (eng.ctx) eng.ctx.lighting = eng.lighting;
  if (eng.params?.watch)
    for (const [k, d] of [
      ['light.bounce', 1],
      ['light.rim', 1],
      ['light.steamShadow', 1],
      ['light.trainOcc', 1],
    ])
      eng.params.watch(k, d, () => {}, { min: 0, max: 3 });
  return {
    finalFloats: 20,
    finalUniform(u, info) {
      const g = info.grade ?? info.lens?.grade ?? info.cam?.grade ?? eng.lighting.grade ?? null;
      if (!gVal || g !== gKey) {
        gKey = g;
        gVal = Float32Array.from(packGrade(g || undefined));
      }
      u.set(gVal.subarray(0, 12), 8);
    },
    frameUniform(U, fr) {
      if (!lt?.ub) return;
      const u = lt.u,
        t = fr.t,
        on = U[173] > 0;
      let nb = 0,
        ns = 0,
        ch = [];
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      const grow = (p, r) => {
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k] - r);
          hi[k] = Math.max(hi[k], p[k] + r);
        }
      };
      if (on) {
        const B = eng.train.bodies(t);
        nb = Math.min(B.length, BODY_N);
        for (let i = 0; i < nb; i++) {
          const b = B[i],
            v = eng.train.vehicles?.[i] || {},
            l = Math.hypot(b.fwd[0], b.fwd[2]) || 1,
            h = typeof v.height === 'number' && v.height > 1 ? Math.min(v.height, 5) : 3.8;
          const hh = v.look === 'flat' ? Math.min(h, 3) : h;
          u.set(
            [b.pos[0], b.pos[1], b.pos[2], Math.max(0.5, b.halfLen - 0.3), b.fwd[0] / l, b.fwd[2] / l, b.fwd[1], hh],
            OFF.body + i * 8,
          );
          grow(b.pos, b.halfLen + 8);
        }
        const live = eng.parts?.filter((p) => !p.failed && !eng.skip.has(p.name)) || [],
          src = live.find((p) => typeof p.steamShadow === 'function');
        if (eng.lighting.steam) ch = eng.lighting.steam(t);
        else if (src) {
          try {
            ch = src.steamShadow(t);
          } catch {
            ch = [];
          }
        } else ch = live.some((p) => p.name === 'plume') ? steamChain(eng, t) : [];
        if (ch?.length) ch = ch.filter((c) => c?.a && c?.b && c.ra >= 0 && c.rb >= 0 && (c.ra > 0 || c.rb > 0));
        ns = Math.min(ch?.length || 0, STEAM_N);
        const l = [U[68], U[69], U[70]],
          hl = Math.hypot(l[0], l[2]) || 1,
          X = [-l[2] / hl, 0, l[0] / hl],
          Y = [l[1] * X[2] - l[2] * X[1], l[2] * X[0] - l[0] * X[2], l[0] * X[1] - l[1] * X[0]];
        const pr = (v) => [
          v[0] * X[0] + v[2] * X[2],
          v[0] * Y[0] + v[1] * Y[1] + v[2] * Y[2],
          -(v[0] * l[0] + v[1] * l[1] + v[2] * l[2]),
        ];
        if (P('light.steamShadow', 1) <= 0) ns = 0;
        let cx = 0,
          cy = 0;
        const pts = [];
        for (let i = 0; i < ns; i++) {
          const c = ch[i],
            A = pr(c.a),
            B = pr(c.b);
          u.set([...A, c.ra, B[0] - A[0], B[1] - A[1], B[2] - A[2], c.rb - c.ra], OFF.steam + i * 8);
          pts.push([...A, c.ra], [...B, c.rb]);
          cx += (A[0] + B[0]) / (2 * ns);
          cy += (A[1] + B[1]) / (2 * ns);
        }
        let rr = 0;
        for (const q of pts) rr = Math.max(rr, Math.hypot(q[0] - cx, q[1] - cy) + 1.25 * (q[3] + 4));
        u.set([...X, 0, ...Y, 0, cx, cy, rr * rr, 0], OFF.sx);
      }
      u.set([nb, ns, ns ? (ch[0].density ?? 0.4) : 0, ns ? (ch[ns - 1].density ?? 0.05) : 0], OFF.dyn);
      if (nb) {
        const c = lo.map((v, k) => (v + hi[k]) / 2);
        u.set([...c, Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])], OFF.bound);
      } else u.set([0, 0, 0, -1], OFF.bound);
      u.set([P('light.bounce', 1), P('light.rim', 1), P('light.steamShadow', 1), P('light.trainOcc', 1)], OFF.tune);
      const moved = () => Math.hypot(fr.camPos[0] - clearAt[0], fr.camPos[2] - clearAt[1]);
      if (lt.mistClear && moved() > 8) {
        clearAt = [fr.camPos[0], fr.camPos[2]];
        clearR = lt.mistClear(...clearAt);
      }
      u[OFF.sb + 3] = lt.mistClear ? Math.max(0, clearR - moved()) : 0;
      if (lt.mistReach && P('light.mistReach', 1) > 0.5) u.set(lt.mistReach(fr.camPos[0], fr.camPos[2]), OFF.mc);
      else u[OFF.mc + 3] = 0;
      eng.device.queue.writeBuffer(lt.ub, OFF.dyn * 4, u, OFF.dyn, 24);
      eng.device.queue.writeBuffer(lt.ub, OFF.body * 4, u, OFF.body, LIT_FLOATS - OFF.body);
    },
  };
}
