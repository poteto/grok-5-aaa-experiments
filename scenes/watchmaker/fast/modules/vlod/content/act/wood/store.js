const TILE = 16;
export const FLAT_A = [128, 128, 85, 85],
  FLAT_B = [85, 85, 128, 0];
const differs = (px, i, flat, tol) =>
  Math.abs(px[i] - flat[0]) > tol ||
  Math.abs(px[i + 1] - flat[1]) > tol ||
  Math.abs(px[i + 2] - flat[2]) > tol ||
  Math.abs(px[i + 3] - flat[3]) > tol;
export function packMaps(a, b, w, h) {
  const tw = Math.ceil(w / TILE),
    th = Math.ceil(h / TILE),
    list = [];
  for (let j = 0; j < th; j++)
    for (let i = 0; i < tw; i++) {
      let any = false;
      for (let y = j * TILE; y < Math.min(h, j * TILE + TILE) && !any; y++)
        for (let x = i * TILE; x < Math.min(w, i * TILE + TILE); x++) {
          const o = (y * w + x) * 4;
          if (differs(a, o, FLAT_A, 1) || differs(b, o, FLAT_B, 1)) {
            any = true;
            break;
          }
        }
      if (any) list.push(j * tw + i);
    }
  const n = list.length * TILE * TILE,
    out = new Uint8Array(n * 8);
  [a, b].forEach((px, m) => {
    for (let c = 0; c < 4; c++) {
      let o = (m * 4 + c) * n;
      for (const t of list) {
        const x0 = (t % tw) * TILE,
          y0 = Math.floor(t / tw) * TILE;
        for (let y = 0; y < TILE; y++) {
          let prev = 0;
          for (let x = 0; x < TILE; x++) {
            const v = px[(Math.min(h - 1, y0 + y) * w + Math.min(w - 1, x0 + x)) * 4 + c];
            out[o++] = (v - prev) & 255;
            prev = v;
          }
        }
      }
    }
  });
  return { tiles: new Uint32Array(list), bytes: out };
}
function filled(w, h, flat) {
  const px = new Uint8Array(w * h * 4);
  new Uint32Array(px.buffer).fill(new Uint32Array(new Uint8Array(flat).buffer)[0]);
  return px;
}
export function unpackMaps({ tiles, bytes }, w, h) {
  const tw = Math.ceil(w / TILE),
    n = tiles.length * TILE * TILE;
  return [FLAT_A, FLAT_B].map((flat, m) => {
    const px = filled(w, h, flat);
    for (let c = 0; c < 4; c++) {
      let o = (m * 4 + c) * n;
      for (let q = 0; q < tiles.length; q++) {
        const t = tiles[q],
          x0 = (t % tw) * TILE,
          y0 = Math.floor(t / tw) * TILE;
        for (let y = 0; y < TILE; y++) {
          let v = 0;
          const row = (y0 + y) * w + x0,
            inside = y0 + y < h;
          for (let x = 0; x < TILE; x++) {
            v = (v + bytes[o++]) & 255;
            if (inside && x0 + x < w) px[(row + x) * 4 + c] = v;
          }
        }
      }
    }
    return px;
  });
}
export function stampOf(parts) {
  const s = JSON.stringify(parts);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
