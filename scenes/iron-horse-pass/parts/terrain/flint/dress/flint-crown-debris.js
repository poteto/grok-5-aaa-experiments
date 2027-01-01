//
//
//
import { rng, clamp, ss, mix, noise3 } from './util.js';
import { inPile } from './flint-crown-rubble.js';
import { slab, emitSlab } from './flint-crown-slab.js';
import { fragmentKit, rest, emit, solidTop } from './stone.js';
import { CROWN } from '../chisel/flint-crown-knobs.js';

import { rimAt } from '../p4close/site.js';
import { SPOTS4 } from '../p4close/spots.js';
const foot = () => -21;

//
const SPOTS = SPOTS4.spots;
//
const SPILL = SPOTS4.spill;

export function scatter(
  RG,
  { HF, parent, lightAt, clear, skew = 0.5, soil, treads = [], free = () => true, shows = () => 1, below },
) {
  const O = CROWN.debris;
  if (!O.on) return 0;
  const r = rng(O.seed),
    FK = fragmentKit(O.seed + 3, skew),
    H = HF.at;
  //
  const slope = (x, y, z, d) => {
    let m = 0;
    for (let i = 0; i < 4; i++) {
      const a = i * 0.785,
        dx = Math.cos(a) * d,
        dz = Math.sin(a) * d;
      m = Math.max(m, Math.abs(H(x + dx, z + dz) - y) / d, Math.abs(H(x - dx, z - dz) - y) / d);
    }
    return m;
  };
  const probe = (s, o) => {
    const [x0, z0, nx, nz] = rimAt(s),
      x = x0 + nx * o,
      z = z0 + nz * o,
      y = H(x, z);
    if (y < foot(s) + 3 || clear(x, z) < 0.5) return null;
    if (slope(x, y, z, 0.45) > 0.6) return null;
    let up = 0,
      down = 0,
      wx = 0,
      wz = 0;
    for (let k = 0; k < 8; k++)
      for (const d of [1.2, 2.5]) {
        const c = Math.cos(k * 0.785),
          q = Math.sin(k * 0.785),
          e = H(x + c * d, z + q * d) - y;
        if (e > up) {
          up = e;
          wx = c;
          wz = q;
        }
        if (-e > down) down = Math.min(10, -e);
      }
    return { x, y, z, s, nx, nz, up, down, wx, wz };
  };
  const got = [];
  const apart = (c, d) => !got.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < d && Math.abs(t.y - c.y) < 2);
  for (const [s, o, k] of SPOTS) {
    if (got.length >= O.clusters) break;
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 80; i++) {
      const c = probe(s + r.g() * 1.3, o + r.g() * 1.2);
      if (!c) continue;
      const q = ss(1, 4, c.down) + ss(0.4, 2, c.up) * 0.8 + c.y * 0.12;
      if (q > bq) {
        bq = q;
        best = c;
      }
    }
    if (best && apart(best, 2.5)) {
      best.k = k;
      got.push(best);
    }
  }
  const C = [];
  for (let i = 0; i < 6000; i++) {
    const c = probe(r.range(6, 52), r.range(-3, 6));
    if (!c || c.down < 1.5) continue;
    c.q = ss(0.5, 3, c.up) * 1.4 + ss(1.5, 4, c.down) * 0.6 + (noise3(c.x * 0.25, c.y * 0.25, c.z * 0.25) - 0.5) * 1.4;
    c.k = r.range(0.6, 1.1);
    C.push(c);
  }
  C.sort((a, b) => b.q - a.q);
  for (const c of C) {
    if (got.length >= O.clusters) break;
    if (apart(c, 3.5)) got.push(c);
  }
  //
  const ok = treads.filter((t) => t.room >= 0.25 && t.flat >= 0.4 && !(t.over > 0 && t.over < 0.8) && free(t, 0.9));
  const spill = [],
    d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const seat = (t, k) => {
    if (spill.length >= O.spill || spill.some((q) => d3(q, t) < 1.3) || got.some((q) => d3(q, t) < 1.8)) return false;
    const [ox, oz] = t.out[0] || t.out[1] ? t.out : [0, 1];
    let src = null,
      sd = 7;
    for (const c of got) {
      const d = Math.hypot(c.x - t.x, c.z - t.z);
      if (c.y - t.y > 0.8 && d < sd) {
        sd = d;
        src = c;
      }
    }
    if (src && !src.to) src.to = t;
    spill.push({
      x: t.x,
      y: t.y,
      z: t.z,
      s: t.x > -58 ? 45 : 20,
      nx: ox,
      nz: oz,
      up: 2,
      wx: -ox,
      wz: -oz,
      k,
      low: 1,
      room: t.room,
      under: H(t.x, t.z) > t.y + 0.8,
    });
    return true;
  };
  for (const [x, y, z, k] of SPILL) {
    const w = { x, y, z };
    const c = ok
      .filter((t) => d3(t, w) < 1.5)
      .map((t) => [t.room - d3(t, w) * 0.6, t])
      .sort((a, b) => b[0] - a[0]);
    for (const [, t] of c.slice(0, 8)) if (shows(t.x, t.y + 0.35, t.z) && seat(t, k)) break;
  }
  if (spill.length < O.spill) {
    const low = [];
    for (const t of ok) {
      if (t.room < 0.35 || !t.wall || t.hi < 1.5 || t.my > 0.98) continue;
      let src = 0;
      for (const c of got) {
        const d = Math.hypot(c.x - t.x, c.z - t.z);
        if (c.y - t.y > 1.2 && d < 6) src = Math.max(src, 1 - d / 6);
      }
      if (!src) continue;
      low.push([t.room * (0.5 + src + 0.15 * t.enc) * (0.7 + 0.6 * t.rnd), t]);
    }
    low.sort((a, b) => b[0] - a[0]);
    for (const [, t] of low) {
      if (spill.length >= O.spill) break;
      if (!spill.some((q) => d3(q, t) < 3) && shows(t.x, t.y + 0.35, t.z)) seat(t, 0.7);
    }
  }
  const under = spill.filter((c) => c.under),
    lo = under.length && below ? below(under) : HF;
  for (const c of spill) {
    c.g = c.under ? lo : HF;
    const y = c.g.at(c.x, c.z);
    if (Math.abs(y - c.y) < 0.5) {
      c.y = y;
      got.push(c);
    }
  }
  let n = 0;
  for (const c of got) {
    if (inPile(c.x, c.z, 0.8, c.y)) continue;
    const G = c.g || HF,
      H = G.at;
    const lk = parent(c.x, c.y, c.z),
      look = { ...lk, old: lk.body.map((v) => v * 0.8) },
      li = lightAt(c.x, c.y, c.z);
    RG.sky = li.sky;
    RG.bent0 = li.bent;
    const far = mix(1, O.far, ss(33, 40, c.s)),
      cnt = Math.round(O.per * c.k * (c.low ? 0.75 : 1) * r.range(0.6, 1.4)),
      age = r.range(0.3, 0.8);
    const len = r.range(0.9, 1.5) * Math.max(0.7, c.k) * far * O.spread,
      wid = r.range(0.45, 0.8) * far * O.spread,
      ct = O.tone * r.range(0.92, 1.08);
    //
    const ax = c.up > 0.8 ? [-c.wz, c.wx] : [c.nz, -c.nx];
    if (soil) soil(r, [c.x, c.y, c.z], 0.8 * far * (c.low ? 0.6 : c.k), lk.body, ax, G);
    const M = c.low
      ? O.max * (0.35 + 0.35 * c.k) * (0.75 + 0.4 * Math.min(1, c.room * 1.5))
      : O.max * mix(1, far, 0.6) * (0.8 + 0.2 * c.k);
    const list = [M * r.range(0.85, 1.1)];
    if (r() < (c.low ? 0.6 : 0.9)) list.push(M * r.range(0.55, 0.75));
    const nb = list.length;
    for (let i = 0; i < cnt; i++)
      list.push(Math.min(O.max * far * O.mid, O.min * far * Math.pow(1 - r() * 0.97, -O.skew)));
    const big = [],
      Hs = (x, z) => {
        let h = H(x, z);
        for (const b of big) {
          const t = solidTop(b, x, z);
          if (t > h) h = t;
        }
        return h;
      };
    list.forEach((R, i) => {
      const hero = i < nb;
      for (let t = 0; t < (hero ? 48 : c.low ? 6 : 3); t++) {
        if (hero && t && t % (c.low ? 8 : 12) === 0) R *= c.low ? 0.86 : 0.92;
        //
        const o = !hero && big.length && r() < 0.6 ? r.pick(big) : c,
          sp = (hero ? 0.5 : o === c ? 1 : 0.45) * (c.low ? 0.6 : 1);
        const a = r.g() * len * sp,
          b = r.g() * wid * (hero ? 0.6 : o === c ? 1 : 0.7) * (c.low ? 0.6 : 1);
        let x = o.x + ax[0] * a - ax[1] * b,
          z = o.z + ax[1] * a + ax[0] * b;
        //
        if (!hero && c.to && i % 3 === 0) {
          const u = r() * 0.8;
          x = mix(c.x, c.to.x, u) + r.g() * 0.25;
          z = mix(c.z, c.to.z, u) + r.g() * 0.25;
        }
        const y = H(x, z);
        if (Math.abs(y - c.y) > 0.9 || clear(x, z) < (c.low ? -0.8 : 0)) continue;
        if (hero && big.some((q) => Math.hypot(q.x - x, q.z - z) < (q.R + R) * 0.7)) continue;
        let ok = true;
        const rr = R * (hero ? (c.low ? 0.65 : 0.7) : c.low ? 0.5 : 0.8);
        for (let k = 0; k < 6 && ok; k++) {
          const d = H(x + Math.cos(k * 1.047) * rr, z + Math.sin(k * 1.047) * rr) - y;
          if (d < -R * (hero ? 0.6 : c.low ? 0.8 : 0.55) - 0.08 || d > R * (c.low ? 1.6 : 1.2) + 0.12) ok = false;
        }
        if (!ok) continue;
        const kind = hero
          ? i === 0
            ? 'slab'
            : r.pick(['slab', 'wedge', 'block'])
          : R < 0.12
            ? 'chip'
            : r.pick(['slab', 'block', 'wedge', 'slab']);
        const fr = hero ? slab(r, skew, i ? 1.25 : 1) : r.pick(FK[kind]);
        //
        const lean = hero ? r.range(i ? 0.4 : 0.3, c.low ? 0.8 : 0.6) : 0,
          la = r.g() * 0.6,
          bx = c.up > 0.8 ? -c.wx : c.nx,
          bz = c.up > 0.8 ? -c.wz : c.nz,
          lx = bx * Math.cos(la) - bz * Math.sin(la),
          lz = bx * Math.sin(la) + bz * Math.cos(la);
        const sol = rest(r, fr, R, x, z, hero ? H : Hs, {
          grad: G.grad(x, z, Math.max(0.2, R)),
          sink: O.sink * r.range(0.6, 1.4) * (hero ? 1.3 : 1),
          roll: hero ? 0 : 0.1,
          tilt: [r.g() * 0.15 + lx * lean, r.g() * 0.15 + lz * lean],
        });
        if (sol.top - sol.ground > R * 2.0) continue;
        if (hero) {
          emitSlab(RG, r, sol, look, {
            age: clamp(age + r.g() * 0.4),
            tone: ct * (i ? r.range(1.08, 1.22) : r.range(0.86, 1.04)),
          });
          big.push(sol);
          n++;
          break;
        }
        emit(RG, r, sol, look, {
          age: clamp(age + r.g() * 0.4),
          tone: ct * r.range(1 - O.vary, 1 + O.vary),
          cap: 1.3,
          soil: 0.35,
        });
        n++;
        break;
      }
    });
  }
  RG.sky = 1;
  RG.bent0 = [0, 1, 0];
  return n;
}
