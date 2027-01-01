import * as __fm from '../../join-fast/motion/setup.js';

import * as K from './skel.js';
import { L } from './layout.js';
import { createFigure } from './figure.js';
import { Scene, prep, toModel, engineModel, I4 } from './draw.js';
import * as mats from './mats.js';
import * as fbMotion from './fb-motion.js';
import * as fbGear from './fb-gear.js';
import * as fbSoft from './fb-soft.js';
import { studioPerform, POSES } from './studio.js';
import { Geo } from './geo.js';
import { packChannels } from './folds.js';
import { twistTrack, twistTrackK } from './rig.js';
import { m4, m4mul, qlook, qeul, QI, add } from './util.js';
export { createFigure, K as skel };

const JOINTS = [
  ['foreL', 0.13],
  ['foreR', 0.13],
  ['shinL', 0.16],
  ['shinR', 0.16],
  ['thighL', 0.18],
  ['thighR', 0.18],
  ['armL', 0.14],
  ['armR', 0.14],
]
  .map(([j, r]) => [...K.BIND[j], r])
  .concat([[0, 1.15, 0.05, 0.2]]);
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const shared = new Map();
const once = (k, f) => {
  if (!shared.has(k)) shared.set(k, f());
  return shared.get(k);
};
async function load(name, cfg) {
  if (list(cfg.skip).includes(name)) return null;
  try {
    const m = await import(`./${name}/index.js`);
    return m.default && !Object.keys(m).some((k) => k !== 'default') ? m.default : m;
  } catch (e) {
    if (!/Failed to fetch|Cannot find|Importing a module|error loading dynamically/i.test(String(e?.message || e))) {
      console.error(`crew: ${name} failed to load: ${e?.stack || e}`);
      if (cfg.strict) throw e;
    }
    return null;
  }
}
export async function build(ctx) {
  const cfg = globalThis.__cfg?.crew || {};
  const shot = ctx.shot || 'work',
    dur = ctx.duration || L.shots?.[shot] || 5;
  const lod = cfg.lod ?? (shot === 'wide' ? 1 : 0),
    energy = cfg.energy ?? 1,
    strict = !!cfg.strict;
  const fail = (what, e) => {
    console.error(`crew: ${what} failed: ${e?.stack || e}`);
    if (strict) throw e;
  };
  const [motion, gear, soft] = await Promise.all(['motion', 'gear', 'soft'].map((n) => load(n, cfg)));
  for (const m of [soft, gear])
    if (m) {
      mats.addShaders(m.SHADERS);
      mats.addMats(m.MATS);
    }
  mats.install(shot);
  mats.setTagging(cfg.fxSurface ?? cfg.star);
  const gb = globalThis.__cfg?.gear?.bodyCloth ?? gear?.BODY_CLOTH;
  mats.setCloth(cfg.cloth, { ...(cfg.studio ? { hold: 0.1, holdStar: 0 } : {}), ...(gear && gb ? { own: 0 } : {}) });
  const studio = cfg.studio;
  let perform = (t) => fbMotion.perform(shot, t, { energy });
  let live = null;
  if (studio === 'replay') {
    const src = motion?.perform ? motion : fbMotion,
      from = cfg.from || 'work2',
      who = cfg.who || 'b';
    perform = (t) => {
      const r = src.perform(from, cfg.at ?? t, { energy }) || {},
        p = r[who];
      return { a: p ? { ...p, pos: [0, 1.0, 0], quat: qeul(0, cfg.yaw ?? 0) } : null, b: null };
    };
  } else if (studio) {
    const p = studioPerform(studio, cfg);
    perform = (t) => p(shot, t);
  } else if (motion?.perform) {
    try {
      for (const u of [0, 0.5, 1]) {
        const r = motion.perform(shot, u * dur, { energy });
        if (!r) throw new Error('perform returned nothing');
        for (const w of ['a', 'b']) if (r[w]) K.solve(r[w]);
      }
      live = motion;
      perform = (t) => motion.perform(shot, t, { energy });
    } catch (e) {
      fail('motion', e);
    }
  }
  const fixtures = live?.FIXTURES || {};
  const ctxFor = (name) => ({ ...ctx, loadBin: (f) => ctx.loadBin(`${name}/${f}`) });
  const opt = (name, who) => ({
    who,
    lod,
    shot,
    duration: dur,
    ctx: ctxFor(name),
    perform,
    fixtures,
    energy,
    layout: L,
  });
  const figs = {};
  for (const w of ['a', 'b']) {
    if (studio && w === 'b') continue;
    if (cfg.only && cfg.only !== w) continue;
    let present = false;
    for (let k = 0; k <= 8 && !present; k++) present = !!perform((k / 8) * dur)?.[w];
    if (!present) continue;
    let G = [];
    if (gear?.gear)
      try {
        G = list(await gear.gear(opt('gear', w))).filter((g) => g && (g.model || g.mesh));
      } catch (e) {
        fail('gear', e);
        G = [];
      }
    const drop = new Set(list(gear?.REPLACES));
    for (const g of G) {
      if (g.replaces) list(g.replaces).forEach((r) => drop.add(r === 'head' ? 'helmet' : r));
      else if (g.joint === 'head') drop.add('helmet');
      else if (g.joint === 'thighR') drop.add('umbilical');
    }
    const fb = once('gear' + lod, () => fbGear.gear({ lod })).filter((g) => !drop.has(g.name));
    const all = [...fb, ...G.map((g) => ({ ...g, model: g.model || g.mesh }))];
    const skinned = all.filter((g) => g.skin || g.model.skin || g.model.weights);
    const extras = skinned.map((g) => {
      const m = g.model;
      if (!m.mesh) return m;
      const M = m.mesh;
      return {
        positions: M.positions,
        normals: M.normals,
        uvs: M.uvs,
        ao: M.ao,
        indices: M.indices,
        parts: m.parts.map((p) => ({ start: p.start, count: p.count, mat: p.mat || { ...p, part: p } })),
        weights: m.weights || g.weights,
      };
    });
    const fig = createFigure({
      lod,
      boots: !drop.has('boots'),
      extras,
      correctives: cfg.correctives ?? 1,
      clav: cfg.clav,
      head: cfg.head,
      gear: [
        G.some((g) => g.name === 'belt') || drop.has('belt') ? 'belt' : '',
        G.some((g) => /^band/.test(g.name || '')) || drop.has('band') ? 'band' : '',
      ].filter(Boolean),
    });
    let twist = null;
    if (!studio || studio === 'replay')
      try {
        twist =
          live && __fm.on()
            ? twistTrackK(shot + w + energy, (t) => perform(t)?.[w], dur, { clav: cfg.clav, head: cfg.head })
            : twistTrack((t) => perform(t)?.[w], dur, { clav: cfg.clav, head: cfg.head });
      } catch (e) {
        fail('twist track', e);
      }
    figs[w] = { fig, twist, rigid: all.filter((g) => !skinned.includes(g)), cache: [] };
  }
  const frames = [];
  const frame = (t) => {
    let F = frames.find((f) => f.t === t);
    if (F) return F;
    let r;
    try {
      r = perform(t) || {};
    } catch (e) {
      fail('motion', e);
      r = fbMotion.perform(shot, t, { energy });
    }
    F = { t, r, a: null, b: null, st: {} };
    for (const w of ['a', 'b'])
      if (r[w]) {
        try {
          F[w] = figs[w] ? figs[w].fig.solve(r[w]) : K.solve(r[w]);
          if (figs[w]?.twist) F[w].twist = figs[w].twist(t);
        } catch (e) {
          fail('pose ' + w, e);
        }
      }
    const sat = r.sat || r.bag;
    F.sat = sat && sat.pos ? { press: [], ...sat, t, shot } : null;
    F.dep = { slide: 0, clamp: 0, lever: 0, ...(r.deployer || {}), sat: F.sat, t, shot };
    frames.unshift(F);
    if (frames.length > 6) frames.pop();
    return F;
  };
  const Fm = ctx.frame?.matrix ? Array.from(ctx.frame.matrix) : I4;
  const ident = Fm.every((v, i) => Math.abs(v - I4[i]) < 1e-9);
  const S = new Scene(`crew-${shot}`, ident ? (m) => m : (m) => m4mul(Fm, m), frame, strict);
  for (const w in figs) {
    const { fig, rigid } = figs[w];
    const lead = w === (cfg.lead || 'a'),
      bp = prep(fig.mesh);
    const form = shot === 'work2' ? 1 : 0;
    const pm = [
      lead || form
        ? {
            ...bp,
            parts: bp.parts.map((p) =>
              p.mat?.pattern === 1 ? { ...p, mat: { ...p.mat, lead: lead ? 1 : 0, form } } : p,
            ),
          }
        : bp,
      ...fig.extras.map((e) => prep(e.mesh, 'shell')),
    ];
    const model = fig.extras.length
      ? toModel('crew-body', pm)
      : once('body' + lod + lead + form, () => toModel('crew-body', pm));
    model.meta.joints = JOINTS;
    S.soft(
      w + '-body',
      model,
      (F) => F[w]?.skin.pelvis,
      (F, P, N) => {
        fig.pose(F.r[w], F[w]);
        P.set(fig.positions);
        N.set(fig.normals);
        let o = fig.positions.length;
        for (const e of fig.extras) {
          P.set(e.positions, o);
          N.set(e.normals, o);
          o += e.positions.length;
        }
      },
      { state: (F) => F[w] && packChannels(fig.drive(F.r[w], F[w])) },
    );
    for (const g of rigid) {
      try {
        const j = g.joint || 'chest';
        if (!K.BIND[j]) throw new Error('unknown joint ' + j);
        const st = (F) => (F[w] ? { t: F.t, shot, who: w, solved: F[w], pose: F.r[w], skin: F[w].skin[j] } : null);
        const place = (F, s) => (g.at ? ((x) => x && m4mul(s.skin, x))(g.at(s)) : s.skin);
        if (g.model.pose) S.mesh(`${w}-${g.name || j}`, g.model, st, place, 'shell');
        else
          S.rigid(`${w}-${g.name || j}`, engineModel(g.model, 'crew-' + (g.name || j), 'shell'), (F) => {
            const s = st(F);
            return s && place(F, s);
          });
      } catch (e) {
        fail('gear ' + (g.name || g.joint), e);
      }
    }
  }
  const piece = async (name, args, state, local, dflt, fallback, who, rigidDflt = 'world') => {
    const seen = new Map();
    const guess = (F, st, m) => {
      if (name !== 'sat' || !(m.update || m.movers)) return rigidDflt;
      if (seen.has(m)) return seen.get(m);
      let sp = rigidDflt,
        got = null;
      try {
        if (m.movers) got = list(m.movers)[0]?.at(st);
        else
          m.update(st, {
            set: (i, p) => {
              got ||= p && [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...p];
            },
            setMatrix: (i, a, b) => {
              got ||= b || a;
            },
            hide() {},
            setState() {},
            setGroup() {},
            setJoints() {},
          });
      } catch {}
      if (got && Math.hypot(...st.pos) > 1) {
        const d = Math.hypot(got[12] - st.pos[0], got[13] - st.pos[1], got[14] - st.pos[2]);
        if (d < 0.8) sp = 'world';
      }
      seen.set(m, sp);
      return sp;
    };
    const place = (F, st, m) => {
      const isSet = m.models || m.movers;
      const sp = m.space || (isSet ? guess(F, st, m) : dflt);
      return sp === 'local' ? local(F, st) : I4;
    };
    if (soft?.[name])
      try {
        const r = await soft[name](...args, opt('soft', who));
        if (r && S.add(name, r, state, place, fallback)) return;
        if (r === false) return;
      } catch (e) {
        fail('soft.' + name, e);
      }
    const fbn = name === 'bag' ? 'sat' : name;
    if (fbSoft[fbn])
      try {
        S.add(name, fbSoft[fbn](...args, opt('soft', who)), state, place, fallback);
      } catch (e) {
        fail('fallback ' + name, e);
      }
  };
  const memo = (F, k, f) => (k in F.st ? F.st[k] : (F.st[k] = f()));
  for (const w in figs)
    for (const s of ['L', 'R']) {
      const st = (F) =>
        memo(F, w + s, () => {
          if (!F[w]) return null;
          const p = F.r[w];
          return {
            skin: F[w].skin['hand' + s],
            grip: +(p.grip?.[s] ?? 0.3) || 0,
            kind: p.gripKind?.[s] || 'open',
            side: s,
            who: w,
            t: F.t,
            shot,
            solved: F[w],
            contact:
              list(F.r.contacts).find(
                (c) => c && String(c.who).toLowerCase() === w && String(c.hand).toUpperCase()[0] === s,
              ) || null,
          };
        });
      await piece('glove', [s], st, (F, s2) => s2.skin, 'local', 'glove', w);
    }
  if (!studio) {
    const probe = [0, 0.5, 1].map((u) => frame(u * dur));
    const legacy = probe.some((F) => F.r.bag && !F.r.sat);
    await piece(
      legacy && soft?.bag ? 'bag' : 'sat',
      [],
      (F) => F.sat,
      (F, s) => m4(s.pos, s.quat || QI),
      'local',
      'satBody',
      undefined,
      'local',
    );
    const slide = (sl) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, (sl || 0) * (L.deployer?.travel || 0), 1];
    if (L.deployer && cfg.deployer !== false)
      await piece(
        'deployer',
        [],
        (F) => F.dep,
        (F, s) => slide(s.slide),
        'world',
        'metal',
        undefined,
        'world',
      );
    if (L.berth && cfg.liner !== false) {
      const bq = qlook(L.berth.out),
        B = m4(L.berth.at, bq);
      await piece(
        'liner',
        [],
        (F) =>
          memo(F, 'liner', () => ({
            liner: +(F.sat?.liner || 0),
            sat: F.sat,
            pos: L.berth.at,
            quat: bq,
            t: F.t,
            shot,
          })),
        () => B,
        'world',
        'liner',
      );
    }
    if (cfg.lines !== false)
      await piece(
        'lines',
        [],
        (F) =>
          memo(F, 'lines', () => ({
            t: F.t,
            shot,
            a: F.a,
            b: F.b,
            sat: F.sat,
            bag: F.sat,
            deployer: F.dep,
            contacts: F.r.contacts || [],
            perform,
            tether: F.r.tether,
          })),
        () => I4,
        'world',
        'line',
      );
  }
  const out = {
    models: {},
    instances: [],
    raw: (e) => {
      mats.install(e?.shot?.id);
      return S.emit(dur);
    },
  };
  if (live?.fixtures)
    try {
      const fx = await live.fixtures(opt('motion'));
      if (fx) {
        const given = Array.isArray(fx.models)
          ? Object.fromEntries(fx.models.map((m) => [m.name, m]))
          : fx.models || {};
        for (const [n, m] of Object.entries(given))
          out.models['crew-fx-' + n] =
            Array.isArray(m) || typeof m === 'function' ? m : engineModel(m, 'crew-fx-' + n, 'metal');
        const insts = fx.instances ? list(fx.instances) : Object.keys(given).map((n) => ({ id: n, model: n }));
        for (const i of insts) {
          let mk = 'crew-fx-' + i.model;
          if (typeof i.model !== 'string') {
            mk = 'crew-fx-' + (i.id || i.model.name);
            out.models[mk] = engineModel(i.model, mk, 'metal');
          }
          out.instances.push({ ...i, id: 'crew-fx-' + (i.id ?? i.model), model: mk });
        }
        if (fx.update) {
          const p = (i) => 'crew-fx-' + i;
          out.update = (t, o) =>
            fx.update(t, {
              set: (i, ...a) => o.set(p(i), ...a),
              setMatrix: (i, ...a) => o.setMatrix(p(i), ...a),
              hide: (i) => o.hide(p(i)),
              setState: (i, s) => o.setState(p(i), s),
              setGroup: (i, ...a) => o.setGroup(p(i), ...a),
              setJoints: (i, v) => o.setJoints(p(i), v),
            });
        }
      }
    } catch (e) {
      fail('motion.fixtures', e);
    }
  if (studio) {
    const g = new Geo(),
      R = 6;
    g.grid(
      1,
      1,
      (i, j) => [(i * 2 - 1) * R, 0, (1 - j * 2) * R],
      { kind: 'plain', color: [0.16, 0.16, 0.17], rough: 0.9 },
      { wrap: false },
    );
    g.grid(
      1,
      1,
      (i, j) => [(i * 2 - 1) * R, j * 6 - 0.5, -3],
      { kind: 'plain', color: [0.2, 0.2, 0.21], rough: 0.9 },
      { wrap: false },
    );
    out.models['crew-studio'] = toModel('crew-studio', prep(g.mesh()));
    out.instances.push({ id: 'crew-studio', model: 'crew-studio' });
    out.camera = {
      position: [0, 1.1, 5.2],
      target: [0, 0.95, 0],
      fov: 26,
      sun: [0.55, 0.6, 0.6],
      skyStage: false,
      strength: cfg.sun ?? 0.8,
      exposure: cfg.exposure ?? 0.7,
    };
    out.lights = [
      { position: [-3, 2.5, 3], color: [5, 5.2, 5.5], range: 12, radius: 1 },
      { position: [1, 3, -2.2], color: [4, 4, 4], range: 10, radius: 1 },
      { position: [2.5, 0.5, 3], color: [1.5, 1.5, 1.5], range: 10, radius: 1 },
    ];
  }
  const api = {
    at: (t) => {
      const F = frame(t);
      return { a: F.a, b: F.b, sat: F.sat, deployer: F.dep, perf: F.r };
    },
    perform,
    shot,
    lod,
    figures: figs,
  };
  (globalThis.__crew ||= {})[shot] = api;
  const fxs = [gear, soft, live].filter((m) => typeof m?.fx === 'function');
  out.fx = async (q, host, F) => {
    mats.install(q.id);
    for (const m of fxs)
      try {
        await m.fx(q, host, F, api);
      } catch (e) {
        fail('fx', e);
      }
  };
  return out;
}
