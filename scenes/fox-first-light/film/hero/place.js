import { KINDS, kindOf, sizeOf, driftField } from './gen/gen.js';
import { clamp, lerp, sstep, sat, rng, hashStr } from './gen/core.js';

export const LYING = { log: 1, tangle: 1 };

const FOOT = {
  birch: [0.35, 18, 0, 5],
  'birch:elder': [0.35, 17.5, 4, 6],
  veteran: [0.35, 13, 3, 4.5],
  clump: [0.55, 15, 0, 5],
  young: [0.12, 11, 0, 2.5],
  'young:tall': [0.18, 16, 0, 3.5],
  'young:sapling': [0.08, 4, 0, 1],
  snag: [0.3, 5.5, 0, 1.2],
  'snag:short': [0.2, 3, 0, 0.8],
  'snag:stump': [0.25, 1.1, 0, 0.4],
  log: [0.3, 0.6, 3.5, 0.6],
  'log:short': [0.22, 0.5, 2, 0.5],
  'log:prop': [0.25, 1.3, 2.5, 0.6],
  'log:low': [0.08, 0.2, 0.9, 0.4],
  'log:lowr': [0.08, 0.2, 0.9, 0.4],
  tangle: [1.2, 0.7, 0, 1.4],
  'tangle:few': [0.4, 0.8, 1.4, 0.8],
};
const footOf = (it) => FOOT[it.kind + ':' + it.form] || FOOT[it.kind];

const CROWN = { birch: 1, veteran: 0.85, clump: 1, young: 0.5, 'young:tall': 0.7, 'young:sapling': 0.15 };

const SOLID = {
  birch: 45e3,
  'birch:elder': 50e3,
  veteran: 25e3,
  clump: 35e3,
  young: 8e3,
  'young:tall': 14e3,
  'young:sapling': 3e3,
  snag: 6e3,
  'snag:short': 4e3,
  'snag:stump': 4e3,
  log: 25e3,
  'log:short': 12e3,
  'log:prop': 12e3,
  'log:low': 10e3,
  'log:lowr': 10e3,
  tangle: 10e3,
  'tangle:few': 5e3,
};
const crownOf = (it) => CROWN[it.kind + ':' + it.form] ?? CROWN[it.kind] ?? 0;

export function mine(h) {
  if (!h || h.inHeight) return null;
  if (h.owner != null && h.owner !== 'hero') return null;
  if (h.asset && KINDS[h.asset]) return h.asset;
  const size = +h.size || +h.height || +h.length || 0;
  if (h.owner == null && size > 60) return null;
  if (h.kind === 'birch' && !size && !h.note) return 'young';
  return kindOf(h.kind, h.note, size) || (h.owner === 'hero' ? 'young' : null);
}

const pts2 = (a) =>
  (Array.isArray(a) ? a : a?.path || a?.points || [])
    .map((p) => (Array.isArray(p) ? [p[0], p.length === 3 ? p[2] : p[1]] : [p?.x, p?.z]))
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

function paths(F) {
  const out = [pts2(F.layout?.route || F.meta?.route)];
  if (F.layout?.route || F.meta?.route) out.push(pts2(F.route));
  try {
    const t0 = F.cut?.t0 ?? 0,
      t1 = F.cut?.t1 ?? 20,
      P = [];
    for (let t = t0; t <= t1 + 0.01; t += 0.25) {
      const p = F.foxAt?.(t);
      if (!p) break;
      const q = P[P.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[2] - q[1]) > 0.4) P.push([p[0], p[2]]);
    }
    out.push(P);
  } catch {}
  return out.filter((P) => P.length > 1);
}
export function routeOf(F) {
  const segs = [];
  for (const R of paths(F))
    for (let i = 0; i < R.length - 1; i++) segs.push([R[i][0], R[i][1], R[i + 1][0], R[i + 1][1]]);
  if (!segs.length) return (x, z) => F.routeDist(x, z);
  return (x, z) => {
    let b = 1e9;
    for (const s of segs) {
      const dx = s[2] - s[0],
        dz = s[3] - s[1],
        t = sat(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1));
      const d = (x - s[0] - dx * t) ** 2 + (z - s[1] - dz * t) ** 2;
      if (d < b) b = d;
    }
    return Math.sqrt(b);
  };
}
export const CLEAR = 1.5;

export const toWorld = (it, x, z) => [it.x + (x * it.c - z * it.sn) * it.s, it.z + (x * it.sn + z * it.c) * it.s];

function body(it) {
  const [r, h, reach] = footOf(it),
    pts = [];
  if (it.lying && reach)
    for (let k = -3; k <= 3; k++) pts.push([(k / 3) * reach, r, it.form === 'prop' ? h * (0.6 - k / 8) : h]);
  else if (it.kind === 'veteran' || it.form === 'elder') {
    pts.push([0, r, h]);
    for (let k = 1; k <= 2; k++) pts.push([k, r, h]);
  } else pts.push([0, r, h]);
  return pts;
}

function intrudes(it, rd) {
  let bad = 0;
  for (const [px, pr] of body(it)) {
    const [x, z] = toWorld(it, px, 0);
    if (rd(x, z) < pr * it.s + CLEAR) bad++;
  }
  return bad;
}

function formOf(kind, h, size) {
  const k = String(h.kind).toLowerCase(),
    n = (k + ' ' + String(h.note || '')).toLowerCase();
  if (kind === 'clump') return h.stems === 2 || /two-stem|twin|double|two stems|two trunks/.test(n) ? 'twin' : '';
  if (kind === 'veteran') return /lean/.test(k) && !/storm|tipped|fallen over/.test(n) ? 'lean' : '';
  if (kind === 'young')
    return /sapling|whip/.test(k) || (size > 0 && size < 6.5) || (!size && /sapling/.test(n))
      ? 'sapling'
      : size >= 13.5 || (!size && h.kind === 'birch')
        ? 'tall'
        : '';
  if (kind === 'snag')
    return (size > 0 && size < 1.8) || (!size && /stump/.test(k)) ? 'stump' : size > 0 && size < 4.2 ? 'short' : '';
  if (kind === 'log')
    return /lean|prop|tilt|slant|raised|resting|angled|hung|hang/.test(k) ||
      /\b(leaning|propped|tilted|slanting|slanted|angled|hung up|rests on|resting on)\b/.test(n)
      ? 'prop'
      : size > 0 && size < 5.5
        ? 'short'
        : '';
  if (kind === 'tangle') return /branch|bough|stick|twigs/.test(k) && !/tangle|pile|heap|slash/.test(k) ? 'few' : '';
  return '';
}
function setRot(it, rot) {
  it.rot = rot;
  it.c = Math.cos(rot);
  it.sn = Math.sin(rot);
}

function castElder(F, items, opts) {
  if (opts.elder === 0 || opts.elder === false) return;
  const ls = (F.layout?.shots || []).find((s) => s && s.position && s.target);
  let cam = ls,
    shot = ls;
  if (!cam) {
    shot = (F.shots || [])[0];
    cam = shot?.cam;
  }
  const v = cam && view(cam, shot, shot.t0 ?? 0, F);
  if (!v) return;
  let best = null,
    bs = 1e9;
  for (const it of items) {
    if (it.kind !== 'birch' || it.src.fixed) continue;
    if (it.src.form != null && it.src.form !== 'elder') continue;
    const g = F.height ? F.height(it.x, it.z) : 0,
      a = v.at([it.x, g + 3, it.z]);
    if (it.src.form !== 'elder' && (a[2] < 3 || a[2] > 80 || Math.abs(a[0]) > 1.4)) continue;
    const sc = it.src.form === 'elder' ? -1 : a[2];
    if (sc < bs) {
      bs = sc;
      best = it;
      it.ex = a[0];
    }
  }
  if (!best) return;
  best.form = 'elder';
  let dx = best.x - v.p[0],
    dz = best.z - v.p[2];
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const sg = best.ex > 0 ? -1 : 1,
    rx = -dz * sg,
    rz = dx * sg;
  setRot(best, Math.atan2(rz - dz * 0.15, rx - dx * 0.15));
}

export function plan(F, opts = {}) {
  const src = opts.heroes || F.heroes || [];
  const items = [],
    count = {};
  src.forEach((h, i) => {
    const size = +h.size || +h.height || +h.length || 0;
    const kind = mine(h);
    if (!kind || !Number.isFinite(h.x) || !Number.isFinite(h.z)) return;
    const K = KINDS[kind],
      n = (count[kind] = (count[kind] ?? -1) + 1);
    const seed = h.seed ?? (n === 0 ? K.seed : K.seed + 100 * n + (hashStr(kind) % 50));
    const form = h.form ?? formOf(kind, h, size);
    const lim = {
      birch: [0.55, 1.4],
      veteran: [0.6, 1.5],
      clump: [0.4, 1.4],
      young: [0.4, 1.8],
      log: [0.45, 1.6],
      snag: [0.3, 1.8],
      tangle: [0.5, 1.6],
    }[kind];
    let s = size > 0 ? clamp(size / sizeOf(kind, form), lim[0], lim[1]) : 1;
    if (form === 'prop' && size > 0 && size < 2.2) s = clamp(size / 1.3, 0.6, 1.5);
    if (form === 'few' && size > 0 && size < 1.2) s = clamp(size / 0.8, 0.6, 1.4);
    const it = { kind, form, seed, x: h.x, z: h.z, s, src: h, i, lying: !!LYING[kind] };
    setRot(it, Number.isFinite(h.rot) ? h.rot : (hashStr(kind + i) % 628) / 100);
    it.snow = h.snow ?? (/snow-load|laden|heavy snow/i.test(h.note || '') ? 1.8 : 1);
    it.lod = h.lod;
    items.push(it);
  });
  try {
    castElder(F, items, opts);
  } catch (e) {
    console.warn('[herowood] ' + e);
  }
  const rd = opts.rd || routeOf(F);
  if (opts.clear !== false)
    for (const it of items) {
      if (it.src.fixed || it.src.auto) continue;
      let bad = intrudes(it, rd);
      if (!bad) continue;
      if (footOf(it)[2]) {
        const r0 = it.rot;
        let best = r0;
        for (let k = 1; k < 16 && bad; k++) {
          const r = r0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4;
          setRot(it, r);
          const b = intrudes(it, rd);
          if (b < bad) {
            bad = b;
            best = r;
          }
        }
        setRot(it, best);
      }
      for (let k = 0; k < 40 && bad; k++) {
        const e = 0.3,
          gx = rd(it.x + e, it.z) - rd(it.x - e, it.z),
          gz = rd(it.x, it.z + e) - rd(it.x, it.z - e),
          l = Math.hypot(gx, gz) || 1;
        it.x += (gx / l) * 0.25;
        it.z += (gz / l) * 0.25;
        bad = intrudes(it, rd);
      }
    }
  return items;
}

export function vistaOf(F) {
  const v = F.vista || F.layout?.vista;
  if (!v) return null;
  let at = typeof v.at === 'function' ? v.at : null;
  if (!at && v.from && v.dir && v.halfAngle) {
    const fx = v.from[0],
      fz = v.from[v.from.length - 1],
      l = Math.hypot(v.dir[0], v.dir[v.dir.length - 1]) || 1,
      dx = v.dir[0] / l,
      dz = v.dir[v.dir.length - 1] / l,
      w = Math.tan((v.halfAngle * Math.PI) / 180);
    at = (x, z) => {
      const t = (x - fx) * dx + (z - fz) * dz;
      return t > (v.near ?? 0) && t < (v.far ?? 1e4) && Math.abs((x - fx) * dz - (z - fz) * dx) < w * t ? 1 : 0;
    };
  }
  if (!at) return null;
  const ceil = typeof v.ceiling === 'function' ? v.ceiling : () => -1e9;
  return { at, ceil, blocks: (x, y, z) => at(x, z) > 0.5 && y > ceil(x, z) };
}

export function vistaGrid(V, it) {
  if (!V || it.lying) return null;
  const R = (it.form === 'elder' ? 13 : 9) * it.s,
    n = 48,
    cs = (2 * R) / n,
    x0 = it.x - R,
    z0 = it.z - R,
    c = new Float32Array(n * n).fill(1e9);
  let any = false;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * cs,
        z = z0 + (j + 0.5) * cs;
      if (V.at(x, z) > 0.5) {
        const y = V.ceil(x, z);
        c[j * n + i] = Number.isFinite(y) ? y : -1e9;
        any = true;
      }
    }
  return any ? { x0, z0, cs, n, c } : null;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function view(c, shot, t, F) {
  if (!c?.position || !c.target) return null;
  const f = norm(sub(c.target, c.position)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((c.fovY * Math.PI) / 360);
  const v = { c, p: c.position, f, r, u, ty, tx: (ty * 16) / 9, shot, t, fox: F.foxAt?.(t) || c.target };
  v.at = (p) => {
    const d = sub(p, v.p),
      z = dot(d, f);
    return [dot(d, r) / (z * v.tx), dot(d, u) / (z * ty), z];
  };
  return v;
}
export function viewsOf(F, n = 5) {
  const out = [];
  try {
    for (const s of F.shots || []) {
      if (!s.cam) continue;
      for (let i = 0; i < n; i++) {
        const t = lerp(s.t0, s.t1, 0.03 + (0.94 * i) / (n - 1));
        const v = view(s.at ? s.at(t) : s.cam, s, t, F);
        if (v) out.push(v);
      }
    }
  } catch (e) {
    console.warn('[herowood] ' + e);
  }
  return out;
}

function hidden(F, c, x, z) {
  const g = F.height(x, z);
  let o = -1e9;
  for (let i = 4; i < 40; i++) {
    const t = i / 40,
      y = F.height(lerp(c[0], x, t), lerp(c[2], z, t));
    o = Math.max(o, c[1] + (y - c[1]) / t);
  }
  return Math.max(0, o - g);
}

export function fill(F, items, opts = {}) {
  if (opts.fill === 0 || opts.fill === false) return [];
  const V = viewsOf(F, 5);
  const near = (F.shots || []).filter(
    (s) => s.cam && !s.establish && (s.hunt || s.leap || /hunt|stalk|pounce/.test(s.id)) && (s.width ?? 5) < 9,
  );
  if (!near.length) return [];
  const hunt = near.find((s) => s.leap) || near.find((s) => /hunt|pounce/.test(s.id)) || near[0];
  const stalk =
    near.find((s) => s !== hunt && (/stalk|approach/.test(s.id) || (s.beats || []).includes('stalk'))) ||
    near.find((s) => s !== hunt && s.t0 < hunt.t0);
  const rd = opts.rd || routeOf(F),
    R = rng(77),
    out = [];
  const others = (F.heroes || []).filter((h) => !h.inHeight && (+h.size || 0) < 60 && Number.isFinite(h.x));
  const sites = [];
  for (const e of F.layout?.eventSites || []) {
    if (Number.isFinite(e.x) && Number.isFinite(e.z)) sites.push(e);
    if (Array.isArray(e.alt)) sites.push({ x: e.alt[0], z: e.alt[1] });
  }
  const vista = vistaOf(F);
  const clear = (x, z, r, h) => !(F.keepClear ? F.keepClear(x, z, r, h) : F.blocksView(x, z, r, h));
  const all = V.filter((v) => near.some((s) => s.id === v.shot.id));
  const cover = (vs, x, z, h) => {
    const g = F.height(x, z);
    let n = 0;
    for (const v of vs) {
      const a = v.at([x, g + h * 0.5, z]),
        fz = v.at(v.fox)[2];
      if (a[2] > fz + 1.5 && a[2] < fz + 30 && Math.abs(a[0]) < 1.05 && Math.abs(a[1]) < 1) n++;
    }
    return n / vs.length;
  };
  const have = (vs, kinds) =>
    items.filter((it) => kinds.includes(it.kind) && cover(vs, it.x, it.z, footOf(it)[1] * it.s) > 0.3).length;
  const place = (vs, [kind, form, size, wx, wd], n) => {
    const mid = vs[vs.length >> 1],
      fz = mid.at(mid.fox)[2],
      yaw = Math.atan2(mid.r[2], mid.r[0]);
    const [r, h, reach] = FOOT[kind + ':' + form],
      nat = sizeOf(kind, form);
    let best = null,
      bs = kind === 'log' ? -1e9 : -2.5;
    for (let q = 0; q < 300; q++) {
      const d = 2 + R() * 16,
        sx = clamp(wx + R.gauss() * 0.3, -1.4, 1.4),
        zc = fz + d;
      const fw = 2 * zc * mid.tx,
        s = clamp(
          Math.min(size, Math.max(fw * (kind === 'log' ? 0.8 : 0.4), 2.2)) / nat,
          kind === 'log' ? 0.8 : 0.75,
          1.2,
        );
      const dir = norm([mid.f[0] + mid.r[0] * sx * mid.tx, 0, mid.f[2] + mid.r[2] * sx * mid.tx]),
        k = zc / dot(dir, mid.f);
      const x = mid.p[0] + dir[0] * k,
        z = mid.p[2] + dir[2] * k;
      const rot = yaw + (wx > 0 ? 0 : Math.PI) + (R() < 0.5 ? 1 : -1) * R.range(0.2, 0.6);
      const it = { kind, form, x, z, s };
      setRot(it, rot);
      if (intrudes(it, rd) || rd(x, z) < CLEAR + 0.4) continue;
      const g = F.height(x, z),
        L = reach * s;
      const [ax, az] = toWorld(it, -reach, 0),
        [bx, bz] = toWorld(it, reach, 0);
      const drop = Math.abs(F.height(ax, az) - F.height(bx, bz)) / (2 * L);
      if (drop > 0.35 || F.slope(x, z, 1) > 0.5 || F.rock(x, z) > 0.3) continue;
      if (
        others.some((o) => Math.hypot(o.x - x, o.z - z) < L * 0.8 + 1) ||
        sites.some((o) => Math.hypot(o.x - x, o.z - z) < L + 1)
      )
        continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < (L + o.L) * 0.8 + 0.6)) continue;
      if (
        vista &&
        [
          [x, z],
          [ax, az],
          [bx, bz],
        ].some(([a, b]) => vista.blocks(a, g + h * s, b))
      )
        continue;
      let sc = 0,
        seen = 0,
        over = 0;
      const [hx, hz] = toWorld(it, kind === 'log' ? -reach * 0.6 : 0, 0);
      for (const v of vs) {
        const a = v.at([hx, g + h * s * 0.6, hz]),
          half = (L * 0.9) / (a[2] * v.tx);
        if (Math.abs(a[0]) - (kind === 'log' ? 0.05 : half * 0.5) > 1 || Math.abs(a[1]) > 0.95) continue;
        seen++;
        sc -= (Math.abs(a[0] - wx) * 4) / vs.length;
        if (a[0] > -0.5 && a[0] < 0.15) sc -= 1 / vs.length;
      }
      if (seen < vs.length * 0.6) continue;
      for (const v of all) {
        const a = v.at([x, g + 0.2, z]),
          b = v.at([x, g + h * s, z]),
          f = v.at(v.fox),
          half = L / (a[2] * v.tx),
          fw2 = 0.6 / (f[2] * v.tx),
          fh = 0.35 / (f[2] * v.ty);
        if (a[2] > f[2] && Math.abs(a[0] - f[0]) < half + fw2 && a[1] < f[1] + fh && b[1] > f[1] - fh)
          over += v.shot.id === vs[0].shot.id ? 1.5 / vs.length : 1 / vs.length;
      }
      sc += (seen / vs.length) * 2 - over * 4 - Math.abs(d - wd) * 0.12 - drop * 2 + R() * 0.3;
      if (sc < bs) continue;
      const hid = hidden(F, mid.p, x, z);
      if (hid > h * s * 0.4) continue;
      if (
        !body(it).every(([px, pr, ph]) => {
          const [wx2, wz2] = toWorld(it, px, 0);
          return clear(wx2, wz2, pr * s, ph * s);
        })
      )
        continue;
      bs = sc;
      best = {
        kind,
        asset: kind,
        form,
        x,
        z,
        size: s * nat,
        rot,
        auto: true,
        owner: 'hero',
        seed: KINDS[kind].seed + 50 + n * 7,
        L,
      };
    }
    if (best) out.push(best);
  };
  const plan1 = [
    [
      hunt,
      [
        ['log', 'prop', 4.5, 0.7, 9],
        ['tangle', 'few', 2.6, -0.85, 6],
        ['tangle', 'few', 2.8, 0.5, 5],
      ],
    ],
    [
      stalk,
      [
        ['log', 'prop', 5, -0.75, 10],
        ['tangle', 'few', 2.6, 0.75, 5],
        ['tangle', 'few', 2.8, -0.75, 6],
      ],
    ],
  ];
  let n = 0;
  const hv = V.filter((v) => v.shot.id === hunt.id);
  if (hv.length && typeof opts.fill !== 'number' && have(hv, ['log', 'tangle', 'snag']) > 0) return [];
  for (const [shot, list] of plan1) {
    if (!shot) continue;
    const vs = V.filter((v) => v.shot.id === shot.id);
    if (!vs.length) continue;
    let logs = have(vs, ['log', 'snag']),
      twigs = have(vs, ['tangle']);
    for (const o of out)
      if (cover(vs, o.x, o.z, 0.8) > 0.5) {
        if (o.kind === 'log') logs++;
        else twigs++;
      }
    for (const e of list) {
      n++;
      if (e[0] === 'log' ? logs-- > 0 : twigs-- > 0) continue;
      if (out.length < (typeof opts.fill === 'number' ? opts.fill : 5)) place(vs, e, n);
    }
  }
  return plan(F, { ...opts, rd, heroes: out });
}

const lowTop = (t) => lerp(0.17, 0.08, t);

function lowLine(H, it, reach) {
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    n = 0;
  const G = [];
  for (let i = 0; i <= 8; i++) {
    const u = (i / 4 - 1) * reach,
      [x, z] = toWorld(it, u, 0),
      g = H(x, z);
    G.push(g);
    sx += u;
    sy += g;
    sxx += u * u;
    sxy += u * g;
    n++;
  }
  const k = (n * sxy - sx * sy) / (n * sxx - sx * sx),
    b = (sy - k * sx) / n;
  let dev = 0;
  G.forEach((g, i) => (dev = Math.max(dev, Math.abs(g - (b + k * (i / 4 - 1) * reach)))));
  return { k, b, dev };
}
export function huntPiece(F, items, opts = {}) {
  if (opts.hunt === 0 || opts.hunt === false || opts.heroes) return [];
  const shot =
    (F.shots || []).find((s) => s.cam && s.leap) || (F.shots || []).find((s) => s.cam && /hunt|pounce/.test(s.id));
  const LP = F.leap;
  if (!shot || !LP?.from || !LP.to) return [];
  const V = viewsOf({ shots: [shot], foxAt: F.foxAt }, 16);
  if (V.length < 4) return [];
  const A = LP.coil || LP.from,
    B = LP.land || LP.to,
    top = LP.top || 1.1;
  const arc = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8,
      x = lerp(A[0], B[0], t),
      z = lerp(A[2], B[2], t),
      g = F.height(x, z);
    arc.push([x, g, z, g + 0.35 + (top - 0.3) * Math.sin(Math.PI * t)]);
  }
  const S = V.map((v) => {
    const g = F.height(v.fox[0], v.fox[2]),
      f = v.at(v.fox),
      lo = v.at([v.fox[0], g, v.fox[2]]),
      hi = v.at([v.fox[0], Math.max(g + 0.6, v.fox[1] + 0.3), v.fox[2]]);
    const hw = 0.55 / (f[2] * v.tx);
    const cols = arc.map(([x, g0, z, g1]) => {
      const a = v.at([x, g0, z]),
        b = v.at([x, g1 + 0.1, z]);
      return [a[0], 0.4 / (a[2] * v.tx), a[1] - 0.02, b[1]];
    });
    return {
      v,
      t: v.t,
      fz: f[2],
      fox: [f[0] - hw, lo[1] - 0.03, f[0] + hw, hi[1]],
      cols,
      fly: v.t > (LP.launch ?? 0) - 0.2 && v.t < (LP.impact ?? 0) + 0.2,
    };
  });
  for (const it of items) {
    const [, h, reach] = footOf(it),
      g = F.height(it.x, it.z);
    let n = 0;
    for (const s of S)
      if (
        (it.lying ? [-0.7, 0, 0.7] : [0]).some((k) => {
          const [x, z] = toWorld(it, k * reach, 0),
            a = s.v.at([x, g + Math.min(h * it.s, 1.2) * 0.5, z]);
          return a[2] > 1 && Math.abs(a[0]) < 0.85 && Math.abs(a[1]) < 0.95 && a[2] < s.fz + 14;
        })
      )
        n++;
    if (n > S.length * 0.3) return [];
  }
  const rd = opts.rd || routeOf(F);
  const others = (F.heroes || [])
    .filter((h) => !h.inHeight && (+h.size || 0) < 60 && Number.isFinite(h.x))
    .concat(F.occluders || []);
  const sites = [];
  for (const e of F.layout?.eventSites || []) {
    if (Number.isFinite(e.x) && Number.isFinite(e.z)) sites.push(e);
    if (Array.isArray(e.alt)) sites.push({ x: e.alt[0], z: e.alt[1] });
  }
  const OV = viewsOf({ shots: (F.shots || []).filter((s) => s.id !== shot.id), foxAt: F.foxAt }, 5).map((v) => {
    const f = v.at(v.fox),
      g = F.height(v.fox[0], v.fox[2]);
    return {
      v,
      fz: f[2],
      x: f[0],
      hw: 0.7 / (f[2] * v.tx),
      lo: v.at([v.fox[0], g, v.fox[2]])[1],
      hi: v.at([v.fox[0], g + 0.6, v.fox[2]])[1],
    };
  });
  const reach = 0.9,
    nat = 1.8,
    av = F.layout?.arcVista,
    mode = opts.hunt;
  const sun = F.sunDir || F.layout?.sun?.dir || [0.8, 0.1, -0.5],
    sl = Math.hypot(sun[0], sun[2]) || 1;
  const refs = mode === 'edge' ? [S[13]] : [S[12], S[3]];
  const depths = [
    ...(mode === 'back' ? [] : [-2.2, -2.6, -3, -3.4, -3.8, -4.2, -4.7]),
    ...(mode === 'front' || mode === 'edge' ? [] : [2.5, 3.5, 5]),
  ];
  let best = null,
    bs = -1e9;
  for (const ref of refs)
    for (const d0 of depths) {
      const v = ref.v,
        d = d0 * clamp(ref.fz / 14, 0.6, 1.5),
        zc = ref.fz + d;
      if (zc < 3) continue;
      const front = d < 0,
        fl = Math.hypot(v.f[0], v.f[2]) || 1,
        fx = v.f[0] / fl,
        fz = v.f[2] / fl;
      const s0 = clamp((2 * zc * v.tx * (front ? 0.75 : 0.75)) / nat, 0.8, front ? 1.3 : 2);
      for (const side of [1, -1])
        for (const sx of front ? [0.2, 0.35, 0.5, 0.65] : [0.75, 0.6, 0.45, 0.3])
          for (const yaw of front ? [0.15, 0.4, 0.6, -0.3] : [0.3, 0.6]) {
            const s = s0,
              L = reach * s,
              q = side * sx;
            const dir = [v.f[0] + v.r[0] * q * v.tx, v.f[2] + v.r[2] * q * v.tx];
            const bx = v.p[0] + dir[0] * zc,
              bz = v.p[2] + dir[1] * zc;
            const ux = v.r[0] * side * Math.cos(yaw) + fx * Math.sin(yaw),
              uz = v.r[2] * side * Math.cos(yaw) + fz * Math.sin(yaw);
            const it = { x: bx + ux * L, z: bz + uz * L, s };
            setRot(it, Math.atan2(uz, ux));
            const P = [];
            let ok = true;
            for (let i = 0; i <= 8 && ok; i++) {
              const [x, z] = toWorld(it, (i / 4 - 1) * reach, 0);
              if (
                rd(x, z) < (front ? 1.8 : 1.4) ||
                others.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 0.3) + 0.6) ||
                sites.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 1) + 0.5)
              )
                ok = false;
              P.push([x, 0, z, lowTop(i / 8) * s]);
            }
            if (!ok) continue;
            const ln = lowLine(F.height, it, reach);
            if (Math.abs(ln.k) / s > 0.2 || ln.dev > 0.06 * s) continue;
            P.forEach((p, i) => (p[1] = ln.b + ln.k * (i / 4 - 1) * reach));
            let seen = 0,
              bad = 0,
              inArc = 0,
              cover = 0,
              butt = 0,
              under = 0,
              cut = 0;
            for (const w of S) {
              let n = 0;
              const o = w.fox,
                still = w.t < (LP.launch ?? 0) - 0.6 || w.t > (LP.impact ?? 0) + 0.6;
              for (let i = 0; i < 9; i++) {
                const p = P[i],
                  a = w.v.at(p);
                if (Math.abs(a[0]) > 1) continue;
                const b = w.v.at([p[0], p[1] + p[3], p[2]])[1];
                if (b < -0.97 || a[1] > 1) continue;
                const vis = sat((b + 1) / Math.max(1e-3, b - a[1]));
                n += vis * (i < 5 ? 1.2 : 0.6);
                if (i === 1) butt += sat(vis * 2 - 1);
                if (still && i < 5 && a[1] < -0.95) cut += Math.min(1, (-0.95 - a[1]) * 8);
                const inside = a[0] > o[0] && a[0] < o[2];
                if (inside && b > o[1] && a[1] < o[3]) bad += b > o[1] + 0.1 ? 3 : 1;
                if (inside && still && front) under++;
                if ((!front || w.fly) && w.cols.some((c) => Math.abs(a[0] - c[0]) < c[1] && b > c[2] && a[1] < c[3]))
                  inArc++;
              }
              if (n >= 2.5) seen++;
              cover += Math.min(n, 6);
            }
            if (seen < S.length * (front ? 0.25 : 0.2) || bad > (front ? 4 : 8) || inArc > (front ? 6 : 10)) continue;
            let sc =
              Math.min(seen / S.length, 0.6) * 3 +
              (cover / (S.length * 5)) * 2 +
              (butt / S.length) * 2.5 -
              bad * 0.5 -
              inArc * 0.2 -
              ln.dev * 5 -
              (under / S.length) * 0.9 -
              (cut / S.length) * 0.8;
            sc += front ? 1.5 - (yaw < 0 ? 0.3 : 0) - (ref === S[12] ? 0 : 0.3) : -Math.abs(d0 - 3.5) * 0.1;
            const face = -(v.p[0] - it.x) * it.sn + (v.p[2] - it.z) * it.c,
              sg = face >= 0 ? 1 : -1;
            sc += 1.2 * clamp((sg * (-it.sn * sun[0] + it.c * sun[2])) / sl, -0.6, 0.4);
            if (av?.at && !front) sc -= 0.3 * sat(av.at(it.x, it.z));
            if (sc <= bs) continue;
            for (const w of OV)
              if (
                P.some((p) => {
                  const a = w.v.at([p[0], p[1] + p[3], p[2]]);
                  return (
                    a[2] > 0.5 &&
                    a[2] < w.fz + (front ? 0 : 8) &&
                    Math.abs(a[0] - w.x) < w.hw &&
                    a[1] > w.lo - 0.02 &&
                    a[1] < w.hi + 0.05
                  );
                })
              )
                sc -= 1;
            if (sc <= bs || hidden(F, v.p, bx, bz) > 0.08 * s) continue;
            bs = sc;
            best = {
              kind: 'log',
              asset: 'log',
              form: sg > 0 ? 'low' : 'lowr',
              x: it.x,
              z: it.z,
              size: s * nat,
              rot: it.rot,
              auto: true,
              hunt: true,
              owner: 'hero',
              seed: 55,
              why: [d0, side, sx, yaw, +sc.toFixed(2)],
            };
          }
    }
  return best ? plan(F, { ...opts, rd, heroes: [best] }) : [];
}

export function chooseLods(F, items, opts = {}) {
  const V = viewsOf(F, 5),
    q = clamp(opts.quality ?? 1, 0.25, 3);
  for (const it of items) {
    const [r, h, reach, cr] = footOf(it),
      g = F.height(it.x, it.z),
      s = it.s;
    const R = Math.max(h, reach * 2, r * 2) * 0.5 * s;
    const px = F.seenPx(it.x, g + h * 0.5 * s, it.z, R);
    let mpp = px > 0 ? (2 * R) / px / s : 1;
    it.seen = new Set();
    it.close = null;
    let look = null,
      lookM = 1e9;
    if (px > 0 && V.length) {
      mpp = 1;
      const P = [];
      if (it.lying)
        for (const k of [-1, 0, 1]) {
          const [x, z] = toWorld(it, k * reach, 0);
          P.push([x, g + h * s * 0.5, z, cr * s, 1]);
        }
      else
        for (let k = 0; k <= 5; k++) {
          const t = k / 5,
            [x, z] = toWorld(it, reach * 1.3 * t, 0);
          P.push([x, g + h * s * t, z, (t > 0.3 ? cr : Math.max(r, 0.5)) * s, t > 0.3 && crownOf(it) ? 2 : 1]);
        }
      for (const v of V)
        for (const p of P) {
          const [x, y, z] = v.at(p);
          if (z < 0.5) continue;
          if (Math.abs(x) > 1.1 + p[3] / (z * v.tx) || Math.abs(y) > 1.1 + p[3] / (z * v.ty)) continue;
          const edge = Math.max(Math.abs(x), Math.abs(y)) > 1.05 ? 1.6 : 1;
          mpp = Math.min(mpp, ((z * 2 * v.ty) / 1080 / s) * p[4] * edge);
          it.seen.add(v.shot.id);
          if (z * v.ty * p[4] * edge < lookM) {
            lookM = z * v.ty * p[4] * edge;
            look = v;
          }
          const sh = v.shot,
            m = (z * 2 * v.ty) / 1080;
          if (
            p[4] === 1 &&
            !sh.establish &&
            (sh.leap || /hunt|pounce/.test(sh.id) || (sh.hunt && (sh.width ?? 9) < 4)) &&
            m < 0.008 &&
            Math.abs(x) < 1.0 + Math.min(p[3], it.lying ? p[3] : 0.4 * s) / (z * v.tx)
          ) {
            const top = (1 - y) * z * v.ty + (p[1] - g);
            if (!it.close) it.close = { mpp: m, top, fx: 0, fz: 0 };
            it.close.mpp = Math.min(it.close.mpp, m);
            it.close.top = Math.max(it.close.top, top);
            it.close.fx += v.p[0] - it.x;
            it.close.fz += v.p[2] - it.z;
          }
        }
    }
    if (it.src.hunt) {
      const v = V.find((v) => v.shot.leap) || look;
      if (v) {
        mpp = Math.min(mpp, 0.003);
        look = v;
        it.seen.add(v.shot.id);
      }
    }
    it.mpp = mpp;
    if (look) {
      const fx = look.p[0] - it.x,
        fz = look.p[2] - it.z,
        l = Math.hypot(fx, fz) || 1,
        dx = fx / l,
        dz = fz / l;
      it.face = [dx * it.c + dz * it.sn, -dx * it.sn + dz * it.c];
    }
    it.best = it.lod ?? opts.lod ?? (mpp < 0.03 ? 0 : mpp < 0.08 ? 1 : 2);
    it.px = opts.lod != null || it.lod != null ? 0 : clamp(mpp, it.lying ? 0.007 : 0.006, 0.02) / q;
    it.detail = 1;
    it.maxSegs = 0;
    if (it.src.hunt) {
      it.hero = 1;
      it.px = 0.003;
    } else if (
      it.close &&
      it.best === 0 &&
      opts.lod == null &&
      it.lod == null &&
      q >= 0.6 &&
      it.kind !== 'tangle' &&
      it.form !== 'sapling'
    ) {
      const { fx, fz } = it.close,
        l = Math.hypot(fx, fz) || 1,
        dx = fx / l,
        dz = fz / l;
      it.hero = 1;
      it.face = [dx * it.c + dz * it.sn, -dx * it.sn + dz * it.c];
      it.top = clamp(it.close.top / s + 0.6, 1.5, 4);
      it.px = clamp(it.close.mpp / s, 0.0025, 0.006) / q;
    }
  }
  const close = items.filter((it) => it.hero && !it.src.hunt).sort((a, b) => a.px - b.px);
  if (close.length > 4)
    close
      .filter((it) => it.lying)
      .forEach((it, i) => {
        it.px = Math.max(it.px, Math.min(0.008, 0.005 + 0.0012 * i) / q);
      });
  const budget = (opts.twigBudget ?? 12000) * q;
  const load = (it) =>
    (SOLID[it.kind + ':' + it.form] ?? SOLID[it.kind]) * Math.pow(0.01 / Math.max(it.px, 0.004), 1.2);
  const cap = (opts.budget ?? 125000) * q;
  for (const it of items) it.est = it.best === 0 && it.px && !it.hero ? load(it) : 0;
  for (const it of items) {
    if (!it.est) continue;
    let k = 1;
    for (const id of it.seen) {
      let tot = 0;
      for (const o of items) if (o.seen.has(id)) tot += o.est;
      k = Math.max(k, tot / cap);
    }
    it.px = Math.min(0.03, it.px * Math.pow(k, 0.8));
  }
  for (const it of items) {
    const c = crownOf(it);
    if (!c) continue;
    let share = it.seen.size ? 1 : 0.3;
    for (const id of it.seen) {
      let tot = 0;
      for (const o of items) if (o.seen.has(id)) tot += crownOf(o);
      share = Math.min(share, c / tot);
    }
    it.maxSegs = Math.round(clamp(budget * share, 600, 6000 * q * Math.max(c, 0.3)));
    it.maxSprays = Math.round(clamp((opts.sprayBudget ?? 3000) * q * share, 120, 900 * q));
  }
  const V2 = viewsOf(F, 7);
  for (const it of items) {
    it.lods = [0, 1, 2].filter((l) => l >= it.best);
    if (!V2.length || opts.lod != null || it.lod != null || it.best > 1) continue;
    const b = Math.max(it.px || 0.01, it.hero ? 0.007 : 0),
      per = new Map();
    for (const v of V2) {
      const d = Math.max(0.5, Math.hypot(it.x - v.p[0], it.z - v.p[2]) - 3),
        m = (d * 2 * v.ty) / 1080 / it.s / (q * q) / b;
      per.set(v.shot.id, Math.min(per.get(v.shot.id) ?? 1e9, m));
    }
    let hi = it.best;
    for (const m of per.values()) hi = Math.max(hi, m < 1.8 ? 0 : m < 4 ? 1 : 2);
    it.lods = it.lods.filter((l) => l <= Math.min(2, hi + 1));
  }
}

export function keepOut(F) {
  const K = [];
  for (const R of paths(F))
    for (let i = 0; i < R.length - 1; i++)
      K.push(
        R[i][0],
        F.height(R[i][0], R[i][1]) + 0.7,
        R[i][1],
        R[i + 1][0],
        F.height(R[i + 1][0], R[i + 1][1]) + 0.7,
        R[i + 1][1],
        CLEAR + 0.1,
      );
  const L = F.leap;
  if (L?.from && L.to) {
    const top = Math.max(F.meta?.leapTop || 1.5, (L.top || 1) + 0.4),
      g0 = F.height(L.from[0], L.from[2]),
      g1 = F.height(L.to[0], L.to[2]);
    K.push(L.from[0], g0 + top * 0.6, L.from[2], L.to[0], g1 + top * 0.6, L.to[2], 1.6);
  }
  return K;
}

export function seat(it, H) {
  const [r] = footOf(it);
  let y = H(it.x, it.z);
  if (it.form === 'low' || it.form === 'lowr') {
    const ln = lowLine(H, it, 0.9),
      n = 33,
      ext = 2.0,
      h = new Float32Array(n * n),
      raw = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const u = -ext + (2 * ext * i) / (n - 1),
          w = -ext + (2 * ext * j) / (n - 1),
          [x, z] = toWorld(it, u, w);
        h[j * n + i] = ln.k * u;
        raw[j * n + i] = (H(x, z) - ln.b - ln.k * u) / it.s;
      }
    return {
      x: it.x,
      y: ln.b,
      z: it.z,
      s: it.s,
      c: it.c,
      sn: it.sn,
      mode: 'lie',
      G: { n, ext, h },
      raw: { n, ext, h: raw },
      bands: [],
      cell: 0,
      sway: 0,
      foot: 0.6,
      relief: 1,
      rime: 0,
    };
  }
  const ext = it.lying ? (it.kind === 'log' ? 6.5 : 4) : 4,
    n = it.lying ? 33 : 17;
  if (!it.lying) {
    let lo = y,
      sum = 0;
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785,
        [x, z] = toWorld(it, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7),
        v = H(x, z);
      lo = Math.min(lo, v);
      sum += v;
    }
    y = (sum / 8 + lo) / 2 - 0.02;
  }
  const raw = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, z] = toWorld(it, -ext + (2 * ext * i) / (n - 1), -ext + (2 * ext * j) / (n - 1));
      raw[j * n + i] = H(x, z) - y;
    }
  let h = raw;
  if (it.lying) {
    const rad = it.kind === 'log' ? 4 : 1;
    h = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0,
          c = 0;
        for (let b = -rad; b <= rad; b++)
          for (let a = -rad; a <= rad; a++) {
            s += raw[clamp(j + b, 0, n - 1) * n + clamp(i + a, 0, n - 1)];
            c++;
          }
        h[j * n + i] = s / c;
      }
    if (it.kind === 'log' && it.form !== 'prop') {
      const reach = footOf(it)[2],
        mid = (n - 1) / 2,
        at = (i) => h[mid * n + i],
        X = (i) => -ext + (2 * ext * i) / (n - 1);
      let sx = 0,
        sy = 0,
        sxx = 0,
        sxy = 0,
        c = 0;
      for (let i = 0; i < n; i++)
        if (Math.abs(X(i)) <= reach) {
          sx += X(i);
          sy += at(i);
          sxx += X(i) ** 2;
          sxy += X(i) * at(i);
          c++;
        }
      if (c > 1) {
        const k = (c * sxy - sx * sy) / (c * sxx - sx * sx),
          b = (sy - k * sx) / c;
        for (let i = 0; i < n; i++) {
          const d =
            clamp((b + k * clamp(X(i), -reach, reach) - at(i)) * 0.7, -0.12, 0.12) *
            sstep(reach + 1.5, reach, Math.abs(X(i)));
          for (let j = 0; j < n; j++) h[j * n + i] += d * sstep(2.5, 1, Math.abs(X(j)));
        }
      }
    }
  }
  return {
    x: it.x,
    y,
    z: it.z,
    s: it.s,
    c: it.c,
    sn: it.sn,
    mode: it.lying ? 'lie' : 'stand',
    G: { n, ext, h },
    bands: it.lying ? [] : it.kind === 'young' ? [1.5, 3, 6] : [2, 4, 7, 11],
    cell: it.lying || it.kind === 'snag' || it.best > 1 ? 0 : it.kind === 'young' ? 1.5 : 2.5,
    sway: it.lying ? 0 : it.kind === 'snag' ? 0.3 : 1,
    foot: it.kind === 'clump' ? 1 : 0.6,
    relief: it.px > 0.008 ? 0.4 : 1,
    rime: it.snow > 1 ? 0.5 * (it.snow - 1) : 0,
  };
}

export function driftJob(it, wind) {
  if (it.form === 'sapling' || it.form === 'low' || it.form === 'lowr') return null;
  const lw = wind ? [wind[0] * it.c + wind[1] * it.sn, -wind[0] * it.sn + wind[1] * it.c] : null;
  const a = [it.kind, it.seed, it.lying ? 0.1 : 0.08, lw, it.form];
  return { a, key: JSON.stringify(a) };
}
export function shapeGround(g, items, wind, k = 1, rd = null, pre = null) {
  for (const it of items) {
    const ext = (it.lying ? 6.5 : 3) * it.s,
      job = driftJob(it, wind);
    if (!job) {
      it.shaped = true;
      continue;
    }
    if (Math.max(Math.abs(it.x), Math.abs(it.z)) + ext > g.h0) continue;
    const D = pre?.get(job.key) || driftField(...job.a);
    if (!D) continue;
    it.pre = D.info;
    it.shaped = true;
    const R = Math.hypot(Math.max(-D.x0, D.x0 + D.nx * D.cs), Math.max(-D.z0, D.z0 + D.nz * D.cs)) * it.s;
    const N = Math.ceil(4 * R) + 2,
      M = new Float32Array(N * N).fill(1);
    if (rd && rd(it.x, it.z) < R * 1.5 + CLEAR + 1.5)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++)
          M[j * N + i] = sstep(CLEAR, CLEAR + 1.5, rd(it.x - R + i * 0.5, it.z - R + j * 0.5));
    const A = D.H,
      nx = D.nx,
      inv = 1 / (it.s * D.cs);
    g.each(it.x, it.z, R, (x, z, o) => {
      const dx = x - it.x,
        dz = z - it.z;
      const fx = (dx * it.c + dz * it.sn) * inv - D.x0 / D.cs,
        fz = (-dx * it.sn + dz * it.c) * inv - D.z0 / D.cs;
      if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= D.nz - 1) return;
      const i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        q = j * nx + i;
      const val = (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + nx] * (1 - u) + A[q + nx + 1] * u) * v;
      if (val === 0) return;
      const mx = (dx + R) * 2,
        mz = (dz + R) * 2,
        a = clamp(mx | 0, 0, N - 2),
        b = clamp(mz | 0, 0, N - 2),
        m = b * N + a,
        s = mx - a,
        t = mz - b;
      g.A[o] +=
        val * it.s * k * ((M[m] * (1 - s) + M[m + 1] * s) * (1 - t) + (M[m + N] * (1 - s) + M[m + N + 1] * s) * t);
    });
  }
}
