//
import * as LAY from '../layout.js';
import { installSurfaces, setShotEnv, shotEnv } from './surf.js';
import { suitFor, makeBody, jointsOf, gripOf, loadFabric } from './body.js';
import { solve, neutral, DIM, gripQ, wristFor, boneQ, GRIP } from './rig.js';
import * as ACTS from './acts.js';
export * as acts from './acts.js';
export * as rig from './rig.js';
export * as motion from './motion.js';
export { jointsOf, gripOf, setShotEnv, shotEnv };
import { findHands, prepareGloves, mountGloves } from './gloves.js';
import { tether, safetyLine, bagProp } from './props.js';
import { add, sub, mul, mad, norm, mix, qlook, qmul, qinv, qrot, qbasis, xinv, xf, mat, QI } from './math.js';

const LOOKS = {
  A: { stripes: true, num: 'num' },
  B: { stripes: false, num: 'num2' },
  C: { stripes: false, num: 'num', tools: false },
};
const detail = (lod) => (lod == null ? 1 : lod === 0 ? 1 : lod === 1 ? 0.6 : lod);

function fromMatrix(m) {
  return {
    q: qbasis(norm([m[0], m[1], m[2]]), norm([m[4], m[5], m[6]]), norm([m[8], m[9], m[10]])),
    p: [m[12], m[13], m[14]],
  };
}

/**
 * One astronaut anywhere.
 * opts: { who: 'A'|'B'|'C', position, up, forward, stripes, detail (0.4..1), energy, sun, env,
 *         act: 'idle' | 'traverse', spec: t => ({ root, handL, handR, footL, footR, gripL, gripR }), perf,
 *         gear, gloves (false leaves them off, or options for mountOnAstro and wearGloves), id, shot, ctx }
 * Wears gear from ../gear and gloves from ../hands when those are installed. `add` and `movers` carry them.
 */
export async function loadAstronaut(o = {}) {
  installSurfaces({ ...(o.sun ? { sun: o.sun } : {}), ...(o.env || {}) });
  const look = {
    ...(LOOKS[o.who || 'A'] || LOOKS.A),
    ...(o.stripes != null ? { stripes: o.stripes } : {}),
    ...(o.red != null ? { stripes: o.red } : {}),
    lod: o.detail ?? 1,
  };
  const who = o.who || 'A',
    trav = !o.perf && o.act === 'traverse';
  const lay = o.layout || { ...LAY.L, hull: LAY.hull };
  const { gear, hands } = await findWear(
    o.ctx || { ...(o.shot ? { shot: o.shot } : {}), ...(trav ? { layout: lay } : {}) },
    o,
  );
  if (o.fabric !== false) await loadFabric(o.ctx || {});
  let perf,
    whole = null;
  if (o.perf) {
    if (typeof o.perf === 'function') perf = o.perf;
    else {
      whole = o.perf;
      perf = whole.sample;
    }
  } else if (trav) {
    whole = ACTS.traverse(ACTS.layoutOf(lay), o.energy ?? 1);
    perf = whole.sample;
  } else if (o.spec)
    perf = (t) => {
      const s = o.spec(t),
        T = s.root.q ? s.root : fromMatrix(s.root),
        inv = xinv(T),
        inp = neutral();
      ['L', 'R'].forEach((k, i) => {
        const h = s['hand' + k],
          f = s['foot' + k],
          sg = i ? -1 : 1;
        if (h) {
          const g = xf(inv, h),
            sh = [DIM.shoulder[0] * sg, DIM.shoulder[1], 0],
            q = boneQ(norm(sub(g, sh)), [sg, 0.6, -0.2]);
          inp.arm[i] = { ...inp.arm[i], wrist: wristFor(g, q), handQ: q, grip: s['grip' + k] ?? 0.8 };
        }
        if (f) inp.leg[i] = { ...inp.leg[i], ankle: xf(inv, f) };
      });
      return { T, input: inp };
    };
  else {
    const T = { q: qlook(o.forward || [0, 0, 1], o.up || [0, 1, 0]), p: o.position || [0, 0, 0] };
    const P = solve(o.input || neutral());
    perf = () => ({ T, P });
  }
  if (!gear && !hands) return makeBody(suitFor(look), perf);
  const name = o.id || 'astro.' + who;
  const env = { ...(o.shot ? { shot: o.shot } : {}), ...(o.sun ? { sun: o.sun } : {}), ...(o.env || {}) };
  const { b, movers } = dress(gear, hands, {
    who,
    name,
    look,
    sample: perf,
    perf: whole,
    env,
    shot: o.shot,
    go: obj(o.gear),
    glo: { cheap: look.lod < 0.55, ...obj(o.gloves) },
  });
  b.movers = movers;
  b.add = (S, id = name) => {
    let first;
    movers.forEach(({ id: i, model, pose, ...rest }, k) => {
      const r = S.move(id + i.slice(name.length), model, pose, rest);
      if (!k) first = r;
    });
    return first;
  };
  return b;
}

const vec = (v) => (v && v.length === 3 ? Array.from(v) : v?.dir?.length === 3 ? Array.from(v.dir) : null);
function envOf(ctx, E, d) {
  let sun = vec(d);
  if (!sun)
    try {
      sun = vec(ctx.over?.sun) || vec(ctx.sun);
    } catch {}
  const e = ctx.earth || {};
  Object.assign(E, {
    ...(sun ? { sun } : {}),
    ...(e.up
      ? {
          up: Array.from(e.up),
          center: vec(e.center) || mul(e.up, -1),
          radiusDeg: e.radiusDeg ?? 70,
          radius: e.radius,
          alt: e.alt,
          light: vec(e.sun),
        }
      : {}),
  });
  return E;
}

/*                                                                                                  */
async function takeProps(list, ctx, crew, out) {
  const one = async (p) => {
    if (!p) return;
    if (typeof p === 'function') return one(await p(ctx, crew));
    if (Array.isArray(p)) {
      for (const q of p) await one(q);
      return;
    }
    if (typeof p.add === 'function' && !p.pose) return one(await p.add(ctx, crew));
    if (p.model || p.models) {
      (typeof p.pose === 'function' || typeof p.at === 'function' ? out.movers : (out.statics ||= [])).push(p);
      return;
    }
    for (const k of ['movers', 'statics', 'lights', 'effects', 'raw'])
      if (p[k]) (out[k] ||= []).push(...[].concat(p[k]));
  };
  for (const p of list || [])
    try {
      await one(p);
    } catch (e) {
      console.warn('[astro] prop failed:', e?.message || e);
    }
}

const GEAR = ['helmet', 'neckRing', 'backpack', 'safer', 'dcm', 'workstation'];
/*                                                            */
async function findGear(ctx) {
  let g = ctx.built?.gear;
  if (!g && !ctx.outside)
    try {
      const m = await import(new URL('../gear/index.js', import.meta.url).href);
      await m.setup?.();
      g = (await m.build?.(ctx)) || m;
    } catch {
      g = null;
    }
  return g?.mountOnAstro ? g : null;
}

const obj = (v) => (v && typeof v === 'object' ? v : {});
/*                                                                       */
async function findWear(ctx, cfg) {
  const gear = cfg.gear === false ? null : await findGear(ctx);
  let hands = cfg.gloves === false ? null : await findHands(ctx);
  if (hands)
    try {
      prepareGloves(hands);
    } catch (e) {
      console.warn('[astro] gloves failed:', e?.message || e);
      hands = null;
    }
  return { gear, hands };
}
/*                                                        */
function dress(gear, hands, { who, name, look, sample, perf, env, shot, go = {}, glo = {} }) {
  const d = look.lod;
  const parts = gear
    ? [...(go.parts || gear.RECOMMENDED || GEAR), ...(go.add || [])].filter((n) => !(go.without || []).includes(n))
    : [];
  if (hands) look = { ...look, skip: hands.wearGloves ? ['gloves'] : ['gloves', 'wristL', 'wristR'] };
  const make = (l, g) => {
    const b = makeBody(suitFor(l), sample);
    if (perf) b.perf = perf;
    if (env) b.env = env;
    let gm = [];
    if (g) {
      gm = mountGloves(g, b, name, d, { who, ...(shot ? { shot } : {}), ...glo });
      //
      const g0 = b.grip,
        W = b.gloves;
      if (W?.grip)
        b.grip = (t, side = 'R') => {
          const r0 = g0(t, side);
          if (r0.kind !== 'tool' || r0.seat) return r0;
          const r = W.grip(t, r0.side);
          return { ...r0, point: r.point, axis: r.axis, up: r.up, forward: r.forward, matrix: r.matrix };
        };
    }
    return [b, gm];
  };
  const bare = hands ? { ...look, skip: undefined } : look;
  if (hands) delete bare.skip;
  let b, gm;
  const full = gear ? { ...look, skip: [...parts, ...(look.skip || [])] } : look;
  try {
    [b, gm] = make(full, hands);
  } catch (e) {
    if (!hands) throw e;
    console.warn('[astro] gloves failed:', e?.message || e);
    hands = null;
    look = bare;
    [b, gm] = make(gear ? { ...look, skip: parts } : look, null);
  }
  let ms = null;
  if (gear)
    try {
      //
      const w = gear.mountOnAstro(b, {
        who,
        id: name,
        detail: d,
        shot,
        strip: false,
        ...go,
        parts,
        fit: { back: { at: [0, 0.585, -0.175], scale: [0.97, 0.88, 1] }, ...(go.fit || {}) },
      });
      b.gear = w;
      ms = w.movers;
      if (parts.includes('waistBearing')) {
        const j0 = b.joints;
        b.joints = (t) => ({ ...j0(t), ...w.joints(t) });
      }
    } catch (e) {
      console.warn('[astro] gear failed:', e?.message || e);
      [b, gm] = make(look, hands);
    }
  return { b, movers: [...(ms || [b.mover(name)]), ...gm] };
}

/*                                     */
export async function build(ctx = {}) {
  const cfg = ctx.cfg || {},
    E = cfg.energy ?? ctx.energy ?? 1;
  const L = ctx.layout?.rails ? ctx.layout : ctx.layout?.L || LAY.L;
  const G = ACTS.layoutOf(L.hull ? L : { ...L, hull: ctx.hull || LAY.hull });
  G.ctx = ctx;
  G.mods = ctx.mods || {};
  G.built = ctx.built || {};
  G.shot = ctx.shot || 'work';
  G.duration = ctx.duration || 5;
  const shot = ctx.shot || 'work';
  //
  const env = envOf(ctx, { shot, hull: G.R });
  installSurfaces({ hull: G.R, ...(env.sun ? { sun: env.sun } : {}), ...(env.up ? { up: env.up } : {}) });
  const publish = (id) =>
    setShotEnv(id, {
      ...(env.sun ? { sun: env.sun } : {}),
      ...(env.up ? { up: env.up, radiusDeg: env.radiusDeg } : {}),
    });
  publish(shot);
  if (ctx.later !== undefined || ctx.outside)
    (ctx.later ||= []).push((q) => {
      envOf(ctx, env, q.shot?.sun);
      publish(q.id || shot);
    });
  const { gear, hands } = await findWear(ctx, cfg);
  if (cfg.fabric !== false) await loadFabric(ctx);
  const show = await ACTS.forShotAsync(shot, G, E, cfg);
  const lod = cfg.detail ?? detail(ctx.lod);
  const crew = {},
    movers = [];
  for (const [id, p] of Object.entries(show.cast)) {
    //
    const near = show.supplied || shot === 'lock' || shot === 'close';
    const d = near
      ? (cfg.detail ?? 1)
      : id === 'A' || (shot === 'work-2' && id === 'B')
        ? lod
        : Math.min(lod, cfg.far ?? 0.6);
    // dress() calls gear.mountOnAstro
    const { b, movers: ms } = dress(gear, hands, {
      who: id,
      name: 'astro.' + id,
      look: { ...(LOOKS[id] || LOOKS.B), lod: d },
      sample: p.sample,
      perf: p,
      env,
      shot,
      go: { ...obj(cfg.gear), ...(p.gear || {}) },
      glo: { ...(near && d >= 0.55 ? { cheap: false } : {}), ...obj(cfg.gloves), ...obj(p.gloves) },
    });
    crew[id] = b;
    movers.push(...ms);
  }
  //
  const own = cfg.props ?? !(ctx.live?.('soft') || (ctx.standin?.('soft') && !cfg.ownProps));
  if (own) {
    if (crew.A)
      movers.push(
        tether(
          'tether-A',
          safetyLine(
            show.anchor?.length === 3 ? show.anchor : G.hull(G.rails.fwd.a[0] - 0.2, G.rails.fwd.th - 3, 0.05),
            (t) => crew.A.joints(t).waist,
            G.R,
          ),
        ),
      );
    if (show.bag) movers.push(bagProp(show.bag, show.size || L.bag?.size));
  }
  const out = {
    crew,
    movers,
    joints: (t) => Object.fromEntries(Object.entries(crew).map(([k, b]) => [k, b.joints(t)])),
    events: show.events || [],
    contacts: show.contacts || [],
    grips: (t, id = 'A') => crew[id]?.grips(t),
    env,
    props: show.props || [],
  };
  //
  for (const [k, v] of Object.entries(show))
    if (
      !(k in out) &&
      ![
        'cast',
        'A',
        'B',
        'C',
        'from',
        'size',
        'models',
        'update',
        'view',
        'fx',
        'raw',
        'statics',
        'lights',
        'lightsAt',
        'deformers',
        'anchors',
        'instances',
        'effects',
        'sources',
        'passes',
        'createMovers',
        'fxKit',
        'camera',
        'sun',
        'sky',
        'exposure',
        'look',
        'focus',
        'bounds',
        'duration',
        'shadow',
        'moverShadow',
        'grade',
        'mesh',
        'positions',
        'softContacts',
      ].includes(k)
    )
      out[k] = v;
  if (show.bag) {
    out.bag = show.bag;
    out.handoff = show.handoff;
  }
  if (show.anchor) out.anchor = show.anchor;
  await takeProps(show.props, ctx, crew, out);
  return out;
}
export default { build, loadAstronaut };
