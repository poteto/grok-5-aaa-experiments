import { addRegion, boxOf, place, mergeBoxes, KINDS, optsOf, kindName } from './regions.js';

const LEAFY = /leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|grass|needle|crt-plant|foliage/i;
const BLOOM = /bloom|petal|flower|blossom|floret|cups|spikes/i;
const STOCK = /^(moss|scale|far|soilA|dressA|nave_)/;
const GROUND = /pave|floor|ground|soil|flag|litter|grit|curb|kerb|moss|gravel|pebble|cobble|edging/i;

const rigName = (o) => o.dlod?.follow?.name || o.name || '';

export function kindOf(o, box) {
  const m = o.material || {},
    mat = String(o.mat || m.name || ''),
    src = o.j8src,
    pl = src?.plant;
  const name = `${o.name || ''} ${src?.id || ''} ${pl?.kind || ''} ${pl?.name || ''}`;
  const rn = rigName(o),
    ev = /^phys-[^-]+-(\w+)-([^-]+)/.exec(rn);
  if (ev) {
    if (ev[1] === 'free' && /-figs?$/.test(rn)) return 'body';
    if (ev[2] === 'leaf') return 'leaf';
    if (ev[2] === 'bark') return 'solid';
    return 'body';
  }
  if (/^creature/.test(mat) || /butterfly/i.test(name)) return 'body';
  const hard = /^(bark|iron|brick|stone|pave|rock|soil|wood|clay|metal|brass|matte|glossy|paint|rope|moss|scale)/.test(
    mat,
  );
  const leafy =
    !hard &&
    (o.pl?.translucent ||
      o.giMode === 'foliage' ||
      m.giMode === 'foliage' ||
      !!m.translucentShadow ||
      LEAFY.test(mat) ||
      (pl && !pl.prop) ||
      o.dlod?.A?.kind === 'foliage' ||
      (!STOCK.test(mat) && LEAFY.test(name)));
  if (leafy) return BLOOM.test(mat) || BLOOM.test(name) ? 'petal' : 'leaf';
  if (GROUND.test(mat) || GROUND.test(name)) return 'ground';
  if (
    pl &&
    !pl.prop &&
    box &&
    Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) < 0.3
  )
    return BLOOM.test(name) ? 'petal' : 'leaf';
  if (box) {
    const e = [0, 1, 2].map((k) => box.max[k] - box.min[k]),
      w = Math.max(e[0], e[2]);
    if (e[1] < 0.15 && w > 0.5) return 'ground';
    if (Math.max(w, e[1]) < 0.08) return 'body';
  }
  return 'solid';
}

function skinOf(o) {
  const A = o.instData,
    W = o.geometry?.wind;
  if (!o.skin || !A || !W) return null;
  const vs = o.material?.vertexWgsl || '',
    rn = rigName(o);
  if (/^phys-/.test(rn) || /2u \* u32\(v\.wind\.x/.test(vs)) return { A, W, at: (b) => 16 + b * 32 };
  if (/^crt-/.test(rn) || /instances\[o \+ u32\(v\.wind\.x\)\]/.test(vs)) return { A, W, at: (b) => 16 + b * 16 };
  return null;
}
const boneOf = (W, v) => Math.round(W[v * 4 + 2] >= 0.5 ? W[v * 4] : W[v * 4 + 1]);

function posed(o, S, all) {
  if (!all.length) return null;
  const P = o.geometry.position,
    st = Math.max(1, Math.floor(all.length / 400)),
    V = [];
  for (let i = 0; i < all.length; i += st) V.push(all[i]);
  for (let k = 0; k < 3; k++) {
    let a = all[0],
      b = all[0];
    for (const v of all) {
      if (P[v * 3 + k] < P[a * 3 + k]) a = v;
      if (P[v * 3 + k] > P[b * 3 + k]) b = v;
    }
    V.push(a, b);
  }
  const M = Int32Array.from(V, (v) => S.at(boneOf(S.W, v))),
    Q = new Float32Array(V.length * 3),
    box = { min: [0, 0, 0], max: [0, 0, 0] };
  V.forEach((v, i) => {
    Q[i * 3] = P[v * 3];
    Q[i * 3 + 1] = P[v * 3 + 1];
    Q[i * 3 + 2] = P[v * 3 + 2];
  });
  return follower(o, S.A, M, Q, box);
}
function follower(o, A, M, Q, box) {
  return () => {
    if (o.visible === false) return null;
    box.min.fill(1e9);
    box.max.fill(-1e9);
    for (let i = 0; i < M.length; i++) {
      const m = M[i],
        v = i * 3,
        x = Q[v],
        y = Q[v + 1],
        z = Q[v + 2];
      if (A[m] === 0 && A[m + 1] === 0 && A[m + 2] === 0) continue;
      for (let k = 0; k < 3; k++) {
        const q = A[m + k * 4] * x + A[m + k * 4 + 1] * y + A[m + k * 4 + 2] * z + A[m + k * 4 + 3];
        if (q < box.min[k]) box.min[k] = q;
        if (q > box.max[k]) box.max[k] = q;
      }
    }
    return box.min[0] > box.max[0] ? null : box;
  };
}

function groups(o, S, keep, gap) {
  const P = o.geometry.position,
    n = P.length / 3,
    st = Math.max(1, Math.floor(n / 20000)),
    by = new Map();
  for (let v = 0; v < n; v += st) {
    if (keep && !keep(v)) continue;
    const b = boneOf(S.W, v);
    let g = by.get(b);
    if (!g) by.set(b, (g = { box: { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }, objs: [], key: 0, kind: 0 }));
    g.objs.push(v);
    for (let k = 0; k < 3; k++) {
      const x = P[v * 3 + k];
      if (x < g.box.min[k]) g.box.min[k] = x;
      if (x > g.box.max[k]) g.box.max[k] = x;
    }
  }
  return mergeBoxes([...by.values()], 4, gap, Infinity).map((g) => g.objs);
}

function pieces(P, box, A, n) {
  const e = [0, 1, 2].map((k) => box.max[k] - box.min[k]),
    w = Math.max(e[0], e[2]);
  if (w < 1.5) return [box];
  const C = Math.max(0.6, w / 8),
    cells = new Map();
  let total = 0;
  const put = (lo, hi) => {
    const k = Math.floor((lo[0] + hi[0]) / 2 / C) * 4096 + Math.floor((lo[2] + hi[2]) / 2 / C);
    let b = cells.get(k);
    if (!b) cells.set(k, (b = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], n: 0 }));
    b.n++;
    total++;
    for (let a = 0; a < 3; a++) {
      if (lo[a] < b.min[a]) b.min[a] = lo[a];
      if (hi[a] > b.max[a]) b.max[a] = hi[a];
    }
  };
  if (n > 1) {
    const L = boxOf(P),
      st = Math.max(1, Math.floor(n / 5000));
    for (let i = 0; i < n; i += st) {
      const b = place(L, A.subarray(i * 16, i * 16 + 16), 1);
      put(b.min, b.max);
    }
  } else {
    const Q = n === 1 && A ? A : null,
      st = 3 * Math.max(1, Math.floor(P.length / 3 / 60000)),
      p = [0, 0, 0];
    for (let i = 0; i < P.length; i += st) {
      for (let k = 0; k < 3; k++)
        p[k] = Q ? Q[k * 4] * P[i] + Q[k * 4 + 1] * P[i + 1] + Q[k * 4 + 2] * P[i + 2] + Q[k * 4 + 3] : P[i + k];
      put(p, p);
    }
  }
  const L = [...cells.values()],
    keep = L.filter(
      (b) => b.n >= Math.min(12, total * 0.004) || Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) > 0.1,
    );
  return (keep.length ? keep : L).map(({ min, max }) => ({ min, max }));
}

const matches = (m, o) => {
  const n = o.name || '';
  if (typeof m === 'function') return !!m(o);
  if (m instanceof RegExp) {
    m.lastIndex = 0;
    return m.test(n);
  }
  const A = o.dlod?.A;
  return (
    n === m ||
    n.includes(m) ||
    o.j8 === m ||
    o.j8src?.id === m ||
    (!!A && (A.name === m || `${A.team}_${A.part}` === m))
  );
};

const isButterfly = (o) =>
  /^creature/.test(o?.material?.name || '') ||
  /^creature-|j8[-_]?(heir[-_])?(wing|butterfly)/i.test(o?.name || '') ||
  /(^|_)(wing|butterfly)$/.test(typeof o?.j8 === 'string' ? o.j8 : '');
const FIG = { ao: 0.7, sun: 0.5, sheen: 0.6, pad: 0.03 };

const untilOf = (s, A) => {
  for (const v of [s?.until, s?.handback, s?.handBack, s?.fallback, A?.until, A?.handback])
    if (typeof v === 'number' && v > 0 && v < 0.1) return v;
  return undefined;
};

function ball(at, vis) {
  const b = { min: [0, 0, 0], max: [0, 0, 0] };
  return (t) => {
    if (vis.visible === false) return null;
    const s = at(t);
    if (!s) return null;
    for (let k = 0; k < 3; k++) {
      b.min[k] = s[k] - s[3];
      b.max[k] = s[k] + s[3];
    }
    return b;
  };
}

export function finder(engine, r) {
  const made = [],
    rules = [],
    F = { made, count: 0, rules };
  let lodSeen = false,
    n = -1,
    seen = new WeakSet(),
    still = [],
    stillMade = [],
    auto = [];
  const perchOn = () => Object.values(engine.j8 || {}).some((s) => s?.perch?.added > 0);
  const rule = (o) => {
    let q;
    for (const [m, v] of rules) if (matches(m, o)) q = { ...(q || {}), ...v };
    return q;
  };
  const take = (o) => {
    if (!o || seen.has(o)) return;
    seen.add(o);
    if (
      o.dlodHide ||
      o.dlodRest ||
      o.j8proxy ||
      o.j8nCaster ||
      o.j8ghost ||
      o.j8extra ||
      o.j8shown ||
      o.pl?.transparent ||
      (o.layer && o.layer !== 'opaque' && o.layer !== 'cutout') ||
      !o.geometry?.position?.length
    )
      return;
    const own = o.shade ?? o.j8shade ?? o.meta?.shade,
      rl = rules.length ? rule(o) : undefined;
    const it = o.dlod && typeof o.dlod === 'object' ? o.dlod : null,
      A = it?.A,
      spec = it?.spec || o.j8dlod?.opt || {};
    const perch = /^crt-/.test(rigName(o)) && o.material?.name === 'crt-plant' && (perchOn() || !!it);
    if (own == null && rl == null && !o.j8 && !o.j8src && !perch && !A) return;
    if (own == null && rl == null && spec.live == null && (isButterfly(o) || (it?.follow && isButterfly(it.follow))))
      return;
    const lv = {};
    {
      const k = kindName(spec.shadeKind) || (['leaf', 'petal', 'body'].includes(spec.kind) ? spec.kind : null);
      if (k) lv.kind = k;
      const u = untilOf(spec, A) || untilOf(o.j8dlod?.opt);
      if (u) lv.until = u;
    }
    if (A) {
      if (A.shaded || spec.vertexShade) {
        lv.ao = 0.6;
        if (A.shaded === 'side' && o.geometry.sun) lv.sun = 0.4;
      }
    }
    const q = { ...lv, ...optsOf(spec.live), ...(rl || {}), ...optsOf(own) };
    if (q.off) return;
    F.count++;
    const lone = !!o.j8new && !o.j8src && !o.castShadow;
    const base = { name: o.name, ...q };
    const blade = !!o.pl?.translucent;
    const onlyFor = (kind) =>
      q.only ?? (kind === 'leaf' ? (blade ? 'green' : 'noPetal') : kind === 'petal' && blade ? 'leaf' : undefined);
    const S = skinOf(o);
    if (it?.at && (spec.at || !S)) {
      auto.push(
        addRegion(r, ball(it.at, it.follow || o), { ...base, kind: q.kind || kindName(A?.shadeKind) || 'body' }),
      );
      return;
    }
    if (S) {
      if (perch && !q.kind && o.geometry.extra) {
        const E = o.geometry.extra;
        for (const [kind, f] of [
          ['petal', (v) => Math.round(E[v * 4 + 2]) === 1],
          ['leaf', (v) => Math.round(E[v * 4 + 2]) !== 1],
        ])
          for (const V of groups(o, S, f, 0.03)) {
            const at = posed(o, S, V);
            if (at) auto.push(addRegion(r, at, { ...base, kind, only: onlyFor(kind), pad: q.pad ?? 0.01 }));
          }
        return;
      }
      const kind = KINDS[q.kind] ? q.kind : kindOf(o, boxOf(o.geometry.position));
      for (const V of groups(o, S, null, kind === 'body' ? 0.02 : 0.25)) {
        const at = posed(o, S, V);
        if (at)
          auto.push(
            addRegion(r, at, { ...base, kind, only: onlyFor(kind), pad: q.pad ?? (kind === 'body' ? 0.015 : 0.03) }),
          );
      }
      return;
    }
    if (o.skin || o.soft || o.instData?.length > 16 * (o.instCount || 1)) {
      if (o.worldBounds && own != null)
        auto.push(
          addRegion(
            r,
            () =>
              o.visible === false ? null : { center: o.worldBounds.center, radius: Math.min(o.worldBounds.radius, 1) },
            { ...base, kind: q.kind || kindOf(o) },
          ),
        );
      return;
    }
    const cnt = o.instCount || 1,
      box = boxOf(o.geometry.position, o.instData, cnt);
    const kind = KINDS[q.kind] ? q.kind : kindOf(o, box);
    const opt = { ...base, kind };
    const on = onlyFor(kind);
    if (on) opt.only = on;
    if (lone && kind !== 'ground' && opt.cast == null) opt.cast = 2.5;
    if ((kind === 'leaf' || kind === 'petal') && opt.pad == null) opt.pad = 0.04;
    const key = JSON.stringify({ ...opt, name: 0 });
    for (const b of pieces(o.geometry.position, box, o.instData, cnt))
      still.push({ box: b, kind, key, o: opt, objs: [o.name], cast: opt.cast });
  };
  const drain = (L) => {
    if (!Array.isArray(L)) return;
    while (L.length) {
      const s = L.shift();
      if (!s) continue;
      try {
        if (s.match != null) {
          rules.push([s.match, optsOf(s.shade ?? s)]);
          if (n >= 0) {
            for (const R of [...auto, ...stillMade]) R.remove();
            auto = [];
            stillMade = [];
            still = [];
            seen = new WeakSet();
            F.count = 0;
            n = -1;
          }
        } else {
          const o = optsOf(s.shade ?? s);
          made.push(addRegion(r, s, /^j8-fig/.test(o.name || '') ? { ...FIG, ...o } : o));
        }
      } catch (e) {
        console.warn('j8 shade: ' + e);
      }
    }
  };
  F.scan = (force) => {
    drain(engine.j8shade);
    drain(r.j8shade);
    if (!force && r.objects.length === n) return;
    n = r.objects.length;
    const before = still.length;
    for (const o of r.objects) {
      try {
        take(o);
      } catch (e) {
        console.warn(`j8 shade: ${o?.name}: ${e}`);
      }
    }
    if (r.lod?.regions && !lodSeen) {
      lodSeen = true;
      try {
        const have = new Set(r.objects.filter((o) => o.dlod).map((o) => o.dlod.A?.name ?? o.name));
        for (const g of r.lod.regions() || []) {
          if (have.has(g.name)) continue;
          const rl = rule({ name: g.name });
          if (!rl && isButterfly(g)) continue;
          F.count++;
          const q = {
            name: g.name,
            kind: kindName(g.kind) || 'mixed',
            ...(untilOf(g) ? { until: untilOf(g) } : {}),
            ...(g.shaded ? { ao: 0.6 } : {}),
            ...optsOf(g.live),
            ...(rl || {}),
          };
          if (q.off) continue;
          if (g.at) made.push(addRegion(r, (t) => g.at(t), q));
          else
            for (const c of g.groups?.length ? g.groups : [[...g.center, g.radius]])
              made.push(addRegion(r, Array.from(c), q));
        }
      } catch (e) {
        console.warn('j8 shade: ' + e);
      }
    }
    if (still.length !== before) {
      for (const R of stillMade) R.remove();
      stillMade = mergeBoxes(still, 48).map((m) => {
        const R = addRegion(r, m.box, { ...m.o, ...(m.cast ? { cast: m.cast } : {}) });
        R.objs = [...new Set(m.objs)];
        return R;
      });
    }
  };
  F.clear = () => {
    for (const R of [...made, ...auto, ...stillMade]) R.remove();
  };
  return F;
}
