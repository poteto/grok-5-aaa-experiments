import { SCENE } from '../../sceneDesc.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';
import { makeRng, hash32 } from '../../lib/rng.js';

export const LOOP = SCENE.duration,
  TICKS = 96,
  G9 = 9.81,
  MAXEV = 3;
const DT = LOOP / TICKS;
export const wrap = (t) => ((t % LOOP) + LOOP) % LOOP;
export const gap = (a, b) => {
  const d = wrap(a - b);
  return d > LOOP / 2 ? d - LOOP : d;
};

function crests(sea, n, g) {
  const raw = (k, c) => sea[(((k + 4 * TICKS) % TICKS) * n + g) * 4 + c];
  const h = new Float32Array(TICKS);
  for (let k = 0; k < TICKS; k++) h[k] = 0.25 * raw(k - 1, 0) + 0.5 * raw(k, 0) + 0.25 * raw(k + 1, 0);
  const H = (k) => h[(k + 4 * TICKS) % TICKS];
  const out = [];
  for (let k = 0; k < TICKS; k++) {
    const c = H(k);
    let top = true;
    for (let d = 1; d <= 10 && top; d++) if (H(k - d) >= c || H(k + d) > c) top = false;
    if (!top) continue;
    let lo = c,
      loK = k;
    for (let d = 1; d <= 28; d++) {
      const v = H(k - d);
      if (v < lo) {
        lo = v;
        loK = k - d;
      } else if (v > lo + 1.2) break;
    }
    const amp = c - lo;
    if (amp < 1.5) continue;
    let rise = 0,
      riseK = k - 2,
      push = 0,
      slide = 0;
    for (let q = loK; q <= k; q++) {
      const r = (H(q + 1) - H(q - 1)) / (2 * DT);
      if (r > rise) {
        rise = r;
        riseK = q;
      }
      const p = raw(q, 2);
      if (p > push) {
        push = p;
      }
      slide += raw(q, 3) / (k - loK + 1);
    }
    const a = H(k - 1),
      b = H(k + 1),
      den = a - 2 * c + b;
    const sub = den < -1e-5 ? clamp((0.5 * (a - b)) / den, -0.5, 0.5) : 0;
    out.push({ tc: (k + sub) * DT, lead: (k - riseK) * DT, crest: c, amp, rise, push, slide });
  }
  return out;
}

export function impact(st, c) {
  const H = Math.min(c.amp, 0.9 * st.depth + 5);
  const bore = Math.sqrt(G9 * H);
  const steepW = smoothstep(0.7, 2.2, c.rise / Math.sqrt(c.amp));
  const incid = mix(0.6, 1, smoothstep(-1.0, 0.5, st.face)) * mix(0.6, 1, st.open);
  const u = (0.55 + 0.4 * steepW) * bore * incid + 0.7 * clamp(c.push, 0, 6);
  const flux = 0.5 * u * u * H;
  const s = st.steep;
  const root = c.crest - clamp(H * 0.25, 0.5, 2.5);
  const reach = Math.max(1.5, st.top - root);
  const focus = 1 + 0.35 * smoothstep(0.1, 0.6, st.cav);
  const gain = mix(2.1, 3.2, 0.5 * steepW + 0.5 * smoothstep(3, 10, H)) * focus * mix(0.7, 1, st.mass) * mix(0.6, 1, s);
  let jh = (1.1 * (u * gain) ** 2) / (2 * G9);
  const cap = Math.min(19, reach * 0.8 + 2 + 0.3 * H);
  if (jh > cap * 0.7) jh = cap * (0.7 + 0.3 * Math.tanh((jh - cap * 0.7) / (cap * 0.6)));
  const vj = Math.sqrt(2 * G9 * jh);
  const sinA = Math.sin(st.angle),
    cosA = Math.cos(st.angle);
  const decel = G9 * (sinA + 0.2 * cosA);
  const u0 = Math.min(u * 1.25, 1.5 * bore);
  const path = Math.min((u0 * u0) / (2 * decel), 30);
  const runup = Math.min(path * sinA, H + 1.5);
  const climb = Math.min(mix(runup, (1.15 * u) ** 2 / (2 * G9), s), 8);
  const tUp = clamp(u0 / decel + 0.4, 0.8, 2.2);
  const t = wrap(c.tc - clamp(c.lead * 0.6, 0.25, 0.9));
  const splash = Math.min(climb + s * jh * 0.3, reach, Math.max(3, 13 - c.crest));
  return {
    st,
    t,
    crest: c.crest,
    root,
    H,
    u,
    flux,
    vj,
    jh,
    steep: s,
    climb,
    runup: path * cosA,
    tUp,
    splash,
    slide: clamp(c.slide, -5, 5),
  };
}

export function findImpacts(list, sea, n, offset = 0) {
  const all = [];
  list.forEach((st, i) => {
    const ev = crests(sea, n, i + offset)
      .map((c) => impact(st, c))
      .sort((a, b) => b.flux - a.flux);
    const keep = [];
    for (const e of ev) if (keep.length < MAXEV && !keep.some((o) => Math.abs(gap(o.t, e.t)) < 3.2)) keep.push(e);
    keep.sort((a, b) => a.t - b.t);
    st.events = keep;
    all.push(...keep);
  });
  const sm = all.map((e) => {
    const m = [e.st.prev, e.st.next].map((o) => o?.events.find((q) => Math.abs(gap(q.t, e.t)) < 0.8)).filter(Boolean);
    const avg = (k) => (2 * e[k] + m.reduce((s, q) => s + q[k], 0)) / (2 + m.length);
    return {
      t: wrap(e.t + m.reduce((s, q) => s + gap(q.t, e.t), 0) / (2 + m.length)),
      climb: avg('climb'),
      splash: avg('splash'),
      crest: avg('crest'),
      tUp: avg('tUp'),
      runup: avg('runup'),
    };
  });
  all.forEach((e, i) => Object.assign(e, sm[i]));
  return all;
}

export function pickBursts(
  all,
  seed,
  { count, radius, dt, maxLive, life, floor = 0.18, width = 1, favour = () => 1, slots = 0 },
) {
  const rng = makeRng(hash32(seed * 31 + 977));
  if (!all.length) return [];
  for (const e of all) {
    const site =
      (hash32((Math.floor(e.st.x / 9) * 73856093) ^ (Math.floor(e.st.z / 9) * 19349663) ^ seed) % 1000) / 1000;
    e.merit =
      Math.sqrt(e.flux) *
      (0.2 + Math.min(e.jh, 20) / 10) *
      mix(0.6, 1, e.steep) *
      mix(0.6, 1.2, smoothstep(6, 25, e.st.top)) *
      (0.75 + 0.5 * site) *
      rng.range(0.85, 1.15) *
      mix(0.6, 1, e.st.mass);
    e.pick = e.merit * favour(e);
  }
  const sorted = [...all].sort((a, b) => b.pick - a.pick);
  const refP = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.05))].pick;
  const lead = [];
  if (slots)
    for (const e of sorted) {
      if (lead.length >= slots) break;
      const age = wrap(e.t + 1) - 1;
      if (
        e.seen > 0.6 &&
        e.site > 0.5 &&
        e.steep > 0.5 &&
        e.jh > 8 &&
        age < e.leadBy &&
        !lead.some(
          (o) =>
            Math.abs(gap(o.t, e.t)) < 3 ||
            (e.shotOf !== undefined ? o.shotOf === e.shotOf : Math.hypot(o.st.x - e.st.x, o.st.z - e.st.z) < 20),
        )
      )
        lead.push(e);
    }
  if (slots)
    for (const e of sorted) {
      if (lead.length >= slots) break;
      const age = wrap(e.t + 1) - 1;
      if (
        e.seen > 0.4 &&
        e.site > 0.3 &&
        e.steep > 0.4 &&
        e.jh > 9 &&
        age < e.leadBy + 0.1 &&
        !lead.includes(e) &&
        !lead.some((o) => o.shotOf === e.shotOf) &&
        !lead.some((o) => Math.abs(gap(o.t, e.t)) < 2.8)
      )
        lead.push(e);
    }
  const second = [];
  if (slots)
    for (const e of sorted) {
      if (
        e.shotOf >= 0 &&
        e.seen > 0.6 &&
        e.site > 0.5 &&
        e.steep > 0.4 &&
        e.jh > 8 &&
        !lead.includes(e) &&
        !second.some((o) => o.shotOf === e.shotOf) &&
        !lead.some((o) => Math.abs(gap(o.t, e.t)) < 2.2)
      )
        second.push(e);
    }
  const ref = sorted.map((e) => e.merit).sort((a, b) => b - a)[Math.min(sorted.length - 1, Math.floor(count * 0.2))];
  const bins = new Uint8Array(96);
  const out = [];
  for (const e of [...lead, ...second, ...sorted.filter((e) => !lead.includes(e) && !second.includes(e))]) {
    if (out.length >= count || (!lead.includes(e) && e.pick < refP * floor)) break;
    if (e.jh < 3.5 || e.pick <= 0) continue;
    const sec = second.includes(e),
      lead0 = lead.includes(e);
    if (sec) e.second = true;
    const rel = lead0 ? Math.max(1.15, clamp(e.merit / ref, 0, 1.6)) : clamp(e.merit / ref, 0, 1.6);
    e.lead = lead0;
    const R = radius * mix(0.6, 1.3, Math.min(rel, 1)) * rng.range(0.7, 1.4);
    if (slots && (e.seen > 0.15 || e.over) && !lead.includes(e) && !sec) continue;
    if (
      !lead.includes(e) &&
      !sec &&
      out.some((o) => Math.abs(gap(o.t, e.t)) < dt && Math.hypot(o.st.x - e.st.x, o.st.z - e.st.z) < Math.max(R, o.R))
    )
      continue;
    const b0 = Math.floor(e.t * 4),
      nb = Math.ceil(life * 4);
    let ok = true;
    for (let k = 0; k < nb; k++)
      if (bins[(b0 + k) % 96] >= maxLive) {
        ok = false;
        break;
      }
    if (!ok) continue;
    let lo = 0,
      hi = 0,
      sweep = 0,
      m = 0;
    const W = mix(4.5, 8, Math.min(rel, 1.2) / 1.2) * width * rng.range(0.75, 1.3);
    for (const dir of [-1, 1]) {
      let s = e.st,
        d = 0;
      for (let q = 0; q < 12; q++) {
        s = dir < 0 ? s.prev : s.next;
        if (!s || s === e.st) break;
        d += s.sp;
        const o = s.events.find((v) => Math.abs(gap(v.t, e.t)) < 1.5);
        if (!o || d > W || o.st.nx * e.st.nx + o.st.nz * e.st.nz < 0.5) break;
        const along = -(s.x - e.st.x) * e.st.nz + (s.z - e.st.z) * e.st.nx;
        lo = Math.min(lo, along);
        hi = Math.max(hi, along);
        sweep += gap(o.t, e.t) / (along || 1);
        m++;
      }
    }
    for (let k = 0; k < nb; k++) bins[(b0 + k) % 96]++;
    out.push({
      ...e,
      rel,
      R,
      lo: Math.min(lo, -0.75 * W),
      hi: Math.max(hi, 0.75 * W),
      sweep: m ? clamp(sweep / m, -0.12, 0.12) : 0,
      seed: rng.int(1, 1 << 20),
    });
  }
  return out;
}
