import { FOX_PATH, CAMERA_TRACK } from '../../world/layout.js';
import { LEGACY_BEATS as B } from './anim_clock.js';
import { sub, scale, lerp, clamp, smoothstep, smootherstep } from '../../engine/math.js';
import { LEGS, cloneControls, fwdOf, rightOf } from './pose.js';
import { HANDOVER, JUMP_HEADING as JH, SINK, offsetXZ, wander } from './motion.js';
import { curve, hermite, rampDist, win, bump, soft, TAU } from './pounce_curves.js';
import { legInfo, freePose, legTrack, mixLeg, calibrateHock } from './pounce_legs.js';
import { buildTail } from './pounce_tail.js';

const G = 9.81;

export function buildPounce(env) {
  const { skel, H, solver, handover } = env;
  const M = skel.marks;
  const tH = HANDOVER,
    tC = B.crouchEnd,
    tL = B.launch,
    tA = B.apex,
    tI = B.impact,
    tE = B.emerge,
    tS = B.shakeEnd,
    tX = B.restEnd;
  const [lx, lz] = FOX_PATH.pounceLand,
    gL = H(lx, lz);
  const F = fwdOf(JH),
    Rt = rightOf(JH);
  const W = (a, y, r = 0) => [lx + F[0] * a + Rt[0] * r, gL + y, lz + F[2] * a + Rt[2] * r];
  const loc = (p) => {
    const dx = p[0] - lx,
      dz = p[2] - lz;
    return [dx * F[0] + dz * F[2], p[1] - gL, dx * Rt[0] + dz * Rt[2]];
  };
  const xz = (a, r = 0) => offsetXZ(lx, lz, JH, a, r);
  const gnd = (a, r = 0) => H(...xz(a, r)) - gL;
  const legs = {};
  for (const l of LEGS) {
    legs[l] = legInfo(skel, l);
    if (!legs[l].fore) calibrateHock(skel, solver, legs[l]);
  }
  const hS = M.com[1] - SINK;
  const k = M.com[1] / 0.308;
  const fbA = legs.FR.ball[0] - M.com[0],
    hbA = legs.HR.ball[0] - M.com[0];
  const [a0, y0, r0] = loc(handover.com),
    g0 = gnd(a0, r0);
  const camP = CAMERA_TRACK[Math.floor(CAMERA_TRACK.length * 0.7)];
  const camRel = Math.atan2(camP[1] - lz, camP[0] - lx) - JH;
  const camSide = Math.sin(camRel) >= 0 ? 1 : -1;
  const restHead = Math.atan2(M.nose[1] - skel.atlas[1], M.nose[0] - skel.atlas[0]);
  const restNeck = Math.atan2(skel.atlas[1] - skel.neck[0][1], skel.atlas[0] - skel.neck[0][0]);
  const hp0 = handover.pitch + handover.headPitch,
    np0 = handover.pitch + handover.neckPitch;
  const hAbs = (e) => e - restHead,
    nAbs = (e) => e - restNeck;
  const tShake0 = tE + 0.42,
    tShake1 = tS - 0.04;
  const tOut = tI + 1.1;
  const tLook = tS + 1.4;
  const pitchC = curve(
    [
      [tH, handover.pitch],
      [tH + 0.38, 0.01],
      [tC, 0.03],
      [tC + 0.06, 0.08],
      [tC + 0.15, 0.34],
      [tL, 0.58],
      [tL + 0.08, 0.58],
      [tA, -0.26],
      [tA + 0.13, -0.82],
      [tI, -1.08],
      [tI + 0.18, -1.08],
      [tI + 0.4, -1.0],
      [tI + 0.65, -0.9],
      [tOut - 0.15, -0.76],
      [tOut + 0.15, -0.5],
      [tOut + 0.45, -0.26],
      [tE, -0.07],
      [tE + 0.25, -0.04],
      [tShake0, -0.02],
      [tS, 0.0],
      [tLook, 0.02],
      [tX, 0.0],
      [tX + 0.8, -0.02],
    ],
    0.3,
  );
  const archC = curve(
    [
      [tH, handover.arch],
      [tH + 0.38, 0.44],
      [tC, 0.52],
      [tC + 0.14, 0.36],
      [tL, 0.36],
      [tL + 0.08, 0.52],
      [tA, 0.98],
      [tA + 0.13, 0.76],
      [tI, 0.6],
      [tI + 0.2, 0.62],
      [tI + 0.5, 0.72],
      [tI + 0.75, 0.72],
      [tOut - 0.1, 0.66],
      [tOut + 0.3, 0.45],
      [tE, 0.18],
      [tE + 0.25, 0.16],
      [tShake0, 0.12],
      [tS - 0.2, 0.12],
      [tS + 0.1, 0.1],
      [tS + 0.5, 0.06],
      [tLook, 0.06],
      [tX, 0.08],
      [tX + 0.8, 0.05],
    ],
    0.3,
  );
  const biasC = curve([
    [tH, handover.archBias],
    [tH + 0.5, -0.15],
    [tL, -0.2],
    [tA, -0.1],
    [tI, 0.1],
    [tI + 0.3, 0.1],
    [tI + 0.7, -0.2],
    [tOut - 0.1, -0.2],
    [tE, 0.1],
    [tS, 0],
  ]);
  const gatherC = curve([
    [tH, handover.gather || 0],
    [tH + 0.38, 0.07],
    [tC, 0.09],
    [tL, 0],
    [tL + 0.08, 0],
    [tA, 0],
    [tA + 0.13, 0],
    [tI - 0.03, 0],
  ]);
  const solvePitch = curve(
    [
      [tH, handover.pitch],
      [tH + 0.5, -0.04],
      [tC, -0.02],
      [tC + 0.13, 0.4],
      [tL, 0.58],
      [tL + 0.08, 0.55],
      [tA, -0.22],
      [tA + 0.13, -0.7],
      [tI, -1.08],
      [tI + 0.2, -0.93],
    ],
    0.3,
  );
  const solveArch = curve(
    [
      [tH, handover.arch],
      [tH + 0.5, 0.4],
      [tC, 0.44],
      [tC + 0.14, 0.36],
      [tL, 0.36],
      [tL + 0.08, 0.48],
      [tA, 0.95],
      [tA + 0.13, 0.8],
      [tI, 0.6],
      [tI + 0.2, 0.75],
    ],
    0.3,
  );
  const headC = curve(
    [
      [tH, hp0],
      [tH + 0.38, hAbs(-0.45)],
      [tC, hAbs(-0.45)],
      [tL, hAbs(-0.48)],
      [tL + 0.1, hAbs(-0.7)],
      [tA, hAbs(-1.0)],
      [tA + 0.13, hAbs(-1.27)],
      [tI, hAbs(-1.38)],
      [tI + 0.25, hAbs(-1.32)],
      [tOut - 0.15, hAbs(-1.2)],
      [tOut + 0.3, hAbs(-0.95)],
      [tE, hAbs(-0.55)],
      [tE + 0.25, hAbs(-0.38)],
      [tShake0, hAbs(-0.45)],
      [tShake0 + 0.35, hAbs(-0.3)],
      [tS - 0.1, hAbs(-0.28)],
      [tS + 0.35, hAbs(-0.12)],
      [tS + 0.8, hAbs(-0.16)],
      [tLook, hAbs(-0.14)],
      [tLook + 0.6, hAbs(-0.16)],
      [tX, hAbs(-0.2)],
      [tX + 0.8, hAbs(-0.22)],
    ],
    0.3,
  );
  const neckC = curve(
    [
      [tH, np0],
      [tH + 0.38, nAbs(0.26)],
      [tC, nAbs(0.24)],
      [tC + 0.15, nAbs(0.36)],
      [tL, nAbs(0.4)],
      [tL + 0.09, nAbs(0.03)],
      [tA, nAbs(-0.56)],
      [tA + 0.13, nAbs(-1.08)],
      [tI, nAbs(-1.28)],
      [tI + 0.25, nAbs(-1.26)],
      [tOut - 0.15, nAbs(-1.12)],
      [tOut + 0.2, nAbs(-0.85)],
      [tOut + 0.5, nAbs(-0.45)],
      [tE, nAbs(-0.1)],
      [tE + 0.25, nAbs(0.12)],
      [tShake0, nAbs(0.08)],
      [tShake0 + 0.35, nAbs(0.26)],
      [tS - 0.1, nAbs(0.28)],
      [tS + 0.4, nAbs(0.62)],
      [tLook, nAbs(0.64)],
      [tLook + 0.7, nAbs(0.62)],
      [tX + 0.1, nAbs(0.45)],
      [tX + 0.8, nAbs(0.42)],
    ],
    0.3,
  );
  const ncurveC = curve([
    [tH, handover.neckCurve],
    [tC, 0.25],
    [tL, 0.2],
    [tA, 0.2],
    [tI, 0.05],
    [tOut, 0.15],
    [tE, 0.2],
    [tShake0, 0.15],
    [tS + 0.5, 0.08],
  ]);
  const look = camSide * 0.55;
  const yawC = curve([
    [tH, handover.headYaw],
    [tH + 0.4, 0],
    [tE - 0.1, 0],
    [tE + 0.15, -camSide * 0.12],
    [tShake0, 0],
    [tS, 0],
    [tS + 0.25, 0],
    [tS + 0.6, -camSide * 0.35],
    [tS + 0.85, -camSide * 0.38],
    [tLook - 0.2, look],
    [tLook + 0.45, look * 1.04],
    [tLook + 0.85, -camSide * 0.4],
    [tX + 0.1, -camSide * 0.5],
    [tX + 0.7, 0],
  ]);
  const tiltC = curve([
    [tH, handover.headRoll],
    [tH + 0.25, 0.12],
    [tH + 0.6, 0.05],
    [tC, 0],
    [tS + 0.8, 0],
    [tLook - 0.1, camSide * 0.08],
    [tLook + 0.4, camSide * 0.07],
    [tLook + 0.75, 0],
  ]);
  const fSh = 4.2;
  const shEnv = (t, lag) => {
    const u = t - lag;
    return win(tShake0, tShake0 + 0.18, tShake1 - 0.55, tShake1 - 0.2, u);
  };
  const shPh = (t) => {
    const u = t - tShake0;
    return TAU * fSh * u - 3.0 * Math.max(0, u - 0.45) ** 2;
  };
  const wave = (t, lag, off = 0) => {
    const e = shEnv(t, lag);
    return e > 0 ? e * Math.sin(shPh(t - lag) + off) : 0;
  };
  const shakeQ = (t, lag) => wave(t, lag, 1.5);
  const shakeOut = (t) => win(tShake0, tShake0 + 0.18, tShake1 - 0.5, tShake1 - 0.08, t);
  const kicks = [
    ['HL', tI + 0.2],
    ['HR', tI + 0.32],
    ['HL', tI + 0.62],
    ['HR', tI + 0.8],
  ];
  const kickDur = 0.22;
  const digSide = (t) => {
    let s = 0;
    for (const [l, tk] of kicks) s += legs[l].side * bump(tk - 0.05, tk + 0.3, t);
    return s;
  };
  const digDrive = (t) => {
    let s = 0;
    for (const [, tk] of kicks.slice(2)) s += bump(tk - 0.06, tk + 0.26, t);
    return s;
  };
  const tGo = tX - 0.05,
    vGo = 1.6,
    rampT = 1.1;
  const aRest = -0.5 * k;
  const side0 = Math.atan2(FOX_PATH.exit[1] - lz, FOX_PATH.exit[0] - lx) >= JH ? 1 : -1;
  const rRest = side0 * 0.1;
  const restXZ = xz(aRest, rRest);
  const hExit = Math.atan2(FOX_PATH.exit[1] - restXZ[1], FOX_PATH.exit[0] - restXZ[0]);
  const hRest = JH + camSide * 0.42;
  const pathHz = 120,
    pathN = Math.ceil((B.loopEnd + 1.5 - tGo) * pathHz);
  const pathX = new Float64Array(pathN + 1),
    pathZ = new Float64Array(pathN + 1),
    pathH = new Float64Array(pathN + 1),
    pathG = new Float64Array(pathN + 1),
    pathS = new Float64Array(pathN + 1);
  const away = hExit >= JH ? 1 : -1;
  const hAround = JH + away * 0.85;
  {
    let x = restXZ[0],
      z = restXZ[1];
    for (let i = 0; i <= pathN; i++) {
      const s = i / pathHz;
      const goal = Math.atan2(FOX_PATH.exit[1] - z, FOX_PATH.exit[0] - x);
      const h = lerp(lerp(hRest, hAround, smootherstep(-0.1, 0.6, s)), goal, smootherstep(0.55, 1.5, s));
      pathX[i] = x;
      pathZ[i] = z;
      pathH[i] = h;
      const fx = Math.cos(h) * 0.18,
        fz = Math.sin(h) * 0.18,
        gf = H(x + fx, z + fz),
        gb = H(x - fx, z - fz);
      pathG[i] = (gf + gb + H(x, z)) / 3;
      pathS[i] = Math.atan2(gf - gb, 0.36);
      const d = rampDist(s + 1 / pathHz, vGo, rampT) - rampDist(s, vGo, rampT);
      x += Math.cos(h) * d;
      z += Math.sin(h) * d;
    }
    const tmp = pathG.slice();
    for (const A of [pathG, pathS])
      for (let pass = 0; pass < 2; pass++) {
        tmp.set(A);
        for (let i = 0; i <= pathN; i++) {
          let acc = 0,
            n = 0;
          for (let j = -12; j <= 12; j++) {
            acc += tmp[clamp(i + j, 0, pathN)];
            n++;
          }
          A[i] = acc / n;
        }
      }
  }
  const onPath = (A, t) => {
    const f = clamp((t - tGo) * pathHz, 0, pathN - 0.001),
      i = Math.floor(f);
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  const stride = clamp(((2 * (fbA - hbA)) / vGo) * 1.28, 0.47, 0.53),
    duty = clamp((0.235 * k) / (vGo * stride), 0.26, 0.42);
  const tGait = tX + 1.5 - 2.0 * stride + 0.0;
  const gaitPh = { FL: 0, HR: 0.02, FR: 0.5, HL: 0.52 };
  const gaitPhase = (t) => (t - tGait) / stride;
  const headingAt = (t) =>
    t < tGo
      ? lerp(lerp(JH, hRest, smootherstep(tOut + 0.25, tShake0, t)), hAround, smootherstep(-0.1, 0.6, t - tGo))
      : onPath(pathH, t);
  function orient(c, t) {
    const live = smoothstep(tH, tH + 0.3, t);
    c.heading = headingAt(t);
    let pitch = pitchC(t),
      arch = archC(t);
    let roll = handover.roll * (1 - live),
      bend = handover.bend * (1 - live),
      twist = handover.twist * (1 - live),
      hipRoll = handover.hipRoll * (1 - live);
    const wig = win(tH + 0.38, tH + 0.52, tC - 0.06, tC + 0.06, t),
      wph = TAU * 4.2 * (t - tH);
    hipRoll += 0.24 * wig * Math.sin(wph);
    bend += 0.24 * wig * Math.sin(wph + 0.8);
    twist += -0.12 * wig * Math.sin(wph);
    pitch += 0.035 * wig * Math.sin(2 * wph);
    arch += 0.06 * wig * Math.sin(2 * wph + 1);
    const fl = win(tC + 0.1, tL + 0.1, tI - 0.15, tI - 0.02, t);
    roll += 0.06 * fl * Math.sin((t - tL) * 9);
    bend += 0.08 * fl * Math.sin((t - tL) * 7 + 1);
    const ds = digSide(t),
      dig = win(tI + 0.1, tI + 0.3, tOut, tOut + 0.3, t);
    roll += 0.24 * ds;
    bend += 0.22 * ds;
    hipRoll += 0.2 * ds;
    const dd = digDrive(t);
    pitch += 0.08 * dig * Math.sin(TAU * 2.3 * (t - tI)) - 0.05 * dd;
    arch += 0.13 * dig * Math.sin(TAU * 2.3 * (t - tI) + 1.2) + 0.06 * dd;
    const tug = bump(tE - 0.3, tE + 0.05, t) + 0.7 * bump(tE + 0.02, tE + 0.32, t);
    arch += 0.08 * tug;
    pitch += 0.03 * tug;
    roll += 0.05 * win(tOut + 0.2, tE - 0.2, tE + 0.2, tShake0, t) * Math.sin(TAU * 1.8 * (t - tOut));
    let yaw = yawC(t),
      hroll = tiltC(t),
      hp = headC(t),
      np = neckC(t);
    hp += 0.08 * tug;
    let nroll = 0,
      nyaw = 0;
    c.spineOff = null;
    if (t > tShake0 && t < tShake1 + 0.1) {
      hroll += 0.75 * wave(t, 0);
      nroll += 0.95 * wave(t, 0.025);
      yaw += 0.16 * shakeQ(t, 0.01);
      nyaw += 0.12 * shakeQ(t, 0.035);
      hp += 0.12 * wave(t, 0, 2.4);
      np += 0.17 * wave(t, 0.03, 2.4);
      const off = [];
      for (let i = 0; i < 5; i++) {
        const u = (4 - i) / 4,
          lag = 0.05 + 0.08 * u;
        off.push([0.05 * shakeQ(t, lag), 0.05 * wave(t, lag, 2.4), lerp(0.95, 0.4, u) * wave(t, lag)]);
      }
      c.spineOff = off;
      bend += 0.2 * shakeQ(t, 0.09);
      pitch += 0.06 * wave(t, 0.07, 2.4);
      arch += 0.18 * wave(t, 0.1, 0.4);
      c.heading += 0.04 * shakeQ(t, 0.07);
    }
    const idle = smoothstep(tS - 0.2, tS + 0.4, t) * (1 - smoothstep(tGo, tGo + 0.4, t));
    arch += 0.015 * idle * Math.sin(TAU * 0.9 * t);
    hp += 0.02 * idle * wander(t * 1.3, 2);
    yaw += 0.03 * idle * wander(t, 5);
    const tr = smoothstep(tGo + 0.1, tGo + 0.8, t);
    const ph = (TAU * (t - tGait)) / stride;
    roll += 0.035 * tr * Math.sin(ph);
    hipRoll += 0.05 * tr * Math.sin(ph + 0.6);
    bend += 0.07 * tr * Math.sin(ph + 1.0);
    twist += 0.06 * tr * Math.sin(ph);
    pitch += 0.012 * tr * Math.sin(2 * ph + 0.5);
    if (t > tGo) pitch += 0.8 * tr * onPath(pathS, t);
    arch += 0.03 * tr * Math.sin(2 * ph);
    const turnAmt = t > tGo - 0.5 ? soft(headingAt(t + 0.2) - headingAt(t - 0.2), 0.9) : 0;
    bend += 0.4 * turnAmt;
    roll += 0.1 * turnAmt;
    c.gather = gatherC(t);
    c.pitch = pitch;
    c.arch = arch;
    c.archBias = biasC(t);
    c.roll = roll;
    c.bend = bend;
    c.twist = twist;
    c.hipRoll = hipRoll;
    c.neckPitch = np - pitch;
    c.headPitch = hp - pitch;
    c.neckCurve = ncurveC(t);
    c.headYaw = yaw;
    c.neckYaw = lerp(handover.neckYaw, 0.5 * yaw, live) + nyaw;
    c.headRoll = hroll;
    c.neckRoll = lerp(handover.neckRoll, 0.5 * tiltC(t), live) + nroll;
    c.gazeYaw = lerp(handover.gazeYaw, clamp(1.5 * (yawC(t + 0.12) - yawC(t)), -0.25, 0.25), live);
    c.gazePitch = handover.gazePitch * (1 - live);
    return c;
  }
  const base = cloneControls(handover);
  const probe = (t) => {
    const c = cloneControls(base);
    c.com = [0, 0, 0];
    return orient(c, t);
  };
  const rel = (p) => [p[0] * F[0] + p[2] * F[2], p[1], p[0] * Rt[0] + p[2] * Rt[2]];
  const solveProbe = (t) => {
    const c = probe(t);
    c.gather = 0;
    c.neckPitch += c.pitch - solvePitch(t);
    c.headPitch += c.pitch - solvePitch(t);
    c.pitch = solvePitch(t);
    c.arch = solveArch(t);
    return c;
  };
  const noseRel = rel(solver.point(probe(tI), 'head', M.nose));
  const c1 = [-noseRel[0], -noseRel[1], -noseRel[2]];
  const TF = tI - tL;
  const hold = {};
  for (const l of LEGS) hold[l] = loc(handover.legs[l].target);
  const hindA0 = (hold.HL[0] + hold.HR[0]) / 2;
  const c0p = solveProbe(tL);
  const hipRel = rel(solver.legPoint(c0p, 'HR', [legs.HR.root[0], legs.HR.root[1], 0]));
  const LH = legs.HR.L;
  let D = 0.8,
    vy0 = G * (tA - tL);
  const yAt0 = (vy) => c1[1] - (vy * TF - 0.5 * G * TF * TF);
  let pushA = Math.max(hindA0 + 0.03, c1[0] - D + hipRel[0] - 0.17 * k);
  pushA = Math.min(pushA, hindA0 + 0.09);
  {
    const gP = gnd(pushA) - SINK + legs.HR.ball[1];
    const solve = () => {
      const hipY = yAt0(vy0) + hipRel[1],
        dy = hipY - gP,
        reach = 0.95 * LH;
      const dx = Math.sqrt(Math.max(0.0004, reach * reach - dy * dy));
      return c1[0] - (pushA + dx - hipRel[0]);
    };
    for (let it = 0; it < 40; it++) {
      const dy = yAt0(vy0) + hipRel[1] - gP;
      const want = 0.78 * LH;
      if (Math.abs(dy - want) < 0.002) break;
      vy0 = clamp(vy0 + ((dy - want) / TF) * 0.5, G * (tA - tL) - 0.25, G * (tA - tL) + 0.3);
    }
    D = clamp(solve(), 0.7, 0.95);
  }
  const c0 = [c1[0] - D, yAt0(vy0), c1[2]];
  const v0 = [D / TF, vy0, 0],
    v1 = [D / TF, vy0 - G * TF, 0];
  const hipC = rel(solver.legPoint(probe(tC), 'HR', [legs.HR.root[0], legs.HR.root[1], 0]))[0];
  const crouchA = clamp(pushA - hipC - 0.04 * k, Math.max(a0 - 0.05, c0[0] - 0.24), c0[0] - 0.12);
  const crouchY = Math.min(g0 + hS - 0.108 * k, c0[1] - 0.13);
  const tP = tC,
    DP = tL - tP;
  const preA = curve([
    [tH, a0],
    [tH + 0.38, crouchA - 0.01],
    [tP, crouchA],
  ]);
  const preY = curve([
    [tH, y0],
    [tH + 0.38, crouchY + 0.012],
    [tP, crouchY],
  ]);
  const drive = (p0, p1, v1) => {
    const d = p1 - p0,
      e = clamp((v1 * DP) / d, 1.5, 3.5);
    return (s) => {
      const u = clamp(s / DP, 0, 1);
      return p0 + d * u ** e + (v1 * DP - e * d) * (u - 1) * u ** 4;
    };
  };
  const pushA_ = drive(crouchA, c0[0], v0[0]);
  const pushY_ = drive(crouchY, c0[1], v0[1]);
  const DE = 0.26;
  const deepY = 0.13 * k;
  const e1 = [c1[0] + 0.08 * k, Math.max(deepY + 0.02 * k, c1[1] - 0.26 * k)];
  const kA = v1[0] / (e1[0] - c1[0]);
  const inA = (s) => c1[0] + ((e1[0] - c1[0]) * (1 - Math.exp(-s * kA))) / (1 - Math.exp(-DE * kA)),
    inY = hermite(c1[1], v1[1], e1[1], -0.2, DE);
  const tIn = tI + DE;
  const gR = gnd(aRest, rRest);
  const aE = aRest + 0.08 * k;
  const postA = curve(
    [
      [tIn, e1[0]],
      [tIn + 0.4, e1[0] - 0.01],
      [tOut - 0.15, e1[0] - 0.05 * k],
      [tOut + 0.25, lerp(e1[0], aE, 0.5)],
      [tE, aE],
      [tE + 0.3, aRest + 0.005],
      [tShake0 + 0.1, aRest],
      [tGo, aRest],
    ],
    0.2,
  );
  const postY = curve(
    [
      [tIn, e1[1]],
      [tIn + 0.25, deepY],
      [tIn + 0.5, deepY + 0.01],
      [tOut - 0.1, deepY + 0.025],
      [tOut + 0.2, lerp(deepY, gR + hS - 0.06, 0.55)],
      [tOut + 0.55, gR + hS - 0.035 * k],
      [tE + 0.1, gR + hS - 0.02 * k],
      [tShake0 + 0.05, gR + hS - 0.04 * k],
      [tS - 0.15, gR + hS - 0.038 * k],
      [tS + 0.45, gR + hS - 0.015 * k],
      [tLook, gR + hS - 0.012 * k],
      [tGo - 0.4, gR + hS - 0.015 * k],
      [tGo, gR + hS - 0.035 * k],
    ],
    0.2,
  );
  const joinY = hermite(e1[1], -0.2, postY(tIn + 0.3), (postY(tIn + 0.31) - postY(tIn + 0.29)) / 0.02, 0.3);
  function comAt(t) {
    if (t <= tP) {
      const wig = win(tH + 0.38, tH + 0.52, tC - 0.06, tP, t);
      return W(
        preA(t),
        preY(t),
        lerp(r0, c0[2], smootherstep(tH, tP, t)) + 0.01 * wig * Math.sin(TAU * 4.2 * (t - tH)),
      );
    }
    if (t < tL) return W(pushA_(t - tP), pushY_(t - tP), c0[2]);
    if (t <= tI) {
      const s = t - tL;
      return W(c0[0] + v0[0] * s, c0[1] + v0[1] * s - 0.5 * G * s * s, c0[2]);
    }
    if (t < tIn) return W(inA(t - tI), inY(t - tI), c1[2]);
    if (t < tGo) {
      let a = postA(t),
        y = t < tIn + 0.3 ? joinY(t - tIn) : postY(t);
      const dig = win(tIn, tIn + 0.2, tOut - 0.1, tOut + 0.2, t);
      const dd = digDrive(t);
      y += 0.02 * dig * Math.sin(TAU * 2.3 * (t - tI) + 0.4) - 0.018 * dd;
      a += 0.028 * dd;
      a -= 0.012 * (bump(tE - 0.3, tE + 0.05, t) + 0.7 * bump(tE + 0.02, tE + 0.32, t));
      let r = lerp(c1[2], rRest, smootherstep(tOut, tShake0, t)) + 0.012 * digSide(t);
      const shiftF = 0.016 * wave(t, 0.07, 2.4) + 0.005 * bump(tShake0 + 0.1, tShake1 - 0.1, t),
        shiftR = 0.018 * wave(t, 0.09, 0.6);
      const ch = Math.cos(hRest - JH),
        sh = Math.sin(hRest - JH);
      a += shiftF * ch - shiftR * sh;
      r += shiftF * sh + shiftR * ch;
      y += 0.008 * wave(t, 0.08, 2.0);
      const over = 0.03 * k * win(tE + 0.15, tShake0 + 0.1, tS - 0.2, tS + 0.6, t);
      a += over * Math.cos(hRest - JH);
      r += over * Math.sin(hRest - JH);
      const idle = win(tS, tS + 0.6, tGo - 0.5, tGo, t);
      a += 0.008 * idle * wander(t * 0.8, 1);
      r += 0.006 * idle * wander(t * 0.7, 3);
      return W(a, y, r);
    }
    const s = t - tGo,
      tr = smoothstep(0.1, 0.8, s);
    const ph = (TAU * (t - tGait)) / stride;
    const bob = -0.008 * tr * Math.cos(2 * (ph - (TAU * duty) / 2));
    const hgt = lerp(hS - 0.035 * k, hS - 0.028 * k, tr);
    const g = lerp(gL + gR, onPath(pathG, t), smoothstep(0, 0.4, s));
    return [onPath(pathX, t), g + hgt + bob, onPath(pathZ, t)];
  }
  const trunkAt = (t) => {
    const c = orient(cloneControls(base), t);
    c.com = comAt(t);
    return c;
  };
  const freeC = {},
    hangC = {};
  {
    freeC.HR = curve(
      [
        [tL - 0.03, [-1.25, 0.97, 0.0, 0.05, 0.5, 0.4]],
        [tL + 0.09, [-1.53, 0.975, 0.005, 0.05, 0.6, 0.9]],
        [tL + 0.17, [-1.28, 0.88, 0.008, 0.4, 0.5, 1]],
        [tA + 0.05, [-0.95, 0.8, 0.008, 0.6, 0.4, 1]],
      ],
      0.4,
    );
    freeC.HL = curve(
      [
        [tL - 0.03, [-1.2, 0.96, 0.0, 0.08, 0.5, 0.4]],
        [tL + 0.08, [-1.26, 0.92, 0.005, 0.25, 0.6, 0.9]],
        [tL + 0.15, [-0.95, 0.82, 0.008, 0.55, 0.5, 1]],
        [tA + 0.05, [-0.8, 0.76, 0.008, 0.6, 0.4, 1]],
      ],
      0.4,
    );
    hangC.HR = curve(
      [
        [tA - 0.08, [-0.85, 0.86, 0.006, 0.4, 0.5, 0.3, 1]],
        [tA, [-0.4, 0.8, 0.006, 0.57, 0.5, 0.2, 1]],
        [tA + 0.13, [-0.42, 0.84, 0.006, 0.5, 0.4, 0.2, 1]],
        [tI, [-0.45, 0.9, 0.006, 0.35, 0.3, 0.15, 1]],
        [tI + 0.1, [-0.58, 0.9, 0.01, 0.4, 0.5, 0.25, 1]],
        [tI + 0.2, [-0.52, 0.84, 0.01, 0.5, 0.4, 0.2, 1]],
        [tI + 0.35, [-0.35, 0.75, 0.01, 0.6, 0.2, 0.1, 1]],
      ],
      0.4,
    );
    hangC.HL = curve(
      [
        [tA - 0.08, [-0.65, 0.82, 0.006, 0.5, 0.5, 0.3, 1]],
        [tA, [-0.2, 0.76, 0.006, 0.58, 0.5, 0.2, 1]],
        [tA + 0.13, [-0.2, 0.76, 0.006, 0.55, 0.4, 0.2, 1]],
        [tI, [-0.12, 0.76, 0.006, 0.55, 0.4, 0.15, 1]],
        [tI + 0.1, [-0.15, 0.82, 0.01, 0.5, 0.2, 0.1, 1]],
        [tI + 0.3, [-0.15, 0.66, 0.01, 0.7, 0.2, 0.1, 1]],
      ],
      0.4,
    );
    freeC.FR = curve(
      [
        [tC + 0.05, [-0.1, 0.72, 0.0, 0.8, 0.3, 0.8]],
        [tL - 0.06, [0.45, 0.52, 0.0, 1.45, 0.3, 1]],
        [tL + 0.1, [0.7, 0.52, 0.005, 1.7, 0.3, 1]],
        [tL + 0.18, [0.68, 0.72, 0.008, 0.65, 0.2, 1]],
        [tA + 0.1, [0.7, 0.9, 0.01, 0.1, 0.2, 1]],
      ],
      0.4,
    );
    freeC.FL = curve(
      [
        [tC + 0.05, [-0.1, 0.72, 0.0, 0.8, 0.3, 0.8]],
        [tL - 0.03, [0.2, 0.5, 0.0, 1.5, 0.3, 1]],
        [tL + 0.12, [0.4, 0.46, 0.005, 1.75, 0.3, 1]],
        [tL + 0.21, [0.52, 0.7, 0.008, 0.7, 0.2, 1]],
        [tA + 0.1, [0.6, 0.88, 0.01, 0.2, 0.2, 1]],
      ],
      0.4,
    );
    hangC.FR = curve(
      [
        [tL + 0.1, [0.6, 0.62, 0.005, 1.1, 0.2, 0.9, 1]],
        [tA - 0.01, [0.58, 0.78, 0.008, 0.5, 0.2, 1, 1]],
        [tA + 0.13, [0.4, 0.91, 0.012, 0.05, 0.3, 1, 1]],
        [tI, [0.1, 0.86, 0.012, 0.0, 0.3, 1, 1]],
        [tI + 0.2, [-0.1, 0.75, 0.015, 0.2, 0.3, 0.6, 1]],
      ],
      0.4,
    );
    hangC.FL = curve(
      [
        [tL + 0.1, [0.4, 0.58, 0.005, 1.2, 0.2, 0.9, 1]],
        [tA + 0.02, [0.36, 0.74, 0.008, 0.6, 0.2, 1, 1]],
        [tA + 0.15, [0.22, 0.89, 0.012, 0.05, 0.3, 1, 1]],
        [tI, [-0.06, 0.85, 0.012, 0.0, 0.3, 1, 1]],
        [tI + 0.2, [-0.2, 0.75, 0.015, 0.2, 0.3, 0.6, 1]],
      ],
      0.4,
    );
  }
  function freeFn(t, c, T, g) {
    const w = g.fore ? smoothstep(tL + 0.12, tA + 0.02, t) : smoothstep(tL + 0.1, tA, t);
    const ph = TAU * 3.0 * (t - tL) + (g.side > 0 ? 0 : 2.4);
    const work = g.fore ? 0 : win(tL + 0.05, tL + 0.17, tI - 0.02, tI + 0.15, t);
    const mod = (v) => {
      v[0] += 0.06 * work * Math.sin(ph);
      v[1] += 0.03 * work * Math.cos(ph);
      v[3] += 0.1 * work * Math.cos(ph);
      return v;
    };
    const A = w < 1 ? freePose(solver, T, c, g, mod(freeC[g.name](t).slice())) : null;
    if (w <= 0) return A;
    const v = mod(hangC[g.name](t).slice());
    if (g.fore && t > tI + 0.1) {
      const dw = win(tI + 0.15, tI + 0.35, tOut, tOut + 0.3, t);
      const p = TAU * 3.2 * (t - tI) + (g.side > 0 ? 0 : Math.PI);
      v[0] += 0.35 * dw * Math.sin(p);
      v[1] += 0.08 * dw * Math.cos(p);
      v[3] += 0.4 * dw * (0.5 + 0.5 * Math.cos(p));
      const out = smoothstep(tOut, tOut + 0.4, t);
      v[0] = lerp(v[0], 0.2, out);
      v[1] = lerp(v[1], 0.75, out);
      v[5] = lerp(v[5], 0.3, out);
      v[4] = lerp(v[4], 0.2, out);
    }
    const Bp = freePose(solver, T, c, g, v);
    return w < 1 ? mixLeg(A, Bp, w) : Bp;
  }
  const rootAt = (l, t) => {
    const c = trunkAt(t);
    return solver.legPoint(c, l, legs[l].root);
  };
  const rootLoc = (l, t) => loc(rootAt(l, t));
  const seg = (t0, t1, a, r, o = {}) => {
    const [x, z] = xz(a, r);
    return { t0, t1, x, z, h: JH, ...o };
  };
  const segW = (t0, t1, x, z, h, o = {}) => ({ t0, t1, x, z, h, ...o });
  const stand = (l, cx, cz, h, da = 0, wide = 1) => {
    const g = legs[l];
    return offsetXZ(cx, cz, h, g.ball[0] - M.com[0] + da, g.ball[2] * wide);
  };
  const segs = {};
  const crouchStyle = (u, t) => ({
    flex: -0.45 * win(tH, tH + 0.38, tC + 0.04, tL - 0.06, t) + 0.6 * smoothstep(tL - 0.1, tL, t),
    splay: 0.05 + 0.18 * win(tH, tH + 0.38, tC, tL, t),
  });
  const crouchFore = (u, t) => ({
    splay: 0.05 + 0.1 * smoothstep(tH, tH + 0.38, t),
    scap: 0.1 * win(tH, tH + 0.38, tC, tC + 0.1, t),
    upright: 1 * (1 - smoothstep(tC + 0.02, tC + 0.1, t)),
  });
  const first = (l, t1, style, o = {}) => {
    const h = handover.legs[l];
    return segW(tH, t1, h.target[0], h.target[2], h.heading, {
      sink: H(h.target[0], h.target[2]) + legs[l].ball[1] - h.target[1],
      style: (u, t) => {
        const s = style(u, t),
          w = smoothstep(tH, tH + 0.3, t);
        return {
          flex: lerp(h.flex, s.flex ?? 0, w),
          toe: lerp(h.toe, s.toe ?? 0, w),
          toeFree: lerp(h.toeFree, s.toeFree ?? 0, w),
          splay: lerp(h.splay, s.splay ?? 0.05, w),
          scap: lerp(h.scap, s.scap ?? 0, w),
          upright: lerp(h.upright || 0, s.upright ?? 0, w),
          steady: lerp(h.steady || 0, s.steady ?? 0, w),
        };
      },
      ...o,
    });
  };
  const liftF = { FR: tC + 0.06, FL: tC + 0.09 };
  const liftH = { HL: tL - 0.015, HR: tL };
  const rear = hold.HL[0] <= hold.HR[0] ? 'HL' : 'HR',
    lead = rear === 'HL' ? 'HR' : 'HL';
  const tStep1 = tH + 0.05,
    tStep2 = tH + 0.22;
  const foreC = crouchA + rel(solver.legPoint(probe(tC), 'FR', [legs.FR.ball[0], legs.FR.ball[1], 0]))[0];
  for (const l of ['FL', 'FR']) {
    const gap = { free: true, out: 0.12, inn: 0.08 },
      want = foreC + 0.05 + (l === 'FL' ? 0.03 : -0.02);
    const ts = legs[l].side === legs[rear].side ? tStep2 : tStep1;
    if (Math.abs(hold[l][0] - want) > 0.012)
      segs[l] = [
        first(l, ts, crouchFore, { gap: { lift: 0.045, flex: 0.7 } }),
        seg(ts + 0.16, liftF[l], want, hold[l][2], { style: crouchFore, gap }),
      ];
    else segs[l] = [first(l, liftF[l], crouchFore, { gap })];
  }
  for (const [l, ts] of [
    [rear, tStep1],
    [lead, tStep2],
  ]) {
    const da = l === 'HL' ? 0.04 : -0.025;
    segs[l] = [
      first(l, ts, crouchStyle, { gap: { lift: 0.045, flex: 0.2 } }),
      seg(ts + 0.16, liftH[l], pushA + da, hold[l][2] + legs[l].side * 0.008, {
        strength: 1,
        depth: 0.05,
        style: crouchStyle,
        gap: { free: true, out: 0.08, inn: 0.16, lim: 0.3, cw: 0.4, hi: 0.985 },
      }),
    ];
  }
  const digStyle = () => ({ toeFree: 0.7, toe: 0.5, flex: 0.15, splay: 0.1 });
  {
    const t = tI + 0.085,
      c = trunkAt(t),
      T = solver.trunk(c);
    const p = loc(freeFn(t, c, T, legs.FR).target);
    segs.FR.push(
      seg(t, t + 0.05, p[0], p[2], {
        sink: Math.max(0.05, gnd(p[0], p[2]) - p[1] + legs.FR.ball[1]),
        strength: 0.8,
        depth: 0.12,
        style: digStyle,
        gap: { free: true, out: 0.12, inn: 0.2 },
      }),
    );
    segs.FL[segs.FL.length - 1].gap.inn = 0.2;
  }
  const kickStyle = (u) => ({ toe: 0.1 + 0.2 * u, toeFree: 0.05 + 0.1 * u, splay: 0.1 });
  kicks.forEach(([l, tk], i) => {
    const dur = i < 2 ? 0.24 : kickDur;
    const hp = rootLoc(l, tk + dur / 2),
      g = legs[l];
    const r = hp[2] + g.side * 0.012;
    const bias = [0.02, -0.03, 0.03, -0.01][i];
    const aS = hp[0] - (i < 2 ? 0.04 : 0.0) * k + bias,
      aEnd = aS - (i < 2 ? 0.04 : 0.07) * k;
    const [x1, z1] = xz(aEnd, r + g.side * 0.01);
    const c0a = i < 2 ? 0.2 : 0.45;
    segs[l].push(
      seg(tk, tk + dur, aS, r, {
        stroke: true,
        x1,
        z1,
        sink: 0.04,
        sink1: 0.025,
        strength: 0.9,
        radius: 0.035,
        style: kickStyle,
        cannon: (u) => lerp(c0a, 0.15, u),
        gap: { lift: 0.07, flex: -0.05, amt: 1, early: 0.85, free_: 0.3, over: 0.02 },
      }),
    );
  });
  const steadyAt = (t) => win(tE + 0.15, tShake0, tS, tS + 0.4, t);
  const braceStyle = (u, t) => ({
    steady: steadyAt(t),
    splay: 0.05 + 0.05 * (1 - smoothstep(tE + 0.1, tS, t)),
    flex: -0.08 * (1 - smoothstep(tE + 0.1, tS + 0.2, t)) + 0.2 * steadyAt(t),
  });
  const braceFore = (u, t) => ({
    splay: 0.05 + 0.08 * steadyAt(t),
    steady: 0.85 * steadyAt(t),
    upright: 0.9 * steadyAt(t),
  });
  const restOff = { FL: 0.035 * camSide, FR: -0.035 * camSide, HL: 0.005 * camSide, HR: -0.035 * camSide };
  const restFoot = (l) => stand(l, restXZ[0], restXZ[1], hRest, restOff[l], legs[l].fore ? 1.25 : 1.4);
  {
    const plan = { HL: [tOut - 0.08, tE - 0.32, tE + 0.3], HR: [tOut + 0.18, tE - 0.18, tE + 0.2] };
    for (const l of ['HL', 'HR']) {
      const [ta, tm, tb] = plan[l],
        last = segs[l][segs[l].length - 1];
      const mid = rootLoc(l, (ta + tm - 0.15) / 2);
      const [fx, fz] = restFoot(l);
      last.gap = { lift: 0.04, flex: -0.2, amt: 1, free_: 0.2, early: 1 };
      segs[l].push(
        seg(ta, tm - 0.15, mid[0] - 0.03, mid[2] + legs[l].side * 0.015, {
          strength: 0.6,
          sink: 0.04,
          style: braceStyle,
          gap: { lift: 0.055, flex: 0.1 },
        }),
      );
      const atE = rootLoc(l, tE);
      segs[l].push(
        seg(tm, tb - 0.16, atE[0] + (l === 'HL' ? 0.05 : -0.045), atE[2], {
          h: lerp(JH, hRest, 0.6),
          strength: 0.6,
          sink: 0.04,
          style: braceStyle,
          gap: { lift: 0.055, flex: 0.1 },
        }),
      );
      segs[l].push(segW(tb, 0, fx, fz, hRest, { strength: 0.5, sink: 0.035, style: braceStyle }));
    }
    const fplan = { FL: [tE - 0.4, tE + 0.3, 0.05], FR: [tE - 0.32, tE + 0.2, -0.02] };
    for (const l of ['FL', 'FR']) {
      const [ta, tb, da] = fplan[l];
      const mid = rootLoc(l, tE - 0.12);
      const [fx, fz] = restFoot(l);
      segs[l].push(
        seg(ta, tb - 0.17, mid[0] + da, mid[2] + legs[l].side * 0.005, {
          strength: 0.6,
          sink: 0.04,
          style: braceFore,
          gap: { lift: 0.045, flex: 0.6, toe: 0.15 },
        }),
      );
      segs[l].push(segW(tb, 0, fx, fz, hRest, { strength: 0.5, sink: 0.035, style: braceFore }));
    }
  }
  const trotGap = (g) => ({
    lift: (g.fore ? 0.065 : 0.06) * k,
    flex: g.fore ? 0.6 : -0.25,
    fEnd: 0.8,
    toe: 0.1,
    amt: 1,
    early: 0.85,
    over: 0.0,
    carry: 0.5,
    free_: 0.6,
    m0: 0.12,
    m1: 0.88,
  });
  const trotStyle = (u, t, s) => ({ flex: 0 });
  const trotHind = () => ({ flex: -0.05 });
  const forePrints = { FL: [], FR: [] };
  for (const l of ['FL', 'FR', 'HL', 'HR']) {
    const g = legs[l],
      list = segs[l],
      last = list[list.length - 1];
    let t0 = tGait + gaitPh[l] * stride;
    last.t1 = Math.min(t0 - (gaitPh[l] > 0.4 ? 0.3 : 0.24), tGo + (gaitPh[l] > 0.4 ? 0.3 : 0.08));
    last.gap = { ...trotGap(g), lift: 0.055, carry: 0, over: 0 };
    for (let i = 0; t0 < B.loopEnd + 0.8; i++, t0 += stride) {
      const st = stride * (i === 0 ? duty + 0.06 : g.fore ? duty : duty + 0.03);
      const tm = t0 + st / 2,
        h = headingAt(tm);
      let [x, z] = stand(l, onPath(pathX, tm), onPath(pathZ, tm), h, g.fore ? 0.02 : 0.01, 0.7);
      let reg = false;
      if (g.fore) forePrints[l].push([x, z]);
      else
        for (const [px, pz] of forePrints['F' + l[1]])
          if (Math.hypot(px - x, pz - z) < 0.035) {
            x = px;
            z = pz;
            reg = true;
            break;
          }
      list.push(
        segW(t0, t0 + st, x, z, h, {
          sink: 0.035,
          strength: 0.75,
          reg,
          style: g.fore ? trotStyle : trotHind,
          gap: trotGap(g),
        }),
      );
    }
  }
  for (const l of LEGS) for (const s of segs[l]) if (s.gap?.free) s.gap.r0 = rootAt(l, s.t1);
  const tracks = {},
    events = [];
  const trunkT = (t) => {
    const c = trunkAt(t);
    return [c, solver.trunk(c)];
  };
  for (const l of LEGS) {
    tracks[l] = legTrack(env, legs[l], segs[l], freeFn, trunkT);
    events.push(...tracks[l].events);
  }
  const tail = buildTail(env, {
    trunkAt,
    headingAt,
    wave,
    shakeQ,
    tH,
    tC,
    tL,
    tA,
    tI,
    tE,
    tS,
    tOut,
    tGo,
    tEnd: B.loopEnd + 0.6,
    gaitPhase,
    camSide,
    kickPhase: (t) => TAU * 2.4 * (t - tI),
  });
  const earBack = curve([
    [tH, 0],
    [tC, 0],
    [tC + 0.2, 0.5],
    [tA, 0.3],
    [tI - 0.05, 1],
    [tOut + 0.3, 1],
    [tE + 0.05, 0.35],
    [tShake0, 0.3],
    [tS - 0.2, 0.3],
    [tS + 0.3, 0],
  ]);
  const earFwd = curve([
    [tH, handover.earL.pitch],
    [tH + 0.4, 0.3],
    [tC, 0.3],
    [tL, 0.1],
    [tE, 0.1],
    [tS + 0.4, 0.18],
    [tX, 0.15],
  ]);
  const swL = curve([
    [tS, 0],
    [tS + 0.3, 0.1],
    [tS + 0.4, 0.6],
    [tS + 0.9, 0.6],
    [tS + 1.05, 0],
    [tLook + 0.5, 0],
    [tLook + 0.6, 0.55],
    [tX + 0.3, 0.5],
    [tX + 0.5, 0.1],
    [tX + 1.6, 0.1],
    [tX + 1.7, 0.5],
    [tX + 2.3, 0.5],
    [tX + 2.4, 0.1],
  ]);
  const swR = curve([
    [tS, 0],
    [tS + 0.15, 0.4],
    [tS + 0.5, 0.4],
    [tS + 0.6, 0.05],
    [tLook + 0.2, 0.05],
    [tLook + 0.3, 0.35],
    [tLook + 0.6, 0.35],
    [tLook + 0.7, 0],
    [tX + 1.0, 0],
    [tX + 1.1, 0.45],
    [tX + 1.5, 0.45],
    [tX + 1.6, 0.05],
  ]);
  const blinks = [tS + 0.22, tLook + 0.62, tX + 1.3];
  function controls(t) {
    if (t <= tH) return cloneControls(handover);
    const c = trunkAt(t),
      live = smoothstep(tH, tH + 0.3, t);
    const T = solver.trunk(c);
    for (const l of LEGS) Object.assign(c.legs[l], tracks[l].at(t, c, T));
    tail(c, t);
    const eb = earBack(t),
      ef = earFwd(t),
      fl = wave(t, 0.03),
      shk = win(tShake0 - 0.1, tShake0 + 0.1, tS - 0.3, tS, t);
    for (const [key, sw, s] of [
      ['earL', swL, -1],
      ['earR', swR, 1],
    ]) {
      const e = c[key],
        h = handover[key];
      e.pitch = ef - 0.7 * eb - 0.04 * Math.abs(fl);
      e.yaw = lerp(h.yaw, sw(t) + 0.3 * eb + 0.4 * shk, live);
      e.spread = lerp(h.spread, 0.35 * eb - 0.25 * shk + 0.05 * Math.max(0, fl * s), live);
      e.tip = lerp(h.tip, -0.1 * Math.max(0, fl * s) - 0.15 * eb, live);
    }
    let bl = win(tI - 0.06, tI, tE - 0.12, tE + 0.05, t);
    bl = Math.max(bl, 0.75 * win(tShake0, tShake0 + 0.1, tShake1 - 0.3, tShake1 - 0.1, t));
    for (const b of blinks) bl = Math.max(bl, bump(b, b + 0.18, t));
    c.blinkL = lerp(handover.blinkL, bl, live);
    c.blinkR = lerp(handover.blinkR, bl, live);
    c.pupil = lerp(handover.pupil, 0.4 + 0.2 * win(tH, tC, tI, tS, t), live);
    c.jaw = lerp(
      handover.jaw,
      0.06 * win(tS, tS + 0.2, tS + 0.6, tS + 0.9, t) + 0.05 * smoothstep(tGo + 0.3, tGo + 1, t),
      live,
    );
    c.shake = shakeOut(t);
    c.snow =
      smoothstep(tI, tI + 0.25, t) *
      (1 - 0.08 * smoothstep(tE - 0.1, tE + 0.3, t)) *
      (1 - 0.9 * (1 - (1 - clamp((t - tShake0 - 0.05) / 0.8, 0, 1)) ** 2));
    return c;
  }
  const dir = [F[0], F[2]];
  const noseAt = (t) => solver.point(trunkAt(t), 'head', M.nose);
  let tNoseOut = tE;
  for (let t = tOut; t < tS; t += 0.01) {
    const n = noseAt(t);
    if (n[1] > H(n[0], n[2])) {
      tNoseOut = t;
      break;
    }
  }
  const npath = [];
  let nd = 0;
  let aMax = 0;
  for (let t = tI; t <= tNoseOut + 1e-6; t += t < tIn ? 0.03 : 0.1) {
    const n = loc(noseAt(t)),
      d = Math.max(0, -n[1]);
    nd = Math.max(nd, d);
    if (t <= tIn) aMax = clamp(n[0], 0, 0.06);
    const [x, z] = xz(t <= tIn ? aMax : Math.min(aMax, n[0]));
    npath.push([t, x, z, Math.min(d, 0.31)]);
  }
  const chestAt = (t) => solver.point(trunkAt(t), 'chest', [legs.FR.root[0] - 0.04, legs.FR.root[1] - 0.02, 0]);
  let tBody = tI + 0.06;
  for (let t = tI; t < tIn + 0.2; t += 0.01)
    if (chestAt(t)[1] < gL + 0.08) {
      tBody = t;
      break;
    }
  const bpath = [];
  for (let i = 0; i < 4; i++) {
    const t = tBody + i * 0.06,
      p = loc(chestAt(t)),
      [x, z] = xz(clamp(p[0], -0.04, 0.04) - 0.01 * i);
    bpath.push([t, x, z]);
  }
  events.push({
    kind: 'impact',
    t0: tI,
    t1: tI + 0.2,
    x: lx,
    y: gL,
    z: lz,
    radius: 0.12,
    depth: 0.3,
    dir,
    strength: 1,
  });
  events.push({
    kind: 'nose',
    t0: tI,
    t1: tNoseOut,
    x: lx,
    y: gL,
    z: lz,
    radius: 0.07,
    depth: Math.min(nd, 0.31),
    dir,
    strength: 1,
    path: npath,
  });
  events.push({
    kind: 'body',
    t0: tBody,
    t1: tNoseOut - 0.1,
    x: bpath[0][1],
    y: gL,
    z: bpath[0][2],
    radius: 0.1,
    depth: 0.22,
    dir,
    strength: 1,
    path: bpath,
  });
  for (let i = 0; i < 2; i++) {
    const l = i % 2 ? 'FL' : 'FR',
      t0 = tI + 0.35 + i * 0.3,
      p = loc(chestAt(t0)),
      r = legs[l].side * 0.04,
      path = [];
    for (let j = 0; j <= 4; j++) {
      const [x, z] = xz(Math.min(p[0], 0.08) + 0.05 - j * 0.025, r);
      path.push([t0 + j * 0.035, x, z]);
    }
    events.push({
      kind: 'paw',
      leg: l,
      t0,
      t1: t0 + 0.14,
      x: path[0][1],
      y: gL,
      z: path[0][2],
      radius: 0.03,
      depth: 0.12,
      dir,
      strength: 0.7,
      path,
    });
  }
  {
    let run = [];
    const flush = () => {
      if (run.length >= 4) {
        const a = run[0],
          b = run[run.length - 1],
          d = Math.hypot(b[1] - a[1], b[2] - a[2]);
        if (d > 0.04)
          events.push({
            kind: 'tail',
            t0: a[0],
            t1: b[0],
            x: b[1],
            y: H(b[1], b[2]),
            z: b[2],
            radius: 0.05,
            depth: 0.015,
            dir: [(b[1] - a[1]) / d, (b[2] - a[2]) / d],
            strength: 0.3,
            path: run,
          });
      }
      run = [];
    };
    const tb = skel.index.tail7;
    for (let t = tH + 0.05; t < tGo + 0.5; t += 0.05) {
      const T = solver.solve(controls(t)),
        p = solver.carry(T, tb, skel.bones[tb].tail);
      if (p[1] - H(p[0], p[2]) < 0.075 && (t < tL || t > tOut)) run.push([t, p[0], p[2]]);
      else flush();
    }
    flush();
  }
  const nA = noseAt(tI - 0.01),
    nB = noseAt(tI);
  const impact = { t: tI, position: [lx, gL, lz], velocity: scale(sub(nB, nA), 100), strength: 1, radius: 0.14 };
  return { controls, events, impact, debug: { D, c0, c1, v0, pushA, a0, crouchA, crouchY, tNoseOut, segs, loc } };
}
