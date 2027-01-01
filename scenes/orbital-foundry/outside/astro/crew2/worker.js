//
//
//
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
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qaim,
  qbasis,
  xf,
  xinv,
  xmul,
  mat,
  D2R,
} from '../math.js';
import { DIM, gripQ, GRIP, fromCom, ik2, boneQ, wristFor } from '../rig.js';
import * as RIG from '../rig.js';
import { wideArmB } from '../x13clip-out-wide-b-arm.js';
import { perform } from '../motion.js';
import { swingTool } from '../x13clip-tool-swing.js';
const GRIPM = await import('../grip.js').catch(() => null);
import {
  GEAR,
  SHIP,
  SOFT,
  sgn,
  turn,
  frameOf,
  keyed,
  pace,
  glide,
  wander,
  plate,
  plateYawTo,
  slot,
  braced,
  plateBoots,
  TOP_HANDLES,
  unitSpec,
  DRIVE_BOLT,
  shoulder,
  fitHold,
  publish,
  handAt,
  SOLVES,
} from './kit.js';

//
const RAKE = 4 * D2R;
const seatOf = (s) => ({ q: qinv(gripQ(sgn(s), [0, Math.cos(RAKE), Math.sin(RAKE)], [0, 0, 1])), p: GRIP });

/*                                                                                    */
function aim(tip, dir, up, ext, s = 1) {
  const F = { q: qaim(dir, up) };
  F.p = sub(tip, qrot(F.q, [0, 0.125, 0.24 + ext]));
  if (GEAR?.aimTool) {
    const a = GEAR.aimTool(s, tip, dir, up, { grip: GRIP, ext });
    return { q: Array.from(a.q), centre: a.centre, axis: a.axis, dir: a.dir, back: a.back, F, tip, d: dir, top: up };
  }
  const hq = qmul(F.q, qinv(seatOf(s).q));
  return { q: hq, centre: F.p, axis: qrot(hq, [1, 0, 0]), dir: qrot(hq, [0, -1, 0]), F };
}

const v3 = (v) =>
  v && v.length === 3
    ? Array.from(v)
    : v && (v.tip || v.position || v.p || v.at || v.point || v.center)
      ? Array.from(v.tip || v.position || v.p || v.at || v.point || v.center)
      : null;
/*                                                                                   */
function siteOf(G, cfg) {
  const A = G.built?.ship?.anchors || G.ctx?.anchors || {};
  let W = A.bolts ? A : null;
  if (!W)
    try {
      W = (G.mods?.ship?.workSite || SHIP?.workSite)?.(G.L) || null;
    } catch {
      W = null;
    }
  const bay = G.L.bay,
    n = G.normal(bay.th),
    tg = G.normal(bay.th + 90),
    c = G.hull(bay.x, bay.th, 0),
    sg = Math.sign(G.L.foot.x - bay.x) || 1;
  const at = (x, y, z) => mad(mad(mad(c, [1, 0, 0], sg * x), n, y), tg, z);
  const list = cfg.bolts || W?.boltFrames || W?.bolts || [0.04, -0.14, -0.32].map((z) => at(0.18, 0.02, z));
  const bolts = list
    .map((b, i) => {
      const f = W?.boltFrames?.[i] || b;
      const tip = v3(b);
      const up = f?.normal || f?.up || (f?.drive || f?.dir ? mul(f.drive || f.dir, -1) : n);
      return { tip, up: norm(Array.from(up)) };
    })
    .filter((b) => b.tip);
  const br = cfg.brace || W?.brace || { position: at(0.42, 0.14, 0.54), axis: [1, 0, 0], up: n };
  const bp = v3(br),
    ax = norm(Array.from(br.axis || (br.a && br.b ? sub(br.b, br.a) : [1, 0, 0])));
  const g = br.grip?.length === 2 ? br.grip.map(v3) : [mad(bp, ax, -0.14), mad(bp, ax, 0.14)];
  return { bolts, brace: { p: bp, axis: ax, up: br.up || br.normal || n, g } };
}

/*                                                                      */
let STEADY;
function steadyAt() {
  if (STEADY) return STEADY;
  STEADY = { at: [0, 0.191, -0.04], dir: [0, 1, 0] };
  try {
    const a = GEAR?.gearPart?.('pgt', { lod: 2 })?.localAttach?.steady;
    if (a?.at) STEADY = { at: Array.from(a.at), dir: Array.from(a.dir || [0, 1, 0]) };
  } catch {}
  return STEADY;
}

/*                                                                  */
function lockTool(tool, ext, TB, s = 1) {
  const a0 = tool(0);
  if (GEAR?.toolContact && SOLVES) {
    const c = GEAR.toolContact(s, a0.tip, a0.d, a0.top, -9, 99, { grip: GRIP, ext });
    const { out, press, ...rest } = c;
    return {
      contact: {
        ...rest,
        p: (t) => tool(t).centre,
        axis: (t) => tool(t).axis,
        up: (t) => tool(t).back,
        fixed: true,
        on: 'pgt',
      },
      pole: undefined,
    };
  }
  return fitHold(
    s,
    -9,
    99,
    (t) => {
      const a = tool(t);
      return { p: a.centre, axis: a.axis, ap: a.dir };
    },
    TB,
    { fixed: true, hold: 'tool', on: 'pgt' },
  );
}

/*                                                                                        */
function steady(tool, TB, F0, s = 0) {
  const S0 = steadyAt(),
    T0 = tool(1.5).F,
    up0 = qrot(T0.q, S0.dir);
  const reachD = norm(reject(sub(xf(T0, S0.at), xf(F0, shoulder(s))), up0));
  const axL = qrot(qinv(T0.q), norm(cross(reachD, up0)));
  const at = (t) => {
    const F = tool(t).F;
    return { p: xf(F, S0.at), axis: qrot(F.q, axL), up: qrot(F.q, S0.dir) };
  };
  if (SOLVES)
    return {
      contact: {
        hand: s,
        t0: -9,
        t1: 99,
        hold: 'push',
        on: 'pgt',
        p: (t) => at(t).p,
        axis: (t) => at(t).axis,
        out: (t) => at(t).up,
        rollSpan: 60,
        pole: [sgn(s) * 0.8, -0.6, 0.2],
      },
      pole: undefined,
    };
  return fitHold(s, -9, 99, at, TB, { hold: 'strap', on: 'pgt' });
}

/*                                                                                          */
function strain(s, centre, axis, hq) {
  if (GRIPM?.solveHold) {
    const T = { q: [0, 0, 0, 1], p: [0, 0, 0], t: 0 };
    return GRIPM.solveHold(
      { p: centre, axis, thumb: 1, up: qrot(hq, [0, 0, 1]) },
      s,
      [T, { ...T, t: 0.1 }, { ...T, t: 0.2 }],
      10,
      { kind: 'fixed' },
    ).cost;
  }
  const sh = shoulder(s),
    sg = sgn(s),
    k = ik2(sh, wristFor(centre, hq), DIM.upper, DIM.fore, [sg, -0.6, -0.3], 0.12);
  return Math.acos(clamp(-dot(norm(sub(k.end, k.mid)), qrot(hq, [0, 1, 0])), -1, 1)) * 10 + 500 * k.over;
}

/*                                                                             */
async function mountedByAstro(ctx, body) {
  if (body?.gear || body?.tool || body?.mounted || body?.w?.tool) return true;
  const src = String(ctx?.mods?.astro?.build || '');
  if (/mountOnAstro|holdTool/.test(src)) return true;
  try {
    const u = new URL('../index.js', import.meta.url);
    const fs = globalThis.process?.getBuiltinModule?.('fs');
    const text =
      u.protocol === 'file:' ? (fs ? await fs.promises.readFile(u, 'utf8') : '') : await (await fetch(u)).text();
    return /mountOnAstro|holdTool/.test(text);
  } catch {
    return false;
  }
}

export function worker(G, E = 1, cfg = {}) {
  E = cfg.energy ?? E;
  const shot = cfg.shot || G.shot || 'wide',
    END = Math.max(5, G.duration || G.L.shots?.[shot] || 5);
  //
  const o = cfg.shift ?? (shot === 'wide' ? 1.8 : 0.8),
    w = {
      ...(shot === 'wide' ? { footYaw: -26, pose: [0.713, 0.05, 0.38, -0.1], knee: 0.6 } : {}),
      ...(cfg.work || {}),
    },
    kk = pace(E, 1, 0.67);
  const site = siteOf(G, cfg),
    SL = slot(G);
  //
  const onUnit =
    !cfg.bolts && cfg.unit !== false && !!(SOFT || G.mods?.soft) && (G.ctx?.live ? G.ctx.live('soft') : true);
  const HS = w.hand ?? (onUnit && GEAR?.aimTool && GEAR?.toolContact && SOLVES ? 0 : 1),
    OS = 1 - HS,
    hs = sgn(HS);
  let b0, b1;
  if (onUnit) {
    b1 = { tip: xf(SL, DRIVE_BOLT), up: SL.out };
    //
    b0 = { tip: xf(SL, w.first || [-0.06, 0.26, -0.12]), up: SL.out };
  } else {
    b0 = site.bolts[0];
    b1 = site.bolts[Math.min(site.bolts.length - 1, w.second ?? 1)];
  }
  const mid = mix(b0.tip, b1.tip, 0.5);
  const footYaw = w.footYaw ?? (onUnit ? -17 : Math.round(plateYawTo(G, mid) * 10) / 10);
  const S = plate(G, footYaw);
  const ang = (p) => {
    const d = norm(reject(sub(p, S.base), S.hull));
    return Math.atan2(dot(cross(S.flat, d), S.hull), dot(S.flat, d));
  };
  const y0 = clamp(ang(mid) * 0.8 + (w.yaw ?? (onUnit ? 0.29 * hs : 0.12)), -0.5, 0.5),
    y1 = clamp(y0 + clamp((ang(b1.tip) - ang(b0.tip)) * 1.2, -0.15, 0.15), -0.55, 0.55);
  //
  const base = w.pose || (onUnit ? [0.713, -0.05, 0.38, 0.06] : [0.72, -0.05, 0.6, 0]);
  const P = (yaw, dl = 0, dp = 0, ds = 0, dr = 0) =>
    braced(S, { leg: base[0], lean: base[1] + dl, pitch: base[2] + dp, side: (base[3] || 0) + ds, yaw, roll: dr });
  const far = onUnit ? w.far || [0.02, 0.034] : [0, 0];
  const F0 = ((b) => fromCom(b.q, b.c))(P(y0, ...far)),
    F1 = ((b) => fromCom(b.q, b.c))(P(y1));
  //
  const want = w.grip || [hs * 0.14, 0.3, 0.46];
  const ext =
    cfg.ext ??
    (onUnit ? (w.ext ?? 0.08) : clamp(Math.round((dist(xf(F0, want), b0.tip) - 0.26) * 100) / 100, 0.05, 0.7));
  const reach = dist(xf(F0, shoulder(HS)), b0.tip);
  const inl = w.inline ?? (onUnit ? 0.42 : 0.85);
  const station = (b, F) => {
    const inv = xinv(F),
      d = norm(mix(mul(b.up, -1), norm(sub(b.tip, xf(F, want))), inl));
    const ref = norm(reject(qrot(F.q, [0, 1, 0]), d));
    let best = null;
    for (let a = -180; a < 180; a += 15) {
      const up = turn(ref, d, a * D2R),
        h = aim(b.tip, d, up, ext, HS);
      let c = strain(HS, xf(inv, h.centre), qrot(inv.q, h.axis), qmul(inv.q, h.q)) + 2 * (a / 90) ** 2;
      //
      const sp = xf(inv, xf(h.F, steadyAt().at)),
        sn = qrot(inv.q, up),
        toL = sub(shoulder(OS), sp);
      if (!onUnit) c += 12 * (1 - dot(sn, norm(toL))) + 200 * Math.max(0, len(toL) - 0.56) ** 2 * 10;
      else
        c +=
          2000 * Math.max(0, dist(xf(inv, h.centre), shoulder(HS)) - 0.56) ** 2 +
          2000 * Math.max(0, 0.36 - dist(xf(inv, h.centre), shoulder(HS))) ** 2;
      if (!best || c < best.c) best = { c, up };
    }
    return { tip: b.tip, d, up: best.up, c: best.c };
  };
  const st = [station(b0, F0), station(b1, F1)];
  if (onUnit) {
    //
    const up = norm(reject(st[1].up, st[0].d));
    st[0].up = up;
  }
  //
  //
  const go =
    shot === 'work'
      ? (t) => {
          const u = clamp((t + 1) / (END + 2.5));
          return pace(E, 1.3, 1.7) * (0.6 * u + 0.4 * u * u * (3 - 2 * u));
        }
      : (t) => glide(o - 0.4, END + 0.5, t);
  const kb = (t) => {
    const u = go(t) * kk,
      sw = shot === 'work' ? (clamp(t / END, 0, 1.1) - 0.5) * pace(E, 1, 0.9) : 0;
    return [
      y1 - 0.16 * (kk - u) + 0.04 * u,
      -0.06 * (kk - u) + 0.02 * u,
      -0.12 * (kk - u) + 0.03 * u + 0.008 * wander(t, 2),
      0.16 * sw,
      -0.1 * sw,
    ];
  };
  const tr = keyed((t) => P(...kb(t)), -0.5, END + 0.3),
    TB = frameOf(tr);
  const t0D = o + 0.6,
    t1D = END - 0.6;
  const tool = (t) => {
    const wind = glide(t0D, t1D + (shot === 'work' ? 2.4 : 0.6), t) * (shot === 'work' ? 0.2 : 0.16) * kk,
      d = st[1].d,
      up = turn(st[1].up, d, wind - 0.06 * kk);
    return aim(st[1].tip, d, up, ext, HS);
  };
  const fR = lockTool(tool, ext, TB, HS);
  fR.contact.drive = [[t0D, t1D]];
  //
  const shL = xf(F0, shoulder(OS)),
    [g0, g1] = site.brace.g,
    gd = sub(g1, g0);
  const onBar = mad(g0, gd, clamp(dot(sub(shL, g0), gd) / (dot(gd, gd) || 1)));
  const useBar = cfg.brace === 'rail' || (!onUnit && cfg.brace !== 'tool' && dist(onBar, shL) < 0.62);
  const hd = TOP_HANDLES[OS],
    onHandle = onUnit && cfg.brace !== 'tool' && cfg.brace !== 'rail';
  const fL = onHandle
    ? fitHold(OS, -9, 99, () => ({ p: xf(SL, hd.point), axis: SL.fwd, out: SL.out }), TB, {
        hold: 'strap',
        on: 'cargo',
        still: true,
        solve: { room: 1 },
      })
    : useBar
      ? fitHold(OS, -9, 99, () => ({ p: onBar, axis: site.brace.axis, out: site.brace.up }), TB, {
          hold: 'rail',
          on: 'bay',
          still: true,
        })
      : steady(tool, TB, F0, OS);
  const contacts = [{ hand: 2, t0: -9, t1: 99, p: S.base }, fR.contact, fL.contact];
  const boots0 = plateBoots(S, w.splay ?? 0.25);
  //
  const kt = w.knee ?? 0,
    feet = kt
      ? (s, t) => {
          const f = boots0(s, t);
          return { ...f, pole: norm(add(f.pole, mul(S.X, kt))) };
        }
      : boots0;
  const B = perform(tr, {
    contacts,
    energy: 0.5,
    feet,
    pelvis: (t) => P(...kb(t)).pel,
    free: (s, t) => ({
      wrist: [sgn(s) * 0.3, 0.3, 0.42],
      dir: [0, 0, 1],
      back: [sgn(s), 0.4, 0],
      grip: 0.3,
      pole: s === HS ? fR.pole : fL.pole,
    }),
  });
  publish(B);
  const seat = seatOf(HS),
    side = HS ? 'R' : 'L';
  const pose = (t) => {
    const H = xmul(handAt(B, HS, t), seat);
    return mat(H.q, H.p);
  };
  B.tool = pose;
  {
    const sw = swingTool({
      shot,
      sample: B.sample,
      side: HS,
      tool: (t) => tool(t).F,
      ext,
      contact: fR.contact,
      on: onUnit && E >= 0.99 && !cfg.work,
    });
    if (sw) B.sample = sw.sample;
  }
  B.bolts = st.map((s) => s.tip);
  B.gear = { tool: side, toolOpts: { ext }, workstation: 'folded' };
  B.footYaw = footYaw;
  B.info = {
    ext,
    reach,
    brace: onHandle ? 'handle' : useBar ? 'rail' : 'tool',
    barGap: dist(onHandle ? xf(SL, hd.point) : onBar, shL),
    strain: st.map((s) => s.c),
    offBolt: Math.acos(clamp(-dot(st[0].d, b0.up), -1, 1)) / D2R,
  };
  B.props = [
    async (ctx, crew) => {
      if (cfg.tool === false) return null;
      const g = ctx?.built?.gear || G.built?.gear || ctx?.mods?.gear || G.mods?.gear || GEAR;
      if (!g) return null;
      if (g.holdTool && crew?.B) {
        if (cfg.tool !== true && (await mountedByAstro(ctx, crew.B))) return null;
        return g.holdTool(crew.B, side, { id: 'crew2.pgt', lod: 1, ext });
      }
      const part =
        g.gearPart?.('pgt', { lod: 1, pgt: { ext, round: true } }) ||
        g.parts?.pgt ||
        g.loadGear?.({ lod: 1, only: ['pgt'] })?.parts?.pgt;
      return part?.local ? { id: 'crew2.pgt', model: part.local, pose } : null;
    },
  ];
  B.softContacts = [{ tether: 'B' }];
  wideArmB(B, shot, cfg, onHandle && HS === 0 && E >= 0.99);
  if (onUnit)
    B.softContacts.push({
      bag: 'cargo',
      type: 'cargo',
      kind: 'stow',
      at: Array.from(mat(SL.q, SL.p)),
      t0: 0,
      keepFrame: true,
      spec: unitSpec(),
    });
  B.events = [{ t: t0D, dur: t1D - t0D, who: 'B', what: 'drives a bolt, easing in over the work' }];
  return B;
}
