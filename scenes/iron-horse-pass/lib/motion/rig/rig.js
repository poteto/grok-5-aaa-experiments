import { sampleGear } from './gear.js';
import { rigLayout, defaultConsist, gearPart, beatPhase, ANCHOR_ALIAS, legacyOrder } from './layout.js';
import { makeTrack, trackSource } from './track.js';
import { id34, mul34, xfP, xfV, toLocal, setZY, setAbout, setFrame, toPose } from './xf.js';
import { mechBone } from './mech.js';
import { sampleRun, bakeSecondary, NCH, CH } from './secondary.js';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const runs = new WeakMap();
export const RIG_STRIDE = 32;
function makeSource(ctx, opts, lay0) {
  const ph = opts.physics ?? ctx.physics ?? null,
    core = ph?.core?.trainAt ? ph.core : null,
    tr = ctx.train,
    L = ctx.layout || {};
  const desc = ph?.desc?.train,
    list = desc?.vehicles || tr?.vehicles || lay0?.vehicles.map((l) => l.v) || defaultConsist().vehicles;
  const nv = list.length,
    t1 = core?.meta?.duration ?? ph?.desc?.duration ?? L.DURATION ?? 35;
  const pre = desc?.preroll ?? tr?.preroll ?? 8;
  const nominal = [0];
  for (let i = 1; i < nv; i++) nominal.push(nominal[i - 1] - list[i - 1].length - (list[i].coupling?.gap || 0));
  const tMin = -pre,
    get = core ? (t) => core.trainAt(clamp(t, tMin, t1)) : (t) => tr.state(t);
  const R =
    desc?.vehicles?.[0]?.axles?.find((a) => a.driven)?.radius ??
    lay0?.vehicles[0]?.v.driverRadius ??
    (L.DRIVER_DIAMETER ? L.DRIVER_DIAMETER / 2 : 0.75);
  const phase = lay0 ? beatPhase(lay0) : 0;
  const useBeats = !!core && get(0).beats !== undefined && (opts.matchBeats ?? true);
  const rad = lay0?.vehicles[0]?.v.driverRadius ?? R;
  const angle = (q) => (useBeats ? q.beats * (Math.PI / 2) + phase : (q.wheelDistance ?? q.s) / rad);
  const lead = (t) => {
    const q = get(t);
    return {
      s: q.s,
      v: q.speed ?? 0,
      a: q.accel ?? 0,
      e: q.effort ?? 0.8,
      slip: Math.max(0, q.slip ?? 0),
      th: angle(q),
      te: q.tractiveEffort ?? q.effort ?? 0.8,
      dem: q.demand ?? q.effort ?? 0.8,
      sand: q.sand ?? 0,
      run: q.wheelDistance ?? q.s,
      raw: q,
    };
  };
  const events = [];
  if (core?.events) {
    const K = core.meta.eventKinds || [];
    for (let i = 0; i + 7 < core.events.length; i += 8) {
      const k = K[core.events[i + 1]];
      if (k === 'slip' || k === 'grip') events.push({ t: core.events[i], kind: k });
    }
  }
  const deck = core?.meta?.deck,
    d0 = deck?.count ? deck.s0 : 1e9,
    d1 = deck?.count ? deck.s0 + deck.ds * deck.count : -1e9;
  const sup = lay0
    ? lay0.vehicles.map((l) => l.v.supports)
    : list.map((v) => v.supports || [v.length * 0.14, v.length * 0.86]);
  const useDeck = opts.followDeck ?? true;
  function bodies(t, o, C) {
    if (!core?.evaluate || !core.out?.vehicles?.length) {
      for (let i = 0; i < nv; i++) o[i * C] = nominal[i];
      return;
    }
    const V = core.evaluate(t, 2).vehicles,
      s0 = get(t).s;
    for (let i = 0; i < nv; i++) {
      const b = i * 8,
        c = i * C,
        s = V[b];
      const sp = sup[i] || [2, 10];
      const inD = useDeck && s > d0 - 2 && s - sp[1] < d1 + 2;
      const A = inD ? core.deckAt(s - sp[0], t) : null,
        B = inD ? core.deckAt(s - sp[1], t) : null;
      const f = A ? A.dy : 0,
        r = B ? B.dy : 0;
      o[c] = i ? s - s0 : 0;
      o[c + 1] = V[b + 7];
      o[c + 2] = f;
      o[c + 3] = r;
      o[c + 4] = A ? (A.lateral + B.lateral) / 2 : 0;
      o[c + 5] = V[b + 2] - (f + r) / 2;
      o[c + 6] = V[b + 3] - o[c + 4];
      o[c + 7] = V[b + 5] - (f - r) / Math.max(1, sp[1] - sp[0]);
      o[c + 8] = V[b + 4];
      o[c + 9] = V[b + 6];
    }
  }
  const before = typeof ph?.t === 'number' && ph.t >= 0 ? ph.t : null;
  const restore = () => {
    if (!core) return;
    if (before !== null) core.evaluate(before);
    else {
      core.evaluate(0);
      if ('t' in ph) ph.t = NaN;
    }
  };
  return {
    core,
    ph,
    list,
    nv,
    t0: -Math.min(pre, 10),
    t1,
    lead,
    angle,
    events,
    bodies,
    restore,
    key: ph || tr,
    railLength: ph?.desc?.track?.railLength,
    bents: ph?.desc?.trestle?.bents?.map((b) => b.s),
    trestle: L.TRESTLE ? [L.TRESTLE.sStart, L.TRESTLE.sEnd] : null,
  };
}
export function createRig(ctx, spec, opts = {}) {
  const tStart = performance.now();
  const ph = opts.physics ?? ctx.physics ?? null;
  const plist = ctx.train?.vehicles?.length ? ctx.train.vehicles : ph?.desc?.train?.vehicles;
  let lay;
  if (spec?.isLayout) lay = spec;
  else {
    let S = !spec ? defaultConsist(plist?.map((v, i) => ({ ...v }))) : Array.isArray(spec) ? { vehicles: spec } : spec;
    if (plist && S.vehicles.length < plist.length)
      S = { ...S, vehicles: plist.map((v, i) => S.vehicles[i] || defaultConsist(plist).vehicles[i]) };
    S = {
      ...S,
      vehicles: S.vehicles.map((v, i) => ({
        length: plist?.[i]?.length,
        look: plist?.[i]?.look || plist?.[i]?.kind,
        height: plist?.[i]?.height,
        mass: plist?.[i]?.mass,
        ...strip(v),
        type: v.type ?? (i ? 'car' : 'loco'),
      })),
    };
    lay = rigLayout(S);
  }
  const src = makeSource(ctx, opts, lay),
    nv = Math.min(src.nv, lay.vehicles.length);
  const L = ctx.layout || {};
  const key = JSON.stringify([
    lay.vehicles.map((l) => l.v.supports),
    lay.vehicles[0].v.driverRadius,
    beatPhase(lay),
    opts.followDeck,
  ]);
  let rc = src.key && runs.get(src.key);
  if (!rc || rc.key !== key) {
    rc = { key, run: sampleRun(src) };
    rc.run.railLength = src.railLength;
    rc.run.trestle = src.trestle;
    if (src.key) runs.set(src.key, rc);
  }
  const run = rc.run;
  let total = 0;
  for (const l of lay.vehicles) total += l.v.length;
  const track = makeTrack(
    trackSource(src.core, L, opts.cant ?? true),
    run.lead.s[0] - total - 30,
    run.lead.s[run.n - 1] + 30,
    1,
  );
  const tune = { ...(opts.tune || {}) };
  const par = (k, d) => (ctx.param ? ctx.param(k, d) : d);
  tune.gain = par('motion', opts.gain ?? tune.gain ?? 1);
  if (!par('ride', 1)) tune.ride = 0;
  let sec = bakeSecondary(run, lay, track, tune);
  const nb = lay.count,
    order = opts.order === 'legacy' ? legacyOrder(lay).order : opts.order;
  const mk = () => ({
    t: NaN,
    W: new Float64Array(nb * 12),
    C: new Float64Array(nv * 12),
    B: new Float64Array(nv * 12),
    s: new Float64Array(nv),
    ch: new Float64Array(nv * NCH),
    spin: new Float64Array(nb),
    q: null,
  });
  const now = mk(),
    prev = mk(),
    aux = mk();
  const T1 = new Float64Array(10),
    T2 = new Float64Array(10),
    M = id34(),
    M2 = id34(),
    M3 = id34(),
    M4 = id34(),
    g4 = [0, 0, 0, 0],
    pa = [0, 0, 0],
    pb = [0, 0, 0],
    st = [{}, {}];
  function frames(F, t) {
    const q = (F.q = src.lead(t));
    const x = clamp((t - sec.t0) * sec.hz, 0, sec.n - 1.001),
      k = Math.floor(x),
      u = x - k;
    F.k = k;
    F.u = u;
    F.t = t;
    for (let i = 0; i < nv; i++) {
      const V = lay.vehicles[i].v,
        c = i * NCH,
        a = (k * sec.nv + i) * NCH,
        b = a + sec.nv * NCH,
        ch = F.ch;
      for (let j = 0; j < NCH; j++) ch[c + j] = sec.data[a + j] + (sec.data[b + j] - sec.data[a + j]) * u;
      const s = (F.s[i] = q.s + ch[c]);
      const [sf, sr] = V.supports;
      track.at(s - sf, T1);
      track.at(s - sr, T2);
      const rf = [T1[6] + T2[6], T1[7] + T2[7], T1[8] + T2[8]];
      const fx = T1[0] - T2[0],
        fy = T1[1] - T2[1] + ch[c + 2] - ch[c + 3],
        fz = T1[2] - T2[2];
      const o = i * 12,
        C = F.C;
      setFrame(C, o, fx, fy, fz, rf[1] * fz - rf[2] * fy, rf[2] * fx - rf[0] * fz, rf[0] * fy - rf[1] * fx, 0, 0, 0);
      const mid = (sf + sr) / 2;
      for (let j = 0; j < 3; j++)
        C[o + 9 + j] =
          (T1[j] + T2[j] + (j === 1 ? ch[c + 2] + ch[c + 3] : 0)) / 2 + C[o + j] * mid + C[o + 6 + j] * ch[c + 4];
      for (let j = 0; j < 3; j++) C[o + 9 + j] += C[o + j] * ch[c + 5];
      let yaw = ch[c + 10],
        sway = ch[c + 7];
      if (V.type === 'loco') {
        const k = 0.6;
        setAbout(M, 0, -mid, 0, 0, yaw * k, 0, 0, 0, 0, sway * k);
        mul34(C, o, M, 0, M2, 0);
        for (let j = 0; j < 12; j++) C[o + j] = M2[j];
        yaw *= 1 - k;
        sway *= 1 - k;
      }
      setAbout(M, 0, -mid, V.springHeight, 0, yaw, ch[c + 9], ch[c + 8], 0, ch[c + 6], sway);
      mul34(C, o, M, 0, F.B, o);
    }
  }
  const put = (F, bone, A, ao) => {
    const o = bone.index * 12;
    if (bone.bind) {
      mul34(A, ao, M, 0, M3, 0);
      mul34(M3, 0, bone.bind, 0, F.W, o);
    } else mul34(A, ao, M, 0, F.W, o);
  };
  const putW = (F, bone) => {
    const o = bone.index * 12;
    if (bone.bind) mul34(M2, 0, bone.bind, 0, F.W, o);
    else F.W.set(M2, o);
  };
  function spinIn(F, b, A, ao, x, y, z, ang) {
    setZY(M, 0, -ang, 0, x, y, z);
    F.spin[b.index] = ang;
    put(F, b, A, ao);
  }
  function truckFrame(s, wb, deck, lat, out) {
    const h = wb / 2;
    track.at(s + h, T1);
    track.at(s - h, T2);
    const fx = T1[0] - T2[0],
      fy = T1[1] - T2[1],
      fz = T1[2] - T2[2];
    setFrame(out, 0, fx, fy, fz, T1[7] * fz - T1[8] * fy, T1[8] * fx - T1[6] * fz, T1[6] * fy - T1[7] * fx, 0, 0, 0);
    for (let j = 0; j < 3; j++) out[9 + j] = (T1[j] + T2[j]) / 2 + (j === 1 ? deck : 0) + out[6 + j] * lat;
  }
  function rodFrame(za, zao, zl) {
    let fx = pb[0] - pa[0],
      fy = pb[1] - pa[1],
      fz = pb[2] - pa[2];
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = za[zao + 6],
      ry = za[zao + 7],
      rz = za[zao + 8];
    const d = rx * fx + ry * fy + rz * fz;
    rx -= d * fx;
    ry -= d * fy;
    rz -= d * fz;
    const m = Math.hypot(rx, ry, rz) || 1;
    rx /= m;
    ry /= m;
    rz /= m;
    M2[0] = fx;
    M2[1] = fy;
    M2[2] = fz;
    M2[3] = ry * fz - rz * fy;
    M2[4] = rz * fx - rx * fz;
    M2[5] = rx * fy - ry * fx;
    M2[6] = rx;
    M2[7] = ry;
    M2[8] = rz;
    M2[9] = pa[0] - rx * zl;
    M2[10] = pa[1] - ry * zl;
    M2[11] = pa[2] - rz * zl;
  }
  const truckM = lay.vehicles.map((l) => l.bones.map((b) => (b.kind === 'truck' ? id34() : null)));
  const pin = (F, i, stn, out) => xfP(F.B, i * 12, -stn, lay.vehicles[i].v.couplerY, 0, out);
  function solve(F, t) {
    if (F.t === t && F.full) return F;
    frames(F, t);
    F.full = true;
    const q = F.q;
    for (let i = 0; i < nv; i++) {
      const Lv = lay.vehicles[i],
        V = Lv.v,
        bones = Lv.bones,
        o = i * 12,
        c = i * NCH,
        s = F.s[i],
        ch = F.ch;
      for (let j = 0; j < 12; j++) {
        F.W[bones[0].index * 12 + j] = F.B[o + j];
        F.W[bones[1].index * 12 + j] = F.C[o + j];
      }
      const pm = V.planesIn === 'transform' ? 1 : 0,
        [sf, sr] = V.supports;
      const deck = (stn) => ch[c + 2] + (ch[c + 3] - ch[c + 2]) * clamp((stn - sf) / Math.max(1, sr - sf), -0.6, 1.6);
      const live = Lv.gs && Lv.gs.G.closed && Lv.gs.G.live;
      if (Lv.gs)
        for (let sd = 0; sd < 2; sd++) {
          const th = q.th - sd * V.quarter;
          if (live) {
            const z = (sd ? -1 : 1) * V.planes.main;
            xfP(F.C, o, -V.mainStation, V.driverRadius, z, pa);
            toLocal(F.B, o, pa[0], pa[1], pa[2], pb);
            Lv.gs.G.live(Lv.gs.tab, th, pb[0] + V.mainStation, pb[1] - V.driverRadius, st[sd]);
            continue;
          }
          const S = sampleGear(Lv.gs.tab, th, st[sd]);
          S.C[0] = V.crank * Math.cos(th);
          S.C[1] = -V.crank * Math.sin(th);
        }
      for (let n = 2; n < bones.length; n++) {
        const b = bones[n];
        switch (b.kind) {
          case 'wheel':
            if (b.driven) spinIn(F, b, F.C, o, -b.station, b.radius, 0, q.th);
            else spinIn(F, b, truckM[i][b.truck], 0, b.offset || 0, b.radius, 0, s / b.radius + i * 1.7);
            break;
          case 'truck': {
            const T = truckM[i][b.local];
            if (b.radial) {
              xfP(F.C, o, -b.pivot, 0, 0, pa);
              track.at(s - b.station, T1);
              toLocal(
                F.C,
                o,
                T1[0] + F.C[o + 6] * ch[c + 4],
                T1[1] + deck(b.station),
                T1[2] + F.C[o + 8] * ch[c + 4],
                pb,
              );
              const fwd = b.pivot > b.station ? 1 : -1;
              const yaw = clamp(Math.atan2(-pb[2] * fwd, (pb[0] + b.pivot) * fwd), -0.2, 0.2);
              setZY(
                M,
                0,
                0,
                yaw,
                -b.pivot + Math.cos(yaw) * fwd * b.arm,
                clamp(pb[1], -0.05, 0.05),
                -Math.sin(yaw) * fwd * b.arm,
              );
              mul34(F.C, o, M, 0, T, 0);
              setZY(M, 0, 0, 0, b.station - b.origin, 0, 0);
              put(F, b, T, 0);
            } else {
              truckFrame(s - b.station, b.wheelbase, deck(b.station), ch[c + 4], T);
              setZY(M, 0, 0, 0, 0, 0, 0);
              put(F, b, T, 0);
            }
            break;
          }
          case 'cpl': {
            const sd = b.side === 'L' ? 1 : 0,
              th = q.th - sd * V.quarter;
            setZY(
              M,
              0,
              0,
              0,
              -b.station + V.crank * Math.cos(th),
              V.driverRadius - V.crank * Math.sin(th),
              pm * (sd ? -b.z : b.z),
            );
            put(F, b, F.C, o);
            break;
          }
          case 'rod': {
            const sd = b.side === 'L' ? 1 : 0,
              S = st[sd],
              z = sd ? -b.z : b.z;
            if (b.frame === 'bridge' && live) {
              const e1 = b.part === 'main' ? S.X : S.F,
                ox = -V.mainStation,
                oy = V.driverRadius;
              const th = q.th - sd * V.quarter,
                e0 = b.part === 'main' ? Lv.gs.G.C(th) : Lv.gs.G.E(th);
              xfP(F.C, o, ox + e0[0], oy + e0[1], z, pa);
              xfP(F.B, o, ox + e1[0], oy + e1[1], z, pb);
              rodFrame(F.B, o, pm ? 0 : z);
              putW(F, b);
            } else if (b.frame === 'bridge') {
              const e0 = b.part === 'main' ? S.C : S.E,
                e1 = b.part === 'main' ? S.X : S.F,
                ox = -V.mainStation,
                oy = V.driverRadius;
              xfP(F.C, o, ox + e0[0], oy + e0[1], z, pa);
              xfP(F.B, o, ox + e1[0], oy + e1[1], z, pb);
              const l = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) || 1,
                h = (l - b.length) / (2 * l);
              for (let j = 0; j < 3; j++) pa[j] += (pb[j] - pa[j]) * h;
              rodFrame(F.B, o, pm ? 0 : z);
              putW(F, b);
            } else {
              gearPart(V, Lv.gs, S, b.part, g4);
              setZY(M, 0, g4[2], 0, g4[0], g4[1], pm * z);
              put(F, b, F.B, o);
            }
            break;
          }
          case 'coupler': {
            const j = i - b.dir;
            let yaw = 0,
              pit = 0,
              ext = 0;
            const other = j >= 0 && j < nv ? lay.vehicles[j].v : null;
            if (other) {
              const os = b.dir > 0 ? (other.couplerR ?? other.length - 0.5) : (other.couplerF ?? 0.5);
              pin(F, j, os, pa);
              toLocal(F.B, o, pa[0], pa[1], pa[2], pb);
              const dx = (pb[0] + b.station) * b.dir,
                dy = pb[1] - V.couplerY,
                dz = pb[2] * b.dir,
                h = Math.hypot(dx, dz) || 1;
              yaw = clamp(Math.atan2(-dz, dx), -0.26, 0.26);
              pit = clamp(Math.atan2(dy, h), -0.06, 0.06);
              ext = clamp((Math.hypot(h, dy) - nomGap[b.dir > 0 ? i : j]) / 2, -0.08, 0.08);
            }
            const flip = b.dir < 0 && V.rearCouplerYaw !== false;
            const cy = Math.cos(yaw),
              sy = Math.sin(yaw),
              cp = Math.cos(pit),
              sp = Math.sin(pit);
            const dx = b.dir * cy * cp,
              dy = sp,
              dz = -b.dir * sy * cp;
            const px = -b.station + dx * ext,
              py = V.couplerY + dy * ext,
              pz = dz * ext;
            if (b.dir > 0 || flip) setAbout(M, 0, 0, 0, 0, yaw + (flip ? Math.PI : 0), pit, 0, px, py, pz);
            else setAbout(M, 0, 0, 0, 0, yaw, -pit, 0, px, py, pz);
            put(F, b, F.B, o);
            break;
          }
          case 'extra':
            extraBone(F, b, o);
            break;
        }
      }
    }
    return F;
  }
  function extraBone(F, b, o) {
    const a = F.k * sec.nex + b.slot,
      d = a + sec.nex,
      u = F.u;
    const A = sec.extra[a] + (sec.extra[d] - sec.extra[a]) * u,
      Bv = sec.extra[a + 1] + (sec.extra[d + 1] - sec.extra[a + 1]) * u;
    if (b.type === 'mech') {
      mechBone(F, b, A, Bv, st, sec, b.of ? (b.upper ||= lay.bone(b.vehicle, b.of)) : null);
      return;
    }
    const [x, y, z] = b.pivot,
      P = b.frame === 'chassis' ? F.C : F.B;
    switch (b.type) {
      case 'swing': {
        const ax = b.axis;
        setAbout(M, 0, x, y, z, 0, ax === 'x' ? 0 : A, ax === 'z' ? 0 : -Bv, 0, 0, 0);
        break;
      }
      case 'load':
        setAbout(M, 0, x, y, z, 0, 0, Bv, A, 0, Bv * 0.5);
        break;
      case 'rattle': {
        const ax = b.axis || 'y';
        setAbout(
          M,
          0,
          x,
          y,
          z,
          0,
          ax === 'rz' ? A * 4 : 0,
          ax === 'rx' ? A * 4 : 0,
          ax === 'x' ? A : 0,
          ax === 'y' ? A : 0,
          ax === 'z' ? A : 0,
        );
        break;
      }
      case 'spin': {
        const ax = b.axis || 'z',
          r = (b.rate ?? 1) * (b.drive === 'time' ? F.t : F.s[b.vehicle]);
        setAbout(M, 0, x, y, z, ax === 'y' ? r : 0, ax === 'z' ? -r : 0, ax === 'x' ? r : 0, 0, 0, 0);
        break;
      }
      case 'span': {
        setAbout(M, 0, x, y, z, 0, 0, 0, 0, -Math.abs(A + Bv) * 0.03, Bv * 0.1);
        break;
      }
      default:
        setAbout(M, 0, x, y, z, 0, 0, 0, 0, 0, 0);
    }
    mul34(P, o, M, 0, M4, 0);
    if (b.bind) mul34(M4, 0, b.place, 0, F.W, b.index * 12);
    else mul34(M4, 0, b.rest, 0, F.W, b.index * 12);
  }
  const nomGap = [0];
  for (let i = 1; i < nv; i++) {
    const A = lay.vehicles[i - 1].v,
      B = lay.vehicles[i].v,
      gap = src.list[i]?.coupling?.gap || 0;
    nomGap.push(
      B.couplerGap ?? src.list[i - 1].length - (A.couplerR ?? src.list[i - 1].length - 0.5) + (B.couplerF ?? 0.5) + gap,
    );
  }
  const find = (name) =>
    typeof name !== 'string'
      ? name
      : lay.anchors.find((x) => x.name === name) || lay.anchors.find((x) => x.name === ANCHOR_ALIAS[name]) || null;
  function anchorMat(F, a) {
    if (a.frame === 'body') return [F.B, a.vehicle * 12];
    if (a.frame === 'chassis') return [F.C, a.vehicle * 12];
    const bi = lay.index(a.vehicle, a.frame);
    return bi < 0 ? [F.B, a.vehicle * 12] : [F.W, bi * 12];
  }
  function query(t, full) {
    const F = t === now.t ? now : t === prev.t ? prev : aux;
    if (full) return solve(F, t);
    if (F.t !== t) {
      frames(F, t);
      F.full = false;
    }
    return F;
  }
  const rig = {
    layout: lay,
    bones: lay.bones,
    count: nb,
    gear: lay.gear,
    index: lay.index,
    bone: lay.bone,
    episodes: sec.eps,
    tune: sec.tune,
    secondary: sec,
    track,
    matrices: new Float32Array(nb * 12),
    prevMatrices: new Float32Array(nb * 12),
    spin: new Float64Array(nb),
    spinDelta: new Float32Array(nb),
    t: NaN,
    prevT: NaN,
    state: null,
    gpu: null,
    table: new Float32Array((order?.length ?? nb) * RIG_STRIDE),
    update(t, fr) {
      let pt = typeof fr === 'number' ? fr : fr ? (fr.prevT ?? t - (fr.dt || 0)) : t;
      if (opts.resetDt && fr?.reset && pt === t) pt = t - opts.resetDt;
      if (t === rig.t && pt === rig.prevT) return rig;
      const N = solve(now, t),
        P = pt === t ? N : solve(prev, pt);
      rig.matrices.set(N.W);
      rig.prevMatrices.set(P.W);
      rig.spin.set(N.spin);
      const tb = rig.table;
      for (let b = 0; b < nb; b++) rig.spinDelta[b] = N.spin[b] - P.spin[b];
      const ns = order ? order.length : nb;
      for (let k = 0; k < ns; k++) {
        const b = order ? Math.max(0, order[k]) : k,
          m = b * 12,
          w = k * RIG_STRIDE,
          bone = lay.bones[b],
          d = rig.spinDelta[b];
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 4; c++) {
            tb[w + r * 4 + c] = N.W[m + c * 3 + r];
            tb[w + 12 + r * 4 + c] = P.W[m + c * 3 + r];
          }
        if (bone.kind === 'wheel') {
          tb[w + 24] = N.W[m + 6];
          tb[w + 25] = N.W[m + 7];
          tb[w + 26] = N.W[m + 8];
          tb[w + 27] = -d;
          const cx = bone.bind ? -bone.station : 0,
            cyy = bone.bind ? bone.radius : 0;
          for (let r = 0; r < 3; r++) tb[w + 28 + r] = N.W[m + r] * cx + N.W[m + 3 + r] * cyy + N.W[m + 9 + r];
          tb[w + 31] = bone.radius;
        }
      }
      rig.t = t;
      rig.prevT = pt;
      rig.state = N.q.raw;
      if (rig.gpu) ctx.device.queue.writeBuffer(rig.gpu, 0, tb);
      return rig;
    },
    matricesAt(t, out = new Float32Array(nb * 12)) {
      out.set(query(t, true).W);
      return out;
    },
    gpuBuffer() {
      if (!rig.gpu) {
        rig.gpu = ctx.device.createBuffer({
          label: 'rig',
          size: rig.table.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        ctx.device.queue.writeBuffer(rig.gpu, 0, rig.table);
      }
      return rig.gpu;
    },
    binding(binding) {
      return {
        binding,
        layout: {
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' },
        },
        resource: { buffer: rig.gpuBuffer() },
      };
    },
    pose: (i, t) => toPose(query(t, false).B, i * 12),
    chassisPose: (i, t) => toPose(query(t, false).C, i * 12),
    apply: (i, t, p) => xfP(query(t, false).B, i * 12, p[0], p[1], p[2]),
    crank: (t) => src.lead(t).th,
    stationOf: (i, t) => query(t, false).s[Math.min(i, nv - 1)],
    anchors: lay.anchors,
    anchorNames: lay.anchors.map((a) => a.name),
    anchor(name, t, vehicle) {
      const a = vehicle === undefined ? find(name) : lay.vehicles[vehicle]?.anchors[name];
      if (!a || a.vehicle >= nv) return null;
      const full = a.frame !== 'body' && a.frame !== 'chassis',
        F = query(t, full),
        [A, ao] = anchorMat(F, a),
        v = F.q.v,
        c = a.vehicle * 12;
      return {
        name: a.name,
        kind: a.kind,
        vehicle: a.vehicle,
        side: a.side,
        end: a.end,
        radius: a.radius,
        phase: a.phase,
        contact: a.contact,
        pos: xfP(A, ao, a.position[0], a.position[1], a.position[2]),
        dir: xfV(A, ao, a.direction[0], a.direction[1], a.direction[2]),
        vel: [F.C[c] * v, F.C[c + 1] * v, F.C[c + 2] * v],
      };
    },
    secondaryAt(i, t) {
      const x = clamp((t - sec.t0) * sec.hz, 0, sec.n - 1.001),
        k = Math.floor(x),
        u = x - k,
        a = (k * sec.nv + Math.min(i, nv - 1)) * NCH,
        r = {};
      for (const n in CH) r[n] = sec.data[a + CH[n]] + (sec.data[a + sec.nv * NCH + CH[n]] - sec.data[a + CH[n]]) * u;
      return r;
    },
    wheels(t = rig.t) {
      const F = query(t, true),
        q = F.q,
        rate = ((q.raw.beatRate ?? (q.v + q.slip) / ((lay.vehicles[0].v.driverRadius * Math.PI) / 2)) * Math.PI) / 2;
      return lay.bones
        .filter((b) => b.kind === 'wheel' && b.vehicle < nv)
        .map((b) => {
          const m = b.index * 12,
            cx = b.bind ? -b.station : 0,
            cy = b.bind ? b.radius : 0;
          return {
            bone: b.index,
            vehicle: b.vehicle,
            driven: !!b.driven,
            radius: b.radius,
            angle: F.spin[b.index],
            omega: b.driven ? rate : q.v / b.radius,
            center: xfP(F.W, m, cx, cy, 0),
            axis: [F.W[m + 6], F.W[m + 7], F.W[m + 8]],
          };
        });
    },
    cylinders(t) {
      const Lv = lay.vehicles[0];
      if (!Lv.gs) return [];
      const th = src.lead(t).th,
        G = Lv.gs.G;
      return ['R', 'L'].map((side, sd) => {
        const a = th - sd * Lv.v.quarter,
          S = sampleGear(Lv.gs.tab, a, {});
        return { side, angle: a, piston: (S.X[0] - G.xmid) / (G.stroke / 2), valve: S.v, forward: Math.sin(a) < 0 };
      });
    },
    retune(t) {
      Object.assign(tune, t);
      sec = rig.secondary = bakeSecondary(run, lay, track, tune);
      rig.tune = sec.tune;
      now.t = prev.t = aux.t = rig.t = rig.prevT = NaN;
      return rig;
    },
    attach() {
      const tr = ctx.train;
      if (tr) {
        tr.rig = rig;
        rig.detach = () => {
          if (tr.rig === rig) delete tr.rig;
        };
      }
      return rig;
    },
    dispose() {
      rig.detach?.();
      rig.gpu?.destroy();
      rig.gpu = null;
    },
  };
  rig.nv = nv;
  rig.initMs = performance.now() - tStart;
  if (opts.attach ?? true) rig.attach();
  ctx.watch?.(
    'motion',
    tune.gain,
    (g) => {
      if (g !== tune.gain) rig.retune({ gain: g });
    },
    { min: 0, max: 4, step: 0.1 },
  );
  return rig;
}
function strip(o) {
  const r = {};
  for (const k in o) if (o[k] !== undefined) r[k] = o[k];
  return r;
}
