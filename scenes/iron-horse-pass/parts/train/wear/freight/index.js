//
//
import { readSections, decodeImage, texBinding } from '../../hero/kit.js';
import { CSLOPE, SCAR, LREF, LDIV, LABS } from './map.js';

export const TUNE = { on: 1, relief: 1.3, far: 3.0, fill: 1.7 };
let DEV = false,
  ready = false;
const TK = Object.keys(TUNE);
const U = (k) => {
  const i = TK.indexOf(k);
  if (i < 0) throw new Error(k);
  return DEV ? `wfU[${i >> 2}].${'xyzw'[i & 3]}` : `(${TUNE[k].toFixed(3)})`;
};
const f = (v) => (+v).toFixed(4);

function texture(dev, imgs) {
  const w = imgs[0].width,
    h = imgs[0].height,
    n = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const tex = dev.createTexture({
    size: [w, h, imgs.length],
    format: 'rgba8unorm',
    mipLevelCount: n,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  imgs.forEach((im, k) => {
    let src = im,
      W = w,
      H = h;
    for (let m = 0; m < n; m++) {
      if (m) {
        const c = new OffscreenCanvas(W, H),
          x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(src, 0, 0, W, H);
        src = c;
      }
      dev.queue.copyExternalImageToTexture({ source: src }, { texture: tex, mipLevel: m, origin: [0, 0, k] }, [W, H]);
      W = Math.max(1, W >> 1);
      H = Math.max(1, H >> 1);
    }
  });
  return tex;
}

export async function load(ctx, dev) {
  ready = false;
  DEV = !!(ctx.param && +ctx.param('wflive', 0));
  const S = await readSections('train-wear-freight-surf.bin');
  if (!S) return null;
  const im = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => decodeImage(S(i, Uint8Array))));
  const a = texture(dev, im.slice(0, 4)),
    b = texture(dev, im.slice(4, 5)),
    c = texture(dev, im.slice(5));
  const bindings = [texBinding(38, a), texBinding(39, b), texBinding(41, c)],
    res = [a, b, c];
  if (DEV) {
    const ub = dev.createBuffer({ size: TK.length * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    globalThis.wfTune = (o) => {
      Object.assign(TUNE, o);
      dev.queue.writeBuffer(
        ub,
        0,
        Float32Array.from(TK, (k) => TUNE[k]),
      );
    };
    globalThis.wfTune({});
    bindings.push({
      layout: { binding: 40, visibility: 2, buffer: { type: 'uniform' } },
      entry: { binding: 40, resource: { buffer: ub } },
    });
    res.push(ub);
  }
  ready = true;
  return { bindings, res };
}

//
const COVERS = [
  [0.175, 0.142, 0.1],
  [0.2, 0.172, 0.135],
  [0.23, 0.208, 0.172],
  [0.155, 0.145, 0.105],
];

const cloth = (o) => o.has(20) && !o.loco,
  wood = (o) => o.has(7),
  logs = (o) => o.has(14);
const LUM = 'vec3f(0.2126, 0.7152, 0.0722)';
const gate = (s) => (DEV ? `if (${U('on')} > 0.5) {${s}}` : s);

export const help = (o) =>
  !ready || !(cloth(o) || wood(o) || logs(o))
    ? ''
    : /* wgsl */ `
@group(1) @binding(38) var wfC: texture_2d_array<f32>;
@group(1) @binding(39) var wfT: texture_2d_array<f32>;
@group(1) @binding(41) var wfL: texture_2d_array<f32>;
${DEV ? `@group(1) @binding(40) var<uniform> wfU: array<vec4f, ${TK.length / 4}>;` : ''}
`;

/*
 */
export const livery = (o) =>
  !ready || !wood(o)
    ? ''
    : /* wgsl */ `
  { var C = textureSampleLevel(wfL, smc, uv, layer, max(lod - ${f(Math.log2(LDIV))}, 0.0)).rgb;
    if (layer == 2) { C = textureSampleGrad(wfL, sm, uv, 2, vec2f(px * 0.0755 / nv, 0.0), vec2f(0.0, px * 0.0649)).rgb; }
    alb = mix(alb, C * C * select(max(dot(alb, ${LUM}), 0.01) / ${f(LREF)}, ${f(LABS)}, layer == 2), ${U('on')});}`;

const clothPre = () => /* wgsl */ `
  if (frOn > 0.5 && i.bi.y >= 2u) {
    let sid = i.mat.w;
    var cv = array(${COVERS.map((c) => `vec3f(${c.join(', ')})`).join(', ')}); let col = cv[min(sid, 3u)];
    let SH = frSheet(sid).xy; let q = i.uv.zw; let qx = frUx.zw; let qy = frUy.zw;
    // creases lose contrast in the mips, so they are driven harder from afar
    let kf = smoothstep(0.006, 0.03, px); let kv = smoothstep(0.025, 0.045, px); let kg = mix(1.0, ${U('far')}, kf) * (1.0 - 0.3 * kv);
    let t = textureSampleGrad(wfC, smc, q / SH, i32(sid), qx / SH, qy / SH).rgb;
    let g = (t.xy - 0.502) * ${f(2 * CSLOPE)} * kg;
    let tone = max(1.0 + (t.z * 2.0 - 1.0) * mix(1.0, 1.6 - 0.5 * kv, kf), 0.2);
    let c1 = cross(frDy, ng); let c2 = cross(ng, frDx);
    let T = normalize(c1 * qx.x + c2 * qy.x + 1e-20); let Bt = normalize(c1 * qx.y + c2 * qy.y + 1e-20);
    // screen y runs down, so this frame points against u and v; seen from behind, frame and relief both turn over
    let d = T * g.x + Bt * g.y;
    s.n = normalize(s.n + d);
    s.gn = normalize(s.n + rlSunDir() * 0.35);
    // carry the relief under frontal sun and in shade
    let r = clamp(dot(d, normalize(rlSunDir() + vec3f(0.0, 0.6, 0.0))) * ${U('relief')}, -0.5, 0.35);
    let brass = step(0.2, s.f0.r);
    s.shade = mix(s.shade, 1.0, 0.25) * (1.0 + r); s.ao = mix(s.ao, 1.0, 0.5) * (1.0 + r);
    let a = mix(s.albedo * 1.5, col * select(1.0, 0.85, frBack > 0.5), 0.8) * tone;
    s.albedo = mix(a, s.albedo, brass);
    frTr *= 1.4;
  } else if (i.bi.y >= 2u && mid == 20u && sub == 5u) { s.albedo *= select(0.6, 0.9, i.bi.y == 7u); }`;

const logPre = () => /* wgsl */ `
  if (i.bi.y >= 2u && mid == 14u && sub == 0u) {
    let h = fract(f32(i.mat.w) * 0.618); let h2 = fract(h * 5.7);
    // each tier of the pile has its own kind, so that neighbours differ: dark fir, a trunk stripped over half its
    // length, grey weathered pine, brown spruce with a few strips
    let ctr = lp.yz - i.uv.zw - vec2f(1.27, 0.0);
    let kind = u32(step(0.53, ctr.x) + step(1.01, ctr.x) + step(1.58, ctr.x));
    var own = vec3f(0.08, 0.05, 0.037); var th = 0.8; var run = vec3f(0.0); var wood = vec3f(0.32, 0.215, 0.135);
    switch kind {
      case 0u: { run = vec3f(-3.5, 1.8, 0.32); }
      case 1u: { own = vec3f(0.1, 0.066, 0.048); th = 0.7; run = vec3f(-7.5, 3.2, 0.42); }
      case 2u: { own = vec3f(0.145, 0.135, 0.124); th = 0.8; run = vec3f(-4.0, 2.2, 0.35); wood = vec3f(0.27, 0.23, 0.19); }
      default: { own = vec3f(0.11, 0.075, 0.055); th = 0.72; run = vec3f(-8.5, 2.0, 0.4); }
    }
    let l = dot(s.albedo, ${LUM});
    var a = own * (0.85 + 0.3 * h) * clamp(l / 0.1, 0.7, 1.3);
    let S = vec2f(${f(SCAR[0] * 0.35)}, ${f(SCAR[1] * 0.5)});
    // filtered along the true footprint, so strips and furrows hold when the trunk is seen end on
    let t = textureSampleGrad(wfT, sm, i.uv.xy / S + vec2f(h * 7.0, h2 * 3.0), 0, wfUx / S, wfUy / S).rgb;
    // bark stripped along one stretch of the exposed flank
    let kf = smoothstep(0.01, 0.05, px);
    let flank = smoothstep(-0.3, 0.5, dot(normalize(i.uv.zw + 1e-5), normalize(vec2f(0.35, sign(ctr.y)))));
    let along = 1.0 - smoothstep(run.y * 0.5, run.y * 1.4, abs(lp.x - run.x + (h - 0.5) * 2.0));
    th -= run.z * along * mix(0.6, 1.0, flank) + 0.05 * kf;
    let bare = smoothstep(th, th + 0.06 + 0.08 * kf, t.x);
    let rim = smoothstep(th - 0.15, th, t.x) * (1.0 - bare);
    let kb = (0.8 + 0.4 * fract(h * 9.1)) * (1.0 - bare) * (0.75 + 0.8 * kf);
    a *= clamp(1.0 + (t.y - 0.55) * 1.6 * kb, 0.25, 2.0) * (1.0 - 0.5 * rim);
    a = mix(a, wood * t.z * 2.0, bare * 0.92);
    // matte, so that grazing sheen does not wash the pattern out
    s.albedo = a; s.rough = 1.0; s.f0 *= 0.5;
    s.ao *= 1.0 - 0.35 * (1.0 - t.y) * min(kb, 1.0);
  }`;

//
const carPre =
  () => `if (i.bi.y == 5u && mid == 7u && i.bi.x == i.bi.z) { s.n = normalize(mix(s.n, ng, 0.6)); s.ao = mix(s.ao, 1.0, 0.6);
  let wr = clamp(dot(s.albedo, ${LUM}) * 10.0, 0.5, 1.5) - 1.0; let gz = 1.0 - smoothstep(0.3, 0.7, abs(dot(ng, normalize(rlCam() - i.wp))));
  s.rough = 1.0; s.fuzz = 0.0; s.albedo *= (1.0 + 0.4 * gz) * (1.0 + 0.7 * gz * wr); s.shade = mix(s.shade, 1.0, 0.6) * (1.0 + 0.45 * wr); }`;

export const pre = (o) =>
  !ready || !(cloth(o) || logs(o) || wood(o))
    ? ''
    : (logs(o) ? 'let wfUx = dpdx(i.uv.xy); let wfUy = dpdy(i.uv.xy);' : '') +
      gate((cloth(o) ? clothPre() : '') + (logs(o) ? logPre() : '') + (wood(o) ? carPre() : ''));
export const late = (o) => '';
//
export const light = (o) =>
  !ready || !cloth(o) ? '' : gate(`if (frOn > 0.5 && i.bi.y >= 2u) { amb *= vec3f(1.08, 1.0, 0.9) * ${U('fill')}; }`);
export const post = (o) => '';
