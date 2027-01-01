import { m4, m4mul, m4p, m4d, m4inv } from '../../lib/api.js';
import { qbasis } from '../../lib/math.js';
import { loadGear, inHand, gearPart } from './index.js';
import { PGT } from './tools.js';
import { clearWrist as x13clipWrist, claspOpts as x13clipClasp } from './x13clip-out-suit-wrist.js';
import { lockClasp as x13clipLock } from './x13clip-f2-suit-lock.js';
import { plan as planKit, items as kitItems, frameShape as kitFrame } from './carry.js';
import { x13wrists } from './x13helmet-mount.js';
import { routeKit } from './x13clip-out-suit-b-hose.js';
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const tilt = (deg) => {
  const a = (deg * Math.PI) / 180;
  return [0, Math.cos(a), Math.sin(a)];
};
/*                                                                                                    */
export const ASTRO_DIM = {
  waist: [0, 0.12, 0],
  chest: [0, 0.36, 0],
  neck: [0, 0.565, 0.03],
  head: [0, 0.7, 0.05],
  shoulder: [0.215, 0.445, -0.005],
  upper: 0.3,
  fore: 0.275,
  tether: [0.17, 0.14, 0.17],
  ring: [0.18, 0.11, 0.16],
  hip: [0.125, -0.06, 0],
};
const LIVE = (globalThis.__gearAstro ||= { dim: ASTRO_DIM, grip: [0, -0.088, -0.037] });
/*                                                                                      */
export async function readAstro(url = '../astro/rig.js') {
  try {
    const R = await import(new URL(url, import.meta.url).href);
    if (R.DIM?.neck && R.DIM.shoulder) LIVE.dim = { ...ASTRO_DIM, ...R.DIM };
    if (R.GRIP?.length === 3) LIVE.grip = R.GRIP;
    LIVE.solver = !!R.WRIST;
    if (LIVE.solver && LIVE.turn === undefined) await readPairing();
    return true;
  } catch {
    return false;
  }
}
/*                                                                                       */
export const RECOMMENDED = ['helmet', 'neckRing', 'backpack', 'safer', 'dcm', 'workstation'];
/*                                                                      */
export const REPLACES = {
  helmet: 'helmet(K, o), the whole function',
  neckRing: "torso(): the 'neck ring' block, K.at(DIM.neck, qx(8), ...)",
  backpack: "pack(): everything above '// SAFER rescue pack'",
  safer: "pack(): from '// SAFER rescue pack' to the end",
  dcm: "chestPack(): the 'display and control module' block and the 'service connector below' block",
  workstation:
    "chestPack(): the 'mini workstation' block; torso(): the 'mini-workstation mounts' boxes. Keep the 'D-rings for tethers' block",
  waistBearing:
    "torso(): the 'body seal closure and waist bearing' block; chestPack(): the 'D-rings for tethers' block",
  shoulderL: "torso(): bearing(K, 0.112, 0.016) on the left; limbHardware(): the whole 'scyeL' group",
  shoulderR: "torso(): bearing(K, 0.112, 0.016) on the right; limbHardware(): the whole 'scyeR' group",
  armL: "limbHardware(): 'uarmL' group, K.at([0, -0.135, 0], ...) only (keep the patch)",
  armR: "limbHardware(): 'uarmR' group, K.at([0, -0.135, 0], ...) only (keep the patch)",
  wristL: "limbHardware(): 'cuffL' group, K.at([0, -DIM.fore + 0.095, 0], ...) only (keep the checklist)",
  wristR: "limbHardware(): 'cuffR' group, K.at([0, -DIM.fore + 0.095, 0], ...) only (keep the mirror)",
  pgt: 'nothing; astro-b has no tool',
  hook: 'nothing',
  hookSmall: 'nothing',
  checklist: "limbHardware(): astro-b's own cuff checklist (removed by mountOnAstro)",
  wristMirror: "limbHardware(): astro-b's own wrist mirror (removed by mountOnAstro)",
};
/*                                                                                                                         */
export function astroFit(D = LIVE.dim) {
  D = { ...ASTRO_DIM, ...D };
  const dy = D.neck[1] - ASTRO_DIM.neck[1],
    dz = D.neck[2] - ASTRO_DIM.neck[2],
    cy = D.chest[1] - ASTRO_DIM.chest[1];
  const fit = {
    neck: { at: [0, D.neck[1] - 0.006, D.neck[2] + 0.002], axis: tilt(6) },
    neckRing: { at: [0, D.neck[1] - 0.006, D.neck[2] + 0.002], axis: tilt(6), scale: [0.97, 0.75, 0.97] },
    back: { at: [0, 0.538 + dy, -0.14 + dz] },
    chest: { at: [0, 0.345 + cy, 0.168], axis: tilt(-10), scale: [0.96, 0.8, 0.95] },
    mws: { at: [0, 0.22 + cy, 0.178], reach: 0.09, scale: [0.82, 0.9, 1] },
    carry: { at: [0, cy, 0] },
    checklist: { at: [D.shoulder[0], D.shoulder[1] - D.upper - 0.12, D.shoulder[2]], axis: [0, -1, 0] },
    wristMirror: { at: [-D.shoulder[0], D.shoulder[1] - D.upper - 0.13, D.shoulder[2]], axis: [0, -1, 0] },
    waist: {
      at: [0, D.waist[1] + 0.005, D.waist[2]],
      r: 0.186,
      sz: 0.81,
      scale: [1, 0.6, 1],
      rings: [D.ring[0], (D.ring[1] - D.waist[1] - 0.005) / 0.6, D.ring[2]],
    },
  };
  for (const [s, N] of [
    [1, 'L'],
    [-1, 'R'],
  ]) {
    const sh = [D.shoulder[0] * s, D.shoulder[1], D.shoulder[2]],
      ax = norm([s, -0.25, 0.1]),
      down = [0, -1, 0];
    fit['shoulder' + N] = { at: mad(sh, ax, -0.018), axis: ax, r: 0.099, scale: [1, 0.6, 1] };
    fit['arm' + N] = { at: mad(sh, down, 0.135), axis: down, r: 0.083, scale: [1, 0.6, 1] };
    fit['wrist' + N] = { at: mad(sh, down, D.upper + D.fore - 0.095), axis: down, r: 0.057, scale: [1, 0.6, 1] };
  }
  return fit;
}

const oldBack = (f) =>
  f?.at?.[1] === 0.585 && f.at[2] === -0.175 && f.scale?.[1] === 0.88 && Object.keys(f).length === 2;
const boneMatrix = (body) =>
  typeof body.matrix === 'function'
    ? (t, b) => body.matrix(t, b)
    : (t, b) => {
        const T = body.frame(t, b);
        return T.length === 16 ? T : m4(T.p, T.q);
      };
/*                                                         */
export function astroPose(body, D = LIVE.dim) {
  const M = boneMatrix(body);
  const map = { chest: ['chest'], pelvis: ['chest'] };
  for (const [s, N] of [
    [1, 'L'],
    [-1, 'R'],
  ]) {
    const sh = [D.shoulder[0] * s, D.shoulder[1], D.shoulder[2]],
      inv = (d) => m4([-sh[0], -(sh[1] - d), -sh[2]]);
    map['upperArm' + N] = ['uarm' + N, inv(0)];
    map['forearm' + N] = ['cuff' + N, inv(D.upper)];
    map['hand' + N] = ['hand' + N, inv(D.upper + D.fore)];
    map['shoulder' + N] = ['scye' + N, inv(0)];
  }
  return (bone, t, part) => {
    const [b, I] = map[part] || map[bone] || map.chest,
      W = M(t, b);
    return I ? m4mul(W, I) : W;
  };
}

const GLOVES = (globalThis.__gearGloves ||= { worn: new WeakMap(), hands: null, tools: new WeakMap() });
/*                                                                                                               */
export function watchGloves(ctx) {
  const mod = ctx?.mods?.hands;
  if (!mod || !ctx.live?.('hands')) return;
  GLOVES.hands = mod;
  const wear = mod.wearGloves || mod.default?.wearGloves;
  if (typeof wear !== 'function' || wear.gearWatched) return;
  const note = (b, h) => {
    if (!b || !h) return;
    if (h.gloves) GLOVES.worn.set(b, h);
    else if (h.crew) for (const k in h.crew) note((b.crew || b)[k], h.crew[k]);
  };
  const w = function (b, o) {
    const h = wear.call(this, b, o);
    try {
      note(b, h);
    } catch {}
    return h;
  };
  w.gearWatched = true;
  const copy = { ...mod, wearGloves: w };
  if (mod.default && typeof mod.default === 'object') copy.default = { ...mod.default, wearGloves: w };
  const build = mod.default?.build || mod.build;
  if (typeof build === 'function') {
    const b2 = async function (c) {
      const r = await build.call(this, c);
      if (r && r.wearGloves === wear) r.wearGloves = w;
      return r;
    };
    copy.build = b2;
    if (copy.default?.build) copy.default.build = b2;
  }
  try {
    ctx.mods.hands = copy;
  } catch {}
}
const worn = (body, o) =>
  o.gloves === false
    ? null
    : (o.gloves?.gloves ? o.gloves : null) || GLOVES.worn.get(body) || (body.gloves?.gloves ? body.gloves : null);
const isTool = (k) => k === 'tool' || k === 'pgt' || k === 'pistol';
/*                                                                                    */
function seated(body) {
  if (typeof body.grip !== 'function') return false;
  try {
    const g = body.grip(0, 'R');
    return (
      !!g &&
      'seat' in g &&
      (!!GLOVES.hands ||
        (body.suit?.soft?.segs &&
          !body.suit.soft.segs.some(
            (s) => !s.f && typeof s.finish === 'function' && s.finish(s.s1 ?? s.S?.[s.S.length - 1]) === 'glove',
          )))
    );
  } catch {
    return false;
  }
}
/*                                                                                             */
function gloveGrip(body, g, k, t, o) {
  if (g?.seat) return null;
  const h = worn(body, o);
  if (!h) return null;
  try {
    const inp = h.input?.(t, k);
    if (inp && inp.grip > 0 && isTool(String(inp.hold).split('@')[0])) return h.grip(t, k).matrix;
    return m4mul(g?.wrist || boneMatrix(body)(t, 'hand' + k), h.gloves[k].grip('tool').matrix);
  } catch {
    return null;
  }
}

const side = (s) => (s === 'R' || s === 1 || s === -1 ? 'R' : 'L');
/*                                                                                                                           */
function seatInGrip(s, o = {}) {
  let M = inHand({ matrix: m4(), side: side(s) });
  if (o.tilt) {
    const a = ((o.tilt * Math.PI) / 180) * (side(s) === 'R' ? 1 : -1),
      c = Math.cos(a),
      n = Math.sin(a);
    M = m4mul(new Float32Array([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, 0, 0, 0, 1]), M);
  }
  return M;
}
/*                                                                                                             */
export function toolSeat(s = 'R', grip = LIVE.grip, o = {}) {
  return m4mul(new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, grip[0], grip[1], grip[2], 1]), seatInGrip(s, o));
}
const holdsTool = (g) => g && isTool(g.kind) && (g.held || g.closure > 0.5);
/*                                                                                                                                     */
export function toolIn(body, s = 'R', t = 0, o = {}) {
  const k = side(s);
  if (typeof body.grip === 'function' && !o.grip) {
    const g = body.grip(t, k);
    if (o.auto && !holdsTool(g)) return null;
    return m4mul(gloveGrip(body, g, k, t, o) || g.matrix, seatInGrip(s, o));
  }
  return o.auto ? null : m4mul(boneMatrix(body)(t, 'hand' + k), toolSeat(s, o.grip, o));
}
/* 
                                                                                                        
                                                                                                                                
                                                                                                                                                                          
                                                            
                                                                                                            
 */
export function holdTool(body, s, o = {}) {
  const make = (round) =>
    gearPart('pgt', {
      lod: o.lod || 0,
      number: o.number ?? '8',
      pgt: { round, ...(o.ext != null ? { ext: o.ext } : {}) },
    });
  const round = () => o.round ?? !(worn(body, o) || (o.gloves !== false && seated(body)));
  const part = make(round());
  const auto = !s || s === 'auto',
    seat = { L: seatInGrip('L', o), R: seatInGrip('R', o) };
  const reg = GLOVES.tools.get(body) || {};
  GLOVES.tools.set(body, reg);
  if (!o._own) reg.asked = true;
  const inHandAt = (t) => {
    if (typeof body.grip !== 'function') return auto ? null : toolIn(body, s, t, o);
    for (const k of auto ? ['R', 'L'] : [side(s)]) {
      const g = body.grip(t, k);
      if (!auto || holdsTool(g)) return m4mul(gloveGrip(body, g, k, t, o) || g.matrix, seat[k]);
    }
    return null;
  };
  let rest = null;
  if (o.keep && auto && typeof body.grip === 'function') {
    const dur = o.duration || 5,
      N = 100,
      held = [];
    for (let i = 0; i <= N; i++) {
      const t = (dur * i) / N;
      held.push(['R', 'L'].some((k) => holdsTool(body.grip(t, k))));
    }
    const spans = [];
    for (let i = 0; i <= N; i++)
      if (held[i] && !held[i - 1]) {
        let j = i;
        while (held[j + 1]) j++;
        const edge = (a, b) => {
          for (let n = 0; n < 10; n++) {
            const m = (a + b) / 2;
            if (['R', 'L'].some((k) => holdsTool(body.grip(m, k)))) a = m;
            else b = m;
          }
          return a;
        };
        const T = (n) => (dur * n) / N;
        spans.push([i > 0 ? edge(T(i), T(i - 1)) : 0, j < N ? edge(T(j), T(j + 1)) : dur]);
      }
    if (spans.length)
      rest = (t) => {
        let at = spans[0][0];
        for (const [a, b] of spans) if (b <= t) at = b;
        return inHandAt(at);
      };
  }
  const hip = (t) => {
    const sg = o.stow === 'R' || (o.stow !== 'L' && !auto && side(s) === 'R') ? -1 : 1,
      cy = LIVE.dim.chest[1] - ASTRO_DIM.chest[1];
    const S = new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, sg * 0.24, cy + 0.2, 0.24, 1]);
    return m4mul(boneMatrix(body)(t, 'chest'), S);
  };
  const pose = (t) => {
    if (o._own && reg.asked) return null;
    if (o.when && !o.when(t)) return null;
    if (typeof o.pose === 'function') {
      const M = o.pose(t, inHandAt);
      if (M !== undefined) return M;
    }
    const M = inHandAt(t);
    if (M) return M;
    if (o.stow)
      return typeof o.stow === 'function' ? o.stow(t) : o.stow === true || typeof o.stow === 'string' ? hip(t) : o.stow;
    return rest ? rest(t) : null;
  };
  const at = (key, t) => {
    const a = part.localAttach[key],
      M = pose(t);
    return a && M && { ...a, at: m4p(M, a.at), dir: m4d(M, a.dir), up: m4d(M, a.up) };
  };
  const out = { id: o.id || 'gear.tool', model: part.local, pose, at };
  if (o.round == null && GLOVES.hands)
    Object.defineProperty(out, 'model', {
      enumerable: true,
      configurable: true,
      get: () => make(round()).local,
      set: (v) =>
        Object.defineProperty(out, 'model', { value: v, writable: true, enumerable: true, configurable: true }),
    });
  return out;
}
/*                                                                                                           */
export const toolReach = (ext = 0.14) => ({ along: 0.24 + ext, above: 0.125 });

async function readPairing() {
  LIVE.turn = false;
  try {
    const S = await import(new URL('../astro/grip.js', import.meta.url).href);
    if (!/if \(k\.up \|\| k\.out\) ref0/.test(String(S.solveHold))) return;
    const C = await import(new URL('../astro/crew2/kit.js', import.meta.url).href);
    LIVE.turn =
      !/SOLVES|contact\.up/.test(String(C.fitHold)) &&
      /get: \(\) => qrot\(get\(now\)\.q, \[0, 1, 0\]\)/.test(String(C.liveSeat)) &&
      /ap: a\.dir/.test(String((await import(new URL('../astro/crew2/worker.js', import.meta.url).href)).worker));
  } catch {}
}
/* 
                                                                                                            
                                                                                                                         
                                                                                                                                
 */
export function aimTool(s, tip, dir, up = [0, 1, 0], o = {}) {
  const Z = norm(dir);
  let X = cross(up, Z);
  if (Math.hypot(...X) < 1e-4) X = cross([1, 0, 0], Z);
  X = norm(X);
  const Y = cross(Z, X);
  const R = toolReach(o.ext),
    c = mad(mad(tip, Z, -R.along), Y, -R.above);
  const tool = new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...c, 1]);
  const H = m4mul(tool, m4inv(toolSeat(s, o.grip, o)));
  const hx = [H[0], H[1], H[2]],
    hy = [H[4], H[5], H[6]],
    hz = [H[8], H[9], H[10]];
  const a = (PGT.grip.rake * Math.PI) / 180,
    d = hy.map((v) => -v),
    q = qbasis(hx, hy, hz);
  const turned = LIVE.turn && o.grip && /crew2\/worker\.js/.test(new Error().stack || '');
  return {
    wrist: [H[12], H[13], H[14]],
    dir: turned ? hz.map((v) => -v) : d,
    back: hz,
    grip: 1,
    stiff: true,
    hold: 'tool',
    q,
    handQ: q,
    tool,
    centre: c,
    axis: norm(
      add(
        Y.map((v) => v * Math.cos(a)),
        Z.map((v) => -v * Math.sin(a)),
      ),
    ),
  };
}
/*                                                                                                    */
export function toolContact(s, tip, dir, up = [0, 1, 0], t0 = -9, t1 = 99, o = {}) {
  const a = aimTool(s, tip, dir, up, o);
  return {
    hand: side(s) === 'R' ? 1 : 0,
    t0,
    t1,
    p: a.centre,
    axis: a.axis,
    ...(LIVE.solver ? { up: a.back } : { out: a.dir.map((v) => -v), press: 1000 }),
    thumb: 1,
    hold: 'tool',
  };
}

function islandOf(g, f, lo, hi, D) {
  const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2),
    sz = sub(hi, lo),
    N = c[0] > 0 ? 'L' : 'R';
  const dy = D.neck[1] - ASTRO_DIM.neck[1],
    cy = D.chest[1] - ASTRO_DIM.chest[1];
  if (g === 'scyeL' || g === 'scyeR') return 'shoulder' + g[4];
  if (g === 'uarmL' || g === 'uarmR')
    return Math.abs(c[1] + 0.135) < 0.02 && !/flag|patch/.test(f) ? 'arm' + g[4] : null;
  if (g === 'cuffL' || g === 'cuffR')
    return (Math.abs(c[1] - (-D.fore + 0.095)) < 0.02 && sz[1] < 0.05) ||
      (c[1] < -D.fore + 0.115 &&
        /^(alu|blue|redMetal|darkMetal)$/.test(f) &&
        Math.hypot(c[0], c[2]) < 0.075 &&
        sz[1] < 0.03)
      ? 'wrist' + g[4]
      : /^(web|shell|label|steel|alu|chrome|paper|page|mirror|check)/.test(f)
        ? 'cuffKit'
        : null;
  if (g !== 'chest' || f === 'torso') return null;
  const ax = Math.abs(c[0]);
  if (
    Math.abs(c[1] - D.neck[1]) < 0.035 &&
    (f === 'alu' || f === 'darkMetal') &&
    sz[1] < 0.08 &&
    (sz[0] > 0.25 || Math.abs(Math.hypot(c[0], c[2] - D.neck[2]) - 0.147) < 0.015)
  )
    return 'neckRing';
  if (
    c[2] < -0.05 &&
    (f === 'cream' || /^num/.test(f) || ((f === 'shellGrey' || f === 'black' || f === 'label') && c[1] < 0.66 + dy))
  )
    return 'safer';
  if (c[2] < -0.11) return 'backpack';
  if (c[1] < D.waist[1] + 0.03 && sz[0] > 0.3) return 'waistBearing';
  if (c[1] > D.neck[1] - 0.01) return 'helmet';
  if (ax > 0.15 && c[1] > 0.36 + dy && Math.abs(c[2]) < 0.08) return f === 'cloth' ? null : 'shoulder' + N;
  if (c[0] < -0.09 && c[1] > 0.43 + cy && c[2] < 0.18) return null;
  if (ax > 0.13 && c[1] < 0.185 + cy && c[2] < 0.2 && (f === 'web' || f === 'steel')) return 'waistBearing';
  if (Math.abs(c[0] + 0.07) < 0.01 && Math.abs(c[1] - 0.225 - cy) < 0.01 && c[2] < 0.22) return 'dcm';
  if (c[2] > 0.1) return c[1] < 0.255 + cy || c[2] > 0.33 || (ax > 0.2 && c[0] < 0) ? 'workstation' : 'dcm';
  return null;
}
const STRIPPED = new WeakMap();
/*                                                                                                                    */
export function stripAstro(model, names, D = LIVE.dim) {
  if (!model?.mesh || !model.parts || !names.length) return model;
  let C = STRIPPED.get(model);
  if (!C) STRIPPED.set(model, (C = new Map()));
  const key = [...names].sort().join();
  if (C.has(key)) return C.get(key);
  const drop = new Set(names),
    P = model.mesh.positions,
    I = model.mesh.indices,
    out = new Uint32Array(I.length),
    parts = [];
  const par = new Int32Array(P.length / 3).fill(-1),
    find = (v) => {
      while (par[v] !== v) {
        par[v] = par[par[v]];
        v = par[v];
      }
      return v;
    };
  let n = 0,
    removed = 0;
  for (const p of model.parts) {
    const st = n,
      g = p.group,
      f = String(p.name || '').split('-' + g + '-')[1] || '';
    if (!/^(chest|scye|uarm|cuff)/.test(g) || f === 'torso') {
      out.set(I.subarray(p.start, p.start + p.count), n);
      n += p.count;
    } else {
      for (let i = p.start; i < p.start + p.count; i++) par[I[i]] = I[i];
      for (let i = p.start; i < p.start + p.count; i += 3) {
        const a = find(I[i]);
        par[find(I[i + 1])] = a;
        par[find(I[i + 2])] = a;
      }
      const B = new Map();
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = I[i],
          r = find(v);
        let b = B.get(r);
        if (!b)
          B.set(
            r,
            (b = [
              [1e9, 1e9, 1e9],
              [-1e9, -1e9, -1e9],
            ]),
          );
        for (let k = 0; k < 3; k++) {
          const x = P[v * 3 + k];
          if (x < b[0][k]) b[0][k] = x;
          if (x > b[1][k]) b[1][k] = x;
        }
      }
      for (const b of B.values()) b.push(drop.has(islandOf(g, f, b[0], b[1], D)));
      for (let i = p.start; i < p.start + p.count; i += 3) {
        if (B.get(find(I[i]))[2]) {
          removed++;
          continue;
        }
        out[n++] = I[i];
        out[n++] = I[i + 1];
        out[n++] = I[i + 2];
      }
    }
    if (n > st) {
      const q = { ...p, id: parts.length, start: st, count: n - st };
      if (n - st < p.count) delete q.bounds;
      parts.push(q);
    }
  }
  let res = model;
  if (removed) {
    const idx = out.slice(0, n),
      ids = new Uint32Array(P.length / 3);
    for (const q of parts) for (let i = q.start; i < q.start + q.count; i++) ids[idx[i]] = q.id;
    res = {
      name: model.name + '-g' + C.size,
      mesh: { ...model.mesh, indices: idx, partIds: ids },
      parts,
      meta: { ...model.meta },
      bounds: model.bounds,
      triangles: n / 3,
    };
  }
  C.set(key, res);
  return res;
}

/*                                                      */
function scan(body, dur = 5) {
  const r = { tool: false, cargo: false };
  if (typeof body.grip !== 'function') return r;
  try {
    for (let i = 0; i <= 20; i++)
      for (const k of ['L', 'R']) {
        const g = body.grip((dur * i) / 20, k);
        if (holdsTool(g)) r.tool = true;
        if (g?.held && !isTool(g.kind) && /cargo|unit|bag|load/i.test(String(g.on || '') + ' ' + String(g.kind || '')))
          r.cargo = true;
      }
  } catch {}
  return r;
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/*                                                                                                */
export function watchAstro(ctx) {
  const mod = ctx?.mods?.astro;
  if (!mod || !ctx.live?.('astro')) return null;
  if (mod.gearLater) return mod.gearLater;
  const build = mod.default?.build || mod.build;
  if (typeof build !== 'function') return null;
  const later = { on: false, jobs: [] };
  const w = async function (c) {
    later.on = true;
    later.jobs = [];
    let r;
    try {
      r = await build.call(this, c);
    } finally {
      later.on = false;
    }
    for (const j of later.jobs)
      try {
        j(r || {}, c);
      } catch (e) {
        console.warn('gear: kit fit', e);
      }
    later.jobs = [];
    return r;
  };
  const copy = { ...mod, build: w, gearLater: later };
  if (mod.default && typeof mod.default === 'object') copy.default = { ...mod.default, build: w };
  try {
    ctx.mods.astro = copy;
  } catch {
    return null;
  }
  return ctx.mods.astro === copy ? later : null;
}
/*                                                                                       */
function sleeve(body, D) {
  const seg = body.suit?.soft?.segs?.find((q) => q.f === 'arm' || /^arm/.test(String(q.f || '')));
  const end = seg?.s1 > D.upper ? seg.s1 - D.upper : D.fore - 0.09;
  const at = (s) => {
    try {
      if (seg?.radius) {
        let m = 0;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * 6.2832,
            r = seg.radius(D.upper + s, a, Math.sin(a), Math.cos(a));
          m = Math.max(m, r[0], r[1]);
        }
        if (m > 0.04 && m < 0.16) return m;
      }
    } catch {}
    return 0.088 - 0.12 * Math.max(0, s - 0.05);
  };
  return { at, end: Math.min(Math.max(end, 0.14), D.fore - 0.05) };
}
/*                                                                     */
function surroundings(body, D, o, dur, show) {
  const M = boneMatrix(body),
    caps = [],
    boxes = [],
    hulls = [];
  const R = body.env?.hull || 0;
  const loads = [];
  const take = (b, size) => {
    if (typeof b === 'function') loads.push({ b, size });
  };
  if (o.avoid) [].concat(o.avoid).forEach((b) => take(b?.at || b, b?.size));
  take(show?.bag, show?.size);
  take(body.perf?.bag, body.perf?.size);
  for (const src of [show, body.perf])
    for (const k of ['bags', 'loads', 'units', 'unit', 'avoid'])
      for (const b of [].concat(src?.[k] || [])) take(b?.at || b?.path || b?.bag || b, b?.size);
  const N = 24;
  let legR = 0.125,
    armR = 0.085;
  try {
    const seg =
      body.suit?.soft?.segs?.find((q) => !q.f && q.s1 > 0.7) || body.suit?.soft?.segs?.find((q) => q.f === 'leg');
    const r = seg?.radius?.(0.2, 0, 0, 1);
    if (r?.[0] > 0.08 && r[0] < 0.2) legR = Math.max(r[0], r[1]) + 0.005;
  } catch {}
  armR = sleeve(body, D).at(0.08);
  for (let i = 0; i <= N; i++) {
    const t = (dur * i) / N,
      W = M(t, 'chest'),
      I = m4inv(W),
      L = (p) => m4p(I, p);
    for (const k of ['L', 'R']) {
      const wr = L(m4p(M(t, 'hand' + k), [0, 0, 0])),
        el = L(m4p(M(t, 'farm' + k), [0, 0, 0])),
        sh = L(m4p(M(t, 'uarm' + k), [0, 0, 0]));
      const H = M(t, 'hand' + k),
        tip = L(m4p(H, [0, -0.15, -0.01])),
        palm = L(m4p(H, [0, -0.08, -0.02]));
      caps.push([el, wr, armR - 0.01], [wr, palm, 0.055], [palm, tip, 0.05], [lerp3(sh, el, 0.4), el, armR]);
      const hp = L(m4p(M(t, 'thigh' + k), [0, 0, 0])),
        kn = L(m4p(M(t, 'shin' + k), [0, 0, 0]));
      caps.push([lerp3(hp, kn, 0.3), kn, legR - 0.015]);
    }
    if (typeof body.perf?.tool === 'function')
      try {
        const T = body.perf.tool(t);
        if (T?.length === 16) {
          const q = (p) => L(m4p(T, p));
          caps.push([q([0, 0.125, -0.1]), q([0, 0.125, 0.3]), 0.045], [q([0, -0.11, 0.02]), q([0, 0.1, 0]), 0.04]);
        }
      } catch {}
    if (R > 1 && Math.hypot(W[13], W[14]) > R) hulls.push(W);
    for (const { b, size } of loads) {
      let g;
      try {
        g = b(t);
      } catch {
        continue;
      }
      const G = g?.matrix || (g?.length === 16 ? g : null) || (g?.position ? m4(g.position) : null);
      if (!G) continue;
      const c = L([G[12], G[13], G[14]]);
      if (Math.hypot(...c) > 1.6) continue;
      const s = g.size?.length === 3 ? g.size : size?.length === 3 ? size : [0.7, 0.5, 0.42];
      boxes.push({ T: m4mul(m4inv(G), W), h: s.map((v) => v / 2) });
    }
  }
  const C = caps.filter(
    (c) =>
      (Math.max(c[0][2], c[1][2]) > -0.05 &&
        Math.min(c[0][1], c[1][1]) < 0.5 &&
        Math.min(Math.abs(c[0][0]), Math.abs(c[1][0])) < 0.6) ||
      c[0][0] * c[1][0] < 0,
  );
  const segD = (p, a, b) => {
    const d = sub(b, a),
      l = dot(d, d),
      t = l > 1e-9 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l)) : 0;
    return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t);
  };
  const clear = (shape) => {
    let g = 1;
    for (const [a, b, r] of shape) {
      const n = Math.max(1, Math.ceil(Math.hypot(...sub(b, a)) / 0.04));
      for (let i = 0; i <= n; i++) {
        const p = lerp3(a, b, i / n);
        for (const c of C) {
          const d = segD(p, c[0], c[1]) - r - c[2];
          if (d < g) {
            g = d;
            if (g < -0.05) return g;
          }
        }
        for (const B of boxes) {
          const q = m4p(B.T, p);
          const e = [0, 1, 2].map((j) => Math.abs(q[j]) - B.h[j]);
          const d =
            Math.hypot(Math.max(e[0], 0), Math.max(e[1], 0), Math.max(e[2], 0)) +
            Math.min(Math.max(...e), 0) -
            r -
            0.03;
          if (d < g) {
            g = d;
            if (g < -0.05) return g;
          }
        }
        for (const W of hulls) {
          const q = m4p(W, p);
          const d = Math.hypot(q[1], q[2]) - R - r - 0.04;
          if (d < g) g = d;
        }
      }
    }
    return g;
  };
  return { clear, loads: loads.length };
}
/*                                                                                        */
function faceOn(body, D, k, sg, dur) {
  const M = boneMatrix(body);
  let x = 0,
    z = 0;
  for (let i = 0; i <= 10; i++) {
    const t = (dur * i) / 10,
      I = m4inv(M(t, 'cuff' + k)),
      W = M(t, 'chest');
    const eye = m4p(I, m4p(W, [D.head[0], D.head[1], D.head[2] + 0.12])),
      out = m4d(I, m4d(W, norm([sg * 0.6, 0.4, 1])));
    const e = norm([eye[0], 0, eye[2]]),
      v = [e[0] + out[0] * 1.1, e[2] + out[2] * 1.1],
      l = Math.hypot(...v) || 1;
    x += v[0] / l;
    z += v[1] / l;
  }
  return Math.hypot(x, z) > 1e-3 ? norm([x, 0, z]) : [0, 0, 1];
}

export function mountOnAstro(body, o = {}, load = loadGear) {
  const D = { ...LIVE.dim, ...(o.dim || {}) },
    who = o.who || 'A',
    id = o.id || 'astro.' + who;
  const env = o.env || body.env,
    shot = o.shot || env?.shot;
  if (env && (env.shot || shot)) {
    const G = (globalThis.__gearSurf ||= {});
    (G.env ||= {})[env.shot || shot] = env;
  }
  let list = [...(o.parts || RECOMMENDED), ...(o.add || [])].filter((n) => !(o.without || []).includes(n));
  const opts = { cuff: false, neckRing: { cuff: true }, ...o };
  for (const k of [
    'who',
    'shot',
    'parts',
    'add',
    'without',
    'tool',
    'dim',
    'grip',
    'strip',
    'S',
    'id',
    'detail',
    'mover',
    'toolOpts',
    'lights',
    'env',
    'duration',
    'gloves',
    'kit',
    'carry',
    'avoid',
    '_later',
    '_asked',
  ])
    delete opts[k];
  if (o.lod == null && o.detail != null) opts.lod = o.detail >= 0.9 ? 0 : o.detail >= 0.55 ? 1 : 2;
  if (shot === 'wide' && opts.lod == null) opts.lod = 1;
  const near = shot === 'close' || shot === 'lock';
  if (near && o.lod == null) opts.lod = 0;
  const seen = scan(body, o.duration);
  const dur = o.duration || 5;
  const rigged = typeof body.joints === 'function' && typeof body.state === 'function';
  const kit =
    o.kit !== false &&
    rigged &&
    !o.fit?.mws &&
    (o.workstation === undefined || typeof o.workstation !== 'object') &&
    (o.kit === true || list.includes('workstation'));
  const later = kit && o._later?.on ? o._later : null;
  if (!kit && o.workstation === undefined && o.folded === undefined) {
    if (who === 'C') opts.workstation = false;
    else if (
      seen.cargo ||
      (shot && (who === 'A' || seen.tool)) ||
      ((shot === 'work-2' || shot === 'close') && who === 'B') ||
      shot === 'lock'
    )
      opts.workstation = 'folded';
  }
  const base = astroFit(D),
    fit = { ...base };
  if (list.includes('waistBearing')) delete fit.waist.rings;
  for (const k in o.fit || {})
    if (!(k === 'back' && oldBack(o.fit[k])))
      fit[k] = Array.isArray(o.fit[k]) ? { ...base[k], at: o.fit[k] } : { ...base[k], ...o.fit[k] };
  if (o.fit?.neck && !o.fit.neckRing) fit.neckRing = { ...fit.neck, scale: base.neckRing.scale };
  const gone = list.slice();
  if (opts.workstation === false) list = list.filter((n) => !n.startsWith('workstation'));
  const held0 = o.tool === undefined || o.tool === 'auto' ? seen.tool : !!o.tool;
  const busy = held0 || who === 'C' || shot === 'close' || shot === 'lock';
  let chosen = null;
  const side = who === 'B' ? -1 : 1,
    piece = o.carry,
    free = shot === 'close' ? (o.toolOpts?.stow === 'R' ? -1 : 1) : 0;
  const fitKit = (show) => {
    let S;
    globalThis.__x13clipRaw = (globalThis.__x13clipRaw || 0) + 1;
    try {
      S = surroundings(body, D, o, dur, show);
    } finally {
      globalThis.__x13clipRaw--;
    }
    const ws = o.workstation ?? (o.folded === true ? 'folded' : o.folded === false ? 'open' : undefined);
    const strict = ws !== undefined && (o._asked || !body.perf?.gear || body.perf.gear.workstation !== ws);
    let frames = ['open', 'half', 'flat'];
    if (ws === 'folded' || ws === 'flat') frames = strict ? ['flat'] : ['half', 'flat'];
    else if (ws === 'open' || ws === true) frames = ['open', 'half'];
    else if (who === 'C') frames = ['flat'];
    const blind = !S.loads && (seen.cargo || near || (shot === 'work-2' && who !== 'C'));
    if ((blind || shot === 'lock') && ws === undefined) frames = ['flat'];
    const p = planKit(S.clear, {
      frames,
      held: busy,
      max: who === 'C' || near ? 1 : 2,
      side,
      carry: piece,
      free,
      depth: (blind || shot === 'lock') && frames[0] === 'flat' ? 0.32 : 0,
    });
    return routeKit(
      { frame: p.frame, pick: p.pick },
      shot,
      who,
      body,
      dur,
      { held: busy, side, carry: piece, ...(free ? { free } : {}) },
      S.clear,
      kitItems,
      kitFrame,
    );
  };
  const kitOpts = () => ({
    ...opts,
    who,
    fit: { ...fit, workstation: fit.carry },
    workstation: { plan: chosen, held: busy, side, ...(free ? { free } : {}), ...(piece ? { piece } : {}) },
  });
  const wears = kit && list.includes('workstation');
  if (wears) {
    delete opts.workstation;
    delete opts.folded;
    chosen = later ? { frame: 'flat', pick: {} } : fitKit(null);
  }
  const cuffs = [];
  if (kit) {
    const sl = sleeve(body, D);
    for (const [n, k, sg, back] of [
      ['checklist', 'L', 1, 0.065],
      ['wristMirror', 'R', -1, 0.05],
    ]) {
      if ((o.without || []).includes(n) || list.includes(n)) continue;
      const s = Math.max(0.08, sl.end - back),
        r = +(Math.max(sl.at(s - 0.02), sl.at(s), sl.at(s + 0.02)) + 0.004).toFixed(3);
      const sh = [D.shoulder[0] * sg, D.shoulder[1] - D.upper, D.shoulder[2]];
      if (!o.fit?.[n])
        fit[n] = {
          at: [sh[0], sh[1] - s, sh[2]],
          axis: [0, -1, 0],
          fwd: faceOn(body, D, k, sg, dur).map((v) => +v.toFixed(3)),
          r,
        };
      if (!o.fit?.[n]) fit[n] = x13clipWrist(body, D, n, k, fit[n], dur, shot);
      cuffs.push(n);
    }
    list.push(...cuffs);
  }
  const build = () => {
    const q = wears ? kitOpts() : { ...opts, who, fit };
    return load({ ...q, ...x13clipClasp(fit, q), only: [...new Set(list)], worn: list });
  };
  let gear = build();
  const pose = astroPose(body, D),
    movers = [];
  const hc = gear.attach['helmet.center'];
  if (hc && shot) {
    const G = (globalThis.__gearSurf ||= {});
    ((G.heads ||= {})[shot] ||= {})[who] = { c: hc.at, pose: (t) => pose('chest', t, 'helmet') };
  }
  const sink = {
    add() {},
    light: (l) => o.S?.light?.(l),
    move: (i, model, p, it) => {
      movers.push({ id: i, model, pose: p, ...it });
      return i;
    },
  };
  if (list.length)
    gear.mount(sink, id + '.gear', pose, {
      parts: list,
      split: list.some((n) => n.startsWith('shoulder')),
      lights: o.lights,
    });
  if (shot === 'lock' && who === 'C' && cuffs.includes('checklist') && !o.fit?.checklist && !o.S)
    x13clipLock(fit, movers, id, gear, (q) =>
      load({ ...opts, who, fit: { ...fit, ...q }, ...x13clipClasp(q, opts), only: ['checklist'], worn: list }),
    );
  if (later && wears)
    later.jobs.push((show) => {
      chosen = fitKit(show);
      gear = build();
      for (const m of movers) {
        const b = m.id.slice((id + '.gear.').length),
          ns = list.filter((n) => (list.some((q) => q.startsWith('shoulder')) ? n : gear.parts[n].bone) === b);
        if (ns.includes('workstation'))
          m.model = ns.length === 1 ? gear.parts[ns[0]].model : gear.merged(ns, `${id}.gear-${b}`);
      }
      if (res) {
        res.gear = gear;
        res.kit = chosen;
      }
    });
  const want =
    o.tool === undefined || o.tool === 'auto' ? (seen.tool ? 'auto' : null) : o.tool === true ? 'R' : o.tool || null;
  const held = want
    ? holdTool(body, want, {
        lod: opts.lod,
        ...(shot === 'close' ? { keep: true, duration: dur } : {}),
        number: o.number ?? (who === 'A' ? '5' : '8'),
        ...(o.gloves !== undefined ? { gloves: o.gloves } : {}),
        ...(o.toolOpts || {}),
        id: id + '.tool',
        _own: want === 'auto' && o.tool === undefined,
      })
    : null;
  if (held) movers.push(held);
  const tool = (t) => (held ? held.pose(t) : null);
  const cut = [...(o.strip !== false ? gone : []), ...(cuffs.length ? ['cuffKit'] : [])];
  const bare = cut.length && body.model ? stripAstro(body.model, cut, D) : body.model;
  let all = movers;
  if (o.mover !== false && body.mover) all = [{ ...body.mover(id), model: bare }, ...movers];
  if (o.S) for (const { id: i, model, pose: p, ...rest } of all) o.S.move(i, model, p, rest);
  if (all !== movers && !o.S)
    try {
      x13wrists(all, { gearPart, pose, D, id, shot, lod: opts.lod || 0, list });
    } catch (e) {
      console.warn('gear: wrist rings', e);
    }
  const at = (key, t) => {
    const [n, k] = key.split('.');
    if (n === 'pgt' && held) return held.at(k, t);
    return gear.at(key, pose(gear.parts[n]?.bone || 'chest', t, n));
  };
  const mine = list.includes('waistBearing'),
    rings = mine
      ? [gear.attach['waistBearing.tetherL'].at, gear.attach['waistBearing.tetherR'].at]
      : [D.ring, [-D.ring[0], D.ring[1], D.ring[2]]];
  const front = gear.attach['dcm.front']?.at || [0, 0.36, 0.3],
    hip = m4([0, D.hip[1], 0]);
  const joints = (t) => {
    const M = pose('chest', t),
      j = body.joints?.(t) || {};
    return {
      gearFrame: j.gearFrame || m4mul(M, hip),
      tetherL: (!mine && j.tetherL) || m4p(M, rings[0]),
      tetherR: (!mine && j.tetherR) || m4p(M, rings[1]),
    };
  };
  const res = {
    movers: all,
    gearMovers: movers,
    model: bare,
    gear,
    parts: list,
    kit: chosen,
    replaces: Object.fromEntries(gone.map((n) => [n, REPLACES[n]])),
    pose,
    at,
    joints,
    tool,
    chestFront: front[2] - D.chest[2],
  };
  return res;
}
