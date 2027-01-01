export function makeCasters(E, body, M, LOD, mem, cfg, prePieces) {
  const g = E.g,
    H = body.meshes[0],
    nh = H.index.length,
    I = M.idx;
  let A = M.att;
  if (!mem || LOD.levels.length < 2 || !LOD.levels[1].idx) return null;
  const n = M.n,
    nH = H.count;
  let pieces;
  if (!prePieces) {
    const par = new Int32Array(n - nH);
    for (let i = 0; i < par.length; i++) par[i] = i;
    const find = (i) => {
      while (par[i] !== i) {
        par[i] = par[par[i]];
        i = par[i];
      }
      return i;
    };
    const join = (a, b) => {
      a = find(a);
      b = find(b);
      if (a !== b) par[a] = b;
    };
    const at = new Map();
    for (let i = nH; i < n; i++) {
      const k = `${Math.round(A[i * 20] * 2000)},${Math.round(A[i * 20 + 1] * 2000)},${Math.round(A[i * 20 + 2] * 2000)}`;
      const j = at.get(k);
      if (j === undefined) at.set(k, i - nH);
      else join(i - nH, j);
    }
    for (let t = nh; t < I.length; t += 3) {
      join(I[t] - nH, I[t + 1] - nH);
      join(I[t] - nH, I[t + 2] - nH);
    }
    const box = new Map();
    for (let i = nH; i < n; i++) {
      const r = find(i - nH);
      let b = box.get(r);
      if (!b) box.set(r, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
      for (let k = 0; k < 3; k++) {
        const v = A[i * 20 + k];
        if (v < b[k]) b[k] = v;
        if (v > b[k + 3]) b[k + 3] = v;
      }
    }
    const size = new Map();
    for (const [r, b] of box) {
      const d = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((x, y) => x - y);
      size.set(r, d[1]);
    }
    pieces = (min) => {
      const o = [];
      for (let t = nh; t < I.length; t += 3)
        if (A[I[t] * 20 + 11] === 20 || size.get(find(I[t] - nH)) >= min) o.push(I[t], I[t + 1], I[t + 2]);
      return add(o);
    };
  }
  let open = mem.count;
  if (mem.panels) {
    open = 0;
    for (const P of mem.panels) open += P.n + (P.kind < 2 ? (P.nu + 1) * 3 : 0);
  }
  const mOpen = [],
    mShut = [],
    mi = mem.index,
    ms = mem.stat;
  for (let t = 0; t < mi.length; t += 3) {
    const a = mi[t],
      b = mi[t + 1] + n,
      c = mi[t + 2] + n,
      an = a + n;
    if (a >= open) mShut.push(an, b, c);
    else {
      mOpen.push(an, b, c);
      if (ms[a * 8 + 5] > 3.5) mShut.push(an, b, c);
    }
  }
  const all = [];
  let total = 0;
  const add = (arr) => {
    const r = { first: total, n: arr.length };
    all.push(arr);
    total += arr.length;
    return r;
  };
  const hide = LOD.levels.map((L, i) => ({
    ...(L.idx ? add(L.idx.subarray(0, L.idx.length - (I.length - nh))) : add(I.subarray(0, nh))),
    err: L.err,
  }));
  const sunTexel = (2 * 26) / 2048,
    conTexel = 44 / 288;
  const pSun = prePieces ? add(prePieces.sun) : pieces(cfg.casterMin * sunTexel);
  const pCon = prePieces ? add(prePieces.con) : pieces(cfg.casterMin * conTexel);
  const rOpen = add(mOpen),
    rShut = add(mShut);
  const buf = new Uint32Array(total);
  let o = 0;
  for (const a of all) {
    buf.set(a, o);
    o += a.length;
  }
  const ib = g.buf(buf.byteLength, GPUBufferUsage.INDEX, buf);
  A = pieces = null;
  all.length = 0;
  const pick = (allow) => {
    let L = hide[0];
    for (let i = 1; i < hide.length; i++) if (hide[i].err <= allow) L = hide[i];
    return L;
  };
  return {
    bytes: buf.byteLength,
    draw(rp, view, shut, k = 1) {
      const con = !view.dir,
        texel = (2 * (view.radius || 26)) / (con ? 288 : 2048);
      const L = pick(texel * (con ? cfg.casterCon : cfg.casterSun) * k),
        P = con ? pCon : pSun,
        Mm = shut && mShut.length ? rShut : rOpen;
      rp.setIndexBuffer(ib, 'uint32');
      rp.drawIndexed(L.n, 1, L.first);
      rp.drawIndexed(P.n, 1, P.first);
      rp.drawIndexed(Mm.n, 1, Mm.first);
      return (L.n + P.n + Mm.n) / 3;
    },
    info: {
      sun: pick(sunTexel * cfg.casterSun).n / 3 + pSun.n / 3,
      contact: pick(conTexel * cfg.casterCon).n / 3 + pCon.n / 3,
      pieces: (I.length - nh) / 3,
      piecesSun: pSun.n / 3,
      piecesCon: pCon.n / 3,
      open: rOpen.n / 3,
      shut: rShut.n / 3,
    },
    dispose: () => ib.destroy(),
  };
}
