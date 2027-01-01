//
//

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
};
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const perp = (v, n) => {
  let p = mad(v, n, -dot(v, n));
  if (len(p) < 1e-4) p = cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  return norm(p);
};

export const qm = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qi = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qn = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1,
    s = (q[3] < 0 ? -1 : 1) / l;
  return [q[0] * s, q[1] * s, q[2] * s, q[3] * s];
};
export const qax = (ax, ang) => {
  const s = Math.sin(ang / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
export const qr = (q, v) => {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q[3])), cross(q, t));
};
export function qtwist(q, ax) {
  let a = 2 * Math.atan2(q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2], q[3]);
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
export function qbetween(a, b) {
  const d = dot(a, b);
  if (d < -0.999999) {
    const p = perp([1, 0, 0], a);
    return [p[0], p[1], p[2], 0];
  }
  const c = cross(a, b);
  return qn([c[0], c[1], c[2], 1 + d]);
}
export function matQ(m, o) {
  const s0 = Math.hypot(m[o], m[o + 1], m[o + 2]) || 1,
    s1 = Math.hypot(m[o + 4], m[o + 5], m[o + 6]) || 1,
    s2 = Math.hypot(m[o + 8], m[o + 9], m[o + 10]) || 1;
  const a = m[o] / s0,
    b = m[o + 1] / s0,
    c = m[o + 2] / s0,
    d = m[o + 4] / s1,
    e = m[o + 5] / s1,
    f = m[o + 6] / s1,
    g = m[o + 8] / s2,
    h = m[o + 9] / s2,
    i = m[o + 10] / s2,
    tr = a + e + i;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return qn([(f - h) * s, (g - c) * s, (b - d) * s, 0.25 / s]);
  }
  if (a > e && a > i) {
    const s = 2 * Math.sqrt(1 + a - e - i);
    return qn([0.25 * s, (d + b) / s, (g + c) / s, (f - h) / s]);
  }
  if (e > i) {
    const s = 2 * Math.sqrt(1 + e - a - i);
    return qn([(d + b) / s, 0.25 * s, (h + f) / s, (g - c) / s]);
  }
  const s = 2 * Math.sqrt(1 + i - a - e);
  return qn([(g + c) / s, (h + f) / s, 0.25 * s, (b - d) / s]);
}
export const xf = (m, o, p) => [
  m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
  m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
  m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14],
];
/*                                                                   */
export const relQ = (S, a, b) => (a < 0 ? matQ(S, 16 * b) : qn(qm(qi(matQ(S, 16 * a)), matQ(S, 16 * b))));

//
const AUX =
  /twist|roll|half|helper|untwist|corr|@|_bend\d|_mid|inbetween|in_between|blend|jiggle|bulge|_hlp|hlp_|_aux|aux_|offset|volume/i;
const JUNK =
  /(^|[ _.:-])(ik|fk|pole|target|ctrl|ctl|goal|socket|attach|prop|weapon|mount)([ _.:-]|$)|_end$|nub$|_tip$|end_?site/i;
const DIGIT = /thumb|index|middle|ring[ _.\d]|pinky|pinkie|little|finger|toe|digit|meta/i;
export function sideOf(n) {
  n = String(n).replace(/@.*$/, '');
  if (/left/i.test(n)) return 1;
  if (/right/i.test(n)) return -1;
  if (/(^|[ _.:-])l([ _.:-]|\d|$)/i.test(n) || /[a-z0-9]L$/.test(n) || /^l[A-Z]/.test(n)) return 1;
  if (/(^|[ _.:-])r([ _.:-]|\d|$)/i.test(n) || /[a-z0-9]R$/.test(n) || /^r[A-Z]/.test(n)) return -1;
  return 0;
}
const SEP = '[ _.:-]?';
const ROLE = [
  ['fore', new RegExp(`(fore|lower|low|lo|lwr)${SEP}arm|elbow|radius`, 'i')],
  ['shin', new RegExp(`shin|calf|knee|tibia|(lower|low|lo|lwr)${SEP}leg`, 'i')],
  ['upper', new RegExp(`(upper|up)${SEP}arm|humerus|bicep`, 'i')],
  ['thigh', new RegExp(`thigh|femur|(upper|up)${SEP}leg`, 'i')],
  ['hand', /hand|wrist|palm/i],
  ['foot', /foot|ankle/i],
  ['clav', /clavicle|collar|scapula/i],
  ['hips', /pelvis|^hips?$|hips|sacrum/i],
  ['waist', /waist|spine|abdomen|belly|torso|lumbar/i],
  ['chest', /chest|thorax|ribcage|upper.?body/i],
  ['neck', /neck/i],
  ['head', /head|helmet/i],
];
function roleOf(name) {
  const n = String(name).replace(/^.*[:|]/, '');
  if (AUX.test(n)) return 'aux';
  if (JUNK.test(n)) return 'junk';
  if (DIGIT.test(n)) return 'digit';
  for (const [r, re] of ROLE) if (re.test(n)) return r;
  const core = n
    .replace(/left|right/gi, '')
    .replace(/(^|[ _.:-])[lr]([ _.:-]|$)/gi, '')
    .replace(/[LR]$/, '')
    .replace(/[^a-z]/gi, '')
    .toLowerCase();
  return { arm: 'arm', leg: 'leg', shoulder: 'shoulder', hip: 'hip' }[core] || '';
}

/* 
                                                                                
                                                                                                             
                                                                            
 */
export function readRig(bones, o = {}) {
  const nb = bones.length,
    name = bones.map((b, i) => String(b.name ?? i));
  const par = bones.map((b) => {
    const p = b.parent;
    return p == null || p === '' ? -1 : typeof p === 'string' ? name.indexOf(p) : p;
  });
  const role = name.map((n, i) => (bones[i].type || bones[i].helper ? 'aux' : roleOf(n))),
    side = name.map(sideOf);
  const at = (i) => bones[i].at,
    load = o.load;
  const find = (r, s) => {
    let best = -1;
    for (let i = 0; i < nb; i++)
      if (role[i] === r && (s === undefined || side[i] === s) && (best < 0 || (load && !load[best] && load[i])))
        best = i;
    return best;
  };
  for (const s of [1, -1]) {
    const fix = (r, a, b) => {
      const i = find(r, s);
      if (i >= 0) role[i] = find(a, s) < 0 ? a : find(b, s) < 0 ? b : '';
    };
    fix('arm', 'upper', 'fore');
    fix('leg', 'shin', 'thigh');
    fix('shoulder', 'upper', 'clav');
    fix('hip', 'thigh', '');
  }
  const linked = par.some((p) => p >= 0);
  const under = (i, r) => {
    for (let g = 0; i >= 0 && g < 500; i = par[i], g++) if (i === r) return true;
    return false;
  };
  const trunk = [];
  for (let i = 0; i < nb; i++) if (['hips', 'waist', 'chest'].includes(role[i])) trunk.push(i);
  const limbs = [];
  let recovered = false;
  const helped = role.includes('aux');
  const weighted = (i) => !load || load[i] > 0 || helped;
  for (const [kind, U, L, E] of [
    ['arm', 'upper', 'fore', 'hand'],
    ['leg', 'thigh', 'shin', 'foot'],
  ])
    for (let lo = 0; lo < nb; lo++) {
      if (role[lo] !== L) continue;
      const s = side[lo];
      let up = -1,
        end = -1,
        root = -1;
      if (linked && par[lo] >= 0) {
        up = par[lo];
        while (up >= 0 && role[up] === 'aux') up = par[up];
        if (up < 0) continue;
        let best = -1;
        for (let c = 0; c < nb; c++)
          if (c !== lo && role[c] !== 'aux' && role[c] !== 'junk' && under(c, lo)) {
            let p = par[c];
            while (p >= 0 && role[p] === 'aux') p = par[p];
            if (p !== lo) continue;
            const d = len(sub(at(c), at(lo))) + (role[c] === E ? 100 : 0);
            if (d > best) {
              best = d;
              end = c;
            }
          }
        root = par[up];
        while (root >= 0 && (role[root] === 'aux' || (!weighted(root) && par[root] >= 0))) root = par[root];
      } else {
        if (!s) continue;
        up = find(U, s);
        end = find(E, s);
        if (up < 0) continue;
        const cand =
          kind === 'arm'
            ? [find('clav', s), ...trunk.slice().sort((a, b) => len(sub(at(a), at(up))) - len(sub(at(b), at(up))))]
            : [find('hips'), ...trunk.slice().sort((a, b) => len(sub(at(a), at(up))) - len(sub(at(b), at(up))))];
        root = cand.find((i) => i >= 0 && weighted(i)) ?? -1;
        if (root < 0) {
          //
          root = o.partner
            ? o.partner(up, (i) => !side[i] && role[i] !== 'aux' && role[i] !== 'digit' && i !== up)
            : -1;
        }
        if (root < 0) continue;
        recovered = true;
      }
      if (root < 0 || end < 0) continue;
      if (!(len(sub(at(lo), at(up))) > 1e-4) || !(len(sub(at(end), at(lo))) > 1e-4)) continue;
      limbs.push({ kind, side: s || (at(up)[0] >= 0 ? 1 : -1), root, upper: up, lower: lo, end });
    }
  //
  let waist = null;
  const hips = find('hips');
  const sp = trunk.filter((i) => i !== hips && role[i] !== 'hips').sort((a, b) => at(a)[1] - at(b)[1]);
  if (sp.length && hips >= 0 && !(linked && par[sp[0]] < 0))
    waist = { root: linked ? par[sp[0]] : hips, bone: sp[0], top: sp[sp.length - 1] };
  //
  const main = new Set();
  for (const L of limbs) for (const k of ['root', 'upper', 'lower', 'end']) main.add(L[k]);
  for (const i of trunk) main.add(i);
  const seg = new Int32Array(nb).fill(-1),
    link = new Int32Array(nb).fill(-1); //
  limbs.forEach((L, li) => {
    link[L.upper] = li * 4 + 1;
    link[L.lower] = li * 4 + 2;
    link[L.end] = li * 4 + 3;
  });
  const mains = [...main];
  for (let i = 0; i < nb; i++) {
    if (main.has(i)) {
      seg[i] = i;
      continue;
    }
    if (linked && par[i] >= 0) {
      const of = bones[i].of;
      let j = typeof of === 'number' ? of : typeof of === 'string' ? name.indexOf(of) : -1;
      if (j < 0 || role[i] !== 'aux') {
        j = par[i];
        while (j >= 0 && !main.has(j)) j = par[j];
      } else while (j >= 0 && !main.has(j)) j = par[j];
      seg[i] = j;
      if (j >= 0) link[i] = link[j];
      continue;
    }
    //
    const stem = name[i].split('@')[0],
      j0 = stem !== name[i] ? name.indexOf(stem) : -1;
    if (j0 >= 0 && main.has(j0)) {
      seg[i] = j0;
      link[i] = link[j0];
      continue;
    }
    if (j0 >= 0) {
      const k =
        role[j0] === 'digit'
          ? limbs.findIndex((L) => L.side === side[j0] && L.kind === (/toe/i.test(stem) ? 'leg' : 'arm'))
          : -1;
      if (k >= 0) {
        seg[i] = limbs[k].end;
        link[i] = k * 4 + 3;
      }
      continue;
    }
    if (role[i] === 'digit' && side[i]) {
      const k = limbs.findIndex((L) => L.side === side[i] && L.kind === (/toe/i.test(name[i]) ? 'leg' : 'arm'));
      if (k >= 0) {
        seg[i] = limbs[k].end;
        link[i] = k * 4 + 3;
      }
      continue;
    }
    //
    let best = -1,
      bd = 1e9;
    for (const j of mains) {
      if (side[i] && side[j] && side[i] !== side[j]) continue;
      const d = len(sub(at(i), at(j)));
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (role[i] === 'aux' && best >= 0) {
      //
      limbs.forEach((L, li) => {
        if (side[i] && L.side !== side[i]) return;
        for (const [k, a, b] of [
          [1, L.upper, L.lower],
          [2, L.lower, L.end],
        ]) {
          const e = sub(at(b), at(a)),
            l = len(e),
            u = mul(e, 1 / l),
            r = sub(at(i), at(a)),
            t = dot(r, u);
          if (t > 0.02 * l && t < 0.98 * l && len(mad(r, u, -t)) < 0.15 * l) {
            best = a;
          }
        }
      });
      seg[i] = best;
      link[i] = link[best];
    }
  }
  return { par, role, side, name, limbs, waist, recovered, linked, seg, link, trunk, hips };
}

/*                             */
export function loadOf(J, W, nb) {
  const l = new Float64Array(nb);
  for (let i = 0; i < W.length; i++) if (W[i] > 0 && J[i] < nb) l[J[i]] += W[i];
  return l;
}

/*                                              */
export function partnerOf(J, W, K) {
  return (b, ok) => {
    const acc = new Map();
    for (let v = 0; v < W.length; v += K) {
      let w = 0;
      for (let k = 0; k < K; k++) if (J[v + k] === b) w += W[v + k];
      if (!w) continue;
      for (let k = 0; k < K; k++) {
        const j = J[v + k];
        if (j !== b && W[v + k] > 0 && ok(j)) acc.set(j, (acc.get(j) || 0) + w * W[v + k]);
      }
    }
    let best = -1,
      m = 0;
    for (const [j, x] of acc)
      if (x > m) {
        m = x;
        best = j;
      }
    return best;
  };
}

/* 
                                                                                               
                                                  
 */
export function pivotFrom(poses, a, b, guess, scale = 1) {
  const M = new Float64Array(9),
    r = new Float64Array(3);
  let used = 0;
  for (const S of poses) {
    const A = 16 * a,
      B = 16 * b,
      q = relQ(S, a, b),
      ang = 2 * Math.acos(clamp(q[3], -1, 1));
    if (ang < 0.08) continue;
    used++;
    for (let i = 0; i < 3; i++) {
      const row = [0, 1, 2].map((c) => S[A + 4 * c + i] - S[B + 4 * c + i]),
        t = S[B + 12 + i] - S[A + 12 + i];
      for (let j = 0; j < 3; j++) {
        r[j] += row[j] * t;
        for (let k = 0; k < 3; k++) M[3 * j + k] += row[j] * row[k];
      }
    }
  }
  if (!used) return null;
  //
  const lam = 0.02 * used;
  for (let j = 0; j < 3; j++) {
    M[4 * j] += lam;
    r[j] += lam * guess[j];
  }
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = M,
    c0 = m4 * m8 - m5 * m7,
    c1 = m5 * m6 - m3 * m8,
    c2 = m3 * m7 - m4 * m6,
    det = m0 * c0 + m1 * c1 + m2 * c2;
  if (Math.abs(det) < 1e-12) return null;
  const x = [
    (c0 * r[0] + (m2 * m7 - m1 * m8) * r[1] + (m1 * m5 - m2 * m4) * r[2]) / det,
    (c1 * r[0] + (m0 * m8 - m2 * m6) * r[1] + (m2 * m3 - m0 * m5) * r[2]) / det,
    (c2 * r[0] + (m1 * m6 - m0 * m7) * r[1] + (m0 * m4 - m1 * m3) * r[2]) / det,
  ];
  let err = 0;
  for (const S of poses) err = Math.max(err, len(sub(xf(S, 16 * a, x), xf(S, 16 * b, x))));
  return err < 0.01 * scale && len(sub(x, guess)) < 0.6 * scale ? x : null;
}

/* 
                                                                                
                                                                                                               
                                                                                    
 */
export function recoverRig(C, guessed, poses = []) {
  const nb = C.bones.length,
    load = loadOf(C.J, C.W, nb),
    bones = C.bones.map((b) => ({ ...b }));
  //
  const given = C.solver?.bones || (Array.isArray(C.src?.bones) ? C.src.bones : null);
  if (given)
    bones.forEach((b, i) => {
      if (b.at.every(Number.isFinite)) return;
      const g = given[i],
        p = g && (g.pos || g.at || g.position || g.head || g.pivot);
      b.at = p?.length === 3 ? [p[0], p[1], p[2]] : [0, 0, 0];
    });
  const how = { load, partner: partnerOf(C.J, C.W, C.K) };
  let rig = readRig(bones, how);
  const fixed = new Set(),
    failed = new Set();
  if (guessed && guessed.some(Boolean)) {
    const shared = (a, b) => {
      const c = [0, 0, 0];
      let s = 0;
      for (let v = 0; v < C.n; v++) {
        let wa = 0,
          wb = 0;
        for (let k = 0; k < C.K; k++) {
          const j = C.J[v * C.K + k],
            w = C.W[v * C.K + k];
          if (j === a) wa += w;
          else if (j === b) wb += w;
        }
        const w = wa * wb;
        if (w > 0.01) {
          s += w;
          for (let q = 0; q < 3; q++) c[q] += w * C.P[3 * v + q];
        }
      }
      return s > 0 ? mul(c, 1 / s) : mul(add(bones[a].at, bones[b].at), 0.5);
    };
    const scale = (C.size || 2.5) / 2.5;
    for (const L of rig.limbs)
      for (const [a, b] of [
        [L.root, L.upper],
        [L.upper, L.lower],
        [L.lower, L.end],
      ]) {
        if (!guessed[b]) continue;
        const x = pivotFrom(poses, a, b, shared(a, b), scale);
        if (x) {
          bones[b].at = x;
          fixed.add(b);
        } else failed.add(b);
      }
    rig = readRig(bones, how);
  }
  return { bones, rig, load, fixed, failed };
}

/*                                                                                                     */
export function withParents(bones, rig) {
  const out = bones.map((b) => ({ ...b, parent: -1 }));
  const set = (i, p) => {
    if (p >= i) return false;
    out[i].parent = p;
    return true;
  };
  for (const L of rig.limbs) if (!(set(L.upper, L.root) && set(L.lower, L.upper) && set(L.end, L.lower))) return null;
  //
  const roots = [...new Set(rig.limbs.map((L) => L.root))].sort((a, b) => a - b);
  const trunk = [...new Set([...rig.trunk, ...roots])].filter((i) => out[i].parent < 0).sort((a, b) => a - b);
  for (const i of trunk.slice(1)) set(i, trunk[0]);
  for (let i = 0; i < out.length; i++)
    if (out[i].parent < 0 && rig.seg[i] >= 0 && rig.seg[i] !== i && rig.link[i] >= 0) set(i, rig.seg[i]);
  return out;
}

/*                                               */
export function frameOf(bones, rig, o = {}) {
  const at = (i) => bones[i].at,
    arms = rig.limbs.filter((l) => l.kind === 'arm'),
    legs = rig.limbs.filter((l) => l.kind === 'leg');
  let up = o.up ? norm(o.up) : [0, 1, 0],
    left = null;
  const c = (L) =>
    mul(
      L.reduce((s, l) => add(s, at(l.upper)), [0, 0, 0]),
      1 / L.length,
    );
  if (!o.up && arms.length && legs.length) {
    const u = norm(sub(c(arms), c(legs)));
    if (Math.abs(u[1]) < 0.8) up = u;
  }
  for (const L of [arms, legs])
    if (L.length === 2 && !left)
      left = norm(L[0].side > 0 ? sub(at(L[0].upper), at(L[1].upper)) : sub(at(L[1].upper), at(L[0].upper)));
  left = perp(left || (rig.limbs[0]?.side < 0 ? [-1, 0, 0] : [1, 0, 0]), up);
  return { up, left, fwd: o.forward ? perp(o.forward, up) : norm(cross(left, up)) };
}

//
/*                                        */
export const SUIT_LIMITS = {
  elbow: 125,
  knee: 115,
  roll: 80,
  wrist: 50,
  ankle: 25,
  hip: 100,
  hipBack: 12,
  hipOut: 40,
  hipIn: 10,
  hipTwist: 30,
  shoulder: 160,
  shoulderSide: 135,
  shoulderBack: 40,
  shoulderTwist: 70,
};
const RAD = Math.PI / 180;
//
const ease = (x, max, knee) => {
  const a = Math.abs(x),
    k = max * (1 - knee);
  if (a <= k) return x;
  const r = max - k;
  return Math.sign(x) * (r > 1e-6 ? k + r * Math.tanh((a - k) / r) : k);
};
function rot(q) {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
  ];
}

/* 
                                                                                                  
                                                      
 */
export function jointLimits(rec, o = {}) {
  const { bones, rig } = rec,
    T = { ...SUIT_LIMITS, ...(typeof o === 'object' ? o : {}) },
    sc = (T.scale ?? 1) * RAD,
    knee = T.soft ?? 0.15;
  const { up, left, fwd } = frameOf(bones, rig, T),
    down = mul(up, -1),
    at = (i) => bones[i].at;
  const plan = rig.limbs.map((L, li) => {
    const A1 = norm(sub(at(L.lower), at(L.upper))),
      A2 = norm(sub(at(L.end), at(L.lower))),
      outw = mul(left, L.side),
      arm = L.kind === 'arm';
    const below = [[], [], []];
    for (let i = 0; i < bones.length; i++)
      if (rig.link[i] >= 0 && rig.link[i] >> 2 === li) for (let k = 0; k < (rig.link[i] & 3); k++) below[k].push(i);
    return { L, A1, A2, outw, arm, below, ids: [L.root, L.upper, L.lower, L.end] };
  });
  //
  const turn = (S, ids, q, c) => {
    const R = rot(q);
    for (const i of ids) {
      const o = 16 * i;
      for (let k = 0; k < 4; k++) {
        const b = o + 4 * k,
          x = S[b] - (k === 3 ? c[0] : 0),
          y = S[b + 1] - (k === 3 ? c[1] : 0),
          z = S[b + 2] - (k === 3 ? c[2] : 0);
        for (let r = 0; r < 3; r++) S[b + r] = R[r] * x + R[3 + r] * y + R[6 + r] * z + (k === 3 ? c[r] : 0);
      }
    }
  };
  const swingCap = (v, ref, max) => {
    const a = Math.acos(clamp(dot(v, ref), -1, 1)),
      b = ease(a, max, knee);
    if (b >= a - 1e-6) return v;
    const ax = norm(cross(ref, v));
    return len(ax) ? qr(qax(ax, b), ref) : v;
  };
  return (S) => {
    for (const { A1, A2, outw, arm, below, ids } of plan)
      for (let k = 0; k < 3; k++) {
        const pa = matQ(S, 16 * ids[k]),
          q = qn(qm(qi(pa), matQ(S, 16 * ids[k + 1]))),
          A = k ? A2 : A1;
        const t = qtwist(q, A),
          v = qr(q, A);
        let v2 = v,
          t2 = t;
        if (k === 0 && arm) {
          const f = dot(v, fwd),
            s = dot(v, outw),
            elev = mix(T.shoulderSide, T.shoulder, clamp(f / (Math.abs(f) + Math.abs(s) + 1e-6)));
          v2 = swingCap(v, down, elev * sc);
          const back = -dot(v2, fwd),
            mb = Math.sin(T.shoulderBack * sc),
            b2 = back > 0 ? ease(back, mb, knee) : back;
          if (b2 < back - 1e-6) v2 = norm(mad(mul(perp(v2, fwd), Math.sqrt(1 - b2 * b2)), fwd, -b2));
          t2 = ease(t, T.shoulderTwist * sc, knee);
        } else if (k === 0) {
          const fl = Math.atan2(dot(v, fwd), dot(v, down)),
            ab = Math.asin(clamp(dot(v, outw), -1, 1));
          const fl2 = ease(fl, (fl > 0 ? T.hip : T.hipBack) * sc, knee),
            ab2 = ease(ab, (ab > 0 ? T.hipOut : T.hipIn) * sc, knee);
          if (fl2 !== fl || ab2 !== ab)
            v2 = norm(
              add(mul(add(mul(down, Math.cos(fl2)), mul(fwd, Math.sin(fl2))), Math.cos(ab2)), mul(outw, Math.sin(ab2))),
            );
          t2 = ease(t, T.hipTwist * sc, knee);
        } else if (k === 1) {
          const inner = perp(arm ? fwd : mul(fwd, -1), A1);
          v2 = swingCap(v, A1, (arm ? T.elbow : T.knee) * sc);
          const back = -dot(v2, inner);
          if (back > 0.02) {
            const b2 = ease(back, 0.1, 0.5);
            if (b2 < back - 1e-6) v2 = norm(mad(mul(perp(v2, inner), Math.sqrt(1 - b2 * b2)), inner, -b2));
          }
          t2 = ease(t, (arm ? T.roll : 20) * sc, knee);
        } else {
          v2 = swingCap(v, A2, (arm ? T.wrist : T.ankle) * sc);
          t2 = ease(t, (arm ? T.roll : 20) * sc, knee);
        }
        if (v2 === v && t2 === t) continue;
        const q2 = qm(qbetween(A, v2), qax(A, t2)),
          d = qm(qm(pa, qm(q2, qi(q))), qi(pa));
        turn(S, below[k], d, xf(S, 16 * ids[k + 1], at(ids[k + 1])));
      }
    return S;
  };
}
