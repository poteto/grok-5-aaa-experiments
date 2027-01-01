import { LOD_WGSL } from '../../shared.js';
import OPT from './opt.js';

const K1 = 540 / Math.tan((25 * Math.PI) / 180);

export const LOOK = {
  errK: 1.0,
  minPx: 14,
  shotK: { 4: 0.85, 5: 0.85, 6: 1.0, 7: 1.0 },
  heroK: 4.0,
  keep: 0.8,
  shadow: 0.8,
  lift: 0.03,
  gain: 1.0,
  sunGain: 1.05,
  bend: 0.6,
  cav: 0.9,
  hKeep: 0.85,
  hBend: 0.6,
  hCav: 1.0,
  hGain: 0.92,
  hSun: 0.95,
  hTone: 0.3,
  ...(OPT.looseLook || {}),
};

function crease(P, I, A, lim, tag, tag2, X) {
  const nv = P.length / 3,
    nt = I.length / 3,
    FN = new Float32Array(nt * 3),
    FA = new Float32Array(nt),
    start = new Int32Array(nv + 1),
    adj = new Int32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.sqrt(x * x + y * y + z * z) || 1e-12;
    FN[t * 3] = x / l;
    FN[t * 3 + 1] = y / l;
    FN[t * 3 + 2] = z / l;
    FA[t] = Math.sqrt(l);
  }
  for (let k = 0; k < I.length; k++) start[I[k] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const fill = start.slice(0, nv);
  for (let k = 0; k < I.length; k++) adj[fill[I[k]]++] = k;
  const cap = nt * 3,
    oP = new Float32Array(cap * 3),
    oN = new Float32Array(cap * 3),
    oA = new Float32Array(cap * 4),
    oI = new Uint32Array(cap);
  let n = 0;
  const seed = new Int32Array(16);
  for (let v = 0; v < nv; v++) {
    const s0 = start[v],
      s1 = start[v + 1];
    if (s0 === s1) continue;
    let best = s0;
    for (let k = s0 + 1; k < s1; k++) if (FA[(adj[k] / 3) | 0] > FA[(adj[best] / 3) | 0]) best = k;
    const tmp = adj[s0];
    adj[s0] = adj[best];
    adj[best] = tmp;
    const g0 = n;
    for (let k = s0; k < s1; k++) {
      const c = adj[k],
        t = ((c / 3) | 0) * 3,
        w = FA[t / 3];
      let g = -1,
        bd = n - g0 >= 4 ? -2 : lim;
      for (let q = g0; q < n; q++) {
        const e = seed[q - g0],
          d = FN[e] * FN[t] + FN[e + 1] * FN[t + 1] + FN[e + 2] * FN[t + 2];
        if (d > bd) {
          bd = d;
          g = q;
        }
      }
      if (g < 0) {
        if (n - g0 >= 4) g = g0;
        else {
          g = n++;
          seed[g - g0] = t;
          oP[g * 3] = P[v * 3];
          oP[g * 3 + 1] = P[v * 3 + 1];
          oP[g * 3 + 2] = P[v * 3 + 2];
          oA[g * 4] = A[v * 2];
          oA[g * 4 + 1] = A[v * 2 + 1];
          oA[g * 4 + 2] = tag;
          oA[g * 4 + 3] = X ? tag2 + X[v] : tag2;
        }
      }
      oN[g * 3] += FN[t] * w;
      oN[g * 3 + 1] += FN[t + 1] * w;
      oN[g * 3 + 2] += FN[t + 2] * w;
      oI[c] = g;
    }
  }
  for (let g = 0; g < n * 3; g += 3) {
    const l = Math.sqrt(oN[g] * oN[g] + oN[g + 1] * oN[g + 1] + oN[g + 2] * oN[g + 2]) || 1;
    oN[g] /= l;
    oN[g + 1] /= l;
    oN[g + 2] /= l;
  }
  return { positions: oP.slice(0, n * 3), normals: oN.slice(0, n * 3), attrs: oA.slice(0, n * 4), indices: oI };
}

export function prepare(pk) {
  const t0 = performance.now(),
    M = pk.meta,
    F = pk.fields,
    NV = M.NV,
    chains = new Map();
  let xi = 0;
  const lim = Math.cos(((LOOK.crease ?? 38) * Math.PI) / 180);
  M.list.forEach((m, key) => {
    const L = m.l.map((l, li) => {
      const P = new Float32Array(l.nv * 3),
        A = new Float32Array(l.nv * 2),
        I = new Uint32Array(l.ni);
      for (let c = 0; c < 3; c++) {
        const u = F['p' + c];
        let v = 0;
        for (let i = 0; i < l.nv; i++) {
          const w = l.v0 + i;
          let e = u[w] | (u[NV + w] << 8);
          e = (e >>> 1) ^ -(e & 1);
          v += e;
          P[i * 3 + c] = v / M.Q;
        }
      }
      for (let i = 0; i < l.nv; i++) {
        A[i * 2] = F.a[l.v0 + i] / 31;
        A[i * 2 + 1] = F.a[NV + l.v0 + i] / 15;
      }
      let top = 0;
      for (let k = 0; k < l.ni; k++) {
        let r = F.i[l.i0 + k];
        if (r === 255) r = F.x[xi++];
        I[k] = r ? top - r : top++;
      }
      let X = null;
      if (m.at && m.ex && F.e) {
        X = new Float32Array(l.nv);
        for (let i = 0; i < l.nv; i++) X[i] = F.e[l.v0 + i] / 40;
      }
      const o = crease(P, I, A, lim, li + 1, m.at ? 2 : 1, X);
      o.err = l.e;
      o.tris = l.ni / 3;
      return o;
    });
    chains.set(key, { ...m, key, L });
  });
  return { chains, meta: M, fields: F, ms: performance.now() - t0 };
}

let S = null;

function dists(ch, scale) {
  if (ch.at) scale *= LOOK.heroK;
  const d = [];
  let prev = 0;
  for (let i = 0; i + 1 < ch.L.length; i++) {
    prev = Math.max(ch.L[i + 1].err * LOOK.errK * K1 * scale, prev * 1.15, 1e-3);
    d.push(prev);
  }
  return d;
}

const fx = (x) => (+x).toFixed(4);

function edit(code, dbg) {
  if (!code || code.includes('rgl_on') || !code.includes('fn meshSurface(')) return code;
  const rep = (a, b) => {
    if (code.includes(a)) code = code.replace(a, () => b);
  };
  const head = 'var lift = 0.0;';
  if (!code.includes(head) || !code.includes('let loose = ')) return code;
  rep(head, `${head} let rgl_on = loose && i.attrs.w > 0.5; let rgl_hero = loose && i.attrs.w > 1.5;`);
  const pick = (h, o) => `select(${fx(o)}, ${fx(h)}, rgl_hero)`;
  rep(
    'lift = small * i.scale * 0.8;',
    `lift = small * i.scale * 0.8;
    if (rgl_on) { n0 = normalize(mix(i.n, n0, ${pick(LOOK.hBend, LOOK.bend)}) + vec3f(0, 1e-4, 0)); lift += ${fx(LOOK.lift)} * i.scale; }`,
  );
  rep(
    'let sun = b_sun(i.p + n0 * lift, n0, i.fp);',
    `let sun = b_sun(i.p + n0 * lift + select(vec3f(0), SUN * (max(i.attrs.w - 2.0, 0.0) * i.scale), rgl_hero), n0, i.fp);`,
  );
  rep(
    'var col = b_colour(',
    `if (rgl_on) { T.g *= mix(1.0, ${pick(LOOK.hKeep, LOOK.keep)}, near); }
  if (rgl_hero) { T.t = mix(1.0, T.t, ${fx(1 - (1 - LOOK.hKeep) * 0.6)}); T.h *= ${fx(0.4 + 0.6 * LOOK.hKeep)}; }
  var col = b_colour(`,
  );
  rep(
    'var m = b_finish(s, T, col, occ,',
    `if (rgl_on) { col *= ${pick(LOOK.hGain, LOOK.gain)}; }
  if (rgl_hero) { col *= clamp(1.0 + (i.attrs.x - 0.62) * ${fx(LOOK.hTone)}, 0.6, 1.25); }
  var m = b_finish(s, T, col, occ,`,
  );
  const end = 'return shadeSurface(s, m, vec4f(0));';
  let tail = `if (rgl_on) { let rc = (i.attrs.x - 0.62) * ${pick(LOOK.hCav, LOOK.cav)} * near; m.occ *= clamp(1.0 + rc, 0.4, 1.3); m.sunOcc *= ${pick(LOOK.hSun, LOOK.sunGain)} * clamp(1.0 + rc * 0.5, 0.7, 1.15); }
  if (rgl_hero) { m.sunOcc *= mix(1.0, i.attrs.y, ${fx(LOOK.shadow)}); }\n  `;
  if (dbg) {
    rep(
      'fn meshSurface(',
      LOD_WGSL.replace(/lodColor/g, 'rgl_lodColor').replace(/lodPx/g, 'rgl_lodPx') + '\nfn meshSurface(',
    );
    tail +=
      'if (rgl_on) { m.albedo = vec3f(0); m.emission = rgl_lodColor(i.attrs.z - 1.0) * (0.6 + 0.4 * sat(dot(m.n, SUN) + 0.5)); }\n  ';
  }
  rep(end, tail + end);
  return code;
}
export function look(code, K, E) {
  return edit(code, E?.lod ? E.lod.debug('rock') : OPT.debug);
}

const scaleOf = (M, o) =>
  Math.max(
    Math.hypot(M[o], M[o + 1], M[o + 2]),
    Math.hypot(M[o + 4], M[o + 5], M[o + 6]),
    Math.hypot(M[o + 8], M[o + 9], M[o + 10]),
  );

export function kit({ E, meshes, SC, nb, fam, O, tick }, K) {
  const t0 = performance.now();
  O = O || [320, 90, 250];
  const dbg = E.lod ? E.lod.debug('rock') : OPT.debug;
  const seen = K.fields.seen || new Float32Array(0),
    grid = new Map(),
    key = (x, z) => Math.floor(x * 4) * 65536 + Math.floor(z * 4);
  for (let i = 0; i < seen.length; i += 4) {
    const k = key(seen[i], seen[i + 2]);
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  }
  const radius = (a, x, y, z) => {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const l = grid.get(key(x + dx * 0.25, z + dz * 0.25));
        if (!l) continue;
        for (const i of l)
          if (
            Math.floor(seen[i + 3]) === a &&
            Math.abs(seen[i] - x) < 0.03 &&
            Math.abs(seen[i + 1] - y) < 0.03 &&
            Math.abs(seen[i + 2] - z) < 0.03
          )
            return (seen[i + 3] % 1) * 1000;
      }
    return 0;
  };
  const byArch = new Map(),
    shared = new Map(),
    heroes = [];
  for (const [key, ch] of K.chains) {
    const a = ch.a,
      old = meshes[nb + a];
    if (!old || (fam && fam[a] !== ch.fam)) continue;
    const L = ch.L.map((l) => {
      const o = { positions: l.positions, normals: l.normals, attrs: l.attrs, indices: l.indices };
      if (l.morphP) {
        o.morphP = l.morphP;
        o.morphN = l.morphN || l.normals;
      } else if (l.tris > (LOOK.morphMax ?? 1600)) {
        o.morphP = l.positions;
        o.morphN = l.normals;
      }
      return o;
    });
    const e = { ch, old, mesh: { ...L[0], lods: L.slice(1), lodDist: dists(ch, 1) } };
    byArch.set(key, e);
    if (ch.at) heroes.push(e);
    else shared.set(a, e);
  }
  S = {
    E,
    list: [],
    parts: [],
    key: '',
    on: false,
    frame: null,
    st: {
      active: false,
      sourceTris: 0,
      uniqueTris: 0,
      instances: 0,
      tris: 0,
      levels: [0, 0, 0, 0, 0, 0],
      clusters: 0,
      memMB: 0,
      loadMs: 0,
    },
  };
  const me = S;
  if (E.perf?.addMeshes) {
    const add = E.perf.addMeshes;
    E.perf.addMeshes = async (d) => {
      if (d.name !== 'basalt' || !d.meshIndex || !d.meshes || d.dynamic) return add(d);
      E.perf.addMeshes = add;
      const t1 = performance.now();
      const M = d.instances instanceof Float32Array ? d.instances : Float32Array.from(d.instances),
        n0 = Math.floor(M.length / 16),
        I = d.meshIndex;
      const slot = new Map();
      for (const e of byArch.values()) {
        const a = e.ch.a;
        let mi = d.meshes[nb + a] === e.old ? nb + a : d.meshes.indexOf(e.old);
        if (mi < 0) mi = nb + a;
        slot.set(mi, a);
      }
      const pick = [];
      for (let i = 0; i < n0; i++) {
        const a = slot.get(I[i]);
        if (a === undefined) continue;
        const o = i * 16;
        const x = M[o + 12] - O[0],
          y = M[o + 13] - O[1],
          z = M[o + 14] - O[2];
        let e = null;
        for (const h of heroes) {
          const c = h.ch.at;
          if (h.ch.a === a && Math.abs(c[0] - x) < 0.03 && Math.abs(c[1] - y) < 0.03 && Math.abs(c[2] - z) < 0.03) {
            e = h;
            break;
          }
        }
        if (!e && shared.has(a) && radius(a, x, y, z) >= LOOK.minPx) e = shared.get(a);
        if (e) pick.push([i, e.ch.key]);
      }
      const wgsl = pick.length ? edit(d.wgsl, dbg) : d.wgsl;
      if (!pick.length) return add({ ...d, wgsl });
      const ms = d.meshes.slice(),
        at = new Map();
      for (const [, a] of pick)
        if (!at.has(a)) {
          at.set(a, ms.length);
          ms.push(byArch.get(a).mesh);
        }
      const n1 = n0 + pick.length,
        M2 = new Float32Array(n1 * 16),
        I2 = new Uint32Array(n1),
        A2 = d.instanceAttrs ? new Float32Array(n1 * 4) : d.instanceAttrs;
      M2.set(M);
      I2.set(I.subarray ? I.subarray(0, n0) : I.slice(0, n0));
      if (A2) A2.set(d.instanceAttrs.subarray ? d.instanceAttrs.subarray(0, n0 * 4) : d.instanceAttrs.slice(0, n0 * 4));
      pick.forEach(([, a], j) => {
        I2[n0 + j] = at.get(a);
        M2[(n0 + j) * 16 + 15] = 1;
      });
      const batch = await add({ ...d, wgsl, meshes: ms, instances: M2, meshIndex: I2, instanceAttrs: A2 });
      bind(me, batch, { M, I, n0, n1, ms, pick, at, byArch, tick });
      me.st.loadMs += Math.max(0, performance.now() - t1 - (batch?.buildMs || 0)) + (me.fitMs || 0);
      return batch;
    };
  }
  S.st.loadMs = performance.now() - t0;
  return { meshes, SC, stats: S.st };
}

function bind(me, batch, { M, I, n0, n1, ms, pick, at, byArch, tick }) {
  if (!batch?.parts || batch.count !== n1 || batch.parts.some((p) => p.chunk)) return;
  const used = new Uint8Array(ms.length);
  for (let i = 0; i < n0; i++) used[Math.min(ms.length - 1, I[i])] = 1;
  for (const mi of at.values()) used[mi] = 1;
  const partOf = new Int32Array(ms.length).fill(-1);
  let np = 0;
  ms.forEach((m, mi) => {
    if (m.positions && m.positions.length && used[mi]) partOf[mi] = np++;
  });
  if (np !== batch.parts.length) return;
  const rec = new Map();
  let bytes = 0;
  for (const [a, mi] of at) {
    const e = byArch.get(a),
      p = partOf[mi],
      part = batch.parts[p];
    if (part.L.length !== e.ch.L.length) return;
    const r = { ch: { at: e.ch.at, L: e.ch.L.map(({ err, tris }) => ({ err, tris })) }, p, part, d: dists(e.ch, 1) };
    rec.set(a, r);
    me.parts.push(r);
    me.st.uniqueTris += e.ch.L[0].tris;
    for (const l of part.L) bytes += (l.positions.length / 3) * 48 + l.indices.length * 4 + part.count * 8;
  }
  let lo = n0,
    hi = 0;
  for (const [i, a] of pick) {
    const o = i * 16,
      r = rec.get(a);
    me.list.push({ i, from: partOf[I[i]], r, x: M[o + 12], y: M[o + 13], z: M[o + 14], s: scaleOf(M, o) });
    me.st.sourceTris += r.ch.L[0].tris;
    lo = Math.min(lo, i);
    hi = Math.max(hi, i);
  }
  me.st.instances = me.list.length;
  me.st.memMB = (bytes + pick.length * 80) / 1048576;
  me.batch = batch;
  me.one = new Float32Array(1);
  if (tick && batch.frame && !batch.rgTick) {
    const fr = batch.frame;
    batch.rgTick = true;
    batch.frame = (f) => {
      fr.call(batch, f);
      tick(f);
    };
  }
}

export function attach({ batch }) {
  if (S && !S.batch && batch) console.warn('lod-rock ground: dense loose rock not attached');
}

function write(scale, on) {
  const b = S.batch,
    q = S.E.device.queue;
  if (on !== S.on) {
    S.on = on;
    for (const e of S.list) {
      S.one[0] = on ? e.r.p : e.from;
      q.writeBuffer(b.B.ins, e.i * 80 + 64, S.one);
    }
  }
  if (!on) return;
  const key = scale.toFixed(4);
  if (key === S.key) return;
  S.key = key;
  for (const r of S.parts) {
    const part = r.part,
      d = (r.d = dists(r.ch, scale));
    const buf = new ArrayBuffer(6 * 16),
      f = new Float32Array(buf),
      u = new Uint32Array(buf);
    for (let k = 0; k < part.L.length; k++) {
      const last = k + 1 >= part.L.length,
        dist = last ? 1e30 : d[k],
        prev = k ? d[k - 1] : 0;
      f[k * 4] = dist;
      f[k * 4 + 1] = last ? 1e30 : Math.max(prev, dist * 0.75);
      u[k * 4 + 2] = part.base + k * part.count;
    }
    q.writeBuffer(b.B.geo, r.p * 128 + 32, buf, 0, part.L.length * 16);
  }
}

export function update(f, tau, k, on, dbg, shot) {
  if (!S || !S.batch) return;
  const H = k * 2 * f.cam.ty;
  write((H / 1080 / tau) * (LOOK.shotK?.[shot] ?? 1), on);
  S.st.active = on;
  S.frame = {
    e: Array.from(f.cam.eye),
    f: Array.from(f.cam.f),
    r: Array.from(f.cam.r),
    u: Array.from(f.cam.u),
    ty: f.cam.ty,
  };
  S.dirty = true;
}

export function stats() {
  if (!S) return null;
  if (S.dirty && S.frame) {
    S.dirty = false;
    const { e, f, r, u, ty } = S.frame,
      st = S.st;
    st.levels.fill(0);
    st.tris = 0;
    st.clusters = 0;
    const tx = Math.hypot(...r),
      kk = ty / Math.tan((25 * Math.PI) / 180);
    if (S.on)
      for (const q of S.list) {
        const x = q.x - e[0],
          y = q.y - e[1],
          z = q.z - e[2],
          R = q.r.part.bb.r * q.s,
          zc = x * f[0] + y * f[1] + z * f[2];
        if (zc < -R) continue;
        if (
          (Math.abs((x * r[0] + y * r[1] + z * r[2]) / tx) - zc * tx * 1.02) / Math.hypot(1, tx) > R ||
          (Math.abs((x * u[0] + y * u[1] + z * u[2]) / ty) - zc * ty * 1.02) / Math.hypot(1, ty) > R
        )
          continue;
        const d = Math.hypot(x, y, z);
        if (R / ((d * 2 * ty) / 1080) < 1.125) continue;
        const ch = q.r.ch,
          D = q.r.d,
          nd = (d * kk) / q.s;
        let l = 0;
        while (l < D.length && nd >= D[l]) l++;
        st.levels[l] += ch.L[l].tris;
        st.tris += ch.L[l].tris;
        st.clusters++;
      }
  }
  return { ...S.st, levels: S.st.levels.slice() };
}
export function dispose() {
  S = null;
}
