import { norm, cross, sub, len } from './mesh.js';
import { gust } from '../fx/wind.js';
import { flareAt, flarePower } from '../fx/flare.js';

export const LOOK = {
  exposure: 2.25,
  gain: { key: 5.2, stall: 2.5, neon: 3.5, holo: 1.2, street: 1.2, fire: 1, fill: 1.2 },
  reach: { stall: 2.4, neon: 5, street: 6, fill: 3.5 },
  bounce: 0.22,
  emitBounce: 0.5,
  sky: [0.006, 0.008, 0.012],
  fog: 0.0075,
  fogG: 0.55,
  fogGain: 1.6,
  aperture: 0.0028,
  bloom: 0.13,
  vignette: 0.3,
  sat: 1.0,
  steam: 1.35,
  fire: 1.0,
};

export const GRADE = { wb: [0.97, 1.0, 1.15], contrast: 1.32 };

export const exposureAt = (look, t) =>
  look.exposure *
  (1.02 -
    (look.expDrop ?? 0.08) * Math.min(1, Math.max(0, (globalThis.__calmDrift ? globalThis.__calmDrift(t) : t) / 8)));
export const MAXL = 96,
  LF = 20,
  MAXV = 16,
  VFL = 12;
const val = (x, t) => (typeof x === 'function' ? x(t) : (x ?? 1));
export const emitPos = (e, t) => (e.at ? e.at(t) : e.pos);
export const emitStr = (e, t) => val(e.strength, t);

export function allLights(S) {
  const L = S.lights.slice();
  for (const e of S.emitters)
    if (e.kind === 'fire')
      L.push({
        pos: emitPos(e, 0),
        at: e.at,
        color: [1.0, 0.45, 0.13],
        power: 1.2 * (e.light ?? 1),
        keep: true,
        radius: 0.15,
        role: 'fire',
        anim: e.flares ? (t) => Math.min(emitStr(e, t), 0.1) + 1.1 * flarePower(e.flares, t) : (t) => emitStr(e, t),
        lift: 0.25,
      });
  for (const h of S.holos)
    if (h.spill !== 0)
      L.push({
        pos: h.pos.map((c, i) => c + h.dir[i] * 0.3),
        dir: h.dir,
        size: h.size,
        color: h.light || [0.3, 0.7, 1.0],
        power: (h.gain ?? 1) * 12 * (h.spill ?? 1),
        role: 'holo',
      });
  if (L.length <= MAXL) return L;
  const rank = (l) => (l.keep || l.role === 'key' || l.role === 'fill' ? 1e9 : l.power * (LOOK.gain[l.role] ?? 1));
  const keep = new Set([...L].sort((a, b) => rank(b) - rank(a)).slice(0, MAXL));
  return L.filter((l) => keep.has(l));
}

export function packLights(L, t, look = LOOK, out = new Float32Array(MAXL * LF)) {
  L.forEach((l, i) => {
    const o = i * LF,
      g = (look.gain[l.role] ?? 1) * l.power * (l.anim ? l.anim(t) : 1) * Math.PI;
    const p = l.at ? l.at(t) : l.pos;
    const d = norm(l.dir || [0, -1, 0]);
    let r = l.radius || 0.05,
      type = 0,
      U = [0, 0, 0],
      V = [0, 0, 0],
      area = 0;
    if (l.size) {
      type = 1;
      const up = Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
      const u = norm(cross(up, d)),
        v = cross(d, u);
      U = u.map((c) => (c * l.size[0]) / 2);
      V = v.map((c) => (c * l.size[1]) / 2);
      area = l.size[0] * l.size[1];
      r = Math.sqrt(area / Math.PI);
    } else {
      if (l.cone) type = 2;
      area = l.reach ?? look.reach?.[l.role] ?? 0;
    }
    const co = l.cone ? Math.cos(l.cone) : -2,
      ci = l.cone ? Math.cos(l.cone * 0.6) : -1;
    out.set(
      [
        p[0],
        p[1] + (l.lift || 0),
        p[2],
        r,
        l.color[0] * g,
        l.color[1] * g,
        l.color[2] * g,
        type,
        d[0],
        d[1],
        d[2],
        co,
        U[0],
        U[1],
        U[2],
        area,
        V[0],
        V[1],
        V[2],
        ci,
      ],
      o,
    );
  });
  return out;
}

export function packVolumes(S, t, look = LOOK, out = new Float32Array(MAXV * VFL)) {
  out.fill(0);
  S.emitters.slice(0, MAXV).forEach((e, i) => {
    const k = e.kind === 'fire' ? 1 : e.kind === 'smoke' ? 2 : 0;
    let p = emitPos(e, t);
    if (e.at && k !== 1) {
      const a = [0, 0, 0];
      for (let j = 0; j < 8; j++) {
        const q = e.at(Math.max(0, t - j * 0.12));
        for (let c = 0; c < 3; c++) a[c] += q[c] / 8;
      }
      p = a;
    }
    let s0 = emitStr(e, t);
    if (k !== 1 && typeof e.strength === 'function' && !e.burst) {
      s0 = 0;
      for (let j = 0; j < 8; j++) s0 += emitStr(e, Math.max(0, t - j * 0.12)) / 8;
      s0 = 0.25 + 0.5 * s0;
    }
    if (k !== 1 && !e.burst && (e.radius || 0.15) < 0.1) s0 *= 0.35;
    if (k === 1 && e.flares) {
      const q = flareAt(e.flares, t),
        sc = (e.height || 0.6) / 0.62;
      out.set(
        [
          p[0],
          p[1],
          p[2],
          e.radius || 0.15,
          Math.max(0.002, s0 * look.fire),
          e.height || 0.6,
          3,
          i * 0.173 + 0.11,
          q ? q[0] : -1,
          q ? q[1] * look.fire * (look.flare ?? 0.7) : 0,
          q ? q[2] : 0,
          sc * (look.flareScale ?? 0.9),
        ],
        i * VFL,
      );
      return;
    }
    const s = s0 * (k === 1 ? look.fire : look.steam);
    const g = 0.6 + 0.6 * gust(t - 0.3, p[2]),
      w = e.wind || S.layout.wind;
    out.set(
      [
        p[0],
        p[1],
        p[2],
        e.radius || 0.15,
        e.burst && k !== 1 ? 1 : s,
        e.height || (k === 1 ? 0.22 : 1.6),
        k,
        i * 0.173 + 0.11,
        w[0] * g,
        w[1],
        w[2] * g,
        e.burst && k !== 1 ? 1 : 0,
      ],
      i * VFL,
    );
  });
  return out;
}

export function packHolos(S, out = new Float32Array(80)) {
  S.holos.slice(0, 4).forEach((h, i) => {
    const d = norm(h.dir),
      u = norm(cross([0, 1, 0], d)),
      v = cross(d, u);
    const [bl, , tr] = h.uv;
    out.set(
      [
        ...h.pos,
        h.swim ?? 1,
        ...u.map((c) => (c * h.size[0]) / 2),
        0,
        ...v.map((c) => (c * h.size[1]) / 2),
        0,
        ...h.color,
        h.gain ?? 1,
        bl[0],
        tr[1],
        tr[0],
        bl[1],
      ],
      i * 20,
    );
  });
  return out;
}

export function shelterMap(S) {
  const W = 128,
    H = 256,
    a = new Float32Array(W * H),
    b = new Uint8Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = -16 + (i + 0.5) / 4,
        z = -48 + (j + 0.5) / 4;
      for (const r of S.roofs)
        if (
          x > Math.min(r.x0, r.x1) &&
          x < Math.max(r.x0, r.x1) &&
          z > Math.min(r.z0, r.z1) &&
          z < Math.max(r.z0, r.z1)
        ) {
          a[j * W + i] = 1;
          break;
        }
    }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let s = 0;
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++)
          s += a[Math.min(H - 1, Math.max(0, j + y)) * W + Math.min(W - 1, Math.max(0, i + x))];
      b[j * W + i] = (s / 25) * 255;
    }
  return b;
}
export function shelterTexture(d, S) {
  const t = d.createTexture({
    size: [128, 256],
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  d.queue.writeTexture({ texture: t }, shelterMap(S), { bytesPerRow: 128 }, [128, 256]);
  return t;
}

export const GRID = { min: [-7, 0, -42], cell: 0.5, dim: [32, 18, 104] };
export const enc8 = (v) => Math.round(255 * Math.min(1, Math.sqrt(Math.max(0, v) / 8)));

export function packHistory(S, t, look = LOOK, out = new Float32Array(MAXV * 8)) {
  S.emitters.slice(0, MAXV).forEach((e, i) => {
    if (!e.burst || e.kind === 'fire') return;
    for (let j = 0; j < 8; j++) {
      let a = 0;
      for (let q = -1; q <= 1; q++) a += emitStr(e, t - j * 0.25 + q * 0.08);
      out[i * 8 + j] = (a / 3) * look.steam;
    }
  });
  return out;
}
