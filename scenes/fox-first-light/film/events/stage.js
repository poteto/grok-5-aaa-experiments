import { add, sub, mul, ma, dot, len, nrm, cross, cl, flat } from './util.js';
import { bowShape } from './grow.js';
import { laterViews, crossing, scenery, backdrop } from './sight.js';
import { allViews, overlap, blocks, shotIndex } from './clear.js';

function view(c) {
  const f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((c.fovY * Math.PI) / 360);
  return { p: c.position, f, r, u, ty, tx: (ty * 16) / 9 };
}
const proj = (v, p) => {
  const d = sub(p, v.p),
    z = dot(d, v.f);
  return z < 0.1 ? null : [dot(d, v.r) / (z * v.tx), dot(d, v.u) / (z * v.ty), z];
};
const siteOf = (F, cfg, id) =>
  (Array.isArray(F.layout?.eventSites) ? F.layout.eventSites : []).find(
    (s) => s && (s.id === (cfg.id || id) || s.kind === cfg.kind),
  ) || {};

const freeSite = (s) =>
  !s.tip ? s : Array.isArray(s.alt) ? { ...s, x: s.alt[0], z: s.alt[1] } : { ...s, x: undefined, z: undefined };
const shotAt = (all, t) => all.find((q) => t >= q.t0 && t < q.t1);
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function pathDist(F, t0 = F.cut.t0, t1 = F.cut.t1, useRoute = true) {
  const P = [];
  for (let t = t0; t <= t1; t += 0.2) P.push(F.foxAt(t));
  const R =
    useRoute && Array.isArray(F.layout?.route)
      ? F.layout.route.filter((p) => p && isFinite(p[0]) && isFinite(p[1]))
      : [];
  return (x, z) => {
    let d = 1e9;
    for (const p of P) d = Math.min(d, Math.hypot(p[0] - x, p[2] - z));
    for (let i = 0; i < R.length - 1; i++) {
      const a = R[i],
        b = R[i + 1],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        u = cl(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      d = Math.min(d, Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u));
    }
    return d;
  };
}

function leapViews(F, all, ts) {
  const out = [];
  for (const q of ts) {
    const s = shotAt(all, q);
    if (!s || s.establish) continue;
    const v = view(s.at(q));
    out.push({ v, a: proj(v, F.foxAt(q)), s });
  }
  return out;
}

const TREE = { h: 1.85, w: 2.1, off: 1.35 };

export function stageShed(F, cfg) {
  const LP = F.leap,
    site = freeSite(siteOf(F, cfg, 'shed')),
    all = F.shots;
  const room = (q) => Math.min(q.t1, LP.gather) - q.t0;
  const shots = all.filter((s) => !s.establish && (s.hunt || s.sees));
  const want = cfg.shot || site.shot;
  let s = want ? all.find((q) => q.id === want) : null;
  if (s && !cfg.shot && room(s) < 1.8) s = null;
  if (!s && cfg.t != null) s = shotAt(all, cfg.t);
  if (!s) {
    const before = shots.filter((q) => q.t1 <= LP.gather + 0.5 && room(q) > 1.8);
    const wide = all.filter(
      (q) => q.establish && q.sees !== false && q.t1 <= LP.gather + 0.5 && room(q) > 2.4 && (q.width || 20) < 20,
    );
    const listen = shots.filter((q) => q.t0 < LP.gather && room(q) > 1.5);
    s =
      before.sort((a, b) => room(b) - room(a))[0] ||
      wide[wide.length - 1] ||
      listen[0] ||
      shots.find((q) => q.t0 >= LP.impact + 1) ||
      shots[0] ||
      all[0];
  }
  const pre = s.t0 < LP.gather,
    end = pre ? Math.min(s.t1, LP.gather) : s.t1,
    span = Math.max(0.5, end - s.t0);
  const chk = LP.check ?? F.moments?.check,
    late = pre && span > 3.6 && isFinite(chk) ? cl(chk - s.t0 + 0.2, 0.9, span - 2.6) : 0.9;
  const t = cfg.t ?? s.t0 + cl(span - 2.3, Math.min(0.3, span * 0.15), late);
  const avail = Math.max(0.8, end - t),
    fit = {};
  if (avail < 3.2) {
    const k = cl(2.8 / avail, 1, 1.8);
    fit.crack = 2.6 * k;
    fit.pace = k;
    fit.life = cl(avail * 0.75, 1.2, 2.4);
    fit.pre = cl(t - s.t0 + 0.15, 0.35, 0.8);
    fit.dur = cl(avail + 1.0, 3, 5);
  }
  if (pre && t < LP.gather) fit.dur = Math.max(1.5, Math.min(fit.dur ?? cfg.dur ?? 5, LP.gather - t));
  const tm = Math.min(s.t1 - 0.05, t + Math.min(1.0, avail * 0.5)),
    cam = s.at(tm),
    v = view(cam);
  const fox = F.foxAt(tm),
    fp = proj(v, fox);
  const seen = fp && Math.abs(fp[0]) < 1 && Math.abs(fp[1]) < 1;
  const fh = flat(v.f),
    rh = flat(v.r);
  const depth = seen ? fp[2] : Math.max(6, len(sub(cam.target, cam.position)));
  const others = all.filter((q) => q !== s && !q.establish && (q.hunt || q.sees));
  const f2 = proj(v, F.foxAt(Math.min(s.t1, tm + 1))),
    f1 = proj(v, F.foxAt(s.t0 + 0.1));
  const ahead =
    f1 && f2 && Math.abs(f2[0] - f1[0]) > 0.02 ? Math.sign(f2[0] - f1[0]) : Math.sign(dot(LP.dir || [1, 0, 0], rh));
  const pd = pathDist(F);
  const views = [t, tm, Math.min(s.t1, t + avail) - 0.05].map((q) => view(s.at(q)));
  const leapV = leapViews(F, all, [
    LP.gather,
    LP.launch,
    LP.apex,
    LP.impact,
    LP.impact + 0.8,
    LP.clear ?? LP.impact + 1.2,
    LP.leave - 0.5,
  ]).filter((l) => l.s !== s);
  const cands = [];
  for (const bk of cfg.near ? [0.03, 0.06, 0.1, 0.15, 0.25] : [0.08, 0.14, 0.2, 0.3, 0.45, 0.7])
    for (const sx of [0.5, -0.5, 0.58, -0.58, 0.66, -0.66, 0.42, -0.42]) {
      const z = depth + Math.max(cfg.near ? 0.5 : 0.8, bk * depth);
      cands.push({ c: ma(ma(v.p, fh, z), rh, sx * z * v.tx), bonus: 0 });
    }
  if (isFinite(site.x) && isFinite(site.z))
    for (const [ox, oz] of [
      [0, 0],
      [0.5, 0],
      [-0.5, 0],
      [0, 0.5],
      [0, -0.5],
      [0, -1.2],
      [0.8, -1],
    ])
      cands.push({ c: [site.x + ox, 0, site.z + oz], bonus: (ox || oz ? 2.6 : 3) * (cfg.near ? 0.6 : 1) });
  let best = null;
  for (const { c, bonus } of cands)
    for (const ln of cfg.dir ? [0] : [-1, 1])
      for (const zk of cfg.scale != null ? [1] : [1, 0.85]) {
        const g = F.height(c[0], c[2]),
          cp = proj(v, [c[0], g, c[2]]);
        if (!cp || Math.abs(cp[0]) > 1.1) continue;
        const sx = cp[0],
          z = cp[2],
          halfW = z * v.tx,
          frameH = 2 * z * v.ty;
        const sc = cfg.scale ?? cl(((Math.max(cfg.fill ?? 0.52, 0.3) * frameH) / TREE.h) * zk, 0.55, 1.5);
        const H = TREE.h * sc,
          Wd = TREE.w * sc;
        const dir = cfg.dir ? flat(cfg.dir) : flat(add(mul(rh, ln * (Math.sign(sx) || 1)), mul(fh, -0.15)));
        const root = ma(c, dir, -TREE.off * sc);
        const top = proj(v, [c[0], g + H, c[2]]);
        if (!top) continue;
        let merit = bonus - (ln > 0 ? 0.4 : 0) - (1 - zk) * 4;
        merit += (3 * Math.max(0, Math.min(1, top[1]) - Math.max(-1, cp[1]))) / Math.max(1e-3, top[1] - cp[1]);
        if (cp[1] < -1) merit -= 1;
        merit -= Math.max(0, (z - depth) / depth) * (cfg.near ? 14 : 5);
        if (cfg.near) {
          let hid = 0,
            near_ = 0;
          for (let k = 1; k <= 8; k++) {
            const f = (k * 0.6) / z,
              x = c[0] + (v.p[0] - c[0]) * f,
              zz = c[2] + (v.p[2] - c[2]) * f;
            hid = Math.max(hid, F.height(x, zz) - (g + (v.p[1] - g) * f));
          }
          merit -= 10 * cl(hid / 0.3, 0, 1.5);
        }
        if (z < depth + 0.3) merit -= 4;
        if (seen) {
          const gap = Math.abs(sx - fp[0]) * halfW - Wd * 0.5;
          merit += cl(gap, -1.5, 0.8) * 2;
        }
        merit -= Math.abs(Math.abs(sx) - (cfg.near ? 0.45 : 0.55)) * (cfg.near ? 6 : 2);
        for (const w of views) {
          const q = proj(w, [c[0], g + H * 0.5, c[2]]);
          merit -= q ? Math.max(0, Math.abs(q[0]) + (Wd * 0.5) / (q[2] * w.tx) - 0.98) * 4 : 5;
        }
        if (seen && ahead) merit += Math.sign(sx - fp[0]) === ahead ? 1.0 : 0;
        for (const k of [0, 1.3, 2.3]) {
          const q = ma(root, dir, k * sc),
            d = pd(q[0], q[2]);
          if (d < 1.0) merit -= 4;
          else if (d < 1.5) merit -= (1.5 - d) * 3;
          if (F.blocksView(q[0], q[2], 0.2 * sc, H * 0.8, { pad: 0, route: false })) merit -= 2.5;
          if (F.blocksSun(q[0], q[2], 0.2 * sc, H * 0.8, 0.1)) merit -= 0.6;
          merit -= (F.rock?.(q[0], q[2]) || 0) * 3;
        }
        merit -= Math.min(3, (F.slope?.(c[0], c[2]) || 0) * 4);
        merit += 1.5 * (F.sunVisible?.(c[0], g + H * 0.6, c[2]) ?? 1);
        for (const { v: w, a } of leapV) {
          const q = proj(w, [c[0], g + H * 0.5, c[2]]);
          if (!q || !a) continue;
          const hw = (Wd * 0.5) / (q[2] * w.tx),
            inside = cl((1 + hw - Math.abs(q[0])) / (2 * hw), 0, 1);
          if (inside > 0) merit -= 1.2 * inside + 1.0 * cl(1 - (Math.abs(q[0] - a[0]) - hw) / 0.6, 0, 1);
        }
        for (const o of others) {
          if (o.t0 <= LP.impact && o.t1 > LP.impact) continue;
          const ov = view(o.cam),
            q = proj(ov, [c[0], g + H * 0.5, c[2]]);
          if (q && Math.abs(q[0]) < 1.1 && Math.abs(q[1]) < 1.2)
            merit -= 0.4 * Math.min(2, Wd / (q[2] * ov.tx)) * (1.2 - Math.abs(q[0]));
        }
        for (const o of F.trees || [])
          if (Math.hypot(o.x - c[0], o.z - c[2]) < 0.8 + (o.r || 0.1) + Wd * 0.3) merit -= 1.5;
        for (const h of F.heroes || [])
          if (!h.inHeight && Math.hypot(h.x - c[0], h.z - c[2]) < Math.min(4, (h.size || 2) * 0.3) + 0.8) merit -= 2;
        if (!best || merit > best.merit)
          best = { merit, pos: [root[0], F.height(root[0], root[2]), root[2]], dir, scale: sc, sx, site: !!bonus };
      }
  if (!best) return null;
  const away = Math.sign(best.sx - (seen ? fp[0] : 0)) || 1;
  const windDir = cfg.windDir || flat(add(mul(rh, away), mul(fh, 0.25)));
  return {
    ...fit,
    ...cfg,
    t,
    pos: best.pos,
    dir: best.dir,
    scale: best.scale,
    windDir,
    staged: { shot: s.id, merit: +best.merit.toFixed(2), site: best.site, scale: +best.scale.toFixed(2) },
  };
}

function brushSize(frameH) {
  const k = cl(frameH / 2.2, 1, 2.6),
    u = (k - 1) / 1.6;
  return {
    height: 0.6 + 0.12 * u,
    whip: 1.0 + 0.3 * u,
    spread: 0.3 + 0.04 * u,
    stems: Math.round(13 + 1 * u),
    blades: Math.round(16 + 4 * u),
    thick: 1 + 0.45 * u,
    load: 1 + 0.2 * u,
    lumpK: 0.75 + 0.2 * u,
    grain: 0.0035 + 0.002 * u,
    grainMax: 0.009 + 0.003 * u,
    airScale: 0.5 + 0.3 * u,
    budget: Math.round(200 + 60 * u),
    veil: 0.03,
  };
}

export function stageBrush(F, cfg, avoid = []) {
  const LP = F.leap,
    t1 = F.cut.t1,
    site = siteOf(F, cfg, 'brush'),
    want = cfg.shot || site.shot,
    all = F.shots;
  let t = cfg.t,
    seen = 0,
    unseen = null,
    pick = null;
  const mine = cfg.cross === true ? [] : allViews(F);
  const pass = (q, s) => {
    const si = shotIndex(all, q),
      sp = Math.max(speed(q + 0.3), 0.5),
      tc = Math.min(F.cut.t1 + 0.5, q + 0.65 / sp);
    const at = F.foxAt(tc),
      d = flat(sub(F.foxAt(tc + 0.15), F.foxAt(tc - 0.15))),
      g = F.height(at[0], at[2]);
    const v = view(s.at(Math.min(s.t1 - 0.05, q + 0.5))),
      p = proj(v, at),
      Z = { ...brushSize(p ? 2 * p[2] * v.ty : 2), ...cfg },
      ext = Math.max(0, (cfg.reach ?? 0.16) - 0.16);
    const V = mine.filter((w) => w.si === si && Math.abs(w.t - q) < 3);
    let best = null;
    for (const sd of cfg.side ? [cfg.side] : [1, -1]) {
      const o = [-d[2] * sd, 0, d[0] * sd],
        pts = [];
      for (const [u, w, y] of [
        [-0.5, 0.3, 0.3],
        [0, 0.35, 0.45],
        [0.5, 0.35, 0.3],
        [0, 0.5, 0.6],
        [0.1, 0.35, 0.9],
        [0.1, 0.5, 1.2],
        [-0.2, 0.6, 1.0],
      ]) {
        const c = ma(ma(at, d, u * Z.spread), o, w + ext);
        pts.push([c[0], g + y * (y > 0.7 ? Z.whip / 1.3 : Z.height / 0.7), c[2]]);
      }
      const x = overlap(V, pts, 0.03, 2).get(si) || { front: 0, back: 0 };
      const away = dot(o, flat(sub(at, v.p)));
      const cost = 6 * x.front + 1.5 * x.back - 1.5 * away;
      if (!best || cost < best.cost) best = { cost, side: sd, front: x.front, back: x.back, obl: 1 - Math.abs(away) };
    }
    return best;
  };
  const speed = (q) => hd(F.foxAt(q + 0.2), F.foxAt(q - 0.2)) / 0.4;
  const sizeAt = (q) => {
    const v = view(F.cameraAt(Math.min(t1 - 0.05, q + 0.5))),
      p = proj(v, F.foxAt(q));
    return brushSize(p ? 2 * p[2] * v.ty : 2);
  };
  if (t == null) {
    let best = null;
    const only = want && all.find((q) => q.id === want && q.t1 > LP.leave + 1.5);
    const earlier = pathDist(F, F.cut.t0, LP.leave, false);
    const every = cfg.cross === true ? [] : allViews(F).filter((_, i) => i % 2 === 0),
      hide = cfg.unseen !== false;
    const seenV = [],
      shedV = [],
      shedS = avoid.length && isFinite(avoid[0][3]) ? shotAt(all, avoid[0][3]) : null;
    if (shedS) for (const k of [0, 0.6, 1.2]) shedV.push(view(shedS.at(Math.min(shedS.t1 - 0.05, avoid[0][3] + k))));
    for (const o of all)
      if (!o.establish && o.t0 < LP.leave)
        for (let q = o.t0 + 0.1; q < Math.min(o.t1, LP.leave); q += 0.4) {
          const v = view(o.at(q));
          seenV.push({
            v,
            s: o,
            a: proj(v, F.foxAt(q)),
            w: q > LP.gather - 0.5 && q < LP.impact + 1.2 ? 12 : o.t1 > LP.gather - 0.5 ? 10 : 0.6,
          });
        }
    for (let q = LP.leave + 0.4; q < t1 - 1.0; q += 0.05) {
      const s = shotAt(all, q);
      if (!s || s.establish || (only && s !== only)) continue;
      const sp = speed(q + 0.3);
      if (sp < 0.5) continue;
      const room = Math.min(s.t1, t1) - q;
      if (room < 1.0) continue;
      if (room < 1.3 && s.t1 - s.t0 > 2.5) continue;
      const at = F.foxAt(q + 0.65 / Math.max(sp, 0.5)),
        g = F.height(at[0], at[2]);
      const v = view(s.at(Math.min(s.t1 - 0.05, q + 0.8))),
        p = proj(v, at);
      if (!p || Math.abs(p[0]) > 0.85 || Math.abs(p[1]) > 0.95) continue;
      const Z = { ...brushSize(2 * p[2] * v.ty), ...cfg },
        hw = Z.spread + 0.1;
      let merit =
        Math.min(sp, 1.6) * 1.2 +
        Math.min(room, 1.8) * 3 +
        Math.min(room, 2.4) * 0.6 -
        Math.abs(p[0]) * 1.5 -
        Math.max(0, q - Math.max(LP.leave, s.t0) - 0.8) * 0.8 +
        (q - s.t0 > 0.4 ? 0.5 : 0);
      merit -= p[2] * v.ty * 0.3;
      merit += Math.abs(dot(flat(sub(F.foxAt(q + 0.5), F.foxAt(q))), flat(v.r))) * 2;
      merit -= 4 * cl((1.3 - earlier(at[0], at[2])) / 0.8, 0, 1);
      let worst = 0;
      for (const e of seenV) {
        const w = proj(e.v, [at[0], g + Z.whip * 0.5, at[2]]);
        if (!w) continue;
        const r = hw / (w[2] * e.v.tx),
          inside = cl((1 + r - Math.abs(w[0])) / (2 * r), 0, 1);
        if (inside <= 0) continue;
        const big = cl((Z.whip / (2 * w[2] * e.v.ty) - 0.15) * 2, 0.15, 1);
        const near = e.a ? cl(1.4 - Math.abs(w[0] - e.a[0]) * 1.0, 0.6, 1.4) : 0.7;
        worst = Math.max(worst, inside * big * near * e.w);
      }
      merit -= worst;
      for (const e of seenV) {
        if (e.w < 10) continue;
        const w = proj(e.v, [at[0], g + 0.5, at[2]]);
        if (w && Math.abs(w[0]) < 1 + hw / (w[2] * e.v.tx) && Math.abs(w[1]) < 1.3) {
          merit -= 20;
          break;
        }
      }
      if (isFinite(site.x) && isFinite(site.z)) merit -= Math.hypot(at[0] - site.x, at[2] - site.z) * 2;
      let hid = 0,
        near_ = 0;
      for (const o of avoid) {
        merit -= 5 * cl((1.2 - hd(at, o)) / 0.6, 0, 1);
        const e = proj(v, [o[0], g + 0.4, o[2]]);
        if (e) merit -= 4 * cl((2.4 - Math.abs(e[0] - p[0]) * p[2] * v.tx) / 1.4, 0, 1);
        for (const sv of shedV) {
          const a = proj(sv, [o[0], g + 0.5, o[2]]),
            b = proj(sv, [at[0], g + 0.5, at[2]]);
          if (!a || !b) continue;
          hid = Math.max(hid, cl((1.5 - Math.abs(a[0] - b[0]) * a[2] * sv.tx) / 1.2, 0, 1));
        }
      }
      merit -= (cfg.unseen !== false && shedS && s.t0 > shedS.t0 ? 3 : 8) * hid;
      for (const e of seenV) {
        if (!e.a || !shedV.length || e.s !== shedS) continue;
        const w = proj(e.v, [at[0], g + 0.4, at[2]]);
        if (w) near_ = Math.max(near_, cl((1.0 - Math.abs(w[0] - e.a[0]) * w[2] * e.v.tx) / 0.8, 0, 1));
      }
      merit -= (cfg.unseen !== false && shedS && s.t0 > shedS.t0 ? 0.5 : 2) * near_;
      if (best && merit < best.merit) continue;
      if (every.length) {
        const si = shotIndex(all, q),
          d = flat(sub(F.foxAt(q + 0.5), F.foxAt(q))),
          pts = [];
        for (const u of [-0.6, 0, 0.6])
          for (const y of [0.25, 0.6])
            pts.push([at[0] + d[0] * u * Z.spread, g + y * Z.height, at[2] + d[2] * u * Z.spread]);
        pts.push([at[0], g + Math.min(Z.whip, 1.2) * 0.8, at[2]]);
        for (const [i, o] of overlap(
          every.filter((e) => e.si !== si),
          pts,
          0.05,
        )) {
          o.front *= 2;
          o.back *= 2;
          if (blocks(o, i, si, LP))
            merit -= (hide ? (Math.abs(i - si) === 1 ? 2.5 : 1.2) : 8) + (hide ? 0.8 : 5) * Math.min(o.front, 2);
          merit -= 0.5 * Math.min(o.back, 2);
        }
      }
      if (best && merit < best.merit) continue;
      let ps = null;
      if (mine.length) {
        ps = pass(q, s);
        merit -= 5 * Math.min(ps.front, 1.5) + 2.5 * Math.min(ps.back, 2);
      }
      if (!best || merit > best.merit) best = { q, merit, seen: Math.max(hid, near_), hid, ps };
    }
    if (!best) return null;
    t = best.q;
    seen = best.seen;
    pick = best.ps;
    const own = shotAt(all, t);
    if (best.seen > 0.15 && shedS && own && own !== shedS && own.t0 > shedS.t0 && cfg.unseen !== false)
      unseen = [shedS.t0, own.t0];
  }
  const a = F.foxAt(t - 0.1),
    b = F.foxAt(t + 0.5),
    dir = flat(sub(b, a)),
    right = [-dir[2], 0, dir[0]];
  const s = shotAt(all, t),
    tEnd = Math.min(s ? s.t1 : t1, t1) - 0.05;
  const cam = F.cameraAt(Math.min(tEnd, t + 0.5));
  let lean = 0;
  for (const k of [0, 0.5, 1.0, 1.5]) {
    const q = Math.min(tEnd, t + k),
      p = F.foxAt(q),
      d = flat(sub(F.foxAt(q + 0.3), F.foxAt(q - 0.1)));
    lean += dot([-d[2], 0, d[0]], flat(sub(F.cameraAt(q).position, p)));
  }
  if (Math.abs(lean) < 1e-3) lean = dot(right, sub(cam.position, a));
  const grow = cfg.scale != null ? {} : sizeAt(t);
  if (!pick && s && mine.length) pick = pass(t, s);
  if (pick && grow.whip) {
    const ob = cl((pick.obl - 0.1) / 0.4, 0, 1);
    grow.stand = Math.max(0.02, 0.06 + 0.1 * ob - Math.max(0, (cfg.reach ?? 0.16) - 0.16) * 0.5);
    grow.spread *= 1 - 0.3 * ob;
    grow.whip = Math.min(grow.whip, 1.3 - 0.2 * ob);
  }
  if (unseen && grow.whip) {
    grow.whip = Math.min(grow.whip, 1.4);
    grow.sparse = true;
  } else if (seen > 0.15 && grow.whip) {
    grow.whip = Math.min(grow.whip, 1.15);
    grow.sparse = true;
  }
  const dur = s && cfg.dur == null ? { dur: cl(Math.min(s.t1, t1) - t + 0.2, 1.8, 3.2) } : {};
  return {
    ...grow,
    ...dur,
    ...cfg,
    ...(unseen ? { unseen } : {}),
    t,
    side: cfg.side ?? (pick ? pick.side : lean > 0 ? -1 : 1),
    view: cfg.view ?? flat(sub(a, cam.position)),
    staged: {
      shot: s?.id,
      ...(pick ? { front: +pick.front.toFixed(1), behind: +pick.back.toFixed(1) } : {}),
      ...(unseen ? { unseen: unseen.map((v) => +v.toFixed(2)) } : {}),
    },
  };
}

const BASE = 0.5,
  GRIP = 0.12,
  SHAPES = new Map();
const shapeOf = (reach, lean) => {
  const k = reach + '/' + lean;
  let b = SHAPES.get(k);
  if (!b) SHAPES.set(k, (b = bowShape(reach, 0.3, 14, { lean, base: BASE })));
  return b;
};

export function stageArch(F, cfg, W) {
  const LP = F.leap,
    site = siteOf(F, cfg, 'shed'),
    all = F.shots;
  const speed = (q) => hd(F.foxAt(q + 0.1), F.foxAt(q - 0.1)) / 0.2;
  const want = cfg.shot || site.shot;
  const room = (q) => Math.min(q.t1, LP.gather) - q.t0;
  const pre = all.filter((q) => room(q) > 1.6);
  let cands = pre.filter((q) => !q.establish && (q.hunt || q.sees));
  const named = want && pre.find((q) => q.id === want);
  if (named) cands = [named, ...(cfg.shot ? [] : cands.filter((q) => q !== named))];
  if (!cands.some((q) => q.t1 <= LP.gather + 0.5))
    cands = [...pre.filter((q) => q.establish && q.sees !== false && (q.width || 20) < 20), ...cands];
  const later = pathDist(F, LP.gather, F.cut.t1, false);
  const leapV = leapViews(F, all, [LP.gather - 1.5, LP.gather, LP.launch, LP.apex, LP.impact]);
  const sizeFor = (v, z) => cfg.scale ?? cl((((cfg.px ?? 360) / 1920) * 2 * z * v.tx) / 1.25, 0.6, 1.5);
  const clump = cfg.plant !== 'arch' && !cfg.reach && !cfg.spring;
  const after = cfg.cross === true || clump ? [] : laterViews(F, isFinite(LP.leave) ? LP.leave : LP.impact + 2, 0.1);
  const huntV = leapViews(F, all, [LP.gather - 1.8, LP.gather - 0.8, LP.gather, LP.launch, LP.impact, LP.impact + 1.5]);
  let things = null;
  const thingsAt = (c) => (things ||= scenery(F, W, c));
  const approach = clump ? pathDist(F, Math.max(0, F.cut.t0 - 0.5), LP.gather, false) : null;
  const every = clump && cfg.cross !== true ? allViews(F) : [];
  const reframes = !!(F.edit && Array.isArray(F.edit.shots) && F.edit.shots.some((q) => q && 'shed' in q));
  if (cfg.cause !== 'gust') {
    let best = null;
    for (const s of cands) {
      const end = Math.min(s.t1, LP.gather);
      const cue = F.edit?.shedAt,
        t0 = cfg.t ?? s.t0 + (cfg.lead ?? (clump ? 0.45 : 0.5)),
        t1 = cfg.t ?? Math.min(end - 1.4, s.establish ? end - 1.8 : s.t0 + 3);
      let busy = null;
      const times = [];
      for (let q = t0; q <= t1 + 1e-6; q += 0.05) {
        const sp = speed(q);
        if (sp < 0.8 && cfg.t == null) continue;
        const c = F.foxAt(q),
          tr = flat(sub(F.foxAt(q + 0.15), F.foxAt(q - 0.15)));
        const cam = s.at(q),
          v = view(cam),
          p = proj(v, c);
        if (!p) continue;
        let clear = 9;
        for (let k = 0.5; k <= 1.6; k += 0.2)
          clear = Math.min(clear, dot(sub(F.foxAt(Math.min(q + k, F.cut.t1)), c), tr));
        if (clear < 0.45 && cfg.t == null) continue;
        times.push({ q, sp, c, tr, cam, v, p, clear });
      }
      if (!times.length) continue;
      busy = backdrop(F, s.at(Math.min(end - 0.05, times[0].q + 0.5)), thingsAt(times[0].c), {
        clearR: !clump && (W?.cover?.clear || W?.cover?.gen?.clear) ? 1 : 0,
      });
      const c0 = times[0].c,
        solid = clump
          ? thingsAt(c0)
              .filter(
                (t) =>
                  t.kind !== 'crown' && Math.hypot(t.x - c0[0], t.z - c0[2]) < 8 && (t.kind !== 'cover' || t.k > 0.5),
              )
              .map((t) => (t.kind === 'tree' ? { ...t, r: Math.min(t.r, 0.4) } : t))
          : [];
      const fore = clump
        ? thingsAt(c0).filter(
            (t) => (t.kind === 'tree' || t.kind === 'solid') && t.h > 0.4 && Math.hypot(t.x - c0[0], t.z - c0[2]) < 25,
          )
        : [];
      const hidden = (cam, p, g, h) => {
        const dx = p[0] - cam[0],
          dz = p[2] - cam[2],
          L2 = dx * dx + dz * dz || 1;
        let m = 0;
        for (const t of fore) {
          const u = ((t.x - cam[0]) * dx + (t.z - cam[2]) * dz) / L2;
          if (u <= 0.05 || u > 0.97) continue;
          const d = Math.hypot(t.x - cam[0] - dx * u, t.z - cam[2] - dz * u) - Math.min(t.r, 0.5);
          if (d < 0.35 && t.y + t.h > cam[1] + (g + h * 0.5 - cam[1]) * u) m = Math.max(m, cl(1 - d / 0.35, 0, 1));
        }
        return m;
      };
      if (clump && times.length > 8) {
        const keep = times.filter((T, i) => i < 4 || i % 3 === 0).slice(0, 12);
        times.length = 0;
        times.push(...keep);
      }
      const sieve = (T, o) => {
        const { q, sp, c, tr, cam, clear } = T,
          { dir, away, far, sc, root, mid, span, rest, hRest, K } = o;
        const g = F.height(mid[0], mid[2]);
        const tipS = Array.isArray(site.tip) && isFinite(site.x) ? [site.tip[0], 0, site.tip[1]] : null,
          near = tipS ? cl(1 - hd(tipS, c) / 2.5, 0, 1) : 0;
        const w = (T.w ||= view(s.at(Math.min(end - 0.05, q + 0.9)))),
          m = proj(w, [mid[0], g + 0.5 * sc, mid[2]]),
          r = proj(w, [root[0], g + 0.4, root[2]]);
        if (!m || !r) return;
        const hw = (span * 0.5) / (m[2] * w.tx);
        let merit =
          Math.min(clear, 1.2) * 3 +
          Math.min(sp, 1.8) +
          Math.min(end - q, 2.4) * 0.8 +
          near * 1.0 +
          (away === far ? 3 : 0) +
          (near && dot(sub([site.x, 0, site.z], c), away) > 0 ? 0.5 : 0);
        const edge = F.edit ? 1.25 : 0.95;
        merit -= Math.max(0, Math.abs(m[0]) + hw - edge) * 5 + Math.max(0, Math.abs(r[0]) - edge - 0.05) * 2;
        merit -= Math.abs(Math.abs(m[0]) - 0.6) * 1.5;
        merit -= Math.max(0, q - s.t0 - 0.8) * (s.establish ? 0 : 0.4);
        if (isFinite(cue)) merit -= Math.abs(q - cue) * 2;
        if (s.establish) merit -= Math.max(0, end - q - 2.6) * 0.8;
        merit += Math.abs(dot(dir, flat(w.r))) * 3;
        const dl = o.sprung
          ? later(root[0], root[2])
          : Math.min(later(root[0], root[2]), later(rest[rest.length >> 1][0], rest[rest.length >> 1][2]));
        merit -= o.sprung
          ? 8 * cl((0.55 - dl) / 0.25, 0, 1.5)
          : 8 * cl((0.7 - dl) / 0.3, 0, 1.5) + cl((1.5 - dl) / 0.8, 0, 1);
        merit -= (F.rock?.(root[0], root[2]) || 0) * 3 + Math.min(2, (F.slope?.(root[0], root[2]) || 0) * 3);
        const rp = rest[rest.length >> 1];
        if (o.sprung) {
          let worst = 0;
          for (const l of huntV) {
            if (l.s === s) continue;
            for (const k of [rest[0], rp, rest[rest.length - 1]]) {
              const e = proj(l.v, k);
              if (e) worst = Math.max(worst, cl((1.2 - Math.abs(e[0])) / 0.4, 0, 1.5) * (e[1] < 1.2 ? 1 : 0.3));
            }
          }
          merit -= 10 * worst;
          const w2 = (T.w2 ||= view(s.at(Math.min(end - 0.05, q + 1.6)))),
            e2 = proj(w2, rest[0]);
          if (e2) merit -= 8 * Math.max(0, Math.abs(e2[0]) - (F.edit ? 1.2 : 0.9));
          const back = dot(sub(o.fall, c), tr);
          merit -= 6 * cl((back + 0.75) / 0.6, 0, 1.5);
        } else
          for (const l of leapV) {
            if (l.s === s) continue;
            const e = proj(l.v, [rp[0], g + hRest * 0.5, rp[2]]);
            if (e) merit -= 1.5 * cl((1.2 - Math.abs(e[0])) / 0.4, 0, 1);
          }
        for (const t of F.trees || []) if (Math.hypot(t.x - mid[0], t.z - mid[2]) < 0.6 + (t.r || 0.1)) merit -= 2;
        if (s === named) merit += 1;
        merit -= o.cost || 0;
        if (best && merit < best.merit) return;
        const X = after.length ? crossing(after, rest, o.sprung ? 0.05 : 0.12) : { front: 0, back: 0 };
        merit -= X.front > 0 ? 12 + 10 * X.front : 0;
        merit -= 1.5 * X.back;
        if (best && merit < best.merit) return;
        const bz = busy(mid, Math.max(0.4, span * 0.5 * Math.abs(dot(dir, flat(w.r)))), 0.9 * sc);
        merit -= 4 * Math.min(bz, 1.5);
        if (!best || merit > best.merit)
          best = { merit, q, s, dir, away, tr, sc, clear, dl, far: away === far, o, X, bz };
      };
      for (const T of times) {
        const { c, tr, cam, v, p } = T,
          sc = sizeFor(v, p[2]),
          span = 1.2 * sc;
        let far = [-tr[2], 0, tr[0]];
        if (dot(far, sub(cam.position, c)) > 0) far = mul(far, -1);
        T.far = far;
        T.sc = sc;
        if (cfg.reach) continue;
        if (clump) {
          const k = cl(sc / 0.86, 0.88, 1.3),
            hgt = (cfg.tall ?? 0.66) * Math.max(k, 0.96),
            si = shotIndex(all, T.q);
          const tl = Math.min(end - 0.05, T.q + 0.9),
            w = (T.w ||= view(s.at(tl))),
            later_ = F.foxAt(Math.min(T.q + 0.7, F.cut.t1)),
            fa = proj(w, later_);
          if (!fa) continue;
          const w1 = (T.w1 ||= view(s.at(Math.min(end - 0.05, T.q + 1.5)))),
            f1 = proj(w, c);
          const tipS = Array.isArray(site.tip) && isFinite(site.x) ? [site.tip[0], 0, site.tip[1]] : null,
            nr = tipS ? cl(1 - hd(tipS, c) / 2.5, 0, 1) : 0;
          const others = (T.others ||= every.filter((q) => q.si !== si)),
            own = (T.own ||= every.filter((q) => q.si === si && q.t > T.q + 1.2));
          const hide = cfg.unseen !== false,
            rh = flat(w.r);
          const go = f1 && Math.abs(fa[0] - f1[0]) * fa[2] * w.tx > 0.25 ? Math.sign(fa[0] - f1[0]) : 0;
          const fw = 2 * p[2] * v.tx,
            tight = cl((5.2 - fw) / 1.6, 0, 1);
          const edge = (reframes ? 1.15 : 0.92) - (reframes ? 0.12 * tight : 0),
            want = 1.05 - 0.2 * tight;
          for (const away of cfg.side === 'far' ? [far] : cfg.side === 'near' ? [mul(far, -1)] : [far, mul(far, -1)])
            for (const bk of cfg.back ? [cfg.back] : [1.05, 0.85, 1.3])
              for (const ang of cfg.dir ? [0] : [0.2, 0.4, 0.6, 0.8, 1.05, 1.35, 1.7]) {
                const reach = bk * k;
                const dir = cfg.dir ? flat(cfg.dir) : flat(add(mul(tr, Math.cos(ang)), mul(away, -Math.sin(ang))));
                const root = ma(ma(c, dir, -reach), away, 0.08),
                  g = F.height(root[0], root[2]);
                const ax = mul(rh, Math.sign(dot(rh, dir)) || 1),
                  span = Math.max(0.6 * k, dot(dir, ax) * reach);
                const mid = ma(ma(root, ax, span * 0.2), away, 0.1);
                const m = proj(w, [mid[0], g + hgt * 0.7, mid[2]]),
                  r = proj(w, [root[0], g + 0.3, root[2]]);
                if (!m || !r) continue;
                const sep = (go ? go * (fa[0] - m[0]) : Math.abs(fa[0] - m[0])) * m[2] * w.tx;
                const dl = Math.min(later(root[0], root[2]), later(mid[0], mid[2])),
                  da = approach(root[0], root[2]);
                let merit =
                  cl(sep, -0.5, 1.4 - 0.4 * tight) * 6 +
                  Math.min(T.clear, 1.0 - 0.4 * tight) * 2 +
                  Math.min(T.sp, 1.8) +
                  Math.min(end - T.q, 2.4) * 0.8 +
                  (away === far ? 1.5 : 0);
                merit -= Math.abs(bk - want) * 7 + Math.max(0, ang - 1.1) * 3;
                if (nr) merit += nr * 0.6 + (dot(sub([site.x, 0, site.z], c), away) > 0 ? 0.3 : 0);
                merit -= 12 * cl((0.45 - da) / 0.2, 0, 1.5) + 10 * cl((0.6 - dl) / 0.3, 0, 1.5);
                merit -= (F.rock?.(root[0], root[2]) || 0) * 3 + Math.min(3, (F.slope?.(root[0], root[2]) || 0) * 4);
                const hw = (0.55 - 0.12 * tight) * k;
                for (const q of [v, w, w1]) {
                  const e = proj(q, [mid[0], g + hgt * 0.5, mid[2]]);
                  if (!e) {
                    merit -= 8;
                    continue;
                  }
                  merit -=
                    (8 + 8 * tight) * Math.max(0, Math.abs(e[0]) + hw / (e[2] * q.tx) - edge) +
                    6 * Math.max(0, Math.abs(e[1]) + (hgt * 0.5) / (e[2] * q.ty) - 0.98);
                }
                merit -= Math.max(0, T.q - s.t0 - 0.6) * (s.establish ? 0 : 1.2);
                if (isFinite(cue)) merit -= Math.abs(T.q - cue) * 1.5;
                if (s.establish) merit -= Math.max(0, end - T.q - 2.6) * 0.8;
                for (const l of leapV) {
                  if (l.s === s) continue;
                  const e = proj(l.v, [mid[0], g + hgt * 0.5, mid[2]]);
                  if (e) merit -= 3 * cl((1.2 - Math.abs(e[0])) / 0.4, 0, 1);
                }
                for (const t of solid) {
                  const d = Math.hypot(t.x - mid[0], t.z - mid[2]) - t.r;
                  if (d < 0.5) merit -= t.kind === 'cover' ? 0.3 : 4;
                }
                if (s === named) merit += 1;
                if (best && merit < best.merit) continue;
                const rest = [];
                for (const [u, y] of [
                  [-0.4, 0.6],
                  [0, 0.25],
                  [0.05, 0.95],
                  [0.25, 0.6],
                  [0.5, 0.7],
                  [0.3, 0.95],
                ]) {
                  const q = ma(ma(root, ax, u * k), away, 0.1);
                  rest.push([q[0], g + hgt * y, q[2]]);
                }
                for (const u of [0.6, 0.85]) {
                  const q = ma(root, dir, reach * u);
                  rest.push([q[0], g + hgt * (u < 0.7 ? 0.95 : 0.8), q[2]]);
                }
                const O = overlap(own, rest, 0.05).get(si);
                if (O) merit -= 6 * Math.min(O.front, 1.5) + 2 * Math.min(O.back, 1.5);
                if (best && merit < best.merit) continue;
                const X = { front: 0, back: 0 };
                let open = 0;
                for (const [i, o] of overlap(others, rest, 0.06)) {
                  if (i > si) {
                    X.front += o.front;
                    X.back += o.back;
                  } else open += o.front;
                  const b = blocks(o, i, si, LP);
                  if (b)
                    merit -=
                      (hide ? (i === si - 1 ? 9 : Math.abs(i - si) === 1 ? 6 : 3) : 12) +
                      (hide ? 1.5 : 8) * Math.min(o.front, 2);
                  merit -= Math.min(o.back, 2) * (hide ? 0.7 : 2);
                }
                if (best && merit < best.merit) continue;
                if (fore.length) merit -= 6 * Math.max(hidden(cam.position, mid, g, hgt), hidden(w.p, mid, g, hgt));
                const bz = busy(mid, 0.5 * k, hgt);
                merit -= 2.5 * Math.min(bz, 1.5);
                if (!best || merit > best.merit)
                  best = {
                    merit,
                    q: T.q,
                    s,
                    dir,
                    away,
                    tr,
                    sc,
                    clear: T.clear,
                    dl,
                    far: away === far,
                    o: { sep, open, back: bk, k, root, g, hgt, ax, span, tight },
                    X,
                    bz,
                  };
              }
          continue;
        }
        for (const away of cfg.side === 'far' ? [far] : cfg.side === 'near' ? [mul(far, -1)] : [far, mul(far, -1)])
          for (const ang of [0.15, 0.25, 0.4, 0.6]) {
            const dir = cfg.dir ? flat(cfg.dir) : flat(add(mul(tr, Math.cos(ang)), mul(away, -Math.sin(ang))));
            const root = ma(ma(c, dir, -span * 1.25), away, 0.12),
              mid = ma(ma(c, dir, -span * 0.6), away, 0.12),
              g = F.height(root[0], root[2]);
            const rest = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => {
              const k = ma(root, dir, span * 1.2 * u);
              return [k[0], g + 0.15 + 0.85 * sc * Math.sin(u * 1.6), k[2]];
            });
            sieve(T, { dir, away, far, sc, root, mid, span, rest, hRest: sc, tag: 'plain' + ang });
          }
      }
      if (
        after.length &&
        (!cfg.dir || cfg.reach) &&
        cfg.spring !== false &&
        (cfg.plant === 'arch' || cfg.spring || cfg.reach) &&
        (cfg.reach || !best || best.s !== s || best.X.front > 0)
      ) {
        const pick = times.filter((_, i) => i % 2 === 0).slice(0, 2);
        for (const T of pick) {
          const { c, tr, far, sc } = T,
            K = ma(ma(c, tr, -GRIP + 0.02), far, 0.08);
          for (let a = -150; a <= 150; a += Math.abs(a) < 50 ? 10 : 20) {
            const an = (a * Math.PI) / 180,
              dir = cfg.dir ? flat(cfg.dir) : flat(add(mul(tr, Math.cos(an)), mul(far, -Math.sin(an))));
            let found = 0;
            for (const reach of cfg.reach
              ? [cfg.reach]
              : cfg.spring === true
                ? [1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.1, 2.2, 2.3]
                : [1.2, 1.3, 1.4, 1.5, 1.6]) {
              const root = ma(K, dir, -reach),
                g = F.height(root[0], root[2]);
              if (later(root[0], root[2]) < 0.4) continue;
              if (crossing(after, [[root[0], g + 0.3, root[2]]], 0.05).front > 0) continue;
              for (const lean of cfg.lean != null ? [cfg.lean] : [0.68, 0.55, 0.35, -0.1]) {
                const B = shapeOf(reach, lean),
                  rest = [];
                for (let i = 1; i < B.rest.length; i += 1) {
                  if (i > 8 && i % 2 && i < 13) continue;
                  const k = ma(root, dir, B.rest[i][0]);
                  rest.push([k[0], g + B.rest[i][1], k[2]]);
                }
                const mid = ma(K, dir, -reach * 0.55),
                  fall = ma(K, dir, -Math.min(reach * 0.6, 0.95));
                const cost =
                  2 +
                  8 * Math.max(0, reach - 1.2) +
                  2 * cl(0.6 - Math.cos(an), 0, 1.6) +
                  (0.7 - lean) * 4 +
                  3 * cl(-Math.sin(an) - 0.2, 0, 1);
                sieve(T, {
                  dir,
                  away: far,
                  far,
                  sc,
                  root,
                  mid,
                  fall,
                  span: reach,
                  rest,
                  hRest: B.rest[14][1],
                  sprung: true,
                  reach,
                  lean,
                  cost,
                  tag: `s${a}/${reach}/${lean}`,
                });
                if (best && best.o.reach === reach && best.o.dir === dir && !best.X.front) found = 1;
              }
              if (found) break;
            }
          }
        }
      }
      if (best && s === named) break;
    }
    if (best) {
      const { q, s, dir, away, tr, sc, o, X } = best,
        avail = Math.min(s.t1, LP.gather) - q;
      const earliest = s.t0 + 0.42 - q;
      const spring = o.sprung
        ? { reach: o.reach, lean: o.lean, base: BASE, grip: GRIP }
        : o.back
          ? { back: o.back, ...clumpRoom(F, o, s, q, dir, away, every, approach, later) }
          : {};
      return {
        kind: 'arch',
        cause: 'touch',
        earliest,
        view: flat(sub(F.foxAt(q), s.at(q).position)),
        dur: cl(Math.min(avail + 0.5, LP.gather - q), 1.8, 3.2),
        ...spring,
        ...cfg,
        t: q,
        dir,
        away,
        travel: tr,
        scale: sc,
        windDir: cfg.windDir || flat(add(mul(tr, -1), mul(away, 0.5))),
        staged: {
          shot: s.id,
          cause: 'touch',
          side: best.far ? 'far' : 'near',
          clear: +best.clear.toFixed(2),
          room: +best.dl.toFixed(2),
          scale: +sc.toFixed(2),
          front: +X.front.toFixed(1),
          behind: +X.back.toFixed(1),
          busy: +best.bz.toFixed(2),
          ...(o.sep != null ? { sep: +o.sep.toFixed(2), open: +o.open.toFixed(1) } : {}),
          ...(o.sprung ? { reach: o.reach } : {}),
        },
      };
    }
  }
  const s = cands.find((q) => q.t1 <= LP.gather + 0.5) || cands[0];
  if (!s) return null;
  const end = Math.min(s.t1, LP.gather),
    t = cfg.t ?? s.t0 + cl(end - s.t0 - 1.9, 0.8, 1.2);
  const v = view(s.at(t)),
    fp = proj(v, F.foxAt(t)),
    z = (fp ? fp[2] : 15) * 1.1,
    sc = sizeFor(v, z) * (cfg.scale ? 1 : 0.85);
  const g = stageShed(F, { ...cfg, shot: s.id, t, scale: sc * 0.62, near: true });
  if (!g) return null;
  const mid = ma(g.pos, g.dir, TREE.off * g.scale),
    rh = flat(v.r);
  const out = Math.sign(dot(sub(mid, F.foxAt(t)), rh)) || 1,
    wd = flat(add(mul(rh, out), mul(flat(v.f), 0.2)));
  const dir = cfg.dir || flat(add(mul(rh, out), mul(flat(v.f), -0.3))),
    pos = ma(ma(mid, dir, -0.75 * sc), rh, -out * 0.3 * sc);
  return {
    kind: 'arch',
    ...cfg,
    cause: 'gust',
    t,
    pos,
    dir,
    away: flat(v.f),
    scale: sc,
    windDir: cfg.windDir || wd,
    dur: cfg.dur ?? cl(Math.min(end - t + 0.5, LP.gather - t), 1.8, 3.2),
    staged: { shot: s.id, cause: 'gust', scale: +sc.toFixed(2), site: g.staged.site },
  };
}

function clumpRoom(F, o, s, q, dir, away, every, approach, later) {
  const { k, root, g, hgt, ax } = o,
    all = F.shots,
    si = shotIndex(all, q);
  const V = every.filter(
    (w, i) => (w.si !== si || w.t > q + 1.2) && Math.hypot(w.c[0] - root[0], w.c[2] - root[2]) < 30,
  );
  const path = [];
  for (let t = Math.max(0, F.cut.t0 - 0.5); t <= F.cut.t1; t += 0.1) {
    const p = F.foxAt(t);
    if (hd(p, root) < 2.5 && !path.some((a) => Math.hypot(a[0] - p[0], a[1] - p[2]) < 0.15))
      path.push([+p[0].toFixed(2), +p[2].toFixed(2)]);
  }
  const base = Math.atan2(ax[2], ax[0]),
    sgn = Math.sign(ax[0] * away[2] - ax[2] * away[0]) || 1;
  const tg = o.tight || 0,
    want = [
      [0.35, cl(o.span / k - 0.35, 0.4, 0.62)],
      [1.0, 0.36],
      [2.75 - 0.5 * tg, 0.4 - 0.12 * tg],
    ],
    fan = [],
    used = [Math.atan2(dir[2], dir[0])];
  const gapA = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const [a0, L] of want) {
    let best = null;
    for (let d = -1.2; d <= 1.21; d += 0.2) {
      const a = base + sgn * (a0 + d),
        u = [Math.cos(a), 0, Math.sin(a)],
        tip = ma(root, u, L * k),
        mid = ma(root, u, L * k * 0.6);
      let c = Math.abs(d) * 1.5 + (1 - Math.abs(dot(u, ax))) * 0.8;
      const dp = Math.min(approach(tip[0], tip[2]), later(tip[0], tip[2]));
      c += 8 * cl((0.4 - dp) / 0.25, 0, 1.5);
      for (const b of used) c += 3 * cl((0.5 - gapA(a, b)) / 0.5, 0, 1);
      if (best && c >= best.c) continue;
      for (const [i, x] of overlap(
        V,
        [
          [tip[0], g + hgt * 0.6, tip[2]],
          [mid[0], g + hgt * 0.85, mid[2]],
        ],
        0.06,
      ))
        c += (i === si ? 3 : 2) * Math.min(x.front, 1.5) + 0.5 * Math.min(x.back, 1.5);
      if (!best || c < best.c) best = { c, a, u };
    }
    used.push(best.a);
    fan.push([+(best.u[0] * L * k).toFixed(3), +(best.u[2] * L * k).toFixed(3)]);
  }
  return { fan, path };
}
