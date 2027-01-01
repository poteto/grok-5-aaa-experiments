const PU = '@in uniform pu: array<vec4f, 12>;';
const COC = `fn cocOf(z: f32) -> f32 {
  let r = pu[8].x * (1.0 - pu[8].y / max(z, 0.05));
  return clamp(select(r, r * pu[8].w, r > 0.0), -pu[8].z, pu[8].z); }`;
const HEAD =
  '@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);';

const CLASS =
  PU +
  COC +
  `@in texD dep; @out tex dst: rgba16float; @in rw nearest: array<atomic<u32>>;
var<workgroup> mx: atomic<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { atomicStore(&mx, 0u); }
  workgroupBarrier();
  let dn = vec2i(textureDimensions(dep)) - 1;
  let p = clamp(vec2i((vec2f(w.xy * 8u + l.xy) + 0.5) * pu[9].yz), vec2i(0), dn);
  let d = max(textureLoad(dep, p, 0), max(textureLoad(dep, min(p + vec2i(1, 0), dn), 0), textureLoad(dep, min(p + vec2i(0, 1), dn), 0)));
  if (d > 0.0) { atomicMax(&mx, bitcast<u32>(d)); }
  workgroupBarrier();
  if (li == 0u) {
    let b = atomicLoad(&mx); let m = bitcast<f32>(b);
    if (b > 0u) { atomicMax(&nearest[0], b); }
    textureStore(dst, w.xy, vec4f(select(0.0, max(-cocOf(pu[9].x / max(m, 1e-9)), 0.0), m > 0.0), 0.0, 0.0, 0.0));
  } }`;

const REACH = `@in tex src; @out tex dst: rgba16float; ${HEAD}
  let ip = vec2i(id.xy); let n = vec2i(sz) - 1; var m = 0.0; var wide = 0.0;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let a = textureLoad(src, clamp(ip + vec2i(i, j), vec2i(0), n), 0).x;
    wide = max(wide, a);
    if (abs(i) <= 1 && abs(j) <= 1 && (a > 0.8 || (i == 0 && j == 0))) { m = max(m, a); } } }
  textureStore(dst, id.xy, vec4f(m, wide, 0.0, 0.0)); }`;

export function install(E, r) {
  const cfg = { cut: 0.6, safe: 1.25, again: 30, ...r.cfg };
  const X = E.post?.dspeed;
  if (!X) return r.skip('post passes not reachable');
  const { g, device } = E;
  const pending = Promise.all([
    g.compute('dspeed.dof.class', CLASS),
    g.compute('dspeed.dof.reach', REACH),
    g.compute('dspeed.dof.prep', cfg.prep),
    g.compute('dspeed.dof.gather', cfg.gather),
  ]);
  pending.catch(() => {});
  let on = true,
    K = null,
    mine = null,
    busy = false,
    tick = 0,
    rested = 0,
    tiled = 0,
    full = 0;
  const seen = new Map();
  const near = g.sbo(16),
    read = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const free = () => {
    if (mine) {
      mine.a.destroy();
      mine.b.destroy();
      mine = null;
    }
  };
  const bindFor = (S) => {
    if (mine?.S === S) return mine;
    free();
    const { U, dp, dt, dof, T } = X.parts(S);
    const a = g.tex(dt.w, dt.h, 'rgba16float'),
      b = g.tex(dt.w, dt.h, 'rgba16float');
    const [cls, reach, prep, gat] = K;
    const c = [cls, cls.bind({ pu: U, dep: T.depth, dst: a, nearest: near }), { w: dt.w * 8, h: dt.h * 8 }],
      d = [reach, reach.bind({ src: a, dst: b }), b];
    mine = {
      S,
      a,
      b,
      c,
      chain: S.resolved.map((res, k) => [
        c,
        d,
        [prep, prep.bind({ pu: U, src: res, dep: T.depth, tile: b, dst: dp }), dp],
        [gat, gat.bind({ pu: U, src: dp, tile: b, orig: res, dst: dof }), dof],
        ...S.dchain[k].slice(3),
      ]),
    };
    return mine;
  };
  const measure = (enc, key, z0) => {
    busy = true;
    enc.copyBufferToBuffer(near, 0, read, 0, 16);
    setTimeout(() => {
      read
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const d = new Float32Array(read.getMappedRange().slice(0))[0];
          read.unmap();
          const z = d > 0 ? z0 / d : 1e5,
            s = seen.get(key) || { z: 1e5, n: 0 };
          s.z = Math.min(s.z, z);
          s.n++;
          seen.set(key, s);
        })
        .catch(() => {
          on = false;
          r.skip('depth readback failed');
        })
        .finally(() => {
          busy = false;
        });
    }, 0);
  };
  const choose = (enc, F, S, k, u) => {
    if (!on || !F || r.P.indoors()) return null;
    const rInf = u[32],
      focus = u[33],
      rmax = u[34],
      far = u[35];
    if (Math.min(rInf * far, rmax) > 0.5 || rmax > 8.01) {
      full++;
      return null;
    }
    const M = bindFor(S);
    const zCut = focus / (1 + cfg.cut / rInf);
    const key = F.shot && !F.override ? `${F.shot.index}|${S.T.outW}x${S.T.outH}` : null;
    const s = key && seen.get(key);
    tick++;
    const look = key && !busy && (!s || s.n < 3 || tick % cfg.again === 0);
    if (s && s.n >= 3 && s.z > zCut * cfg.safe) {
      if (look) {
        enc.clearBuffer(near);
        const cp = enc.beginComputePass();
        g.disp(cp, ...[M.c[0], M.c[1], M.c[2].w, M.c[2].h]);
        cp.end();
        measure(enc, key, u[36]);
      }
      rested++;
      return false;
    }
    if (look) {
      enc.clearBuffer(near);
      M.after = () => measure(enc, key, u[36]);
    }
    tiled++;
    return M.chain[k];
  };
  r.late(async () => {
    K = await pending;
    X.choose = choose;
    X.after = () => {
      if (mine?.after) {
        const f = mine.after;
        mine.after = null;
        f();
      }
    };
    r.toggle((v) => {
      on = v;
    });
    r.live(() => ({
      rested,
      tiled,
      full,
      nearest: Object.fromEntries([...seen].map(([k, s]) => [k.split('|')[0], +s.z.toFixed(1)])),
    }));
    r.ok({ cut: cfg.cut });
  });
}
