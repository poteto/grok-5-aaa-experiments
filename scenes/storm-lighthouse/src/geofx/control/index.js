import * as B from './budget/index.js';
import DATA from './plan.js';
import { filmShot } from '../../lodcore/onpath.js';
import { SHOT_LIST } from '../../core/retime.js';
import { textures, streamOf, light, lightIs, KNOBS, RANK, PACE } from './knobs.js';
import { makeGround, describe, blend, near } from './view.js';
import {
  build,
  planned,
  viewQ,
  heldPlan,
  roamPlan,
  curveAt,
  ladderAt,
  total,
  CLOSE,
  CLOSE_AT,
  TARGET,
  LIMIT,
  RESERVE,
} from './solve.js';
import { split, pickFor } from './split.js';
import { levers, savings, queued } from './levers.js';

const NAMES = { crag: 'opening', pier: 'pier', cove: 'cove' };
export const shotName = (i) => {
  const id = SHOT_LIST[i]?.id;
  return NAMES[id] || id || 'shot' + i;
};
const ALIAS = { crag: 'opening', opening: 'crag' };

function named(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = { ...v };
  for (const a in ALIAS) if (o[a] !== undefined && o[ALIAS[a]] === undefined) o[ALIAS[a]] = o[a];
  return o;
}
const OWN = new Set([
  'apply',
  'setOn',
  'stats',
  'release',
  'dispose',
  'density',
  'frame',
  'flush',
  'scaleNow',
  'setStep',
  'pause',
  'ready',
]);

const SLOW = 1.12,
  RES_K = 1.12;
const TUNING = { resK: RES_K, resKOff: 1.07, keepK: 0.06, keepFadeK: 0.14, keepUpMs: 2, kTrustMs: 15 };

const FOLLOW = {
  known: 1.5,
  leave: 2.5,
  enterS: 0.5,
  fillS: 3,
  spanS: 2,
  late: 1.13,
  smooth: 1.04,
  backS: 5,
  backMax: 40,
};

const ROAM = { down: 0.6, up: 0.3 };

function outside(E) {
  const out = savings(E).map((c) => ['ext:' + c.name, c.src, c]);
  const L = E.services.budgetConsumers;
  if (L && typeof L === 'object')
    for (const [k, c] of L instanceof Map ? L : Object.entries(L))
      if (c && typeof c.apply === 'function' && !lightIs(k, c)) out.push(['ext:' + (c.name || k), c, c]);
  return out;
}
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export async function attachControl(E, ctrl) {
  const G = (globalThis.GEOFX ||= {});
  G.parts ||= {};
  if (E.off?.has('geofxControl') || E.options?.geofxControl === false) return null;
  try {
    return start(E, ctrl, G);
  } catch (e) {
    console.warn('[geofx-control] off:', e?.message || e);
    return null;
  }
}

function start(E, ctrl, G) {
  const opts = E.options || {},
    url = B.optionsFromUrl?.() || {};
  let search;
  try {
    search = new URLSearchParams(globalThis.location?.search || '');
  } catch {
    search = new URLSearchParams('');
  }
  const lift = search.get('reserve') === '0' || G.reserve === 0 || opts.reserve === 0;
  const data = G.planData || DATA;
  let built = null,
    cur = data,
    k0 = num(G.k) ? G.k : num(url.k) ? url.k : null;
  const resK = () => cur?.tuning?.resK ?? RES_K;
  let kFilm = k0,
    slow = k0 !== null && k0 >= resK(),
    gate = null;
  const make = (d) => {
    lastPose = null;
    return d?.shots?.length ? build(d, B.planBudget, { lift }) : null;
  };
  const baseCapture = !!opts.capture || !!url.capture;
  const urlQ = num(url.q) ? url.q : null;
  const wantCapture = () => (G.capture === undefined || G.capture === null ? baseCapture : !!G.capture);
  const wantFixed = () => (num(G.fixedQ) ? G.fixedQ : urlQ);
  const reserve0 = lift ? 0 : { gi: (data?.reserve || RESERVE).gi, physics: (data?.reserve || RESERVE).physics };
  let b = null,
    capture = wantCapture(),
    fixed = wantFixed();
  const trusts = (k) => !!cur?.shots?.length && cur.follow !== false && !G.freeRun && !(k > SLOW);
  let lost = false,
    blendIn = false,
    follow = false,
    held = 0,
    roam = null,
    spared = null,
    spareNow = null,
    seenMs = 0,
    ease = 0,
    shed = false,
    backS = FOLLOW.backS,
    rise = false;
  const calmDown = () => {
    held = 0;
    ease = 0;
  };
  const reg = new Map();
  let failed = false,
    gone = false;
  const create = () => {
    const lv = !capture && fixed === null;
    if (k0 === null && trusts(1)) k0 = kFilm = 1;
    follow = lv && trusts(k0);
    lost = false;
    shed = false;
    rise = false;
    backS = FOLLOW.backS;
    blendIn = false;
    calmDown();
    roam = null;
    built = make(cur);
    const o = {
      targetMs: cur?.targetMs ?? TARGET,
      limitMs: cur?.limitMs ?? LIMIT,
      key: 'storm-lighthouse',
      resolution: 'auto',
      ...url,
      capture,
    };
    if (built) {
      o.plan = built.plan;
      if (lift) o.reserveMs = 0;
    } else o.reserveMs = url.reserveMs ?? reserve0;
    o.tuning = { ...TUNING, ...(cur?.tuning || {}) };
    gate = null;
    if (k0 !== null && !capture) o.k = k0;
    else if (capture) delete o.k;
    if (fixed !== null) o.q = fixed;
    else delete o.q;
    if (capture || G.noStore) delete o.key;
    b = B.createBudget(o);
    if (lv && k0 !== null) b.setK?.(k0);
    G.budget = b;
    E.services.frameBudget = api;
    proxy = null;
    shares = new Map();
    for (const r of reg.values()) {
      r.applied = null;
      r.h = add(r);
    }
    share();
  };
  const give = (r, q) => {
    if (r.dead) return;
    r.applied = q;
    try {
      r.c.apply(q);
      r.q = q;
    } catch (e) {
      r.dead = true;
      console.warn(`[geofx-control] ${r.name} stopped:`, e?.message || e);
      try {
        r.c.apply(0);
      } catch {}
    }
  };
  let proxy = null,
    shares = new Map(),
    now = { shot: 'opening', cut: true, dt: 0, g: 0, plan: null, t: 0 };
  const shareOf = (name) => {
    let x = shares.get(name);
    if (!x)
      shares.set(
        name,
        (x = split(
          [...reg.values()].filter((r) => r.spec).map((r) => r.spec),
          name,
        )),
      );
    return x;
  };
  const share = () => {
    shares = new Map();
    const cost = {};
    for (const n of [...SHOT_LIST.map((_, i) => shotName(i)), CLOSE]) {
      const x = shareOf(n);
      cost[n] = [-1, -0.5, 0, 0.5, 1].map((q) => [q, x.sum(q)]);
    }
    if (proxy) proxy.set({ cost });
    else
      proxy = b.add({
        name: 'all',
        kind: 'geometry',
        weight: 1,
        min: -1,
        max: 1,
        cost,
        apply(g) {
          now.g = g;
        },
      });
  };
  const paced = (r, x) => {
    const P = now.plan;
    if (!P || !(r.spec.rate > 0)) return null;
    let T = (x.tracks ||= new Map()).get(r.spec);
    if (!T || T.plan !== P) {
      const n = Math.ceil((P.end - P.start) * 20) + 1,
        a = new Float32Array(n),
        d = r.spec.rate / 20;
      for (let i = 0; i < n; i++) {
        const v = x.q(r.spec, planned(P, P.start + i / 20).q);
        a[i] = i ? a[i - 1] + Math.max(-d, Math.min(d, v - a[i - 1])) : v;
      }
      x.tracks.set(r.spec, (T = { plan: P, a }));
    }
    const f = Math.max(0, Math.min(T.a.length - 1, (now.t - P.start) * 20)),
      i = Math.min(T.a.length - 2, Math.floor(f));
    return i < 0 ? T.a[0] : T.a[i] + (T.a[i + 1] - T.a[i]) * (f - i);
  };
  const spread = (force) => {
    const x = shareOf(now.shot);
    for (const r of reg.values()) {
      if (!r.spec) continue;
      let v = paced(r, x);
      if (v === null) {
        v = x.q(r.spec, now.g);
        if (r.applied != null && !now.cut) {
          if (r.spec.onCut) continue;
          if (r.spec.rate > 0)
            v = r.applied + Math.max(-r.spec.rate * now.dt, Math.min(r.spec.rate * now.dt, v - r.applied));
        }
      }
      if (force || r.applied == null || Math.abs(v - r.applied) > 1e-4 || (v !== r.applied && (now.cut || v === 0)))
        give(r, v);
    }
    shine(now.cut || litCut);
    litCut = false;
  };
  const add = (r) => {
    const c = r.c,
      kind = c.kind || 'geometry';
    const cost = cur?.costs?.[r.name] ?? c.cost;
    if (kind === 'resolution') {
      const spec = {};
      for (const k in c) {
        const v = c[k];
        if (
          typeof v === 'function'
            ? !OWN.has(k) && (r.mine || k === 'cost' || k === 'scale')
            : v === null || typeof v !== 'object' || k === 'cost' || k === 'weight' || k === 'steps'
        )
          spec[k] = v;
      }
      Object.assign(spec, { name: r.name, kind, min: c.min ?? -1, max: c.max ?? 0, apply: (q) => give(r, q) });
      if (cost !== undefined) spec.cost = named(cost);
      return b.add(spec);
    }
    let weight = named(cur?.weights?.[r.name] ?? c.weight ?? 1);
    const rank = cur?.weights?.[r.name] === undefined && RANK[kind];
    if (rank) {
      const w = {};
      for (const n of [...SHOT_LIST.map((_, i) => shotName(i)), CLOSE, 'default']) w[n] = pickFor(weight, n) ?? 1;
      if (rank.most !== undefined) w[CLOSE] = Math.min(w[CLOSE], rank.most);
      if (rank.least !== undefined) w[CLOSE] = Math.max(w[CLOSE], rank.least);
      weight = w;
    }
    r.spec = {
      name: r.name,
      kind,
      group: r.key.startsWith('ext:') || (r.mine && kind === 'shading') ? 'saving' : kind,
      weight,
      cost: cost === undefined ? undefined : named(cost),
      min: c.min ?? -1,
      max: c.max ?? 1,
      onCut: !!c.onCut,
      rate: c.rate || (cur?.pace?.[r.name] || PACE[r.name])?.rate || 0,
      lead: (cur?.pace?.[r.name] || PACE[r.name])?.lead || 0,
    };
    return null;
  };
  const put = (key, src, c, name, mine) => {
    const r = { key, src, c, name, mine, q: 0, dead: false, applied: null };
    r.h = add(r);
    reg.set(key, r);
    fresh = true;
    changed = true;
  };
  const drop = (key) => {
    const r = reg.get(key);
    if (!r) return;
    reg.delete(key);
    try {
      r.h?.remove?.();
    } catch {}
    if (r.mine)
      try {
        r.c.release?.();
      } catch {}
    fresh = true;
    changed = true;
  };
  let changed = false;
  let lit = null,
    litQ = null;
  const lightAt = (name, g) => {
    if (!lit) return null;
    if (lit.pinned !== null) return lit.pinned;
    if (num(urlQ)) return Math.max(lit.lo, Math.min(lit.hi, urlQ));
    const i = SHOT_LIST.findIndex((_, j) => shotName(j) === name),
      home = lit.home(SHOT_LIST[i]?.id, name, name === CLOSE);
    return g >= -0.5 ? home : home + (lit.lo - home) * Math.min(1, (-0.5 - g) * 2);
  };
  let litIn = null,
    litCut = false;
  const shine = (cut) => {
    if (!lit) return;
    if (!cut && litQ !== null && litIn === now.shot) return;
    litIn = now.shot;
    const v = lightAt(now.shot, follow || fixed !== null ? 0 : now.g);
    if (v === litQ) return;
    try {
      lit.c.apply(v);
      litQ = v;
    } catch (e) {
      console.warn('[geofx-control] gi stopped:', e?.message || e);
      lit.release();
      lit = null;
    }
  };
  const dropTex = () => {
    for (const k of [...reg.keys()]) if (k === 'tex' || k.startsWith('tex:')) drop(k);
  };
  let fresh = true,
    nParts = -1,
    nExt = -1,
    texSrc,
    tick = 0;
  const K = { ...KNOBS };
  for (const k in cur?.knobs || {}) if (K[k]) K[k] = { ...K[k], ...cur.knobs[k] };
  let extra = [];
  try {
    extra = levers(E, ctrl, cur?.levers) || [];
  } catch (e) {
    console.warn('[geofx-control] levers off:', e?.message || e);
  }
  const taken = (what) => {
    const P = G.parts || {};
    if (P[what]) return true;
    for (const k in P) {
      const p = P[k];
      if (!p) continue;
      const x = p.replaces || p.owns || p.takes;
      if (x === what || (Array.isArray(x) && x.includes(what))) return true;
    }
    return false;
  };
  function scan() {
    const P = G.parts || {};
    for (const [key, r] of reg) if (key.startsWith('part:') && P[key.slice(5)] !== r.src) drop(key);
    for (const c of extra) {
      const key = 'own:' + c.name,
        off = taken(c.name);
      if (off && reg.has(key)) drop(key);
      else if (!off && !reg.has(key)) put(key, c, c, c.name, true);
    }
    const ext = E.trimBudget?.consumers?.length || 0;
    if (ext !== nExt || E.services.budgetConsumers) {
      nExt = ext;
      for (const [key, src, c] of outside(E))
        if (!reg.has(key) && !Object.values(P).includes(src))
          put(key, src, c, c.name || key.slice(4), !!c.release && c !== src);
    }
    const st = streamOf(E);
    texSrc = st;
    const had = reg.get('tex');
    if (had && (had.src !== st || (!had.ownTex && st?.consumer))) dropTex();
    if (st && !reg.has('tex')) {
      const t = textures(E, K.textures),
        held = (c) => !!c && ([...reg.values()].some((r) => r.src === c) || Object.values(P).includes(c));
      if (t && !held(t.c) && !held(t.whole)) {
        put('tex', st, t.c, t.name, !t.own);
        reg.get('tex').ownTex = t.own;
        reg.get('tex').whole = t.whole;
        (t.more || []).forEach((x, i) => {
          if (!held(x.c)) put('tex:' + i, st, x.c, x.name, false);
        });
      }
    }
    for (const k in P) {
      const p = P[k];
      if (!p || typeof p.apply !== 'function' || reg.has('part:' + k) || lightIs(k, p)) continue;
      const t = reg.get('tex');
      if (t && (t.c === p || t.whole === p)) dropTex();
      let name = p.name || k;
      if ([...reg.values()].some((r) => r.name === name)) name = k === name ? k + '.part' : k;
      put('part:' + k, p, p, name, false);
    }
    nParts = Object.keys(P).length;
    const L = light(E, G);
    if (L?.c !== lit?.c) {
      lit = L;
      litQ = null;
      litIn = null;
    }
    if (changed) {
      changed = false;
      share();
    }
  }
  let known = false,
    vq = 0,
    ground = null,
    lastPose = null,
    feat = null,
    axis = CLOSE_AT,
    guess = null;
  const groundOf = () => (ground ||= makeGround((x, z) => E.services.world?.height?.(x, z) || 0));
  function place(v) {
    const pose = [
      v.camPos[0],
      v.camPos[1],
      v.camPos[2],
      v.camFwd[0],
      v.camFwd[1],
      v.camFwd[2],
      v.camRight[3],
      v.camUp[3],
    ];
    if (lastPose && pose.every((x, i) => x === lastPose[i])) return false;
    lastPose = pose;
    feat = describe(groundOf(), v);
    const c = cur?.close?.views?.length && built?.ladder ? blend(cur.close.views, feat) : null;
    guess = c;
    axis = c ? ladderAt(built.ladder, curveAt(c, 0)) : CLOSE_AT;
    if (c) {
      const n = near(cur.close.views, feat);
      known = n.d < (known && !fresh ? FOLLOW.leave : FOLLOW.known);
      vq = viewQ(built, c, n.dq);
    } else known = false;
    return true;
  }
  const filling = () => {
    for (const k in G.parts) {
      const p = G.parts[k];
      if (p?.dev?.rt?.pending > 0 || p?.sys?.pending) return true;
    }
    for (const m of E.modules) if (m.busy?.then) return true;
    return false;
  };
  const roamFrom = () => {
    roam = roamPlan(built, guess, B.planBudget);
    b.setPlan(roam.plan);
    roam.at = ladderAt(roam.ladder, curveAt(guess, 0));
  };
  const feed = (on) => {
    const st = texSrc;
    if (spared && (spared !== st || !on)) {
      try {
        spared.spare(null);
      } catch {}
      spared = null;
      spareNow = null;
    }
    if (!on || typeof st?.spare !== 'function' || !b.spareMs) return;
    let ms = b.spareMs();
    if (follow && built && !(ms > 0)) ms = 0.25;
    if (num(ms)) {
      st.spare(ms);
      spared = st;
      spareNow = ms;
    }
  };
  let timer = null;
  const clock = () => (timer ||= B.createGpuTimer(E.device, { offsetMs: 0, ...(cur?.timer || {}) }));
  const pace = [];
  let paceSum = 0,
    paceAt = 0,
    gapWas = false;
  const watchPace = () => {
    const at = performance.now(),
      d = at - paceAt,
      gap = d > 250 && d < 2000,
      crawl = gap && gapWas;
    paceAt = at;
    gapWas = gap;
    if (F.cut || (d > 250 && !crawl)) {
      pace.length = 0;
      paceSum = 0;
      return;
    }
    const x = Math.min(50, Math.max(0, d));
    pace.push(x);
    paceSum += x;
    while (paceSum - pace[0] > FOLLOW.spanS * 1000) paceSum -= pace.shift();
  };
  const paceGap = () => (pace.length ? paceSum / pace.length : 16.7);
  const behind = (calm) => {
    if (!calm || paceSum < FOLLOW.spanS * 900) return false;
    const half = pace.length >> 1;
    let a = 0;
    for (let i = 0; i < half; i++) a += pace[i];
    const lim = LIMIT * FOLLOW.late;
    return paceGap() > lim && a / half > lim && (paceSum - a) / (pace.length - half) > lim;
  };
  let shot = null,
    lastT = null,
    tris = null,
    trisBusy = false,
    trisAt = -1e9,
    pages = null;
  async function count() {
    const out = { rock: 0, structures: 0, host: E.services.station?.surface?.drawn || 0, parts: {} };
    let lod = {};
    try {
      lod = (await E.services.lod?.stats?.()) || {};
    } catch {}
    out.rock = lod.rock?.drawn || 0;
    out.structures = lod.core?.drawn || 0;
    let sum = out.rock + out.structures + out.host;
    for (const k in lod)
      if (k !== 'rock' && k !== 'core' && num(lod[k]?.drawn)) {
        out.parts[k] = lod[k].drawn;
        sum += lod[k].drawn;
      }
    for (const [k, p] of Object.entries(G.parts || {})) {
      if (typeof p?.stats !== 'function') continue;
      try {
        const s = await p.stats();
        if (!s) continue;
        out.parts[k] = s;
        const told = s.counted ?? p.counted,
          inside = !!(told ?? (k === 'rock' || p.replaces || lod[k]));
        if (inside) {
          if (told === undefined && num(s.dense)) sum += s.dense;
        } else if (num(s.drawn)) sum += s.drawn;
      } catch {}
    }
    out.total = Math.round(sum);
    tris = out;
    const st = streamOf(E);
    if (st?.read)
      try {
        const s = await st.read();
        pages = s?.resident ?? s?.used ?? null;
      } catch {}
    try {
      b.report?.({ triangles: out.total, pages });
    } catch {}
    return out;
  }
  const res = extra.find((c) => c.flush) || null;
  const gateUser = url.resolution && url.resolution !== 'auto';
  let heldIn = null,
    onFilm = true,
    resCut = false,
    inView = false,
    settling = false,
    settled = false,
    quiet = false,
    fedAt = 0;
  const seenAt = new Float64Array(8).fill(NaN);
  const repeats = (fr) => {
    const v = fr.frame.views,
      x = [
        fr.filmT ?? fr.t,
        v.camPos[0],
        v.camPos[1],
        v.camPos[2],
        v.camFwd[0],
        v.camFwd[1],
        v.camFwd[2],
        v.camRight[3],
      ];
    let same = true;
    for (let i = 0; i < 8; i++)
      if (seenAt[i] !== x[i]) {
        same = false;
        seenAt[i] = x[i];
      }
    return same;
  };
  const F = {
    t: 0,
    dt: 0,
    shot: null,
    cut: false,
    seek: false,
    gpuMs: null,
    cpuMs: 0,
    inFlight: 0,
    frameMs: 0,
    missed: false,
  };
  let live = false;
  function before(fr) {
    if (gone || failed) return;
    try {
      const cap = wantCapture(),
        fx = wantFixed();
      if (cap !== capture) {
        capture = cap;
        fixed = fx;
        create();
        fresh = true;
      } else if (fx !== fixed) {
        fixed = fx;
        b.setFixed(fx);
        fresh = true;
      }
      if (
        ++tick % 20 === 0 ||
        fresh ||
        (E.trimBudget?.consumers?.length || 0) !== nExt ||
        streamOf(E) !== texSrc ||
        Object.keys(G.parts || {}).length !== nParts
      )
        scan();
      const host = fr.shot;
      let i = SHOT_LIST.findIndex((s) => s.host === host || s === host);
      if (i < 0) i = 0;
      const S = SHOT_LIST[i],
        t = num(fr.cam?.editT) ? fr.cam.editT : (fr.filmT ?? 0) - (S.shift || 0);
      const onPath = num(fr.cam?.editT) || filmShot(fr) >= 0;
      const name = onPath ? shotName(i) : CLOSE;
      const seek = !fr.historyValid && !resCut;
      resCut = false;
      const jump = seek || fresh;
      live = !capture && fixed === null;
      F.shot = name;
      F.cut = jump || name !== shot;
      F.seek = seek;
      quiet = false;
      if (live) {
        const again = repeats(fr);
        if ((settling || again) && !F.cut) {
          for (const c of extra) c.frame?.(fr, false, live);
          settled = quiet = true;
          return;
        }
        const at = performance.now();
        if (at - fedAt > 250) settled = true;
        fedAt = at;
      }
      if (live && F.cut && built && num(b.k) && !onFilm && onPath) {
        if (kFilm !== null && Math.abs(b.k - kFilm) > 0.02) b.setK?.(kFilm);
        if (roam) {
          b.setPlan(built.plan);
          roam = null;
        }
      }
      if (live && F.cut && built && onFilm && !onPath) {
        follow = (shed || trusts(kFilm)) && !b.resolutionStep;
        lost = false;
        blendIn = false;
        rise = false;
        calmDown();
      }
      if (live && res && !gateUser) {
        const g = onPath ? 'auto' : slow && !follow ? 'allow' : 'never';
        if (g !== gate) {
          gate = g;
          b.setResolutionGate?.(g);
        }
      }
      if (onPath) F.t = t;
      else if (live) {
        if (F.cut) {
          lastPose = null;
          place(fr.frame.views);
          if (guess && built) roamFrom();
        } else if (guess && built && (tick & 3) === 0) place(fr.frame.views);
        F.t = roam ? roam.at : CLOSE_AT;
      } else {
        const moved = place(fr.frame.views);
        if (guess && built && (moved || heldIn !== b)) {
          b.setPlan(heldPlan(built, guess, B.planBudget));
          heldIn = b;
        }
        F.t = CLOSE_AT;
      }
      onFilm = onPath;
      F.gpuMs = null;
      F.cpuMs = 0;
      F.inFlight = 0;
      F.frameMs = 0;
      F.missed = false;
      F.saturated = false;
      F.stall = false;
      if (live) {
        if (F.cut || settled) {
          timer?.flush?.();
          settled = false;
        }
        Object.assign(F, clock().read() || {});
        F.saturated = !!F.saturated;
        F.stall = !!F.stall;
        if (F.gpuMs > 0) {
          if (!F.saturated) F.gpuMs = queued(F.gpuMs, cur?.reads);
          seenMs = seenMs ? seenMs + (F.gpuMs - seenMs) * 0.1 : F.gpuMs;
        }
        F.dt = Math.min(0.1, (F.frameMs || 16.7) / 1000);
        if (roam && guess && !onPath) {
          roam.at += (ladderAt(roam.ladder, curveAt(guess, 0)) - roam.at) * (1 - Math.exp(-F.dt / 0.15));
          F.t = roam.at;
        }
      } else {
        F.dt = fr.dt || 0;
        if (capture) F.cut = true;
      }
      if (tris) {
        F.triangles = tris.total;
        F.pages = pages;
      }
      for (const c of extra) c.frame?.(fr, F.cut, live);
      now.shot = name;
      now.cut = F.cut || (fixed !== null && !(G.glide && !jump && name === shot));
      now.dt = F.dt;
      now.plan = null;
      now.t = t;
      litCut = F.cut;
      const may = live && built && !url.off && !onPath && guess;
      const P = live && built && !url.off && onPath ? built.plan.shots.find((x) => x.name === name) : null;
      inView = false;
      if (live) watchPace();
      if ((P || may) && !follow && shed && !lost) {
        ease =
          paceSum > 1000 && paceGap() < LIMIT * FOLLOW.smooth
            ? ease + F.dt
            : F.cut
              ? ease
              : Math.max(0, ease - F.dt * 2);
        if (ease > backS && (may ? known : true)) {
          follow = true;
          shed = false;
          rise = !F.cut;
          calmDown();
          backS = Math.min(FOLLOW.backMax, backS * 2);
          kFilm = 1;
          slow = false;
          b.setK(1);
          b.setResolutionGate?.(gateUser ? url.resolution : 'never');
          gate = gateUser ? gate : 'never';
          if (may) inView = true;
        }
      }
      if (may) {
        if (follow) {
          inView = known;
          if (!inView) {
            follow = false;
            lost = true;
            rise = false;
            roamFrom();
            b.setK(1);
            F.t = roam.at;
            if (!F.cut) {
              now.cut = false;
              blendIn = true;
            }
            F.cut = true;
          }
        } else if (lost && known) {
          follow = true;
          lost = false;
          inView = true;
          calmDown();
        }
      }
      if (inView || (P && follow)) {
        const pl = P ? planned(P, t) : null;
        let p = P ? pl.q : F.cut ? vq : now.g + Math.max(-ROAM.down * F.dt, Math.min(ROAM.up * F.dt, vq - now.g));
        if (rise && !F.cut) {
          p = now.g + Math.max(-ROAM.down * F.dt, Math.min(0.5 * F.dt, (P ? pl.q : vq) - now.g));
          if (Math.abs(p - (P ? pl.q : vq)) < 0.01) rise = false;
        } else rise = false;
        const want = P ? pl.ms : curveAt(guess, p);
        if (F.cut) held = 0;
        held += F.dt;
        const calm = held > FOLLOW.enterS && (P || !(held < FOLLOW.fillS && filling()));
        if (behind(calm)) {
          const kk = Math.max(resK(), Math.min(1.6, Math.max(seenMs, paceGap()) / want));
          follow = false;
          shed = true;
          rise = false;
          inView = false;
          calmDown();
          if (P) {
            kFilm = kk;
            slow = true;
          } else {
            roamFrom();
            F.t = roam.at;
          }
          if (res && !gateUser) {
            gate = P ? 'auto' : slow ? 'allow' : 'never';
            b.setResolutionGate?.(gate);
          }
          b.setK(kk);
          F.cut = true;
          now.cut = false;
          b.frame(F);
          now.g = p;
          blendIn = true;
        } else {
          if (F.gpuMs > 0) F.gpuMs = want;
          F.missed = false;
          F.saturated = false;
          F.stall = false;
          F.inFlight = Math.min(1, F.inFlight || 0);
          b.frame(F);
          now.g = p;
          blendIn = false;
          now.plan = rise ? null : P;
        }
      } else {
        const g0 = now.g;
        b.frame(F);
        if (blendIn && !F.cut) {
          now.g = g0 + Math.max(-1.2 * F.dt, Math.min(0.5 * F.dt, b.q - g0));
          if (Math.abs(now.g - b.q) < 0.01) blendIn = false;
        } else {
          now.g = capture && fixed === null && !onPath && guess && built && !url.off ? vq : b.q;
          blendIn = false;
        }
        if (onPath && fixed === null && built && !url.off) {
          const P = built.plan.shots.find((x) => x.name === name);
          if (P && (capture || Math.abs(planned(P, t).q - now.g) < 0.02)) now.plan = P;
        }
      }
      if (fixed === null) now.g = Math.min(now.g, shareOf(name).top);
      feed(live && !url.off);
      spread(false);
      shot = name;
      lastT = t;
      fresh = false;
      if (live && onPath && built && !follow && (tick & 15) === 0 && num(b.k)) {
        kFilm = b.k;
        const r = b.stats().resolution;
        if (r) slow = !!r.allowed;
      }
      if (G.watch && !trisBusy && performance.now() - trisAt > 1000) {
        trisBusy = true;
        trisAt = performance.now();
        count().finally(() => {
          trisBusy = false;
        });
      }
      if (live) clock().begin();
    } catch (e) {
      fail(e);
    }
  }
  function after() {
    if (live && !gone && !failed && !quiet)
      try {
        timer?.end();
      } catch (e) {
        fail(e);
      }
  }
  const settle0 = ctrl.settle;
  const settle1 = function (...a) {
    settling = true;
    try {
      return settle0.apply(this, a);
    } finally {
      settling = false;
    }
  };
  if (typeof settle0 === 'function') ctrl.settle = settle1;
  const render0 = E.render;
  const render1 = function (...a) {
    if (res && !gone)
      try {
        const ok = E.historyValid;
        if (res.flush()) {
          resCut = ok && shot !== null;
          timer?.flush?.();
        }
      } catch (e) {
        fail(e);
      }
    return render0.apply(this, a);
  };
  if (res) E.render = render1;
  function fail(e) {
    failed = true;
    try {
      feed(false);
    } catch {}
    console.warn('[geofx-control] stopped:', e?.message || e);
    for (const r of reg.values())
      try {
        if (r.mine) r.c.release?.();
        else r.c.apply(0);
      } catch {}
    try {
      lit?.release();
    } catch {}
  }
  const stats = () => {
    let s = {};
    try {
      s = b.stats() || {};
    } catch {}
    const per = { ...(s.perConsumer || {}) };
    delete per.all;
    const x = shareOf(now.shot);
    for (const r of reg.values()) if (r.spec) per[r.name] = { q: r.q, ms: x.ms(r.spec, r.q) };
    if (lit) per[lit.c.name || 'gi'] = { q: litQ, ms: 0 };
    if (live && follow && built && (inView || onFilm)) {
      s = { ...s, q: now.g, plannedQ: now.g, k: 1, state: 'plan', kept: 1, measuredMs: seenMs };
    } else if (live && blendIn) s = { ...s, q: now.g };
    return {
      ...s,
      perConsumer: per,
      shot,
      t: lastT,
      spareMs: spareNow,
      mode: failed ? 'off' : fixed !== null ? 'fixed' : capture ? 'capture' : 'live',
      planned: !!built,
      reserveMs: s.reserveMs ?? total(reserve0),
      triangles: tris?.total ?? s.triangles ?? null,
      pages: pages ?? s.pages ?? null,
      renderScale: res ? res.scaleNow() : E.renderScale,
      view: shot === CLOSE && feat ? { ...feat, axis, known, expectMs: guess ? curveAt(guess, now.g) : null } : null,
      consumers: [...[...reg.values()].map((r) => r.name), ...(lit ? [lit.c.name || 'gi'] : [])],
    };
  };
  const api = {
    get budget() {
      return b;
    },
    get q() {
      return now.g;
    },
    stats,
    async measure() {
      const c = await count();
      return { ...stats(), tris: c };
    },
    describe: () => describe(groundOf(), E.currentFrame.frame.views),
    shots: SHOT_LIST.map((s, i) => ({ name: shotName(i), id: s.id, start: s.t0, end: s.t1 })),
    consumers: () =>
      [...reg.values()].map((r) => ({
        key: r.key,
        name: r.name,
        kind: r.c.kind || 'geometry',
        weight: r.spec?.weight ?? r.c.weight ?? 1,
        min: r.c.min ?? -1,
        max: r.c.max ?? 1,
        cost: typeof r.c.cost === 'function' ? null : r.c.cost,
        own: r.mine,
      })),
    splitAt: (name, g) => {
      const x = shareOf(name),
        o = {};
      for (const r of reg.values()) if (r.spec) o[r.name] = x.q(r.spec, g);
      if (lit) o[lit.c.name || 'gi'] = lightAt(name, g);
      return o;
    },
    topOf: (name) => shareOf(name).top,
    drive(name, q) {
      if (lit && name === (lit.c.name || 'gi')) lit.c.apply(q);
      for (const r of reg.values()) if (r.name === name && !r.dead) r.c.apply(q);
    },
    restart(k) {
      capture = wantCapture();
      fixed = wantFixed();
      k0 = kFilm = num(k) ? k : null;
      slow = k0 !== null && k0 >= resK();
      create();
      fresh = true;
      shot = null;
      onFilm = true;
      timer?.flush?.();
    },
    get data() {
      return cur;
    },
    get plan() {
      return built?.plan || null;
    },
    setData(d) {
      cur = d;
      lastPose = null;
      guess = null;
      create();
      fresh = true;
    },
    get timer() {
      return clock();
    },
    ranges: () => b.ranges?.() || {},
    rescan() {
      scan();
    },
    lib: B,
  };
  create();
  scan();
  G.control = api;
  G.stats = stats;
  G.measure = api.measure;
  const end = E.dispose;
  E.dispose = function (...a) {
    gone = true;
    try {
      feed(false);
    } catch {}
    try {
      timer?.dispose?.();
    } catch {}
    for (const r of reg.values())
      if (r.mine)
        try {
          r.c.release?.();
        } catch {}
    reg.clear();
    try {
      lit?.release();
    } catch {}
    if (ctrl.settle === settle1) ctrl.settle = settle0;
    if (E.render === render1) {
      delete E.render;
      if (E.render !== render0) E.render = render0;
    }
    if (G.control === api) {
      delete G.control;
      delete G.budget;
      delete G.stats;
      delete G.measure;
    }
    delete E.services.frameBudget;
    return end.apply(this, a);
  };
  E.geofxControl = { before, after };
  return api;
}
