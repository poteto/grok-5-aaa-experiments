function soles(fox, t0, t1, hz) {
  const H = fox?.hero,
    B = H?.body?.rest?.skinIndex && H.body.boneMatrices ? H.body : fox,
    R = B?.rest;
  if (!R?.data || !R.skinIndex || !B.boneMatrices) return null;
  const names = (B.bones || []).map((b) => (typeof b === 'string' ? b : b?.name || ''));
  const leg = names.map((n) => {
    const s = /L$/.test(n) ? 1 : /R$/.test(n) ? 0 : -1;
    if (s < 0) return -1;
    return /^ftoe/i.test(n) ? s : /^htoe/i.test(n) ? 2 + s : -1;
  });
  const st = R.stride || 20,
    D = R.data,
    SI = R.skinIndex,
    per = [[], [], [], []];
  for (let v = 0; v < R.vertexCount; v++) {
    const b = SI[v * 4],
      g = leg[b];
    if (g >= 0) per[g].push(v);
  }
  if (per.some((p) => p.length < 6)) return null;
  const S = per.map((p) => p.filter((_, i) => i % Math.max(1, Math.floor(p.length / 24)) === 0));
  const out = [];
  for (let t = t0; t <= t1; t += 1 / hz) {
    const M = B.boneMatrices(t);
    for (let g = 0; g < 4; g++) {
      let x = 0,
        z = 0,
        lo = 1e9;
      for (const v of S[g]) {
        const o = v * st,
          m = SI[v * 4] * 16,
          a = D[o],
          b = D[o + 1],
          c = D[o + 2];
        x += M[m] * a + M[m + 4] * b + M[m + 8] * c + M[m + 12];
        z += M[m + 2] * a + M[m + 6] * b + M[m + 10] * c + M[m + 14];
        lo = Math.min(lo, M[m + 1] * a + M[m + 5] * b + M[m + 9] * c + M[m + 13]);
      }
      out.push({ g, t, x: x / S[g].length, y: lo, z: z / S[g].length });
    }
  }
  return out;
}

export function readEnv(ctx, cache, PW) {
  const W = ctx.W || {},
    fox = W.fox || ctx.fox || {},
    ground = W.terrain?.height || ctx.height;
  const ev = fox.contactEvents || ctx.fox?.contactEvents || [];
  const tEnd = Math.min(ctx.t1 || 20, 19.6);
  const paws = [],
    body = [],
    sight = [],
    info = {};
  for (const e of ev) {
    if (!e || !isFinite(e.x) || !isFinite(e.z)) continue;
    const t1 = e.t1 ?? e.t0 + 0.2;
    if (e.kind === 'paw') paws.push({ x: e.x, z: e.z, y: e.y, t0: e.t0, t1, r: e.radius || 0.03 });
    else if (e.path)
      for (let i = 0; i < e.path.length; i += 2)
        body.push({ t: e.path[i][0], x: e.path[i][1], z: e.path[i][2], r: (e.radius || 0.1) + 0.04 });
    else if (e.kind !== 'impact') body.push({ t: t1, x: e.x, z: e.z, r: (e.radius || 0.1) + 0.04 });
  }
  const com = (t) => {
    try {
      const e = fox.evaluate?.(t);
      return e?.com || e?.root || W.film?.foxAt?.(t);
    } catch {
      return null;
    }
  };
  for (let t = 0; t <= tEnd; t += 0.1) {
    const p = com(t);
    if (p && p[1] - ground(p[0], p[2]) < 0.45) body.push({ t, x: p[0], z: p[2], r: 0.1 });
  }
  const shots = W.film?.shots || [];
  const shot =
    shots.find((s) => /catch/i.test(s.id || '')) || shots.find((s) => PW.clear + 1 >= s.t0 && PW.clear + 1 < s.t1);
  let S = null;
  try {
    S = soles(fox, 0, tEnd, 10);
  } catch (e) {
    info.soleErr = String(e);
  }
  info.soles = S ? S.length : 0;
  if (S) {
    for (const s of S)
      if (s.y - ground(s.x, s.z) < 0.02) paws.push({ x: s.x, z: s.z, y: s.y, t0: s.t - 0.05, t1: s.t + 0.05, r: 0.03 });
  }
  if (shot) {
    info.shot = shot.id;
    const cam = (t) => (shot.at ? shot.at(t) : shot.cam).position;
    const a = shot.t0,
      b = shot.t1;
    const foot = (x, z, t, y) => {
      const g = ground(x, z),
        s = g + Math.min(0, cache.offset(x, z, t));
      return [x, Math.max(s, Math.min(y ?? s, g)) + 0.01, z];
    };
    if (S) {
      for (const s of S)
        if (s.t >= a && s.t <= b && Math.round(s.t * 10) % 2 === 0)
          sight.push({ c: [...cam(s.t)], f: foot(s.x, s.z, s.t, s.y), t: s.t });
    } else
      for (let t = a; t <= b; t += 0.25)
        for (const p of paws)
          if (p.t0 <= t + 0.1 && p.t1 >= t - 0.1) sight.push({ c: [...cam(t)], f: foot(p.x, p.z, t), t });
  }
  const walk = [],
    next = shot && shots.find((s) => s.t0 >= shot.t1 - 0.05 && s.t0 < shot.t1 + 0.5);
  if (next) {
    const cam = (t) => (next.at ? next.at(t) : next.cam).position;
    const a = next.t0 + 0.2,
      b = Math.min(next.t1, next.t0 + 1.5);
    if (S) {
      for (const s of S) if (s.t >= a && s.t <= b) walk.push({ c: [...cam(s.t)], f: [s.x, s.y, s.z], t: s.t });
    } else
      for (let t = a; t <= b; t += 0.1) {
        const p = com(t);
        if (p) for (const o of [-0.2, 0.2]) walk.push({ c: [...cam(t)], f: [p[0] + o, p[1], p[2] + o], t });
      }
  }
  info.paws = paws.length;
  info.sight = sight.length;
  info.walk = walk.length;
  const views = [];
  for (const s of shots) {
    try {
      const t = (s.t0 + s.t1) / 2,
        c = s.at ? s.at(t) : s.cam,
        p = com(t);
      if (c?.position && p)
        views.push({
          t0: s.t0,
          t1: s.t1,
          c: [...c.position],
          p: [p[0], p[2]],
          d: Math.hypot(c.position[0] - p[0], c.position[2] - p[2]),
        });
    } catch (e) {}
  }
  const leap = PW.leapDir ? [PW.leapDir[0], PW.leapDir[2]] : null;
  return {
    ground,
    paws,
    body,
    sight,
    walk,
    impact: PW.impact,
    land: PW.land ? [PW.land[0], PW.land[2]] : null,
    tEnd,
    leap,
    views,
    shotEnd: shot ? shot.t1 : 0,
    seed: ctx.seed || 1,
    info,
  };
}
