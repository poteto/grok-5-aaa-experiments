import { SH, RAW, SEEN, flag } from './speed-host.js';

const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const ENTRY =
  '@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(';

function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  return m || d.createShaderModule(desc);
}

export function layoutOf(code) {
  const bare = code.replace(/\/\/[^\n]*/g, ''),
    out = [];
  for (const m of bare.matchAll(/@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*\w+\s*:\s*([^;]+);/g)) {
    const binding = +m[2],
      q = (m[3] || '').replace(/\s/g, ''),
      t = m[4].replace(/\s/g, '');
    let e;
    if (m[1] !== '0' || binding !== out.length) return null;
    if (q === '<uniform>') e = { buffer: { type: 'uniform' } };
    else if (q === '<storage,read>') e = { buffer: { type: 'read-only-storage' } };
    else if (q) return null;
    else if (t === 'sampler') e = { sampler: {} };
    else if (t === 'texture_3d<f32>') e = { texture: { viewDimension: '3d' } };
    else {
      const s = /^texture_storage_3d<(rgba8unorm|rgba16float),write>$/.exec(t);
      if (!s) return null;
      e = { storageTexture: { access: 'write-only', format: s[1], viewDimension: '3d' } };
    }
    out.push({ binding, visibility: 4, ...e });
  }
  return out.length && (bare.match(/@binding/g) || []).length === out.length ? out : null;
}

export function brickCode(code) {
  const at = code.indexOf('const GD = vec3i(');
  if (at < 0) return null;
  const m =
    /^constGD=vec3i\((\d+),(\d+),(\d+)\);constBD=vec3i\((\d+),(\d+),(\d+)\);fnbyteAt\(i:u32\)->f32\{returnf32\(\(dat\[i>>2u\]>>\(\(i&3u\)\*8u\)\)&255u\)\/255\.0;\}fnfetch\(fr:i32,c:vec3i\)->vec2f\{letb=c>>vec3u\(3u\);letid=tab\[fr\*(\d+)\+b\.x\+BD\.x\*\(b\.y\+BD\.y\*b\.z\)\];if\(id<0\)\{returnvec2f\(0\);\}letl=c&vec3i\(7\);leti=u32\(id\*512\+l\.x\+8\*l\.y\+64\*l\.z\)\*([12])u;returnvec2f\(byteAt\(i\),(0|byteAt\(i\+1u\))\);\}@compute@workgroup_size\(4,4,4\)fnmain\(@builtin\(global_invocation_id\)g:vec3u\)\{letc=vec3i\(g\);if\(any\(c>=GD\)\)\{return;\}letfr=(u\.[fs]a);textureStore\(dst,c,vec4f\(fetch\(i32\(fr\.x\),c\),fetch\(i32\(fr\.y\),c\)\)\);\}$/.exec(
      norm(code.slice(at)),
    );
  if (!m) return null;
  const G = m.slice(1, 4).map(Number),
    B = m.slice(4, 7).map(Number),
    NB = +m[7],
    ch = +m[8],
    fr = m[10];
  if ((ch === 1) !== (m[9] === '0') || NB !== B[0] * B[1] * B[2] || G.some((v, i) => Math.ceil(v / 8) !== B[i]))
    return null;
  const head = code.slice(0, at),
    h = norm(head);
  if (
    !h.endsWith(
      '@group(0)@binding(1)var<storage,read>tab:array<i32>;@group(0)@binding(2)var<storage,read>dat:array<u32>;@group(0)@binding(3)vardst:texture_storage_3d<rgba8unorm,write>;',
    ) ||
    /\bsh[A-Z]/.test(head)
  )
    return null;
  const whole = G.every((v) => v % 8 === 0);
  const get =
    ch === 2
      ? 'let v = unpack4x8unorm(dat[i >> 1u]); return select(v.xy, v.zw, (i & 1u) == 1u);'
      : 'return vec2f(unpack4x8unorm(dat[i >> 2u])[i & 3u], 0.0);';
  return {
    grid: G,
    groups: B,
    code:
      head +
      `
const GD = vec3i(${G.join(',')}); const BD = vec3i(${B.join(',')});
fn shGet(i: u32) -> vec2f { ${get} }
@compute @workgroup_size(8, 8, 4) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let b = vec3i(w); let bi = b.x + BD.x * (b.y + BD.y * b.z);
  let ia = tab[i32(${fr}.x) * ${NB} + bi]; let ib = tab[i32(${fr}.y) * ${NB} + bi];
  for (var z = 0; z < 8; z += 4) {
    let q = vec3i(l) + vec3i(0, 0, z); let c = b * 8 + q; ${whole ? '' : 'if (any(c >= GD)) { return; }'}
    let li = u32(q.x + 8 * q.y + 64 * q.z); var A = vec2f(0); var B = vec2f(0);
    if (ia >= 0) { A = shGet(u32(ia) * 512u + li); }
    if (ib >= 0) { B = shGet(u32(ib) * 512u + li); }
    textureStore(dst, c, vec4f(A, B));
  }
}
`,
  };
}

export function wideCode(code) {
  if (code.split(ENTRY).length !== 2 || (code.match(/@compute/g) || []).length !== 1) return null;
  const bare = code.replace(/\/\/[^\n]*/g, '');
  if (
    /workgroup>|workgroupBarrier|storageBarrier|atomic|local_invocation|workgroup_id|num_workgroups|read_write/.test(
      bare,
    )
  )
    return null;
  return { size: [8, 8, 4], code: code.replace(ENTRY, () => ENTRY.replace('(4, 4, 4)', '(8, 8, 4)')) };
}

export function unrollCode(code) {
  const re = /for \(var k = 0; k < (\d{1,2}); k\+\+\) \{/g,
    all = [...code.matchAll(re)];
  if (all.length !== 1 || code.split(ENTRY).length !== 2) return null;
  const m = all[0],
    n = +m[1],
    a = m.index + m[0].length;
  let b = a,
    depth = 1;
  while (depth && b < code.length) {
    const ch = code[b++];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
  }
  if (depth || n < 2 || n > 32) return null;
  const body = code.slice(a, b - 1);
  if (
    /\b(break|continue|continuing|loop|for|while|return|discard)\b|\/\/|\/\*/.test(body) ||
    /\bk\s*(=[-+*/]?|[-+*/]=|\+\+|--)/.test(body.replace(/==|<=|>=|!=/g, ''))
  )
    return null;
  let out = '';
  for (let i = 0; i < n; i++) out += `{ const k = ${i}; ${body} }\n`;
  return { size: [4, 4, 4], code: code.slice(0, m.index) + out + code.slice(b) };
}

const PLAN = {
  unpackF: (c) => brickCode(c) || wideCode(c),
  unpackS: (c) => brickCode(c) || wideCode(c),
  prep: wideCode,
  light: wideCode,
  support: unrollCode,
};

async function make(C) {
  const { d, ubuf, UB, mods, pipes, res } = C,
    info = (SH.info.vol = {});
  const live = () => SH.live && !!flag('fast6') && !!flag('volFast');
  const table = new Map();
  const lim = d.limits || {},
    big = (lim.maxComputeInvocationsPerWorkgroup || 256) >= 256 && (lim.maxComputeWorkgroupSizeZ || 64) >= 4;
  await Promise.all(
    Object.keys(PLAN).map(async (k) => {
      try {
        const code = mods[k] && SEEN.get(mods[k]),
          r = res[k];
        if (!code || !r || !pipes[k] || !big) return;
        const V = PLAN[k](code),
          ent = V && layoutOf(V.code);
        if (!V || !ent || ent.length !== r.length + 1) {
          info[k] = 'changed source';
          return;
        }
        const L = d.createBindGroupLayout({ entries: ent });
        const p = await d.createComputePipelineAsync({
          label: 'speed-host-vol-' + k,
          layout: d.createPipelineLayout({ bindGroupLayouts: [L] }),
          compute: { module: compile(d, V.code, 'vol-' + k), entryPoint: 'main' },
        });
        table.set(pipes[k], { p, L, r, V, g: [], n: null, w: null });
        info[k] = 1;
      } catch (e) {
        info[k] = String((e && e.message) || e).slice(0, 100);
      }
    }),
  );
  let dead = false;
  return {
    run(ps, p, slot, n) {
      const T = table.get(p);
      if (!T || dead || !live()) return false;
      try {
        if (T.n !== n) {
          if (T.V.grid) {
            if (T.V.grid.some((v, i) => v !== n[i])) return false;
            T.w = T.V.groups;
          } else T.w = n.map((v, i) => Math.ceil(v / T.V.size[i]));
          T.n = n;
        }
        const g = (T.g[slot] ||= d.createBindGroup({
          layout: T.L,
          entries: [
            { binding: 0, resource: { buffer: ubuf, offset: slot * UB, size: UB } },
            ...T.r.map((r, i) => ({ binding: i + 1, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
          ],
        }));
        ps.setPipeline(T.p);
        ps.setBindGroup(0, g);
        ps.dispatchWorkgroups(T.w[0], T.w[1], T.w[2]);
        return true;
      } catch (e) {
        dead = true;
        info.error = String(e && e.message);
        return false;
      }
    },
    free() {
      dead = true;
    },
  };
}

export function armVol() {
  if (!flag('fast6') || !flag('volFast')) return;
  SH.hooks.vol = (C) =>
    make(C).catch((e) => {
      console.warn('speed host: fire volumes skipped:', e && e.message);
      return null;
    });
}
