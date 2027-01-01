import { freeArrays } from '../engine/util.js';

const ST = 16;

export function decodeRocks(pk) {
  const { fields: F, meta } = pk,
    nv = F.p0.length,
    pos = new Float32Array(nv * 3),
    att = new Uint32Array(nv),
    att8 = new Uint8Array(att.buffer),
    wear = new Float32Array(nv),
    idx = new Uint32Array(meta.ni);
  let xi = 0;
  for (const m of meta.meshes) {
    const sc = [0, 1, 2].map((c) => (m.hi[c] - m.lo[c]) / m.max),
      src = [F.p0, F.p1, F.p2];
    m.center = [0, 1, 2].map((c) => (m.lo[c] + m.hi[c]) / 2);
    for (const [v0, n, i0, ni] of m.lods) {
      for (let k = v0; k < v0 + n; k++) {
        for (let c = 0; c < 3; c++) pos[k * 3 + c] = m.lo[c] + src[c][k] * sc[c];
        let x = (F.n[k] - 31) / 31,
          y = (F.n[nv + k] - 31) / 31;
        const z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) {
          const t = x;
          x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1);
          y = (1 - Math.abs(t)) * (y < 0 ? -1 : 1);
        }
        const l = 127 / (Math.hypot(x, y, z) || 1);
        att8[k * 4] = Math.round(x * l) & 255;
        att8[k * 4 + 1] = Math.round(y * l) & 255;
        att8[k * 4 + 2] = Math.round(z * l) & 255;
        att8[k * 4 + 3] = F.c[k] * 8;
        wear[k] = F.c[nv + k] / 15;
      }
      let top = 0;
      for (let k = i0; k < i0 + ni; k++) {
        const q = top - (F.i[k] === 255 ? F.x[xi++] : F.i[k]);
        idx[k] = q + v0;
        if (q >= top) top = q + 1;
      }
    }
  }
  const inst = new Float32Array(meta.count * ST);
  for (const [c, st, b] of meta.kc) {
    const A = F['k' + c];
    for (let i = 0; i < meta.count; i++) {
      const v = (A[i] + 32767) * st + b;
      inst[i * ST + c] = c >= 8 && c <= 10 ? Math.exp(v) : v;
    }
  }
  for (let o = 0; o < inst.length; o += ST) inst[o + 9] = inst[o + 10] = inst[o + 8];
  for (const [i, r] of meta.exact || []) inst.set(r, i * ST);
  for (let o = 0; o < inst.length; o += ST) {
    const l = Math.hypot(inst[o + 4], inst[o + 5], inst[o + 6], inst[o + 7]) || 1;
    for (let c = 4; c < 8; c++) inst[o + c] /= l;
    inst[o + 13] = (o * 0.0383 * 7.1) % 1;
    inst[o + 14] = meta.meshes[inst[o + 11]].kind;
  }
  return { meshes: meta.meshes, pos, att, wear, idx, inst, meta };
}
const qrot = (I, o, x, y, z) => {
  const a = I[o + 4],
    b = I[o + 5],
    c = I[o + 6],
    w = I[o + 7],
    tx = 2 * (b * z - c * y),
    ty = 2 * (c * x - a * z),
    tz = 2 * (a * y - b * x);
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
};

const XF = `
struct WRock { p: vec4f, q: vec4f, s: vec4f, a: vec4f };
@in ro w_rv: array<vec4f>; @in ro w_ri: array<WRock>;
fn w_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
`;
export const rockShader = (own) =>
  XF +
  `
struct WRO {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f,
  @location(3) @interpolate(flat) a: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WRO {
  let I = w_ri[ii]; var V = w_rv[vi * 2u]; var A = w_rv[vi * 2u + 1u]; var o: WRO;
  if (I.p.w > 0.0) { V = mix(V, w_rv[(vi + w_NV) * 2u], I.p.w); A = mix(A, w_rv[(vi + w_NV) * 2u + 1u], I.p.w); }
  o.w = I.p.xyz + w_rot(I.q, V.xyz * I.s.xyz * I.s.w); o.n = w_rot(I.q, A.xyz / I.s.xyz);
  o.c = vec3f(V.w, A.w, V.y * I.s.y); o.a = vec4f(I.a.xyz, max(max(I.s.x, I.s.y), I.s.z)); o.pos = toClip(o.w);
  return o;
}
@fragment fn fs(i: WRO) -> SurfaceOut {
  var s = worldPoint(i.w, normalize(i.n), distance(i.w, F.eye.xyz) * F.prm.y, vec4f(i.c.x, i.a.xyz));
  s.occ = s.occ * i.c.y;
  ${own ? 'let sz = select(i.a.w, 6.0, i.a.z > 0.5); s.ext0 = vec4f(0, 0, 0, s.snow); s.ext1.w = 1.0; s.attrs = vec4f(select(i.c.z, 1.0, i.a.z > 0.5), i.a.x, select(i.a.y, 0.35, i.a.z > 0.5), sz); s.id = 4.0;' : ''}
  return shadeSurface(s, evalMaterial(s), vec4f(0));
}`;

function fitMorph(V, base, m, f, c) {
  const [fv, fn] = f,
    [cv, cn] = c,
    ext = Math.max(...[0, 1, 2].map((a) => m.hi[a] - m.lo[a])),
    G = Math.max(4, Math.min(40, Math.round(Math.cbrt(cn)))),
    cs = ext / G;
  const cl = (v, a) => Math.max(0, Math.min(G - 1, Math.floor((v - m.lo[a]) / cs))),
    head = new Int32Array(G * G * G).fill(-1),
    nxt = new Int32Array(cn);
  for (let k = 0; k < cn; k++) {
    const o = (cv + k) * 8,
      h = (cl(V[o + 2], 2) * G + cl(V[o + 1], 1)) * G + cl(V[o], 0);
    nxt[k] = head[h];
    head[h] = k;
  }
  let last = -1,
    tgt = cv;
  for (let v = fv; v < fv + fn; v++) {
    const o = v * 8,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2];
    if (last < 0 || V[last] !== x || V[last + 1] !== y || V[last + 2] !== z) {
      const ci = cl(x, 0),
        cj = cl(y, 1),
        ck = cl(z, 2);
      let best = 1e30;
      for (let R = 0; R < G; R++) {
        for (let k = Math.max(0, ck - R); k <= Math.min(G - 1, ck + R); k++)
          for (let j = Math.max(0, cj - R); j <= Math.min(G - 1, cj + R); j++)
            for (let i = Math.max(0, ci - R); i <= Math.min(G - 1, ci + R); i++) {
              if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== R) continue;
              for (let q = head[(k * G + j) * G + i]; q >= 0; q = nxt[q]) {
                const p = (cv + q) * 8,
                  d = (V[p] - x) ** 2 + (V[p + 1] - y) ** 2 + (V[p + 2] - z) ** 2;
                if (d < best) {
                  best = d;
                  tgt = cv + q;
                }
              }
            }
        if (best <= (R * cs) ** 2) break;
      }
      last = o;
    }
    const p = tgt * 8,
      h = (cl(V[p + 2], 2) * G + cl(V[p + 1], 1)) * G + cl(V[p], 0);
    let bn = p,
      bd = -9;
    for (let q = head[h]; q >= 0; q = nxt[q]) {
      const r = (cv + q) * 8;
      if (V[r] === V[p] && V[r + 1] === V[p + 1] && V[r + 2] === V[p + 2]) {
        const d = V[r + 4] * V[o + 4] + V[r + 5] * V[o + 5] + V[r + 6] * V[o + 6];
        if (d > bd) {
          bd = d;
          bn = r;
        }
      }
    }
    for (let a = 0; a < 8; a++) V[base + o + a] = V[bn + a];
  }
}
const CASTER =
  XF +
  `@vertex fn vsCaster(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f { let I = w_ri[k]; return casterClip(I.p.xyz + w_rot(I.q, w_rv[i * 2u].xyz * I.s.xyz)); }`;

export function makeRocks(E, R, W, lift) {
  const { g, device } = E,
    nv = R.wear.length,
    D = W._,
    M = R.meshes;
  const I0 = R.inst;
  for (let o = 0; o < I0.length; o += ST) if (I0[o + 14] < 0.5) I0[o + 1] += lift(I0[o], I0[o + 2]);
  for (let o = 0; o < I0.length; o += ST)
    if (I0[o + 14] > 2.5) {
      const m = M[I0[o + 11]];
      for (const [v0, n] of m.lods)
        for (let k = v0; k < v0 + n; k++) {
          const x = R.pos[k * 3] + I0[o],
            y = R.pos[k * 3 + 1] + I0[o + 1],
            z = R.pos[k * 3 + 2] + I0[o + 2];
          if (Math.abs(x - D.gD.cx) < D.gD.size / 2 && Math.abs(z - D.gD.cz) < D.gD.size / 2 && y > D.gB.at(x, z) - 1.5)
            R.pos[k * 3 + 1] -= D.gS.at(x, z);
        }
    }
  const V = new Float32Array(nv * 16);
  for (let k = 0; k < nv; k++) {
    const a = R.att[k],
      o = k * 8;
    V[o] = R.pos[k * 3];
    V[o + 1] = R.pos[k * 3 + 1];
    V[o + 2] = R.pos[k * 3 + 2];
    V[o + 3] = R.wear[k];
    V[o + 4] = ((a << 24) >> 24) / 127;
    V[o + 5] = ((a << 16) >> 24) / 127;
    V[o + 6] = ((a << 8) >> 24) / 127;
    V[o + 7] = Math.min(1, (a >>> 24) / 248);
  }
  const placed = new Set(R.meta.stones);
  for (let o = 0; o < I0.length; o += ST) placed.add(I0[o + 11]);
  let top = 0;
  for (const m of M) {
    m.hr = 0.5 * Math.hypot(...[0, 1, 2].map((c) => m.hi[c] - m.lo[c]));
    m.th = m.lods.slice(1).map((c, i) => {
      if (placed.has(M.indexOf(m))) {
        fitMorph(V, nv * 8, m, m.lods[i], c);
        top = Math.max(top, m.lods[i][0] + m.lods[i][1]);
      }
      return (m.kind === 3 ? 1.2 : 2) * Math.sqrt(c[3] / 3);
    });
    for (let i = 1; i < m.th.length; i++) m.th[i] = Math.min(m.th[i], m.th[i - 1] / 1.6);
  }
  const VU = V.subarray(0, (nv + Math.min(top, nv)) * 8),
    VB = g.sbo(VU.byteLength, VU),
    IB = g.buf(R.idx.byteLength, GPUBufferUsage.INDEX, R.idx);
  const stoneMeshes = R.meta.stones.map((mi) => {
    const m = M[mi],
      [v0, n, i0, ni] = m.lods[Math.min(1, m.lods.length - 1)],
      dia = Math.max(...[0, 1, 2].map((c) => m.hi[c] - m.lo[c]));
    const p = new Float32Array(n * 3),
      nn = new Float32Array(n * 3);
    for (let k = 0; k < n * 3; k++) {
      p[k] = (R.pos[v0 * 3 + k] - m.center[k % 3]) / dia;
      nn[k] = V[(v0 + ((k / 3) | 0)) * 8 + 4 + (k % 3)];
    }
    return { positions: p, normals: nn, indices: R.idx.slice(i0, i0 + ni).map((q) => q - v0), mi, dia };
  });
  const extra = [];
  W.looseStones.forEach((s, i) => {
    const S = stoneMeshes[s.mesh],
      m = M[S.mi],
      sc = (2 * s.radius) / S.dia,
      q = s.quat || [0, 0, 0, 1],
      rec = new Float32Array(ST);
    rec.set(q, 4);
    const c = qrot(rec, 0, ...m.center.map((v) => v * sc));
    extra.push(
      s.position[0] - c[0],
      s.position[1] - c[1],
      s.position[2] - c[2],
      s.radius * 1.5,
      ...q,
      sc,
      sc,
      sc,
      S.mi,
      0.3,
      (i * 0.618) % 1,
      0,
      1,
    );
  });
  stoneMeshes.forEach((s) => {
    delete s.mi;
    delete s.dia;
  });
  freeArrays(V);
  const nFixed = I0.length / ST,
    all = new Float32Array(I0.length + extra.length);
  all.set(I0);
  all.set(extra, I0.length);
  let count = all.length / ST;
  const C = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const o = i * ST,
      m = M[all[o + 11]],
      c = qrot(all, o, m.center[0] * all[o + 8], m.center[1] * all[o + 9], m.center[2] * all[o + 10]);
    C.set(
      [all[o] + c[0], all[o + 1] + c[1], all[o + 2] + c[2], m.hr * Math.max(all[o + 8], all[o + 9], all[o + 10])],
      i * 4,
    );
  }
  const OB = new Float32Array((count + 1) * ST),
    GB = g.sbo(OB.byteLength),
    slots = [];
  M.forEach((m) => {
    m.slot = slots.length;
    m.lods.forEach((l) => slots.push({ i0: l[2], ni: l[3] }));
  });
  const nS = slots.length,
    cnt = new Int32Array(nS),
    start = new Int32Array(nS + 1),
    pick = new Int32Array(count * 2),
    pk = new Float32Array(count * 2);
  let nvis = 0,
    tris = 0;
  const draws = [];
  const cs = [];
  for (let i = 0; i < nFixed; i++) {
    const o = i * ST,
      m = M[all[o + 11]];
    if (C[i * 4 + 3] < 2.5 && m.kind === 0) continue;
    const l = m.kind === 0 ? m.lods.length - 1 : Math.min(1, m.lods.length - 1);
    cs.push([m.slot + l, i]);
  }
  cs.sort((a, b) => a[0] - b[0]);
  const CD = new Float32Array(Math.max(1, cs.length) * ST);
  cs.forEach(([, i], k) => CD.set(all.subarray(i * ST, i * ST + ST), k * ST));
  const CB = g.sbo(CD.byteLength, CD);
  E.caster?.({
    name: 'rocks',
    wgsl: CASTER,
    bind: { w_rv: VB, w_ri: CB },
    draw(rp, f, view) {
      rp.setIndexBuffer(IB, 'uint32');
      let run = -1,
        s0 = 0,
        len = 0;
      const c = view.center || [0, 0, 0],
        R2 = view.radius || 1e9;
      const flush = () => {
        if (len) rp.drawIndexed(slots[run].ni, len, slots[run].i0, 0, s0);
        len = 0;
      };
      for (let k = 0; k < cs.length; k++) {
        const [sl, i] = cs[k],
          r = C[i * 4 + 3] + R2 * 1.5;
        const on = (C[i * 4] - c[0]) ** 2 + (C[i * 4 + 2] - c[2]) ** 2 < r * r;
        if (!on || sl !== run) {
          flush();
          run = sl;
          s0 = k;
        }
        if (on) len++;
        else s0 = k + 1;
      }
      flush();
    },
  });
  let pt, bind;
  return {
    stoneMeshes,
    hideLoose() {
      count = nFixed;
    },
    async ready(base, own) {
      pt = await E.surface('rocks', base + `const w_NV = ${nv}u;` + rockShader(own), { cull: 'back' });
      bind = pt.bind({ w_rv: VB, w_ri: GB });
    },
    draw(rp) {
      if (!draws.length) return;
      rp.setPipeline(pt.pipe);
      rp.setBindGroup(0, bind);
      rp.setIndexBuffer(IB, 'uint32');
      for (const d of draws) rp.drawIndexed(d.s.ni, d.n, d.s.i0, 0, d.o);
    },
    update(cam, H) {
      const e = cam.eye,
        fw = cam.f,
        tx = Math.hypot(...cam.r),
        ty = Math.hypot(...cam.u),
        rx = cam.r.map((v) => v / tx),
        ux = cam.u.map((v) => v / ty),
        px = (2 * cam.ty) / H,
        sx = Math.hypot(1, tx),
        sy = Math.hypot(1, ty);
      cnt.fill(0);
      let n = 0;
      tris = 0;
      for (let i = 0; i < count; i++) {
        const x = C[i * 4] - e[0],
          y = C[i * 4 + 1] - e[1],
          z = C[i * 4 + 2] - e[2],
          r = C[i * 4 + 3],
          zc = x * fw[0] + y * fw[1] + z * fw[2];
        if (
          zc < -r ||
          Math.abs(x * rx[0] + y * rx[1] + z * rx[2]) - zc * tx > r * sx ||
          Math.abs(x * ux[0] + y * ux[1] + z * ux[2]) - zc * ty > r * sy
        )
          continue;
        const m = M[all[i * ST + 11]],
          p = r / (Math.max(zc, 0.1) * px);
        let k = 1;
        if (m.kind < 2.5) {
          const lo = m.kind === 0 ? 2.5 : 1;
          if (p < lo) continue;
          k = Math.min(1, (p - lo) / lo);
        }
        let l = 0,
          mo = 0;
        for (; l < m.th.length; l++) {
          const t = m.th[l];
          if (p > t) {
            mo = Math.max(0, 1 - (p - t) / (t * 0.35));
            break;
          }
        }
        const s = m.slot + l;
        pick[n * 2] = s;
        pick[n * 2 + 1] = i;
        pk[n * 2] = k;
        pk[n * 2 + 1] = mo;
        cnt[s]++;
        n++;
        tris += slots[s].ni / 3;
      }
      nvis = n;
      start[0] = 0;
      for (let s = 0; s < nS; s++) start[s + 1] = start[s] + cnt[s];
      draws.length = 0;
      for (let s = 0; s < nS; s++) if (cnt[s]) draws.push({ s: slots[s], n: cnt[s], o: start[s] });
      for (let j = 0; j < n; j++) {
        const o = start[pick[j * 2]]++ * ST,
          i = pick[j * 2 + 1] * ST;
        for (let q = 0; q < ST; q++) OB[o + q] = all[i + q];
        OB[o + 3] = pk[j * 2 + 1];
        OB[o + 11] = pk[j * 2];
      }
      if (n) device.queue.writeBuffer(GB, 0, OB, 0, n * ST);
    },
    stats: () => ({ rocks: nvis, rockTris: tris, rockDraws: draws.length, rockTotal: count }),
    dispose() {
      VB.destroy();
      IB.destroy();
      GB.destroy();
      CB.destroy();
    },
  };
}
