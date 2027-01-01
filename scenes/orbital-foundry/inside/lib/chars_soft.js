import * as A from './api.js';
import { softBody, tuneOf, STRIDE, MAX_CONTACTS, PRESETS } from './chars_press.js';
import { jointHelpers } from './chars_joints.js';
export { softBody, pressDeformer, PRESETS } from './chars_press.js';
export { jointHelpers, findLimbs } from './chars_joints.js';
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);

const BODIES = 8,
  HEAD = 2 + 3 * BODIES,
  BLOCK = HEAD + MAX_CONTACTS * (STRIDE / 4);
/*                                            */
export const pressRoom = (C) => (C.softPress ? 2 * BLOCK : 0);
const VARIANTS = new WeakMap();
/*                                                                                        */
export function withSoft(C, o = {}, cfg = {}) {
  const src = C.src || {};
  const jh = o.jointHelpers ?? src.jointHelpers ?? cfg.jointHelpers ?? globalThis.__cfg?.characters?.jointHelpers;
  let pr = o.press ?? src.press;
  if (
    pr &&
    (!list(pr).length ||
      !list(pr).every(
        (s) =>
          s === true ||
          (typeof s === 'string' && PRESETS[s]) ||
          (s && typeof s === 'object' && (s.preset || s.parts || s.keep != null)),
      ))
  )
    pr = null;
  if ((!jh && !pr) || C.softDone) return C;
  const key = JSON.stringify([jh || 0, pr || 0]);
  let m = VARIANTS.get(C);
  if (!m) VARIANTS.set(C, (m = new Map()));
  if (m.has(key)) return m.get(key);
  let out = { ...C, softDone: true };
  if (jh && !C.cache && C.bones.length > 3) out = addHelpers(out, jh === true ? {} : jh);
  if (pr)
    try {
      out.softPress = makePress(out, pr);
    } catch (e) {
      console.warn(`characters: ${C.name}: no soft press: ${e.message}`);
    }
  m.set(key, out);
  return out;
}
function addHelpers(C, o) {
  const known = new Map(list(C.solver?.bones).map((b) => [b.name, b]));
  const bones = C.bones.map((b) => {
    const k = known.get(b.name);
    return k?.type ? { ...b, type: k.type, of: k.of } : b;
  });
  let H;
  try {
    H = jointHelpers({ positions: C.P, indices: C.I, joints: C.J, weights: C.W, bones }, o);
  } catch (e) {
    console.warn(`characters: ${C.name}: no joint helpers: ${e.message}`);
    return C;
  }
  if (!H.helpers) return C;
  const nb = C.bones.length,
    all = C.bones.slice();
  for (const b of H.data.bones.slice(nb)) {
    const inv = A.m4id();
    inv[12] = -b.at[0];
    inv[13] = -b.at[1];
    inv[14] = -b.at[2];
    all.push({ name: b.name, parent: b.parent, at: b.at, inv, helper: true, of: b.of });
  }
  const reach = new Float32Array(all.length);
  reach.set(C.reach);
  for (let i = 0; i < C.n; i++)
    for (let q = 0; q < C.K; q++) {
      const b = H.data.joints[i * C.K + q];
      if (b < nb || H.data.weights[i * C.K + q] <= 0.05) continue;
      const a = all[b].at;
      reach[b] = Math.max(reach[b], Math.hypot(C.P[i * 3] - a[0], C.P[i * 3 + 1] - a[1], C.P[i * 3 + 2] - a[2]));
    }
  return {
    ...C,
    bones: all,
    bIndex: new Map(all.map((b, i) => [b.name, i])),
    J: Uint16Array.from(H.data.joints),
    W: H.data.weights,
    reach,
    body: null,
    jointHelp: H,
    plain: { ...C, body: null },
  };
}
/*                                                                      */
export function driveHelpers(C, S) {
  return C.jointHelp ? C.jointHelp.skin(S, S) : S;
}
const matches = (name, pats) =>
  list(pats).some((p) =>
    p instanceof RegExp ? p.test(name) : p.endsWith('*') ? name.startsWith(p.slice(0, -1)) : name === p,
  );
function makePress(C, spec) {
  const specs = list(spec).slice(0, BODIES),
    bodies = [],
    of = new Uint8Array(C.n),
    dirs = new Float32Array(C.n * 3),
    amt = new Float32Array(C.n);
  for (const s of specs) {
    const T = tuneOf(s === true ? 'bag' : s);
    const on = C.parts.map((p) => +p.soft > 0 && (!T.parts || matches(p.name, T.parts)));
    const I = [];
    for (let t = 0; t < C.I.length; t += 3)
      if (on[C.tPart[t / 3]] && !of[C.I[t]]) I.push(C.I[t], C.I[t + 1], C.I[t + 2]);
    if (!I.length) continue;
    const soft = new Float32Array(C.n);
    for (let i = 0; i < C.n; i++) soft[i] = on[C.owner[i]] ? Math.min(1, +C.parts[C.owner[i]].soft) : 0;
    const body = softBody({ positions: C.P, normals: C.N, indices: Uint32Array.from(I), softness: soft }, T);
    let bone = T.bone != null ? (typeof T.bone === 'number' ? T.bone : (C.bIndex.get(T.bone) ?? -1)) : -1;
    if (bone < 0) {
      const acc = new Float64Array(C.bones.length);
      for (const v of I) for (let q = 0; q < C.K; q++) acc[C.J[v * C.K + q]] += C.W[v * C.K + q];
      bone = acc.indexOf(Math.max(...acc));
    }
    bodies.push({ body, bone, T });
    for (let i = 0; i < C.n; i++)
      if (body.used[i] && !of[i]) {
        of[i] = bodies.length;
        amt[i] = body.softness[i];
        for (let k = 0; k < 3; k++) dirs[i * 3 + k] = body.dirs[i * 3 + k];
      }
  }
  return bodies.length ? { bodies, of, dirs, amt } : null;
}
/*                                                      */
function contactsOf(s) {
  const L = list(s.contacts);
  if (!L.length) return L;
  const inv = A.m4inv(s.local || s.m),
    k = 1 / (Math.hypot(s.m[0], s.m[1], s.m[2]) || 1);
  return L.filter((c) => c && (c.at || c.a || c.center || c.c)).map((c) => {
    const a = c.at || c.a || c.center || c.c,
      b = c.to || c.b || a,
      r = c.radius ?? c.r ?? 0.05;
    return c.world
      ? {
          a: A.m4p(inv, a),
          b: A.m4p(inv, b),
          r: r * k,
          n: c.n && A.m4d(inv, c.n),
          w: c.strength ?? c.w ?? 1,
          max: c.depth != null ? c.depth * k : undefined,
        }
      : { a, b, r, n: c.n, w: c.strength ?? c.w ?? 1, max: c.depth };
  });
}
const still = (m) =>
  Math.abs(m[0] - 1) + Math.abs(m[5] - 1) + Math.abs(m[10] - 1) + Math.abs(m[12]) + Math.abs(m[13]) + Math.abs(m[14]) <
  1e-7;
function solveState(C, s) {
  if (s.softPress) return s.softPress;
  const L = contactsOf(s);
  return (s.softPress = C.softPress.bodies.map(({ body, bone }) => {
    if (!L.length) return { count: 0 };
    const M = s.S && bone >= 0 ? s.S.subarray(bone * 16, bone * 16 + 16) : null;
    if (!M || still(M)) return body.solve(L);
    const inv = A.m4inv(M),
      k = 1 / (Math.hypot(M[0], M[1], M[2]) || 1);
    return {
      ...body.solve(
        L.map((c) => ({
          ...c,
          a: A.m4p(inv, c.a),
          b: A.m4p(inv, c.b),
          r: c.r * k,
          n: c.n && A.m4d(inv, c.n),
          max: c.max != null ? c.max * k : undefined,
        })),
      ),
      inv,
    };
  }));
}
/*                                                                                    */
export function uploadPress(C, a, b, pre, D, base) {
  let total = 0;
  [a, b].forEach((s, j) => {
    const o = base + j * BLOCK;
    D.fill(0, o * 4, (o + 2) * 4);
    let n = 0;
    solveState(C, s).forEach((f, i) => {
      const cnt = Math.min(f.count, MAX_CONTACTS - n);
      if (!cnt) return;
      let m = f.inv || A.m4id();
      if (j && pre) m = A.m4mul(m, A.m4inv(pre));
      for (let r = 0; r < 3; r++) D.set([m[r], m[4 + r], m[8 + r], m[12 + r]], (o + 2 + 3 * i + r) * 4);
      D[o * 4 + i * 2] = n;
      D[o * 4 + i * 2 + 1] = cnt;
      D.set(f.data.subarray(0, cnt * STRIDE), (o + HEAD) * 4 + n * STRIDE);
      n += cnt;
    });
    total += n;
  });
  return total;
}
