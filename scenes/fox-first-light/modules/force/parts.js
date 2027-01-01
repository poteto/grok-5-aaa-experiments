import { part as pw_trench } from './pw_trench/part.js';
import { part as pw_slab } from './pw_slab/part.js';
import { part as pw_seek } from './pw_seek/part.js';
import { part as p1 } from './plume/part.js';
import { part as p3 } from './boost/part.js';
export const PARTS = [
  { name: 'plume', ...p1 },
  { name: 'boost', ...p3 },
  { name: 'pw_trench', ...pw_trench },
  { name: 'pw_slab', ...pw_slab },
  { name: 'pw_seek', ...pw_seek },
];
