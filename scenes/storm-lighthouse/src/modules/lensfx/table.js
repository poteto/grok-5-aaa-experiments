const HEAD = 8;

export const packedAhead = new WeakMap();
export function tableOf(half, NN) {
  const t = packedAhead.get(half) || packTable(half, NN);
  packedAhead.delete(half);
  return t;
}

export function packTable(half, NN) {
  const n = half.byteLength / 32,
    G = n / 32;
  const U = ArrayBuffer.isView(half) ? new Uint32Array(half.buffer, half.byteOffset, n * 8) : new Uint32Array(n * 8);
  const out = new Uint32Array(HEAD + n * 7),
    tmp = new Uint32Array(n);
  out[0] = n / NN;
  for (let i = 0; i < n; i++) {
    out[HEAD + i * 2] = U[i * 8];
    out[HEAD + i * 2 + 1] = U[i * 8 + 1];
  }
  let at = HEAD + n * 2;
  const plane = (k) => {
    out[2 + k] = at;
    let live = 0;
    for (let i = 0; i < n; i++) if (tmp[i] !== 0) live++;
    if (live + G * 2 >= n) {
      out.set(tmp, at);
      at += n;
      return;
    }
    out[1] |= 1 << k;
    let w = at + G * 2;
    for (let g = 0, i = 0; g < G; g++) {
      let m = 0;
      out[at + g * 2 + 1] = w;
      for (let b = 0; b < 32; b++, i++) {
        const v = tmp[i];
        if (v !== 0) {
          m |= 1 << b;
          out[w++] = v;
        }
      }
      out[at + g * 2] = m;
    }
    at = w;
  };
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < n; i++) tmp[i] = U[i * 8 + 2 + k];
    plane(k);
  }
  for (let i = 0; i < n; i++) tmp[i] = (U[i * 8 + 5] & 0xffff) | (U[i * 8 + 7] << 16);
  plane(3);
  for (let i = 0; i < n; i++) tmp[i] = U[i * 8 + 7] >>> 16;
  plane(4);
  return out.subarray(0, at);
}

export const tableWGSL = (NN, all) =>
  /* wgsl */ `
@group(0) @binding(1) var<storage, read> TLB: array<u32>;
fn tlN9() -> i32 { return i32(TLB[0]); }
fn tlV(a: u32, b: u32) -> vec4f { return vec4f(unpack2x16float(a), unpack2x16float(b)); }
fn tlA(i: u32) -> vec4f { return tlV(TLB[${HEAD}u + i * 2u], TLB[${HEAD + 1}u + i * 2u]); }
` +
  (all
    ? /* wgsl */ `
fn tlW(k: u32, i: u32) -> u32 {
  let at = TLB[2u + k];
  if ((TLB[1] & (1u << k)) == 0u) { return TLB[at + i]; }
  let g = at + (i >> 5u) * 2u; let m = TLB[g]; let b = 1u << (i & 31u);
  if ((m & b) == 0u) { return 0u; }
  return TLB[TLB[g + 1u] + countOneBits(m & (b - 1u))];
}
fn tlCell(f: i32, q: i32, l: i32) -> vec4f {
  let i = u32(f * ${NN} + q);
  if (l == 0) { return tlA(i); }
  if (l == 1) { return tlV(tlW(0u, i), tlW(1u, i)); }
  let c = tlW(3u, i);
  if (l == 2) { return tlV(tlW(2u, i), c & 0xffffu); }
  return tlV(0u, (c >> 16u) | (tlW(4u, i) << 16u));
}`
    : `fn tlCell(f: i32, q: i32, l: i32) -> vec4f { return tlA(u32(f * ${NN} + q)); }`);
