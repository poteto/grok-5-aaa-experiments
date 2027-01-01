export function geoWgsl(beds) {
  if (!beds?.length) return 'fn m_bed(y: f32) -> vec4f { return vec4f(0, 0.5, 0.5, 60); }';
  const lo = beds[0][0],
    hi = beds[beds.length - 1][1],
    n = beds.length,
    B = 64,
    span = (hi - lo) / B;
  const idx = Array.from({ length: B }, (_, i) => {
    const y = lo + i * span;
    let k = 0;
    while (k < n - 1 && beds[k][1] <= y) k++;
    return k;
  });
  const f = (v) => v.toFixed(2);
  return `
const M_BEDS = array<vec4f, ${n}>(${beds.map((b) => `vec4f(${f(b[0])},${f(b[1])},${f(b[2])},${f(b[3] * 2 - 1)})`).join(',')});
const M_BIDX = array<i32, ${B}>(${idx.join(',')});
fn m_bed(y0: f32) -> vec4f {
  let y = clamp(y0, ${f(lo)}, ${f(hi - 0.1)});
  var k = M_BIDX[clamp(i32((y - ${f(lo)}) / ${span.toFixed(4)}), 0, ${B - 1})];
  for (var i = 0; i < 4; i++) { if (k < ${n - 1} && M_BEDS[k].y <= y) { k++; } }
  let b = M_BEDS[k]; let t = b.y - b.x;
  return vec4f(b.w, b.z, (y - b.x) / t, t);
}`;
}
