export class GpuTimer {
  constructor(gl, ext) {
    this.gl = gl;
    this.ext = ext;
    this.enabled = !!ext;
    this.free = [];
    this.pending = [];
    this.active = null;
    this.results = {};
    this.latest = {};
    this.frameTotals = [];
    this.frame = 0;
    this.samples = {};
    this.keep = 120;
  }
  begin(name) {
    if (!this.enabled) return;
    if (this.active) this.end();
    const q = this.free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = { name, query: q, frame: this.frame };
  }
  end() {
    if (!this.enabled || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }
  poll() {
    if (!this.enabled) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    const keep = [];
    for (const p of this.pending) {
      if (!gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) {
        keep.push(p);
        continue;
      }
      const ns = gl.getQueryParameter(p.query, gl.QUERY_RESULT);
      this.free.push(p.query);
      if (disjoint) continue;
      const ms = ns / 1e6;
      this.latest[p.name] = ms;
      this.results[p.name] = this.results[p.name] === undefined ? ms : this.results[p.name] * 0.9 + ms * 0.1;
      (this.samples[p.name] ||= []).push(ms);
      if (this.samples[p.name].length > this.keep) this.samples[p.name].shift();
    }
    this.pending = keep;
    if (this.pending.length > 256) {
      for (const p of this.pending.splice(0, this.pending.length - 256)) this.free.push(p.query);
    }
    this.frame++;
  }
  get pendingCount() {
    return this.pending.length;
  }
  medians() {
    const out = {};
    for (const [k, v] of Object.entries(this.samples)) {
      const s = [...v].sort((a, b) => a - b);
      out[k] = s.length ? s[s.length >> 1] : 0;
    }
    return out;
  }
  resetSamples() {
    this.samples = {};
  }
  dispose() {
    for (const q of this.free) this.gl.deleteQuery(q);
    for (const p of this.pending) this.gl.deleteQuery(p.query);
    this.free = [];
    this.pending = [];
  }
}
