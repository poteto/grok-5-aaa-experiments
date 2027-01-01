import { Crowns } from './fronds.js';
import { Specimens } from './specimen.js';
import { WING } from './site.js';

export function tape(bits) {
  if (bits == null)
    return {
      s: '',
      ask(v) {
        this.s += v ? '1' : '0';
        return v;
      },
    };
  let i = 0;
  return {
    play: true,
    ask() {
      if (i >= bits.length) throw new Error('crown tape ran out');
      return bits[i++] === '1';
    },
  };
}

const plain = (o) => {
  const out = {};
  for (const k in o) {
    const v = o[k];
    if (v === undefined || typeof v === 'function') continue;
    out[k] =
      k === 'aims'
        ? v.map((a) => (Array.isArray(a) ? Array.from(a) : plain(a)))
        : ArrayBuffer.isView(v)
          ? Array.from(v)
          : v;
  }
  return out;
};

function print(F, EV) {
  const c = 0.25,
    nx = Math.ceil((WING.x1 - WING.x0) / c),
    nz = Math.ceil((WING.z1 - WING.z0) / c),
    f = [],
    e = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = WING.x0 + (i + 0.5) * c,
        z = WING.z0 + (j + 0.5) * c,
        h = F.h(x, z);
      f.push(F.kindAt(x, z) + (F.blocked(x, z, 0.05) ? 8 : 0), Math.round(h * 100));
      let m = 0;
      if (EV.near(x, z))
        for (let k = 0; k < 4; k++) {
          const q = EV.hit(x, h + 0.1 + k * 0.3, z);
          if (q === 1 || q === 2) m |= 1 << k;
        }
      e.push(m);
    }
  return { nx, nz, f, e };
}

export function holdCrowns(H, { F, EV, kit, K, KD, SR, floor, regrowFor }) {
  const now = [],
    live = new Map();
  const sets = [K, KD];
  const span = (KK) => [
    KK.M.n,
    KK.M.ni,
    KK.n,
    KK.crowns,
    KK.tris,
    KK.calm.length,
    SR ? SR.G.length : 0,
    SR ? SR.n : 0,
    SR ? SR.tris : 0,
  ];
  return {
    crown(KK, at, o, own) {
      const t = tape(),
        a = span(KK),
        n = KK.crown(at, { ...o, tape: t });
      if (n && !o.gone) {
        const r = {
          at: Array.from(at),
          d: KK === KD ? 1 : 0,
          f: o.floor ? 1 : 0,
          o: plain(o),
          w: plain({ taxon: own.taxon, old: own.old, floor: own.floor }),
          b: t.s,
          n,
        };
        now.push(r);
        live.set(JSON.stringify(r), { KK, a, z: span(KK) });
      }
      return n;
    },
    done() {
      const P = print(F, EV),
        old = H.get?.('site');
      if (H.record) {
        H.list('site', P);
        H.list('kit', !!kit);
        H.list('crowns', now);
        return [K, KD, SR];
      }
      if (!!H.get('kit') !== !!kit) return [K, KD, SR];
      if (old && old.nx === P.nx && old.nz === P.nz)
        for (let q = 0; q < P.e.length; q++) {
          const x = WING.x0 + ((q % P.nx) + 0.5) * 0.25,
            z = WING.z0 + (((q / P.nx) | 0) + 0.5) * 0.25;
          if (old.f[q * 2] !== P.f[q * 2] || Math.abs(old.f[q * 2 + 1] - P.f[q * 2 + 1]) > 6) H.mark(x, z, 0.25);
          else if (old.e[q] !== P.e[q]) H.mark(x, z, 0.4);
        }
      const list = H.list('crowns', now);
      if (list === now) return [K, KD, SR];
      try {
        const out = sets.map((S) => new Crowns(S.L)),
          R = SR && new Specimens(kit);
        for (const r of list) {
          const KK = out[r.d],
            L = !H.force && live.get(JSON.stringify(r));
          if (L) {
            copy(L, KK, SR, R);
            continue;
          }
          const o = { ...r.o, floor: r.f ? floor : null, rest: r.f ? floor : null, tape: tape(r.b) };
          if (!r.d) o.regrow = regrowFor(r.at, r.w, R);
          KK.crown(r.at, o);
        }
        return [out[0], out[1], R];
      } catch (e) {
        console.warn('stable: crowns ' + e);
        if (H.strict) throw e;
        return [K, KD, SR];
      }
    },
  };
}

function copy({ KK, a, z }, to, SR, R) {
  if (z[1] > a[1]) {
    const M = to.M,
      S = KK.M,
      nv = z[0] - a[0],
      ni = z[1] - a[1],
      v0 = M.n;
    if (v0 + nv > M.cap) {
      while (v0 + nv > M.cap) M.cap *= 2;
      const d = new Float32Array(M.cap * 20);
      d.set(M.d.subarray(0, v0 * 20));
      M.d = d;
    }
    if (M.ni + ni > M.I.length) {
      let n = M.I.length;
      while (M.ni + ni > n) n *= 2;
      const I = new Uint32Array(n);
      I.set(M.I.subarray(0, M.ni));
      M.I = I;
    }
    M.d.set(S.d.subarray(a[0] * 20, z[0] * 20), v0 * 20);
    for (let i = 0; i < ni; i++) M.I[M.ni + i] = S.I[a[1] + i] - a[0] + v0;
    M.n += nv;
    M.ni += ni;
    to.n += z[2] - a[2];
    to.crowns += z[3] - a[3];
    to.tris += z[4] - a[4];
    for (let i = a[5]; i < z[5]; i++) {
      const [p, q, f] = KK.calm[i];
      to.calm.push([p - a[0] + v0, q - a[0] + v0, f]);
    }
  }
  if (SR && z[6] > a[6]) {
    for (let i = a[6]; i < z[6]; i++) R.G.push(SR.G[i]);
    R.n += z[7] - a[7];
    R.tris += z[8] - a[8];
    R.crowns += z[6] - a[6];
  }
}

export function holdLitter(H, list, ok) {
  const rows = list.map((l, i) => [...l, i]),
    out = H.list('litter', rows, (l) => l);
  if (out === rows) return list;
  const fresh = new Set(rows);
  return out
    .filter((l) => fresh.has(l) || ok(l[0], l[2], 0.45))
    .map((l) => (fresh.has(l) ? [...l.slice(0, 5), 1000 + l[5]] : l));
}
