const C_OP = 0,
  C_CL = 440,
  C_SEED = 442,
  C_LOC = 460,
  C_RET = 464,
  C_RANK = 600,
  C_FB = 680;
export const CRAG_CTX = 700;
const K = 8,
  LIM = 8;
const PC = new Uint8Array(32);
for (let i = 0; i < 32; i++) PC[i] = i < 4 ? i : i === 21 ? 4 : 5;
const VC = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) VC[i] = i < 6 ? i : 6;
const wv = (b, o, x) => {
  while (x >= 128) {
    b[o++] = (x & 127) | 128;
    x >>>= 7;
  }
  b[o++] = x;
  return o;
};

function makeGroup(W, g) {
  const C = W.C,
    E = W.E,
    kidS = W.kidS,
    kids = W.kids,
    first = W.first,
    I = W.I,
    gmap = W.gmap,
    times = W.times;
  const v = W.v,
    T = W.T,
    st = W.st,
    reg = W.reg,
    bal = W.bal;
  let n = 0,
    t = 0;
  for (let q = kidS[g]; q < kidS[g + 1]; q++) {
    const c = kids[q];
    for (let e = first[c], ee = first[c + 1]; e < ee; e++) {
      const x = I[e];
      let l = gmap[x];
      if (l < 0) {
        l = gmap[x] = n;
        v[n++] = x;
        st[l] = 0;
        bal[l] = 0;
      }
      st[l]++;
      T[t++] = l;
    }
  }
  for (let e = 0; e < t; e += 3) {
    const a = T[e],
      b = T[e + 1],
      c = T[e + 2];
    bal[a] += b - c;
    bal[b] += c - a;
    bal[c] += a - b;
  }
  const want = E ? W.src.ret(g) : null;
  let nr = 0,
    pr = 0;
  for (let i = 0; i < n; i++) {
    const d = st[i],
      dc = d <= 4 ? 0 : d >= 7 ? 3 : d - 4,
      x = v[i];
    gmap[x] = -1;
    let tm = times[x];
    if (tm > 3) tm = 3;
    else times[x] = tm + 1;
    const z = C.k(C_RET + ((((bal[i] !== 0 ? 4 : 0) + dc) * 4 + pr) * 4 + tm), E ? (want.has(x) ? 1 : 0) : 0);
    reg[i] = z ? nr++ : -1;
    pr = ((pr << 1) | z) & 3;
  }
  const gv = new Int32Array(nr),
    cadj = new Int32Array(nr * K),
    cdeg = new Uint8Array(nr);
  for (let i = 0; i < n; i++) if (reg[i] >= 0) gv[reg[i]] = v[i];
  for (let e = 0; e < t; e += 3) {
    let a = reg[T[e]],
      b = reg[T[e + 1]],
      c = reg[T[e + 2]];
    const r = a >= 0 ? a : b >= 0 ? b : c;
    if (r < 0) continue;
    if (a < 0) reg[T[e]] = a = r;
    if (b < 0) reg[T[e + 1]] = b = r;
    if (c < 0) reg[T[e + 2]] = c = r;
    if (a !== b) {
      const d = cdeg[a];
      if (d < K) {
        cadj[a * K + d] = b;
        cdeg[a] = d + 1;
      }
    }
    if (b !== c) {
      const d = cdeg[b];
      if (d < K) {
        cadj[b * K + d] = c;
        cdeg[b] = d + 1;
      }
    }
    if (c !== a) {
      const d = cdeg[c];
      if (d < K) {
        cadj[c * K + d] = a;
        cdeg[c] = d + 1;
      }
    }
  }
  return { seen: new Int32Array(nr), used: new Int32Array(nr).fill(-1), gv, nr, cadj, cdeg, left: W.sibN[g], stamp: 0 };
}
function refG(W, a, b, o, mode, target) {
  const G = W.G,
    gm = W.gmap,
    cadj = G.cadj,
    cdeg = G.cdeg,
    gs = G.seen,
    gu = G.used,
    cand = W.cand,
    ci = W.ci;
  const tl = W.E ? gm[target] : -1;
  let p = -1;
  if (a >= 0) {
    const pa = gm[a],
      pb = b >= 0 ? gm[b] : -1,
      po = o >= 0 ? gm[o] : -1,
      stamp = ++G.stamp;
    let n = 0;
    gs[pa] = stamp;
    if (pb >= 0) gs[pb] = stamp;
    if (po >= 0) gs[po] = stamp;
    for (let e = pa * K, ee = e + cdeg[pa]; e < ee; e++) {
      const l = cadj[e];
      if (gs[l] === stamp) continue;
      gs[l] = stamp;
      if (gu[l] !== ci) cand[n++] = l;
    }
    if (pb >= 0)
      for (let e = pb * K, ee = e + cdeg[pb]; e < ee && n < LIM; e++) {
        const l = cadj[e];
        if (gs[l] === stamp) continue;
        gs[l] = stamp;
        if (gu[l] !== ci) cand[n++] = l;
      }
    if (n) {
      let r = 0;
      if (W.E)
        for (let i = 0; i < n; i++)
          if (cand[i] === tl) {
            r = i + 1;
            break;
          }
      r = W.C.k(C_RANK + mode * 12 + n, r);
      if (r) p = cand[r - 1];
    }
  }
  if (p < 0) {
    const base = a >= 0 ? gm[a] : W.gpos;
    p = base + W.C.s(C_FB + (a < 0 ? 0 : 1) + (W.lastRef < 0 ? 0 : 2), W.E ? tl - base : 0);
  }
  W.gpos = p;
  gu[p] = ci;
  return G.gv[p];
}
function refL(W, a, b, o, mode, target) {
  const fh = W.fh,
    ci = W.ci;
  let x = -1;
  if (a >= 0 && (fh[a] >= 0 || (b >= 0 && fh[b] >= 0))) {
    const fN = W.fN,
      fV = W.fV,
      seen = W.seen,
      used = W.used,
      bfs = W.bfs,
      cand = W.cand,
      stamp = ++W.stamp;
    let h = 0,
      t = 0,
      n = 0;
    seen[a] = stamp;
    bfs[t++] = a;
    if (b >= 0 && seen[b] !== stamp) {
      seen[b] = stamp;
      bfs[t++] = b;
    }
    if (o >= 0) seen[o] = stamp;
    for (let hp = 0; hp < 3 && h < t && n < LIM; hp++) {
      const te = t;
      for (; h < te; h++)
        for (let e = fh[bfs[h]]; e >= 0; e = fN[e]) {
          const y = fV[e];
          if (seen[y] === stamp) continue;
          seen[y] = stamp;
          if (t < 32) bfs[t++] = y;
          if (used[y] !== ci && n < LIM) cand[n++] = y;
        }
    }
    if (n) {
      let r = 0;
      if (W.E)
        for (let i = 0; i < n; i++)
          if (cand[i] === target) {
            r = i + 1;
            break;
          }
      r = W.C.k(C_RANK + 48 + mode * 8 + (n >> 1), r);
      if (r) x = cand[r - 1];
    }
  }
  if (x < 0) {
    const base = W.lastRef < 0 ? W.top : W.lastRef;
    x = base + W.C.s(C_FB + 8 + (W.lastRef < 0 ? 0 : 1) + (a < 0 ? 0 : 2), W.E ? target - base : 0);
  }
  return x;
}
function ref(W, a, b, o, mode) {
  const target = W.E ? W.src.refs[W.ri++] : -1;
  const x = W.G ? refG(W, a, b, o, mode, target) : refL(W, a, b, o, mode, target);
  if (!W.E) {
    const r = W.lastRef < 0 ? W.top - x : x - W.lastRef;
    W.oR = wv(W.bR, W.oR, r < 0 ? -2 * r - 1 : 2 * r);
  }
  W.lastRef = x;
  W.used[x] = W.ci;
  return x;
}
function fAdd(W, a, b) {
  if (W.fn === W.fN.length) {
    const x = new Int32Array(W.fn * 2),
      y = new Int32Array(W.fn * 2);
    x.set(W.fN);
    y.set(W.fV);
    W.fN = x;
    W.fV = y;
  }
  W.fV[W.fn] = b;
  W.fN[W.fn] = W.fh[a];
  W.fh[a] = W.fn++;
}
export function crag(C, M, S, src) {
  const { nv, nc, ni, cnt, own, par, ng, part } = M;
  const first = new Int32Array(nc + 1);
  let mx = 0;
  for (let i = 0; i < nc; i++) {
    first[i + 1] = first[i] + cnt[i];
    if (cnt[i] > mx) mx = cnt[i];
  }
  const kidS = new Int32Array(ng + 2),
    sibN = new Int32Array(ng + 1),
    kt = new Int32Array(ng + 2);
  let mg = 0;
  const mine = (i) => !part || part.of[i] === part.id;
  for (let i = 0; i < nc; i++) {
    if (part && !mine(i)) continue;
    if (par[i]) {
      kidS[par[i] + 1]++;
      kt[par[i]] += cnt[i];
      if (kt[par[i]] > mg) mg = kt[par[i]];
    }
    if (own[i]) sibN[own[i]]++;
  }
  for (let g = 0; g <= ng; g++) kidS[g + 1] += kidS[g];
  const kids = new Int32Array(nc),
    kf = kidS.slice();
  for (let i = 0; i < nc; i++) if (par[i] && mine(i)) kids[kf[par[i]]++] = i;
  const n = mx + 4,
    i32 = () => new Int32Array(n),
    g32 = () => new Int32Array(mg + 2);
  const I = new Int32Array(ni),
    ops = S.idx,
    E = C.enc;
  const LG = i32(),
    nxt = i32(),
    qb = i32(),
    qa = i32(),
    qo = i32(),
    prv = i32(),
    val = i32(),
    eh = i32(),
    eN = i32(),
    eC = new Uint8Array(n);
  const used = new Int32Array(nv).fill(-1),
    gm = new Int32Array(nv).fill(-1);
  const W = {
    C,
    E,
    src,
    M,
    I,
    first,
    kidS,
    sibN,
    kids,
    bR: S.refs,
    oR: 0,
    top: 0,
    ri: 0,
    used,
    seen: new Int32Array(nv),
    times: new Uint8Array(nv),
    stamp: 0,
    v: g32(),
    T: g32(),
    st: g32(),
    reg: g32(),
    bal: g32(),
    cand: new Int32Array(64),
    bfs: new Int32Array(64),
    fh: new Int32Array(nv).fill(-1),
    fn: 0,
    fN: new Int32Array(1 << 20),
    fV: new Int32Array(1 << 20),
    gmap: gm,
    G: null,
    ci: 0,
    lastRef: -1,
    gpos: 0,
  };
  const groups = new Array(ng + 2).fill(null);
  let gcur = null,
    oi = 0,
    oL = 0,
    li = 0;
  let run = 0;
  for (let ci = 0; ci < nc; ci++) {
    if (part) {
      if (part.of[ci] !== part.id) continue;
      if (ci === 0 || part.of[ci - 1] !== part.id) W.top = part.top[run++];
    }
    W.ci = ci;
    const end = first[ci + 1];
    let qh = 0,
      qt = 0,
      m = 0,
      po = 0,
      k = first[ci];
    W.lastRef = -1;
    const g = own[ci];
    let G = null;
    if (g && kidS[g + 1] > kidS[g] && (!part || part.whole[g])) {
      G = groups[g];
      if (!G) {
        if (gcur) for (let i = 0; i < gcur.nr; i++) gm[gcur.gv[i]] = -1;
        gcur = null;
        G = groups[g] = makeGroup(W, g);
      }
      if (gcur !== G) {
        if (gcur) for (let i = 0; i < gcur.nr; i++) gm[gcur.gv[i]] = -1;
        gcur = G;
        for (let i = 0; i < G.nr; i++) gm[G.gv[i]] = i;
      }
      W.gpos = 0;
    }
    W.G = G;
    const kind = G ? 1 : 0,
      base = kind * 216;
    while (k < end) {
      let ne;
      if (qh === qt) {
        if (!E) ops[oi] = 22;
        oi++;
        let v0 = 0,
          v1 = 0,
          v2 = 0;
        for (let j = 0; j < 3; j++) {
          let op = E ? src.ops[oi] : 0;
          const s = C.k(C_SEED + kind * 6 + j * 2 + (m ? 1 : 0), op === 1 ? 0 : op === 20 ? 1 : 2);
          op = s === 0 ? 1 : s === 1 ? 20 : 21;
          if (!E) ops[oi] = op;
          oi++;
          let l;
          if (op === 20) {
            const d = C.u(C_LOC, E ? src.locs[li++] : 0);
            if (!E) oL = wv(S.locs, oL, d);
            l = m - 1 - d;
          } else {
            l = m++;
            val[l] = 0;
            eh[l] = -1;
            if (op === 1) {
              LG[l] = W.top;
              used[W.top++] = ci;
            } else LG[l] = j === 0 ? ref(W, W.lastRef, -1, -1, 3) : ref(W, LG[v0], j === 2 ? LG[v1] : -1, -1, j);
          }
          if (j === 0) v0 = l;
          else if (j === 1) v1 = l;
          else v2 = l;
        }
        I[k] = LG[v0];
        I[k + 1] = LG[v1];
        I[k + 2] = LG[v2];
        k += 3;
        qa[qt] = v0;
        qb[qt] = v1;
        qo[qt] = v2;
        qa[qt + 1] = v1;
        qb[qt + 1] = v2;
        qo[qt + 1] = v0;
        qa[qt + 2] = v2;
        qb[qt + 2] = v0;
        qo[qt + 2] = v1;
        qt += 3;
        nxt[v0] = v1;
        nxt[v1] = v2;
        nxt[v2] = v0;
        prv[v1] = v0;
        prv[v2] = v1;
        prv[v0] = v2;
        val[v0]++;
        val[v1]++;
        val[v2]++;
        ne = 3;
        po = 0;
      } else {
        const a = qa[qh],
          b = qb[qh];
        let c,
          op = E ? src.ops[oi] : 0;
        if (eC[qh]) op = C.k(C_CL, op);
        else op = C.k(base + po * 36 + (VC[val[a]] - 1) * 6 + VC[val[b]] - 1, op);
        qh++;
        if (!E) ops[oi] = op;
        oi++;
        po = PC[op];
        if (op === 0) continue;
        eC[qh - 1] = 2;
        val[a]++;
        val[b]++;
        if (op === 1) {
          c = m++;
          val[c] = 1;
          LG[c] = W.top;
          used[W.top++] = ci;
          I[k] = LG[b];
          I[k + 1] = LG[a];
          I[k + 2] = LG[c];
          k += 3;
          qa[qt] = a;
          qb[qt] = c;
          qo[qt] = b;
          eC[qt] = 0;
          eN[qt] = eh[a];
          eh[a] = qt;
          qa[qt + 1] = c;
          qb[qt + 1] = b;
          qo[qt + 1] = a;
          eC[qt + 1] = 0;
          eN[qt + 1] = -1;
          eh[c] = qt + 1;
          qt += 2;
          nxt[a] = c;
          prv[c] = a;
          nxt[c] = b;
          prv[b] = c;
          continue;
        }
        if (op === 2) c = nxt[b];
        else if (op === 3) c = prv[a];
        else if (op < 20) c = m - 1 - (op - 4);
        else if (op === 20) {
          const d = C.u(C_LOC + 1, E ? src.locs[li++] : 0);
          if (!E) oL = wv(S.locs, oL, d);
          c = m - 17 - d;
        } else {
          c = m++;
          val[c] = 0;
          eh[c] = -1;
          LG[c] = ref(W, LG[a], LG[b], LG[qo[qh - 1]], 0);
        }
        val[c]++;
        I[k] = LG[b];
        I[k + 1] = LG[a];
        I[k + 2] = LG[c];
        k += 3;
        qa[qt] = a;
        qb[qt] = c;
        qo[qt] = b;
        qa[qt + 1] = c;
        qb[qt + 1] = b;
        qo[qt + 1] = a;
        qt += 2;
        nxt[a] = c;
        prv[c] = a;
        nxt[c] = b;
        prv[b] = c;
        ne = 2;
      }
      for (let i = qt - ne; i < qt; i++) {
        const x = qa[i],
          y = qb[i];
        let hit = -1;
        for (let e = eh[y]; e >= 0; e = eN[e])
          if (qb[e] === x && eC[e] !== 2) {
            hit = e;
            break;
          }
        if (hit >= 0) {
          eC[hit] = 1;
          eC[i] = 1;
        } else eC[i] = 0;
        eN[i] = eh[x];
        eh[x] = i;
      }
    }
    if (G) {
      if (--G.left === 0) {
        for (let i = 0; i < G.nr; i++) gm[G.gv[i]] = -1;
        gcur = null;
        groups[g] = null;
      }
    } else
      for (let e = 0; e < qt; e++)
        if (eC[e] === 0) {
          const a = LG[qa[e]],
            b = LG[qb[e]];
          fAdd(W, a, b);
          fAdd(W, b, a);
        }
  }
  return W;
}
