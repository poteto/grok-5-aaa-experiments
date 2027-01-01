const CALL =
  /(var|let) m0 = sWind\(G, E.p, flex, q2.y, frame.time\); (var|let) m1 = sWind\(G, E.p, flex, q2.y, frame.prevTime\);/;
const FN = /fn sWind\(G: SGrp, p: vec3f, flex: f32, ph: f32, t: f32\) -> vec3f \{[\s\S]*?\n\}/;
const OSC = 'sOsc(t, hz * 1.1, an + 4.0, k + 13u)';
const RET = `return vec3f(o.x, 0.25 * s * ${OSC}, o.y) * amp;`;
const NONE = 'if (amp <= 0.0) { return vec3f(0.0); }';
const ROOM = 81920;

const NOW = 'sWind(G, E.p, flex, q2.y, frame.time)',
  BEFORE = 'sWind(G, E.p, flex, q2.y, frame.prevTime)';

export const FORMS = {
  plain(code, head) {
    const leaf = /if \(kind == 1u\) \{\n    let h = sH[\s\S]*?\n  \}/.exec(code);
    if (!leaf) return null;
    return {
      kernels: [
        [
          head + '\nstruct WGeo { fl: f32 };\n',
          `let N = sOct(E.a >> 16u); let L = sLen(E.b.x); var g: WGeo; g.fl = 1.0; let kind = E.b.w;
  var m0 = ${NOW}; var m1 = ${BEFORE};
  ${leaf[0].replace('kind == 1u', 'kind == 7u')}
  sW[zb] = vec4f(m0, 0.0); sW[zb + 1u] = vec4f(m1, 0.0);`,
        ],
      ],
      read: 'var m0 = sW[zb].xyz; var m1 = sW[zb + 1u].xyz;',
      tail: '',
    };
  },
  lod(code, head) {
    const fn = FN.exec(head)?.[0];
    if (!fn || !fn.includes(RET) || !fn.includes(NONE)) return null;
    const split = fn
      .replace('-> vec3f {', '-> vec4f {')
      .replace(NONE, 'if (amp <= 0.0) { return vec4f(0.0); }')
      .replace(RET, `return vec4f(o.x, ${OSC}, o.y, s);`);
    return {
      kernels: [
        [head, `sW[zb] = vec4f(${NOW}, 0.0); sW[zb + 2u] = vec4f(${BEFORE}, 0.0);`],
        [head.replace(fn, split), `sW[zb + 3u] = ${NOW}; sW[zb + 1u] = ${BEFORE};`],
      ],
      width: 4,
      read: 'let m0 = sW[zb].xyz; let m1 = sWindT(G, sW[zb + 1u]);',
      tail: `fn sWindT(G: SGrp, v: vec4f) -> vec3f { let amp = sK[0].w * G.w.x; ${NONE} let o = v.xz; let s = v.w; return vec3f(o.x, 0.25 * s * v.y, o.y) * amp; }\n`,
    };
  },
};

export function windOnce(ctx, d, desc, { label, form, head, list, count, ch, wants = () => true }) {
  if (ctx.adapter?.info?.vendor !== 'apple') return null;
  if (
    ctx.options?.shrubsWind === false ||
    typeof ctx.compute !== 'function' ||
    typeof ctx.pipeline !== 'function' ||
    typeof ctx.sharedBindGroup !== 'function'
  )
    return null;
  const code = desc.code,
    chunks = Math.floor(count / ch);
  if (!CALL.test(code) || !chunks || !head.includes('fn sWind(')) return null;
  const F = form(code, head);
  if (!F) return null;
  const dev = ctx.device,
    room = Math.min(chunks, Math.ceil(ROOM / ch), 65535),
    W = F.width || 2,
    nb = list.length;
  const made = [];
  const off = (e) => ctx.warn?.('wind table off: ' + (e?.message || e));
  try {
    const buf = (n) => {
      const b = ctx.buffer(n, 'storage');
      made.push(b);
      return b;
    };
    const table = buf(room * ch * W * 16),
      slot = buf(Math.ceil(chunks / 4) * 16),
      ids = buf(Math.ceil(room / 4) * 16);
    const cg = ctx.bindGroup([...list.slice(0, 4), { rw: table }, ids], { visibility: GPUShaderStage.COMPUTE });
    const live = ctx.bindGroup([...list, table, slot]);
    const kern = ([h, body]) =>
      h +
      /* wgsl */ `
@group(1) @binding(4) var<storage, read_write> sW: array<vec4f>;
@group(1) @binding(5) var<storage, read> sC: array<u32>;
@compute @workgroup_size(${ch}) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let id = sC[w.x] * ${ch}u + li;
  let E = sE[id]; if (E.b.w == 0u) { return; }
  let mi = E.b.x >> 24u; let M = sM[mi];
  let q2 = unpack4x8unorm(E.b.z);
  let G = sG[(E.b.z >> 16u) & 31u];
  var flex = q2.x * M.k.z; let zb = (w.x * ${ch}u + li) * ${W}u;
  ${body}
}`;
    const read =
      code.replace(CALL, `let zb = (sT[id / ${ch}u] * ${ch}u + id % ${ch}u) * ${W}u; ${F.read}`) +
      `\n@group(1) @binding(${nb}) var<storage, read> sW: array<vec4f>;\n@group(1) @binding(${nb + 1}) var<storage, read> sT: array<u32>;\n` +
      F.tail;
    let pipes = null,
      ready = null,
      n = 0,
      on = true,
      gone = false;
    const group = desc.bindGroups[0];
    let orig = null;
    const { draw, ...rest } = desc;
    Promise.all([
      ...F.kernels.map((k, i) => ctx.compute({ label: label + i, code: kern(k), layouts: [cg.layout] })),
      ctx.pipeline({ ...rest, code: read, layouts: [live.layout], shadow: false }),
    ]).then((P) => {
      const r = P.pop()?.pipeline;
      if (r && r.label === d.name && P.every(Boolean) && !gone) pipes = { k: P, r };
    }, off);
    const L = new Uint32Array(room),
      T = new Uint32Array(Math.ceil(chunks / 4) * 4),
      seen = new Uint8Array(chunks),
      cmds = [];
    let ib = null;
    const note = {
      setIndexBuffer(b, f) {
        ib = [b, f];
      },
      drawIndexed(ni, k, first, base, s) {
        let hit = wants(base);
        if (hit) {
          let fresh = 0;
          for (let c = s; c < s + k; c++) if (!seen[c]) fresh++;
          if (n + fresh > room) hit = false;
          else
            for (let c = s; c < s + k; c++)
              if (!seen[c]) {
                seen[c] = 1;
                T[c] = n;
                L[n++] = c;
              }
        }
        cmds.push(ni, k, first, base, s, hit);
      },
    };
    d.beforeView = (enc, v, f) => {
      ready = null;
      if (!orig && d.pipeline?.label === d.name) orig = d.pipeline;
      if (
        !on ||
        !pipes ||
        !orig ||
        v.kind !== 'main' ||
        v.bake ||
        !f ||
        f.bake ||
        f.debugView ||
        v.key !== 'main' ||
        d.pipeline !== orig
      )
        return;
      for (let i = 0; i < n; i++) seen[L[i]] = 0;
      n = 0;
      cmds.length = 0;
      ib = null;
      draw(note, v, f);
      if (!n) return;
      dev.queue.writeBuffer(ids, 0, L, 0, n);
      dev.queue.writeBuffer(slot, 0, T);
      const p = enc.beginComputePass({ label: 'shrub-wind' });
      p.setBindGroup(0, ctx.sharedBindGroup('lit', 'main'));
      p.setBindGroup(1, cg.group);
      for (const k of pipes.k) {
        p.setPipeline(k);
        p.dispatchWorkgroups(n);
      }
      p.end();
      ready = v;
    };
    d.draw = (p, v, f) => {
      if (!ready || v !== ready || d.pipeline !== orig) return draw(p, v, f);
      ready = null;
      p.setIndexBuffer(ib[0], ib[1]);
      let cur = false;
      for (let i = 0; i < cmds.length; i += 6) {
        if (cmds[i + 5] !== cur) {
          cur = cmds[i + 5];
          p.setPipeline(cur ? pipes.r : orig);
          p.setBindGroup(1, cur ? live.group : group);
        }
        p.drawIndexed(cmds[i], cmds[i + 1], cmds[i + 2], cmds[i + 3], cmds[i + 4]);
      }
    };
    return {
      set(v) {
        on = !!v;
        ready = null;
      },
      get chunks() {
        return n;
      },
      get active() {
        return !!pipes;
      },
      dispose() {
        gone = true;
        pipes = null;
        ready = null;
        d.draw = draw;
        delete d.beforeView;
        for (const b of made) b.destroy();
      },
    };
  } catch (e) {
    for (const b of made) b.destroy();
    off(e);
    return null;
  }
}
