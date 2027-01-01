import { WINGS } from '../../world/focus/creature/kit/creature/source.js';
import { anatomy } from '../../world/focus/creature/kit/creature/skeleton.js';
import { wingRig } from '../../world/focus/creature/kit/creature/wingrig.js';
import { buildMesh, parseMesh } from '../../world/focus/creature/kit/creature/mesh.js';
import { buildForm } from '../../world/j8/wing/form.js';
import { coverOf, levels } from '../../world/j8/wing/mesh.js';
export async function buildBody({ id, wing, buf, blob }) {
  const W = WINGS[id];
  const img = wing ? await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) : null;
  const S = anatomy(id, W),
    M = parseMesh(buf),
    { box, rect } = W.fore;
  S.uvk = (rect[2] - rect[0]) / (box[2] - box[0]);
  if (S.L.hero) S.rig = wingRig(W, M, S.hinge);
  const out = { hi: buildMesh(S, W, M, true), lo: buildMesh(S, W, M, false), wing: null };
  if (wing) {
    const { gw, gh, edge } = wing;
    const c = new OffscreenCanvas(gw, gh),
      x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, gw, gh);
    img.close();
    const d = x.getImageData(0, 0, gw, gh).data,
      src = new Float32Array(gw * gh);
    for (let i = 0; i < src.length; i++) src[i] = d[i * 4] / 255;
    const g = out.hi.geometry,
      F = buildForm(src, gw, gh, W, coverOf(g));
    out.wing = { F: { W: F.W, H: F.H, map: F.map, stats: F.stats }, M: levels(g, F.at, edge) };
  }
  return out;
}
