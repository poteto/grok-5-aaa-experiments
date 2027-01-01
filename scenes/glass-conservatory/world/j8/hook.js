import { entries, keyOf, report } from './registry.js';
import { J8 } from './list.js';
import { growAhead, dropGrown } from '../../fast/cpu/atelier.js';

const active = (E) => entries(E?.options?.tune || {});

for (const e of J8)
  if (e && typeof e.run === 'function' && !e.dlodWrapped) {
    const run = e.run;
    const inner = function (K) {
      return run.call(this, link.peek ? link.peek(K) : K);
    };
    inner.own = run;
    e.run = inner;
  }
export function fail(E, e, what, err) {
  report(E, e).error = String(err?.message || err);
  if (E.options?.tune?.hstrict) throw err;
  console.warn(`j8 ${keyOf(e)} ${what} skipped: ` + (err?.stack || err));
  E.loadLog?.push(`j8 ${keyOf(e)} ${what} skipped: ` + err);
}

export async function materials(M, E) {
  if (on(E) && !E.genOpts?.draft)
    growAhead(
      active(E)
        .filter((e) => e.grown)
        .map((e) => e.grown),
    );
  for (const e of active(E))
    if (e.materials)
      try {
        await e.materials(M, E);
      } catch (err) {
        fail(E, e, 'materials', err);
      }
}

export function ahead(E, only) {
  try {
    if (E.genOpts?.draft) return;
    const A = active(E),
      L = A.filter((e) => typeof e.ahead === 'function' && (!only || only.includes(e.part)));
    growAhead(A.filter((e) => e.grown).map((e) => e.grown));
    if (L.length && E.acts?.length)
      Promise.resolve(
        L[0].ahead(
          E,
          L.map((e) => e.part),
        ),
      ).catch(() => {});
  } catch {}
}

const runners = (E) => active(E).filter((e) => typeof e.run === 'function');
export const on = (E) => runners(E).length > 0;
const guard = async (E, f, dflt) => {
  try {
    return await f();
  } catch (err) {
    E.j8scene = null;
    if (E.options?.tune?.hstrict) throw err;
    console.warn('j8 skipped: ' + (err?.stack || err));
    E.loadLog?.push('j8 skipped: ' + err);
    return dflt;
  }
};

export async function last(parts, c) {
  const E = c.engine;
  const S = await guard(E, async () => (await import('./core/run.js')).run(parts, c, runners(E)), null);
  dropGrown();
  if (!S) return parts;
  const air = E.draftLast;
  if (!air) {
    await guard(E, () => S.finish(parts, false));
    return parts;
  }
  E.draftLast = async (ps, cx) => {
    E.draftLast = air;
    const more = S.forAir();
    const out = (await air(more.length ? ps.concat(more) : ps, cx)) || ps;
    const rest = more.length ? S.fromAir(out, ps, more) : out;
    await guard(E, () => S.finish(rest, true));
    return rest;
  };
  return parts;
}

export function objects(ORDER, MODULES, partToObject) {
  ORDER.push([
    'j8',
    {
      object: (p, o, E) => (E?.j8scene ? E.j8scene.post(p, o) : o),
      afterLoad: (E) => {
        if (!E?.j8scene && !E?.j8dlod && !E?.dlodJobs?.some((j) => j?.j8)) return;
        for (const e of ORDER) if (e[0] === 'j8free') e[1] = {};
        ORDER.push([
          'j8free',
          {
            afterLoad: async (e, r) => {
              try {
                (await import('./core/release.js')).release(e, r);
              } catch (err) {
                console.warn('j8 release: ' + err);
              }
            },
          },
        ]);
      },
    },
  ]);
  link.ORDER = ORDER;
  link.MODULES = MODULES;
  link.partToObject = partToObject;
}
export const link = {};
