import { FIELD } from '../../modules/force/pw/field.js';
import { generateMips } from '../../engine/gpu.js';
import { f32to16 } from '../../modules/volumetric/envmap.js';

const N = 2048;
const st = { on: true, layers: 0 };

function toVar(code, name, from = 0) {
  const re = new RegExp(`\\b(let|var) ${name} = `),
    m = re.exec(code.slice(from));
  if (!m) return null;
  const i = from + m.index,
    e = code.indexOf(';', i);
  return { code: code.slice(0, i) + 'var' + code.slice(i + m[1].length), end: e + 1 + (3 - m[1].length) };
}
const SPOTS = {
  base: [['gb0'], 'gb0'],
  detail: [['gLm', 'gDet', 'gDetSoft', 'lvis'], 'lvis'],
  vis: [['sv', 'driftVis'], 'driftVis'],
  irr: [[], 'let nB = '],
  light: [[], 'var sunL = direct;'],
  end: [[], 'let col = sunL + amb'],
};
function patchSnow(code) {
  const H = FIELD.list.filter((h) => h.wgsl || h.at || h.patch || h.layers);
  if (!H.length) return code;
  const head = 'fn shade(i: VOut) -> GOut {';
  let s0 = code.indexOf(head);
  if (s0 < 0) {
    FIELD.log.push('no shade');
    return code;
  }
  let pre = code.slice(0, s0),
    body = code.slice(s0);
  for (const [k, [vars, anchor]] of Object.entries(SPOTS)) {
    const ins = H.filter((h) => h.at?.[k])
      .map((h) => `{\n${h.at[k]}\n}`)
      .join('\n');
    if (!ins) continue;
    let at = -1,
      ok = true,
      b = body;
    for (const v of vars) {
      const r = toVar(b, v);
      if (!r) {
        ok = false;
        break;
      }
      b = r.code;
      if (v === anchor) at = r.end;
    }
    if (ok && at < 0) {
      const i = b.indexOf(anchor);
      if (i < 0) ok = false;
      else at = k === 'light' ? i + anchor.length : i;
    }
    if (!ok) {
      FIELD.log.push('spot ' + k);
      continue;
    }
    body = b.slice(0, at) + '\n' + ins + '\n' + b.slice(at);
  }
  let decl = '';
  if (st.layers) {
    const sw = (c) =>
      c
        .replace(
          '@group(2) @binding(12) var tRip: texture_2d<f32>;',
          '@group(2) @binding(12) var pwfTex: texture_2d_array<f32>;',
        )
        .replace(/let rp = textureSampleGrad\(tRip[^;]*;/, 'let rp = vec2f(0.0);');
    pre = sw(pre);
    body = sw(body);
  }
  for (const h of H) {
    if (h.layers) decl += `const ${h.name}_L0: i32 = ${h._L0};\n`;
    decl += (h.wgsl || '') + '\n';
  }
  code = pre + decl + body;
  for (const h of H)
    if (h.patch) {
      try {
        code = h.patch(code) || code;
      } catch (e) {
        FIELD.log.push(h.name + ' patch ' + e);
      }
    }
  return code;
}

export async function fieldBake(ctx) {
  let n = 0;
  for (const h of FIELD.list) {
    h._L0 = n;
    n += h.layers || 0;
  }
  st.layers = n;
  if (!n) return;
  const device = ctx.renderer.device;
  const tex = (FIELD.tex = device.createTexture({
    size: [N, N, n],
    format: 'rgba16float',
    mipLevelCount: 12,
    label: 'pwfield',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  }));
  FIELD.view = tex.createView({ dimension: '2d-array' });
  for (const h of FIELD.list)
    if (h.bake) {
      const B = {
        device,
        tex,
        n: N,
        L0: h._L0,
        put: (l, data) =>
          device.queue.writeTexture(
            { texture: tex, origin: [0, 0, h._L0 + l] },
            data instanceof Uint16Array ? data : f32to16(data),
            { bytesPerRow: N * 8 },
            [N, N, 1],
          ),
        view: (l) =>
          tex.createView({
            dimension: '2d',
            baseMipLevel: 0,
            mipLevelCount: 1,
            baseArrayLayer: h._L0 + l,
            arrayLayerCount: 1,
          }),
      };
      try {
        await h.bake(B, ctx);
      } catch (e) {
        console.error(`[pwfield] ${h.name} bake: ${e.stack || e}`);
      }
    }
  generateMips(device, tex);
}

export function wrapLate(r) {
  if (!st.on) return;
  const prev = r.keyLate;
  r.keyLate = (c, label) => {
    let o = prev ? prev(c, label) : c;
    if (!FIELD.list.length) return o;
    if (o.includes('fn flGobo('))
      for (const h of FIELD.list)
        if (h.common) {
          try {
            o = h.common(o, label) || o;
          } catch (e) {
            if (!h._e) {
              h._e = 1;
              console.error(`[pwfield] ${h.name} common: ${e}`);
            }
          }
        }
    if (label === 'snowSurface') o = patchSnow(o);
    return o;
  };
}

export const ext = {
  name: 'pwfield',
  order: -90,
  early(ctx) {
    FIELD.list = [];
    FIELD.log = [];
    FIELD.tex = FIELD.view = null;
    FIELD.bake = fieldBake;
    FIELD.pre = async () => (await import('../../modules/force/pw_slab/part.js')).fieldGround(ctx);
    st.layers = 0;
    st.on = ctx.options.pwfield !== false;
    ctx.world.pwfield = FIELD;
    if (!st.on) {
      FIELD.add = () => {};
      return;
    }
  },
  create(ctx) {
    if (FIELD.log.length) console.warn('[pwfield] missing', FIELD.log.join(' | '));
    if (FIELD.list.length) console.log('[pwfield]', FIELD.list.map((h) => h.name).join(','), 'layers', st.layers);
    return null;
  },
};
