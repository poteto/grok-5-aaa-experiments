import { P, POSE_N, CAST, HERO, STANCE, DENTS, solveBones, xfP, xfD } from '../core.js';
import {
  TAU,
  clamp,
  mix,
  sat,
  smooth,
  smoother,
  fin,
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  dist,
  flat,
  rot,
  frame,
  local,
  v3,
  Spring,
  holds,
} from '../motion/util.js';
import { clip, carry, stroke, warp, layBeats, flyStrokes, pinBeats, wingLift, blur, G } from './c-flight.js';
import { keys, path, bell, hit } from './c-keys.js';
import { makePlant, simulate, makeWash } from './c-plant.js';
import { makeSurface, makeCrown, makeRoof, wingClear, hipOf, legLen } from './c-perch.js';

const FPS = 120,
  D2R = Math.PI / 180,
  UP = [0, 1, 0];
const bump = (a, b, t) => Math.sin(Math.PI * sat((t - a) / (b - a))) ** 2;

const hdir = (cam, h) => add(mul(cam.right, Math.cos(h)), mul(cam.front, Math.sin(h)));
function frameOf(cam, h, pitch, roll, upRef = UP) {
  const hd = hdir(cam, h),
    r0 = norm(cross(hd, UP));
  let f = add(mul(hd, Math.cos(pitch)), mul(UP, Math.sin(pitch))),
    u = cross(r0, f);
  if (roll) u = rot(u, f, roll);
  const ax = cross(UP, upRef),
    s = len(ax);
  if (s > 1e-6) {
    const an = Math.atan2(s, upRef[1]),
      kk = mul(ax, 1 / s);
    f = rot(f, kk, an);
    u = rot(u, kk, an);
  }
  return frame(f, u);
}
function beatAt(beats, t) {
  let k = 0;
  while (k < beats.length - 1 && t >= beats[k + 1].t0) k++;
  return {
    B: beats[k],
    N: beats[Math.min(k + 1, beats.length - 1)],
    k,
    u: clamp((t - beats[k].t0) / beats[k].T, 0, 0.9999),
  };
}

export function perform(act, plant, seed = 1) {
  act = { ...HERO, ...(act || {}) };
  plant = plant || { bones: [], perches: [] };
  const c = CAST[act.species] || CAST.swallowtail,
    r = rng(seed, 303);
  const duration = clamp(fin(act.t1 - act.t0, 4), 2.5, 8),
    dt = 1 / FPS,
    frames = Math.round(duration * FPS) + 1;
  const mass = c.mass,
    W = mass * G,
    S = 2 * c.R,
    wingArea = (4 * c.R * c.R) / 3.6;
  const bones = plant.bones || [],
    nb = bones.length;
  const perch = (plant.perches && plant.perches[0]) || {
    id: 'main',
    kind: 'flower',
    bone: -1,
    pos: [0, 0, 0],
    normal: UP,
    fwd: [1, 0, 0],
    radius: 0.03,
    nectar: [],
  };
  const surf = makeSurface(perch, nb),
    K = makeCrown(surf, c),
    legs = K.legs;
  const eye = v3(act.eye, HERO.eye),
    aim = v3(act.aim, surf.pos);
  const view = norm(sub(aim, eye), [0, 0, -1]),
    camR = norm(cross(view, UP), [1, 0, 0]),
    camU = cross(camR, view);
  const other = plant.perches && plant.perches[1] ? v3(plant.perches[1].pos, surf.pos) : null;
  const mir = other && dot(sub(other, surf.pos), camR) < -0.03 ? -1 : 1;
  const cam = { right: mul(flat(camR, UP, [1, 0, 0]), mir), front: flat(mul(view, -1), UP, [0, 0, 1]) };
  const camD = Math.max(dist(eye, aim), 0.2),
    halfW = fin(act.width, 1) / 2,
    halfH = (halfW * 9) / 16;
  const screen = (p) => {
    const q = sub(p, eye),
      z = Math.max(dot(q, view), 0.05);
    return [(dot(q, camR) * camD) / z, (dot(q, camU) * camD) / z];
  };
  const outside = (p) => {
    const [x, y] = screen(p);
    return Math.abs(x) > halfW + c.R * 0.5 || y > halfH + c.R * 0.5;
  };
  const TWIST = 4,
    PL = makePlant(plant, { bone: surf.bone, pos: surf.pos }, W, { twist: TWIST });
  const roof = makeRoof(plant, surf, c.R * 2.4);
  const k = duration / 4,
    snap = (t) => Math.round(t * k * FPS) / FPS;
  const tLand = snap(1.25),
    tHop = snap(2.16),
    tLand2 = snap(2.48),
    tLeave = snap(3.0);
  const fr = (t) => Math.round(t * FPS),
    fLand = fr(tLand),
    fHop = fr(tHop),
    fLand2 = fr(tLand2),
    fLeave = fr(tLeave);
  const win = Math.min(3, duration),
    w0 = clamp(tLeave + 0.5 * k - win, 0, duration - win),
    w1 = w0 + win;
  const hzF = c.hz * 1.06,
    TB = 1 / hzF;
  const hdAC = (h) => {
    const d = hdir(cam, h),
      a = dot(d, surf.f),
      b = dot(d, surf.r),
      l = Math.hypot(a, b) || 1;
    return [a / l, b / l];
  };
  const upRef = norm(lerp3(surf.N, UP, 0.7), UP),
    liftDir = norm(lerp3(surf.N, UP, 0.5));
  const stand = c.stand * 1.05,
    reachOf = [0, 1, 2, 3, 4, 5].map((i) => legLen(c, i));
  const off = Math.min(K.room * 0.32, 0.013);
  const stance = (x, z, h) => {
    const d = add(mul(cam.right, x), mul(cam.front, z)),
      sp = [K.top[0] + dot(d, surf.f), K.top[1] + dot(d, surf.r)],
      dir = hdAC(h);
    const base = surf.at(sp[0], sp[1], K.height(sp[0], sp[1]));
    let pos = mad(base, liftDir, stand);
    const F = frameOf(cam, h, 0.15, 0, upRef);
    const feet = [0, 1, 2, 3, 4, 5].map((i) => {
      const hip = local(pos, F, ...hipOf(c, i)),
        [ia, ic] = K.ideal(i, sp, dir);
      let best = K.foothold(i, sp, dir),
        bs = 1e9;
      for (const s of [1, 0.85, 0.7, 0.55, 0.4])
        for (const o of [0, 0.004, -0.004]) {
          const q = surf.raw(sp[0] + (ia - sp[0]) * s - dir[1] * o, sp[1] + (ic - sp[1]) * s + dir[0] * o);
          if (!q) continue;
          const sc = dist(q.pos, hip) / reachOf[i],
            cost = Math.max(0, sc - 0.85) * 10 + (1 - s) + Math.abs(o) * 50;
          if (cost < bs) {
            bs = cost;
            best = q;
          }
        }
      return best;
    });
    let m = [0, 0, 0];
    for (const i of legs) m = add(m, feet[i].pos);
    m = mul(m, 1 / legs.length);
    pos = lerp3(pos, mad(m, liftDir, stand), 0.7);
    const lo = Math.max(...wingClear(roof, c, pos, F, 0.3, 0.006));
    return { pos, feet, h, lo: clamp(lo, 0.3, 0.75) };
  };
  const S1 = stance(-off * 0.5, 0, 38 * D2R),
    S2 = stance(off * 1.2, -off * 0.2, 142 * D2R);
  const place = (o, x, y, z = 0) => mad(mad(mad(o, cam.right, x), UP, y), cam.front, z);
  const stays = [
    { S: S1, t0: tLand, t1: tHop },
    { S: S2, t0: tLand2, t1: tLeave },
  ];
  const stayAt = (t) => (t >= tLand && t <= tHop ? stays[0] : t >= tLand2 && t <= tLeave ? stays[1] : null);
  const coil1 = (t) => smoother(tHop - 0.16, tHop - 0.06, t) * (1 - smooth(tHop - 0.04, tHop, t));
  const coil2 = (t) => smoother(tLeave - 0.2, tLeave - 0.07, t) * (1 - smooth(tLeave - 0.04, tLeave, t));
  const sink = (t) =>
    0.42 * hit(t, tLand, 0.05, 0.12) + 0.3 * hit(t, tLand2, 0.045, 0.1) + 0.38 * coil1(t) + 0.45 * coil2(t);
  const drive = (t) => smooth(tHop - 0.04, tHop, t) * (t <= tHop ? 1 : 0) + smooth(tLeave - 0.04, tLeave, t);
  const D = (d) => d * D2R;
  const hKey = keys([
    [0, D(20)],
    [tLand - 0.5, D(28)],
    [tLand - 0.15, D(45)],
    [tLand, S1.h, 'out'],
    [tHop - 0.4, S1.h],
    [tHop - 0.3, S1.h + D(10), 'out'],
    [tHop - 0.14, S1.h + D(12)],
    [tHop - 0.04, S1.h - D(8)],
    [tHop + 0.24, S2.h + D(6), 'io'],
    [tLand2, S2.h + D(10)],
    [tLand2 + 0.18, S2.h, 'io'],
    [tLeave, S2.h],
    [tLeave + 0.5, S2.h + D(8)],
    [duration, S2.h + D(14)],
  ]);
  const pKey = keys([
    [0, D(18)],
    [tLand - 0.55, D(12)],
    [tLand - 0.36, D(30)],
    [tLand - 0.24, D(26)],
    [tLand - 0.1, D(62), 'out'],
    [tLand, D(45)],
    [tLand + 0.14, D(14), 'out'],
    [tLand + 0.3, D(14)],
    [tLand + 0.42, D(6), 'out'],
    [tHop - 0.4, D(8)],
    [tHop - 0.28, D(18), 'out'],
    [tHop - 0.16, D(16)],
    [tHop - 0.05, D(0)],
    [tHop, D(10), 'in'],
    [tHop + 0.14, D(45), 'out'],
    [tLand2 - 0.06, D(36)],
    [tLand2, D(28)],
    [tLand2 + 0.09, D(6), 'out'],
    [tLand2 + 0.3, D(8)],
    [tLeave - 0.08, D(0)],
    [tLeave, D(10), 'in'],
    [tLeave + 0.12, D(40), 'out'],
    [tLeave + 0.2, D(28)],
    [tLeave + 0.45, D(34)],
    [duration, D(24)],
  ]);
  const pA = mad(S1.pos, UP, 0.002),
    pB0 = mad(S1.pos, UP, 0.006),
    pB1 = mad(S2.pos, UP, 0.002),
    pC0 = mad(S2.pos, UP, 0.007);
  const [lx] = screen(pA),
    roomL = halfW + mir * lx;
  const O = clip('takeoff'),
    A = { contact: 32 / 29.97 };
  const vIn = add(mul(cam.right, 1.3), [0, -0.5, 0]),
    vLand = add(mul(cam.right, 0.16), [0, -0.24, 0]);
  const routeA = path([
    [0, place(pA, -(roomL + c.R * 1.6), 0.24, -0.05), vIn],
    [tLand - 0.75 * k, place(pA, -0.26, 0.1, -0.03)],
    [tLand - 0.55 * k, place(pA, -0.18, 0.04, 0.0)],
    [tLand - 0.36 * k, place(pA, -0.13, 0.11, 0.03)],
    [tLand - 0.18 * k, place(pA, -0.05, 0.075, 0.03)],
    [tLand, pA, vLand],
  ]);
  const tOut = duration - tLeave,
    vOut = add(mul(cam.right, -0.24), [0, 0.3, 0]);
  const tr = (s) => [-(O.x(O.contact + s) - O.x(O.contact)) * S, (O.y(O.contact + s) - O.y(O.contact)) * S];
  const [cx1, cy1] = tr(0.25);
  const far = roomL + c.R * 1.8,
    outK = Math.min(1, tOut);
  const routeO = path([
    [0, pC0, vOut],
    [0.25 * outK, place(pC0, cx1 * 0.8, cy1 * 1.25 + 0.01, 0.03)],
    [0.45 * outK, place(pC0, cx1 * 0.8 - 0.09, cy1 * 1.25 - 0.02, 0.03)],
    [0.65 * outK, place(pC0, mix(cx1 * 0.8 - 0.08, -far, 0.35), 0.17, 0.0)],
    [tOut, place(pC0, -far, 0.24, -0.04)],
  ]);
  const tStill = 0.8 * duration - tLeave;
  const beatsA = pinBeats(
    layBeats(tLand, hzF, r, { phase0: r(), jitter: 0.08, upShare: () => 0.12 }),
    [
      [w0, 0.1],
      [w0 + 0.6, 0.24],
      [tLand, 0.0],
    ].filter((p, i, a) => p[0] > 0.02 && (i === a.length - 1 || p[0] < tLand - 0.1)),
    tLand,
  );
  const FA = flyStrokes(
    {
      target: routeA,
      dur: tLand,
      beats: beatsA,
      mass,
      p0: routeA(0),
      v0: vIn,
      vEnd: vLand,
      vW: 20,
      endW: 3000,
      fps: FPS,
      smoothW: 2e-5,
      maxG: 3.2,
      weight: (t) => 1 + 6 * smooth(tLand - 0.3, tLand, t),
    },
    (t) => hdir(cam, hKey(t)),
  );
  const rawO = layBeats(tOut, hzF, r, { phase0: 0.3, jitter: 0.08, upShare: () => 0.12 });
  rawO[0].t0 = -0.3 * TB;
  const pinsO = [
    [tStill, 0.17],
    [w1 - 0.07 - tLeave, 0.34],
  ].filter((p, i, a) => p[0] > 0.08 && p[0] < tOut && (i === 0 || p[0] > a[0][0] + 0.15));
  const beatsO = pinBeats(rawO, pinsO, tOut, { anchor: true });
  const FO = flyStrokes(
    { target: routeO, dur: tOut, beats: beatsO, mass, p0: pC0, v0: vOut, endW: 20, fps: FPS, smoothW: 4e-5, maxG: 3.2 },
    (t) => hdir(cam, hKey(t)),
  );
  const wing = new Float64Array(frames),
    ph = new Float64Array(frames),
    act8 = new Float64Array(frames),
    eff = new Float64Array(frames).fill(1);
  const SET1 = [
      [tLand, 0.13, 1],
      [tLand + 0.13, 0.15, 0.6],
    ],
    SET2 = [[tLand2, 0.14, 0.7]];
  const hopT = (tLand2 - tHop) / 2.5,
    HOP = [0, 1, 2].map((i) => [tHop - 0.3 * hopT + i * hopT, hopT, i < 2 ? 1 : 0.8]);
  const tLaunch = tLeave + beatsO[0].t0;
  const rest1 = keys([
    [tLand + 0.28, 1.2],
    [tLand + 0.5, 0.75, 'out'],
    [tHop - 0.3, 0.8],
    [tHop - 0.18, 0.6, 'out'],
    [tHop - 0.05, 1.46, 'out'],
  ]);
  const rest2 = keys([
    [tLand2 + 0.14, 1.15],
    [tLand2 + 0.28, 0.45, 'out'],
    [tLeave - 0.17, 0.5],
    [tLeave - 0.06, 1.46, 'out'],
  ]);
  const flyTop = (FL, b, i) => ((FL === FO && i < 4) || (FL === FA && i % 3 === 1) ? 1.5 : Math.min(1.5, 1.3 + b.mid));
  const flyBot = (b, floor) => Math.max(floor, -0.62 - 0.3 * clamp(b.g - 1, -0.6, 0.6));
  const flyAng = (FL, t, floor) => {
    const { B, N, u, k: i } = beatAt(FL.beats, t);
    return {
      a: mix(u < B.d ? flyTop(FL, B, i) : flyTop(FL, N, i + 1), flyBot(B, floor), stroke(u, B.d)),
      u: warp(u, B.d),
      g: B.g,
    };
  };
  const floorA = (t) => mix(-0.7, 0.6, smooth(tLand - 0.2, tLand - 0.05, t)),
    floorO = (t) => mix(0.4, -0.7, smooth(0.02, 0.12, t));
  for (let f = 0; f < frames; f++) {
    const t = f * dt;
    let a,
      u = 0,
      e = 0,
      g = 1;
    if (f < fLand) {
      ({ a, u, g } = flyAng(FA, t, floorA(t)));
      e = 1;
    } else if (f > fLeave || t >= tLaunch) {
      ({ a, u, g } = flyAng(FO, t - tLeave, floorO(t - tLeave)));
      e = 1;
    } else {
      const st = stayAt(t),
        list = f <= fHop ? SET1 : f >= fLand2 ? SET2 : HOP;
      const lo = st ? st.S.lo : mix(S1.lo, 0.1, Math.sqrt(bump(tHop - 0.05, tLand2 + 0.05, t)));
      const inHop = t >= HOP[0][0] && f < fLand2;
      const L = inHop ? HOP : list;
      a = f <= fHop ? rest1(t) : rest2(t);
      for (const [s0, T, dep] of L)
        if (t >= s0 && t < s0 + T) {
          const q = (t - s0) / T,
            top = inHop ? 1.5 : 1.3,
            bot = mix(top, lo, dep);
          a = mix(top, bot, stroke(q, 0.5));
          u = warp(q, 0.5);
          e = dep;
        }
      a = Math.max(a, st && !inHop ? st.S.lo : -0.7);
    }
    wing[f] = a;
    ph[f] = u;
    act8[f] = e;
    eff[f] = g;
  }
  const ease = (f, T) => {
    const d = carry(wing[f - 1] - wing[f], 0, T / 4);
    for (let i = f; i < frames && (i - f) * dt < T * 2; i++) wing[i] += d((i - f) * dt);
  };
  for (const t of [tLand, tLand + 0.28, HOP[0][0], tLand2, tLand2 + 0.14, tLaunch])
    ease(Math.ceil(t * FPS - 1e-6), 0.05);
  for (let f = 0; f < frames; f++) wing[f] = clamp(wing[f], -0.7, 1.52);
  act8.set(blur(act8, 3));
  const pos = new Array(frames),
    vel = new Array(frames);
  const surge = (f, gain) => {
    const s = stroke(ph[f], 0.5);
    return (s - 0.5) * gain;
  };
  const bobA = 0.11 * S;
  const surgeAt = (f, gain) => {
    const s = surge(f, bobA * gain),
      d = hdir(cam, hKey(f * dt));
    return mad([0, s, 0], d, 0.45 * s);
  };
  const perchPos = (st, t) => {
    const fwd = flat(hdir(cam, st.S.h), surf.N);
    const skid = st === stays[0] ? -0.003 * (1 - smooth(tLand, tLand + 0.1, t)) : 0;
    return mad(mad(st.S.pos, liftDir, stand * (0.3 * drive(t) - sink(t))), fwd, skid - 0.003 * (coil1(t) + coil2(t)));
  };
  const hopH = 0.042 * (c.R / 0.07),
    h0 = perchPos(stays[0], tHop),
    h1 = perchPos(stays[1], tLand2);
  const hopAt = (t) => {
    const u = sat((t - tHop) / (tLand2 - tHop)),
      e = u * u * (3 - 2 * u) * 0.7 + 0.3 * u,
      v = u ** 0.85;
    return mad(mad(lerp3(h0, h1, e), UP, hopH * 4 * v * (1 - v)), cam.front, 0.012 * Math.sin(Math.PI * u));
  };
  for (let f = 0; f < frames; f++) {
    const t = f * dt;
    if (f < fLand) pos[f] = add(FA.pos[f], surgeAt(f, 1 - smooth(tLand - 0.2, tLand - 0.03, t)));
    else if (f <= fHop) pos[f] = perchPos(stays[0], t);
    else if (f < fLand2) pos[f] = add(hopAt(t), surgeAt(f, 0.5 * Math.sin((Math.PI * (t - tHop)) / (tLand2 - tHop))));
    else if (f <= fLeave) pos[f] = perchPos(stays[1], t);
    else pos[f] = add(FO.pos[Math.min(f - fLeave, FO.nf - 1)], surgeAt(f, 1.2 * smooth(0, 0.08, t - tLeave)));
  }
  for (let f = 0; f < frames; f++)
    vel[f] = mul(sub(pos[Math.min(f + 1, frames - 1)], pos[Math.max(f - 1, 0)]), FPS / 2);
  const lift = new Float64Array(frames);
  for (let f = fLand; f <= fLeave; f++) {
    const om = (-(wing[f + 1] - wing[f - 1]) * FPS) / 2;
    lift[f] = clamp(wingLift(om, c.R, wingArea, act8[f] > 0.3 ? 1 : 0), -0.5 * W, 3 * W);
  }
  const liftS = blur(lift, 5);
  const vHopUp = mul(sub(hopAt(tHop + 0.01), h0), 100),
    vHopDn = mul(sub(h1, hopAt(tLand2 - 0.01)), 100);
  const loadAt = (t) => {
    const st = stayAt(t);
    if (!st) return [0, 0, 0];
    const f = fr(t),
      first = st === stays[0];
    const on = smooth(st.t0, st.t0 + (first ? 0.25 : 0.12), t);
    let F = [0, -Math.max(0, W * on - 0.6 * Math.max(0, liftS[f]) * (1 - on * 0.5)), 0];
    F = mad(F, first ? vLand : mul(vHopDn, 0.5), mass * bell(t, st.t0, 0.08));
    F = mad(F, first ? mul(vHopUp, 0.5) : vOut, -mass * bell(t, st.t1 - 0.05, 0.05));
    return F;
  };
  const wash = makeWash(PL.S, c.R),
    load = new Float32Array(frames),
    thrust = new Float32Array(frames),
    legForce = new Float32Array(frames),
    wingL = new Float32Array(frames),
    legVec = new Float32Array(frames * 3);
  let peakLeg = 0;
  const flyThr = (f) => (f < fLand ? FA.thr[f] : f > fLeave ? FO.thr[Math.min(f - fLeave, FO.nf - 1)] : null);
  for (let f = 0; f < frames; f++) {
    const th = flyThr(f);
    if (th) {
      thrust[f] = len(th);
      wingL[f] = th[1];
      continue;
    }
    const F = loadAt(f * dt);
    load[f] = -F[1];
    legForce[f] = len(F);
    legVec.set(mul(F, -1), f * 3);
    wingL[f] = lift[f];
    thrust[f] = Math.max(0, lift[f]);
    peakLeg = Math.max(peakLeg, len(F));
  }
  const rotA = simulate(
    PL.S,
    frames,
    FPS,
    (f, api) => {
      const t = f * dt,
        st = stayAt(t),
        th = flyThr(f);
      if (th) {
        const m = len(th);
        if (m > 1e-6) wash(pos[f], mul(th, -1 / m), m * 0.5 * (1 - smooth(0.4, 1.0, len(vel[f]))), api);
        return;
      }
      if (st) {
        const F = loadAt(t),
          each = mul(F, 0.5 / legs.length);
        for (const i of legs) api.force(st.S.feet[i].bone, st.S.feet[i].pos, each);
        api.force(surf.bone, st.S.pos, mul(F, 0.5));
      }
      if (lift[f] > 0) wash(pos[f], [0, -1, 0], lift[f] * 0.5, api);
    },
    { substeps: 2 },
  );
  const H = new Float64Array(frames),
    Pt = new Float64Array(frames),
    Rl = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    H[f] = hKey(f * dt);
    Pt[f] = pKey(f * dt);
  }
  for (const [i0, i1] of [
    [0, fLand],
    [fLeave + 1, frames],
  ])
    for (let f = i0; f < i1; f++) {
      const FL = i0 ? FO : FA,
        j = f - (i0 ? fLeave : 0),
        ja = Math.max(0, j - 8),
        jb = Math.min(FL.nf - 1, j + 8);
      const acc = mul(sub(FL.vel[jb], FL.vel[ja]), FPS / Math.max(1, jb - ja)),
        vm = FL.vel[j],
        dir = norm(vm, [0, 0, 0]),
        at = dot(acc, dir);
      const astar = add(mad(mad(acc, dir, -at), dir, Math.min(at, 0)), [0, G, 0]),
        rt = hdir(cam, H[f] + Math.PI / 2),
        t = f * dt;
      const bankA = clamp(Math.atan2(dot(astar, rt), Math.max(astar[1], 0.5 * G)), -0.55, 0.55);
      Rl[f] =
        clamp(bankA + 0.2 * dot(rt, cam.front), -0.6, 0.6) *
        (i0 ? smooth(tLeave, tLeave + 0.1, t) : 1 - smooth(tLand - 0.15, tLand, t));
    }
  for (let f = fHop; f < fLand2; f++) Rl[f] = mir * 0.35 * Math.sin((Math.PI * (f - fHop)) / (fLand2 - fHop));
  Rl.set(blur(Rl, 5));
  const track = new Float32Array(frames * POSE_N),
    dents = new Float32Array(frames * DENTS * 8),
    M = new Float32Array(Math.max(nb, 1) * 12);
  const X = (b, p) => (b >= 0 && nb ? xfP(M, b, p) : p),
    XD = (b, d) => (b >= 0 && nb ? xfD(M, b, d) : d);
  const sp = (hz, z, x = 0) => new Spring(x, hz, z);
  const abdP = sp(11, 0.45),
    abdY = sp(6, 0.4),
    curlP = sp(7, 0.35),
    curlY = sp(5, 0.35),
    antP = sp(8, 0.3),
    antY = sp(7, 0.3);
  const dragS = [sp(12, 0.4), sp(12, 0.4)],
    strS = sp(14, 0.5),
    headY = sp(10, 0.8),
    headP = sp(8, 0.8),
    sweepS = sp(8, 1, 0.05);
  const antA = [0, 1, 2, 3].map(() => holds(r, 0, duration, { gap: [0.2, 0.5], move: [0.06, 0.12], amp: 0.3 }));
  const ident = r();
  const at = (arr, f) => arr[clamp(f, 0, frames - 1)];
  const nectarFor = (st) => {
    const F = frameOf(cam, st.h, 0.1, 0, upRef),
      m = local(st.pos, F, 0.32 * c.body, -0.002, 0),
      goal = mad(mad(m, flat(F.f, surf.N), c.prob * 0.45), surf.N, -c.stand);
    let best = null,
      bd = 1e9;
    for (const n of surf.nectar) {
      const l = dist(n.pos, m);
      if (l > c.prob * 0.95 || l < c.prob * 0.3) continue;
      const dd = dist(n.pos, goal);
      if (dd < bd) {
        bd = dd;
        best = n;
      }
    }
    return best;
  };
  const nec1 = nectarFor(S1),
    nec2 = nectarFor(S2);
  const prob1 = (t) =>
    nec1 ? smoother(tLand + 0.3, tLand + 0.48, t) * (1 - smoother(tHop - 0.42, tHop - 0.32, t)) : 0;
  const prob2 = (t) =>
    nec2 ? smoother(tLand2 + 0.1, tLand2 + 0.24, t) * (1 - smoother(tLeave - 0.2, tLeave - 0.12, t)) : 0;
  const onDelay = [0, 0.012, 0.02, 0.03, 0.045, 0.05];
  let peak = 0,
    peakDown = 0,
    rebound = 0,
    heldSum = 0,
    heldN = 0,
    tEnter = -1,
    tExit = -1,
    offLeave = [0, 0, 0],
    tiltMax = 0,
    maxReach = 0;
  const dentS = new Float64Array(6);
  for (let f = 0; f < frames; f++) {
    const t = f * dt,
      o = f * POSE_N,
      st = f >= fLand && f <= fHop ? stays[0] : f >= fLand2 && f <= fLeave ? stays[1] : null;
    const near = f >= fLand && f <= fLeave;
    if (nb) solveBones(bones, rotA, M, f * nb * 3);
    const disp = sub(X(surf.bone, surf.pos), surf.pos);
    peak = Math.max(peak, len(disp));
    peakDown = Math.max(peakDown, -disp[1]);
    if (f > fLeave) rebound = Math.max(rebound, disp[1]);
    if (t > tHop - 0.45 && t < tHop - 0.2) {
      heldSum += len(disp);
      heldN++;
    }
    if (nb && f % 4 === 0)
      tiltMax = Math.max(tiltMax, Math.acos(clamp(dot(norm(XD(surf.bone, surf.N)), surf.N), -1, 1)));
    let p = pos[f];
    if (near) {
      p = X(surf.bone, p);
      const give = (s) => {
        let g = [0, 0, 0];
        for (const i of legs) {
          const q = s.feet[i];
          g = add(g, sub(X(q.bone, q.pos), X(surf.bone, q.pos)));
        }
        return mul(g, 1 / legs.length);
      };
      p = add(
        p,
        f <= fHop ? give(S1) : f >= fLand2 ? give(S2) : lerp3(give(S1), give(S2), (f - fHop) / (fLand2 - fHop)),
      );
      if (f === fLeave) offLeave = sub(p, pos[f]);
    } else if (f > fLeave) p = mad(p, offLeave, 1 - smooth(0, 0.25, t - tLeave));
    else p = mad(p, disp, smooth(tLand - 0.2, tLand, t));
    if (tEnter < 0 && !outside(p)) tEnter = t;
    if (f > fLeave && tExit < 0 && outside(p)) tExit = t;
    const e = act8[f],
      cyc = Math.cos(TAU * (ph[f] + 0.12)),
      mid = Math.sin(TAU * ph[f]);
    const gS = st ? smooth(st.t0, st.t0 + 0.06, t) * (1 - smooth(st.t1 - 0.04, st.t1, t)) : 0;
    const on = smooth(tLand - 0.1, tLand + 0.1, t) * (1 - smooth(tLeave, tLeave + 0.15, t));
    const up = norm(lerp3(UP, norm(lerp3(upRef, XD(surf.bone, upRef), 0.6)), on));
    const F = frameOf(
      cam,
      H[f],
      Math.min(1.3, Pt[f] + mix(0.24, 0.08, gS) * cyc * e * (1 - 0.7 * bump(tLand - 0.25, tLand + 0.12, t))),
      Rl[f],
      up,
    );
    const yr = (mir * (at(H, f + 3) - at(H, f - 3)) * FPS) / 6,
      pr = ((at(Pt, f + 3) - at(Pt, f - 3)) * FPS) / 6;
    const acc = sub(at(vel, f + 2), at(vel, f - 2)).map((v) => (v * FPS) / 4),
      aUp = clamp(dot(acc, F.u), -30, 30);
    for (let w = 0; w < 2; w++) {
      const lag = w && st && e < 0.2 ? 2 : 0,
        a = clamp(at(wing, f - lag) + (w ? 0.03 : 0), -0.7, 1.52);
      const wv = ((at(wing, f + 1 - lag) - at(wing, f - 1 - lag)) * FPS) / 2;
      track[o + P.flap + w] = a;
      track[o + P.load + w] = 0.9 * Math.tanh(mix((-wv / 14) * 0.7, -wv / 55, e));
      track[o + P.twist + w] = 0.9 * Math.tanh(mix(wv / 20, -0.8 * Math.sin(TAU * ph[f] + 0.5), e));
      track[o + P.drag + w] = clamp(
        dragS[w].step(clamp(-wv / mix(20, 80, e) - (st ? 0 : vel[f][1] * 0.5), -0.8, 0.8), dt),
        -1,
        1,
      );
      track[o + P.camber + w] = clamp(
        mix(0.15 + clamp(-wv / 25, -0.3, 0.4), mid > 0 ? 0.8 * mid : 0.4 * mid, e),
        -1,
        1,
      );
    }
    const shut = sat((wing[f] - 0.8) / 0.65),
      coil = Math.max(coil1(t), coil2(t));
    track[o + P.sweep] = sat(
      sweepS.step(st ? mix(0.05, 0.6, shut) * (1 - coil) * (1 - e) : 0.22 * Math.max(0, -mid) * e, dt),
    );
    track[o + P.plane] = mix(0.1, 0.02, gS);
    let s = st
      ? -1.0 * hit(t, tLand, 0.04, 0.09) - 0.8 * hit(t, tLand2, 0.04, 0.08) - 0.85 * coil + 0.9 * drive(t)
      : 0.35 * mid * e;
    if (f < fLand) s += 0.6 * smooth(tLand - 0.15, tLand, t);
    if (f > fHop && f < fLand2) s += 0.9 * Math.exp(-(t - tHop) * 14) + 0.4 * smooth(tLand2 - 0.08, tLand2, t);
    if (f > fLeave) s += 1.0 * Math.exp(-(t - tLeave) * 9);
    track[o + P.stretch] = clamp(strS.step(s, dt), -1, 1);
    track[o + P.wstretch] = clamp(0.6 * mid * e, -1, 1);
    const abT = st
      ? 0.12 + 0.3 * coil - 0.25 * cyc * e + 0.35 * hit(t, st.t0, 0.06, 0.12)
      : -0.5 * cyc * e + 0.3 * hit(t, tLeave, 0.05, 0.1) * (f > fLeave ? 1 : 0);
    const ap = abdP.step(clamp(abT, -0.7, 0.8), dt),
      ay = abdY.step(clamp(yr * 0.07, -0.5, 0.5), dt);
    track[o + P.abd] = ap;
    track[o + P.abd + 1] = ay;
    track[o + P.curl] = 0.5 * Math.tanh((curlP.step(ap, dt) - ap) * 2);
    track[o + P.curl + 1] = 0.5 * Math.tanh((curlY.step(ay, dt) - ay) * 2 + ay * 0.6);
    const pb = f <= fHop ? prob1(t) : prob2(t),
      nec = f <= fHop ? nec1 : nec2;
    const ahead = mir * (at(H, f + 36) - H[f]);
    track[o + P.head] = clamp(headY.step(clamp(ahead * 0.6, -0.6, 0.6) * (st ? 1 : 0.4), dt), -0.7, 0.7);
    track[o + P.head + 1] = clamp(headP.step(st ? -0.35 * pb + 0.3 * coil : -0.35 * Pt[f], dt), -0.6, 0.6);
    for (let i = 0; i < 4; i++)
      track[o + P.ant + i] = st
        ? antA[i](t) * (1 - coil) + (i & 1 ? -0.25 * pb + 0.3 * coil : -0.2 * coil)
        : i & 1
          ? -0.15
          : -0.12;
    track[o + P.antLag] = clamp(antP.step(clamp(-aUp * 0.03 - pr * 0.06, -0.6, 0.6), dt), -0.7, 0.7);
    track[o + P.antLag + 1] = clamp(antY.step(clamp(-yr * 0.08, -0.6, 0.6), dt), -0.7, 0.7);
    const mouth = local(p, F, 0.32 * c.body, -0.002, 0);
    let probe = local(mouth, F, c.prob * 0.35, -c.prob * 0.6, 0);
    if (nec && st) {
      let q = X(nec.bone, nec.pos);
      const d = sub(q, mouth),
        l = len(d);
      if (l > c.prob) q = mad(mouth, d, c.prob / l);
      probe = q;
    }
    track[o + P.prob] = pb;
    track.set(probe, o + P.probe);
    for (let i = 0; i < 6; i++) {
      const hipW = local(p, F, ...hipOf(c, i)),
        L = reachOf[i];
      const hang = mad(
        hipW,
        norm(sub(local(p, F, STANCE[i][0] * c.R + 0.003, -c.stand * 1.3, STANCE[i][1] * c.R * 0.8), hipW)),
        L * 0.8,
      );
      let q = hang,
        g = 0,
        foot = null;
      if (legs.includes(i)) {
        const next = t <= tHop ? stays[0] : t <= tLeave ? stays[1] : null,
          prev = t > tLeave ? stays[1] : t > tHop && t < tLand2 ? stays[0] : null;
        const tOn = next ? next.t0 + onDelay[i] * (next === stays[0] ? 1 : 0.6) : 1e9;
        const cap = (v, m) => {
          const d = sub(v, hipW),
            l = len(d);
          return l > m ? mad(hipW, d, m / l) : v;
        };
        if (next && t >= tOn && t <= next.t1) {
          foot = next.S.feet[i];
          q = X(foot.bone, foot.pos);
          g = 1;
          maxReach = Math.max(maxReach, dist(q, hipW) / L);
        } else {
          let gIn = 0;
          if (next) {
            const lead = next === stays[0] ? 0.3 : 0.12,
              ft = next.S.feet[i],
              tgt = X(ft.bone, ft.pos),
              rin = smooth(tOn - 0.07, tOn, t);
            gIn = 0.6 * smooth(next.t0 - lead + i * 0.008, next.t0 - lead * 0.45 + i * 0.008, t) + 0.38 * rin;
            q = cap(lerp3(hang, tgt, rin), L * mix(0.8, 1.05, rin));
            g = gIn;
          }
          if (prev) {
            const ot = t - prev.t1,
              ft = prev.S.feet[i],
              gOut = 0.97 * (1 - smooth(0.02, 0.14, ot));
            if (gOut > gIn) {
              g = gOut;
              q = cap(lerp3(X(ft.bone, ft.pos), hang, smooth(0, 0.03, ot)), L * mix(1.05, 0.8, smooth(0, 0.03, ot)));
            }
          }
        }
        dentS[i] += ((foot ? 1 : 0) - dentS[i]) * 0.2;
        const b = foot || (prev || stays[0]).S.feet[i];
        if (dentS[i] > 0.01) {
          const dd = mul(b.normal, -Math.min(0.0015, Math.max(legForce[f], 0.3 * W) / legs.length / 1.5) * dentS[i]);
          dents.set([b.pos[0], b.pos[1], b.pos[2], 0.008, dd[0], dd[1], dd[2], 0], (f * DENTS + i) * 8);
        }
      }
      track.set(q, o + P.feet + i * 3);
      track[o + P.grip + i] = g;
    }
    track.set(p, o);
    track.set(F.f, o + 3);
    track.set(F.u, o + 6);
    track[o + P.scale] = 1;
    track[o + P.visible] = 1;
    track[o + P.seed] = ident;
  }
  const [sx, sy] = screen(surf.pos);
  let x0 = sx,
    x1 = sx,
    y0 = sy - 0.06,
    y1 = sy;
  for (let f = fr(w0); f <= fr(w1) && f < frames; f++) {
    if (f > fLeave + 0.4 * FPS) continue;
    const [x, y] = screen([track[f * POSE_N], track[f * POSE_N + 1], track[f * POSE_N + 2]]);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const center = mad(mad(aim, camR, mix((x0 + x1) / 2, sx, 0.55)), camU, Math.max((y0 + y1) / 2 + 0.02, sy + 0.06)).map(
    (v) => +v.toFixed(4),
  );
  const radius = +clamp(halfW / 2, 0.25, 0.35).toFixed(3);
  const sig = (v) => +(+v).toPrecision(3),
    r3 = (v) => +v.toFixed(3),
    I = PL.info,
    gs = [...beatsA, ...beatsO].map((b) => b.g),
    j3 = Math.min(36, FO.nf - 1);
  const metrics = {
    massKg: mass,
    stemStiffness: sig(I.heldV > 0.1 * I.held ? I.kV : I.k),
    stemStiffness3D: sig(I.k),
    stemEI: sig(I.EI),
    stiffnessFrom: I.derived ? 'beam' : 'frequency',
    freqHz: sig(I.fLoaded || I.f),
    lowestHz: sig(I.f),
    damping: sig(I.z),
    twistRatio: TWIST,
    supportMassG: sig(I.mass * 1e3),
    effMassG: sig(I.meff * 1e3),
    heldMm: sig(I.held * 1e3),
    heldVerticalMm: sig(I.heldV * 1e3),
    heldMeasuredMm: sig(heldN ? (heldSum / heldN) * 1e3 : 0),
    peakMm: sig(peak * 1e3),
    peakDownMm: sig(peakDown * 1e3),
    reboundMm: sig(rebound * 1e3),
    headTiltDeg: sig(tiltMax / D2R),
    landSpeed: sig(len(vLand)),
    leaveSpeed: sig((dist(FO.pos[0], FO.pos[j3]) * FPS) / j3),
    releaseSpeed: sig(len(vOut)),
    peakLegG: sig(peakLeg / W),
    wingbeatHz: sig(hzF),
    thrustG: [sig(Math.min(...gs)), sig(Math.max(...gs))],
    fitRmsMm: sig(Math.max(FA.rms, FO.rms) * 1e3),
    surgeMm: sig(bobA * 1e3),
    hopMm: sig(hopH * 1e3),
    perchTurnDeg: Math.round(Math.abs(S2.h - S1.h) / D2R),
    perchTravelMm: sig(dist(S1.pos, S2.pos) * 1e3),
    legReach: sig(maxReach),
    wingFloorDeg: Math.round(Math.max(S1.lo, S2.lo) / D2R),
  };
  const events = {
    enter: r3(Math.max(tEnter, 0)),
    flare: r3(tLand - 0.2),
    land: r3(tLand),
    settle: r3(tLand + 0.28),
    hop: r3(tHop),
    land2: r3(tLand2),
    ready: r3(tLeave - 0.2),
    leave: r3(tLeave),
    exit: r3(tExit < 0 ? duration : tExit),
  };
  return {
    duration,
    fps: FPS,
    frames,
    rot: rotA,
    dents,
    actors: [{ species: c.id, track }],
    events,
    metrics,
    trace: { fps: FPS, load, thrust, legForce, legVec, lift: wingL },
    interaction: {
      name: 'butterfly lands on a flower, hops across it, and flies off',
      center,
      radius,
      start: r3(w0),
      end: r3(w1),
    },
    retime: {
      approach: [
        [tLand - 0.4, A.contact - 0.4],
        [tLand, A.contact],
        [tLand + 0.3, A.contact + 0.3],
      ],
      takeoff: [
        [tLeave - 0.2, O.contact - 0.2],
        [tLeave, O.contact],
        [tLeave + 0.3, O.contact + 0.3],
      ],
      mirrored: { approach: mir > 0, takeoff: mir > 0 },
    },
  };
}
