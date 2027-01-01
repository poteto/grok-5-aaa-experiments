//
const L = new WeakMap(),
  B = new WeakMap();
let on = false;
const st = (globalThis.__l1later = { made: 0, used: [] });
const real = (x) => {
  if (!x.p) {
    st.used.push(x.label);
    x.p = x.make.call(x.dev, x.desc());
  }
  return x.p;
};
const obj = (P, props) => {
  const o = Object.create(P);
  for (const k in props) Object.defineProperty(o, k, { value: props[k], writable: true, configurable: true });
  return o;
};
function install() {
  if (on) return;
  on = true;
  const P = GPUComputePassEncoder.prototype,
    sp = P.setPipeline,
    sg = P.setBindGroup,
    D = GPUDevice.prototype,
    cg = D.createBindGroup;
  P.setPipeline = function (p) {
    const x = p && L.get(p);
    return sp.call(this, x ? real(x) : p);
  };
  P.setBindGroup = function (i, g) {
    const y = g && B.get(g);
    if (y) g = y.g ||= y.make();
    return arguments.length === 2 ? sg.call(this, i, g) : sg.apply(this, [i, g, ...[].slice.call(arguments, 2)]);
  };
  D.createBindGroup = function (d) {
    const y = d && d.layout && d.layout.__l1later;
    if (!y) return cg.call(this, d);
    const dev = this,
      e = { ...d, entries: [...d.entries] },
      o = obj(GPUBindGroup.prototype, { label: d.label || '' });
    B.set(o, { g: null, make: () => cg.call(dev, { ...e, layout: real(y.x).getBindGroupLayout(y.i) }) });
    return o;
  };
}
export function later(dev, label, make, desc) {
  install();
  st.made++;
  const x = { dev, label, make, desc, p: null };
  const o = obj(GPUComputePipeline.prototype, {
    label,
    getBindGroupLayout: (i) =>
      x.p ? x.p.getBindGroupLayout(i) : obj(GPUBindGroupLayout.prototype, { label: '', __l1later: { x, i } }),
  });
  L.set(o, x);
  return o;
}
