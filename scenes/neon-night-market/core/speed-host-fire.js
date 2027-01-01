import { SH, RAW, SEEN, PIPES, flag } from './speed-host.js';

const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');

async function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  m ||= d.createShaderModule(desc);
  const info = await m.getCompilationInfo(),
    err = info.messages.find((x) => x.type === 'error');
  if (err) throw new Error(`${label}: ${err.message}`);
  return m;
}

const BODY =
  /@fragment fn fs\(@builtin\(position\) fc: vec4f\) -> @location\(0\) vec4f \{\s*let hi = vec2i\(u\.lo\.xy\) - 1; let z0 = dist\(textureLoad\(dep, vec2i\(fc\.xy\), 0\)\);\s*let g = fc\.xy \/ u\.lo\.z - 0\.5; let c0 = vec2i\(floor\(g \+ 0\.5\)\);\s*var acc = vec4f\(0\); var ws = 0\.0;\s*let rad = ([^;]+);\s*for \(var y = -1; y <= 1; y\+\+\) \{ for \(var x = -1; x <= 1; x\+\+\) \{\s*let c = clamp\(c0 \+ vec2i\(x, y\), vec2i\(0\), hi\); let o = vec2f\(c0 \+ vec2i\(x, y\)\) - g;\s*let w = ([^;]+); let v = textureLoad\(src, c, 0\);\s*let dz = abs\(dist\(depthAt\(c\)\) - z0\) \/ max\(z0, 0\.1\);\s*let wd = ([^;]+);\s*acc \+= v \* wd; ws \+= wd; \} \}\s*return acc \/ max\(ws, 1e-12\); \}\s*$/;

export function upCode(code) {
  const m = BODY.exec(code || '');
  if (!m) return null;
  const head = code.slice(0, m.index),
    [, rad, w, wd] = m;
  if (
    !norm(head).includes('@group(0)@binding(1)varsrc:texture_2d<f32>;@group(0)@binding(2)vardep:texture_depth_2d;') ||
    /@binding\((?:[3-9]|\d\d)/.test(head)
  )
    return null;
  if (/\b(c|v|wd|dz|acc|ws|src|dep)\b/.test(rad + w) || /\b(c|v|wd|acc|ws|src|dep|x|y)\b/.test(wd)) return null;
  const table =
    head +
    `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let hi = vec2i(u.lo.xy) - 1; let c = vec2i(fc.xy); var any_ = false;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      any_ = any_ || any(textureLoad(src, clamp(c + vec2i(x, y), vec2i(0), hi), 0) != vec4f(0));
    }
  }
  return vec4f(dist(depthAt(c)), select(0.0, 1.0, any_), 0, 0);
}
`;
  let taps = '';
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++)
      taps += `  { let x = ${x}; let y = ${y}; let c = clamp(c0 + vec2i(x, y), vec2i(0), hi); let o = vec2f(c0 + vec2i(x, y)) - g;
    let w = ${w}; let v = textureLoad(src, c, 0);
    let dz = abs(${x || y ? 'textureLoad(shT, c, 0).x' : 't0.x'} - z0) / max(z0, 0.1);
    let wd = ${wd};
    acc += v * wd; ws += wd; }\n`;
  const up =
    head +
    `
@group(0) @binding(3) var shT: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let hi = vec2i(u.lo.xy) - 1;
  let g = fc.xy / u.lo.z - 0.5; let c0 = vec2i(floor(g + 0.5));
  let t0 = textureLoad(shT, clamp(c0, vec2i(0), hi), 0).xy;
  if (t0.y < 0.5) { discard; }
  let z0 = dist(textureLoad(dep, vec2i(fc.xy), 0));
  var acc = vec4f(0); var ws = 0.0;
  let rad = ${rad};
  ${taps}  return acc / max(ws, 1e-12);
}
`;
  return { table, up };
}

const keeps = (b) =>
  !!b &&
  [b.color, b.alpha].every(
    (c) =>
      c &&
      (!c.operation || c.operation === 'add') &&
      ['one', 'zero'].includes(c.srcFactor || 'one') &&
      ['one', 'one-minus-src-alpha', 'one-minus-src'].includes(c.dstFactor),
  );

async function make(C) {
  const { d, pZ, ubuf, UB } = C,
    info = (SH.info.fire = {});
  let pT = null,
    pU = null,
    L = null,
    L1 = null;
  if (flag('fireUp'))
    try {
      const desc = PIPES.get(pZ),
        code = desc && desc.fragment && SEEN.get(desc.fragment.module),
        tg = desc && desc.fragment.targets;
      const src =
        tg &&
        tg.length === 1 &&
        keeps(tg[0].blend) &&
        desc.fragment.entryPoint === 'fs' &&
        !desc.depthStencil &&
        !desc.multisample
          ? upCode(code)
          : null;
      if (src) {
        const ent = (n) => [
          { binding: 0, visibility: 2, buffer: { type: 'uniform' } },
          { binding: 1, visibility: 2, texture: {} },
          { binding: 2, visibility: 2, texture: { sampleType: 'depth' } },
          ...(n ? [{ binding: 3, visibility: 2, texture: { sampleType: 'unfilterable-float' } }] : []),
        ];
        L1 = d.createBindGroupLayout({ entries: ent(0) });
        L = d.createBindGroupLayout({ entries: ent(1) });
        const rp = async (c, l, lay, t) => {
          const m = await compile(d, c, l);
          return d.createRenderPipelineAsync({
            label: 'speed-host-' + l,
            layout: d.createPipelineLayout({ bindGroupLayouts: [lay] }),
            vertex: { module: m, entryPoint: 'vs' },
            fragment: { module: m, entryPoint: 'fs', targets: [t] },
          });
        };
        [pT, pU] = await Promise.all([
          rp(src.table, 'fire-table', L1, { format: 'rg32float' }),
          rp(src.up, 'fire-up', L, { format: tg[0].format, blend: tg[0].blend }),
        ]);
        info.up = 1;
      } else info.up = 'changed source';
    } catch (e) {
      pT = pU = null;
      info.up = String(e && e.message).slice(0, 120);
    }
  let T = null,
    cur = null,
    dead = false;
  const live = () => !dead && SH.live && !!flag('fireFast');
  const grp = (lay, slot, res) =>
    d.createBindGroup({
      layout: lay,
      entries: [
        { binding: 0, resource: { buffer: ubuf, offset: slot * UB, size: UB } },
        ...res.map((resource, i) => ({ binding: i + 1, resource })),
      ],
    });
  return {
    div(stock, w, h) {
      cur = null;
      if (!live() || !flag('fireDiv') || stock !== 2) return stock;
      const cap = +flag('fireRows', 360) || 360;
      return Math.max(2, Math.min(4, Math.round(h / cap)));
    },
    prep(e, off, dep, slot, r) {
      cur = null;
      if (!pT || !live() || !flag('fireUp')) return;
      try {
        if (!T || T.off !== off || T.dep !== dep) {
          if (T) T.t.destroy();
          const t = d.createTexture({ size: [off.w, off.h], format: 'rg32float', usage: 20 }),
            v = t.createView();
          T = { t, v, off, dep, a: [], b: [] };
        }
        const a = (T.a[slot] ||= grp(L1, slot, [off.v, dep]));
        cur = T.b[slot] ||= grp(L, slot, [off.v, dep, T.v]);
        const p = e.beginRenderPass({
          colorAttachments: [{ view: T.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        });
        const x0 = Math.max(0, r[0] - 2),
          y0 = Math.max(0, r[1] - 2),
          x1 = Math.min(off.w, r[2] + 2),
          y1 = Math.min(off.h, r[3] + 2);
        p.setScissorRect(x0, y0, x1 - x0, y1 - y0);
        p.setPipeline(pT);
        p.setBindGroup(0, a);
        p.draw(3);
        p.end();
      } catch (err) {
        dead = true;
        cur = null;
        info.error = String(err && err.message);
      }
    },
    up(pass) {
      if (!cur) return false;
      pass.setPipeline(pU);
      pass.setBindGroup(0, cur);
      cur = null;
      return true;
    },
    free() {
      if (T) T.t.destroy();
      T = null;
      cur = null;
      dead = true;
    },
  };
}

export function armFire() {
  if (!flag('fireFast')) return;
  SH.hooks.fire = (C) =>
    make(C).catch((e) => {
      console.warn('speed host: fire skipped:', e && e.message);
      return null;
    });
}
