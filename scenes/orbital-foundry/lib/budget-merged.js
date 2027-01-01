//
import './budget.js';
const b = globalThis.__budget;
if (b?.merged) b.merged('gi');
else if (b?.setReserve) {
  const r = b.stats?.().reserveMs;
  if (r && typeof r === 'object') b.setReserve({ ...r, gi: 0 });
}
