import { prepJob, occlusion, giveDepth } from './prep.js';

let views = [],
  wait = null;
const out = (o, s = new Set()) => {
  if (o) for (const k in o) if (ArrayBuffer.isView(o[k])) s.add(o[k].buffer);
  return s;
};
function run(data) {
  try {
    let r, tr;
    if (data.occ) {
      r = occlusion({ ...data.occ, views });
      tr = new Set([r.rock.buffer, r.OCC.buffer]);
      for (const p of data.ports) {
        p.postMessage(r.D);
        p.close();
      }
      giveDepth(views, r.D);
    } else {
      r = prepJob(data.job, views);
      tr = r ? out(r.M, out(r)) : new Set();
    }
    self.postMessage({ id: data.id, r }, [...tr]);
  } catch (e) {
    self.postMessage({ id: data.id, err: String(e?.stack || e) });
  }
}
self.onmessage = ({ data }) => {
  if (data.views) {
    views = data.views;
    return;
  }
  if (data.from) {
    wait = [];
    data.from.onmessage = (e) => {
      giveDepth(views, e.data);
      data.from.close();
      const q = wait;
      wait = null;
      q.forEach(run);
    };
    return;
  }
  if (wait) wait.push(data);
  else run(data);
};
