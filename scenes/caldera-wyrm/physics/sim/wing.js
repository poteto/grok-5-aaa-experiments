import { G, clamp, mix, sstep, add, sub, mul, madd, dot, cross, len, norm, fin, qrot } from '../solver/common.js';

const HZ = 24,
  DT = 1 / HZ;
const MARGIN = 0.1;
const MAX_BEND = 1.5;
const MAX_SCRAPES = 80;
const UP = [0, 1, 0];
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);
const safe3 = (v, d = [0, 0, 0]) => (fin(v) ? [v[0], v[1], v[2]] : [d[0], d[1], d[2]]);
const attempt = (f, d) => {
  try {
    const r = f();
    return r === undefined ? d : r;
  } catch (e) {
    return d;
  }
};

function sideOf(name) {
  const s = String(name);
  let m = s.match(/left|right/i);
  if (m) return [m[0].toLowerCase() === 'left' ? 0 : 1, s.replace(m[0], '')];
  const pats = [
    /^(.*?)[._\-:\s]([lLrR])([._\-:\s]?\d*|[._\-:\s].*)$/,
    /^([lLrR])[._\-:\s](.*)$()/,
    /^(.*[a-z0-9])([LR])([._\-]?\d*)$/,
    /^([LR])([A-Z_].*)$()/,
    /^([LR])(_)(.*)$/,
    /^(.*[A-Z0-9])([lr])()$/,
  ];
  for (let k = 0; k < pats.length; k++) {
    m = s.match(pats[k]);
    if (!m) continue;
    const pre = k === 1 || k === 3 || k === 4,
      c = pre ? m[1] : m[2];
    return [/l/i.test(c) ? 0 : 1, pre ? m[2] + m[3] : m[1] + m[3]];
  }
  return [-1, s];
}
const RE_WRIST = /wrist|carpus|carpals?(?![a-z]*meta)|^hand|hand$|manus|knuckle/i;
const RE_FOREARM = /forearm|radius|ulna|lowerarm|lower[_ ]?arm/i;
const RE_EXCL =
  /claw|thumb|talon|alula|pollex|spur|spike|walk|stand|support|pad|palm|hook|nail|hallux|knuckle|wrist|grasp|grip|toe/i;
const RE_FINGER = /finger|digit|phalan|phalanx|metacarp|spar|^f\d|^d\d|^wf?\d|^fg\d|ray|strut|pinion|wing[_.: -]?rib/i;
const RE_ARM =
  /humerus|forearm|radius|ulna|upperarm|upper[_ ]?arm|lowerarm|elbow|shoulder|^arm|arm$|clavic|scapul|wing/i;
const RE_BODY =
  /pelvis|spine|chest|belly|thorax|torso|body|hip|thigh|femur|shin|tibia|calf|leg|foot|feet|ankle|knee|toe|tars|root|neck|tail/i;

export function simulateWings(C, I, opts = {}) {
  C = C || {};
  I = I || {};
  opts = opts || {};
  const perch = I.perch || {},
    perchP = safe3(perch.position),
    perchF = norm([...safe3(perch.forward, [1, 0, 0])]);
  const perchR = safe3(perch.right, norm(cross(perchF, UP), [0, 0, 1]));
  const gIn = typeof opts.ground === 'function' ? opts.ground : () => perchP[1];
  const g0 = (x, z) => num(gIn(x, z), perchP[1]);
  const nIn = typeof opts.groundNormal === 'function' ? opts.groundNormal : null;
  const n0 = (x, z) => {
    let n = nIn ? nIn(x, z) : null;
    if (!fin(n)) n = [g0(x - 0.5, z) - g0(x + 0.5, z), 1, g0(x, z - 0.5) - g0(x, z + 0.5)];
    n = norm(n);
    return n[1] < 0.3 ? norm([n[0], Math.max(0.3, len([n[0], 0, n[2]]) * 0.35), n[2]]) : n;
  };
  let gLate = null;
  const gNow = (x, z, t) => (gLate ? num(gLate(x, z, t), NaN) : g0(x, z));
  const duration = num(I.duration, 30) > 0 ? num(I.duration, 30) : 30;
  const TD = Number.isFinite(I.TD) ? I.TD : null,
    TO = TD == null ? null : Number.isFinite(I.TO) ? I.TO : duration;
  const mass = I.mass > 0 && Number.isFinite(I.mass) ? I.mass : C.mass > 0 ? C.mass : 5000;
  const body = I.body && typeof I.body.at === 'function' ? I.body : null,
    bbuf = new Float32Array(24);
  const frame = (t) => {
    if (body) {
      const b = attempt(() => body.at(t, bbuf), null);
      if (b) {
        const q = (k) => [b[k], b[k + 1], b[k + 2]],
          p = q(0);
        if (fin(p)) {
          const f = norm(safe3(q(6)), [1, 0, 0]),
            u = norm(safe3(q(9))),
            r = norm(safe3(q(12)), [0, 0, 1]);
          return { p, f, u, r, tip: [fin(q(15)) ? q(15) : madd(p, r, -15), fin(q(18)) ? q(18) : madd(p, r, 15)] };
        }
      }
    }
    const p = add(perchP, [0, 4.4, 0]);
    return { p, f: perchF, u: UP, r: perchR, tip: [madd(p, perchR, -8), madd(p, perchR, 8)] };
  };
  const axisFor = (dir, F, s) => {
    const out = madd(mul(F.r, s ? 1 : -1), F.f, -0.6),
      fb = norm(cross([out[0], 0, out[2]], UP), [1, 0, 0]);
    return norm(cross([dir[0], 0, dir[2]], UP), fb);
  };
  let segs = [];
  const scrapes = [];
  const bakeAll = () => bake(C, I, { g0, n0, frame, axisFor, TD, TO, duration, mass, scrapes });
  if (TD != null) segs = opts.strict ? bakeAll() : attempt(bakeAll, []);
  if (!segs.length) scrapes.length = 0;
  const locate = (t) => {
    for (const S of segs)
      if (t >= S.t0 && t <= S.t1) {
        const x = (t - S.t0) * HZ,
          i = Math.min(S.n - 2, Math.max(0, Math.floor(x)));
        return { S, i, u: clamp(x - i) };
      }
    return null;
  };
  function wingContact(t) {
    t = num(+t, 0);
    const L = locate(t),
      F = L ? null : frame(t);
    return [0, 1].map((s) => {
      let o;
      if (L && L.S.side[s]) {
        const d = L.S.side[s].d,
          a = L.i * K,
          b = a + K,
          u = L.u;
        const f1 = (k) => d[a + k] + (d[b + k] - d[a + k]) * u,
          f3 = (k) => [f1(k), f1(k + 1), f1(k + 2)];
        o = {
          contact: f1(0),
          penetration: Math.max(0, f1(1)),
          lift: f1(2),
          bend: f1(3),
          slack: f1(4),
          force: f1(5),
          point: f3(6),
          normal: norm(f3(9)),
          pivot: f3(12),
          axis: norm(f3(15), [1, 0, 0]),
          drag: f3(18),
        };
        if (o.lift < o.penetration) o.lift = o.penetration;
      } else if (L) {
        o = fallbackEntry((L.F ||= frame(t)), s);
      } else {
        o = fallbackEntry(F, s);
        for (const S of segs) {
          const W = S.side[s];
          if (!W) continue;
          const gap = t < S.t0 ? S.t0 - t : t - S.t1;
          if (gap >= 1) continue;
          const w = 1 - sstep(0, 1, gap),
            a = (t < S.t0 ? 0 : S.n - 1) * K,
            d = W.d,
            mixv = (v, k) => [mix(v[0], d[a + k], w), mix(v[1], d[a + k + 1], w), mix(v[2], d[a + k + 2], w)];
          o.point = mixv(o.point, 6);
          o.pivot = mixv(o.pivot, 12);
          const ax = [d[a + 15], d[a + 16], d[a + 17]];
          o.axis = turnAxis(o.axis, ax, w);
        }
      }
      let gy = gNow(o.point[0], o.point[2], t);
      if (!Number.isFinite(gy)) gy = g0(o.point[0], o.point[2]);
      o.point[1] = gy;
      if (!L || !L.S.side[s]) o.normal = n0(o.point[0], o.point[2]);
      return {
        contact: o.contact,
        point: o.point,
        normal: o.normal,
        ground: gy,
        penetration: o.penetration,
        lift: o.lift,
        offset: mul(o.normal, o.lift),
        bend: o.bend,
        pivot: o.pivot,
        axis: o.axis,
        drag: o.drag,
        slack: o.slack,
        force: o.force,
      };
    });
  }
  function fallbackEntry(F, s) {
    let r = sub(F.tip[s], F.p);
    if (len(r) > 25) r = mul(norm(r), 15);
    const pivot = madd(madd(F.p, r, 0.45), F.f, 2.5),
      pt = madd(F.p, r, 0.8);
    return {
      contact: 0,
      penetration: 0,
      lift: 0,
      bend: 0,
      slack: 0,
      force: 0,
      point: pt,
      normal: [0, 1, 0],
      pivot,
      axis: axisFor(sub(pt, pivot), F, s),
      drag: [0, 0, 0],
    };
  }
  function wingOffsets(t) {
    const out = {},
      L = locate(num(+t, 0));
    if (!L) return out;
    for (const W of L.S.side) {
      if (!W || !W.off) continue;
      const m = W.names.length * 3,
        a = L.i * m,
        b = a + m,
        d = W.off,
        u = L.u,
        v = new Array(m);
      let any = false;
      for (let k = 0; k < m; k++) {
        v[k] = d[a + k] + (d[b + k] - d[a + k]) * u;
        if (Math.abs(v[k]) > 1e-5) any = true;
        else v[k] = 0;
      }
      if (any) for (let j = 0; j < W.names.length; j++) out[W.names[j]] = [v[j * 3], v[j * 3 + 1], v[j * 3 + 2]];
    }
    return out;
  }
  function setGround(fn) {
    gLate = typeof fn === 'function' ? fn : null;
  }
  function wingClear(p, t, margin = 0.12) {
    const x = num(p ? +p[0] : NaN),
      y = num(p ? +p[1] : NaN),
      z = num(p ? +p[2] : NaN);
    margin = Math.max(0, num(margin == null ? 0.12 : +margin, 0.12));
    let g = gNow(x, z, num(+t, 0));
    if (!Number.isFinite(g)) g = g0(x, z);
    const fl = g + margin,
      h = y - fl,
      knee = Math.max(0.25, 2.5 * margin);
    if (h >= knee) return [x, y, z];
    return [x, fl + knee * Math.exp((h - knee) / knee), z];
  }
  return { wingContact, wingOffsets, setGround, wingClear, scrapes };
}

const K = 21;

function turnAxis(a, b, w) {
  const A = Math.atan2(a[2], a[0]);
  let d = Math.atan2(b[2], b[0]) - A;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return [Math.cos(A + d * w), 0, Math.sin(A + d * w)];
}

function envelope(req, lead = 0.16, rel = 0.35, hold = 1) {
  const n = req.length,
    out = new Float64Array(n),
    A = Math.max(1, Math.round(lead * HZ)),
    R = Math.max(1, Math.round(rel * HZ));
  const w = (k, L) => (k <= hold ? 1 : 1 - sstep(0, 1, (k - hold) / L));
  const wa = [],
    wr = [];
  for (let k = 0; k <= hold + A; k++) wa.push(w(k, A));
  for (let k = 0; k <= hold + R; k++) wr.push(w(k, R));
  let any = false;
  for (let i = 0; i < n; i++) {
    const v = req[i];
    if (!(v > 0)) continue;
    any = true;
    for (let k = 0; k < wa.length && i - k >= 0; k++) {
      const e = v * wa[k];
      if (e > out[i - k]) out[i - k] = e;
    }
    for (let k = 1; k < wr.length && i + k < n; k++) {
      const e = v * wr[k];
      if (e > out[i + k]) out[i + k] = e;
    }
  }
  if (!any) return out;
  const R2 = 1,
    dil = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let k = -R2; k <= R2; k++) {
      const j = i + k;
      if (j >= 0 && j < n && out[j] > m) m = out[j];
    }
    dil[i] = m;
  }
  for (let i = 0; i < n; i++) {
    let s = 0,
      ws = 0;
    for (let k = -R2; k <= R2; k++) {
      const j = clamp(i + k, 0, n - 1),
        g = 3 - Math.abs(k);
      s += dil[j] * g;
      ws += g;
    }
    out[i] = Math.max(out[i], s / ws);
  }
  return out;
}
function blur(x, sec, stride = 1) {
  const r = Math.max(1, Math.round(sec * HZ)),
    n = x.length / stride;
  let a = Float64Array.from(x);
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float64Array(a.length);
    for (let c = 0; c < stride; c++) {
      let s = 0;
      const at = (i) => a[clamp(i, 0, n - 1) * stride + c];
      for (let k = -r; k <= r; k++) s += at(k);
      for (let i = 0; i < n; i++) {
        b[i * stride + c] = s / (2 * r + 1);
        s += at(i + r + 1) - at(i - r);
      }
    }
    a = b;
  }
  return a;
}

function readRig(C) {
  let skel = Array.isArray(C.skeleton) ? C.skeleton : Array.isArray(C.skeleton?.bones) ? C.skeleton.bones : null;
  if (!skel || !skel.length || typeof C.pose !== 'function') return null;
  const nb = skel.length,
    names = skel.map((b, i) => String(b?.name ?? `bone${i}`)),
    byName = new Map(names.map((s, i) => [s, i]));
  const ref = (p) => {
    if (typeof p === 'number') return p >= 0 && p < nb ? p | 0 : -1;
    if (p && typeof p === 'object') p = p.name;
    return byName.has(p) ? byName.get(p) : -1;
  };
  const parent = skel.map((b, i) => {
    const p = ref(b?.parent);
    return p === i ? -1 : p;
  });
  const kids = names.map(() => []);
  parent.forEach((p, i) => {
    if (p >= 0) kids[p].push(i);
  });
  const radius = (i, k) => {
    const r = skel[i]?.radius ?? skel[i]?.r;
    return num(typeof r === 'number' ? r : r?.[k], 0.1);
  };
  const arr = new Float32Array(nb * 6);
  const pose = (t) => {
    const P = attempt(() => C.pose(t), null);
    if (!P) return null;
    let j = P.joints || (P.length >= nb * 6 ? P : null);
    if (j && j.length >= nb * 6)
      return Float32Array.from(j.length === nb * 6 ? j : j.subarray ? j.subarray(0, nb * 6) : j.slice(0, nb * 6));
    if (P.q && P.t && P.q.length >= nb * 4 && P.t.length >= nb * 3 && skel.every((b) => fin(b.head) && fin(b.tail))) {
      for (let i = 0; i < nb; i++) {
        const q = [P.q[i * 4], P.q[i * 4 + 1], P.q[i * 4 + 2], P.q[i * 4 + 3]],
          tr = [P.t[i * 3], P.t[i * 3 + 1], P.t[i * 3 + 2]];
        arr.set(add(qrot(q, skel[i].head), tr), i * 6);
        arr.set(add(qrot(q, skel[i].tail), tr), i * 6 + 3);
      }
      return Float32Array.from(arr);
    }
    return null;
  };
  const sides = names.map(sideOf);
  return { nb, names, ref, parent, kids, radius, pose, side: sides.map((s) => s[0]), base: sides.map((s) => s[1]) };
}
const J = (j, b, e) => {
  const o = b * 6 + e * 3;
  return [j[o], j[o + 1], j[o + 2]];
};

function findWings(C, R, j, F) {
  const { nb, names, parent, kids, base, side } = R;
  const geo = (i) => (side[i] >= 0 ? side[i] : dot(sub(J(j, i, 1), F.p), F.r) < 0 ? 0 : 1);
  const shapes = (Array.isArray(C.contactShapes) ? C.contactShapes : []).filter(Boolean);
  const planted = new Set(shapes.map((s) => R.ref(s.bone)).filter((i) => i >= 0));
  const blen = (i) => len(sub(J(j, i, 1), J(j, i, 0)));
  const isFinger = (i) =>
    RE_FINGER.test(base[i]) && !/toe|foot/i.test(base[i]) && !RE_ARM.test(base[i].replace(/wing/i, ''));
  const underLeg = (i) => {
    for (let p = parent[i], g = 0; p >= 0 && g < 40; p = parent[p], g++)
      if (/thigh|femur|shin|tibia|foot|leg|jaw|head|neck|tail/i.test(base[p])) return true;
    return false;
  };
  const wings = [0, 1].map((s) => {
    const ex =
      C.wingContactBones &&
      (s ? (C.wingContactBones.R ?? C.wingContactBones[1]) : (C.wingContactBones.L ?? C.wingContactBones[0]));
    const explicit = Array.isArray(ex) ? [...new Set(ex.map(R.ref).filter((i) => i >= 0))] : null;
    let wrist = -1;
    for (let i = 0; i < nb && wrist < 0; i++) if (/wrist/i.test(base[i]) && geo(i) === s) wrist = i;
    for (let i = 0; i < nb && wrist < 0; i++)
      if (RE_WRIST.test(base[i]) && !/meta/i.test(base[i]) && kids[i].length && geo(i) === s && !underLeg(i)) wrist = i;
    if (wrist < 0)
      for (const sh of shapes) {
        const b = R.ref(sh.bone);
        if (b >= 0 && (sh.kind === 'knuckle' || /fore/i.test(sh.id || '')) && geo(b) === s && kids[b].length > 1) {
          wrist = b;
          break;
        }
      }
    let roots = [],
      hinge = wrist,
      hingeEnd = 0;
    if (wrist >= 0) {
      let hub = wrist;
      for (let g = 0; g < 2 && kids[hub].filter((k) => !RE_EXCL.test(base[k])).length === 1; g++) {
        const k = kids[hub].find((k) => !RE_EXCL.test(base[k]));
        if (kids[k].length >= 2 && !isFinger(k)) hub = k;
        else break;
      }
      roots = kids[hub].slice();
    } else {
      if (!explicit && !names.some((_, i) => isFinger(i) && geo(i) === s)) {
        const depthL = (i, g = 0) =>
          blen(i) + (g > 12 || !kids[i].length ? 0 : Math.max(...kids[i].map((k) => depthL(k, g + 1))));
        let best = 0,
          hub = -1;
        for (let i = 0; i < nb; i++) {
          if (kids[i].length < 3 || parent[i] < 0 || geo(i) !== s || underLeg(i) || RE_BODY.test(base[i])) continue;
          const ls = kids[i].map((k) => depthL(k)).filter((l) => l > 2);
          const sc = ls.length >= 2 ? ls.reduce((x, y) => x + y, 0) : 0;
          if (sc > best) {
            best = sc;
            hub = i;
          }
        }
        if (hub >= 0) {
          hinge = hub;
          hingeEnd = 0;
          roots = kids[hub].slice();
        }
      }
      if (!roots.length) {
        const fl = [];
        for (let i = 0; i < nb; i++)
          if (
            explicit
              ? explicit.includes(i)
              : isFinger(i) && geo(i) === s && !underLeg(i) && !(/rib/i.test(names[i]) && !/wing/i.test(names[i]))
          )
            fl.push(i);
        const set = new Set(fl);
        roots = fl.filter((i) => !set.has(parent[i]));
        if (roots.length) {
          hinge = parent[roots[0]];
          hingeEnd = 1;
          if (hinge < 0) {
            hinge = roots[0];
            hingeEnd = 0;
          }
        }
      }
    }
    if (explicit) {
      if (!explicit.length) return null;
      const set = new Set(explicit);
      roots = explicit.filter((i) => !set.has(parent[i]));
      if (wrist < 0 || hinge < 0) {
        hinge = parent[roots[0]] >= 0 ? parent[roots[0]] : roots[0];
        hingeEnd = hinge === roots[0] ? 0 : 1;
      }
    }
    if (!roots.length) return null;
    const allow = explicit ? new Set(explicit) : null;
    const chains = roots.map((r) => {
      const bones = [],
        L = new Map();
      let tip = r,
        best = -1;
      const walk = (i, l0) => {
        if (bones.length > 64 || L.has(i)) return;
        const l1 = l0 + blen(i);
        L.set(i, l1);
        bones.push({ i, l0, l1 });
        if (l1 > best) {
          best = l1;
          tip = i;
        }
        for (const k of kids[i]) if (allow ? allow.has(k) : !RE_EXCL.test(base[k])) walk(k, l1);
      };
      walk(r, 0);
      return { root: r, bones, tip, length: best, drop: !allow && (RE_EXCL.test(base[r]) || planted.has(r)) };
    });
    if (!allow) {
      const longest = Math.max(0, ...chains.filter((c) => !c.drop).map((c) => c.length));
      for (const c of chains) if (c.length < 0.3 * longest || c.length < 0.3) c.drop = true;
    }
    return { s, hinge, hingeEnd, chains, explicit: !!allow };
  });
  return wings;
}

function bake(C, I, E) {
  const { g0, n0, frame, axisFor, TD, TO, duration, mass } = E;
  const R = readRig(C);
  if (!R) return [];
  const lo = num(I.t0, -3),
    hi = I.n > 1 && I.hz > 0 ? lo + (I.n - 1) / I.hz : duration + 2;
  const a0 = Math.max(lo, TD - 3),
    a1 = Math.min(Math.max(hi, a0 + 1), TO + 3, duration + 2);
  if (!(a1 - a0 > 0.5)) return [];
  const tm = (TD + Math.min(TO, a1)) / 2;
  const jRef = R.pose(clamp(TD - 1.5, a0, a1));
  if (!jRef) return [];
  const wings = findWings(C, R, jRef, frame(clamp(TD - 1.5, a0, a1)));
  if (!wings.some(Boolean)) return [];
  const spans = [[a0, a1]],
    probes = [];
  for (const W of wings) if (W) for (const c of W.chains) if (!c.drop) probes.push(c.tip);
  for (let t = Math.max(0, lo); t <= Math.min(duration, hi); t += 0.25) {
    if (t > a0 - 0.1 && t < a1 + 0.1) continue;
    const F = frame(t);
    if (
      Math.min(
        F.tip[0][1] - g0(F.tip[0][0], F.tip[0][2]),
        F.tip[1][1] - g0(F.tip[1][0], F.tip[1][2]),
        F.p[1] - g0(F.p[0], F.p[2]) - 6,
      ) > 12
    )
      continue;
    const j = R.pose(t);
    if (!j) break;
    if (probes.some((b) => j[b * 6 + 4] - g0(j[b * 6 + 3], j[b * 6 + 5]) < 3))
      spans.push([Math.max(lo, t - 1), Math.min(hi, t + 1)]);
  }
  spans.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const s of spans) {
    const l = merged[merged.length - 1];
    if (l && s[0] < l[1] + 1) l[1] = Math.max(l[1], s[1]);
    else merged.push(s.slice());
  }
  const pads = (Array.isArray(I.pads) ? I.pads : []).filter((P) => P?.track && typeof P.track.at === 'function');
  const pb = new Float32Array(16);
  const padsAt = (t) =>
    pads.map((P) => {
      const o = P.track.at(t, pb);
      return { P, on: o[15] > 0.5, p: [o[0], o[1], o[2]], r: Math.max(num(P.halfLength, 0.8), num(P.halfWidth, 0.6)) };
    });
  const st0 = TD + Math.min(1, (TO - TD) * 0.2),
    st1 = Math.min(TO, a1) - Math.min(0.5, (TO - TD) * 0.1);
  const stance = [];
  for (let k = 0; k < 24 && st1 > st0; k++) {
    const t = mix(st0, st1, k / 23),
      j = R.pose(t);
    if (j) stance.push({ j, pads: padsAt(t) });
  }
  for (const W of wings) {
    if (!W) continue;
    if (!W.explicit && stance.length) {
      const sg = W.s ? 1 : -1;
      let own = pads.filter((P) => P.side === sg && (P.kind === 'knuckle' || /fore|wrist|hand|wing/i.test(P.id || '')));
      const use = stance.filter((S) => !own.length || S.pads.some((q) => q.on && own.includes(q.P)));
      if (use.length >= 4)
        for (const c of W.chains) {
          if (c.drop) continue;
          let n = 0;
          for (const S of use) {
            const e = J(S.j, c.tip, 1),
              h = e[1] - g0(e[0], e[2]);
            const nearPad = S.pads.some((q) => own.includes(q.P) && len(sub(q.p, e)) < q.r + 0.6);
            if (h < 0.45 + R.radius(c.tip, 1) || nearPad) n++;
          }
          if (n / use.length > 0.6) c.drop = true;
        }
    }
    W.out = W.chains.filter((c) => !c.drop);
    W.idle = W.chains.filter((c) => c.drop).flatMap((c) => c.bones.map((b) => b.i));
    W.arm = [];
    for (let p = R.parent[W.hinge], g = 0; p >= 0 && g < 3; p = R.parent[p], g++)
      if (RE_ARM.test(R.base[p]) || (g < 2 && R.side[p] >= 0 && !RE_BODY.test(R.base[p]))) W.arm.push(p);
  }
  if (!wings.some((W) => W && W.out.length)) return [];
  const live = wings.map((W) => (W && W.out.length ? W : null));
  const inWing = new Set();
  for (const W of wings)
    if (W) {
      inWing.add(W.hinge);
      W.arm.forEach((b) => inWing.add(b));
      W.chains.forEach((c) => c.bones.forEach((b) => inWing.add(b.i)));
    }
  let blockers = [];
  for (let i = 0; i < R.nb; i++)
    if (!inWing.has(i) && RE_BODY.test(R.names[i]) && !/eye|jaw|horn|teeth|tongue/i.test(R.names[i])) blockers.push(i);
  if (blockers.length > 32) {
    const keep = blockers.filter((i, k) => !/tail|neck/i.test(R.names[i]) || k % 3 === 0);
    blockers = keep.slice(0, 40);
  }
  const segs = merged.map(([t0, t1]) => {
    const n = Math.max(4, Math.round((t1 - t0) * HZ) + 1),
      S = { t0, n, t1: t0 + (n - 1) / HZ, poses: [], frames: [], side: [null, null] };
    let last = jRef;
    for (let i = 0; i < n; i++) {
      const t = t0 + i / HZ;
      S.poses.push((last = R.pose(t) || last));
      S.frames.push(frame(t));
    }
    return S;
  });
  const main = segs.find((S) => S.t0 <= tm && S.t1 >= tm) || segs[0];
  const mem = attempt(() => bindMembrane(C.membrane || I.membrane, R, live, main, g0, blockers), null);
  const all = [];
  for (const S of segs) {
    const sp = S.poses.map((_, i) => padsAt(S.t0 + i / HZ).filter((q) => q.on));
    S.pads = sp;
    for (const W of live) if (W) S.side[W.s] = bakeSide(S, W, R, E, mem ? mem.side[W.s] : null, blockers, all);
    S.poses = S.frames = S.pads = null;
  }
  if (all.length > MAX_SCRAPES) {
    all.sort((x, y) => y.merit - x.merit);
    all.length = MAX_SCRAPES;
  }
  all.sort((x, y) => x.t - y.t || x.side - y.side);
  for (const { merit, ...s } of all) E.scrapes.push({ ...s, t: Math.ceil(s.t * 1000) / 1000 });
  return segs;
}

function segDist(p, j, b) {
  const o = b * 6,
    ax = j[o],
    ay = j[o + 1],
    az = j[o + 2],
    dx = j[o + 3] - ax,
    dy = j[o + 4] - ay,
    dz = j[o + 5] - az;
  const u = clamp(((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / (dx * dx + dy * dy + dz * dz || 1e-9));
  const x = p[0] - ax - dx * u,
    y = p[1] - ay - dy * u,
    z = p[2] - az - dz * u;
  segDist.u = u;
  return Math.sqrt(x * x + y * y + z * z);
}
function onBone(j, b, u, o) {
  const q = b * 6;
  for (let k = 0; k < 3; k++) o[k] = j[q + k] + (j[q + 3 + k] - j[q + k]) * u;
  return o;
}
function carried(m, j) {
  const A = onBone(j, m.a, m.ua, [0, 0, 0]),
    B = onBone(j, m.b, m.ub, [0, 0, 0]);
  return [A[0] + (B[0] - A[0]) * m.w, A[1] + (B[1] - A[1]) * m.w, A[2] + (B[2] - A[2]) * m.w];
}

function bindMembrane(M, R, wings, S, g0, blockers) {
  if (!M || typeof M.sample !== 'function') return null;
  const sample = (i) => {
    const v = attempt(() => M.sample(S.t0 + i / HZ), null);
    return v && v.length >= 9 ? v : null;
  };
  const low = (i) => {
    const j = S.poses[i];
    let m = 1e9;
    for (const W of wings)
      if (W)
        for (const c of W.out) {
          const e = J(j, c.tip, 1);
          m = Math.min(m, e[1] - g0(e[0], e[2]));
        }
    return m;
  };
  const lows = [];
  for (let i = 0; i < S.n; i += 3) lows.push([i, low(i)]);
  const spread = (i) => {
    let s = 0;
    for (const W of wings)
      if (W && W.out.length > 1)
        s += len(sub(J(S.poses[i], W.out[0].tip, 1), J(S.poses[i], W.out[W.out.length - 1].tip, 1)));
    return s;
  };
  let ri = 0,
    rs = -1e9;
  for (const [i, l] of lows) {
    if (i === 0 || i % 6) continue;
    const sc = spread(i) - 0.5 * Math.max(0, l);
    if (sc > rs) {
      rs = sc;
      ri = i;
    }
  }
  const v0 = sample(ri);
  if (!v0) return null;
  const count = Math.min(Math.floor(v0.length / 3), M.count > 0 ? M.count : 1e9),
    step = Math.max(1, Math.floor(count / 500));
  const j = S.poses[ri],
    F = S.frames[ri],
    side = [[], []];
  for (const W of wings) {
    if (!W) continue;
    const reach = Math.max(...W.out.map((c) => c.length)),
      piv = J(j, W.hinge, W.hingeEnd);
    const groups = W.out.map((c) => c.bones.map((b) => b.i));
    if (W.arm.length) groups.push(W.arm);
    const cands = [];
    for (let k = 0; k < count; k += step) {
      const p = [v0[k * 3], v0[k * 3 + 1], v0[k * 3 + 2]];
      if (!fin(p)) continue;
      const lat = dot(sub(p, F.p), F.r) * (W.s ? 1 : -1);
      if (lat < 2.2) continue;
      const dp = len(sub(p, piv));
      if (dp < Math.max(1.2, 0.25 * reach) || dp > reach * 1.3) continue;
      const near = groups
        .map((g, gi) => {
          let best = { d: 1e9, gi };
          for (const b of g) {
            const d = segDist(p, j, b);
            if (d < best.d) best = { d, b, u: segDist.u, gi };
          }
          return best;
        })
        .sort((x, y) => x.d - y.d);
      const A = near[0],
        B = near[1] || A;
      if (A.gi >= W.out.length) continue;
      if (A.d > 0.6 * reach) continue;
      if (W.idle.some((b) => segDist(p, j, b) < Math.max(0.8, A.d))) continue;
      if (blockers.some((b) => segDist(p, j, b) < R.radius(b, 0) + 1.3)) continue;
      let w = B === A ? 0 : A.d / (A.d + B.d || 1);
      if (w > 0.05) {
        const pa = onBone(j, A.b, A.u, [0, 0, 0]),
          pb = onBone(j, B.b, B.u, [0, 0, 0]),
          ab = sub(pb, pa);
        w = clamp(dot(sub(p, pa), ab) / (dot(ab, ab) || 1e-9));
      }
      cands.push({ k, p, a: A.b, ua: A.u, b: B.b, ub: B.u, w, merit: dp / reach + (0.3 * A.d) / reach });
    }
    const picked = [];
    if (cands.length) {
      cands.sort((x, y) => y.merit - x.merit);
      picked.push(cands[0]);
      const md = cands.map((c) => len(sub(c.p, cands[0].p)));
      while (picked.length < 24 && picked.length < cands.length) {
        let bi = 0;
        for (let q = 1; q < md.length; q++) if (md[q] > md[bi]) bi = q;
        if (md[bi] < 0.5) break;
        picked.push(cands[bi]);
        for (let q = 0; q < md.length; q++) md[q] = Math.min(md[q], len(sub(cands[q].p, cands[bi].p)));
      }
    }
    side[W.s] = picked.map((m) => ({ ...m, res: [] }));
  }
  const list = [...side[0], ...side[1]];
  if (!list.length) return null;
  const keys = [ri],
    act = lows.filter(([, l]) => l < 8).sort((x, y) => x[1] - y[1]);
  const limit = 4;
  for (const gap of [2.5 * HZ, HZ])
    for (const [i] of act) if (keys.length < limit && keys.every((k) => Math.abs(k - i) > gap)) keys.push(i);
  keys.sort((x, y) => x - y);
  const record = (i, v) => {
    const Fk = S.frames[i],
      jk = S.poses[i];
    for (const m of list) {
      let r = sub([v[m.k * 3], v[m.k * 3 + 1], v[m.k * 3 + 2]], carried(m, jk));
      r = safe3(r);
      const l = len(r);
      if (l > 1.5) r = mul(r, 1.5 / l);
      m.res.push({ t: S.t0 + i / HZ, r: [dot(r, Fk.f), dot(r, Fk.u), dot(r, Fk.r)] });
    }
  };
  const copy = Float32Array.from(v0);
  for (const i of keys) {
    const v = i === ri ? copy : sample(i);
    if (v && v.length >= count * 3) record(i, v);
  }
  return { side };
}

function memAt(m, j, F, t, o) {
  const rs = m.res;
  let k = 0;
  while (k < rs.length - 2 && rs[k + 1].t < t) k++;
  const A = rs[k].r,
    nxt = rs[k + 1] || rs[k],
    B = nxt.r,
    u = nxt.t > rs[k].t ? sstep(rs[k].t, nxt.t, t) : 0;
  const a = A[0] + (B[0] - A[0]) * u,
    b = A[1] + (B[1] - A[1]) * u,
    c = A[2] + (B[2] - A[2]) * u,
    p = m.a * 6,
    q = m.b * 6;
  for (let e = 0; e < 3; e++) {
    const x = j[p + e] + (j[p + 3 + e] - j[p + e]) * m.ua,
      y = j[q + e] + (j[q + 3 + e] - j[q + e]) * m.ub;
    o[e] = x + (y - x) * m.w + F.f[e] * a + F.u[e] * b + F.r[e] * c;
  }
  return o;
}

function angleFor(r, a, n, need) {
  const c = mul(a, dot(a, r)),
    u = sub(r, c),
    v = cross(a, u),
    A = dot(u, n),
    B = dot(v, n);
  const amp = Math.hypot(A, B);
  if (amp < 1e-4) return 0;
  const phi = Math.atan2(B, A),
    h0 = A + need;
  if (phi <= 0) return 0;
  if (h0 >= amp) return Math.min(phi, MAX_BEND);
  return clamp(phi - Math.acos(clamp(h0 / amp, -1, 1)), 0, MAX_BEND);
}
function rot(r, a, th) {
  const c = Math.cos(th),
    s = Math.sin(th),
    x = cross(a, r),
    d = dot(a, r) * (1 - c);
  return [r[0] * c + x[0] * s + a[0] * d, r[1] * c + x[1] * s + a[1] * d, r[2] * c + x[2] * s + a[2] * d];
}

function bakeSide(S, W, R, E, mem, blockers, scrapes) {
  const { g0, n0, mass, axisFor } = E,
    n = S.n;
  mem = mem || [];
  const bones = [];
  for (const [ci, c] of W.out.entries())
    for (const b of c.bones) bones.push({ i: b.i, ci, frac: b.l1 / c.length, f0: b.l0 / c.length, l0: b.l0, l1: b.l1 });
  const nb = bones.length,
    reach = Math.max(0.5, ...W.out.map((c) => c.length));
  const minR = Math.min(1.2, 0.18 * reach);
  const probes = [];
  bones.forEach((b, bi) => {
    probes.push({ bi, u: 1 });
    if (b.l1 - b.l0 > 1.6 && b.l0 + (b.l1 - b.l0) / 2 > minR) probes.push({ bi, u: 0.5 });
  });
  for (const m of mem)
    probes.push({
      m,
      bi: Math.max(
        0,
        bones.findIndex((b) => b.i === m.a),
      ),
    });
  const np = probes.length,
    P = new Float64Array(n * np * 3),
    H = new Float64Array(n * np),
    piv = [];
  const idle = W.idle,
    brad = blockers.map((b) => R.radius(b, 0) + 1.0);
  let touched = false;
  const blocked = (p, j) => {
    for (let q = 0; q < blockers.length; q++) if (segDist(p, j, blockers[q]) < brad[q]) return true;
    return false;
  };
  const tmp = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const j = S.poses[i],
      F = S.frames[i],
      t = S.t0 + i / HZ,
      pads = S.pads[i],
      pv = safe3(J(j, W.hinge, W.hingeEnd), F.p);
    piv.push(pv);
    let lowH = 1e9;
    for (let k = 0; k < np; k++) {
      const q = probes[k],
        o = i * np + k;
      if (q.m && lowH > 5) {
        P[o * 3] = pv[0];
        P[o * 3 + 1] = pv[1];
        P[o * 3 + 2] = pv[2];
        H[o] = 1e3 + lowH;
        continue;
      }
      let p = q.m ? memAt(q.m, j, F, t, tmp) : onBone(j, bones[q.bi].i, q.u, tmp);
      if (!fin(p)) p = pv;
      P[o * 3] = p[0];
      P[o * 3 + 1] = p[1];
      P[o * 3 + 2] = p[2];
      let h = p[1] - g0(p[0], p[2]);
      if (h < lowH && !q.m) lowH = h;
      if (h < (q.m ? MARGIN : 1.5)) {
        const dr = Math.hypot(p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]);
        if (dr < minR) h = 9;
        else if (q.m) {
          if (
            pads.some((d) => Math.hypot(d.p[0] - p[0], d.p[2] - p[2]) < d.r + 0.8) ||
            blocked(p, j) ||
            idle.some((b) => segDist(p, j, b) < 0.8)
          )
            h = 9;
        } else if (
          pads.some(
            (d) =>
              d.P.kind !== 'knuckle' &&
              !/fore/i.test(d.P.id || '') &&
              Math.hypot(d.p[0] - p[0], d.p[2] - p[2]) < d.r * 0.8,
          )
        )
          h = 9;
      }
      H[o] = h;
      if (h < MARGIN) touched = true;
    }
  }
  const at = (i, k) => {
    const o = (i * np + k) * 3;
    return [P[o], P[o + 1], P[o + 2]];
  };
  const pen = new Float64Array(n),
    req = new Float64Array(n),
    firm = new Float64Array(n);
  const tgt = new Float64Array(n * 2),
    wsum = new Float64Array(n),
    dflt = new Float64Array(n * 2);
  const hd = S.frames.map((F) => norm([F.f[0], 0, F.f[2]], [1, 0, 0]));
  const toL = (i, x, z) => {
    const f = hd[i],
      dx = x - piv[i][0],
      dz = z - piv[i][2];
    return [dx * f[0] + dz * f[2], -dx * f[2] + dz * f[0]];
  };
  const toW = (i, a, b) => {
    const f = hd[i];
    return [f[0] * a - f[2] * b, 0, f[2] * a + f[0] * b];
  };
  const vel = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    let mx = 0,
      ws = 0,
      cx = 0,
      cz = 0,
      vx = 0,
      vy = 0,
      vz = 0,
      dx = 0,
      dz = 0,
      dw = 0,
      cnt = 0;
    const i0 = Math.max(0, i - 1),
      i1 = Math.min(n - 1, i + 1);
    for (let k = 0; k < np; k++) {
      const o = i * np + k,
        h = H[o],
        x = P[o * 3],
        y = P[o * 3 + 1],
        z = P[o * 3 + 2];
      if (!probes[k].m) {
        const w = (0.2 + bones[probes[k].bi].frac) / (1 + Math.max(0, Math.min(h, 9)));
        dx += x * w;
        dz += z * w;
        dw += w;
      }
      if (h < MARGIN) {
        const d = MARGIN - h,
          w = d * d + 0.1 * d;
        cnt++;
        if (-h > mx) mx = -h;
        if (d > req[i]) req[i] = d;
        ws += w;
        cx += x * w;
        cz += z * w;
        const ja = H[i0 * np + k] > 900 ? i : i0,
          jb = H[i1 * np + k] > 900 ? i : i1,
          A = (ja * np + k) * 3,
          B = (jb * np + k) * 3,
          sc = jb > ja ? (HZ / (jb - ja)) * w : 0;
        vx += (P[B] - P[A]) * sc;
        vy += (P[B + 1] - P[A + 1]) * sc;
        vz += (P[B + 2] - P[A + 2]) * sc;
      }
    }
    pen[i] = mx;
    wsum[i] = ws;
    dflt.set(toL(i, dx / dw, dz / dw), i * 2);
    if (ws > 0) {
      tgt.set(toL(i, cx / ws, cz / ws), i * 2);
      vel.set([vx / ws, vy / ws, vz / ws], i * 3);
      firm[i] = clamp(
        sstep(0, 0.12, req[i]) * (0.35 + 0.55 * (1 - Math.exp(-req[i] / 0.25)) + 0.1 * Math.min(1, cnt / 6)),
      );
    }
  }
  const stride = 2,
    fill = () => {
      let prev = -1;
      for (let i = 0; i <= n; i++) {
        if (i < n && !(wsum[i] > 0)) continue;
        for (let g = prev + 1; g < i; g++)
          for (let c = 0; c < stride; c++) {
            const hasA = prev >= 0,
              hasB = i < n;
            if (!hasA && !hasB) {
              tgt[g * 2 + c] = dflt[g * 2 + c];
              continue;
            }
            const A = hasA ? tgt[prev * 2 + c] : 0,
              B = hasB ? tgt[i * 2 + c] : 0;
            const dA = prev >= 0 ? g - prev : 1e9,
              dB = i < n ? i - g : 1e9;
            const held = !hasA ? B : !hasB ? A : mix(A, B, sstep(0, 1, dA / (dA + dB)));
            tgt[g * 2 + c] = mix(held, dflt[g * 2 + c], sstep(1.0 * HZ, 2.5 * HZ, Math.min(dA, dB)));
          }
        prev = i;
      }
    };
  fill();
  const sm = blur(tgt, 0.25, 2);
  const ang = new Float64Array(n);
  let lastA = null;
  for (let i = 0; i < n; i++) {
    let a = sm[i * 2],
      b = sm[i * 2 + 1];
    const l = Math.hypot(a, b),
      lm = 0.25 * reach;
    if (l < lm) {
      let ma = 0,
        mb = 0;
      for (let k = 0; k < np; k++)
        if (!probes[k].m) {
          const o = (i * np + k) * 3,
            L = toL(i, P[o], P[o + 2]);
          ma += L[0];
          mb += L[1];
        }
      const ml = Math.hypot(ma, mb);
      if (ml < 1e-6) {
        ma = -0.6;
        mb = W.s ? 1 : -1;
      }
      const mm = Math.hypot(ma, mb);
      a += (ma / mm) * (lm - l);
      b += (mb / mm) * (lm - l);
    }
    let th = Math.atan2(b, a);
    if (lastA !== null) {
      th = lastA + Math.atan2(Math.sin(th - lastA), Math.cos(th - lastA));
    }
    ang[i] = lastA = th;
  }
  const angS = blur(ang, 0.2),
    axes = [],
    pts = [],
    nrm = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const off = toW(i, sm[i * 2], sm[i * 2 + 1]),
      p = add(piv[i], off);
    p[1] = g0(p[0], p[2]);
    pts.push(p);
    axes.push(axisFor(toW(i, Math.cos(angS[i]), Math.sin(angS[i])), S.frames[i], W.s));
    nrm.set(
      (wsum[i] > 0 && i % 2 === 0) || i % 6 === 0
        ? n0(p[0], p[2])
        : [nrm[(i - 1) * 3], nrm[(i - 1) * 3 + 1], nrm[(i - 1) * 3 + 2]],
      i * 3,
    );
  }
  const d = new Float64Array(n * K),
    names = bones.map((b) => R.names[b.i]);
  const nsm = blur(nrm, 0.1, 3);
  for (let i = 0; i < n; i++) nrm.set(norm([nsm[i * 3], nsm[i * 3 + 1], nsm[i * 3 + 2]]), i * 3);
  for (let i = 0; i < n; i++) {
    d.set(pts[i], i * K + 6);
    d.set(nrm.subarray(i * 3, i * 3 + 3), i * K + 9);
    d.set(piv[i], i * K + 12);
    d.set(axes[i], i * K + 15);
  }
  if (!touched) return { d, names, off: null };
  const breq = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!wsum[i]) continue;
    const pv = piv[i],
      a = axes[i];
    let th = 0;
    const act = [];
    for (let k = 0; k < np; k++) {
      const h = H[i * np + k];
      if (h >= MARGIN) continue;
      const r = sub(at(i, k), pv),
        lever = r[0] * a[2] - r[2] * a[0];
      if (lever < minR) continue;
      act.push(k);
      th = Math.max(th, angleFor(r, a, UP, MARGIN - h));
    }
    for (let it = 0; it < 4 && act.length; it++) {
      let worst = 0,
        wk = -1,
        wr = null;
      for (const k of act) {
        const r = rot(sub(at(i, k), pv), a, th),
          q = add(pv, r),
          need = g0(q[0], q[2]) + MARGIN * 0.8 - q[1];
        if (need > worst) {
          worst = need;
          wk = k;
          wr = r;
        }
      }
      if (wk < 0 || worst < 0.005 || th >= MAX_BEND) break;
      const more = angleFor(wr, a, UP, worst + 0.01);
      if (more <= 0) break;
      th = Math.min(MAX_BEND, th + more);
    }
    breq[i] = th;
  }
  const lift = envelope(req),
    bend = envelope(breq),
    contact = envelope(firm, 0.12, 0.4);
  for (let i = 0; i < n; i++) bend[i] = Math.min(MAX_BEND, bend[i]);
  const drag = new Float64Array(n * 3),
    slack = new Float64Array(n),
    force = new Float64Array(n);
  const maxD = clamp(0.08 * reach, 0.25, 0.9),
    Wt = mass * G,
    fMax = 0.06 * Wt;
  const fr = new Float64Array(n);
  for (let i = 0; i < n; i++) fr[i] = req[i] > 0 ? fMax * (1 - Math.exp(-(req[i] * (0.7 + 0.6 * firm[i])) / 0.6)) : 0;
  const fb = blur(fr, 0.08);
  let x = [0, 0, 0],
    v = [0, 0, 0],
    sl = 0;
  const w0 = 14;
  for (let i = 0; i < n; i++) {
    const nr = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
    let tv = [vel[i * 3], vel[i * 3 + 1], vel[i * 3 + 2]];
    tv = madd(tv, nr, -dot(tv, nr));
    const sp = len(tv),
      goal = sp > 1e-6 ? mul(tv, (-maxD * Math.tanh(sp / 4) * firm[i]) / sp) : [0, 0, 0];
    for (let s = 0; s < 3; s++)
      for (let c = 0; c < 3; c++) {
        v[c] += (((goal[c] - x[c]) * w0 * w0 - 2 * w0 * v[c]) * DT) / 3;
        x[c] += (v[c] * DT) / 3;
      }
    if (!firm[i] && len(x) < 1e-3) {
      x = [0, 0, 0];
      v = [0, 0, 0];
    }
    drag.set(x, i * 3);
    const sg = clamp(0.65 * firm[i] * sstep(0.02, 0.6, req[i]) + 0.25 * firm[i] + 0.2 * (len(x) / maxD));
    sl += (sg - sl) * (1 - Math.exp(-DT / (sg > sl ? 0.15 : 0.45)));
    if (sl < 1e-3) sl = sg > sl ? sl : 0;
    slack[i] = sl;
    force[i] = Math.max(0, fb[i]) < 1 ? 0 : fb[i];
  }
  for (let i = 0; i < n; i++) {
    const o = i * K;
    d[o] = clamp(contact[i]);
    d[o + 1] = pen[i];
    d[o + 2] = Math.max(pen[i], lift[i]);
    d[o + 3] = bend[i];
    d[o + 4] = clamp(slack[i]);
    d[o + 5] = force[i];
    d[o + 18] = drag[i * 3];
    d[o + 19] = drag[i * 3 + 1];
    d[o + 20] = drag[i * 3 + 2];
  }
  const need = bones.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    if (!wsum[i]) continue;
    for (let k = 0; k < np; k++) {
      const h = H[i * np + k];
      if (h >= MARGIN) continue;
      const q = probes[k],
        e = (MARGIN - h) * (q.m ? 0.6 : q.u < 1 ? 1.15 : 1);
      if (e > need[q.bi][i]) need[q.bi][i] = e;
    }
    for (let b = 0; b < nb; b++) {
      const me = need[b][i];
      if (!(me > 0)) continue;
      for (let c = 0; c < nb; c++)
        if (c !== b && bones[c].ci === bones[b].ci && bones[c].l0 >= bones[b].l0 - 1e-9 && c > b)
          need[c][i] = Math.max(need[c][i], 0.7 * me);
    }
    for (let b = nb - 1; b > 0; b--)
      if (bones[b - 1].ci === bones[b].ci) need[b - 1][i] = Math.max(need[b - 1][i], need[b][i] * 0.45);
  }
  const off = new Float32Array(n * nb * 3);
  bones.forEach((b, bi) => {
    const env = envelope(need[bi]),
      wd = b.frac * b.frac;
    for (let i = 0; i < n; i++) {
      const o = (i * nb + bi) * 3,
        e = env[i];
      off[o] = nrm[i * 3] * e + drag[i * 3] * wd;
      off[o + 1] = e + drag[i * 3 + 1] * wd;
      off[o + 2] = nrm[i * 3 + 2] * e + drag[i * 3 + 2] * wd;
    }
  });
  const out = [];
  let carry = -1;
  for (let i = 0; i + 3 < n;) {
    if (!(pen[i] > 0)) {
      carry = -1;
      i++;
      continue;
    }
    const span = out.length % 5 < 2 ? 3 : 2;
    const e = i + span;
    let k = -1,
      sc = 0;
    const ok = (q) => H[i * np + q] < -0.005 && H[e * np + q] < -0.005 && !probes[q].m;
    const okAny = (q) => H[i * np + q] < -0.005 && H[e * np + q] < -0.005;
    if (carry >= 0 && okAny(carry)) k = carry;
    else {
      for (const test of [ok, okAny]) {
        for (let q = 0; q < np; q++)
          if (test(q)) {
            const s = 0.05 - H[i * np + q] - H[e * np + q];
            if (s > sc) {
              sc = s;
              k = q;
            }
          }
        if (k >= 0) break;
      }
    }
    carry = k;
    if (k < 0) {
      i++;
      continue;
    }
    const A = at(i, k),
      B = at(e, k),
      dist = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (dist < 0.08) {
      i++;
      continue;
    }
    const dep = Math.max(0, -(H[i * np + k] + H[e * np + k]) / 2),
      s = 1 - Math.exp(-(dep + 0.03) / 0.35);
    const dt = span / HZ,
      vv = [(B[0] - A[0]) / dt, (g0(B[0], B[2]) - g0(A[0], A[2])) / dt, (B[2] - A[2]) / dt];
    out.push({
      t: S.t0 + i / HZ,
      side: W.s,
      a: [A[0], A[2]],
      b: [B[0], B[2]],
      r: +mix(0.15, 0.35, s).toFixed(3),
      d: +mix(0.03, 0.08, s).toFixed(4),
      v: vv,
      merit: (0.3 + s) * Math.min(dist, 1.5),
    });
    i = e;
  }
  for (const s of out) scrapes.push(s);
  return { d, names, off };
}
