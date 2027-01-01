import { ROOM } from './room.js';

export const SPANS = 12,
  UNIT = 0.004,
  FREE = 255;
export const GRID = { cell: 0.3, lo: [-12, -5.4, -12], dim: [80, 32, 100] };
export const GROUND_N = 64,
  GROUND_CELL = 0.75;

const B64 = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]));
function unbase(s) {
  const n = s.replace(/=+$/, '').length,
    o = new Uint8Array((n * 3) >> 2);
  let acc = 0,
    bits = 0,
    j = 0;
  for (let i = 0; i < n; i++) {
    acc = ((acc << 6) | B64.get(s[i])) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      o[j++] = (acc >> bits) & 255;
    }
  }
  return o;
}
const bytes = (s) => {
  if (s instanceof Uint8Array) return s;
  if (ArrayBuffer.isView(s)) return new Uint8Array(s.buffer, s.byteOffset, s.byteLength);
  return unbase(s);
};

export function cellOf(G, x, y, z) {
  const i = Math.floor((x - G.lo[0]) / G.cell),
    j = Math.floor((y - G.lo[1]) / G.cell),
    k = Math.floor((z - G.lo[2]) / G.cell);
  if (i < 0 || j < 0 || k < 0 || i >= G.dim[0] || j >= G.dim[1] || k >= G.dim[2]) return -1;
  return (k * G.dim[1] + j) * G.dim[0] + i;
}

export function roomLookup(R = ROOM) {
  if (!R) return () => null;
  const c = bytes(R.cells),
    cells = new Uint32Array(c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength)),
    room = bytes(R.room);
  const at = new Map();
  for (let i = 0; i < cells.length; i++) at.set(cells[i], i);
  return (x, y, z) => {
    const i = at.get(cellOf(R, x, y, z));
    return i === undefined ? null : room.subarray(i * SPANS, i * SPANS + SPANS);
  };
}

export function putRoom(look, out, o, x, y, z) {
  const r = look(x, y, z);
  if (r) out.set(r, o);
  else out.fill(FREE, o, o + SPANS);
}

export function spanAt(t, duration = 30) {
  const u = Math.max(0, Math.min(SPANS - 1e-4, (t / duration) * SPANS)),
    i = Math.floor(u),
    f = u - i;
  const j = f < 0.5 ? Math.max(0, i - 1) : Math.min(SPANS - 1, i + 1);
  const d = Math.abs(f - 0.5) * 2;
  return [i, j, Math.max(0, Math.min(1, (d - 0.4) / 0.5))];
}

export function groundGrid(W) {
  const n = GROUND_N,
    a = new Float32Array(n * n).fill(-1e4),
    fn = W?.ground || W?.height,
    p = W?.perch?.position;
  if (!fn || !p) return { a, x0: 0, z0: 0, on: 0 };
  const x0 = p[0] - (n / 2) * GROUND_CELL,
    z0 = p[2] - (n / 2) * GROUND_CELL;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let h = -1e4;
      for (const [dx, dz] of [
        [0, 0],
        [0.4, 0.4],
        [-0.4, 0.4],
        [0.4, -0.4],
        [-0.4, -0.4],
      ]) {
        const v = fn.call(W, x0 + (i + dx) * GROUND_CELL, z0 + (j + dz) * GROUND_CELL);
        if (Number.isFinite(v)) h = Math.max(h, v);
      }
      a[j * n + i] = h;
    }
  return { a, x0, z0, on: 1 };
}

export const ROOMW = /* wgsl */ `
struct gb_C { s: vec4f, g: vec4f, w: vec4f, h: array<vec4f, ${(GROUND_N * GROUND_N) / 4}> };
@in uniform gb_c: gb_C;

fn gb_byte(r: vec3u, i: u32) -> f32 {
  let b = (r[i >> 2u] >> ((i & 3u) * 8u)) & 255u; return select(f32(b) * ${UNIT}, 1.1, b == 255u);
}
fn gb_room(r: vec3u) -> f32 {
  let a = gb_byte(r, u32(gb_c.s.x)); let b = gb_byte(r, u32(gb_c.s.y));
  return mix(a, min(a, b), gb_c.s.z);
}
fn gb_gh(i: i32, j: i32) -> f32 {
  let k = u32(clamp(j, 0, ${GROUND_N - 1}) * ${GROUND_N} + clamp(i, 0, ${GROUND_N - 1})); return gb_c.h[k >> 2u][k & 3u];
}

fn gb_above(p: vec3f, d: vec3f) -> f32 {
  if (gb_c.g.w <= 0.0) { return 1.0; }
  let q = (p.xz - gb_c.g.xy) * gb_c.g.z;
  if (any(q < vec2f(0)) || any(q > vec2f(${GROUND_N - 1}.0))) { return 1.0; }
  let c = vec2i(floor(q)); let f = fract(q);
  let g = mix(mix(gb_gh(c.x, c.y), gb_gh(c.x + 1, c.y), f.x), mix(gb_gh(c.x, c.y + 1), gb_gh(c.x + 1, c.y + 1), f.x), f.y);
  let gap = p.y - g - gb_c.s.w;

  var k = smoothstep(0.0, 0.35, gap);
  if (d.y < 0.0) { k = min(k, sat(gap / -d.y)); }
  return k;
}
fn gb_hold(h: f32, room: f32) -> f32 { return select(h, min(h, room), h > 0.0); }
`;
