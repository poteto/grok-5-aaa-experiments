export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;

export function chainWeights(ch, s, out) {
  const n = ch.n;
  let prev = 1;
  for (let j = 0; j < n; j++) {
    let next = 0;
    if (j + 1 < n) {
      const k = j + 1;
      next = sstep(ch.at[k] - ch.lo[k], ch.at[k] + ch.hi[k], s);
      if (next > prev) next = prev;
    }
    out[j] = prev - next;
    prev = next;
  }
  return out;
}

function makeChain(points, bones) {
  const n = bones.length,
    at = [0],
    dir = [],
    len = [];
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1e-4;
    dir.push([dx / l, dy / l]);
    len.push(l);
    at.push(at[i] + l);
  }
  const nrm = [];
  for (let i = 0; i <= n; i++) {
    const a = dir[Math.max(0, i - 1)],
      b = dir[Math.min(n - 1, i)];
    let x = a[0] + b[0],
      y = a[1] + b[1];
    const l = Math.hypot(x, y) || 1;
    nrm.push([x / l, y / l]);
  }
  return {
    n,
    bones,
    points,
    at,
    dir,
    len,
    nrm,
    lo: new Array(n).fill(0.01),
    hi: new Array(n).fill(0.01),
    total: at[n],
  };
}

export function chainPoint(ch, s) {
  let i = 0;
  while (i < ch.n - 1 && s > ch.at[i + 1]) i++;
  const t = s - ch.at[i],
    p = ch.points[i],
    d = ch.dir[i];
  return [p[0] + d[0] * t, p[1] + d[1] * t, 0];
}

export function chainCoord(ch, x, y, reach = 0.2) {
  let best = 1e9,
    bs = 0;
  for (let i = 0; i < ch.n; i++) {
    const a = ch.points[i],
      b = ch.points[i + 1],
      na = ch.nrm[i],
      nb = ch.nrm[i + 1];
    const da = (x - a[0]) * na[0] + (y - a[1]) * na[1],
      db = (x - b[0]) * nb[0] + (y - b[1]) * nb[1];
    let u;
    if (i === 0 && da < 0) u = da / ch.len[i];
    else if (i === ch.n - 1 && db > 0) u = 1 + db / ch.len[i];
    else if (da >= 0 && db <= 0) u = da / Math.max(1e-9, da - db);
    else continue;
    const t = clamp(u, 0, 1) * ch.len[i],
      d = ch.dir[i];
    const dist = Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t);
    if (dist < best) {
      best = dist;
      bs = ch.at[i] + u * ch.len[i];
    }
  }
  if (best < 1e9 && best < reach) return bs;
  for (let i = 0; i < ch.n; i++) {
    const a = ch.points[i],
      d = ch.dir[i],
      t = clamp((x - a[0]) * d[0] + (y - a[1]) * d[1], 0, ch.len[i]);
    const dist = Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t);
    if (dist < best) {
      best = dist;
      bs = ch.at[i] + t;
    }
  }
  return bs;
}

export function chainNearest(ch, x, y, out) {
  let best = 1e9,
    bs = 0;
  for (let i = 0; i < ch.n; i++) {
    const a = ch.points[i],
      d = ch.dir[i],
      t = clamp((x - a[0]) * d[0] + (y - a[1]) * d[1], 0, ch.len[i]);
    const dist = Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t);
    if (dist < best) {
      best = dist;
      bs = ch.at[i] + t;
    }
  }
  out[0] = best;
  out[1] = bs;
  return out;
}

export function axialWeights(ch, s, out) {
  let r = mix(
    mix(ch.rTail, ch.rBody, sstep(ch.at[ch.iPel] - 2 * ch.rTail, ch.at[ch.iPel] + ch.rBody, s)),
    ch.rNeck,
    sstep(ch.at[ch.iNeck] - ch.rBody, ch.at[ch.iNeck] + ch.rNeck, s),
  );
  if (ch.rRoot) r += ch.rRoot * Math.exp(-(((s - ch.at[ch.iPel]) / (1.6 * ch.rTail)) ** 2));
  const H = ch.iHead,
    hw = sstep(ch.at[H] - ch.headBack, ch.at[H] + ch.headFwd, s);
  let prev = 1;
  for (let j = 0; j < H; j++) {
    const next = j + 1 < H ? sstep(ch.at[j + 1] - r, ch.at[j + 1] + r, s) : 0;
    out[j] = (prev - next) * (1 - hw);
    prev = next;
  }
  out[H] = hw;
  return out;
}

export function buildRig(skel) {
  const B = skel.bones,
    I = skel.index;
  const tails = skel.names
    .filter((n) => /^tail\d+$/.test(n))
    .sort((a, b) => +a.slice(4) - +b.slice(4))
    .map((n) => I[n]);
  const spine = ['pelvis', 'spine1', 'spine2', 'spine3', 'chest'].map((n) => I[n]);
  const neck = ['neck1', 'neck2', 'neck3'].map((n) => I[n]);
  const U = B[I.femurR].len;
  const pts = [],
    bones = [];
  for (let i = tails.length - 1; i >= 0; i--) {
    pts.push(B[tails[i]].tail);
    bones.push(tails[i]);
  }
  const iPel = bones.length;
  pts.push(B[tails[0]].head);
  bones.push(spine[0]);
  for (let i = 1; i < 5; i++) {
    pts.push(B[spine[i]].head);
    bones.push(spine[i]);
  }
  const iNeck = bones.length;
  for (const b of neck) {
    pts.push(B[b].head);
    bones.push(b);
  }
  const iHead = bones.length;
  pts.push(B[I.head].head);
  bones.push(I.head);
  pts.push(B[I.head].tail);
  const ax = makeChain(pts, bones);
  ax.iPel = iPel;
  ax.iNeck = iNeck;
  ax.iHead = iHead;
  const seg = B[spine[1]].len,
    nl = B[neck[0]].len,
    tl = B[tails[0]].len;
  Object.assign(ax, { rTail: 1.0 * tl, rBody: 1.0 * seg, rNeck: 1.0 * nl, headBack: 1.8 * nl, headFwd: 0.6 * nl });
  const wide = {
    ...ax,
    rTail: 1.5 * tl,
    rRoot: 0.4 * tl,
    rBody: 1.7 * seg,
    rNeck: 1.5 * nl,
    headBack: 2.6 * nl,
    headFwd: 0.6 * nl,
  };
  const s0 = 0,
    s1 = ax.at[iHead] + 0.8 * nl;
  const ns = Math.max(32, Math.ceil((s1 - s0) / (0.08 * U)) + 1),
    ds = (s1 - s0) / (ns - 1);
  const stations = [],
    tmp = new Float64Array(ax.n);
  for (let i = 0; i < ns; i++) {
    const s = s0 + i * ds;
    axialWeights(wide, s, tmp);
    const w = [];
    for (let j = 0; j < ax.n; j++) if (tmp[j] > 1e-4) w.push([bones[j], tmp[j]]);
    const sum = w.reduce((a, q) => a + q[1], 0);
    for (const q of w) q[1] /= sum;
    stations.push({ s, c: chainPoint(ax, s), w });
  }
  const limbs = ['FR', 'FL', 'HR', 'HL'].map((name, li) => {
    const g = skel.legs[name],
      o = g.fore ? 1 : 0,
      ch4 = g.chain.slice(o);
    const P = [...ch4.map((b) => B[b].head), B[ch4[3]].tail];
    const ch = makeChain(P, ch4);
    const r = g.fore ? [0, 0.32, 0.16, 0.09] : [0, 0.36, 0.15, 0.09];
    for (let j = 1; j < 4; j++) ch.lo[j] = ch.hi[j] = r[j] * U;
    ch.lo[3] = 0.14 * U;
    ch.hi[3] = 0.04 * U;
    return {
      name,
      li,
      fore: g.fore,
      side: g.side,
      chain: ch,
      scap: g.fore ? g.chain[0] : -1,
      root: g.fore ? I.chest : I.pelvis,
      P,
    };
  });
  return {
    joints: spine.map((b) => B[b].head),
    U,
    ax,
    wide,
    stations,
    s0,
    ds,
    ns,
    limbs,
    tails,
    spine,
    neck,
    nb: B.length,
  };
}

export function quatFromMat(M, o, out) {
  const m00 = M[o],
    m10 = M[o + 1],
    m20 = M[o + 2],
    m01 = M[o + 4],
    m11 = M[o + 5],
    m21 = M[o + 6],
    m02 = M[o + 8],
    m12 = M[o + 9],
    m22 = M[o + 10];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = s / 4;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = s / 4;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = s / 4;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = s / 4;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
  out[3] = w / l;
}

export const FS = 8;

export function frameCount(rig) {
  return rig.nb + 2 * rig.ns;
}

function relPitch(M, a, b, dx, dy) {
  const A = a * 16,
    Bo = b * 16;
  const wx = M[Bo] * dx + M[Bo + 4] * dy,
    wy = M[Bo + 1] * dx + M[Bo + 5] * dy,
    wz = M[Bo + 2] * dx + M[Bo + 6] * dy;
  const lx = M[A] * wx + M[A + 1] * wy + M[A + 2] * wz,
    ly = M[A + 4] * wx + M[A + 5] * wy + M[A + 6] * wz;
  return Math.atan2(dx * ly - dy * lx, dx * lx + dy * ly);
}

export function makeFrameSolver(rig) {
  const nb = rig.nb,
    Q = new Float64Array(nb * 4),
    q = [0, 0, 0, 1];
  const ax = rig.ax,
    sP = ax.at[ax.iPel],
    sN = ax.at[ax.iNeck],
    L = sN - sP;
  const prof = rig.stations.map((st) => {
    const u = (st.s - sP) / L;
    return {
      rib: sstep(0.5, 0.75, u) * sstep(1.08, 0.88, u),
      belly: sstep(0.12, 0.42, u) * sstep(0.95, 0.62, u),
      waist: sstep(0.2, 0.42, u) * sstep(0.75, 0.5, u),
      cage: sstep(0.55, 0.8, u) * sstep(1.1, 0.9, u),
      root: Math.exp(-(((st.s - sP + 0.1 * rig.U) / (0.4 * rig.U)) ** 2)),
    };
  });
  function solve(M, breath, F) {
    for (let b = 0; b < nb; b++) {
      const o = b * 16,
        f = b * FS;
      quatFromMat(M, o, q);
      Q[b * 4] = F[f] = q[0];
      Q[b * 4 + 1] = F[f + 1] = q[1];
      Q[b * 4 + 2] = F[f + 2] = q[2];
      Q[b * 4 + 3] = F[f + 3] = q[3];
      F[f + 4] = M[o + 12];
      F[f + 5] = M[o + 13];
      F[f + 6] = M[o + 14];
      F[f + 7] = 0;
    }
    const ribK = 0.02 * ((breath ?? 0.5) - 0.5) * 2;
    const flex = -relPitch(M, rig.spine[0], rig.spine[4], 1, 0);
    let span = 0,
      span0 = 0;
    for (let i = 1; i < 4; i++) {
      const A = rig.spine[i] * 16,
        Bo = rig.spine[i + 1] * 16,
        h0 = rig.joints[i],
        h1 = rig.joints[i + 1];
      let d2 = 0;
      for (let k = 0; k < 3; k++) {
        const d =
          M[Bo + k] * h1[0] +
          M[Bo + 4 + k] * h1[1] +
          M[Bo + 8 + k] * h1[2] +
          M[Bo + 12 + k] -
          (M[A + k] * h0[0] + M[A + 4 + k] * h0[1] + M[A + 8 + k] * h0[2] + M[A + 12 + k]);
        d2 += d * d;
      }
      span += Math.sqrt(d2);
      span0 += Math.hypot(h1[0] - h0[0], h1[1] - h0[1]);
    }
    const gather = clamp(1 - span / span0, 0, 0.15);
    let reach = 0,
      coil = 0;
    for (const l of rig.limbs) {
      const ch = l.chain,
        up = relPitch(M, l.root, ch.bones[0], ch.dir[0][0], ch.dir[0][1]),
        fold = relPitch(M, ch.bones[0], ch.bones[1], ch.dir[1][0], ch.dir[1][1]);
      let k;
      if (l.fore) {
        k = sstep(0.7, 1.5, fold);
        F[ch.bones[1] * FS + 7] = 1.2 * sstep(0.2, 1.0, up) * sstep(0.2, 0.7, flex);
      } else {
        reach -= 0.5 * up;
        k = sstep(0.4, 1.0, -fold) * sstep(-0.5, 0.1, up);
        k = Math.min(1, k + 0.3 * sstep(0.03, 0.1, gather) * sstep(0.2, 0.6, -fold));
        coil += 0.5 * k;
      }
      F[ch.bones[0] * FS + 7] = (l.fore ? 0.55 : 0.4) * k;
    }
    const ext = sstep(0.5, 1.4, reach);
    const arch = sstep(0.3, 1.2, flex);
    const fillK = 0.85 * arch * (1 - 0.6 * coil) + 1.5 * gather;
    const waistK = 0.8 * arch * (1 - 0.6 * coil),
      cageK = 0.3 * ext;
    const rootK = sstep(0.05, 0.5, -relPitch(M, rig.spine[0], rig.tails[1], -1, 0));
    for (let i = 0; i < rig.ns; i++) {
      const st = rig.stations[i],
        [cx, cy, cz] = st.c;
      let qx = 0,
        qy = 0,
        qz = 0,
        qw = 0,
        px = 0,
        py = 0,
        pz = 0;
      const r0 = st.w[0][0] * 4;
      for (let k = 0; k < st.w.length; k++) {
        const b = st.w[k][0],
          w = st.w[k][1],
          o = b * 16,
          e = b * 4;
        const sg = Q[e] * Q[r0] + Q[e + 1] * Q[r0 + 1] + Q[e + 2] * Q[r0 + 2] + Q[e + 3] * Q[r0 + 3] < 0 ? -w : w;
        qx += Q[e] * sg;
        qy += Q[e + 1] * sg;
        qz += Q[e + 2] * sg;
        qw += Q[e + 3] * sg;
        px += w * (M[o] * cx + M[o + 4] * cy + M[o + 8] * cz + M[o + 12]);
        py += w * (M[o + 1] * cx + M[o + 5] * cy + M[o + 9] * cz + M[o + 13]);
        pz += w * (M[o + 2] * cx + M[o + 6] * cy + M[o + 10] * cz + M[o + 14]);
      }
      const l = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= l;
      qy /= l;
      qz /= l;
      qw /= l;
      const f = (nb + i) * FS;
      const tx = 2 * (qy * cz - qz * cy),
        ty = 2 * (qz * cx - qx * cz),
        tz = 2 * (qx * cy - qy * cx);
      F[f] = qx;
      F[f + 1] = qy;
      F[f + 2] = qz;
      F[f + 3] = qw;
      F[f + 4] = px - (cx + qw * tx + qy * tz - qz * ty);
      F[f + 5] = py - (cy + qw * ty + qz * tx - qx * tz);
      F[f + 6] = pz - (cz + qw * tz + qx * ty - qy * tx);
      const P = prof[i];
      F[f + 7] = 0;
      F[f + rig.ns * FS + 7] = ribK * 4 * P.rib + fillK * P.belly + waistK * P.waist + cageK * P.cage + rootK * P.root;
    }
    return F;
  }
  return { solve };
}

export function deformCPU(body, F, relaxCPU) {
  const Qout = new Float32Array(body.vertexCount * 4);
  const { index, weight, center, vol, fix, NI, relax } = body.deformBind,
    D = body.data,
    n = body.vertexCount,
    O = new Float32Array(n * 3);
  const rot = (x, y, z, w, a, b, c) => {
    const tx = 2 * (y * c - z * b),
      ty = 2 * (z * a - x * c),
      tz = 2 * (x * b - y * a);
    return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
  };
  for (let v = 0; v < n; v++) {
    const f0 = index[v * NI] * FS,
      k = F[vol[v * 4 + 3] * FS + 7];
    const k2 = F[fix[v * 4 + 3] * FS + 7];
    const p = [0, 1, 2].map((j) => D[v * 20 + j] + vol[v * 4 + j] * k + fix[v * 4 + j] * k2);
    const c = [center[v * 4], center[v * 4 + 1], center[v * 4 + 2]];
    const L = [0, 0, 0],
      C = [0, 0, 0],
      q = [0, 0, 0, 0];
    for (let i = 0; i < NI; i++) {
      const w = weight[v * NI + i];
      if (w <= 0) continue;
      const f = index[v * NI + i] * FS;
      const a = rot(F[f], F[f + 1], F[f + 2], F[f + 3], ...p),
        b = rot(F[f], F[f + 1], F[f + 2], F[f + 3], ...c);
      const s = F[f] * F[f0] + F[f + 1] * F[f0 + 1] + F[f + 2] * F[f0 + 2] + F[f + 3] * F[f0 + 3] < 0 ? -w : w;
      for (let j = 0; j < 3; j++) {
        L[j] += w * (a[j] + F[f + 4 + j]);
        C[j] += w * (b[j] + F[f + 4 + j]);
      }
      for (let j = 0; j < 4; j++) q[j] += s * F[f + j];
    }
    const l = Math.hypot(...q);
    if (Qout) for (let j = 0; j < 4; j++) Qout[v * 4 + j] = q[j] / l;
    const r = rot(q[0] / l, q[1] / l, q[2] / l, q[3] / l, p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    for (let j = 0; j < 3; j++) O[v * 3 + j] = mix(L[j], C[j] + r[j], center[v * 4 + 3]);
  }
  if (relaxCPU && relax) relaxCPU(relax, O, Qout, rot);
  return O;
}
