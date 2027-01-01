//
export class Params {
  constructor(query, onChange) {
    this.q = query;
    this.m = new Map();
    this.over = new Map();
    this.onChange = onChange;
    this.owner = 'engine';
    this.strict = false;
    this.conflicts = new Map();
  }
  //
  //
  clash(p, def, owner) {
    if (!this.strict || def == null || p.def == null || Object.is(+def, +p.def) || this.conflicts.has(p.key)) return;
    this.conflicts.set(p.key, { key: p.key, owner: p.owner, def: p.def, other: def, otherOwner: owner || this.owner });
    console.warn(
      `[engine] param '${p.key}' was registered by ${p.owner} with default ${p.def} and is now read by ${owner || this.owner} with default ${def}; the first default is used for both`,
    );
  }
  reg(key, def, meta) {
    let p = this.m.get(key);
    if (!p) {
      let v = def;
      if (this.q.has(key)) {
        const n = +this.q.get(key);
        if (Number.isFinite(n)) v = n;
      }
      if (this.over.has(key)) v = this.over.get(key);
      p = { key, value: v, def, owner: this.owner, cbs: [] };
      this.m.set(key, p);
    } else this.clash(p, def);
    if (meta) Object.assign(p, meta);
    return p;
  }
  read(key, def, owner) {
    const p = this.m.get(key);
    if (!p) return this.reg(key, def).value;
    if (this.strict && p.def !== def) this.clash(p, def, owner);
    return p.value;
  }
  watch(key, def, cb, meta) {
    const p = this.reg(key, def, meta);
    p.cbs.push(cb);
    cb(p.value);
    return p.value;
  }
  list() {
    return [...this.m.values()].map(({ cbs, ...r }) => r);
  }
  get(key) {
    return this.m.get(key)?.value ?? this.over.get(key);
  }
  set(key, v) {
    v = +v;
    if (!Number.isFinite(v)) return;
    this.over.set(key, v);
    const p = this.m.get(key);
    if (p) {
      p.value = v;
      for (const c of p.cbs) c(v);
    }
    this.onChange?.(key, v);
  }
  reset(key) {
    for (const p of key ? [this.m.get(key)].filter(Boolean) : this.m.values()) this.set(p.key, p.def);
    if (key) this.over.delete(key);
    else this.over.clear();
  }
  load(o) {
    for (const k in o) this.set(k, o[k]);
  }
  dump() {
    const o = {};
    for (const p of this.m.values()) o[p.key] = p.value;
    return o;
  }
}
