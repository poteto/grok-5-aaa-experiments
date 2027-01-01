import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  clamp,
  smooth,
  perp,
  toW,
  toL,
  dirW,
  mat,
  mixF,
  frameZY,
  fromMat,
} from './math.js';
import { site } from './site.js';
import { findCrew, adaptCrew, capsules, BODY } from './crew.js';
import { bagSpec, BAGS, HANDLE } from './bags.js';
import { bagPath, handsOf, holdFrame } from './path.js';
import { solveBag, HZ } from './bag.js';
import { bagShape } from './shape.js';
import { unitShape } from './unit.js';
const shapeOf = (spec) => (spec.unit ? unitShape(spec) : bagShape(spec));
import { strapDefs, solveStraps } from './straps.js';
import { bagMesh } from './bagmesh.js';
import {
  solveLine,
  solveCable,
  routeAnchor,
  cableEye,
  extender,
  segClear,
  waistPoint,
  clearance,
  HOOK,
} from './tether.js';
import { tetherMesh, anchorMesh, reelMesh } from './tethermesh.js';
import { clearSolved } from './x13clip-tether-clear.js';
import { installFabric, TAGGING } from './fabric.js';
import { TABLE, normalise, inferHandoff, toFrame } from './contacts.js';
import { standin } from './standin.js';
import { readGuide, refineCatch, handsOn, fitHandles, anyMat } from './fit.js';
import { pushOut } from './rope.js';
import { settledStraps } from './x13clip-hands-strap.js';
import { findGear, ringPoint, bodyFrame, RINGS } from './gear.js';
import { trace, audit, sight } from './trace.js';
import { buildLock } from './stow.js';
import { loadStored } from './stored.js';
import { solveWeb, routeWaist, routeEquip, stopFrame, viewOf, segBox } from './web.js';
import {
  solveLoose,
  routeSlack,
  routeLoop,
  routeTrail,
  loose,
  waistLength,
  loopLength,
  CURVES,
  TRAIL,
} from './loose.js';
export {
  BAGS,
  BODY,
  TABLE,
  HANDLE,
  standin,
  bagSpec,
  bagPath,
  solveBag,
  solveLine,
  solveCable,
  solveWeb,
  trace,
  audit,
};
/*                                                                                                                               */
export function grips(kind = 'cargo', over) {
  const spec = bagSpec(kind, over),
    shape = shapeOf(spec);
  return strapDefs(spec, shape)
    .filter((s) => s.kind === 'handle')
    .map((s) => {
      const n = s.pts.length - 1;
      return {
        point: s.U ? s.U.grip : s.pts[n >> 1],
        axis: s.axis || norm(perp(sub(s.pts[n], s.pts[0]), s.n)),
        up: s.n,
        size: [HANDLE.width, HANDLE.thick],
        side: s.def.side || 0,
        hold: !!s.def.hold,
        ...(s.def.role ? { role: s.def.role } : {}),
        ...(s.def.who ? { who: s.def.who } : {}),
      };
    });
}
const built = {};
export const current = (shot) => built[shot];
const pick = (o, ...ks) => {
  for (const k of ks) if (o && o[k] != null) return o[k];
};
const forShot = (v, shot, ctx) => {
  if (typeof v === 'function') v = v(shot, ctx);
  if (v && !Array.isArray(v) && typeof v === 'object' && (v[shot] || v.wide || v.work || v['work-2'])) return v[shot];
  return v;
};
/*                                          */
function guessHands(crew, who, t, other) {
  const J = crew.at(who, t),
    l = toL(J.F, J.handL),
    r = toL(J.F, J.handR);
  const sc = (p) => p[2] - Math.abs(p[0]) * 0.5 - Math.max(0, -p[1]);
  const a = sc(l),
    b = sc(r);
  if (Math.min(l[2], r[2]) > 0.25 && Math.abs(a - b) < 0.15 && dist(J.handL, J.handR) < 0.9) return 'LR';
  return a > b ? 'L' : 'R';
}
function tableFor(ctx, crew, S, dur, cfg) {
  const shot = ctx.shot,
    src = crew.src || {},
    H = crew.host || {},
    M = crew.module || {};
  const given =
    forShot(cfg.contacts, shot, ctx) ||
    forShot(pick(src, 'contacts', 'softContacts', 'soft'), shot, ctx) ||
    forShot(pick(M, 'contacts', 'softContacts', 'CONTACTS'), shot, ctx) ||
    forShot(S.L.soft?.contacts || S.L.contacts, shot, ctx);
  let T = normalise(given?.contacts || given) || [];
  const fitted = forShot(TABLE, shot, ctx);
  if (fitted && !crew.own && !crew.standin) {
    const f = normalise(typeof fitted === 'function' ? fitted({ crew, S, dur, ctx, given: T }) : fitted) || [];
    T = [
      ...f,
      ...T.filter(
        (c) =>
          !f.some(
            (d) =>
              (d.bag && d.bag === c.bag) ||
              (d.tether && d.tether === c.tether && d.from === c.from && !!d.local === !!c.local),
          ),
      ),
    ];
  }
  const isCargo = (c) => c.bag && !/tool|hip|pouch/i.test(String(c.bag) + (c.type || ''));
  const hasBag = T.some(isCargo);
  const pub = H.anchor || src.anchor || src.tetherAnchor || src.handoff?.anchor || src.handoff?.waistAnchor;
  const pubA = pub && (pub.length === 3 || (pub.x != null && pub.th != null)) ? pub : null;
  if (pubA) for (const c of T) if (c.tether && c.local && !c.anchor) c.anchor = pubA;
  if (!hasBag) {
    const ho = H.handoff || src.handoff;
    let got = ho ? normalise({ handoff: ho }) : null;
    if (got && !ho.fromHands) for (const c of got) if (c.kind === 'hold') c._auto = true;
    if (!got?.length) {
      const ev = (H.events || src.events || []).filter?.((e) =>
        /bag|cargo|heave|handoff|hand.?off|toss|throw|tool/i.test(
          String(e.what || e.kind || e.type || e.name || '') + (e.bag || e.object || ''),
        ),
      );
      if (ev?.length) {
        const w = (e) => String(e.kind || e.what || e.type || e.name || ''),
          isTool = (e) => /tool/i.test(w(e)) && !e.bag;
        got = normalise(ev.filter((e) => !isTool(e)).map((e) => ({ ...e, kind: w(e), bag: e.bag || 'cargo' }))) || [];
        const te = ev.find((e) => isTool(e) && /bag/i.test(w(e)) && /hook|clip|hang|stow|attach|place/i.test(w(e)));
        if (te) got.push({ bag: 'tool', kind: 'stow', t0: te.t + (te.dur || 1.5) * 0.8, auto: true });
      }
    }
    if (!got?.length && (shot === 'work-2' || cfg.infer)) got = inferHandoff(crew, dur);
    if (got) T.push(...got.filter((c) => !T.some((d) => d.bag && d.bag === c.bag)));
  }
  for (const c of T) {
    if (c.bag && c.who && crew.ids.includes(c.who) && c.hands == null && (c.kind === 'hold' || c.kind === 'catch'))
      ((c._guess = true),
        (c.hands =
          c.kind === 'hold'
            ? guessHands(crew, c.who, Math.max(0, (c.t1 ?? dur) - 0.1))
            : guessHands(crew, c.who, Math.min(dur, (c.t ?? c.t0) + 0.1))));
    if (c.kind === 'catch' && c.hands == null) c.hands = 'R';
  }
  T = T.filter((c) => !(c.who && c.bag && !crew.ids.includes(c.who)));
  const cargo = T.filter((c) => c.bag === 'cargo');
  const catcher = cargo.find((c) => c.kind === 'catch')?.who;
  if (catcher && cfg.equipment !== false && !T.some((c) => c.from === 'cargo' && c.tether))
    T.push({ tether: catcher, from: 'cargo' });
  if (catcher && cfg.waist !== false && !T.some((c) => c.tether === catcher && c.local))
    T.push({
      tether: catcher,
      local: true,
      taut: false,
      ...(pubA ? { anchor: pubA } : {}),
      after: cargo.find((c) => c.kind === 'catch').t0 ?? cargo.find((c) => c.kind === 'catch').t,
    });
  const autoTool = T.find((c) => c.bag === 'tool' && c.auto);
  if (autoTool) T = T.filter((c) => c !== autoTool);
  if (cfg.tool !== false && crew.ids.includes('C') && !T.some((c) => c.bag === 'tool')) {
    const a = crew.at('C', 0),
      b = crew.at('C', dur);
    if (a && b) {
      let mv = { L: 0, R: 0 },
        prev = a;
      for (let i = 1; i <= 20; i++) {
        const j = crew.at('C', (dur * i) / 20) || prev;
        mv.L += dist(j.handL, prev.handL);
        mv.R += dist(j.handR, prev.handR);
        prev = j;
      }
      const hand = mv.L > mv.R ? 'L' : 'R';
      let tOff = autoTool?.t0;
      if (tOff == null) {
        let far = 0,
          tf = 0;
        for (let i = 0; i <= 40; i++) {
          const t = (dur * i) / 40,
            j = crew.at('C', t);
          if (!j) continue;
          const d = S.heightOf(j['hand' + hand]) + 0.5 * dist(j['hand' + hand], a['hand' + hand]);
          if (d > far) {
            far = d;
            tf = t;
          }
        }
        const j0 = crew.at('C', tf),
          j1 = crew.at('C', dur);
        if (tf > 0.5 && tf < dur - 0.6 && j0 && j1 && dist(j0['hand' + hand], j1['hand' + hand]) > 0.2)
          tOff = Math.min(dur - 0.5, tf + 0.4);
      }
      T.push({
        bag: 'tool',
        type: 'tool',
        kind: 'hold',
        who: 'C',
        hands: hand,
        t0: 0,
        t1: tOff,
        keepOut: false,
        auto2: true,
      });
      if (tOff != null) T.push({ bag: 'tool', kind: 'stow', t0: tOff, drift: 1, auto2: true });
      const sill = S.rail('sill') || S.rails[0];
      if (tOff != null && sill) {
        const j = crew.at('C', tOff) || a;
        T.push({ tether: 'rail', from: 'tool', anchor: S.onRail(sill, j['hand' + hand]), slack: 0.3, toRail: true });
      } else T.push({ tether: 'C', from: 'tool', slack: 0.25 });
    }
  }
  {
    const tl = T.filter((c) => c.bag === 'tool');
    if (tl.length && !T.some((c) => c.from === 'tool' && c.tether)) {
      const st = tl.find((c) => c.kind === 'stow'),
        hd = tl.find((c) => c.who);
      const j = hd && crew.at(hd.who, clamp(st?.t0 ?? hd.t1 ?? 0, 0, dur)),
        k = hd?.hands === 'L' ? 'L' : 'R';
      const at = st?.at?.length === 3 ? st.at : j?.['hand' + k];
      let r = null,
        rd = 2.5;
      if (st && at)
        for (const q of S.rails) {
          const p = S.onRail(q, at),
            d = dist(p, at);
          if (d < rd) {
            rd = d;
            r = p;
          }
        }
      if (r) T.push({ tether: 'rail', from: 'tool', anchor: r, slack: 0.3, toRail: true });
      else if (hd) T.push({ tether: hd.who, from: 'tool', slack: 0.25 });
    }
  }
  if (cfg.hip)
    for (const id of [].concat(cfg.hip === true ? ['B'] : cfg.hip))
      if (crew.ids.includes(id)) T.push({ bag: 'hip' + id, type: 'hip', kind: 'wear', who: id, side: 'L' });
  if (cfg.tethers !== false)
    for (const id of crew.ids) {
      if (T.some((c) => c.tether === id && !c.from && !c.local)) continue;
      const j = crew.at(id, dur / 2) || crew.at(id, 0);
      if (!j) continue;
      if (id === 'C' || S.heightOf(j.chest) < 0.1) continue;
      T.push({ tether: id });
    }
  T = T.filter((c) => c.off !== true && c.enabled !== false);
  if (cfg.maxTethers !== false)
    T = T.filter(
      (c) => !(c.tether && !c.from && !c.local && !c.keep && T.some((d) => d.tether === c.tether && d.local)),
    );
  if (cfg.maxTethers !== false && catcher) {
    const givers = cargo.filter((c) => c.kind === 'hold' && c.who && c.who !== catcher).map((c) => c.who);
    T = T.filter((c) => !(c.tether && !c.from && !c.local && !c.keep && givers.includes(c.tether)));
  }
  return T;
}
/*                                              */
export function solve({
  crew,
  S,
  table,
  dur = 5,
  energy = 1,
  B = BODY,
  guide,
  cam,
  camAt,
  gear,
  events,
  handoff,
  shot,
  cfg = {},
}) {
  const frames = Math.round(dur * HZ) + 1;
  const V = viewOf(camAt || (cam ? () => cam : null), dur / 2);
  const cache = {};
  for (const id of crew.ids) {
    const A = [];
    let last = null;
    for (let f = 0; f < frames; f++) {
      const j = crew.at(id, f / HZ) || last;
      if (j && gear) j.rings = gear.rings;
      if (j && crew.frameOf) j.body = crew.frameOf(id, f / HZ);
      A.push(j);
      last = j;
    }
    const first = A.find(Boolean);
    if (!first) continue;
    for (let f = 0; f < frames && !A[f]; f++) A[f] = first;
    cache[id] = A;
  }
  const fi = (t) => clamp(Math.round(t * HZ), 0, frames - 1);
  const C = { ids: Object.keys(cache), at: (id, t) => cache[id]?.[fi(t)] || null, grip: crew.grip };
  const caps = [];
  for (let f = 0; f < frames; f++) {
    const L = [];
    for (const id of C.ids) {
      const n0 = L.length;
      capsules(cache[id][f], B, L);
      for (let i = n0; i < L.length; i++) L[i][8] = id;
    }
    caps.push(L);
  }
  const slackFor = (who) => {
    const c = table.find((c) => c.tether === who && c.local);
    return !(cfg.waistStop || c?.loaded === true || c?.stopLoad === true);
  };
  const gripOf = (who, t, k) => {
    try {
      return C.grip ? C.grip(who, t, k) : null;
    } catch (e) {
      return null;
    }
  };
  const onCargo = (g) => !!g?.held && /cargo|unit|bag|battery|pad|grip/i.test(String(g.on || ''));
  const holdsOf = (who, t) => {
    const out = [];
    for (const k of 'LR') {
      const g = gripOf(who, t, k);
      if (g?.held && !onCargo(g) && g.point?.length === 3) out.push(Array.from(g.point));
    }
    return out;
  };
  const slackRoute = (c, who, boxes, fh) => {
    const J = cache[who],
      WC = [],
      an = c.anchor
        ? c.anchor.length === 3
          ? Array.from(c.anchor)
          : S.hull(c.anchor.x, c.anchor.th, c.anchor.h ?? 0.1)
        : null;
    return routeSlack(S, J, (f) => (WC[f] ||= caps[f].filter((k) => !String(k[7]).startsWith('fore'))), boxes, V, {
      frames,
      hz: HZ,
      who,
      anchor: an,
      side: c.side,
      keep: c.keep,
      fixed: c.fixed,
      fh,
      holds: holdsOf(who, fh / HZ),
    });
  };
  const stopHint = (who, after = 0) => {
    if (slackFor(who)) return null;
    const c = table.find((c) => c.tether === who && c.local),
      k = table.find((c) => c.kind === 'catch' && c.who === who && typeof c.again === 'number');
    const v = [
      c?.stop,
      c?.tautAt,
      typeof c?.taut === 'number' ? c.taut : null,
      !handoff?.to || handoff.to === who ? handoff?.stop : null,
      handoff?.tStop,
      k?.again,
    ].find((x) => typeof x === 'number' && x > after && x < dur);
    if (v != null) return v;
    const e = (Array.isArray(events) ? events : []).find(
      (e) =>
        (e.who == null || e.who === who) &&
        e.t > after &&
        e.t < dur &&
        /tether|stop|check|taut|load/i.test(String(e.what || e.kind || e.type || e.name || '')),
    );
    return e ? e.t : null;
  };
  const bags = {},
    groups = {};
  for (const c of table) if (c.bag) (groups[c.bag] ||= []).push(c);
  for (const [id, spans] of Object.entries(groups)) {
    const type =
      spans.find((s) => s.type)?.type ||
      (BAGS[id] ? id : /tool/i.test(id) ? 'tool' : /hip|pouch/i.test(id) ? 'hip' : 'cargo');
    const lb =
      type === 'cargo' && S.L.bag
        ? {
            ...(S.L.bag.size?.length === 3 ? { size: S.L.bag.size } : {}),
            ...(S.L.bag.mass ? { mass: S.L.bag.mass } : {}),
          }
        : {};
    const sp = spans.map((s) => ({ ...s }));
    const G = id === 'cargo' && guide ? readGuide(guide, C, sp, dur, bagSpec(type, lb)) : null;
    if (G) {
      lb.size = G.size;
      refineCatch(sp, G, C, dur, events);
      for (const s of sp)
        if (s.who && C.at(s.who, 0) && (s._guess || s._auto)) {
          const t =
              s.kind === 'hold' ? Math.max(0, (s.t1 ?? dur) - 0.2) : Math.min(dur, (s.touch ?? s.t ?? s.t0) + 0.05),
            t2 = s.kind === 'hold' ? Math.max(0, t - 0.5) : Math.min(dur, t + 0.6),
            F = G.at(t);
          let said = '';
          if (C.grip)
            for (const k of 'LR') {
              let g = null;
              try {
                g = C.grip(s.who, s.kind === 'hold' ? t : Math.min(dur, t + 0.15), k);
              } catch (e) {
                /* none */
              }
              if (g?.held && /cargo|unit|bag|battery/i.test(String(g.on || ''))) said += k;
            }
          const hs =
            said ||
            (F &&
              handsOn(
                C.at(s.who, t),
                F,
                G.size.map((v) => v / 2),
                C.at(s.who, t2),
                G.at(t2),
              ));
          if (hs) s.hands = hs;
        }
    }
    const spec = bagSpec(type, { ...lb, ...(spans.find((s) => s.spec)?.spec || {}), seed: id.length * 1.7 + 2 });
    for (const s of sp) {
      if (s.kind === 'path') {
        const f = s.at || s.path;
        s.at = (t) => toFrame(f(t));
      }
      if (s.kind === 'stow') {
        if (s.at === 'slot' || s.at === 'baySlot' || s.slot) {
          if (S.slot) s.matrix = S.slot;
          else s.at = null;
        }
        if (s.at && s.at.length === 16) s.matrix = fromMat(s.at);
        else if (!s.at || s.at.length !== 3) {
          const p = sp.filter((q) => q.who && (q.t0 ?? q.t ?? 0) <= (s.t0 ?? 0)).pop();
          if (s.at && typeof s.at === 'object' && !Array.isArray(s.at) && s.at.x != null && s.at.th != null)
            s.at = S.hull(s.at.x, s.at.th, s.at.h ?? 0.3);
          else if (s.at) s.matrix = toFrame(s.at);
          else if (p) s._hang = p;
          else if (S.slot && type === 'cargo') s.matrix = S.slot;
          else s.at = S.hull(S.bay.x, S.bay.th, 0.1);
        }
        if (!s.matrix && !s._hang) {
          s.y ||= S.upAt(s.at);
          s.z ||= [1, 0, 0];
        }
      }
    }
    const eq = table.find((c) => c.from === id && c.tether && C.ids.includes(c.tether));
    if (type === 'tool')
      for (const s of sp)
        if (s.auto2 && s.kind === 'hold') {
          const k = s.hands === 'L' ? 'L' : 'R',
            sg = k === 'L' ? 1 : -1;
          s.frame = (J) => {
            const hd = J['hand' + k],
              up = S.upAt(hd);
            let p = mad(mad(hd, J.F.x, sg * 0.06), up, -(spec.h[1] + 0.08));
            p = mad(p, J.F.z, 0.08);
            if (!S.inHole(p[0], S.thOf(p), -0.2)) p = mad(p, up, Math.max(0, spec.h[1] + 0.1 - S.heightOf(p)));
            return frameZY(p, norm(perp(J.F.z, up), J.F.z), up);
          };
        }
    for (const s of sp)
      if (s._hang) {
        const p = s._hang;
        let G = holdFrame(C.at(p.who, s.t0 ?? p.t1 ?? 0), p, spec, B);
        if (s.auto2) {
          const up = S.upAt(G.p);
          G = { ...G, p: mad(G.p, up, Math.max(0.08, spec.h[1] + 0.15 - S.heightOf(G.p))) };
        }
        s.matrix = G;
        delete s.y;
        delete s.z;
        s.drift ??= 1;
        delete s._hang;
      }
    for (const s of sp)
      if (s.kind === 'catch' && slackFor(s.who)) {
        s.again = null;
        if (G && s.who && C.at(s.who, 0)) {
          const tq = Math.min(dur, (s.t ?? s.t0) + 0.4),
            F = G.at(tq),
            J = C.at(s.who, tq);
          if (F && J) {
            const l = toL(F, J.chest),
              gap = Math.hypot(...[0, 1, 2].map((i) => Math.max(0, Math.abs(l[i]) - spec.h[i])));
            if (gap > 0.42 || /hand|grip|glove|none|free/i.test(String(s.against || ''))) {
              s.against = 'hand';
              s.exact = true;
            }
          }
        }
      }
    for (const s of sp)
      if (s.kind === 'catch' && s.again === undefined) {
        const st = stopHint(s.who, (s.t ?? s.t0) + 0.3);
        if (st != null) s.again = st;
      }
    const path = bagPath(spec, sp, C, B, { duration: dur, energy, guide: G?.at, guideFrame: G?.framed });
    if (G && !sp.some((s) => s.spec?.handles)) fitHandles(spec, path, C, dur, spec.unit ? shapeOf(spec) : null, G.kept);
    if (eq && spec.ring && type === 'cargo') {
      const cs = path.spans.find((s) => s.kind === 'catch' && s.who === eq.tether),
        J = cache[eq.tether];
      const fh = cs ? fi(Math.min(dur, cs.t0 + 0.5)) : frames >> 1,
        PF = [];
      const at = (f) => (PF[f] ||= path.at(f / HZ).F);
      const wc = table.find((c) => c.tether === eq.tether && c.local);
      let pre = null;
      if (slackFor(eq.tether)) {
        pre = wc ? (wc._slack = slackRoute(wc, eq.tether, (f) => [{ F: at(f), h: spec.h }], fh)) : null;
        let avoid = null;
        if (pre) {
          const w = ringPoint(J[fh], pre.side, gear?.rings);
          avoid = loose(pre.anchor, w, pre.L, pre.out, 12, CURVES.waist);
        }
        const R = routeLoop(S, J, at, spec, (f) => caps[f], V, {
          frames,
          hz: HZ,
          fh,
          side: eq.side,
          keep: eq.keep,
          ring: eq.ring,
          taken: pre?.side,
          avoid,
        });
        if (R) {
          eq._side = R.side;
          eq._route = R;
          spec.ring = R.ring;
          spec.retractor = false;
        }
      } else {
        if (wc) {
          const f0 = fi(wc.after ?? 0),
            an = wc.anchor?.length === 3 ? Array.from(wc.anchor) : null,
            WC = [];
          pre = routeWaist(
            S,
            J,
            (f) => (WC[f] ||= caps[f].filter((k) => !String(k[7]).startsWith('fore'))),
            (f) => [{ F: at(f), h: spec.h }],
            V,
            {
              f0,
              fs: stopFrame(J, f0, HZ, stopHint(eq.tether, (wc.after ?? 0) + 0.2)),
              hz: HZ,
              who: eq.tether,
              anchor: an,
              side: wc.side,
              keep: wc.keep || wc.fixed,
              seed: 1.7,
            },
          );
        }
        const avoid = pre ? [ringPoint(J[fh], pre.side, gear?.rings), pre.anchor, pre.out] : null;
        const R = routeEquip(S, J, at, spec, (f) => caps[f], V, {
          frames,
          hz: HZ,
          fh,
          side: eq.side,
          keep: eq.keep,
          ring: eq.ring,
          taken: pre?.side,
          avoid,
          seed: 2.3,
          spare: eq.spare ?? 0.16,
        });
        if (R) {
          eq._side = R.side;
          eq._route = R;
          spec.ring = R.ring;
          spec.retractor = !R.fixed && !eq.length;
        }
      }
    }
    const tr = table.find((c) => c.from === id && c.tether && !C.ids.includes(c.tether) && c.anchor?.length === 3);
    if (tr && spec.ring && !tr.ring && type === 'tool') {
      const h = spec.h;
      let best = null,
        bs = -1e9;
      for (const r of [
        [0.6, -0.9, 0.6],
        [-0.6, -0.9, 0.6],
        [1, 0.3, 0],
        [-1, 0.3, 0],
        [0.7, 1, 0.5],
        [-0.7, 1, 0.5],
        [0.6, -0.9, -0.6],
        [-0.6, -0.9, -0.6],
        [0, 0, 1],
        [0, 0, -1],
      ]) {
        let sc = 0,
          lo = 9,
          hi = 0;
        for (let f = 0; f < frames; f += 15) {
          const F = path.at(f / HZ).F,
            p = toW(F, [r[0] * h[0], r[1] * h[1], r[2] * h[2]]),
            d = dist(p, tr.anchor);
          lo = Math.min(lo, d);
          hi = Math.max(hi, d);
          if (segBox(mad(p, norm(sub(tr.anchor, p)), 0.05), tr.anchor, F, h, -0.01)) sc -= 1;
          sc -= 5 * Math.max(0, -segClear(p, tr.anchor, caps[f]));
        }
        sc += 10 * Math.min(lo, 0.3) - 3 * (hi - lo);
        if (sc > bs) {
          bs = sc;
          best = r;
        }
      }
      spec.ring = best;
    }
    const rec = solveBag(path, C, B, { duration: dur, energy });
    const shape = shapeOf(spec),
      straps = strapDefs(spec, shape);
    bags[id] = { id, spec, path, rec, shape, straps, srec: solveStraps(rec, straps, { energy }) };
  }
  const bagCaps = (f) =>
    Object.values(bags)
      .filter((b) => b.spec.kind !== 'hip')
      .map((b) => {
        const F = b.rec.F[f],
          h = b.spec.h,
          r = Math.min(h[1], h[2]) * 0.9,
          e = Math.max(0, h[0] - r);
        return [...toW(F, [-e, 0, 0]), ...toW(F, [e, 0, 0]), r, 'bag', b.id];
      });
  const all = caps.map((L, f) => L.concat(bagCaps(f)));
  const lines = [];
  const units = Object.values(bags).filter((b) => b.spec.kind === 'cargo');
  const boxes = (f) => units.map((b) => ({ F: b.rec.F[f], h: b.spec.h }));
  const rank = (c) => (c.local ? -1 : c.from ? 0 : 1);
  table
    .filter((c) => c.tether)
    .sort((a, b) => rank(a) - rank(b))
    .forEach((c, li) => {
      const bag = c.from ? bags[c.from] : null;
      if (c.from && !bag) return;
      const who = C.ids.includes(c.tether) ? c.tether : null;
      if (!who && !c.anchor) return;
      const own = (f) => (who ? caps[f].filter((k) => k[8] === who) : []);
      const trail = !bag && !c.local && !c.from && !!who && (c.trail ?? cfg.trail ?? shot === 'work');
      const cable = !trail && !bag && !c.local && !c.from && c.webbing !== true && c.cable !== false && !c.length;
      const scale = bag || c.local || cable ? 0.8 : 1,
        hook =
          gear && c.hooks !== false
            ? bag || c.local || cable
              ? gear.small || gear.hook
              : gear.hook || gear.small
            : null,
        hk = hook ? hook.length : HOOK * scale;
      let anchor =
        c.anchor && (c.anchor.length === 3 ? Array.from(c.anchor) : S.hull(c.anchor.x, c.anchor.th, c.anchor.h ?? 0.1));
      const A = [],
        Bp = [];
      let fixed = false,
        routed = false,
        ring = null,
        web = null,
        slack = null;
      if (bag) {
        const ring = bag.shape.unit(c.ring || bag.spec.ring || [0, 1, 0], bag.spec.retractor ? 0.04 : 0.03).p,
          N3 = bag.rec.lat.N * 3;
        for (let f = 0; f < frames; f++)
          A.push(toW(bag.rec.F[f], add(ring, bag.rec.lat.sample(bag.rec.D, ring, f * N3))));
        if (who) {
          const J0 = cache[who][0],
            side = c._side ?? c.side ?? (toL(J0.F, A[0])[0] >= 0 ? 1 : -1);
          const inside = S.heightOf(J0.chest) < 0.6 && bag.spec.kind !== 'cargo';
          let front = null;
          if (inside && !c.at) {
            let m = [0, 0, 0];
            for (let f = 0; f < frames; f += 20) m = add(m, toL(cache[who][f].F, A[f]));
            front = [clamp(m[0] / 16, -0.15, 0.15), 0.25, 0.36];
          }
          for (let f = 0; f < frames; f++) {
            const J = cache[who][f];
            Bp.push(
              c.at
                ? toW(J.F, c.at)
                : front
                  ? waistPoint({ ...J, waist: toW(J.F, mul(front, J.scale)), given: true }, own(f))
                  : waistPoint(J, own(f), null, side),
            );
          }
        } else for (let f = 0; f < frames; f++) Bp.push(anchor);
      } else if (c.local && slackFor(who)) {
        const J = cache[who],
          cs = units[0]?.path.spans.find((s) => s.kind === 'catch' && s.who === who),
          fh = cs ? fi(Math.min(dur, cs.t0 + 0.5)) : frames >> 1;
        const R = c._slack || slackRoute(c, who, boxes, fh);
        if (R) {
          anchor = R.anchor;
          fixed = !R.onRail || (!!c.fitting && R.given);
          slack = { ...R };
        } else {
          anchor ||= S.hull(J[fh].pelvis[0], S.thOf(J[fh].pelvis), 0.1);
          fixed = true;
          slack = { side: c.side ?? 1, out: S.upAt(anchor), fh };
        }
        for (let f = 0; f < frames; f++) {
          A.push(anchor);
          Bp.push(waistPoint(J[f], own(f), anchor, slack.side));
        }
      } else if (trail) {
        const J = cache[who],
          WC = [];
        const R = routeTrail(S, J, (f) => (WC[f] ||= all[f].filter((k) => !String(k[7]).startsWith('fore'))), V, {
          frames,
          hz: HZ,
          who,
          anchor,
          side: c.side,
        });
        if (R) {
          anchor = R.anchor;
          fixed = !R.onRail;
          slack = { ...R, trail: true };
        } else {
          anchor ||= S.hull(J[0].pelvis[0] + 1.5, S.thOf(J[0].pelvis), 0.12);
          fixed = true;
          slack = { side: c.side ?? 1, out: S.upAt(anchor), fh: frames >> 1, trail: true };
        }
        for (let f = 0; f < frames; f++) {
          A.push(anchor);
          Bp.push(waistPoint(J[f], own(f), anchor, slack.side));
        }
      } else if (c.local) {
        const J = cache[who],
          f0 = fi(c.after ?? 0),
          hint = stopHint(who, (c.after ?? 0) + 0.2);
        const fs = stopFrame(J, f0, HZ, hint),
          seed = 1.7 + li;
        const WC = [];
        const wcaps = (f) =>
          (WC[f] ||= all[f].filter(
            (k) => (k[7] !== 'bag' || !units.some((u) => u.id === k[8])) && !String(k[7]).startsWith('fore'),
          ));
        const R = routeWaist(S, J, wcaps, boxes, V, {
          f0,
          fs,
          hz: HZ,
          who,
          anchor,
          side: c.side,
          keep: c.keep || c.fixed,
          seed,
        });
        if (R) {
          anchor = R.anchor;
          fixed = !R.onRail || (!!c.fitting && R.given);
          web = { ...R, fs, f0, seed, exact: hint != null };
        } else {
          anchor ||= S.hull(J[f0].pelvis[0], S.thOf(J[f0].pelvis), 0.1);
          fixed = true;
          web = { side: c.side ?? 1, out: S.upAt(anchor), fs, f0, seed };
        }
        for (let f = 0; f < frames; f++) {
          A.push(anchor);
          Bp.push(waistPoint(J[f], own(f), anchor, web.side));
        }
      } else {
        const J = cache[who];
        const taken = lines
          .filter((l) => l.who === who)
          .map((l) => Math.sign(toL(J[frames >> 1].F, l.B[frames >> 1])[0]));
        const Jm = J[frames >> 1].pelvis,
          toCam = cam?.position ? sub(cam.position, Jm) : null,
          dc = toCam ? len(toCam) : 0;
        const prefer = (p, sd) => {
          let v = taken.includes(sd) ? -0.5 : 0;
          if (toCam && dc < 12) {
            const d = sub(p, Jm),
              k = dot(d, toCam) / (dc * (len(d) || 1));
            if (k > 0.6) v -= 0.4 * (k - 0.6);
            else v -= 0.06 * Math.abs(k);
            if (Math.sign(toL(J[frames >> 1].F, cam.position)[0]) === sd) v += 0.06;
            if (segClear(cam.position, mix(Jm, p, 0.5), own(frames >> 1)) < 0) v -= 0.06;
          }
          for (const l of lines) if (l.anchor && dist(l.anchor, p) < 0.6) v -= 0.3;
          if (units.length)
            for (let f = 0; f < frames; f += 50) {
              const w = ringPoint(J[f], sd, gear?.rings);
              for (const u of boxes(f)) {
                if (segBox(w, p, u.F, u.h, 0.05)) v -= 1;
                if (V && !V.far)
                  for (const q of [0.2, 0.4, 0.6, 0.8])
                    if (V.overBox(mix(w, p, q), f / HZ, u.F, u.h, 0.1)) {
                      v -= 0.4;
                      break;
                    }
              }
            }
          return v;
        };
        let R = routeAnchor(S, J, (f) => all[f], { anchor, side: c.side, prefer, hk });
        if (anchor && !c.keep && (R.worst < 0.02 || prefer(anchor, R.side) < -0.5)) {
          const R2 = routeAnchor(S, J, (f) => all[f], { prefer, hk });
          if (R2 && (R2.worst > R.worst + 0.03 || prefer(R2.anchor, R2.side) > prefer(anchor, R.side) + 0.5)) {
            R = R2;
            R.moved = true;
          }
        }
        anchor = R.anchor;
        routed = R;
        for (let f = 0; f < frames; f++) {
          A.push(anchor);
          const w = waistPoint(J[f], own(f), anchor, R.side);
          if (R.ext) (ring ||= []).push(w);
          Bp.push(extender(J[f], w, R.side, R.ext));
        }
        fixed = !c.onRail;
      }
      let dmax = 0,
        dmin = 1e9;
      for (let f = 0; f < frames; f++) {
        const d = dist(A[f], Bp[f]);
        dmax = Math.max(dmax, d);
        dmin = Math.min(dmin, d);
      }
      const inset = (p, q) => {
        const d = dist(p, q);
        return mad(p, norm(sub(q, p)), Math.min(hk, d * 0.3));
      };
      const mid = mix(A[frames >> 1], Bp[frames >> 1], 0.5),
        up = S.upAt(mid),
        e = norm(sub(Bp[frames >> 1], A[frames >> 1]));
      let bow = c.bow,
        loopO = {};
      if (!bow) {
        const view = cam?.position ? norm(sub(cam.position, mid)) : [0, 0, 1],
          sup = cam?.up || up;
        let across = norm(cross(e, view), up);
        if (bag && who) {
          const J = cache[who][frames - 1],
            out = mul(J.F.x, Math.sign(toL(J.F, Bp[frames - 1])[0]) || 1);
          if (bag.spec.kind === 'cargo') {
            if (dot(across, sup) < 0) across = mul(across, -1);
            bow = norm(add(add(mul(out, 0.7), mul(J.F.z, 0.6)), mul(across, 0.6)));
            const f = Math.min(frames - 1, fi((bag.path.spans.find((s) => s.kind === 'catch')?.t0 ?? 0) + 0.5)),
              m0 = mix(A[f], Bp[f], 0.5),
              Jf = cache[who][f];
            const o2 = mul(Jf.F.x, Math.sign(toL(Jf.F, Bp[f])[0]) || 1),
              reach = clamp((dmax - dmin) * 0.4, 0.2, 0.45);
            let best = null,
              bs = -1e9;
            for (const [fw, dn, ow, cost] of [
              [0.8, 0.6, 0.6, 0],
              [0.4, 1, 0.7, 0.04],
              [1, 0.1, 0.8, 0.03],
              [0.2, 0.5, 1, 0.08],
              [0.9, -0.4, 0.7, 0.06],
              [-0.3, 0.6, 1, 0.08],
              [-0.6, 0.2, 1, 0.1],
            ]) {
              let d = norm(add(add(mul(Jf.F.z, fw), mul(Jf.F.y, -dn)), mul(o2, ow)));
              if (dot(d, sup) < -0.25) d = norm(mad(d, sup, -0.25 - dot(d, sup)), d);
              const tip = mad(m0, d, reach);
              const sc =
                Math.min(0.3, segClear(mad(m0, d, 0.1), tip, all[f])) -
                0.25 * Math.abs(dot(d, view)) -
                cost +
                0.05 * dot(d, view) -
                0.2 * Math.max(0, -dot(d, sup) - 0.2);
              if (sc > bs) {
                bs = sc;
                best = d;
              }
            }
            loopO = {
              face: view,
              loop: c.loop || best,
              round: 6,
              hold: 6,
              minBend: 0.09,
              n: 24,
              spare: c.spare ?? 0.28,
            };
          } else bow = norm(add(mul(out, 0.8), up));
        } else if (c.local) {
          if (dot(across, up) < 0) across = mul(across, -1);
          bow = norm(add(across, mul(up, 0.3)));
          loopO = { round: 6 };
        } else {
          if (dot(across, up) < 0) across = mul(across, -1);
          bow = norm(add(across, mul(up, 0.6)));
        }
      }
      const travel = dmax - dmin;
      const taut = c.taut ?? (!!c.local || (!bag && travel > 1.5));
      const obst = (f) =>
        all[f]
          .filter((k) => !(bag && k[8] === bag.id && k[7] === 'bag'))
          .concat(
            bag
              ? all[f]
                  .filter((k) => k[7] === 'bag' && k[8] === bag.id)
                  .map((k) => {
                    const q = k.slice();
                    q[6] *= 0.8;
                    return q;
                  })
              : [],
          );
      const clear = (p, q, f) => {
        const e = inset(p, q),
          X = Float64Array.from(e);
        for (let i = 0; i < 3; i++) if (!pushOut(X, 0, caps[f], 0.02)) break;
        return Array.from(X);
      };
      const reel = cable && fixed && c.fitting !== false && S.heightOf(anchor) < 0.2;
      const EA = A.map((p, f) => (reel ? p : clear(p, Bp[f], f))),
        EB = Bp.map((p, f) => {
          if (!cable) return clear(p, A[f], f);
          const X = Float64Array.from(cableEye(cache[who][f], p, A[f], routed.side, hk));
          for (let i = 0; i < 3; i++) if (!pushOut(X, 0, caps[f], 0.02)) break;
          return Array.from(X);
        });
      const kind = bag ? 'equipment' : c.local ? 'waist' : 'safety',
        id = (bag ? bag.id + '-' : c.local ? 'waist-' : '') + c.tether;
      if (!cable && c.rope !== true) {
        const common = { frames, hz: HZ, caps: obst, hull: S.collide, energy, out: c.bow || bow, seed: li * 1.3 + 0.7 };
        let rec,
          WA = EA,
          WB = EB;
        if (slack || c._route?.loose) {
          const R = slack || c._route,
            out = c.bow || R.out;
          const eye = (p, q, f) => {
            const d = dist(p, q),
              e = norm(sub(q, p)),
              X = Float64Array.from(mad(p, norm(mad(e, norm(perp(out, e), e), 0.5)), Math.min(hk, d * 0.3)));
            for (let i = 0; i < 3; i++) if (!pushOut(X, 0, caps[f], 0.015)) break;
            return Array.from(X);
          };
          WA = A.map((p, f) => eye(p, Bp[f], f));
          WB = Bp.map((p, f) => eye(p, A[f], f));
          const sp = WA.map((p, f) => dist(p, WB[f])),
            hi = Math.max(...sp),
            lo = Math.min(...sp);
          const soft = (f) => obst(f).filter((k) => !String(k[7]).startsWith('fore'));
          const base = { frames, hz: HZ, caps: soft, hull: S.collide, energy, out, f0: R.fh };
          rec = R.trail
            ? solveLoose(
                (f) => WA[f],
                (f) => WB[f],
                {
                  ...base,
                  n: 32,
                  curve: CURVES.trail,
                  reel: TRAIL,
                  lag: 0.8,
                  lagMax: 0.2,
                  lagW: 2.5,
                  ...(c.solve || {}),
                },
              )
            : slack
              ? solveLoose(
                  (f) => WA[f],
                  (f) => WB[f],
                  {
                    ...base,
                    n: 24,
                    curve: CURVES.waist,
                    length: c.length || waistLength(hi),
                    lag: 0.5,
                    lagMax: 0.06,
                    lagW: 3,
                    ...(c.solve || {}),
                  },
                )
              : solveLoose(
                  (f) => WA[f],
                  (f) => WB[f],
                  {
                    ...base,
                    n: 36,
                    curve: CURVES.equip,
                    length: c.length || loopLength(hi, lo),
                    lag: 0.9,
                    lagMax: 0.14,
                    lagW: 3.2,
                    zeta: 0.7,
                    ...(c.solve || {}),
                  },
                );
        } else if (web) {
          const tautEye = (p, q, f) => {
            const X = Float64Array.from(inset(p, q));
            for (let i = 0; i < 3; i++) if (!pushOut(X, 0, caps[f], 0.015)) break;
            return Array.from(X);
          };
          WA = A.map((p, f) => tautEye(p, Bp[f], f));
          WB = Bp.map((p, f) => tautEye(p, A[f], f));
          rec = solveWeb(
            (f) => WA[f],
            (f) => WB[f],
            {
              ...common,
              boxes: units.length ? boxes : null,
              caps: (f) => obst(f).filter((k) => !String(k[7]).startsWith('fore')),
              n: 24,
              m: 4,
              seed: web.seed,
              out: c.bow || web.out,
              stop: web.fs,
              from: web.f0,
              exact: web.exact,
              length: c.length,
              lag: 0.4,
              lagMax: 0.05,
              ...(c.solve || {}),
            },
          );
        } else if (c._route) {
          const R = c._route;
          if (bag.spec.retractor) WA = A.slice();
          const soft = (f) => obst(f).filter((k) => !String(k[7]).startsWith('fore'));
          rec = solveWeb(
            (f) => WA[f],
            (f) => WB[f],
            {
              ...common,
              caps: soft,
              n: 20,
              m: 3,
              seed: 2.3,
              out: c.bow || R.out,
              ...(bag.spec.retractor
                ? { spare: R.spare }
                : { length: c.length || Math.max(...WA.map((p, f) => dist(p, WB[f]))) + 0.06 }),
              lag: 0.35,
              lagMax: 0.06,
              ...(c.solve || {}),
            },
          );
        } else {
          const sp = EA.map((p, f) => dist(p, EB[f])),
            hi = Math.max(...sp),
            lo = Math.min(...sp);
          const J = who && cache[who][frames >> 1],
            away = J ? norm(add(sub(mix(EA[frames >> 1], EB[frames >> 1], 0.5), J.chest), mul(up, 0.3))) : bow;
          rec = solveWeb(
            (f) => EA[f],
            (f) => EB[f],
            {
              ...common,
              out: c.bow || away,
              caps: (f) => obst(f).filter((k) => !String(k[7]).startsWith('fore')),
              n: 18,
              m: 3,
              ...(c.length
                ? { length: c.length }
                : hi - lo > 0.4
                  ? { spare: 0.12 }
                  : { length: hi + Math.max(0.06, hi * (c.slack ?? 0.1) * 0.6) }),
              lag: 0.4,
              lagMax: 0.05,
              ...(c.solve || {}),
            },
          );
        }
        lines.push({
          id,
          c,
          rec,
          A,
          B: Bp,
          anchor,
          fixed,
          scale,
          hook,
          hk,
          kind,
          obst: (f) => obst(f).filter((k) => !String(k[7]).startsWith('fore')),
          who,
          route: slack || web || c._route || null,
          reelA: !!bag?.spec.retractor,
          slack: !!slack,
          trail: !!slack?.trail,
        });
        return;
      }
      if (cable) {
        const rec = solveCable(
          (f) => EA[f],
          (f) => EB[f],
          {
            frames,
            hz: HZ,
            n: clamp(Math.round(dmax * 6), 16, 28),
            bow: c.bow || norm(add(up, mul(norm(perp(sub(Bp[0], A[0]), up), up), 0.3))),
            caps: obst,
            hull: S.collide,
            energy,
            seed: li * 1.3 + 0.7,
            ...(c.solve || {}),
          },
        );
        lines.push({
          id,
          c,
          rec,
          A,
          B: Bp,
          anchor,
          fixed,
          scale,
          hook,
          hk,
          kind,
          obst,
          who,
          cable,
          reel,
          route: routed,
          ring,
        });
        return;
      }
      const run = (length) =>
        solveLine(
          (f) => EA[f],
          (f) => EB[f],
          {
            frames,
            hz: HZ,
            length,
            minLength: bag && bag.spec.kind !== 'cargo' ? 0.6 : 0.3,
            slack: c.slack ?? (bag ? (bag.spec.kind === 'cargo' ? 0.04 : 0.08) : 0.15),
            taut,
            bow,
            caps: obst,
            hull: S.collide,
            energy,
            seed: li * 1.3 + 0.7,
            n: clamp(Math.round(dmax * 6), bag ? 18 : 14, 22),
            freq: bag || c.local ? 0.6 : 0.45,
            hold: bag ? 3.5 : c.local ? 3 : 1.5,
            waves: dmax > 3 ? 1.5 : 1,
            up: c.bow ? null : cam?.up || up,
            ...loopO,
            ...(c.solve || {}),
          },
        );
      let rec = run(c.length);
      if (!c.length && !loopO.spare) {
        const st = Math.max(...rec.strain);
        if (st > (taut ? 0.12 : 0.06)) rec = run(rec.L * (1 + Math.min(st, 0.4) + 0.02));
      }
      lines.push({ id, c, rec, A, B: Bp, anchor, fixed, scale, hook, hk, kind, obst, who });
    });
  return { bags, lines, crew: C, caps, frames, dur, S, table, energy, B, view: V, boxes, guided: !!guide };
}
export async function build(ctx) {
  if (ctx.shot === 'lock') {
    const cfg = { ...(ctx.cfg?.soft || {}), ...(ctx.cfg || {}) };
    if (cfg.bags === false) return { statics: [], movers: [] };
    await Promise.all([installFabric(), loadStored()]);
    const crew = await findCrew(ctx),
      out = buildLock(ctx, crew, cfg);
    built[ctx.shot] = out;
    (globalThis.__soft ||= {})[ctx.shot] = out;
    return out;
  }
  const cfg = { ...(ctx.cfg?.soft || {}), ...(ctx.cfg || {}) },
    dur = ctx.duration ?? ctx.dur ?? 5,
    shot = ctx.shot || 'work-2';
  const S = site(ctx.layout),
    energy = cfg.energy ?? S.L.energy ?? 1;
  await installFabric();
  TAGGING.on = cfg.tags !== false;
  let crew = cfg.standin ? null : await findCrew(ctx);
  if (!crew) {
    if (cfg.standin === false || (ctx.outside && !cfg.standin)) return { statics: [], movers: [] };
    const st = standin(shot, ctx.layout, { energy, duration: dur });
    crew = { ...adaptCrew(st), src: st, own: true };
  }
  if (crew.src?.softStandin) crew.own = true;
  const B = { ...BODY, ...(crew.src?.body || crew.src?.softBody || {}), ...(cfg.body || {}) };
  S.adopt(ctx.built?.ship, ctx.anchors, ctx.mods?.ship);
  const table = tableFor(ctx, crew, S, dur, cfg);
  let guide = null;
  const bf = crew.host?.bag || (typeof crew.src?.bag === 'function' ? crew.src.bag.bind(crew.src) : null);
  if (bf && (cfg.guide ?? TABLE.guide ?? !crew.standin)) guide = bf;
  // body frames, where each astronaut offers one
  const per = crew.src?.crew || crew.src;
  if (per && typeof per === 'object' && typeof (per[crew.ids[0]]?.frame || per[crew.ids[0]]?.frames) === 'function')
    crew.frameOf = (id, t) => {
      try {
        const o = per[id],
          m = anyMat(o.frame ? o.frame(t, 'chest') : o.frames(t).chest);
        return m ? fromMat(m) : null;
      } catch (e) {
        return null;
      }
    };
  if (per && typeof per === 'object' && typeof per[crew.ids[0]]?.grip === 'function')
    crew.grip = (id, t, k) => per[id]?.grip?.(t, k) || null;
  let cam = null;
  try {
    cam = ctx.cam ? ctx.cam(dur / 2) : null;
  } catch (e) {
    /* none */
  }
  const lod = cfg.detail ?? (ctx.lod >= 1 || shot === 'wide' ? 2 : 0);
  const gear = cfg.gear === false || cfg.hooks === false ? null : await findGear(ctx, lod ? 2 : 1);
  if (gear && !crew.own && cfg.body?.chestFront == null && crew.src?.body?.chestFront == null) {
    const J = crew.at(crew.ids[0], 0);
    if (J && crew.frameOf) J.body = crew.frameOf(crew.ids[0], 0);
    if (J) {
      const G = bodyFrame(J),
        fr = gear.chest ? gear.chest.front : toL(J.F, toW(G, gear.rings.front)),
        ch = gear.chest ? gear.chest.at : toL(J.F, J.chest);
      B.chestFront = clamp(fr[2] - ch[2], 0.2, 0.36);
      B.chestLift = clamp(fr[1] - ch[1] - 0.1, -0.15, 0.1);
    }
  }
  const sol = solve({
    crew,
    S,
    table,
    dur,
    energy,
    B,
    guide,
    cam,
    camAt: ctx.cam,
    gear,
    events: crew.host?.events || crew.src?.events,
    handoff: crew.host?.handoff || crew.src?.handoff,
    shot,
    cfg,
  });
  const statics = [],
    movers = [];
  const near = (p) => !cam?.target || lod > 0 || dist(p, cam.target) < 6;
  for (const b of Object.values(sol.bags)) {
    if (cfg.bags === false) break;
    const l = Math.max(lod, b.spec.kind === 'cargo' ? (near(b.rec.F[0].p) ? 0 : 1) : 1);
    const M = bagMesh(b.spec, b.shape, b.straps, { lod: l, name: `soft-${shot}-${b.id}` }),
      D = M.bind(b.rec, settledStraps(shot, b));
    b.mesh = M;
    b.bound = D;
    const F = b.rec.F,
      mats = F.map(mat);
    b.matrix = (t) => {
      const x = clamp(t * HZ, 0, F.length - 1),
        i = Math.min(F.length - 2, x | 0),
        u = x - i;
      return u < 1e-4 ? mats[i] : mat(mixF(F[i], F[i + 1], u));
    };
    movers.push({ id: 'soft.' + b.id, model: M.model, at: b.matrix, deform: D.deform });
  }
  const sd = ctx.over?.sun?.dir || ctx.sun?.dir,
    sunDir = sd?.length === 3 ? norm(Array.from(sd)) : null;
  clearSolved(sol, shot, per);
  sol.lines.forEach((L, i) => {
    const eq = L.kind === 'equipment',
      wide = lod ? 1.8 : 1;
    const look = L.cable
      ? {
          cable: true,
          reel: L.reel,
          hookLen: L.hk,
          ring: L.ring && ((f) => L.ring[f]),
          width: (L.c.width ?? 0.01) * (lod ? 1.8 : 1),
          color: L.c.color || [0.42, 0.42, 0.43],
        }
      : L.trail
        ? {
            width: (L.c.width ?? 0.032) * wide,
            thick: 0.01 * wide,
            oval: true,
            color: L.c.color || [0.9, 0.66, 0.12],
            variant: 2,
            twist: 0.6,
            face: cam?.position
              ? norm(add(norm(sub(cam.position, L.B[sol.frames >> 1])), sunDir ? mul(sunDir, 0.5) : [0, 0, 0]))
              : null,
            pack: true,
            packColor: [0.6, 0.14, 0.05],
          }
        : L.slack
          ? {
              width: (L.c.width ?? 0.04) * wide,
              thick: 0.011 * wide,
              oval: true,
              color: L.c.color || [0.85, 0.62, 0.1],
              variant: 2,
              twist: 0.7,
              face: cam?.position
                ? norm(add(norm(sub(cam.position, L.A[0])), sunDir ? mul(sunDir, 0.5) : [0, 0, 0]))
                : null,
              pack: true,
              packColor: [0.6, 0.14, 0.05],
            }
          : L.rec.loose
            ? {
                width: (L.c.width ?? 0.03) * wide,
                thick: 0.007 * wide,
                oval: true,
                color: L.c.color || [0.55, 0.16, 0.05],
                variant: 3,
                twist: 1.6,
                face: cam?.position ? norm(sub(cam.position, L.B[sol.frames >> 1])) : null,
              }
            : L.kind === 'waist'
              ? {
                  width: (L.c.width ?? 0.05) * wide,
                  thick: 0.016 * wide,
                  oval: true,
                  color: L.c.color || [1, 0.72, 0.04],
                  variant: 2,
                  twist: 0.5,
                  face: cam?.position
                    ? norm(add(norm(sub(cam.position, L.A[0])), sunDir ? mul(sunDir, 0.6) : [0, 0, 0]))
                    : null,
                  pack: true,
                  packColor: [0.75, 0.12, 0.03],
                }
              : {
                  width: (L.c.width ?? 0.036) * wide,
                  thick: 0.006 * wide,
                  color: L.c.color || (eq ? [0.85, 0.13, 0.01] : [0.78, 0.74, 0.64]),
                  variant: eq ? 1 : 0,
                  pack: L.kind === 'safety',
                  twist: 1.0,
                  face: cam?.position && L.rec.web ? norm(sub(cam.position, L.A[0])) : null,
                  reel: L.reelA,
                };
    const M = tetherMesh(
      L.rec,
      (f) => L.A[f],
      (f) => L.B[f],
      {
        lod: lod ? 1 : 0,
        scale: L.scale,
        name: `soft-${shot}-line-${L.id}`,
        seed: i,
        ...look,
        up: S.upAt(L.A[0]),
        bare: !!L.hook,
      },
    );
    L.mesh = M;
    const m = mat({ p: M.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
    movers.push({ id: 'soft.line.' + L.id, model: M.model, at: () => m, deform: M.deform });
    if (L.hook)
      for (const e of L.reel || L.reelA ? [1] : [0, 1])
        movers.push({ id: `soft.hook.${L.id}.${e}`, model: L.hook.model, at: M.hookAt(e, L.hook) });
    if (L.fixed && L.c.fitting !== false) {
      const n = S.upAt(L.anchor),
        hh = S.heightOf(L.anchor),
        p = mad(L.anchor, n, -hh);
      statics.push({
        id: 'soft.anchor.' + L.id,
        model: L.reel ? reelMesh(p, n, sub(L.B[sol.frames >> 1], L.anchor), hh) : anchorMesh(p, n),
      });
    }
  });
  const out = {
    statics,
    movers,
    contacts: table,
    solution: sol,
    bag: (t) => {
      const b = sol.bags.cargo;
      if (!b) return null;
      const f = clamp(Math.round(t * HZ), 0, sol.frames - 1);
      return {
        position: b.rec.F[f].p,
        matrix: mat(b.rec.F[f]),
        squash: b.rec.strain[f],
        depth: b.rec.depth[f],
        give: b.rec.give ? { L: b.rec.give[f * 2], R: b.rec.give[f * 2 + 1] } : { L: 0, R: 0 },
      };
    },
    /*                                               */
    grips: (t, id = 'cargo') => {
      const b = sol.bags[id];
      if (!b) return [];
      const f = clamp(Math.round(t * HZ), 0, sol.frames - 1),
        F = b.rec.F[f];
      return b.straps
        .map((s, i) => {
          if (s.kind !== 'handle') return null;
          const n = s.pts.length - 1,
            g = (k) => toW(F, Array.from(b.srec[i].subarray((f * (n + 1) + k) * 3, (f * (n + 1) + k) * 3 + 3)));
          return {
            point: g(n >> 1),
            axis: s.axis ? norm(sub(g((n >> 1) + 1), g((n >> 1) - 1))) : norm(sub(g(n), g(0))),
            up: dirW(F, s.n),
            size: [HANDLE.width, HANDLE.thick],
            side: s.def.side || 0,
            hold: !!s.def.hold,
          };
        })
        .filter(Boolean);
    },
    events: Object.values(sol.bags).flatMap((b) => b.path.events.map((e) => ({ ...e, bag: b.id }))),
    trace: (o) => trace(sol, { shot, ...o }),
    audit: () => audit(sol),
    sight: () => sight(sol),
    check: () =>
      sol.lines.map((L) => ({
        id: L.id,
        length: L.rec.L,
        ...clearance(L.rec, L.obst, S),
        strain: Math.max(...L.rec.strain),
      })),
  };
  built[shot] = out;
  (globalThis.__soft ||= {})[shot] = out;
  return out;
}
export default { build, grips };
