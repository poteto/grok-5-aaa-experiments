
const __zstdRoot = {};



/*
MIT License

Copyright (c) 2020 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(function (root) {


var ab = ArrayBuffer, u8 = Uint8Array, u16 = Uint16Array, i16 = Int16Array, u32 = Uint32Array, i32 = Int32Array;
var slc = function (v, s, e) {
    if (u8.prototype.slice)
        return u8.prototype.slice.call(v, s, e);
    if (s == null || s < 0)
        s = 0;
    if (e == null || e > v.length)
        e = v.length;
    var n = new u8(e - s);
    n.set(v.subarray(s, e));
    return n;
};
var fill = function (v, n, s, e) {
    if (u8.prototype.fill)
        return u8.prototype.fill.call(v, n, s, e);
    if (s == null || s < 0)
        s = 0;
    if (e == null || e > v.length)
        e = v.length;
    for (; s < e; ++s)
        v[s] = n;
    return v;
};
var cpw = function (v, t, s, e) {
    if (u8.prototype.copyWithin)
        return u8.prototype.copyWithin.call(v, t, s, e);
    if (s == null || s < 0)
        s = 0;
    if (e == null || e > v.length)
        e = v.length;
    while (s < e) {
        v[t++] = v[s++];
    }
};



var ZstdErrorCode = {
    InvalidData: 0,
    WindowSizeTooLarge: 1,
    InvalidBlockType: 2,
    FSEAccuracyTooHigh: 3,
    DistanceTooFarBack: 4,
    UnexpectedEOF: 5
};

var ec = [
    'invalid zstd data',
    'window size too large (>2046MB)',
    'invalid block type',
    'FSE accuracy too high',
    'match distance too far back',
    'unexpected EOF'
];
var err = function (ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
        Error.captureStackTrace(e, err);
    if (!nt)
        throw e;
    return e;
};
var rb = function (d, b, n) {
    var i = 0, o = 0;
    for (; i < n; ++i)
        o |= d[b++] << (i << 3);
    return o;
};
var b4 = function (d, b) { return (d[b] | (d[b + 1] << 8) | (d[b + 2] << 16) | (d[b + 3] << 24)) >>> 0; };

var rzfh = function (dat, w) {
    var n3 = dat[0] | (dat[1] << 8) | (dat[2] << 16);
    if (n3 == 0x2FB528 && dat[3] == 253) {

        var flg = dat[4];

        var ss = (flg >> 5) & 1, cc = (flg >> 2) & 1, df = flg & 3, fcf = flg >> 6;
        if (flg & 8)
            err(0);

        var bt = 6 - ss;

        var db = df == 3 ? 4 : df;

        var di = rb(dat, bt, db);
        bt += db;

        var fsb = fcf ? (1 << fcf) : ss;

        var fss = rb(dat, bt, fsb) + ((fcf == 1) && 256);

        var ws = fss;
        if (!ss) {

            var wb = 1 << (10 + (dat[5] >> 3));
            ws = wb + (wb >> 3) * (dat[5] & 7);
        }
        if (ws > 2145386496)
            err(1);
        var buf = new u8((w == 1 ? (fss || ws) : w ? 0 : ws) + 12);
        buf[0] = 1, buf[4] = 4, buf[8] = 8;
        return {
            b: bt + fsb,
            y: 0,
            l: 0,
            d: di,
            w: (w && w != 1) ? w : buf.subarray(12),
            e: ws,
            o: new i32(buf.buffer, 0, 3),
            u: fss,
            c: cc,
            m: Math.min(131072, ws)
        };
    }
    else if (((n3 >> 4) | (dat[3] << 20)) == 0x184D2A5) {

        return b4(dat, 4) + 8;
    }
    err(0);
};

var msb = function (val) {
    if (val > 0 && val < 1073741824) return 31 - Math.clz32(val);
    var bits = 0;
    for (; (1 << bits) <= val; ++bits)
        ;
    return bits - 1;
};

var rfse = function (dat, bt, mal) {

    var tpos = (bt << 3) + 4;

    var al = (dat[bt] & 15) + 5;
    if (al > mal)
        err(3);

    var sz = 1 << al;

    var probs = sz, sym = -1, re = -1, i = -1, ht = sz;

    var buf = new ab(512 + (sz << 2));
    var freq = new i16(buf, 0, 256);

    var dstate = new u16(buf, 0, 256);
    var nstate = new u16(buf, 512, sz);
    var bb1 = 512 + (sz << 1);
    var syms = new u8(buf, bb1, sz);
    var nbits = new u8(buf, bb1 + sz);
    while (sym < 255 && probs > 0) {
        var bits = msb(probs + 1);
        var cbt = tpos >> 3;

        var msk = (1 << (bits + 1)) - 1;
        var val = ((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (tpos & 7)) & msk;

        var msk1fb = (1 << bits) - 1;

        var msv = msk - probs - 1;

        var sval = val & msk1fb;
        if (sval < msv)
            tpos += bits, val = sval;
        else {
            tpos += bits + 1;
            if (val > msk1fb)
                val -= msv;
        }
        freq[++sym] = --val;
        if (val == -1) {
            probs += val;
            syms[--ht] = sym;
        }
        else
            probs -= val;
        if (!val) {
            do {

                var rbt = tpos >> 3;
                re = ((dat[rbt] | (dat[rbt + 1] << 8)) >> (tpos & 7)) & 3;
                tpos += 2;
                sym += re;
            } while (re == 3);
        }
    }
    if (sym > 255 || probs)
        err(0);
    var sympos = 0;

    var sstep = (sz >> 1) + (sz >> 3) + 3;

    var smask = sz - 1;
    for (var s = 0; s <= sym; ++s) {
        var sf = freq[s];
        if (sf < 1) {
            dstate[s] = -sf;
            continue;
        }

        for (i = 0; i < sf; ++i) {
            syms[sympos] = s;
            do {
                sympos = (sympos + sstep) & smask;
            } while (sympos >= ht);
        }
    }

    if (sympos)
        err(0);
    for (i = 0; i < sz; ++i) {

        var ns = dstate[syms[i]]++;

        var nb = nbits[i] = al - msb(ns);
        nstate[i] = (ns << nb) - sz;
    }
    return [(tpos + 7) >> 3, {
            b: al,
            s: syms,
            n: nbits,
            t: nstate
        }];
};

var rhu = function (dat, bt) {

    var i = 0, wc = -1;

    var buf = new u8(292), hb = dat[bt];

    var hw = buf.subarray(0, 256);

    var rc = buf.subarray(256, 268);

    var ri = new u16(buf.buffer, 268);

    if (hb < 128) {

        var _a = rfse(dat, bt + 1, 6), ebt = _a[0], fdt = _a[1];
        bt += hb;
        var epos = ebt << 3;

        var lb = dat[bt];
        if (!lb)
            err(0);

        var st1 = 0, st2 = 0, btr1 = fdt.b, btr2 = btr1;


        var fpos = (++bt << 3) - 8 + msb(lb);
        for (;;) {
            fpos -= btr1;
            if (fpos < epos)
                break;
            var cbt = fpos >> 3;
            st1 += ((dat[cbt] | (dat[cbt + 1] << 8)) >> (fpos & 7)) & ((1 << btr1) - 1);
            hw[++wc] = fdt.s[st1];
            fpos -= btr2;
            if (fpos < epos)
                break;
            cbt = fpos >> 3;
            st2 += ((dat[cbt] | (dat[cbt + 1] << 8)) >> (fpos & 7)) & ((1 << btr2) - 1);
            hw[++wc] = fdt.s[st2];
            btr1 = fdt.n[st1];
            st1 = fdt.t[st1];
            btr2 = fdt.n[st2];
            st2 = fdt.t[st2];
        }
        if (++wc > 255)
            err(0);
    }
    else {
        wc = hb - 127;
        for (; i < wc; i += 2) {
            var byte = dat[++bt];
            hw[i] = byte >> 4;
            hw[i + 1] = byte & 15;
        }
        ++bt;
    }

    var wes = 0;
    for (i = 0; i < wc; ++i) {
        var wt = hw[i];

        if (wt > 11)
            err(0);
        wes += wt && (1 << (wt - 1));
    }

    var mb = msb(wes) + 1;

    var ts = 1 << mb;

    var rem = ts - wes;

    if (rem & (rem - 1))
        err(0);
    hw[wc++] = msb(rem) + 1;
    for (i = 0; i < wc; ++i) {
        var wt = hw[i];
        ++rc[hw[i] = wt && (mb + 1 - wt)];
    }

    var hbuf = new u8(ts << 1);

    var syms = hbuf.subarray(0, ts), nb = hbuf.subarray(ts);
    ri[mb] = 0;
    for (i = mb; i > 0; --i) {
        var pv = ri[i];
        fill(nb, i, pv, ri[i - 1] = pv + rc[i] * (1 << (mb - i)));
    }
    if (ri[0] != ts)
        err(0);
    for (i = 0; i < wc; ++i) {
        var bits = hw[i];
        if (bits) {
            var code = ri[bits];
            fill(syms, i, code, ri[bits] = code + (1 << (mb - bits)));
        }
    }
    return [bt, {
            n: nb,
            b: mb,
            s: syms
        }];
};



var dllt = /*#__PURE__*/ rfse(/*#__PURE__*/ new u8([
    81, 16, 99, 140, 49, 198, 24, 99, 12, 33, 196, 24, 99, 102, 102, 134, 70, 146, 4
]), 0, 6)[1];

var dmlt = /*#__PURE__*/ rfse(/*#__PURE__*/ new u8([
    33, 20, 196, 24, 99, 140, 33, 132, 16, 66, 8, 33, 132, 16, 66, 8, 33, 68, 68, 68, 68, 68, 68, 68, 68, 36, 9
]), 0, 6)[1];

var doct = /*#__PURE__ */ rfse(/*#__PURE__*/ new u8([
    32, 132, 16, 66, 102, 70, 68, 68, 68, 68, 36, 73, 2
]), 0, 5)[1];

var b2bl = function (b, s) {
    var len = b.length, bl = new i32(len);
    for (var i = 0; i < len; ++i) {
        bl[i] = s;
        s += 1 << b[i];
    }
    return bl;
};

var llb = /*#__PURE__ */ new u8(( /*#__PURE__ */new i32([
    0, 0, 0, 0, 16843009, 50528770, 134678020, 202050057, 269422093
])).buffer, 0, 36);

var llbl = /*#__PURE__ */ b2bl(llb, 0);

var mlb = /*#__PURE__ */ new u8(( /*#__PURE__ */new i32([
    0, 0, 0, 0, 0, 0, 0, 0, 16843009, 50528770, 117769220, 185207048, 252579084, 16
])).buffer, 0, 53);

var mlbl = /*#__PURE__ */ b2bl(mlb, 3);

var dhu = function (dat, out, hu) {
    var len = dat.length, ss = out.length, lb = dat[len - 1], msk = (1 << hu.b) - 1, eb = -hu.b;
    if (!lb)
        err(0);
    var st = 0, btr = hu.b, pos = (len << 3) - 8 + msb(lb) - btr, i = -1;
    for (; pos > eb && i < ss;) {
        var cbt = pos >> 3;
        var val = (dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (pos & 7);
        st = ((st << btr) | val) & msk;
        out[++i] = hu.s[st];
        pos -= (btr = hu.n[st]);
    }
    if (pos != eb || i + 1 != ss)
        err(0);
};


var dhu4 = function (dat, out, hu) {
    var bt = 6;
    var ss = out.length, sz1 = (ss + 3) >> 2, sz2 = sz1 << 1, sz3 = sz1 + sz2;
    dhu(dat.subarray(bt, bt += dat[0] | (dat[1] << 8)), out.subarray(0, sz1), hu);
    dhu(dat.subarray(bt, bt += dat[2] | (dat[3] << 8)), out.subarray(sz1, sz2), hu);
    dhu(dat.subarray(bt, bt += dat[4] | (dat[5] << 8)), out.subarray(sz2, sz3), hu);
    dhu(dat.subarray(bt), out.subarray(sz3), hu);
};

var rzb = function (dat, st, out) {
    var _a;
    var bt = st.b;

    var b0 = dat[bt], btype = (b0 >> 1) & 3;
    st.l = b0 & 1;
    var sz = (b0 >> 3) | (dat[bt + 1] << 5) | (dat[bt + 2] << 13);

    var ebt = (bt += 3) + sz;
    if (btype == 1) {
        if (bt >= dat.length)
            return;
        st.b = bt + 1;
        if (out) {
            fill(out, dat[bt], st.y, st.y += sz);
            return out;
        }
        return fill(new u8(sz), dat[bt]);
    }
    if (ebt > dat.length)
        return;
    if (btype == 0) {
        st.b = ebt;
        if (out) {
            out.set(dat.subarray(bt, ebt), st.y);
            st.y += sz;
            return out;
        }
        return slc(dat, bt, ebt);
    }
    if (btype == 2) {

        var b3 = dat[bt], lbt = b3 & 3, sf = (b3 >> 2) & 3;

        var lss = b3 >> 4, lcs = 0, s4 = 0;
        if (lbt < 2) {
            if (sf & 1)
                lss |= (dat[++bt] << 4) | ((sf & 2) && (dat[++bt] << 12));
            else
                lss = b3 >> 3;
        }
        else {
            s4 = sf;
            if (sf < 2)
                lss |= ((dat[++bt] & 63) << 4), lcs = (dat[bt] >> 6) | (dat[++bt] << 2);
            else if (sf == 2)
                lss |= (dat[++bt] << 4) | ((dat[++bt] & 3) << 12), lcs = (dat[bt] >> 2) | (dat[++bt] << 6);
            else
                lss |= (dat[++bt] << 4) | ((dat[++bt] & 63) << 12), lcs = (dat[bt] >> 6) | (dat[++bt] << 2) | (dat[++bt] << 10);
        }
        ++bt;

        var buf = out ? out.subarray(st.y, st.y + st.m) : new u8(st.m);

        var spl = buf.length - lss;
        if (lbt == 0)
            buf.set(dat.subarray(bt, bt += lss), spl);
        else if (lbt == 1)
            fill(buf, dat[bt++], spl);
        else {

            var hu = st.h;
            if (lbt == 2) {
                var hud = rhu(dat, bt);

                lcs += bt - (bt = hud[0]);
                st.h = hu = hud[1];
            }
            else if (!hu)
                err(0);
            (s4 ? dhu4 : dhu)(dat.subarray(bt, bt += lcs), buf.subarray(spl), hu);
        }

        var ns = dat[bt++];
        if (ns) {
            if (ns == 255)
                ns = (dat[bt++] | (dat[bt++] << 8)) + 0x7F00;
            else if (ns > 127)
                ns = ((ns - 128) << 8) | dat[bt++];

            var scm = dat[bt++];
            if (scm & 3)
                err(0);
            var dts = [dmlt, doct, dllt];
            for (var i = 2; i > -1; --i) {
                var md = (scm >> ((i << 1) + 2)) & 3;
                if (md == 1) {

                    var rbuf = new u8([0, 0, dat[bt++]]);
                    dts[i] = {
                        s: rbuf.subarray(2, 3),
                        n: rbuf.subarray(0, 1),
                        t: new u16(rbuf.buffer, 0, 1),
                        b: 0
                    };
                }
                else if (md == 2) {

                    _a = rfse(dat, bt, 9 - (i & 1)), bt = _a[0], dts[i] = _a[1];
                }
                else if (md == 3) {
                    if (!st.t)
                        err(0);
                    dts[i] = st.t[i];
                }
            }
            var _b = st.t = dts, mlt = _b[0], oct = _b[1], llt = _b[2];
            var lb = dat[ebt - 1];
            if (!lb)
                err(0);
            var spos = (ebt << 3) - 8 + msb(lb) - llt.b, cbt = spos >> 3, oubt = 0;
            var lst = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << llt.b) - 1);
            cbt = (spos -= oct.b) >> 3;
            var ost = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << oct.b) - 1);
            cbt = (spos -= mlt.b) >> 3;
            var mst = ((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << mlt.b) - 1);
            for (++ns; --ns;) {
                var llc = llt.s[lst];
                var lbtr = llt.n[lst];
                var mlc = mlt.s[mst];
                var mbtr = mlt.n[mst];
                var ofc = oct.s[ost];
                var obtr = oct.n[ost];
                cbt = (spos -= ofc) >> 3;
                var ofp = 1 << ofc;
                var off = ofp + (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16) | (dat[cbt + 3] << 24)) >>> (spos & 7)) & (ofp - 1));
                cbt = (spos -= mlb[mlc]) >> 3;
                var ml = mlbl[mlc] + (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (spos & 7)) & ((1 << mlb[mlc]) - 1));
                cbt = (spos -= llb[llc]) >> 3;
                var ll = llbl[llc] + (((dat[cbt] | (dat[cbt + 1] << 8) | (dat[cbt + 2] << 16)) >> (spos & 7)) & ((1 << llb[llc]) - 1));
                cbt = (spos -= lbtr) >> 3;
                lst = llt.t[lst] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << lbtr) - 1));
                cbt = (spos -= mbtr) >> 3;
                mst = mlt.t[mst] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << mbtr) - 1));
                cbt = (spos -= obtr) >> 3;
                ost = oct.t[ost] + (((dat[cbt] | (dat[cbt + 1] << 8)) >> (spos & 7)) & ((1 << obtr) - 1));
                if (off > 3) {
                    st.o[2] = st.o[1];
                    st.o[1] = st.o[0];
                    st.o[0] = off -= 3;
                }
                else {
                    var idx = off - (ll != 0);
                    if (idx) {
                        off = idx == 3 ? st.o[0] - 1 : st.o[idx];
                        if (idx > 1)
                            st.o[2] = st.o[1];
                        st.o[1] = st.o[0];
                        st.o[0] = off;
                    }
                    else
                        off = st.o[0];
                }
                for (var i = 0; i < ll; ++i) {
                    buf[oubt + i] = buf[spl + i];
                }
                oubt += ll, spl += ll;
                var stin = oubt - off;
                if (stin < 0) {
                    var len = -stin;
                    var bs = st.e + stin;
                    if (len > ml)
                        len = ml;
                    for (var i = 0; i < len; ++i) {
                        buf[oubt + i] = st.w[bs + i];
                    }
                    oubt += len, ml -= len, stin = 0;
                }
                for (var i = 0; i < ml; ++i) {
                    buf[oubt + i] = buf[stin + i];
                }
                oubt += ml;
            }
            if (oubt != spl) {
                while (spl < buf.length) {
                    buf[oubt++] = buf[spl++];
                }
            }
            else
                oubt = buf.length;
            if (out)
                st.y += oubt;
            else
                buf = slc(buf, 0, oubt);
        }
        else if (out) {
            st.y += lss;
            if (spl) {
                for (var i = 0; i < lss; ++i) {
                    buf[i] = buf[spl + i];
                }
            }
        }
        else if (spl)
            buf = slc(buf, spl);
        st.b = ebt;
        return buf;
    }
    err(2);
};

var cct = function (bufs, ol) {
    if (bufs.length == 1)
        return bufs[0];
    var buf = new u8(ol);
    for (var i = 0, b = 0; i < bufs.length; ++i) {
        var chk = bufs[i];
        buf.set(chk, b);
        b += chk.length;
    }
    return buf;
};









function decompress(dat, buf) {
    var bufs = [], nb = +!buf;
    var bt = 0, ol = 0;
    for (; dat.length;) {
        var st = rzfh(dat, nb || buf);
        if (typeof st == 'object') {
            if (nb) {
                buf = null;
                if (st.w.length == st.u) {
                    bufs.push(buf = st.w);
                    ol += st.u;
                }
            }
            else {
                bufs.push(buf);
                st.e = 0;
            }
            for (; !st.l;) {
                var blk = rzb(dat, st, buf);
                if (!blk)
                    err(5);
                if (buf)
                    st.e = st.y;
                else {
                    bufs.push(blk);
                    ol += blk.length;
                    cpw(st.w, 0, blk.length);
                    st.w.set(blk, st.w.length - blk.length);
                }
            }
            bt = st.b + (st.c * 4);
        }
        else
            bt = st;
        dat = dat.subarray(bt);
    }
    return cct(bufs, ol);
}



var Decompress = /*#__PURE__*/ (function () {
    



    function Decompress(ondata) {
        this.ondata = ondata;
        this.c = [];
        this.l = 0;
        this.z = 0;
    }
    




    Decompress.prototype.push = function (chunk, final) {
        if (typeof this.s == 'number') {
            var sub = Math.min(chunk.length, this.s);
            chunk = chunk.subarray(sub);
            this.s -= sub;
        }
        var sl = chunk.length;
        var ncs = sl + this.l;
        if (!this.s) {
            if (final) {
                if (!ncs) {
                    this.ondata(new u8(0), true);
                    return;
                }

                if (ncs < 5)
                    err(5);
            }
            else if (ncs < 18) {
                this.c.push(chunk);
                this.l = ncs;
                return;
            }
            if (this.l) {
                this.c.push(chunk);
                chunk = cct(this.c, ncs);
                this.c = [];
                this.l = 0;
            }
            if (typeof (this.s = rzfh(chunk)) == 'number')
                return this.push(chunk, final);
        }
        if (typeof this.s != 'number') {
            if (ncs < (this.z || 3)) {
                if (final)
                    err(5);
                this.c.push(chunk);
                this.l = ncs;
                return;
            }
            if (this.l) {
                this.c.push(chunk);
                chunk = cct(this.c, ncs);
                this.c = [];
                this.l = 0;
            }
            if (!this.z && ncs < (this.z = (chunk[this.s.b] & 2) ? 4 : 3 + ((chunk[this.s.b] >> 3) | (chunk[this.s.b + 1] << 5) | (chunk[this.s.b + 2] << 13)))) {
                if (final)
                    err(5);
                this.c.push(chunk);
                this.l = ncs;
                return;
            }
            else
                this.z = 0;
            for (;;) {
                var blk = rzb(chunk, this.s);
                if (!blk) {
                    if (final)
                        err(5);
                    var adc = chunk.subarray(this.s.b);
                    this.s.b = 0;
                    this.c.push(adc), this.l += adc.length;
                    return;
                }
                else {
                    this.ondata(blk, false);
                    cpw(this.s.w, 0, blk.length);
                    this.s.w.set(blk, this.s.w.length - blk.length);
                }
                if (this.s.l) {
                    var rest = chunk.subarray(this.s.b);
                    this.s = this.s.c * 4;
                    this.push(rest, final);
                    return;
                }
            }
        }
        else if (final)
            err(5);
    };
    return Decompress;
}());



var FAIL = {}, NOBUF = new u8(1);
var hiBit = function (v) { return 31 - Math.clz32(v); };
var LIT = new u8(131072 + 64);

var BLK = new u8(131072 + 64), BDV = new DataView(BLK.buffer);

function seqTable(t, kind) {
    if (t.q) return t.q;
    var n = t.s.length, q = new i32(n * 2);
    for (var i = 0; i < n; ++i) {
        var c = t.s[i], xb, base;
        if (kind === 0) { if (c > 52) throw FAIL; xb = mlb[c]; base = mlbl[c]; }
        else if (kind === 1) { if (c > 28) throw FAIL; xb = c; base = 1 << c; }
        else { if (c > 35) throw FAIL; xb = llb[c]; base = llbl[c]; }
        q[i * 2] = t.t[i] | (t.n[i] << 10) | (xb << 16); q[i * 2 + 1] = base;
    }
    return t.q = q;
}
function hufTable(h) {
    if (h.q) return h.q;
    var n = 1 << h.b, q = new u16(n);
    for (var i = 0; i < n; ++i) q[i] = h.s[i] | (h.n[i] << 8);
    return h.q = q;
}

function hufStream(dat, s, e, q, mb, o, n) {
    var lb = dat[e - 1];
    if (e <= s || !lb) throw FAIL;
    var pos = (e << 3) - 8 + hiBit(lb), end = s << 3, sh = 32 - mb, i = o, stop = o + n, L = LIT;

    if (mb <= 12) {
        while (i + 4 <= stop && pos - end >= 64) {
            var c = (pos - 25) >> 3, v = (BDV.getInt32(c, true) << (32 - 25 - ((pos - 25) & 7))), x;
            x = q[v >>> sh]; L[i] = x; v <<= x >> 8; pos -= x >> 8;
            x = q[v >>> sh]; L[i + 1] = x; pos -= x >> 8;
            c = (pos - 25) >> 3; v = (BDV.getInt32(c, true) << (32 - 25 - ((pos - 25) & 7)));
            x = q[v >>> sh]; L[i + 2] = x; v <<= x >> 8; pos -= x >> 8;
            x = q[v >>> sh]; L[i + 3] = x; pos -= x >> 8;
            i += 4;
        }
    }
    var msk = (1 << mb) - 1;
    for (; i < stop; ++i) {
        if (pos <= end) throw FAIL;
        var p = pos - mb, cb = p >> 3, val;
        if (p >= end) val = ((dat[cb] | (dat[cb + 1] << 8) | (dat[cb + 2] << 16)) >> (p & 7)) & msk;
        else val = (((dat[s] | (dat[s + 1] << 8)) << (end - p))) & msk;
        var y = q[val]; L[i] = y; pos -= y >> 8;
    }
    if (pos !== end) throw FAIL;
}
function fastFrame(dat) {
    var st = rzfh(dat, NOBUF);
    if (typeof st !== 'object' || st.d) return null;

    var bt = st.b, bound = 0, last = 0, m = st.m;
    while (!last) {
        if (bt + 3 > dat.length) return null;
        var b0 = dat[bt], ty = (b0 >> 1) & 3, sz = (b0 >> 3) | (dat[bt + 1] << 5) | (dat[bt + 2] << 13);
        last = b0 & 1; bt += 3;
        if (ty === 3 || sz > m) return null;
        bound += ty === 2 ? m : sz; bt += ty === 1 ? 1 : sz;
        if (bt > dat.length) return null;
    }
    if (bt + st.c * 4 !== dat.length) return null;
    var known = st.u > 0;
    if (known && st.u > bound) return null;
    var cap = known ? st.u : bound, pre = known ? 12 : 0;
    if (cap > 1 << 28 || (!known && cap > (1 << 24) && cap > dat.length * 64)) return null;
    var whole = new u8(pre + cap), out = pre ? whole.subarray(pre) : whole;
    var y = 0, r0 = 1, r1 = 4, r2 = 8, hu = null, tabs = null, L = LIT;
    bt = st.b; last = 0;
    while (!last) {
        var h0 = dat[bt], btype = (h0 >> 1) & 3, bsz = (h0 >> 3) | (dat[bt + 1] << 5) | (dat[bt + 2] << 13);
        last = h0 & 1; bt += 3;
        if (btype === 0) { if (y + bsz > cap) throw FAIL; out.set(dat.subarray(bt, bt + bsz), y); y += bsz; bt += bsz; continue; }
        if (btype === 1) { if (y + bsz > cap) throw FAIL; out.fill(dat[bt], y, y + bsz); y += bsz; bt += 1; continue; }
        var nxt = bt + bsz, dat0 = dat; BLK.set(dat.subarray(bt, nxt), 16); dat = BLK; bt = 16;
        var ebt = bt + bsz, b3 = dat[bt], lbt = b3 & 3, sf = (b3 >> 2) & 3, lss = b3 >> 4, lcs = 0, s4 = 0;
        if (lbt < 2) {
            if (sf & 1) lss |= (dat[++bt] << 4) | ((sf & 2) && (dat[++bt] << 12)); else lss = b3 >> 3;
        } else {
            s4 = sf;
            if (sf < 2) lss |= ((dat[++bt] & 63) << 4), lcs = (dat[bt] >> 6) | (dat[++bt] << 2);
            else if (sf == 2) lss |= (dat[++bt] << 4) | ((dat[++bt] & 3) << 12), lcs = (dat[bt] >> 2) | (dat[++bt] << 6);
            else lss |= (dat[++bt] << 4) | ((dat[++bt] & 63) << 12), lcs = (dat[bt] >> 6) | (dat[++bt] << 2) | (dat[++bt] << 10);
        }
        ++bt;
        if (lss > m || lss > cap - y) throw FAIL;
        if (lbt === 0) { if (bt + lss > ebt) throw FAIL; L.set(dat.subarray(bt, bt + lss)); bt += lss; }
        else if (lbt === 1) L.fill(dat[bt++], 0, lss);
        else {
            if (lbt === 2) { var hud = rhu(dat, bt); lcs += bt - (bt = hud[0]); hu = hud[1]; }
            else if (!hu) throw FAIL;
            if (lcs <= 0 || bt + lcs > ebt) throw FAIL;
            var hq = hufTable(hu), mb = hu.b;
            if (s4) {
                var q1 = (lss + 3) >> 2; if (q1 * 3 > lss) throw FAIL;
                var a1 = bt + 6, a2 = a1 + (dat[bt] | (dat[bt + 1] << 8)), a3 = a2 + (dat[bt + 2] | (dat[bt + 3] << 8)), a4 = a3 + (dat[bt + 4] | (dat[bt + 5] << 8));
                if (a4 >= bt + lcs) throw FAIL;
                hufStream(dat, a1, a2, hq, mb, 0, q1); hufStream(dat, a2, a3, hq, mb, q1, q1); hufStream(dat, a3, a4, hq, mb, q1 * 2, q1); hufStream(dat, a4, bt + lcs, hq, mb, q1 * 3, lss - q1 * 3);
            } else hufStream(dat, bt, bt + lcs, hq, mb, 0, lss);
            bt += lcs;
        }
        var ns = dat[bt++], li = 0;
        if (ns) {
            if (ns == 255) ns = (dat[bt++] | (dat[bt++] << 8)) + 0x7F00;
            else if (ns > 127) ns = ((ns - 128) << 8) | dat[bt++];
            var scm = dat[bt++];
            if (scm & 3) throw FAIL;
            var dts = [dmlt, doct, dllt];
            for (var k = 2; k > -1; --k) {
                var md = (scm >> ((k << 1) + 2)) & 3;
                if (md == 1) dts[k] = { s: new u8([dat[bt++]]), n: new u8(1), t: new u16(1), b: 0 };
                else if (md == 2) { var fr = rfse(dat, bt, 9 - (k & 1)); bt = fr[0]; dts[k] = fr[1]; }
                else if (md == 3) { if (!tabs) throw FAIL; dts[k] = tabs[k]; }
            }
            tabs = dts;
            var MT = seqTable(dts[0], 0), OT = seqTable(dts[1], 1), LT = seqTable(dts[2], 2);
            var lb = dat[ebt - 1];
            if (!lb || ebt <= bt) throw FAIL;
            var pos = (ebt << 3) - 8 + hiBit(lb), c, nb;
            nb = dts[2].b; c = (pos -= nb) >> 3; var lst = ((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << nb) - 1);
            nb = dts[1].b; c = (pos -= nb) >> 3; var ost = ((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << nb) - 1);
            nb = dts[0].b; c = (pos -= nb) >> 3; var mst = ((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << nb) - 1);
            var floorBit = bt << 3;
            for (; ns > 0; --ns) {
                var le = LT[lst * 2], me = MT[mst * 2], oe = OT[ost * 2], v;
                nb = oe >> 16; c = (pos -= nb) >> 3;
                var off = OT[ost * 2 + 1] + ((BDV.getInt32(c, true) >>> (pos & 7)) & ((1 << nb) - 1));
                var mbits = me >> 16, lbits = le >> 16, ml = MT[mst * 2 + 1], ll = LT[lst * 2 + 1];
                if (mbits + lbits <= 25) {
                    nb = mbits + lbits; c = (pos -= nb) >> 3;
                    v = BDV.getInt32(c, true) >>> (pos & 7);
                    ll += v & ((1 << lbits) - 1); ml += (v >>> lbits) & ((1 << mbits) - 1);
                } else {
                    c = (pos -= mbits) >> 3; ml += ((dat[c] | (dat[c + 1] << 8) | (dat[c + 2] << 16)) >> (pos & 7)) & ((1 << mbits) - 1);
                    c = (pos -= lbits) >> 3; ll += ((dat[c] | (dat[c + 1] << 8) | (dat[c + 2] << 16)) >> (pos & 7)) & ((1 << lbits) - 1);
                }
                if (ns > 1) {
                    var b1 = (le >> 10) & 63, b2 = (me >> 10) & 63, b3_ = (oe >> 10) & 63;
                    if (b1 + b2 + b3_ <= 25) {
                        c = (pos -= b1 + b2 + b3_) >> 3;
                        v = BDV.getInt32(c, true) >>> (pos & 7);
                        ost = (oe & 1023) + (v & ((1 << b3_) - 1)); v >>>= b3_;
                        mst = (me & 1023) + (v & ((1 << b2) - 1)); v >>>= b2;
                        lst = (le & 1023) + (v & ((1 << b1) - 1));
                    } else {
                        c = (pos -= b1) >> 3; lst = (le & 1023) + (((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << b1) - 1));
                        c = (pos -= b2) >> 3; mst = (me & 1023) + (((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << b2) - 1));
                        c = (pos -= b3_) >> 3; ost = (oe & 1023) + (((dat[c] | (dat[c + 1] << 8)) >> (pos & 7)) & ((1 << b3_) - 1));
                    }
                } else if (pos !== floorBit) throw FAIL;
                if (off > 3) { r2 = r1; r1 = r0; r0 = off -= 3; }
                else {
                    var idx = off - (ll !== 0 ? 1 : 0);
                    if (idx === 0) off = r0;
                    else { off = idx === 1 ? r1 : idx === 2 ? r2 : r0 - 1; if (idx > 1) r2 = r1; r1 = r0; r0 = off; }
                }
                if (li + ll > lss || y + ll + ml > cap || off <= 0) throw FAIL;
                var i;
                if (ll > 24) { out.set(L.subarray(li, li + ll), y); y += ll; li += ll; }
                else for (i = 0; i < ll; ++i) out[y++] = L[li++];
                var from = y - off;
                if (from < 0) throw FAIL;
                if (ml > 24) {
                    if (off >= ml) { out.copyWithin(y, from, from + ml); y += ml; }
                    else if (off === 1) { out.fill(out[from], y, y + ml); y += ml; }
                    else { var left = ml, have = off; while (left > 0) { var n = have < left ? have : left; out.copyWithin(y, from, from + n); y += n; left -= n; have += n; } }
                } else {
                    var e2 = y + ml;
                    for (; y + 4 <= e2; y += 4, from += 4) { out[y] = out[from]; out[y + 1] = out[from + 1]; out[y + 2] = out[from + 2]; out[y + 3] = out[from + 3]; }
                    for (; y < e2;) out[y++] = out[from++];
                }
            }
        }
        if (li < lss) { if (y + lss - li > cap) throw FAIL; out.set(L.subarray(li, lss), y); y += lss - li; }
        dat = dat0; bt = nxt;
    }
    if (known) { if (y !== cap) throw FAIL; whole[0] = 1; whole[4] = 4; whole[8] = 8; return out; }
    return y === cap ? out : out.slice(0, y);
}
function decompressFast(dat, buf) {
    if (!buf && dat instanceof u8 && dat.length > 8) {
        try { var r = fastFrame(dat); if (r) return r; } catch (e) { }
    }
    return decompress(dat, buf);
}

root.GalleryZstd = { decompress: decompressFast };
})(__zstdRoot);

import { isRelaid, unrelay } from './relayout.js';
export const decompressZstd = (dat, buf) => { const d = __zstdRoot.GalleryZstd.decompress(dat, buf); return !buf && isRelaid(d) ? unrelay(d) : d; };

export function isZstd(u8) {
  return u8.byteLength >= 4 && u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd;
}
export function isGzip(u8) {
  return u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
}




const unzz = (z) => (z >>> 1) ^ -(z & 1);

function isLaid(u) { return u.byteLength >= 12 && u[0] === 0x58 && u[1] === 0x46 && u[2] === 0x4d && u[3] === 0x31; }

function unlay(src) {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const total = dv.getUint32(4, true), nops = dv.getUint32(8, true);
  const out = new Uint8Array(total), ov = new DataView(out.buffer);
  let s = 12 + nops * 16, o = 0;
  for (let k = 0; k < nops; k++) {
    const h = 12 + k * 16, kind = dv.getUint32(h, true), a = dv.getUint32(h + 4, true), b = dv.getUint32(h + 8, true), c = dv.getUint32(h + 12, true);
    let len = 0;
    if (kind === 0) {
      len = a; out.set(src.subarray(s, s + a), o);
    } else if (kind === 1 || kind === 2) {
      len = a * b;
      for (let j = 0; j < b; j++) {
        const p = s + j * a; let q = o + j;
        if (kind === 1) for (let i = 0; i < a; i++, q += b) out[q] = src[p + i];
        else { let v = 0; for (let i = 0; i < a; i++, q += b) { const z = src[p + i]; v = (v + ((z >>> 1) ^ -(z & 1))) & 255; out[q] = v; } }
      }
    } else if (kind === 3) {
      len = a * b * 2; const n = a * b;
      for (let j = 0; j < b; j++) {
        const p = s + j * a; let v = 0, q = o + j * 2;
        for (let i = 0; i < a; i++, q += b * 2) { const z = src[p + i] | (src[p + n + i] << 8); v = (v + ((z >>> 1) ^ -(z & 1))) & 0xffff; out[q] = v & 255; out[q + 1] = v >> 8; }
      }
    } else if (kind === 4) {
      len = a * b * 4; const n = a * b;
      for (let j = 0; j < b; j++) {
        const p = s + j * a; let v = 0, q = o + j * 4;
        for (let i = 0; i < a; i++, q += b * 4) {
          const z = src[p + i] | (src[p + n + i] << 8) | (src[p + 2 * n + i] << 16) | (src[p + 3 * n + i] << 24);
          v = (v + ((z >>> 1) ^ -(z & 1))) | 0; ov.setInt32(q, v, true);
        }
      }
    } else if (kind === 5) {
      const n = a * b; len = n * c;
      for (let m = 0; m < c; m++) {
        const p = s + m * n, q = o + m * n;
        for (let i0 = 0; i0 < a; i0 += 32) {
          const i1 = Math.min(a, i0 + 32);
          for (let r = 0; r < b; r++) for (let i = i0; i < i1; i++) out[q + r * a + i] = src[p + i * b + r];
        }
      }
    } else if (kind === 6) {
      const n = a * b; len = n * 2; const G = new Uint16Array(n);
      for (let y = 0, i = 0; y < b; y++) for (let x = 0; x < a; x++, i++) {
        const pr = x && y ? G[i - 1] + G[i - a] - G[i - a - 1] : x ? G[i - 1] : y ? G[i - a] : 0;
        const v = (G[i] = pr + unzz(src[s + i] | (src[s + n + i] << 8)));
        out[o + i * 2] = v & 255; out[o + i * 2 + 1] = v >> 8;
      }
    } else if (kind === 7) {
      len = b * c; const H = o - a * 32, first = new Uint32Array(a), cnt = new Uint16Array(a);
      for (let t = 0; t < a; t++) { first[t] = ov.getUint32(H + t * 32, true); cnt[t] = (ov.getUint32(H + t * 32 + 4, true) >> 12) & 4095; }
      for (let m = 0; m < c; m++) {
        let p = s + m * b; const q = o + m * b;
        for (let j = 0; j < 2; j++) for (let t = 0; t < a; t++) if (cnt[t] > j) out[q + first[t] + j] = src[p++];
        for (let t = 0; t < a; t++) for (let j = 2, e = q + first[t]; j < cnt[t]; j++) out[e + j] = src[p++];
      }
    } else throw new Error('unknown asset layout ' + kind);
    s += len; o += len;
  }
  return out;
}

export async function unpackU8(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (isZstd(u8)) { const d = decompressZstd(u8); return isLaid(d) ? unlay(d) : d; }
  if (isGzip(u8)) return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  return u8;
}

export async function unpackAB(input) {
  const u8 = await unpackU8(input);
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8.buffer : u8.slice().buffer;
}


export async function decodeTiledWebP(bufOrBlob, w, h) {
  const blob = bufOrBlob instanceof Blob ? bufOrBlob : new Blob([bufOrBlob], { type: "image/webp" });
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const tw = bmp.width, th = bmp.height;
  const cv = new OffscreenCanvas(tw, th);
  const c2 = cv.getContext("2d", { willReadFrequently: true });
  c2.drawImage(bmp, 0, 0);
  bmp.close();
  const px = c2.getImageData(0, 0, tw, th).data;
  const out = new Uint8Array(w * h * 4);
  if (tw === w * 4 && th === h) {
    for (let y = 0; y < h; y++) {
      const rowIn = y * tw, rowOut = y * w;
      for (let x = 0; x < w; x++) {
        const o = (rowOut + x) * 4;
        out[o]     = px[(rowIn + x) * 4];
        out[o + 1] = px[(rowIn + w + x) * 4];
        out[o + 2] = px[(rowIn + w * 2 + x) * 4];
        out[o + 3] = px[(rowIn + w * 3 + x) * 4];
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      const rTop = y * tw, rBot = (y + h) * tw, rowOut = y * w;
      for (let x = 0; x < w; x++) {
        const o = (rowOut + x) * 4;
        out[o]     = px[(rTop + x) * 4];
        out[o + 1] = px[(rTop + w + x) * 4];
        out[o + 2] = px[(rBot + x) * 4];
        out[o + 3] = px[(rBot + w + x) * 4];
      }
    }
  }
  return out;
}

export const decompress = decompressZstd;
