export const CH = 32;
export const CHUNK_W = 8;
export const WOOD_W = 8;
export const LIMB_W = 8;
export const SPECIES_ID = { birch: 0, alder: 1, rowan: 2, pine: 3, aspen: 4, leaflet: 5 };
export const NVAR = 4,
  LEAF_TILE = 256;

export function unpack(buf) {
  const n = new Uint32Array(buf, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = Math.ceil((4 + n) / 16) * 16;
  const get = (b, T = Uint32Array) => new T(buf, base + b[0], b[1] / T.BYTES_PER_ELEMENT);
  return { head, get };
}
