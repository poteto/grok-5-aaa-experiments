const u32of = (H) => H.u32 || new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);

export function deriveGroups(H) {
  const F = H.data,
    n = H.count,
    key = (p, e) => `${F[p]},${F[p + 1]},${F[p + 2]},${F[p + 3]},${e}`;
  const ids = new Map(),
    list = [];
  const idOf = (p, e) => {
    const k = key(p, e);
    let g = ids.get(k);
    if (g === undefined) {
      g = list.length;
      ids.set(k, g);
      list.push({ e, r: F[p + 3], up: new Set() });
    }
    return g;
  };
  const group = new Int32Array(n).fill(-1),
    pgroup = new Int32Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    const p = c * 16;
    if (F[p + 12] > 0) group[c] = idOf(p + 4, F[p + 12]);
    if (F[p + 13] < 1e38) pgroup[c] = idOf(p + 8, F[p + 13]);
    if (group[c] >= 0 && pgroup[c] >= 0 && group[c] !== pgroup[c]) list[group[c]].up.add(pgroup[c]);
  }
  const by = list.map((_, i) => i).sort((a, b) => list[a].e - list[b].e || list[a].r - list[b].r || a - b);
  const kids = list.map(() => []);
  list.forEach((g, i) => g.up.forEach((u) => kids[u].push(i)));
  const map = new Int32Array(list.length).fill(-1);
  let next = 0;
  const visit = (g0) => {
    const st = [g0];
    while (st.length) {
      const g = st[st.length - 1];
      if (map[g] === -1) map[g] = -2;
      let pushed = false;
      while (kids[g].length) {
        const k = kids[g].pop();
        if (map[k] === -1) {
          st.push(k);
          pushed = true;
          break;
        }
      }
      if (pushed) continue;
      st.pop();
      if (map[g] === -2) map[g] = next++;
    }
  };
  for (const g of by) if (map[g] === -1) visit(g);
  for (let c = 0; c < n; c++) {
    if (group[c] >= 0) group[c] = map[group[c]];
    if (pgroup[c] >= 0) pgroup[c] = map[pgroup[c]];
    if (group[c] >= 0 && group[c] === pgroup[c]) pgroup[c] = -1;
  }
  return { group, pgroup, groups: list.length };
}

function encloseInto(S, o, x, y, z, r) {
  const R = S[o + 3];
  if (R < 0) {
    S[o] = x;
    S[o + 1] = y;
    S[o + 2] = z;
    S[o + 3] = r;
    return;
  }
  const dx = x - S[o],
    dy = y - S[o + 1],
    dz = z - S[o + 2],
    d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d + r <= R) return;
  if (d + R <= r) {
    S[o] = x;
    S[o + 1] = y;
    S[o + 2] = z;
    S[o + 3] = r;
    return;
  }
  const nr = (d + R + r) / 2,
    t = (nr - R) / d;
  S[o] += dx * t;
  S[o + 1] += dy * t;
  S[o + 2] += dz * t;
  S[o + 3] = nr;
}

function groupGraph(H) {
  const F = H.data,
    U = u32of(H),
    n = H.count;
  let { group, pgroup } = H,
    G = H.groups;
  if (!group || !pgroup) ({ group, pgroup, groups: G } = deriveGroups(H));
  if (G == null || typeof G !== 'number') {
    G = Array.isArray(G) ? G.length : 0;
    for (let c = 0; c < n; c++) G = Math.max(G, group[c] + 1, pgroup[c] + 1);
  }
  const S = new Float64Array(G * 4),
    E = new Float64Array(G),
    V = new Float64Array(G);
  const seen = new Uint8Array(G),
    kidN = new Int32Array(G + 1),
    ownN = new Int32Array(G + 1);
  for (let g = 0; g < G; g++) S[g * 4 + 3] = -1;
  const take = (g, p, e) => {
    const o = g * 4;
    if (!seen[g]) {
      S[o] = F[p];
      S[o + 1] = F[p + 1];
      S[o + 2] = F[p + 2];
      S[o + 3] = F[p + 3];
      E[g] = e;
      seen[g] = 1;
      return;
    }
    if (e > E[g]) E[g] = e;
    if (S[o] !== F[p] || S[o + 1] !== F[p + 1] || S[o + 2] !== F[p + 2] || S[o + 3] !== F[p + 3])
      encloseInto(S, o, F[p], F[p + 1], F[p + 2], F[p + 3]);
  };
  const gt = H.gtab && G > 0 && H.gtab.length >= G * 8 ? H.gtab : null;
  if (gt)
    for (let g = 0; g < G; g++) {
      for (let k = 0; k < 4; k++) S[g * 4 + k] = gt[g * 8 + k];
      E[g] = gt[g * 8 + 4];
    }
  for (let c = 0; c < n; c++) {
    const p = c * 16,
      g = group[c],
      q = pgroup[c];
    if (g >= 0) {
      if (!gt) take(g, p + 4, F[p + 12]);
      ownN[g + 1]++;
    }
    if (q >= 0) {
      if (!gt) take(q, p + 8, F[p + 13]);
      kidN[q + 1]++;
    }
  }
  for (let g = 0; g < G; g++) {
    kidN[g + 1] += kidN[g];
    ownN[g + 1] += ownN[g];
    if (S[g * 4 + 3] < 0) S[g * 4 + 3] = 0;
    V[g] = S[g * 4 + 3];
  }
  const kids = new Int32Array(kidN[G]),
    own = new Int32Array(ownN[G]),
    kf = kidN.slice(0, G),
    of = ownN.slice(0, G);
  const B = new Float64Array(G * 6);
  for (let g = 0; g < G; g++)
    for (let k = 0; k < 3; k++) {
      B[g * 6 + k] = S[g * 4 + k] - S[g * 4 + 3];
      B[g * 6 + 3 + k] = S[g * 4 + k] + S[g * 4 + 3];
    }
  const reach = (g, x, y, z, r) => {
    const o = g * 6;
    if (x - r < B[o]) B[o] = x - r;
    if (y - r < B[o + 1]) B[o + 1] = y - r;
    if (z - r < B[o + 2]) B[o + 2] = z - r;
    if (x + r > B[o + 3]) B[o + 3] = x + r;
    if (y + r > B[o + 4]) B[o + 4] = y + r;
    if (z + r > B[o + 5]) B[o + 5] = z + r;
  };
  for (let c = 0; c < n; c++) {
    const p = c * 16,
      g = group[c],
      q = pgroup[c];
    if (g >= 0) {
      own[of[g]++] = c;
      reach(g, F[p], F[p + 1], F[p + 2], F[p + 3]);
    }
    if (q >= 0) {
      kids[kf[q]++] = c;
      reach(q, F[p], F[p + 1], F[p + 2], F[p + 3]);
    }
  }
  const upS = new Int32Array(G + 1),
    up = [],
    dnS = new Int32Array(G + 1),
    mark = new Int32Array(G).fill(-1);
  for (let g = 0; g < G; g++) {
    for (let i = ownN[g]; i < ownN[g + 1]; i++) {
      const q = pgroup[own[i]];
      if (q >= 0 && q !== g && mark[q] !== g) {
        mark[q] = g;
        up.push(q);
        dnS[q + 1]++;
      }
    }
    upS[g + 1] = up.length;
  }
  for (let g = 0; g < G; g++) dnS[g + 1] += dnS[g];
  const dn = new Int32Array(up.length),
    df = dnS.slice(0, G);
  for (let g = 0; g < G; g++) for (let i = upS[g]; i < upS[g + 1]; i++) dn[df[up[i]]++] = g;
  const topo = new Int32Array(G),
    wait = new Int32Array(G);
  let t = 0;
  for (let g = G - 1; g >= 0; g--) {
    wait[g] = upS[g + 1] - upS[g];
    if (!wait[g]) topo[t++] = g;
  }
  for (let i = 0; i < t; i++) {
    const g = topo[i];
    for (let j = dnS[g]; j < dnS[g + 1]; j++) if (!--wait[dn[j]]) topo[t++] = dn[j];
  }
  if (t < G) throw new Error('paginate: group graph has a cycle');
  const M = Float64Array.from(E);
  for (let i = G - 1; i >= 0; i--) {
    const g = topo[i],
      o = g * 4;
    let slack = 0;
    for (let k = 0; k < 3; k++)
      slack = Math.max(slack, S[o + k] - S[o + 3] - B[g * 6 + k], B[g * 6 + 3 + k] - S[o + k] - S[o + 3]);
    V[g] = S[o + 3] + (slack > 1e-6 * (1 + S[o + 3]) ? slack * Math.SQRT2 : 0);
    for (let j = upS[g]; j < upS[g + 1]; j++) {
      const q = up[j];
      for (let k = 0; k < 3; k++) {
        if (B[g * 6 + k] < B[q * 6 + k]) B[q * 6 + k] = B[g * 6 + k];
        if (B[g * 6 + 3 + k] > B[q * 6 + 3 + k]) B[q * 6 + 3 + k] = B[g * 6 + 3 + k];
      }
      if (M[g] > M[q]) M[q] = M[g];
    }
  }
  return { G, group, pgroup, S, E, V, M, kidN, kids, ownN, own, upS, up: Int32Array.from(up), dnS, dn, topo, U };
}

function bound(items) {
  if (!items.length) return [0, 0, 0, 0];
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < items.length; i += 4)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], items[i + k] - items[i + 3]);
      hi[k] = Math.max(hi[k], items[i + k] + items[i + 3]);
    }
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  let r = 0;
  for (let i = 0; i < items.length; i += 4)
    r = Math.max(r, Math.hypot(items[i] - c[0], items[i + 1] - c[1], items[i + 2] - c[2]) + items[i + 3]);
  return [c[0], c[1], c[2], r];
}

function spread(v) {
  v &= 1023;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  return (v | (v << 2)) & 0x09249249;
}

class Heap {
  constructor(less) {
    this.a = [];
    this.less = less;
  }
  get size() {
    return this.a.length;
  }
  push(x) {
    const a = this.a;
    let i = a.length;
    a.push(x);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(x, a[p])) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = x;
  }
  pop() {
    const a = this.a,
      top = a[0],
      x = a.pop(),
      n = a.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.less(a[c + 1], a[c])) c++;
        if (!this.less(a[c], x)) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = x;
    }
    return top;
  }
}

const KEEP = new Set([
  'data',
  'u32',
  'indices',
  'src',
  'level',
  'group',
  'pgroup',
  'gtab',
  'order',
  'x',
  'anchor',
  'v',
  'levels',
  'extra',
]);

export function paginate(H, o = {}) {
  o = o || {};
  const F = H.data,
    n = H.count,
    I = H.indices || new Uint32Array(0);
  const D = groupGraph(H),
    { G, S, E, U, group, pgroup } = D;
  const vb = o.vertexBytes ?? 32,
    ib = o.indexBytes ?? 4;
  const maxTris = o.pageTris > 0 ? o.pageTris : Infinity;
  const maxV = o.maxVerts > 0 ? o.maxVerts : Infinity,
    maxI = o.maxIndices > 0 ? o.maxIndices : Infinity;
  const maxBytes = o.pageBytes ?? (o.pageTris > 0 || maxV < Infinity || maxI < Infinity ? Infinity : 131072);
  let lo = Infinity,
    hi = -1,
    total = 0;
  for (let c = 0; c < n; c++) total += U[c * 16 + 15];
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  let stamp,
    dense = null;
  if (hi < 0) {
    lo = 0;
    stamp = new Int32Array(1);
  } else if (hi - lo < Math.max(1 << 22, I.length * 4)) stamp = new Int32Array(hi - lo + 1);
  else {
    dense = new Map();
    stamp = new Int32Array(I.length);
  }
  const slotOf = dense
    ? (v) => {
        let s = dense.get(v);
        if (s === undefined) dense.set(v, (s = dense.size));
        return s;
      }
    : (v) => v - lo;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let g = 0; g < G; g++) {
    const x = S[g * 4],
      y = S[g * 4 + 1],
      z = S[g * 4 + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const ext = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-20),
    code = new Float64Array(G),
    band = new Float64Array(G),
    bandK = o.bands ?? 1;
  const lgE = new Float64Array(G),
    hist = new Float64Array(16);
  for (let g = 0; g < G; g++) {
    lgE[g] = Math.log2(Math.max(D.M[g], 1e-30)) * bandK;
    hist[Math.min(15, Math.floor((lgE[g] - Math.floor(lgE[g])) * 16))]++;
  }
  let phase = 0,
    least = Infinity;
  for (let k = 0; k < 16; k++) {
    const c = hist[k] + hist[(k + 15) & 15] + 0.5 * (hist[(k + 1) & 15] + hist[(k + 14) & 15]);
    if (c < least) {
      least = c;
      phase = k / 16;
    }
  }
  for (let g = 0; g < G; g++) {
    const q = (v, a) => spread(Math.floor(((v - a) / ext) * 1023));
    code[g] = q(S[g * 4], x0) | (q(S[g * 4 + 1], y0) << 1) | (q(S[g * 4 + 2], z0) << 2);
    band[g] = Math.floor(lgE[g] - phase);
  }
  const kidIdx = new Float64Array(G);
  for (let g = 0; g < G; g++) for (let i = D.kidN[g]; i < D.kidN[g + 1]; i++) kidIdx[g] += U[D.kids[i] * 16 + 15];
  const pages = [],
    groupPage = new Int32Array(G).fill(-1),
    order = new Uint32Array(n),
    verts = new Uint32Array(total);
  let nc = 0,
    nvAll = 0,
    cur = null,
    gen = 0;
  const open = (root) => {
    cur = {
      id: pages.length,
      first: nc,
      count: 0,
      i0: 0,
      in: 0,
      v0: nvAll,
      vn: 0,
      tris: 0,
      bytes: 0,
      deps: [],
      root,
      sphere: null,
      err: 0,
      groups: [],
    };
    pages.push(cur);
    gen++;
    return cur;
  };
  let trial = 0;
  const fresh = (c) => {
    const f = U[c * 16 + 14],
      e = f + U[c * 16 + 15],
      t0 = trial;
    for (let i = f; i < e; i++) {
      const v = I[i],
        s = dense ? slotOf(v) : v - lo;
      if (stamp[s] !== gen) {
        stamp[s] = gen;
        verts[nvAll + trial++] = v;
      }
    }
    return trial - t0;
  };
  const undo = () => {
    for (let i = nvAll; i < nvAll + trial; i++) stamp[dense ? slotOf(verts[i]) : verts[i] - lo] = 0;
    trial = 0;
  };
  const tally = () => {
    cur.vn = nvAll - cur.v0;
    cur.tris = cur.in / 3;
    cur.bytes = cur.vn * vb + cur.in * ib;
  };
  const commit = (c) => {
    order[nc++] = c;
    cur.count++;
    cur.in += U[c * 16 + 15];
  };
  const put = (c) => {
    fresh(c);
    nvAll += trial;
    trial = 0;
    commit(c);
    tally();
  };
  const fits = (idx, k) =>
    (cur.in + idx) / 3 <= maxTris &&
    cur.vn + k <= maxV &&
    cur.in + idx <= maxI &&
    (cur.vn + k) * vb + (cur.in + idx) * ib <= maxBytes;
  const tryGroup = (g, force) => {
    const a = D.kidN[g],
      b = D.kidN[g + 1];
    const check = !force && cur.count > 0;
    if (check && !fits(kidIdx[g], 0)) return false;
    for (let i = a; i < b; i++) {
      fresh(D.kids[i]);
      if (check && !fits(kidIdx[g], trial)) {
        undo();
        return false;
      }
    }
    nvAll += trial;
    trial = 0;
    for (let i = a; i < b; i++) commit(D.kids[i]);
    tally();
    groupPage[g] = cur.id;
    cur.groups.push(g);
    if (E[g] > cur.err) cur.err = E[g];
    return true;
  };
  const rootErr = o.rootErr,
    rootShare = o.rootShare;
  const byRule = rootErr != null || rootShare != null || o.rootTris != null;
  const loose = o.rootTris != null && o.rootPages == null;
  const rootCap = o.rootPages != null ? Math.max(1, o.rootPages | 0) : byRule && !loose ? Infinity : 1;
  let shareLeft = Infinity;
  if (rootShare != null) {
    let est = 0;
    gen = 1;
    for (let c = 0; c < n; c++) if (pgroup[c] < 0) est += fresh(c) * vb;
    undo();
    for (let g = 0; g < G; g++) {
      for (let i = D.kidN[g]; i < D.kidN[g + 1]; i++) est += fresh(D.kids[i]) * vb;
      undo();
    }
    gen = 0;
    shareLeft = (est + total * ib) * rootShare;
  }
  open(true);
  for (let c = 0; c < n; c++) {
    if (pgroup[c] >= 0) continue;
    if (cur.count > 0 && pages.length < rootCap) {
      const k = fresh(c);
      undo();
      if (!fits(U[c * 16 + 15], k)) open(true);
    }
    put(c);
  }
  const wait = new Int32Array(G);
  for (let g = 0; g < G; g++) wait[g] = D.upS[g + 1] - D.upS[g];
  const release = (g, h) => {
    for (let j = D.dnS[g]; j < D.dnS[g + 1]; j++) if (!--wait[D.dn[j]]) h.push(D.dn[j]);
  };
  let rootUsed = 0;
  for (const p of pages) rootUsed += p.bytes;
  if (o.oversize === 'root') {
    const pin = new Uint8Array(G),
      keep = gen;
    gen = -1;
    for (let g = 0; g < G; g++) {
      if (kidIdx[g] <= maxI && kidIdx[g] / 3 <= maxTris && kidIdx[g] * (vb + ib) <= maxBytes && kidIdx[g] <= maxV)
        continue;
      for (let i = D.kidN[g]; i < D.kidN[g + 1]; i++) fresh(D.kids[i]);
      if (trial > maxV || kidIdx[g] > maxI || kidIdx[g] / 3 > maxTris || trial * vb + kidIdx[g] * ib > maxBytes)
        pin[g] = 1;
      undo();
    }
    for (let i = G - 1; i >= 0; i--) {
      const g = D.topo[i];
      if (pin[g]) for (let j = D.upS[g]; j < D.upS[g + 1]; j++) pin[D.up[j]] = 1;
    }
    gen = keep;
    for (let i = cur.v0; i < nvAll; i++) stamp[slotOf(verts[i])] = gen;
    for (let i = 0; i < G; i++) {
      const g = D.topo[i];
      if (pin[g]) {
        const b = cur.bytes;
        tryGroup(g, true);
        rootUsed += cur.bytes - b;
        for (let j = D.dnS[g]; j < D.dnS[g + 1]; j++) wait[D.dn[j]]--;
      }
    }
  }
  {
    const h = new Heap(
      (a, b) => D.M[a] > D.M[b] || (D.M[a] === D.M[b] && (code[a] < code[b] || (code[a] === code[b] && a > b))),
    );
    for (let g = 0; g < G; g++) if (!wait[g] && groupPage[g] < 0) h.push(g);
    let triLeft = o.rootTris != null ? o.rootTris * 3 : Infinity;
    while (h.size) {
      const g = h.pop();
      if (rootErr != null && D.M[g] < rootErr) break;
      if (rootUsed >= shareLeft) break;
      if (kidIdx[g] > triLeft) continue;
      const before = cur.bytes;
      if (!tryGroup(g, loose)) {
        if (pages.length >= rootCap) break;
        open(true);
        tryGroup(g, true);
        rootUsed += cur.bytes;
      } else rootUsed += cur.bytes - before;
      triLeft -= kidIdx[g];
      release(g, h);
    }
  }
  const nRoot = pages.length;
  {
    const h = new Heap(
      (a, b) => band[a] > band[b] || (band[a] === band[b] && (code[a] < code[b] || (code[a] === code[b] && a > b))),
    );
    for (let g = 0; g < G; g++) if (groupPage[g] < 0 && !wait[g]) h.push(g);
    const look = o.backfill ?? 4,
      held = [];
    cur = null;
    while (h.size) {
      const g = h.pop();
      if (cur && tryGroup(g, false)) {
        release(g, h);
        continue;
      }
      if (cur && look > 0) {
        for (let t = 0; t < look && h.size; t++) {
          const q = h.pop();
          if (band[q] !== band[g]) {
            held.push(q);
            break;
          }
          if (tryGroup(q, false)) release(q, h);
          else held.push(q);
        }
        for (const q of held) h.push(q);
        held.length = 0;
      }
      open(false);
      tryGroup(g, true);
      release(g, h);
    }
  }
  const depMark = new Int32Array(pages.length).fill(-1),
    where = new Int32Array(n);
  for (let i = 0; i < nRoot; i++)
    for (let c = pages[i].first; c < pages[i].first + pages[i].count; c++) where[order[c]] = i;
  const dep = (p, d) => {
    if (d !== p.id && d >= 0 && depMark[d] !== p.id) {
      depMark[d] = p.id;
      p.deps.push(d);
    }
  };
  let at = 0;
  for (const p of pages) {
    p.i0 = at;
    at += p.in;
    const items = [];
    for (const g of p.groups) {
      items.push(S[g * 4], S[g * 4 + 1], S[g * 4 + 2], S[g * 4 + 3]);
      for (let j = D.upS[g]; j < D.upS[g + 1]; j++) dep(p, groupPage[D.up[j]]);
      for (let i = D.ownN[g]; i < D.ownN[g + 1]; i++) if (pgroup[D.own[i]] < 0) dep(p, where[D.own[i]]);
      if (!p.root && D.ownN[g] === D.ownN[g + 1]) dep(p, 0);
    }
    p.deps.sort((a, b) => a - b);
    if (p.root)
      for (let c = p.first; c < p.first + p.count; c++) {
        const q = order[c] * 16;
        if (pgroup[order[c]] < 0) items.push(F[q], F[q + 1], F[q + 2], F[q + 3]);
      }
    p.sphere = bound(items);
    if (p.root) p.err = Infinity;
  }
  if (o.copy === false)
    return { H: { order }, pages, groupPage, verts: verts.subarray(0, nvAll), roots: nRoot, pageBytes: 0 };
  const buf = new ArrayBuffer(n * 64),
    F2 = new Float32Array(buf),
    U2 = new Uint32Array(buf);
  const I2 = new I.constructor(total);
  const out = { ...H };
  for (const k of Object.keys(out)) if (k[0] === '_') delete out[k];
  const remap = (A, w = 1) => {
    const B = new A.constructor(n * w);
    for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) B[i * w + k] = A[order[i] * w + k];
    return B;
  };
  const triMaps = [];
  if (H.src) triMaps.push(['src', 1]);
  for (const e of o.perTri || []) triMaps.push(Array.isArray(e) ? e : [e, 1]);
  const tm = triMaps.map(([k, w]) => {
    const A = H[k],
      B = new A.constructor((total / 3) * w);
    out[k] = B;
    return [A, B, w];
  });
  at = 0;
  for (let i = 0; i < n; i++) {
    const c = order[i],
      f = U[c * 16 + 14],
      m = U[c * 16 + 15];
    for (let k = 0; k < 14; k++) U2[i * 16 + k] = U[c * 16 + k];
    U2[i * 16 + 14] = at;
    U2[i * 16 + 15] = m;
    for (let k = 0; k < m; k++) I2[at + k] = I[f + k];
    for (const [A, B, w] of tm) {
      const s = (f / 3) * w,
        d = (at / 3) * w,
        l = (m / 3) * w;
      for (let k = 0; k < l; k++) B[d + k] = A[s + k];
    }
    at += m;
  }
  const listed = new Set();
  for (const e of o.perCluster || []) {
    const [k, w] = Array.isArray(e) ? e : [e, 1];
    listed.add(k);
    if (H[k]) out[k] = remap(H[k], w);
  }
  if (o.perCluster == null)
    for (const k of Object.keys(out)) {
      const A = H[k];
      if (KEEP.has(k) || listed.has(k) || !ArrayBuffer.isView(A) || A instanceof DataView) continue;
      if (
        n > 0 &&
        A.length === n &&
        (k === 'limbs' || k === 'kind' || (A.length !== G && A.length !== H.nv && A.length !== total / 3))
      )
        out[k] = remap(A);
    }
  out.data = F2;
  out.u32 = U2;
  out.indices = I2;
  if (H.level) out.level = remap(H.level);
  out.group = remap(group);
  out.pgroup = remap(pgroup);
  out.groups = G;
  out.order = order;
  return {
    H: out,
    pages,
    groupPage,
    verts: verts.slice(0, nvAll),
    roots: nRoot,
    pageBytes: isFinite(maxBytes) ? maxBytes : 0,
  };
}

export function residency(P, has) {
  const pages = P.pages,
    gp = P.groupPage,
    ok = new Uint8Array(pages.length);
  const get = typeof has === 'function' ? has : has instanceof Set ? (i) => has.has(i) : (i) => has[i];
  for (let i = 0; i < pages.length; i++) {
    let r = get(i) ? 1 : 0;
    if (r) {
      const d = pages[i].deps;
      for (let j = 0; j < d.length; j++)
        if (!ok[d[j]]) {
          r = 0;
          break;
        }
    }
    ok[i] = r;
  }
  const r = new Uint8Array(gp.length);
  for (let g = 0; g < gp.length; g++) r[g] = gp[g] < 0 ? 1 : ok[gp[g]];
  return r;
}

const unwrap = (s) => (s.pages ? s : s.P || s.pg || s.p || s.paged);

const nearOf = (H) => H.near || 0.25;

function compile(list, walkable = true) {
  const graphs = list.map((P) => {
    if (!walkable) return { D: null, n: 0, near: 1, none: true };
    if (P.H && P.H.data && P.groupPage) {
      const D = groupGraph(P.H);
      return { D, n: D.G, near: nearOf(P.H) };
    }
    return { D: null, n: P.pages.length, near: (P.H && P.H.near) || 0.25 };
  });
  let NG = 0,
    NP = 0,
    NE = 0,
    ND = 0;
  list.forEach((P, i) => {
    const g = graphs[i];
    NG += g.n;
    NP += P.pages.length;
    NE += g.D ? g.D.up.length : 0;
    for (const p of P.pages) {
      ND += p.deps.length;
      if (!g.D && !g.none) NE += p.deps.length;
    }
  });
  const T = {
    NG,
    NP,
    NS: list.length,
    gs: new Float64Array(NG * 8),
    gpage: new Int32Array(NG),
    gup: new Int32Array(NG),
    dnS: new Int32Array(NG + 1),
    dn: new Int32Array(NE),
    cnt: new Int32Array(NG),
    g0: new Int32Array(list.length + 1),
    p0: new Int32Array(list.length + 1),
    near: new Float64Array(list.length),
    sb: new Float64Array(list.length * 6),
    dS: new Int32Array(NP + 1),
    deps: new Int32Array(ND),
    kS: new Int32Array(NP + 1),
    kids: new Int32Array(ND),
    pset: new Int32Array(NP),
    root: new Uint8Array(NP),
    bytes: new Float64Array(NP),
  };
  let g = 0,
    p = 0,
    e = 0,
    d = 0;
  list.forEach((P, i) => {
    const { D, n, near } = graphs[i];
    T.g0[i] = g;
    T.p0[i] = p;
    T.near[i] = near;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity,
      me = 0;
    const bound = (x, y, z, r, err) => {
      if (x - r < x0) x0 = x - r;
      if (x + r > x1) x1 = x + r;
      if (y - r < y0) y0 = y - r;
      if (y + r > y1) y1 = y + r;
      if (z - r < z0) z0 = z - r;
      if (z + r > z1) z1 = z + r;
      if (err > me) me = err;
    };
    if (D) {
      const at = new Int32Array(n);
      for (let k = 0; k < n; k++) at[D.topo[k]] = g + k;
      for (let k = 0; k < n; k++) {
        const q = D.topo[k],
          o = (g + k) * 8,
          pg = P.groupPage[q];
        T.gs[o] = D.S[q * 4];
        T.gs[o + 1] = D.S[q * 4 + 1];
        T.gs[o + 2] = D.S[q * 4 + 2];
        T.gs[o + 3] = D.S[q * 4 + 3];
        T.gs[o + 4] = D.E[q];
        T.gs[o + 5] = D.V[q];
        T.gpage[g + k] = pg >= 0 ? p + pg : -1;
        T.gup[g + k] = D.upS[q + 1] - D.upS[q];
        T.dnS[g + k] = e;
        for (let j = D.dnS[q]; j < D.dnS[q + 1]; j++) T.dn[e++] = at[D.dn[j]];
        if (pg >= 0 && !P.pages[pg].root) bound(D.S[q * 4], D.S[q * 4 + 1], D.S[q * 4 + 2], D.V[q], D.E[q]);
      }
    } else if (!graphs[i].none) {
      const up = P.pages.map(() => 0),
        dn = P.pages.map(() => []);
      P.pages.forEach((pg, k) => {
        for (const q of pg.deps) {
          dn[q].push(k);
          up[k]++;
        }
      });
      P.pages.forEach((pg, k) => {
        const o = (g + k) * 8,
          s = pg.sphere || [0, 0, 0, 1e30],
          err = pg.root ? 1e30 : pg.err;
        T.gs[o] = s[0];
        T.gs[o + 1] = s[1];
        T.gs[o + 2] = s[2];
        T.gs[o + 3] = s[3];
        T.gs[o + 4] = err;
        T.gs[o + 5] = pg.root ? 1e30 : s[3];
        T.gpage[g + k] = p + k;
        T.gup[g + k] = up[k];
        T.dnS[g + k] = e;
        for (const c of dn[k]) T.dn[e++] = g + c;
        if (!pg.root) bound(s[0], s[1], s[2], s[3], err);
      });
    }
    const b = i * 6;
    if (me > 0 || x0 <= x1) {
      const cx = (x0 + x1) / 2,
        cy = (y0 + y1) / 2,
        cz = (z0 + z1) / 2;
      let r = 0;
      for (let k = 0; k < n; k++) {
        const o = (g + k) * 8,
          pg = T.gpage[g + k];
        if (pg >= 0 && !P.pages[pg - p].root)
          r = Math.max(r, Math.hypot(T.gs[o] - cx, T.gs[o + 1] - cy, T.gs[o + 2] - cz) + T.gs[o + 5]);
      }
      T.sb[b] = cx;
      T.sb[b + 1] = cy;
      T.sb[b + 2] = cz;
      T.sb[b + 3] = r;
      T.sb[b + 4] = me;
      T.sb[b + 5] = 1;
    }
    g += n;
    for (let k = 0; k < P.pages.length; k++) {
      const pg = P.pages[k],
        id = p + k;
      T.pset[id] = i;
      T.root[id] = pg.root ? 1 : 0;
      T.bytes[id] = pg.bytes ?? (pg.nv != null ? pg.nv * 48 + (pg.tris || 0) * 12 : (pg.tris || 0) * 32);
      T.dS[id] = d;
      for (const q of pg.deps) {
        T.deps[d++] = p + q;
        T.kS[p + q + 1]++;
      }
    }
    p += P.pages.length;
  });
  T.g0[list.length] = g;
  T.p0[list.length] = p;
  T.dnS[NG] = e;
  T.dS[NP] = d;
  for (let i = 0; i < NP; i++) T.kS[i + 1] += T.kS[i];
  const f = T.kS.slice(0, NP);
  for (let i = 0; i < NP; i++) for (let j = T.dS[i]; j < T.dS[i + 1]; j++) T.kids[f[T.deps[j]]++] = i;
  return T;
}

function planesOf(v) {
  const pl = v.planes;
  if (!pl && v.viewProj) {
    const m = v.viewProj,
      out = new Float64Array(16);
    let k = 0;
    for (let i = 0; i < 2; i++)
      for (let s = 1; s >= -1; s -= 2) {
        const a = m[3] + s * m[i],
          b = m[7] + s * m[4 + i],
          c = m[11] + s * m[8 + i],
          d = m[15] + s * m[12 + i],
          l = Math.hypot(a, b, c) || 1;
        out[k++] = a / l;
        out[k++] = b / l;
        out[k++] = c / l;
        out[k++] = d / l;
      }
    return out;
  }
  if (!pl || !pl.length) return null;
  if (typeof pl[0] === 'number') return pl;
  const out = new Float64Array(pl.length * 4);
  pl.forEach((q, i) => out.set([q[0], q[1], q[2], q[3]], i * 4));
  return out;
}
function outside(pl, x, y, z, r) {
  for (let q = 0; q < pl.length; q += 4) if (pl[q] * x + pl[q + 1] * y + pl[q + 2] * z + pl[q + 3] < -r) return true;
  return false;
}
const viewK = (v) =>
  (v.ppu ?? v.pixelsPerUnit ?? (v.height || 1080) / (2 * Math.tan((v.fovY || 0.9) / 2))) /
  Math.max(v.tau ?? v.threshold ?? 1, 1e-12);

function demand(n) {
  return {
    prio: new Float64Array(n),
    ids: new Int32Array(n),
    n: 0,
    v: new Float64Array(8),
    pl: null,
    main: true,
    ortho: false,
  };
}
function setView(Q, v, ahead, weight, main, margin) {
  const f = Q.v;
  f[0] = v.eye[0];
  f[1] = v.eye[1];
  f[2] = v.eye[2];
  f[3] = viewK(v);
  f[4] = (v.pad || 0) + margin;
  f[5] = 1 / ahead;
  f[6] = weight;
  Q.pl = planesOf(v);
  Q.main = main;
  Q.ortho = !!v.ortho;
}

function walk(T, i, Q) {
  const b = i * 6,
    sb = T.sb;
  if (!sb[b + 5]) return;
  const f = Q.v,
    ex = f[0],
    ey = f[1],
    ez = f[2],
    k = f[3],
    pad = f[4],
    lim = f[5],
    weight = f[6],
    pl = Q.pl,
    ortho = Q.ortho,
    main = Q.main;
  const near = T.near[i];
  {
    const x = sb[b],
      y = sb[b + 1],
      z = sb[b + 2],
      r = sb[b + 3];
    let d = 1;
    if (!ortho) {
      const dx = x - ex,
        dy = y - ey,
        dz = z - ez;
      d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
      if (d < near) d = near;
    }
    if ((sb[b + 4] / d) * k <= lim) return;
    if (pl && outside(pl, x, y, z, r + pad)) return;
  }
  const gs = T.gs,
    cnt = T.cnt,
    dnS = T.dnS,
    dn = T.dn,
    gup = T.gup,
    gpage = T.gpage,
    root = T.root;
  const prio = Q.prio,
    ids = Q.ids;
  let n = Q.n;
  const g1 = T.g0[i + 1];
  for (let g = T.g0[i]; g < g1; g++) {
    const c0 = cnt[g];
    cnt[g] = 0;
    if (c0 !== gup[g]) continue;
    const o = g * 8,
      x = gs[o],
      y = gs[o + 1],
      z = gs[o + 2];
    let d = 1;
    if (!ortho) {
      const dx = x - ex,
        dy = y - ey,
        dz = z - ez;
      d = Math.sqrt(dx * dx + dy * dy + dz * dz) - gs[o + 3];
      if (d < near) d = near;
    }
    let s = (gs[o + 4] / d) * k;
    if (!(s > lim)) continue;
    if (pl && outside(pl, x, y, z, gs[o + 5] + pad)) continue;
    const pg = gpage[g];
    if (pg >= 0 && root[pg] === 0) {
      if (s > 1e30) s = 1e30;
      let v;
      if (main && s > 1) v = 2 + s;
      else {
        const w = s * weight;
        v = 1e-9 + w / (1 + w);
      }
      const old = prio[pg];
      if (old === 0) ids[n++] = pg;
      if (v > old) prio[pg] = v;
    }
    for (let j = dnS[g], e = dnS[g + 1]; j < e; j++) cnt[dn[j]]++;
  }
  Q.n = n;
}

function closeDeps(T, i, Q) {
  const prio = Q.prio;
  for (let p = T.p0[i + 1] - 1; p >= T.p0[i]; p--) {
    const v = prio[p];
    if (v === 0) continue;
    for (let j = T.dS[p]; j < T.dS[p + 1]; j++) {
      const q = T.deps[j];
      if (T.root[q]) continue;
      if (prio[q] === 0) Q.ids[Q.n++] = q;
      if (v > prio[q]) prio[q] = v;
    }
  }
}

function sortIds(a, n, key) {
  const lt = (x, y) => key[x] > key[y] || (key[x] === key[y] && x < y);
  const qs = (lo, hi) => {
    while (hi - lo > 12) {
      const mid = (lo + hi) >> 1;
      let t;
      if (lt(a[mid], a[lo])) {
        t = a[mid];
        a[mid] = a[lo];
        a[lo] = t;
      }
      if (lt(a[hi], a[lo])) {
        t = a[hi];
        a[hi] = a[lo];
        a[lo] = t;
      }
      if (lt(a[hi], a[mid])) {
        t = a[hi];
        a[hi] = a[mid];
        a[mid] = t;
      }
      const pv = a[mid];
      let i = lo,
        j = hi;
      while (i <= j) {
        while (lt(a[i], pv)) i++;
        while (lt(pv, a[j])) j--;
        if (i <= j) {
          t = a[i];
          a[i] = a[j];
          a[j] = t;
          i++;
          j--;
        }
      }
      if (j - lo < hi - i) {
        qs(lo, j);
        lo = i;
      } else {
        qs(i, hi);
        hi = j;
      }
    }
    for (let i = lo + 1; i <= hi; i++) {
      const x = a[i];
      let j = i - 1;
      while (j >= lo && lt(x, a[j])) {
        a[j + 1] = a[j];
        j--;
      }
      a[j + 1] = x;
    }
  };
  if (n > 1) qs(0, n - 1);
}

const NONE = 0,
  LOADING = 1,
  READY = 2,
  LIVE = 3;

export function makeStream(sets, o = {}) {
  o = o || {};
  const list = sets.map(unwrap);
  let W = o.requests ? null : compile(list);
  const T = W || compile(list, false),
    NP = T.NP,
    NS = T.NS;
  const ahead0 = o.ahead ?? 1.5,
    maxInstalls = o.maxInstalls ?? o.perFrame ?? 64,
    maxPending = o.maxPending ?? 64;
  const maxFrameBytes = o.maxBytesPerFrame ?? Infinity,
    delay = o.delay ?? 0,
    stick = 1 + (o.hysteresis ?? 0.1);
  const loader = o.load || o.loadSync || null;
  const keepIdle = !!o.keepIdle,
    extraWeight = o.aheadWeight ?? 0.5,
    margin = o.pad ?? 0,
    retry = o.retry ?? 120;
  let nRoot = 0,
    biggest = 0,
    rootBytes = 0;
  for (let p = 0; p < NP; p++)
    if (T.root[p]) {
      nRoot++;
      rootBytes += T.bytes[p];
    } else if (T.bytes[p] > biggest) biggest = T.bytes[p];
  const nFine = NP - nRoot;
  const slotBytes = Math.max(1, o.slotBytes || biggest);
  let nSlots = o.slots != null ? o.slots : o.poolBytes != null ? Math.floor(o.poolBytes / slotBytes) : nFine;
  if (!(nSlots >= 0)) nSlots = 0;
  nSlots = Math.min(Math.floor(nSlots), nFine);
  const poolBytes = o.poolBytes ?? nSlots * slotBytes;
  const slots = new Array(nSlots),
    owner = new Int32Array(nSlots).fill(-1),
    free = new Int32Array(nSlots);
  for (let k = 0; k < nSlots; k++) {
    slots[k] = { index: k, offset: k * slotBytes, bytes: slotBytes };
    free[k] = nSlots - 1 - k;
  }
  let nFree = nSlots;
  const state = new Uint8Array(NP),
    slotOf = new Int32Array(NP).fill(-1),
    users = new Int32Array(NP);
  const Q = demand(NP),
    prio = Q.prio,
    touched = Q.ids,
    lastPrio = new Float64Array(NP),
    last = new Int32Array(NP),
    asked = new Int32Array(NP).fill(-1);
  const failAt = new Int32Array(NP),
    target = new Uint8Array(NP),
    barred = new Uint8Array(NP),
    ticket = new Int32Array(NP);
  const payload = new Array(NP).fill(undefined);
  const order = new Int32Array(NP),
    cand = new Int32Array(Math.max(1, nSlots));
  const setMark = new Int32Array(NS),
    setList = new Int32Array(NS);
  let nSetList = 0,
    frame = 1,
    nOrder = 0,
    nCand = 0,
    candBuilt = false,
    inFlight = 0,
    version = 0,
    anyBarred = false;
  const res = [],
    live = new Int32Array(NS),
    pgS = new Int32Array(NP + 1);
  let pgL;
  {
    let tot = 0;
    for (const P of list) tot += P.groupPage.length;
    pgL = new Int32Array(tot);
    list.forEach((P, i) => {
      for (let g = 0; g < P.groupPage.length; g++) if (P.groupPage[g] >= 0) pgS[T.p0[i] + P.groupPage[g] + 1]++;
    });
    for (let p = 0; p < NP; p++) pgS[p + 1] += pgS[p];
    const f = pgS.slice(0, NP);
    list.forEach((P, i) => {
      const r = new Uint8Array(P.groupPage.length);
      for (let g = 0; g < r.length; g++) {
        const q = P.groupPage[g];
        if (q >= 0) pgL[f[T.p0[i] + q]++] = g;
        else r[g] = 1;
      }
      res.push(r);
    });
  }
  const byObj = new Map();
  sets.forEach((s, i) => byObj.set(s, i));
  const idx = (i) => (typeof i === 'number' ? i : byObj.get(i));
  const stats = {
    pages: NP,
    resident: 0,
    bytes: 0,
    poolBytes,
    pending: 0,
    installs: 0,
    evictions: 0,
    missing: 0,
    slots: nSlots,
    slotBytes,
    used: 0,
    wanted: 0,
    missed: 0,
    rootBytes,
    failed: 0,
    loads: 0,
  };
  const mark = (p, v) => {
    const i = T.pset[p],
      r = res[i];
    for (let j = pgS[p]; j < pgS[p + 1]; j++) r[pgL[j]] = v;
    live[i] += v ? 1 : -1;
    stats.resident += v ? 1 : -1;
    version++;
  };
  const arg = (p) => p - T.p0[T.pset[p]];
  const depsLive = (p) => {
    for (let j = T.dS[p]; j < T.dS[p + 1]; j++) if (state[T.deps[j]] !== LIVE) return false;
    return true;
  };
  const loadRoots = !!o.loadRoots && !!(o.load || o.loadSync || o.install);
  const rootSlot = new Map();
  let rootsLeft = 0;
  {
    let off = 0;
    for (let p = 0; p < NP; p++)
      if (T.root[p]) {
        if (loadRoots) {
          rootSlot.set(p, { index: -1, offset: off, bytes: T.bytes[p], root: true });
          rootsLeft++;
          off += T.bytes[p];
        } else {
          state[p] = LIVE;
          mark(p, 1);
        }
      }
  }
  version = 0;
  const isThenable = (x) => x != null && typeof x.then === 'function';
  const fail = (p, err) => {
    state[p] = NONE;
    payload[p] = undefined;
    failAt[p] = frame + retry;
    stats.failed++;
    if (o.onError) o.onError(err, sets[T.pset[p]], arg(p));
  };
  const start = (p) => {
    let r;
    stats.loads++;
    try {
      r = loader ? loader(sets[T.pset[p]], arg(p)) : undefined;
    } catch (err) {
      fail(p, err);
      return;
    }
    if (!isThenable(r)) {
      payload[p] = r;
      state[p] = READY;
      return;
    }
    state[p] = LOADING;
    inFlight++;
    const t = ++ticket[p];
    r.then(
      (v) => {
        inFlight--;
        if (ticket[p] === t && state[p] === LOADING) {
          payload[p] = v;
          state[p] = READY;
        }
      },
      (err) => {
        inFlight--;
        if (ticket[p] === t && state[p] === LOADING) fail(p, err);
      },
    );
  };
  const drop = (p) => {
    if (state[p] === LOADING || state[p] === READY) {
      ticket[p]++;
      state[p] = NONE;
      payload[p] = undefined;
    }
  };
  const syncLoad = (p) => {
    if (state[p] === READY) return payload[p];
    const f = o.loadSync || loader;
    if (!f) return undefined;
    stats.loads++;
    const r = f(sets[T.pset[p]], arg(p));
    if (isThenable(r)) {
      r.then(undefined, () => {});
      throw new Error('makeStream: ensure() needs a synchronous loader; pass loadSync');
    }
    return r;
  };
  const place = (p, data) => {
    let sl;
    if (T.root[p]) {
      sl = rootSlot.get(p);
      rootsLeft--;
    } else {
      const k = free[--nFree];
      owner[k] = p;
      slotOf[p] = k;
      sl = slots[k];
      for (let j = T.dS[p]; j < T.dS[p + 1]; j++) users[T.deps[j]]++;
      stats.used++;
      stats.bytes += T.bytes[p];
      stats.installs++;
    }
    state[p] = LIVE;
    payload[p] = undefined;
    asked[p] = -1;
    if (o.install) o.install(sets[T.pset[p]], arg(p), sl, data);
    mark(p, 1);
  };
  const remove = (p) => {
    const k = slotOf[p];
    if (o.evict) o.evict(sets[T.pset[p]], arg(p), slots[k]);
    owner[k] = -1;
    free[nFree++] = k;
    slotOf[p] = -1;
    state[p] = NONE;
    for (let j = T.dS[p]; j < T.dS[p + 1]; j++) users[T.deps[j]]--;
    stats.used--;
    stats.bytes -= T.bytes[p];
    stats.evictions++;
    mark(p, 0);
  };
  const clear = () => {
    for (let t = 0; t < Q.n; t++) {
      const p = touched[t];
      prio[p] = 0;
      target[p] = 0;
    }
    Q.n = 0;
    nSetList = 0;
    nOrder = 0;
    boosted = false;
  };
  const noteSet = (i) => {
    if (setMark[i] !== frame) {
      setMark[i] = frame;
      setList[nSetList++] = i;
    }
  };
  const gather = (v, ahead, weight, main) => {
    W ||= compile(list);
    setView(Q, v, ahead, weight, main, margin);
    for (let i = 0; i < NS; i++) {
      const n0 = Q.n;
      walk(W, i, Q);
      if (Q.n > n0) noteSet(i);
    }
  };
  const before = (a, b) => prio[a] > prio[b] || (prio[a] === prio[b] && a < b);
  const sortBy = (a, n) => sortIds(a, n, prio);
  const fr = new Int32Array(NP),
    need = new Int32Array(NP),
    nDeps = new Int32Array(NP);
  let nFr = 0;
  for (let p = 0; p < NP; p++) for (let j = T.dS[p]; j < T.dS[p + 1]; j++) if (!T.root[T.deps[j]]) nDeps[p]++;
  const fpush = (x) => {
    let i = nFr++;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (!before(x, fr[q])) break;
      fr[i] = fr[q];
      i = q;
    }
    fr[i] = x;
  };
  const fpop = () => {
    const top = fr[0],
      x = fr[--nFr];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= nFr) break;
      if (c + 1 < nFr && before(fr[c + 1], fr[c])) c++;
      if (!before(fr[c], x)) break;
      fr[i] = fr[c];
      i = c;
    }
    fr[i] = x;
    return top;
  };
  const plan = (sticky) => {
    unboost();
    for (let s = 0; s < nSetList; s++) closeDeps(T, setList[s], Q);
    if (sticky && Q.n > nSlots) {
      boosted = true;
      for (let t = 0; t < Q.n; t++) {
        const p = touched[t],
          v = (raw[p] = prio[p]);
        if (state[p] === LIVE) prio[p] = !tiered ? v * stick : v > 2 ? 2 + (v - 2) * stick : Math.min(1.5, v * stick);
      }
      for (let s = 0; s < nSetList; s++) closeDeps(T, setList[s], Q);
    }
    const n = Q.n;
    stats.wanted = n;
    stats.missed = 0;
    for (let t = 0; t < n; t++) target[touched[t]] = 0;
    if (n <= nSlots && !anyBarred) {
      for (let t = 0; t < n; t++) {
        const p = touched[t];
        target[p] = 1;
        order[t] = p;
      }
      nOrder = n;
      sorted = false;
      return;
    }
    sorted = true;
    nFr = 0;
    for (let t = 0; t < n; t++) {
      const p = touched[t];
      need[p] = nDeps[p];
      if (!nDeps[p] && !barred[p]) fpush(p);
    }
    let m = 0;
    while (nFr && m < nSlots) {
      const p = fpop();
      target[p] = 1;
      order[m++] = p;
      for (let j = T.kS[p], e = T.kS[p + 1]; j < e; j++) {
        const c = T.kids[j];
        if (prio[c] > 0 && --need[c] === 0 && !barred[c]) fpush(c);
      }
    }
    nOrder = m;
    stats.missed = n - m;
  };
  let sorted = false,
    tiered = false,
    boosted = false;
  const raw = new Float64Array(NP);
  const unboost = () => {
    if (boosted) {
      for (let t = 0; t < Q.n; t++) prio[touched[t]] = raw[touched[t]];
      boosted = false;
    }
  };
  const worse = (a, b) => {
    const wa = prio[a] > 0,
      wb = prio[b] > 0;
    if (wa !== wb) return wb;
    if (wa) return prio[a] < prio[b] || (prio[a] === prio[b] && a > b);
    if (last[a] !== last[b]) return last[a] < last[b];
    if (lastPrio[a] !== lastPrio[b]) return lastPrio[a] < lastPrio[b];
    return a > b;
  };
  const cpush = (x) => {
    let i = nCand++;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (!worse(x, cand[q])) break;
      cand[i] = cand[q];
      i = q;
    }
    cand[i] = x;
  };
  const cpop = () => {
    const top = cand[0],
      x = cand[--nCand];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= nCand) break;
      if (c + 1 < nCand && worse(cand[c + 1], cand[c])) c++;
      if (!worse(cand[c], x)) break;
      cand[i] = cand[c];
      i = c;
    }
    cand[i] = x;
    return top;
  };
  const makeRoom = () => {
    if (nFree > 0) return true;
    if (!candBuilt) {
      candBuilt = true;
      nCand = 0;
      for (let k = 0; k < nSlots; k++) {
        const p = owner[k];
        if (p >= 0 && !target[p] && !users[p]) cpush(p);
      }
    }
    if (!nCand) return false;
    const p = cpop();
    remove(p);
    for (let j = T.dS[p]; j < T.dS[p + 1]; j++) {
      const q = T.deps[j];
      if (!T.root[q] && !target[q] && !users[q] && state[q] === LIVE) cpush(q);
    }
    return true;
  };
  const waiting = { a: new Int32Array(NP), n: 0 },
    queued = new Uint8Array(NP);
  const enqueue = (p) => {
    if (!queued[p]) {
      queued[p] = 1;
      waiting.a[waiting.n++] = p;
    }
  };
  const sweep = (all) => {
    let m = 0;
    for (let t = 0; t < waiting.n; t++) {
      const p = waiting.a[t];
      if ((state[p] === LOADING || state[p] === READY) && !all && target[p]) {
        waiting.a[m++] = p;
        continue;
      }
      drop(p);
      queued[p] = 0;
    }
    waiting.n = m;
  };
  const isNeeded = (p) => !tiered || prio[p] > 2;
  const countMissing = () => {
    let m = 0;
    for (let t = 0; t < Q.n; t++) {
      const p = touched[t];
      if (state[p] !== LIVE && isNeeded(p)) m++;
    }
    stats.missing = m;
  };
  const roots = (sync) => {
    if (!rootsLeft) return;
    for (const p of rootSlot.keys()) {
      if (state[p] === LIVE) continue;
      if (sync) {
        const d = syncLoad(p);
        drop(p);
        place(p, d);
        continue;
      }
      if (state[p] === NONE && failAt[p] <= frame) start(p);
      if (state[p] === READY && depsLive(p)) place(p, payload[p]);
    }
  };
  const step = () => {
    roots(false);
    plan(stick !== 1);
    candBuilt = false;
    sweep(false);
    let todo = 0;
    for (let t = 0; t < nOrder; t++) {
      const p = order[t];
      if (state[p] !== LIVE) {
        todo++;
        if (asked[p] < 0 || last[p] < frame - 1) asked[p] = frame;
      }
      last[p] = frame;
      lastPrio[p] = prio[p];
    }
    let n = 0;
    if (todo) {
      if (!sorted) {
        let m = 0;
        for (let t = 0; t < nOrder; t++) if (state[order[t]] !== LIVE) order[m++] = order[t];
        nOrder = m;
        sortBy(order, m);
      }
      let bytes = 0,
        held = 0;
      for (let t = 0; t < waiting.n; t++) if (state[waiting.a[t]] === READY) held++;
      for (let t = 0; t < nOrder; t++) {
        const p = order[t];
        if (state[p] === LIVE) continue;
        const full = n >= maxInstalls || (n > 0 && bytes + T.bytes[p] > maxFrameBytes);
        if (full && (!loader || !isAsync)) break;
        if (state[p] === NONE) {
          if (failAt[p] > frame) continue;
          if (loader) {
            if (inFlight >= maxPending || (held >= maxPending + maxInstalls && !depsLive(p))) continue;
            if (!depsStarted(p)) continue;
            start(p);
            if (state[p] === LOADING) {
              isAsync = true;
              enqueue(p);
            } else if (state[p] === READY) {
              enqueue(p);
              held++;
            }
          }
        }
        if ((state[p] === READY || !loader) && !full && frame - asked[p] >= delay && depsLive(p) && makeRoom()) {
          if (state[p] === READY) held--;
          place(p, payload[p]);
          n++;
          bytes += T.bytes[p];
        }
      }
    }
    stats.pending = todo - n;
    countMissing();
    return version;
  };
  let isAsync = false;
  const depsStarted = (p) => {
    for (let j = T.dS[p]; j < T.dS[p + 1]; j++) if (state[T.deps[j]] === NONE) return false;
    return true;
  };
  const finish = () => {
    roots(true);
    plan(false);
    if (!sorted) {
      let any = false;
      for (let t = 0; t < nOrder; t++)
        if (state[order[t]] !== LIVE) {
          any = true;
          break;
        }
      if (any) order.subarray(0, nOrder).sort();
    }
    const got = loader ? [] : null;
    if (got)
      for (let t = 0; t < nOrder; t++) {
        const p = order[t];
        if (state[p] !== LIVE) got.push(syncLoad(p));
      }
    sweep(true);
    if (keepIdle) candBuilt = false;
    else {
      let m = 0;
      for (let k = 0; k < nSlots; k++) {
        const p = owner[k];
        if (p >= 0 && !target[p]) cand[m++] = p;
      }
      if (m) {
        const c = cand.subarray(0, m).sort();
        for (let t = m - 1; t >= 0; t--) remove(c[t]);
      }
    }
    let g = 0;
    for (let t = 0; t < nOrder; t++) {
      const p = order[t];
      last[p] = frame;
      lastPrio[p] = prio[p];
      asked[p] = -1;
      failAt[p] = 0;
      if (state[p] !== LIVE && makeRoom()) place(p, got ? got[g++] : undefined);
    }
    stats.pending = 0;
    countMissing();
    return version;
  };
  const next = () => {
    clear();
    frame++;
  };
  const api = {
    stats,
    get version() {
      return version;
    },
    update(view, ahead) {
      next();
      tiered = true;
      const a = typeof ahead === 'number' ? ahead : ahead0;
      gather(view, Math.max(a, 1e-6), 1, true);
      if (ahead && typeof ahead === 'object') {
        if (ahead.eye) gather(ahead, 1, ahead.weight ?? extraWeight, false);
        else
          for (let j = 0; j < ahead.length; j++) {
            const v = ahead[j];
            if (v) gather(v, 1, v.weight ?? extraWeight / (1 + j * 0.25), false);
          }
      }
      return step();
    },
    ensure(view) {
      if (view) {
        next();
        tiered = true;
        gather(view, Math.max(o.ensureAhead ?? ahead0, 1e-6), 1, true);
      }
      return finish();
    },
    begin() {
      next();
      tiered = false;
    },
    want(i, g, pr = 1) {
      i = typeof i === 'number' ? i : byObj.get(i);
      const q = list[i].groupPage[g];
      if (!(q >= 0)) return;
      api.wantPage(i, q, pr);
    },
    wantPage(i, q, pr = 1) {
      i = typeof i === 'number' ? i : byObj.get(i);
      const p = T.p0[i] + q;
      if (T.root[p]) return;
      if (boosted) unboost();
      if (!(pr > 0)) pr = 1e-9;
      else if (pr > 1e30) pr = 1e30;
      if (prio[p] === 0) {
        touched[Q.n++] = p;
        noteSet(i);
      }
      if (pr > prio[p]) prio[p] = pr;
    },
    end() {
      return step();
    },
    resident(i) {
      i = idx(i);
      return live[i] === T.p0[i + 1] - T.p0[i] ? null : res[i];
    },
    residency(i) {
      return res[idx(i)];
    },
    slot(i, q) {
      i = idx(i);
      const p = T.p0[i] + (typeof q === 'number' ? q : q.id);
      return slotOf[p] >= 0 ? slots[slotOf[p]] : rootSlot.get(p) || null;
    },
    has(i, q) {
      i = idx(i);
      return state[T.p0[i] + (typeof q === 'number' ? q : q.id)] === LIVE;
    },
    withhold(share = 0.5, seed = 12345) {
      let h = seed >>> 0 || 1;
      anyBarred = false;
      for (let p = 0; p < NP; p++) {
        h = (Math.imul(h, 1103515245) + 12345) >>> 0;
        h ^= h >>> 13;
        h = Math.imul(h, 0x5bd1e995) >>> 0;
        let b = 0;
        if (share > 0 && !T.root[p]) {
          b = (h >>> 8) / 16777216 < share ? 1 : 0;
          for (let j = T.dS[p]; j < T.dS[p + 1] && !b; j++) b = barred[T.deps[j]];
        }
        barred[p] = b;
        if (b) anyBarred = true;
      }
      for (let p = NP - 1; p >= 0; p--)
        if (barred[p]) {
          if (state[p] === LIVE) remove(p);
          else drop(p);
        }
      version++;
      return stats.resident;
    },
    clear() {
      sweep(true);
      for (let p = NP - 1; p >= 0; p--) if (!T.root[p] && state[p] === LIVE) remove(p);
      next();
      stats.pending = 0;
      stats.missing = 0;
    },
  };
  return api;
}
