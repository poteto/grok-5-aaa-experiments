export const DYN = { dynPx: 130, dynFull: 700, dynMin: 0.3, dynChunks: 2400 };

const NB = 128,
  PER = 16,
  H0 = 16,
  C0 = H0 + NB;
export const HEAD = C0 * 4;
export const argBytes = (N) => HEAD + N * 8;

export const COMMON_Q = /* wgsl */ `
fn vg_dbin(s: f32) -> u32 { return u32(clamp(floor(log2(max(s / vg_u.q.x, 1.0)) * ${PER}.0), 0.0, ${NB - 1}.0)); }
fn vg_dedge(b: f32) -> f32 { return vg_u.q.x * exp2(b / ${PER}.0); }
fn vg_dnc(count: f32, d: f32) -> u32 { return (u32(ceil(count * d)) + 63u) / 64u; }
`;

export const CULL_PRE = /* wgsl */ `
  var ds = 0.0;
  if (vg_u.q.y > 0.5 && hero < 0.5) {
    let zz = max(z, max(h * 0.6, 1.0));
    let outside = max(abs(x) - max(z, 0.0) * tx, abs(y) - max(z, 0.0) * ty) / R;
    ds = h / (zz * ty * 2.0) * 1080.0 * (1.0 - 0.6 * sat(outside)) * select(1.0, 0.6, M.c.w > 4.5);
    if (ds > vg_u.q.x) { V.d.w = clamp(ds / vg_u.q.z, vg_u.q.w, 1.0); } else { ds = 0.0; }
  }
`;
export const CULL_POST = /* wgsl */ `
  if (ds > 0.0) {
    let ci = atomicAdd(&vg_arg[8], 1u);
    atomicStore(&vg_arg[${C0}u + ci * 2u], slot); atomicStore(&vg_arg[${C0 + 1}u + ci * 2u], bitcast<u32>(ds));
    atomicAdd(&vg_arg[${H0}u + vg_dbin(ds)], vg_dnc(M.a.y, V.d.w));
  }
`;

export const select = (COMMON) =>
  COMMON +
  /* wgsl */ `
@in rw vg_vis: array<vg_V>;
@in rw vg_arg: array<atomic<u32>>;
@in rw vg_chk: array<vec2u>;
var<workgroup> vg_cut: u32;
var<workgroup> vg_lo: f32;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  if (li == 0u) {
    let budget = u32(vg_u.q.y); var acc = 0u; var cut = 0u; var lo = vg_u.q.x;
    for (var b = ${NB - 1}; b >= 0; b--) {
      let n = atomicLoad(&vg_arg[${H0}u + u32(b)]);
      if (acc + n > budget) {
        cut = u32(b) + 1u;

        let part = f32(budget - acc) / f32(max(n, 1u));
        lo = max(lo, vg_dedge(f32(cut) - part));
        break;
      }
      acc += n;
    }
    vg_cut = cut; vg_lo = lo;
    atomicStore(&vg_arg[9], cut); atomicStore(&vg_arg[11], acc); atomicStore(&vg_arg[12], atomicLoad(&vg_arg[5]));
  }
  workgroupBarrier();
  let cut = vg_cut; let lo = vg_lo; let n = atomicLoad(&vg_arg[8]); let cap = u32(vg_u.p.w);
  for (var i = li; i < n; i += 256u) {
    let slot = atomicLoad(&vg_arg[${C0}u + i * 2u]); let s = bitcast<f32>(atomicLoad(&vg_arg[${C0 + 1}u + i * 2u]));
    if (vg_dbin(s) < cut) { continue; }
    let k = smoothstep(lo, lo * 1.4, s) * vg_u.p.z;
    if (k <= 0.01) { continue; }
    let nc = vg_dnc(vg_mod[u32(vg_vis[slot].b.w)].a.y, vg_vis[slot].d.w);

    let at = atomicAdd(&vg_arg[12], nc);
    if (at + nc > cap) { continue; }
    let o = atomicAdd(&vg_arg[5], nc);
    for (var c = 0u; c < nc; c++) { vg_chk[o + c] = vec2u(slot, c); }
    vg_vis[slot].amb.w = k;
    atomicAdd(&vg_arg[10], 1u);
  }
}`;

export function frame(D, U, cap, on) {
  const budget = on ? D.dynChunks : 0;
  U[22] = on ? 1 : 0;
  U[23] = cap;
  U[24] = D.dynPx;
  U[25] = budget;
  U[26] = D.dynFull;
  U[27] = D.dynMin;
  return budget > 0;
}
