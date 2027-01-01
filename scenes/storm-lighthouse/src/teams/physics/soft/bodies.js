export function makeCage(g, rope) {
  const nv = g.nv,
    [lo, hi] = g.bounds(),
    big = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.1);
  const cell = Math.max(0.08, big / (rope ? 20 : 9)),
    map = new Map(),
    sum = [],
    cnt = [],
    of = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = g.f[i * 8],
      y = g.f[i * 8 + 1],
      z = g.f[i * 8 + 2],
      k =
        Math.floor((x - lo[0]) / cell) +
        Math.floor((y - lo[1]) / cell) * 4096 +
        Math.floor((z - lo[2]) / cell) * 16777216;
    let c = map.get(k);
    if (c === undefined) {
      c = cnt.length;
      map.set(k, c);
      cnt.push(0);
      sum.push(0, 0, 0);
    }
    cnt[c]++;
    sum[c * 3] += x;
    sum[c * 3 + 1] += y;
    sum[c * 3 + 2] += z;
    of[i] = c;
  }
  const n = cnt.length,
    rest = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) rest[i] = sum[i] / cnt[(i / 3) | 0];
  const links = [],
    seen = new Set();
  const link = (a, b) => {
    if (a === b) return;
    const k = Math.min(a, b) * 100000 + Math.max(a, b);
    if (!seen.has(k)) {
      seen.add(k);
      links.push(a, b);
    }
  };
  for (let t = 0; t < g.ni; t += 3) {
    const a = of[g.idx[t]],
      b = of[g.idx[t + 1]],
      c = of[g.idx[t + 2]];
    link(a, b);
    link(b, c);
    link(c, a);
  }
  const D2 = (a, x, y, z) => (rest[a * 3] - x) ** 2 + (rest[a * 3 + 1] - y) ** 2 + (rest[a * 3 + 2] - z) ** 2;
  const near = (x, y, z, skip = -1, max = 1e18) => {
    let b = -1,
      bd = max;
    for (let i = 0; i < n; i++) {
      if (i === skip) continue;
      const d = D2(i, x, y, z);
      if (d < bd) {
        bd = d;
        b = i;
      }
    }
    return [b, Math.sqrt(bd)];
  };
  const par = Array.from({ length: n }, (_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  for (let i = 0; i < links.length; i += 2) par[find(links[i])] = find(links[i + 1]);
  for (let guard = 0; guard < n; guard++) {
    const r0 = find(0);
    let best = 1e18,
      ba = -1,
      bb = -1;
    if (!par.some((_, i) => find(i) !== r0)) break;
    for (let i = 0; i < n; i++)
      if (find(i) === r0)
        for (let j = 0; j < n; j++)
          if (find(j) !== r0) {
            const d = D2(j, rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
            if (d < best) {
              best = d;
              ba = i;
              bb = j;
            }
          }
    link(ba, bb);
    par[find(bb)] = r0;
  }
  return { n, rest, links: Uint32Array.from(links), cell, of, near, D2 };
}

export function pinsFor(item, cage, S) {
  const { n, rest, cell } = cage,
    pin = new Float32Array(n),
    rope = item.kind === 'rope';
  let any = false;
  for (const a of S.anchors) {
    if (a.mesh !== undefined && a.mesh !== item.name) continue;
    const [i, d] = cage.near(a.pos[0], a.pos[1], a.pos[2]);
    if (i < 0 || (a.mesh === undefined && d > Math.max(0.75, cell * 1.5))) continue;
    pin[i] = 1;
    any = true;
    if (a.radius > 0 && a.radius >= 0.1)
      for (let j = 0; j < n; j++) if (cage.D2(j, a.pos[0], a.pos[1], a.pos[2]) < a.radius ** 2) pin[j] = 1;
  }
  if (any) return pin;
  if (item.sway.some((v) => v > 0)) {
    const mv = new Float32Array(n);
    item.sway.forEach((v, i) => {
      if (v > mv[cage.of[i]]) mv[cage.of[i]] = v;
    });
    mv.forEach((v, i) => {
      if (v === 0) {
        pin[i] = 1;
        any = true;
      }
    });
    if (any) return pin;
  }
  const far = (x, y, z) => {
    let b = 0,
      bd = -1;
    for (let i = 0; i < n; i++) {
      const d = cage.D2(i, x, y, z);
      if (d > bd) {
        bd = d;
        b = i;
      }
    }
    return b;
  };
  const touch = (i) => S.depth(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], Math.max(0.3, cell)) > 0;
  let top = 0;
  for (let i = 1; i < n; i++) if (rest[i * 3 + 1] > rest[top * 3 + 1]) top = i;
  if (rope) {
    const a = far(rest[0], rest[1], rest[2]),
      b = far(rest[a * 3], rest[a * 3 + 1], rest[a * 3 + 2]);
    const hiEnd = rest[a * 3 + 1] > rest[b * 3 + 1] ? a : b,
      loEnd = hiEnd === a ? b : a;
    pin[hiEnd] = 1;
    if (touch(loEnd)) pin[loEnd] = 1;
    return pin;
  }
  for (let i = 0; i < n; i++) if (rest[i * 3 + 1] > rest[top * 3 + 1] - cell * 0.75) pin[i] = 1;
  return pin;
}

export function record(item, cage, handle, loop, looping = true, fps = 15) {
  const F = Math.round(loop * fps),
    S = cage.n * 3,
    BL = Math.round(fps * 1.5),
    rec = new Float32Array(F * S),
    first = Float32Array.from(handle.positions(0));
  for (let f = 0; f < F; f++) rec.set((f ? handle.positions(f / fps) : first).subarray(0, S), f * S);
  for (let i = 0; i < rec.length; i++) if (!Number.isFinite(rec[i])) throw new Error('unstable body ' + item.name);
  for (let f = F - BL; looping && f < F; f++) {
    const u = (f - (F - BL)) / BL,
      m = u * u * (3 - 2 * u);
    for (let i = 0; i < S; i++) rec[f * S + i] += (rec[i] - rec[f * S + i]) * m;
  }
  return { rec, F, fps };
}

export async function buildBodies(ctx, owner, S) {
  const out = [],
    jobs = [];
  for (const item of S.list) {
    const rope = item.kind === 'rope',
      job = { item };
    jobs.push(job);
    try {
      if (!S.addBody) continue;
      const cage = makeCage(item.geo, rope);
      if (cage.n < 3 || cage.n > 400) continue;
      const pin = pinsFor(item, cage, S);
      if (pin.every((v) => v === 1)) continue;
      job.cage = cage;
      job.h = S.addBody({
        rest: cage.rest,
        links: cage.links,
        pin,
        stiffness: 1,
        drag: rope ? 0.25 : 0.8,
        damping: 0.5,
        radius: 0.05,
        iterations: 12,
        ...item.params,
      });
    } catch (e) {
      console.warn('[physics.soft] static fallback for', item.name, e);
      job.h = null;
    }
  }
  for (const { item, cage, h } of jobs) {
    const g = item.geo;
    let R = null;
    if (h?.positions)
      try {
        R = record(item, cage, h, S.loop, S.looping);
      } catch (e) {
        console.warn('[physics.soft]', e);
      }
    if (!R) {
      out.push(await ctx.dynamic.addMesh(g, { name: 'soft.' + item.name, owner, shadow: true, deform: false }));
      continue;
    }
    const nv = g.nv,
      bi = new Int32Array(nv * 4),
      bw = new Float32Array(nv * 4),
      d4 = new Float64Array(4),
      cand = new Map();
    for (let v = 0; v < nv; v++) {
      const c0 = cage.of[v];
      let L = cand.get(c0);
      if (!L) {
        L = Array.from({ length: cage.n }, (_, i) => i)
          .sort(
            (a, b) =>
              cage.D2(a, cage.rest[c0 * 3], cage.rest[c0 * 3 + 1], cage.rest[c0 * 3 + 2]) -
              cage.D2(b, cage.rest[c0 * 3], cage.rest[c0 * 3 + 1], cage.rest[c0 * 3 + 2]),
          )
          .slice(0, 10);
        cand.set(c0, L);
      }
      d4.fill(1e30);
      for (const i of L) {
        let d = cage.D2(i, g.f[v * 8], g.f[v * 8 + 1], g.f[v * 8 + 2]),
          id = i;
        for (let k = 0; k < 4; k++)
          if (d < d4[k]) {
            const td = d4[k],
              ti = bi[v * 4 + k];
            d4[k] = d;
            bi[v * 4 + k] = id;
            d = td;
            id = ti;
          }
      }
      let s = 0;
      for (let k = 0; k < 4; k++) s += bw[v * 4 + k] = d4[k] < 1e29 ? 1 / (d4[k] + 0.1 * cage.cell ** 2) : 0;
      for (let k = 0; k < 4; k++) bw[v * 4 + k] /= s;
    }
    const n3 = cage.n * 3,
      Dl = new Float32Array(n3);
    out.push(
      await ctx.dynamic.addMesh(g, {
        name: 'soft.' + item.name,
        owner,
        shadow: true,
        update(fr, m) {
          const x = (S.clock(fr.t) / S.loop) * R.F,
            i = Math.min(R.F - 1, x | 0),
            a = i * n3,
            b = (S.looping ? (i + 1) % R.F : Math.min(R.F - 1, i + 1)) * n3,
            u = x - i;
          for (let k = 0; k < n3; k++) Dl[k] = R.rec[a + k] + (R.rec[b + k] - R.rec[a + k]) * u - cage.rest[k];
          const P = m.verts;
          for (let v = 0; v < nv; v++)
            for (let c = 0; c < 3; c++) {
              let o = g.f[v * 8 + c];
              for (let k = 0; k < 4; k++) o += Dl[bi[v * 4 + k] * 3 + c] * bw[v * 4 + k];
              P[v * 8 + c] = o;
            }
          m.write();
        },
      }),
    );
  }
  return out;
}
