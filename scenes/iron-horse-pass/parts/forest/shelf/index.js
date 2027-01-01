import * as __forge from '../forge-stable.js';
//
//
//
import {
  frame,
  footAt,
  lipAt,
  cutAt,
  cliffAt,
  PLAN,
  CLEFTS,
  HORN,
  clamp,
  ss,
  mix,
  hash,
  vn,
  fbm,
  groveAt,
} from '../../../world/geo/shelf.js';
import { camera } from '../vista.js';
import { crownOut } from '../grow.js';
import { rng } from '../snoise.js';
import { treeSeat } from '../seams.js';
import * as SH from '../../../vista/stage.js';
import { SHELF_CAMS } from '../../../vista/shelf.js';
import { fillShelf } from './fill.js';

//
const GOLD =
    '99990000000000889943000000000000009896003200000399605530000000000000502100393000009925699900000000000020000000100000023589991000000000009100000000000000587897000000000000340000001100000398968400000000000021231100895392039789500000000000000003003967999989999071000000000000000100299999999999728500000000000000000209899999998000321000000000000000000005999999860022100000000000000000001426996970010000000000000000000001155985277009000000000000002383422055647031432400000000000000867574512452152003300000000000000044215520002107954110000000000000001113761010032566450000000000000000000141015001672352100000000000000000000044810268021110000000000000000002000002539421200620000000000000223120005997260011014000000000000001116201299743400391231000000000000100200115377299898640120000000000300000000408697557531432400000000042410000011326862525013221000000000005322000000289653264125401300000000002245210453477676121235511000000000000021232557658545244357230000000000000000022294795546334441100000000000000000021344453723058000100000000000000001114875434614960530000000000000001063115436665438945400000000000000002334256432311976458509428372133954635533175212344653356356024223676442266530101465210333323322332303475632022321154000040023115527879967999301021013300005425549997899899999893100000160000888487999989987688988421000010000096999889999969525999610310000000009879998899987887799930000000000000969989979999999987950000000000000098788998988969879960000000000000008676899988930767773090000000000000886759733420047969500002000000000000154420000000665020009090000000002000400000000113600000954400000000500481000000001000000049500001000001261000000000000000000000000040006300700000000090930000000000010500',
  GX = 34,
  GZ = 50;
const goldAt = (x, z) => {
  const fx = clamp((x + 720) / 20 - 0.5, 0, GX - 1.01),
    fz = clamp((z + 640) / 20 - 0.5, 0, GZ - 1.01),
    i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    g = (k) => GOLD.charCodeAt(k) - 48;
  const k = j * GX + i;
  return ((g(k) * (1 - u) + g(k + 1) * u) * (1 - v) + (g(k + GX) * (1 - u) + g(k + GX + 1) * u) * v) / 9;
};
const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };

//
const CL = { a: 0, b: 0, c: 0, core: 0, id: 0 };
function clump(x, z, size, seed) {
  const wx = (x + 0.4 * size * vn(x / size, z / size, seed)) / size,
    wz = (z + 0.4 * size * vn(x / size + 7, z / size, seed + 1)) / size;
  const ci = Math.floor(wx),
    cj = Math.floor(wz);
  let b1 = 9,
    b2 = 9,
    bi = 0,
    bj = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const ex = i + 0.15 + 0.7 * hash(i, j, seed + 2) - wx,
        ez = j + 0.15 + 0.7 * hash(i, j, seed + 3) - wz,
        d = ex * ex + ez * ez;
      if (d < b1) {
        b2 = b1;
        b1 = d;
        bi = i;
        bj = j;
      } else if (d < b2) b2 = d;
    }
  CL.a = hash(bi, bj, seed + 4);
  CL.b = hash(bi, bj, seed + 5);
  CL.c = hash(bi, bj, seed + 6);
  CL.core = clamp((Math.sqrt(b2) - Math.sqrt(b1)) * 1.8);
  CL.id = 5000 + (bi + 500) * 1000 + bj + 500;
  return CL;
}

export function shelfTrees(ctx, trees, E, api) {
  const P = (k, d) => +(ctx.param?.(k, d) ?? d);
  if (!P('shelftrees', 1)) return;
  const t0 = performance.now(),
    T = ctx.terrain,
    L = ctx.layout,
    Q = api.valley,
    H = Q?.groundAt || T.baseHeightAt || T.heightAt;
  const room = P('headroom', 1) > 0,
    R = rng(7717),
    st = { cut: 0, lowered: 0, added: 0, promoted: 0, close: 0, gold: 0 };
  const loose = P('shelf.loose', 1),
    reach = P('shelf.reach', room ? 950 : 650),
    budget = P('shelf.full', room ? 3200 : 1800),
    lift = P('shelf.lift', 0),
    goldK = P('shelf.gold', 1.15);
  //
  const cams = [];
  for (const S of SH.FILM_SHOTS) {
    if (!SHELF_CAMS[S.name]) continue;
    const low = S.t0 >= 7.5;
    for (let k = 0; k < 5; k++) {
      const t = S.t0 + 0.4 + ((S.t1 - S.t0 - 0.8) * k) / 4,
        c0 = SH.filmCamera(t),
        c = camera({ p: Array.from(c0.position), q: Array.from(c0.target), fov: c0.fovY, t });
      const f = L.trainFrontS(t),
        pr = (d, u) => c.proj(...L.trackAt(f + d, 0, u));
      c.low = low;
      c.u = k / 4;
      c.nose = pr(0, 2);
      c.stack = pr(-3, 4.6);
      c.cab = pr(-13, 4.4);
      c.tend = pr(-24, 3.8);
      c.horn = c.proj(...HORN) || { x: 0, y: 0.6 };
      cams.push(c);
    }
  }
  if (!cams.length) return;
  __forge.shelfIn(ctx, trees);
  const late = [27, 30, 34].map((t) => {
    const c0 = SH.filmCamera(t);
    return camera({ p: Array.from(c0.position), q: Array.from(c0.target), fov: c0.fovY, t });
  });
  const eye = cams[2].p;
  //
  const bearing = (x, z) => Math.atan2(z - eye[2], x - eye[0]) * 57.3;
  //
  //
  const BAY = { h: 0, gap: 0, id: 0 };
  const bay = (x, z) => {
    const d = Math.hypot(x - eye[0], z - eye[2]),
      a = bearing(x, z) + 1.2 * vn(d / 30, 7.7, 403) + 0.5 * vn(x / 8, z / 8, 404);
    const u = a / 5.2 + 0.35 * vn(a / 9, 2.2, 405),
      i = Math.floor(u),
      f = u - i,
      tier = Math.floor(d / 70 + 0.6 * hash(i, 9, 406));
    const e = Math.abs(f - 0.5) * 2,
      open = hash(i, 1, 406);
    BAY.gap = ss(0.55, 0.95, e) * (open < 0.75 ? 1 : 0.3);
    BAY.h = (0.72 + 0.6 * hash(i, tier, 407)) * (1 - 0.45 * e * e);
    BAY.id = 900000 + (i + 100) * 100 + tier;
    return BAY;
  };
  const wander = (x, z) => {
    const a = bearing(x, z);
    return 0.16 * vn(a / 6, 1.5, 401) + 0.1 * vn(a / 2.4, 3.5, 402) + 0.05 * vn(a / 1.1, 5.5, 408);
  };
  const ceil = (x, y, z) => {
    let top = 1e9;
    const w = wander(x, z) + lift,
      B = bay(x, z);
    for (const c of cams) {
      const q = c.proj(x, y, z);
      if (!q || Math.abs(q.x) > 1.25 || q.w > 1400) continue;
      let v;
      if (c.low) {
        //
        const behind = ss(c.tend.x - 0.2, c.tend.x + 0.1, q.x) * (1 - ss(c.nose.x - 0.05, c.nose.x + 0.15, q.x));
        const roof = mix(c.tend.y, c.stack.y, ss(c.tend.x, c.stack.x, q.x));
        v =
          mix(c.horn.y - 0.38, roof + 0.04, behind * 0.78) +
          0.45 * ss(c.nose.x + 0.12, 1.1, q.x) +
          w * (0.9 - 0.45 * behind) +
          0.3 * ss(1.0, 1.25, Math.abs(q.x));
      } else {
        //
        v =
          c.horn.y -
          0.5 +
          0.5 * ss(c.horn.x - 0.05, c.horn.x + 0.45, q.x) -
          0.1 * ss(c.horn.x - 0.1, c.horn.x - 0.4, q.x) -
          0.2 * ss(c.horn.x - 0.4, c.horn.x - 0.9, q.x) +
          (w * 1.2 + 0.35 * (B.h - 1) - 0.15 * B.gap) * mix(0.4, 1, ss(c.horn.x - 0.6, c.horn.x, q.x));
      }
      top = Math.min(top, c.yAt(x, z, v));
    }
    return top;
  };
  const size = (x, y, z, h) => {
    let b = 0,
      cam = null;
    for (const c of cams) {
      const q = c.proj(x, y + h * 0.5, z);
      if (!q || Math.abs(q.x) > 1.12 || Math.abs(q.y) > 1.25) continue;
      const s = (h * 540) / c.th / q.w;
      if (s > b) {
        b = s;
        cam = c;
      }
    }
    return [b, cam];
  };
  //
  const flank = (x, y, z) => {
    let k = 0;
    for (let i = 0; i < cams.length; i++) {
      const c = cams[i];
      if (!c.low || c.u > 0.6) continue;
      const q = c.proj(x, y + 6, z);
      if (q && q.w < 260)
        k = Math.max(k, ss(c.nose.x - 0.12, c.nose.x + 0.05, q.x) * (1 - ss(1.0, 1.2, q.x)) * (1 - 0.6 * c.u));
    }
    return k;
  };
  //
  const looms = (x, y, z, h) => {
    for (const c of cams) {
      if (c.low) continue;
      const q = c.proj(x, y + h, z);
      if (q && q.w < 85 && Math.abs(q.x) < 1.3 && q.y > mix(-0.75, -0.3, ss(30, 85, q.w))) return true;
    }
    return false;
  };
  const lateSees = (x, y, z) =>
    late.some((c) => {
      const q = c.proj(x, y + 10, z);
      return q && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.1;
    });
  const hidden = (c, x, y, z) => {
    const dx = x - c.p[0],
      dy = y - c.p[1],
      dz = z - c.p[2],
      l = Math.hypot(dx, dz);
    for (let s = 12; s < l - 15; s += 6 + s * 0.04) {
      const u = s / l;
      if (H(c.p[0] + dx * u, c.p[2] + dz * u) > c.p[1] + dy * u + 2) return true;
    }
    return false;
  };
  let nid = 0;
  for (const t of trees) if (t.id > nid) nid = t.id;
  nid += 5000;
  const mk = (x, y, z, h, sp, cam, o = {}) => {
    const q = R(),
      q2 = R(),
      q3 = R(),
      v = 0.9 + 0.18 * q3,
      i = SPI[sp];
    return {
      x,
      y: y - 0.4,
      z,
      id: ++nid,
      species: sp,
      age: clamp(0.25 + h / 40 + 0.2 * (q3 - 0.5), 0.1, 1),
      height: h,
      yaw: q * 6.2832,
      tint: [v, v, v],
      hue: i ? q2 : 0.22 + 0.44 * q2,
      vigor: 0.8,
      crowd: 0.6,
      form: q2 < 0.03 ? 'sparse' : 'normal',
      hero: false,
      radius: crownOut(i, h, 0.4),
      openYaw: q * 6.2832,
      edge: 0.1,
      s2: 1,
      s2face: cam ? cam.az : -1.6,
      second: true,
      lean: 0.01 + 0.06 * q2 * q2,
      leanYaw: q3 * 6.2832,
      s2w: 0.2,
      dress: 1,
      wild: 1,
      wide: 0.85 + 0.35 * R(),
      tone: 0.85 + 0.3 * R(),
      warm: R() * 1.4 - 0.7,
      ...o,
    };
  };
  const clsFor = (h, open) => {
    const r = R();
    return h < 5.5
      ? 'sap'
      : h < 10.5
        ? r < 0.7
          ? 'young'
          : 'open'
        : open > 0.6
          ? r < 0.55
            ? 'open'
            : r < 0.85
              ? 'edge'
              : 'old'
          : h > 22 && r < 0.4
            ? 'old'
            : r < 0.6
              ? 'mid'
              : r < 0.66
                ? 'stand'
                : r < 0.78
                  ? 'edge'
                  : 'open';
  };
  const conifer = () => (R() < 0.55 ? 'fir' : 'spruce');
  const larchShare = (x, z, s, lat) => {
    const inMap = x > -720 && x < -40 && z > -640 && z < 360;
    const g = groveAt(x, z, s, lat),
      m = inMap ? goldAt(x, z) : 0.2;
    //
    if (lat < 0) {
      const y = H(x, z),
        seen = lateSees(x, y, z);
      const w =
        seen && inMap
          ? clamp(Math.max(g * 0.4, m * goldK) + 0.03, 0, 0.7)
          : clamp(Math.max(g * 0.55, m * 1.0) + 0.03, 0, 0.7);
      return w * (1 - 0.6 * flank(x, y, z));
    }
    return clamp(Math.max(g * 0.6, m * 0.45) + 0.03, 0, 0.6) * (0.3 + 0.7 * ss(-220, -320, s));
  };
  //
  const isGold = (x, z, s, lat, u) => {
    const w = larchShare(x, z, s, lat),
      b = clump(x, z, 22, 77).b;
    return u < mix(w, b < w ? 1 : 0, 0.6);
  };
  const pickSp = (x, z, s, lat) => (isGold(x, z, s, lat, R()) ? 'larch' : conifer());
  const slope = (x, z, e = 3) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
  const inChute = (s, d) => {
    const [c, w, , ln] = CLEFTS[0],
      e = d - footAt(s);
    return e < 150 && Math.abs(s - (c + e * ln)) < w * (1 + Math.min(Math.max(e, 0), 80) / 70) * 0.9;
  };
  //
  const ground = (s, lat) => {
    if (s > -330 && s < -100) {
      if (lat < 0) {
        const d = -lat,
          cut = cutAt(s);
        if (d < footAt(s) + (cut > 2 ? cut / 3 + 4 : 6) || inChute(s, d)) return false;
      } else if (lat < lipAt(s) + cliffAt(s) / 3 + 5) return false;
    }
    return Math.abs(lat) > 9;
  };
  //
  const stand = (x, z) => {
    const w = 10 * vn(x / 40, z / 40, 411);
    return fbm((x + w) / 30, (z - w) / 40, 412, 2) * 1.8 + 0.2 * vn(x / 9, z / 9, 413) + 0.05;
  };
  //
  const setback = (s) => 9 * ss(-0.2, 0.6, vn(s / 16, 4.4, 414)) + 3 * vn(s / 5, 1.1, 415);
  const rim = (s, lat) => -lat - footAt(s) - cutAt(s) / 3 - 4;
  //
  const HL = { keep: 0, k: 1, id: 0 };
  const hill = (x, z, s, lat) => {
    const C = clump(x, z, 20, 420),
      a = C.a,
      core = C.core,
      o = stand(x, z) + (1 - loose) * 2,
      B = bay(x, z);
    const front = ss(-2, 8, rim(s, lat) - setback(s) * loose);
    HL.keep = ss(-0.45, -0.15, o) * (0.5 + 0.5 * ss(0.05, 0.4, core)) * (1 - 0.6 * B.gap * loose) * mix(0.2, 1, front);
    HL.k = (0.75 + 0.55 * a) * (0.7 + 0.5 * core) * mix(1, B.h * (1 - 0.25 * B.gap), 0.7 * loose) * mix(0.7, 1, front);
    HL.id = B.id;
    return HL;
  };
  //
  const VL = { keep: 0, k: 1, id: 0 };
  const vale = (x, z) => {
    const C = clump(x, z, 30, 430),
      g = fbm(x / 55, z / 55, 431, 2) * 1.6 + 0.2 * vn(x / 12, z / 12, 432);
    VL.keep = ss(-0.8, -0.55, g) * (0.7 + 0.3 * ss(0, 0.35, C.core));
    VL.k = (C.a < 0.2 ? 0.6 : 0.8 + 0.45 * C.a) * (0.8 + 0.3 * C.core);
    VL.id = C.id;
    return VL;
  };
  const valeH = (k, u, v) => clamp(21 * k * (v < 0.15 ? 0.55 : 0.8 + 0.4 * u), 7, 30);
  const zone = (s, lat) => (1 - ss(-112, -98, s)) * ss(-480, -400, s) * (1 - ss(200, 300, -lat)) * (lat < 0 ? 1 : 0);
  const out = [],
    promo = [];
  for (const t of trees) {
    if (t.hero && t.x < -90 && t.x > -400 && Math.abs(t.z) < 300 && frame(t.x, t.z).s < -100) {
      t.radius *= 0.75;
      t.height *= 0.6;
    }
    if (
      t.x > -60 ||
      t.x < -1300 ||
      t.z < -900 ||
      t.z > 900 ||
      t.hero ||
      t.scrub ||
      t.ruler ||
      SPI[t.species] === undefined
    ) {
      //
      if (
        t.species === 'snag' &&
        t.x < -90 &&
        t.x > -500 &&
        Math.abs(t.z) < 300 &&
        t.y + t.height > ceil(t.x, t.y, t.z) - 3
      )
        continue;
      out.push(t);
      continue;
    }
    const { s, lat, rail } = frame(t.x, t.z);
    if (s > -96 || (lat < 0 && s > -98)) {
      out.push(t);
      continue;
    }
    const id = t.id | 0,
      r1 = hash(id, 1, 501),
      r2 = hash(id, 2, 501),
      r3 = hash(id, 3, 501);
    if (!ground(s, lat) && !(t.seat && lat > 0 && lat > lipAt(s) + 3)) {
      st.cut++;
      continue;
    }
    const zk = zone(s, lat);
    let h = t.height;
    if (zk > 0 && !t.seat) {
      const C = hill(t.x, t.z, s, lat),
        fl = flank(t.x, t.y, t.z),
        keep = C.keep * (1 - 0.35 * fl);
      if (r1 > mix(1, keep, zk)) {
        if (r2 < 0.3 && !t.skip) {
          h = 2.5 + 5 * r3 * r3 + 2 * r2;
          t.cls = clsFor(h, 1);
          t.layer = 'regen';
          t.crowding = 0.3;
        } else {
          st.cut++;
          continue;
        }
      } else {
        const k = C.k * (0.8 + 0.4 * r2) * (1 - 0.25 * fl);
        h = mix(h, clamp(Math.max(h, 16) * k, 5, 30), zk);
        if (zk > 0.5) {
          t.cls = clsFor(h, 1 - keep * 0.8);
          t.clump = C.id;
          t.crowding = 0.4 + 0.6 * keep;
          t.edgeAmt = 1 - keep;
          delete t.edgeDir;
        }
      }
    } else if (lat > 0 && s < -110 && s > -950 && lat < 320) {
      const V = vale(t.x, t.z);
      if (!t.seat) {
        if (r1 > V.keep) {
          st.cut++;
          continue;
        }
        h = valeH(V.k, r2, r3);
      }
      if (looms(t.x, t.y, t.z, h)) {
        st.cut++;
        continue;
      }
      if (!t.skip) {
        t.cls = clsFor(h, 1 - V.keep * 0.8);
        t.clump = V.id;
      }
    }
    //
    if (zk > 0 || (lat < 0 && s > -650 && lat > -650) || (lat > 0 && s > -800)) {
      const gold = isGold(t.x, t.z, s, lat, hash(id, 4, 501));
      if (lat < 0 || zk > 0 || t.skip || s > -320) {
        const sp = gold ? 'larch' : t.species === 'larch' ? (r2 < 0.55 ? 'fir' : 'spruce') : t.species;
        if (sp !== t.species) {
          if (sp === 'larch') {
            st.gold++;
            t.hue = 0.22 + 0.44 * r2;
            delete t.specimen;
          }
          t.species = sp;
          if (t.cls === 'under' || t.cls === 'bare') delete t.cls;
        }
      }
    }
    //
    if (lat < 0 || t.y + h > rail) {
      const top = ceil(t.x, t.y, t.z) - t.y;
      if (h > top) {
        const nh = top * (0.72 + 0.34 * r2 * r2 + 0.04);
        if (nh < 3.5) {
          st.cut++;
          continue;
        }
        h = nh;
        st.lowered++;
        if (h < 10.5 || t.cls === 'old') t.cls = clsFor(h, 0.5);
      }
    }
    if (h !== t.height) {
      const k = h / t.height;
      t.radius *= Math.pow(k, 0.72);
      t.height = h;
      if (t.h0) t.h0 = lat > 0 ? t.h0 * k : h;
    }
    if (t.skip) {
      const d = Math.hypot(t.x - eye[0], t.z - eye[2]);
      if (d < reach * (0.85 + 0.3 * r1)) {
        const [px, cam] = size(t.x, t.y, t.z, h);
        if (px > 14) {
          promo.push({ t, px: px * (lat > 0 ? 1.5 : 1), cam, s, lat });
          continue;
        }
      }
    }
    out.push(t);
  }
  //
  const occ = new Map(),
    key = (i, j) => (i + 4000) * 8000 + j + 4000;
  const mark = (x, z) => {
    const k = key(Math.floor(x / 4), Math.floor(z / 4));
    occ.set(k, (occ.get(k) || 0) + 1);
  };
  const crowd = (x, z, n = 1) => {
    let c = 0;
    const i = Math.floor(x / 4),
      j = Math.floor(z / 4);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) c += occ.get(key(i + a, j + b)) || 0;
    return c;
  };
  for (const t of out) if (t.x < -60 && t.x > -1300 && Math.abs(t.z) < 900) mark(t.x, t.z);
  for (const p of promo) mark(p.t.x, p.t.z);
  //
  const add = [];
  const plant = (s, lat, h, sp, o) => {
    if (!ground(s, lat)) return null;
    const p = L.trackAt(s, lat, 0),
      x = p[0],
      z = p[2];
    if (crowd(x, z, 0) > 0) return null;
    const y = H(x, z);
    if (slope(x, z) > 1.5 || T.waterAt?.(x, z)) return null;
    const top = ceil(x, y, z) - y;
    if (h > top) h = top * (0.74 + 0.32 * R() ** 2);
    if (h < 3) return null;
    if (lat > 0 && looms(x, y, z, h)) return null;
    const [px, cam] = size(x, y, z, h);
    if (!cam && !lateSees(x, y, z)) return null;
    const t = mk(x, y, z, h, sp || pickSp(x, z, s, lat), cam, { cls: clsFor(h, o.open ?? 0.4), ...o.f });
    const sy = treeSeat(ctx, t);
    if (sy == null) return null;
    t.y = sy;
    mark(x, z);
    add.push(t);
    st.added++;
    return t;
  };
  //
  for (let s = -420; s < -104; s += 4.5)
    for (let d = 12; d < 220; d += 4.5) {
      const ss_ = s + R() * 4.5,
        dd = d + R() * 4.5,
        p = L.trackAt(ss_, -dd, 0),
        x = p[0],
        z = p[2];
      const C = hill(x, z, ss_, -dd),
        fl = flank(x, H(x, z), z),
        keep = C.keep * (1 - 0.35 * fl),
        n = crowd(x, z, 1);
      if (R() < keep * 0.85 && n < 4)
        plant(ss_, -dd, clamp(19 * C.k * (0.8 + 0.4 * R()) * (1 - 0.25 * fl), 6, 30), null, {
          open: 1 - keep * 0.8,
          f: { clump: C.id, crowding: 0.4 + 0.6 * keep },
        });
      else if (keep < 0.5 && n < 3 && R() < 0.4)
        plant(ss_, -dd, 3 + 6 * R() ** 1.5, null, { open: 1, f: { layer: 'regen', crowding: 0.3 } });
    }
  //
  for (let s = -200; s < -112; s += 2.5)
    for (let e = 1; e < 16; e += 2.5) {
      const ss_ = s + R() * 2.5,
        dd = footAt(ss_) + cutAt(ss_) / 3 + 4 + e + R() * 2.5,
        p = L.trackAt(ss_, -dd, 0);
      if (R() < 0.7 * ss(-0.1, 0.4, vn(p[0] / 7, p[2] / 7, 416)))
        plant(ss_, -dd, 3 + 3.5 * R() ** 1.5, R() < 0.25 ? 'larch' : conifer(), {
          open: 1,
          f: { layer: 'regen', crowding: 0.3 },
        });
    }
  //
  for (let s = -900; s < -110; s += 6)
    for (let o = 8; o < (s < -300 ? 260 : 120); o += 6) {
      const ss_ = s + R() * 6,
        lat = lipAt(ss_) + o + R() * 6,
        p = L.trackAt(ss_, lat, 0),
        x = p[0],
        z = p[2];
      if (Math.hypot(x - eye[0], z - eye[2]) > reach) continue;
      const V = vale(x, z);
      if (crowd(x, z, 1) > 2 || R() > 0.9 * V.keep) continue;
      plant(ss_, lat, valeH(V.k, R(), R()), null, { open: 1 - V.keep * 0.8, f: { s2w: 0.5, fill: 0.25, clump: V.id } });
    }
  //
  promo.sort((a, b) => b.px - a.px);
  let left = budget - add.length;
  for (const { t, cam, lat } of promo) {
    if (left > 0 && !hidden(cam, t.x, t.y + t.height * 0.8, t.z)) {
      const y = H(t.x, t.z),
        n = mk(t.x, y, t.z, t.height, t.species, cam, {
          cls: clsFor(t.height, 0.4),
          s2w: lat > 0 ? 0.5 : 0.3,
          fill: lat > 0 ? 0.25 : 0,
        });
      if (t.species === 'larch') n.hue = clamp(t.hue ?? 0.45, 0.22, 0.66);
      if (t.clump) n.clump = t.clump;
      else if (lat > 0) n.clump = vale(t.x, t.z).id;
      const sy = treeSeat(ctx, n);
      if (sy != null) {
        n.y = sy;
        add.push(n);
        st.promoted++;
        left--;
        continue;
      }
    }
    out.push(t);
  }
  for (const t of add) out.push(t);
  //
  const cap = P('shelf.close', 700),
    big = [],
    gilt = [];
  for (const t of out) {
    if (
      t.skip ||
      t.hero ||
      t.seat ||
      t.scrub ||
      t.x > -70 ||
      t.x < -500 ||
      t.height < 5 ||
      t.species === 'pine' ||
      SPI[t.species] === undefined ||
      t.form !== 'normal'
    )
      continue;
    const [px] = size(t.x, t.y, t.z, t.height);
    if (px > 150) big.push([px, t]);
    //
    else if (px < 110 && t.species === 'larch' && t.height > 7 && lateSees(t.x, t.y, t.z))
      gilt.push([t.height * (0.7 + 0.6 * hash(t.id | 0, 7, 501)), t]);
  }
  big.sort((a, b) => b[0] - a[0]);
  gilt.sort((a, b) => b[0] - a[0]);
  for (const [, t] of big.slice(0, cap)) {
    delete t.dress;
    t.s2 = 1;
    st.close++;
  }
  for (const [, t] of gilt.slice(0, P('shelf.gilt', room ? 450 : 150))) {
    delete t.dress;
    t.s2 = 1;
    t.seat = true;
    t.s2w = 0.4;
    t.canopyLight = 0.7 + 0.25 * R();
    st.close++;
  }
  //
  //
  const more = P('shelf.gold2', 1.7),
    extra = [];
  if (more > 0)
    for (const t of out) {
      if (
        !(SPI[t.species] > 0) ||
        t.hero ||
        t.scrub ||
        t.ruler ||
        t.x > -60 ||
        t.x <= -720 ||
        t.z <= -640 ||
        t.z >= 360 ||
        t.height < 6
      )
        continue;
      const { s, lat } = frame(t.x, t.z);
      if (s > -98 || lat >= 0 || s <= -650 || lat <= -650 || !lateSees(t.x, t.y, t.z)) continue;
      let far = 0;
      for (const c of late) {
        const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
        if (q && Math.abs(q.x) < 1.05) far = Math.max(far, (t.height * 540) / c.th / q.w);
      }
      const [px] = size(t.x, t.y, t.z, t.height),
        e = late[0].proj(t.x, t.y + t.height * 0.5, t.z),
        early = e ? ss(-1.1, -0.95, e.x) : 0,
        k = far > 0 ? (1 - ss(2.5 + early, 4.5 + early, px / far)) * (1 - ss(180, 240, px)) : 0;
      if (k <= 0) continue;
      const m = goldAt(t.x, t.z),
        w0 = clamp(Math.max(groveAt(t.x, t.z, s, lat) * 0.4, m * goldK) + 0.03, 0, 0.7);
      const w =
          mix(w0, Math.max(w0, clamp(m * (more + 0.6 * early) + 0.08 + 0.06 * early, 0, 0.85 + 0.05 * early)), k) *
          (1 - 0.6 * flank(t.x, t.y, t.z)),
        id = t.id | 0;
      if (hash(id, 4, 501) >= mix(w, clump(t.x, t.z, 22, 77).b < w ? 1 : 0, 0.6)) continue;
      t.radius *= crownOut(0, t.height, 0.4) / crownOut(SPI[t.species], t.height, 0.4);
      t.species = 'larch';
      t.hue = 0.22 + 0.44 * hash(id, 2, 501);
      delete t.specimen;
      st.gold++;
      if (t.cls === 'under' || t.cls === 'bare') delete t.cls;
      if (!t.skip && !t.seat && t.x <= -70 && t.x >= -500 && t.form === 'normal' && px < 110 && t.height > 7)
        extra.push([t.height * (0.7 + 0.6 * hash(id, 7, 501)), t]);
    }
  extra.sort((a, b) => b[0] - a[0]);
  for (const [, t] of extra.slice(0, Math.max(0, P('shelf.gilt', room ? 450 : 150) - gilt.length))) {
    delete t.dress;
    t.s2 = 1;
    t.seat = true;
    t.s2w = 0.4;
    t.canopyLight = 0.7 + 0.25 * R();
    st.close++;
  }
  fillShelf(ctx, out, { L, T, H, cams, late, P, st, mk, clsFor, ceil, size, flank, ground, slope, clump, room });
  trees.length = 0;
  for (const t of out) trees.push(t);
  __forge.shelfOut(ctx, trees);
  st.ms = Math.round(performance.now() - t0);
  ctx.shelfForest = st;
  return st;
}
