import { inject } from './inject.js';
import { propsInject } from './props.js';
import { roomInject } from './room.js';
import { furnishInject } from './furnish.js';

export function chain(s) {
  let o = inject(s),
    kind = 1;
  if (o === s) {
    try {
      o = propsInject(s);
    } catch (e) {
      o = s;
    }
    kind = 2;
  }
  if (o === s) {
    try {
      o = roomInject(s);
    } catch (e) {
      o = s;
    }
    kind = 3;
  }
  let more = false;
  if (kind === 3) {
    try {
      const m = furnishInject(o);
      if (m !== o) {
        o = m;
        more = true;
      }
    } catch (e) {
      more = false;
    }
  }
  return { o, kind, more };
}
