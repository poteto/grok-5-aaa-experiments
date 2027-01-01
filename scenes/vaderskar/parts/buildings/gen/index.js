import * as chapel from './chapel.js';
import * as sign from './sign.js';
import * as lighthouse from './lighthouse.js';
import * as flag from './flag.js';
import * as jetty from './jetty.js';
import * as props from './props.js';
export const gens = {
  chapel: chapel.build,
  lighthouse: lighthouse.build,
  flag: flag.build,
  sign: sign.build,
  jetty: jetty.build,
  prop: props.build,
  props,
  dress: props.dress || null,
};
