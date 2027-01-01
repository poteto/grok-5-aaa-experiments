export const FIELD = {
  list: [],
  log: [],
  add(h) {
    this.list = this.list.filter((q) => q.name !== h.name);
    this.list.push(h);
    this.list.sort((a, b) => (a.order || 0) - (b.order || 0));
  },
  tex: null,
  view: null,
};
