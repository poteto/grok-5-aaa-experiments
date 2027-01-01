export const DROP = { shorePine: false, meadowCaster: false };

export default {
  params: {},
  options: {},
  anchors: {},
  apply({ S, remove }) {
    S.dropTrees = { ...DROP };
    remove('t2', 't3');
  },
};
