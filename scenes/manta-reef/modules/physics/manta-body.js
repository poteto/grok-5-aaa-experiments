import { basisFromForward, norm, cross } from '../../engine/math.js';
import * as layout from '../../scene/layout.js';
import { SLICE, wrapT, sliceManta, onRoute } from './route.js';

const SPAN = layout.MANTA_DISC_WIDTH || 3.6;
let custom = null,
  swimState = null,
  bendWings = null,
  strokeWave = null,
  leadingZ = null,
  trailingZ = null,
  BEND = null;

export async function loadPose(body) {
  custom = typeof body === 'function' ? body : null;
  BODY = null;
  if (custom || swimState) return;
  try {
    const [sw, bd, sh] = await Promise.all([
      import('../manta/swim.js'),
      import('../manta/bend.js'),
      import('../manta/shape.js'),
    ]);
    if (sw.swimState && bd.BEND && bd.bendWings && bd.strokeWave && sh.leadingZ && sh.trailingZ) {
      ({ BEND, bendWings, strokeWave } = bd);
      ({ leadingZ, trailingZ } = sh);
      swimState = sw.swimState;
      fillPose(new Float32Array((HEAD + 4 * BEND.n) * 4), 0);
    }
  } catch {
    swimState = null;
  }
}

const HEAD = 12;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function fillPose(U, t) {
  const S = swimState(t);
  const f = S.forward,
    bank = S.bank;
  let lx = f[2],
    lz = -f[0];
  const ll = Math.hypot(lx, lz) || 1;
  lx /= ll;
  lz /= ll;
  const ux = f[1] * lz,
    uy = f[2] * lx - f[0] * lz,
    uz = -f[1] * lx;
  const cb = Math.cos(bank),
    sb = Math.sin(bank);
  U.set(basisFromForward(S.position, f, [ux * cb - lx * sb, uy * cb, uz * cb - lz * sb], 1), 0);
  const q = S.phase,
    g = S.hold,
    glide = S.glide,
    flapW = 1 - glide;
  const cs = TAU * (q - 0.1);
  const pitchUp = Math.sin(cs) * 0.055 * flapW;
  const heave = -0.04 * strokeWave(q - 0.1, g) * flapW;
  U[16] = heave;
  U[17] = -pitchUp;
  U[18] = -S.turn * 0.03;
  U[19] = 0;
  bendWings(U, HEAD * 4, {
    phase: q,
    hold: g,
    glide,
    glideV: 0.56,
    turn: clamp(S.turn / 0.3, -1, 1),
    loopA: TAU * S.u,
  });
  return S;
}

function wingAt(U, ax, side) {
  const STEP = (BEND.x1 - BEND.x0) / (BEND.n - 1);
  const f = clamp((ax - BEND.x0) / STEP, 0, BEND.n - 1);
  const i = Math.min(Math.floor(f), BEND.n - 2),
    t = f - i;
  const k = (HEAD + (side >= 0 ? 0 : 2 * BEND.n) + 2 * i) * 4;
  const o = new Array(8);
  for (let c = 0; c < 8; c++) o[c] = U[k + c] + (U[k + 8 + c] - U[k + c]) * t;
  return o;
}
const rotX = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
};
const bodyPos = (U, p) => {
  const q = rotX([p[0] + U[18] * p[2] * p[2], p[1], p[2]], U[17]);
  q[1] += U[16];
  return q;
};
const toWorld = (U, p) => [
  U[0] * p[0] + U[4] * p[1] + U[8] * p[2] + U[12],
  U[1] * p[0] + U[5] * p[1] + U[9] * p[2] + U[13],
  U[2] * p[0] + U[6] * p[1] + U[10] * p[2] + U[14],
];

function deformLocal(U, p) {
  const ax = Math.abs(p[0]),
    side = p[0] >= 0 ? 1 : -1;
  if (ax <= BEND.x0) return { p: bodyPos(U, p), n: rotX([0, 1, 0], U[17]) };
  const A = wingAt(U, ax, side),
    B = wingAt(U, ax + 0.04, side);
  const cl = Math.hypot(A[2], A[3]),
    cx = A[2] / cl,
    cz = A[3] / cl;
  const dz = p[2] - A[6];
  const upx = -cz * side,
    upy = cx,
    spx = cx * side,
    spy = cz;
  const lift = (A[4] + A[7] * dz) * dz,
    tw = A[4] + 2 * A[7] * dz,
    h = lift + p[1];
  const q = [A[0] * side + upx * h, A[1] + upy * h, p[2] + A[5] - 0.5 * A[4] * A[4] * dz];
  const dzb = p[2] - B[6];
  const slope = (((B[4] + B[7] * dzb) * dzb - lift) / 0.04) * side;
  const tx = norm([spx * side + upx * slope, spy * side + upy * slope, 0]),
    tz = norm([upx * tw, upy * tw, 1]);
  return { p: bodyPos(U, q), n: rotX(norm(cross(tz, tx)), U[17]) };
}
const deformWorld = (U, p) => ({ p: toWorld(U, deformLocal(U, p).p) });

const V3 = (a) => [a[0], a[1], a[2]];
let BODY = null;
onRoute(() => {
  BODY = null;
  ALL = null;
});

function table() {
  if (BODY) return BODY;
  const N = Math.round(SLICE * 20),
    tab = [],
    U = swimState && !custom ? new Float32Array((HEAD + 4 * BEND.n) * 4) : null;
  for (let k = 0; k < N; k++) {
    const t = k / 20;
    if (custom) {
      const b = custom(t) || {};
      const m = b.pos ? null : sliceManta(t);
      const fwd = b.fwd || b.forward || m?.forward || [0, 0, -1];
      tab.push({
        ...b,
        pos: V3(b.pos || b.position || m.position),
        fwd: V3(fwd),
        up: V3(b.up || [0, 1, 0]),
        ...(b.radii || b.span ? {} : { span: SPAN }),
      });
    } else if (U) {
      const S = fillPose(U, t);
      tab.push({ pos: S.position.slice(0, 3), fwd: [U[8], U[9], U[10]], up: [U[4], U[5], U[6]], span: SPAN });
    } else {
      const m = sliceManta(t),
        f = norm(V3(m.forward)),
        r = norm(cross(f, [0, 1, 0]));
      tab.push({ pos: V3(m.position), fwd: f, up: cross(r, f), span: SPAN });
    }
  }
  BODY = tab.map((b, k) => {
    if (b.vel) return b;
    const a = tab[(k + N - 1) % N].pos,
      c = tab[(k + 1) % N].pos;
    return { ...b, vel: [0, 1, 2].map((e) => (c[e] - a[e]) * 10) };
  });
  return BODY;
}
export function bodyAt(t) {
  const B = table();
  return B[Math.round(wrapT(t) * 20) % B.length];
}

export function mantaSkin(t) {
  const out = [];
  if (custom && typeof custom.skin === 'function') return Float32Array.from(custom.skin(t));
  if (swimState && !custom) {
    const U = new Float32Array((HEAD + 4 * BEND.n) * 4);
    fillPose(U, t);
    for (let i = 0; i <= 14; i++) {
      const x = -1.75 + 0.25 * i || 1e-3,
        a = leadingZ(Math.abs(x)),
        b = trailingZ(Math.abs(x));
      for (const u of [0.1, 0.5, 0.9]) out.push(...deformWorld(U, [x, 0, a + (b - a) * u]).p);
    }
  } else {
    const b = bodyAt(t),
      f = norm(b.fwd),
      r = norm(cross(f, b.up)),
      R = b.radii || [b.span * 0.49, 0.3, b.span * 0.25];
    for (let i = 0; i <= 14; i++) {
      const x = -1 + i / 7,
        h = R[2] * Math.sqrt(Math.max(0.02, 1 - x * x));
      for (const u of [-0.8, 0, 0.8]) for (let c = 0; c < 3; c++) out.push(b.pos[c] + r[c] * x * R[0] + f[c] * u * h);
    }
  }
  return Float32Array.from(out);
}

let MATES = [],
  ALL = null;
export function loadCompanions(shared = {}) {
  const given = shared.physicsBodies;
  MATES = given ? [].concat(given).filter((f) => typeof f === 'function') : [];
  ALL = null;
  return MATES.length;
}
export const companions = () => MATES.length;
const idx = (t, n) => Math.round(wrapT(t) * 20) % n;
const withVel = (tab) =>
  tab.map((b, k) => {
    if (b.vel) return b;
    const N = tab.length,
      back = tab[(k + N - 1) % N].pos,
      next = tab[(k + 1) % N].pos,
      far = (q) => Math.hypot(q[0] - b.pos[0], q[1] - b.pos[1], q[2] - b.pos[2]) > 0.5;
    const a = far(back) ? b.pos : back,
      c = far(next) ? b.pos : next,
      rate = a === b.pos || c === b.pos ? 20 : 10;
    return { ...b, vel: [0, 1, 2].map((e) => (c[e] - a[e]) * rate) };
  });
function mateTables() {
  if (ALL) return ALL;
  const lead = table();
  const tabs = MATES.map((fn) =>
    withVel(
      lead.map((L, k) => {
        const b = fn(k / 20) || {},
          sp = b.span || fn.span || SPAN * (b.scale || 1);
        const o = {
          pos: V3(b.pos || b.position),
          fwd: V3(b.fwd || b.forward || L.fwd),
          up: V3(b.up || [0, 1, 0]),
          span: sp,
          radii: b.radii ? V3(b.radii) : [0.56 * sp, 0.26 * sp, 0.4 * sp],
          offset: b.offset ?? (b.radii ? 0 : -0.05 * sp),
        };
        if (b.vel) o.vel = V3(b.vel);
        return o;
      }),
    ),
  );
  return (ALL = lead.map((b, k) => [b, ...tabs.map((x) => x[k])]));
}

export function bodiesAt(t) {
  if (!MATES.length) return bodyAt(t);
  const A = mateTables();
  return A[idx(t, A.length)];
}
export const companionAt = (i, t) => {
  const A = mateTables();
  return A[idx(t, A.length)][i + 1];
};
const SKINS = new Map();
export function companionSkin(i, t) {
  const fn = MATES[i];
  if (typeof fn.skin === 'function') {
    let m = SKINS.get(fn);
    if (!m) SKINS.set(fn, (m = new Map()));
    let s = m.get(t);
    if (!s) {
      if (m.size > 600) m.clear();
      m.set(t, (s = Float32Array.from(fn.skin(t))));
    }
    return s;
  }
  const b = companionAt(i, t),
    out = [],
    f = norm(b.fwd),
    r = norm(cross(f, b.up)),
    R = [b.span * 0.49, 0.3, b.span * 0.25];
  for (let k = 0; k <= 14; k++) {
    const x = -1 + k / 7,
      h = R[2] * Math.sqrt(Math.max(0.02, 1 - x * x));
    for (const u of [-0.8, 0, 0.8]) for (let c = 0; c < 3; c++) out.push(b.pos[c] + r[c] * x * R[0] + f[c] * u * h);
  }
  return Float32Array.from(out);
}

export function companionGap(p) {
  let g = 6;
  for (let i = 0; i < MATES.length; i++)
    for (let t = 0; t < SLICE; t += 0.25) {
      const b = companionAt(i, t),
        x = p[0] - b.pos[0],
        y = p[1] - b.pos[1],
        z = p[2] - b.pos[2];
      if (x * x + y * y + z * z > 64) continue;
      const f = b.fwd,
        u = b.up,
        r = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]],
        d = (a) => x * a[0] + y * a[1] + z * a[2];
      const qx = Math.max(0, Math.abs(d(r)) - b.radii[0] * 0.9),
        qy = Math.max(0, Math.abs(d(u)) - b.radii[1] * 0.8),
        qz = Math.max(0, Math.abs(d(f)) - b.radii[2] * 0.7);
      g = Math.min(g, Math.hypot(qx, qy, qz));
    }
  return g;
}
