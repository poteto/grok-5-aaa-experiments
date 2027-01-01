export const MAGIC = 0x31585456;

export function readContainer(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a packed texture file');
  const n = dv.getUint32(4, true),
    head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + n)));
  if (head.v > 2) throw new Error(`packed texture file needs a newer loader (format ${head.v})`);
  const body = u8.subarray(8 + n);
  return {
    head,
    blob: (i) => {
      const b = head.blobs[i];
      return body.subarray(b.o, b.o + b.n);
    },
  };
}

export const ROLES = {
  albedo: [
    'albedo',
    'basecolor',
    'basecolour',
    'base_color',
    'basecol',
    'diffuse',
    'diff',
    'color',
    'colour',
    'col',
    'alb',
    'albedotransparency',
    'a',
  ],
  normal: [
    'normal',
    'normals',
    'normalgl',
    'normal_gl',
    'nor_gl',
    'norgl',
    'nrm',
    'norm',
    'nor',
    'nmap',
    'normalmap',
    'bump',
    'n',
  ],
  normaldx: ['normaldx', 'normal_dx', 'nor_dx', 'nordx'],
  rough: ['roughness', 'rough', 'rgh', 'r'],
  gloss: ['gloss', 'glossiness', 'smoothness'],
  ao: ['ao', 'occlusion', 'ambientocclusion', 'ambient_occlusion', 'occ', 'cavity'],
  height: ['height', 'heightmap', 'displacement', 'disp', 'depth', 'h', 'relief'],
  metal: ['metalness', 'metallic', 'metal', 'mtl'],
  mask: ['mask', 'masks', 'msk', 'mask1'],
  mask2: ['mask2', 'coat', 'wetness', 'wet'],
  mask3: ['mask3'],
  alpha: ['alpha', 'opacity', 'coverage', 'cover', 'cutout', 'transparency'],
  orm: ['orm', 'arm', 'occlusionroughnessmetallic', 'occlusionroughnessmetalness'],
  rma: ['rma'],
  mra: ['mra'],
};
const LOOKUP = new Map();
for (const [r, names] of Object.entries(ROLES)) for (const n of names) LOOKUP.set(n.replace(/[^a-z0-9]/g, ''), r);
export const roleOf = (s) =>
  LOOKUP.get(
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ''),
  ) || null;

export const IMAGE_EXT =
  /\.(png|jpe?g|webp|avif|bmp|gif|tga|tiff?|exr|ppm|pgm|pnm|pam|pfm|npy|f32|f16|u8|u16|raw|bin|r8|r16|rgba|rgb)$/i;
const IGNORE =
  /(^|[_\-. ])(preview|compare|comparison|thumb|thumbnail|ref|reference|sheet|render|back|transmittance|transmission|swatch)([_\-. ]|$)/i;

export function classify(file) {
  const base = file.replace(/^.*[\\/]/, '');
  if (!IMAGE_EXT.test(base) || base.startsWith('.')) return null;
  let stem = base.replace(IMAGE_EXT, '');
  if (IGNORE.test(stem)) return null;
  stem = stem.replace(/[_\-. ](\d+k|\d{3,5}(x\d{3,5})?)$/i, '');
  const whole = roleOf(stem);
  if (whole) return { name: '', role: whole };
  const parts = stem.split(/[_\-. ]/);
  for (let k = Math.min(3, parts.length - 1); k >= 1; k--) {
    const tail = parts.slice(-k).join(''),
      role = roleOf(tail);
    if (role && tail.length > 1)
      return { name: stem.slice(0, stem.length - parts.slice(-k).join('_').length - 1), role };
  }
  return null;
}

const num = (...v) => {
  for (const x of v) {
    const y = Array.isArray(x) ? x[0] : x;
    if (typeof y === 'number' && isFinite(y)) return y;
  }
  return undefined;
};

export function normMeta(m = {}) {
  const o = { ...m };
  delete o.maps;
  delete o.textures;
  delete o.files;
  delete o.file;
  delete o.channels;
  const sz = m.sizeM ?? m.sizeMeters ?? m.size_m ?? m.metres ?? m.meters;
  if (sz !== undefined) {
    o.sizeM = num(sz);
    o.sizeY = Array.isArray(sz) && sz[1] ? sz[1] : o.sizeM;
  }
  let d = num(m.depthM, m.depth_m, m.heightM, m.heightMeters, m.reliefM, m.displacementM);
  const hr = m.heightRangeMeters || m.heightRange;
  if (d === undefined && Array.isArray(hr)) d = hr[1] - hr[0];
  if (d !== undefined) o.depthM = d;
  if (typeof m.wrap === 'string' || Array.isArray(m.wrap)) {
    o.address = /clamp/.test([].concat(m.wrap)[0]) ? 'clamp' : 'repeat';
    delete o.wrap;
  }
  if (typeof m.wrap === 'boolean') {
    o.address = m.wrap ? 'repeat' : 'clamp';
    delete o.wrap;
  }
  if (m.seamless === false || m.tileable === false) o.address ??= 'clamp';
  if (m.alphaCutoff !== undefined || m.cutoff !== undefined || m.alphaTest !== undefined)
    o.cutoff = num(m.cutoff, m.alphaCutoff, m.alphaTest) ?? 0.5;
  return scrub(o);
}
const ABS = /^(\/|file:|[A-Za-z]:\\)/;
function scrub(o) {
  if (Array.isArray(o))
    return o
      .filter((v) => !(typeof v === 'string' && ABS.test(v)))
      .map((v) => (v && typeof v === 'object' ? scrub(v) : v));
  const r = { ...o };
  for (const k in r) {
    const v = r[k];
    if (
      v === undefined ||
      /^(ref|refs|reference|references|compare|preview|source|src)$/i.test(k) ||
      (typeof v === 'string' && ABS.test(v))
    )
      delete r[k];
    else if (v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype))
      r[k] = scrub(v);
  }
  return r;
}

export function mapsOf(e) {
  const out = {};
  const src = e.maps || e.textures || e.files || e.images || e.channels;
  const take = (obj, strict) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const r = roleOf(k);
      if (!r) continue;
      if (typeof v === 'string' && (IMAGE_EXT.test(v) || !strict)) out[r] = v;
      else if (v && typeof v === 'object' && (v.file || v.path || v.src || v.url))
        out[r] = { ...v, file: v.file || v.path || v.src || v.url };
      else if (typeof v === 'number' && !strict) out[r] = v;
    }
  };
  take(src, false);
  if (!Object.keys(out).length) take(e, true);
  return out;
}

export function maskPlan(meta) {
  const d =
    meta.mask && typeof meta.mask === 'object'
      ? meta.mask
      : meta.masks && typeof meta.masks === 'object' && !Array.isArray(meta.masks)
        ? meta.masks
        : {};
  const desc = ['r', 'g', 'b', 'a'].map(
    (c, i) => d[c] ?? d[i] ?? (Array.isArray(meta.masks) ? meta.masks[i] : undefined),
  );
  const isMetal = (s) => typeof s === 'string' && /^metal/i.test(s.trim());
  const isAlpha = (s) => typeof s === 'string' && /^(alpha|opacity|coverage|cutout)$/i.test(s.trim());
  const plan = {},
    free = ['mask', 'mask2', 'mask3'];
  desc.forEach((s, i) => {
    if (isMetal(s)) plan.metal = i;
    else if (isAlpha(s)) plan.alpha = i;
    else if (i < 3 || s) {
      const r = free.shift();
      if (r) plan[r] = i;
    }
  });
  return { plan, desc };
}
