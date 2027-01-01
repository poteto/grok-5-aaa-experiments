import '../boot/relay.js';
import { growFine } from '../../world/focus/foliage/j7/cover/fine.js';
import { unpackSurvey } from '../../world/focus/foliage/j7/cover/site.js';
import { bindSolids } from '../../world/focus/foliage/j7/cover/phys.js';
import { buffers } from './job.js';
self.onmessage = ({ data: { survey, solids, o } }) => {
  try {
    const S = unpackSurvey(survey);
    if (solids) bindSolids(S, solids);
    const { rec, stats } = growFine(S, o),
      out = { rec, stats };
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
