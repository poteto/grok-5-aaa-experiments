import { load, mkBuf } from '../core.js';

let P = null;

export function solution() {
  return (P ||= load(new URL('./light.bin', import.meta.url)).catch(() => null));
}

const h2f = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 5.96e-8 : s * (1 + m / 1024) * 2 ** (e - 15);
};

export function volumeTexture(d, V, data) {
  const [nx, ny, nz] = V.n,
    slabs = V.slabs || 6;
  const t = d.createTexture({ size: [nx, ny, nz * slabs], dimension: '3d', format: 'rgba16float', usage: 6 });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: nx * 8, rowsPerImage: ny }, [nx, ny, nz * slabs]);
  return t;
}

export function sampleVolume(V, data, p) {
  const [nx, ny, nz] = V.n,
    g = [0, 1, 2].map((k) => Math.min(V.n[k] - 1.001, Math.max(0, (p[k] - V.lo[k]) / V.cell - 0.5))),
    b = g.map(Math.floor),
    f = g.map((x, k) => x - b[k]);
  const out = { ind: [], dir: [], dirC: [], vis: 0 };
  for (let a = 0; a < (V.slabs || 6); a++) {
    const s = [0, 0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const o = [c & 1, (c >> 1) & 1, c >> 2],
        w = (o[0] ? f[0] : 1 - f[0]) * (o[1] ? f[1] : 1 - f[1]) * (o[2] ? f[2] : 1 - f[2]);
      const i = (((a * nz + b[2] + o[2]) * ny + b[1] + o[1]) * nx + b[0] + o[0]) * 4;
      for (let k = 0; k < 4; k++) s[k] += w * h2f(data[i + k]);
    }
    if (a < 6) {
      out.ind.push(s.slice(0, 3));
      out.dir.push(s[3]);
    } else {
      out.dirC.push(s.slice(0, 3));
      out.vis += s[3] / 6;
    }
  }
  return out;
}

const f = (x) => (+x).toFixed(5),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export function volumeWGSL(name, V, tex, smp) {
  const [nx, ny, nz] = V.n,
    S = V.slabs || 6;
  return `
fn ${name}Q(p: vec3f) -> vec3f { return clamp((p - ${v3(V.lo)}) / ${f(V.cell)}, vec3f(0.5), ${v3(V.n)} - 0.5); }
fn ${name}Ax(q: vec3f, a: i32) -> vec4f { return textureSampleLevel(${tex}, ${smp}, vec3f(q.xy, q.z + f32(a * ${nz})) / ${v3([nx, ny, nz * S])}, 0.0); }
fn ${name}Cube(p: vec3f, n: vec3f, o: i32) -> vec4f { let q = ${name}Q(p); let w = n * n;
  return ${name}Ax(q, o + select(1, 0, n.x > 0.0)) * w.x + ${name}Ax(q, o + select(3, 2, n.y > 0.0)) * w.y + ${name}Ax(q, o + select(5, 4, n.z > 0.0)) * w.z;
}
fn ${name}Ind(p: vec3f, n: vec3f) -> vec3f { return ${name}Cube(p, n, 0).rgb; }
fn ${name}Dir(p: vec3f, n: vec3f) -> vec3f { return ${S > 6 ? `${name}Cube(p, n, 6).rgb` : `vec3f(${name}Cube(p, n, 0).a)`}; }
fn ${name}Mean(p: vec3f) -> vec3f {
  let q = ${name}Q(p); var s = vec3f(0); for (var a = 0; a < 6; a++) { s += ${name}Ax(q, a).rgb; }
  return s / (6.0 * 3.14159265);
}
`;
}

export function irradiance(l, p) {
  let c = l.pos;
  if (l.axis && l.len) {
    const s = Math.max(
      -l.len / 2,
      Math.min(l.len / 2, (p[0] - c[0]) * l.axis[0] + (p[1] - c[1]) * l.axis[1] + (p[2] - c[2]) * l.axis[2]),
    );
    c = c.map((x, k) => x + l.axis[k] * s);
  }
  const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]],
    d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
    dl = Math.sqrt(d2) || 1e-5;
  let a = 1 / (d2 + l.r * l.r);
  if (l.dir) {
    const cs = (d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]) / dl;
    if (l.cone) {
      const co = Math.cos(l.cone),
        ci = Math.cos(l.inner ?? l.cone / 2),
        t = Math.min(1, Math.max(0, (cs - co) / (ci - co)));
      a *= (l.spill || 0) + (1 - (l.spill || 0)) * t * t * (3 - 2 * t);
    } else a *= Math.max(0, cs);
  }
  if (l.reach) {
    const x = d2 / (l.reach * l.reach);
    a /= 1 + x * x;
  }
  return l.I.map((x) => x * a);
}

export const radiance = (l) => {
  const area = l.axis && l.len ? l.len * Math.max(0.03, 2 * (l.size || l.r)) : Math.PI * (l.size || l.r) ** 2;
  return l.I.map((x) => x / area);
};
export const packLights = (d, L) =>
  mkBuf(
    d,
    new Float32Array(
      L.flatMap((l) => [
        ...l.pos,
        l.r,
        ...l.I,
        l.size || l.r,
        ...(l.dir || [0, -1, 0]),
        l.dir ? (l.cone ? Math.cos(l.cone) : -3) : -2,
        l.cone ? Math.cos(l.inner ?? l.cone / 2) : -1,
        l.reach || 0,
        l.spill || 0,
        0,
        ...(l.axis || [1, 0, 0]),
        l.axis && l.len ? l.len / 2 : 0,
      ]),
    ),
  );
