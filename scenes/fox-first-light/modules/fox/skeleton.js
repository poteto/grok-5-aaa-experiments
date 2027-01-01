import { add, sub, scale, norm, len, cross } from '../../engine/math.js';
import { HEAD_MARKS as HM, HEAD_PITCH } from './head_marks.js';

export const SEG = {
  humerus: 0.124,
  radius: 0.117,
  metacarpus: 0.058,
  femur: 0.13,
  tibia: 0.142,
  metatarsus: 0.106,
  toe: 0.038,
};
export const BALL_Y = 0.019;

const down = (p, L, a, dz = 0) => [p[0] + L * Math.sin(a), p[1] - L * Math.cos(a), p[2] + dz];
const mirror = (p, s) => [p[0], p[1], s === 'L' ? -p[2] : p[2]];

export function buildSkeleton() {
  const aF = 0.55,
    aT = -0.7,
    aM = 0.14;
  const hipY = BALL_Y + SEG.femur * Math.cos(aF) + SEG.tibia * Math.cos(aT) + SEG.metatarsus * Math.cos(aM);
  const hip = [-0.178, hipY, 0.041];
  const stifle = down(hip, SEG.femur, aF, 0.006);
  const hock = down(stifle, SEG.tibia, aT, -0.006);
  const hball = down(hock, SEG.metatarsus, aM, -0.001);
  const htoe = add(hball, [SEG.toe, -0.01, 0]);
  const aH = -0.55,
    aR = 0.16,
    aC = 0.24;
  const shY = BALL_Y + SEG.humerus * Math.cos(aH) + SEG.radius * Math.cos(aR) + SEG.metacarpus * Math.cos(aC);
  const shoulder = [0.162, shY, 0.042];
  const elbow = down(shoulder, SEG.humerus, aH, 0);
  const wrist = down(elbow, SEG.radius, aR, -0.002);
  const fball = down(wrist, SEG.metacarpus, aC, 0);
  const ftoe = add(fball, [SEG.toe, -0.01, 0]);
  const scap = add(shoulder, [-0.058, 0.082, -0.01]);
  const y0 = hipY - 0.004,
    y1 = shY + 0.04;
  const spine = [];
  for (let i = 0; i <= 5; i++) {
    const u = i / 5;
    spine.push([hip[0] + (shoulder[0] - 0.004 - hip[0]) * u, y0 + (y1 - y0) * u + 0.01 * Math.sin(Math.PI * u), 0]);
  }
  const neck = [spine[5]];
  for (let i = 0; i < 3; i++) {
    const a = 0.42 + i * 0.1;
    neck.push(add(neck[i], [0.041 * Math.cos(a), 0.041 * Math.sin(a), 0]));
  }
  const atlas = neck[3],
    c = Math.cos(HEAD_PITCH),
    s = Math.sin(HEAD_PITCH);
  const headPoint = (u, v, w = 0) => [atlas[0] + u * c - v * s, atlas[1] + u * s + v * c, w];
  const headDir = (u, v, w = 0) => norm([u * c - v * s, u * s + v * c, w]);
  const toHead = (x, y, z) => {
    const dx = x - atlas[0],
      dy = y - atlas[1];
    return [dx * c + dy * s, -dx * s + dy * c, z];
  };
  const bones = [],
    index = {};
  const bone = (name, parent, head, tail) => {
    index[name] = bones.length;
    bones.push({ name, parent: parent ? index[parent] : -1, head, tail, len: len(sub(tail, head)) });
  };
  const SP = ['pelvis', 'spine1', 'spine2', 'spine3', 'chest'];
  SP.forEach((n, i) => bone(n, i ? SP[i - 1] : null, spine[i], spine[i + 1]));
  ['neck1', 'neck2', 'neck3'].forEach((n, i) => bone(n, i ? 'neck' + i : 'chest', neck[i], neck[i + 1]));
  const nose = headPoint(...HM.nose);
  bone('head', 'neck3', atlas, nose);
  bone('jaw', 'head', headPoint(...HM.jawHinge), headPoint(...HM.jawTip));
  const eye = {},
    gaze = {},
    lidAxis = {},
    ear = {};
  for (const sd of ['R', 'L']) {
    eye[sd] = mirror(headPoint(...HM.eye), sd);
    gaze[sd] = mirror(headDir(...HM.gaze), sd);
    lidAxis[sd] = norm(cross([0, 1, 0], gaze[sd]));
    ear[sd] = [HM.earBase, HM.earMid, HM.earTip].map((p) => mirror(headPoint(...p), sd));
    bone('eye' + sd, 'head', eye[sd], add(eye[sd], scale(gaze[sd], 0.02)));
    bone('lid' + sd, 'head', eye[sd], add(add(eye[sd], scale(gaze[sd], 0.012)), [0, 0.008, 0]));
    bone('ear' + sd, 'head', ear[sd][0], ear[sd][1]);
    bone('earTip' + sd, 'ear' + sd, ear[sd][1], ear[sd][2]);
  }
  const fore = { scap, shoulder, elbow, wrist, ball: fball, toe: ftoe };
  const hind = { hip, stifle, hock, ball: hball, toe: htoe };
  for (const sd of ['R', 'L']) {
    const j = (k) => mirror(fore[k], sd);
    bone('scapula' + sd, 'chest', j('scap'), j('shoulder'));
    bone('humerus' + sd, 'scapula' + sd, j('shoulder'), j('elbow'));
    bone('radius' + sd, 'humerus' + sd, j('elbow'), j('wrist'));
    bone('metacarpus' + sd, 'radius' + sd, j('wrist'), j('ball'));
    bone('ftoe' + sd, 'metacarpus' + sd, j('ball'), j('toe'));
  }
  for (const sd of ['R', 'L']) {
    const j = (k) => mirror(hind[k], sd);
    bone('femur' + sd, 'pelvis', j('hip'), j('stifle'));
    bone('tibia' + sd, 'femur' + sd, j('stifle'), j('hock'));
    bone('metatarsus' + sd, 'tibia' + sd, j('hock'), j('ball'));
    bone('htoe' + sd, 'metatarsus' + sd, j('ball'), j('toe'));
  }
  const tail = [[hip[0] - 0.05, y0 + 0.008, 0]];
  for (let i = 0; i < 8; i++) {
    const a = 0.22 + 0.015 * i;
    tail.push(add(tail[i], [-0.046 * Math.cos(a), -0.046 * Math.sin(a), 0]));
    bone('tail' + i, i ? 'tail' + (i - 1) : 'pelvis', tail[i], tail[i + 1]);
  }
  const legs = {};
  for (const l of ['FL', 'FR', 'HL', 'HR']) {
    const f = l[0] === 'F',
      sd = l[1],
      src = f ? fore : hind,
      joints = {};
    for (const k in src) joints[k] = mirror(src[k], sd);
    const chain = (
      f ? ['scapula', 'humerus', 'radius', 'metacarpus', 'ftoe'] : ['femur', 'tibia', 'metatarsus', 'htoe']
    ).map((n) => index[n + sd]);
    legs[l] = {
      name: l,
      fore: f,
      side: sd === 'R' ? 1 : -1,
      joints,
      chain,
      sole: [joints.ball[0] + 0.014, 0, joints.ball[2]],
    };
  }
  return {
    bones,
    index,
    names: bones.map((b) => b.name),
    spine,
    neck,
    tail,
    atlas,
    fore,
    hind,
    legs,
    headPoint,
    headDir,
    toHead,
    marks: {
      nose,
      mouth: headPoint(...HM.mouth),
      head: headPoint(...HM.center),
      com: [(hip[0] + shoulder[0]) / 2 + 0.012, (y0 + y1) / 2 - 0.03, 0],
      eye,
      gaze,
      lidAxis,
      ear,
      eyeRadius: HM.eyeRadius,
      lidClose: HM.lidClose,
    },
  };
}
