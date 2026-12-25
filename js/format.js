// Readers for the Wii file formats: WAD, U8, LZ77/ASH, TPL, BRLYT, BRLAN, BRFNT/BRFNA, sound.
// Works in the browser and in Node; everything hangs off the global W.
(() => {
const W = globalThis.W ??= {};
const dv = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
class Reader {
  constructor(bytes) { this.b = bytes; this.v = dv(bytes); this.length = bytes.length; }
  u8(o) { return this.v.getUint8(o); }
  u16(o) { return this.v.getUint16(o); }
  s16(o) { return this.v.getInt16(o); }
  u32(o) { return this.v.getUint32(o); }
  f32(o) { return this.v.getFloat32(o); }
  hex(o, n) { return [...this.b.subarray(o, o + n)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  str(o, n = 1e9) { let s = ''; for (let i = o; i < o + n && i < this.length && this.b[i]; i++) s += String.fromCharCode(this.b[i]); return s; }
  utf16(o, n) { let s = ''; for (let i = o; i + 1 < o + n; i += 2) { const c = this.u16(i); if (!c) break; s += String.fromCharCode(c); } return s; }
  sub(o, n) { return new Reader(this.b.subarray(o, o + n)); }
}
W.Reader = Reader;

// ---------- compression ----------
W.lz77 = b => {
  let p = 0;
  if (b[0] === 0x4c && b[1] === 0x5a && b[2] === 0x37 && b[3] === 0x37) p = 4;
  const type = b[p], first = p; let size = b[p + 1] | b[p + 2] << 8 | b[p + 3] << 16; p += 4;
  if (!size) { size = (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; p += 4; }
  if (type >> 4 === 2) return huffman(b, first);
  if (type !== 0x10 && type !== 0x11) throw new Error(W.t`Unknown compression 0x${type.toString(16)}`);
  if (size > 64 << 20) throw new Error(W.t`Implausible unpacked size`);
  const out = new Uint8Array(size); let n = 0;
  while (n < size) {
    if (p >= b.length) throw new Error(W.t`Compressed data ends too early`);
    const f = b[p++];
    for (let i = 7; i >= 0 && n < size; i--) {
      if (!(f >> i & 1)) { out[n++] = b[p++]; continue; }
      let len, off;
      if (type === 0x10) { len = (b[p] >> 4) + 3; off = ((b[p] & 15) << 8 | b[p + 1]) + 1; p += 2; }
      else {
        const k = b[p] >> 4;
        if (k === 0) { len = ((b[p] & 15) << 4 | b[p + 1] >> 4) + 0x11; p++; }
        else if (k === 1) { len = ((b[p] & 15) << 12 | b[p + 1] << 4 | b[p + 2] >> 4) + 0x111; p += 2; }
        else len = k + 1;
        off = ((b[p] & 15) << 8 | b[p + 1]) + 1; p += 2;
      }
      if (off > n) throw new Error(W.t`Compressed data is damaged`);
      while (len-- && n < size) { out[n] = out[n - off]; n++; }
    }
  }
  return out;
};
// Nintendo Huffman (type 0x24 / 0x28), used by the glyph sheets of the system fonts
function huffman(b, p) {
  const bits = b[p] & 15, size = b[p + 1] | b[p + 2] << 8 | b[p + 3] << 16, tree = p + 4;
  let s = tree + (b[tree] + 1) * 2, n = 0, word = 0, left = 0, node = tree + 1, half = -1;
  const out = new Uint8Array(size);
  while (n < size) {
    if (!left) { word = (b[s] | b[s + 1] << 8 | b[s + 2] << 16 | b[s + 3] << 24) >>> 0; s += 4; left = 32; if (s > b.length + 4) throw new Error(W.t`Huffman data ends too early`); }
    const bit = word >>> --left & 1, v = b[node];
    // Offsets count from the start of the tree table, which may itself be unaligned
    const base = ((node - tree) & ~1) + ((v & 0x3f) + 1) * 2 + bit + tree;
    if (v & (bit ? 0x40 : 0x80)) {
      const d = b[base];
      if (bits === 8) out[n++] = d; else if (half < 0) half = d; else { out[n++] = half | d << 4; half = -1; }
      node = tree + 1;
    } else node = base;
  }
  return out;
}
W.huffman = huffman;
W.ash = b => {
  const r = new Reader(b); if (r.str(0, 4) !== 'ASH0') return b;
  const size = r.u32(4) & 0xffffff, out = new Uint8Array(size);
  const bits = o => { let v = 0, n = 0; return k => { let x = 0; while (k--) { if (!n) { v = b[o++] ?? 0; n = 8; } x = x << 1 | v >> --n & 1; } return x; }; };
  const tree = (g, w) => g(1) ? [tree(g, w), tree(g, w)] : g(w);
  const ga = bits(12), gb = bits(r.u32(8)), ta = tree(ga, 9), tb = tree(gb, 11);
  for (let n = 0; n < size;) {
    let t = ta; while (typeof t === 'object') t = t[ga(1)];
    if (t < 256) { out[n++] = t; continue; }
    let q = tb; while (typeof q === 'object') q = q[gb(1)];
    for (let k = t - 256 + 3; k-- && n < size; n++) out[n] = out[n - q - 1];
  }
  return out;
};

// ---------- U8 archive ----------
// Returns a Map with lower case paths; .names keeps the original spelling and order
W.u8 = b => {
  const r = new Reader(b); if (b.length < 32 || r.u32(0) !== 0x55aa382d) throw new Error(W.t`Not a U8 archive`);
  const root = r.u32(4), n = r.u32(root + 8), st = root + 12 * n, out = new Map(), stack = [[n, '']]; out.names = [];
  if (st > b.length) throw new Error(W.t`U8 archive is cut off`);
  for (let i = 1; i < n; i++) {
    while (i >= stack.at(-1)[0]) stack.pop();
    const e = root + 12 * i, path = stack.at(-1)[1] + '/' + r.str(st + (r.u32(e) & 0xffffff)), o = r.u32(e + 4), s = r.u32(e + 8);
    if (b[e]) { stack.push([s, path]); continue; }
    if (o + s > b.length) throw new Error(W.t`U8 archive is cut off (${path})`);
    out.set(path.toLowerCase(), b.subarray(o, o + s)); out.names.push(path);
  }
  return out;
};

// ---------- TPL textures ----------
const X5 = v => v << 3 | v >> 2, X6 = v => v << 2 | v >> 4, X4 = v => v * 17, X3 = v => v << 5 | v << 2 | v >> 1;
const BLOCK = { 0: [8, 8, 32], 1: [8, 4, 32], 2: [8, 4, 32], 3: [4, 4, 32], 4: [4, 4, 32], 5: [4, 4, 32], 6: [4, 4, 64], 8: [8, 8, 32], 9: [8, 4, 32], 10: [4, 4, 32], 14: [8, 8, 32] };
W.TEXFMT = { 0: 'I4', 1: 'I8', 2: 'IA4', 3: 'IA8', 4: 'RGB565', 5: 'RGB5A3', 6: 'RGBA8', 8: 'C4', 9: 'C8', 10: 'C14X2', 14: 'CMPR' };
W.texSize = (f, w, h) => { const b = BLOCK[f]; return b ? Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2] : 0; };
const c565 = (v, o, i) => { o[i] = X5(v >> 11); o[i + 1] = X6(v >> 5 & 63); o[i + 2] = X5(v & 31); o[i + 3] = 255; };
const c5a3 = (v, o, i) => { if (v & 0x8000) { o[i] = X5(v >> 10 & 31); o[i + 1] = X5(v >> 5 & 31); o[i + 2] = X5(v & 31); o[i + 3] = 255; } else { o[i] = X4(v >> 8 & 15); o[i + 1] = X4(v >> 4 & 15); o[i + 2] = X4(v & 15); o[i + 3] = X3(v >> 12 & 7); } };
const cia8 = (v, o, i) => { o[i] = o[i + 1] = o[i + 2] = v & 255; o[i + 3] = v >> 8; };
W.decodeTexture = (d, f, w, h, pal, palFmt) => {
  const blk = BLOCK[f]; if (!blk) throw new Error(W.t`Unknown texture format ${f}`);
  const [bw, bh, bs] = blk, out = new Uint8Array(w * h * 4), v16 = o => (d[o] ?? 0) << 8 | (d[o + 1] ?? 0), px = new Uint8Array(16);
  const look = (i, o, k) => { const v = pal ? (pal[2 * i] ?? 0) << 8 | (pal[2 * i + 1] ?? 0) : 0; (palFmt === 0 ? cia8 : palFmt === 1 ? c565 : c5a3)(v, o, k); };
  let p = 0;
  for (let by = 0; by < h; by += bh) for (let bx = 0; bx < w; bx += bw, p += bs) {
    if (f === 14) {
      for (let s = 0; s < 4; s++) {
        const q = p + 8 * s, a = v16(q), b = v16(q + 2), ox = bx + (s & 1) * 4, oy = by + (s >> 1) * 4;
        c565(a, px, 0); c565(b, px, 4);
        for (let k = 0; k < 3; k++) {
          if (a > b) { px[8 + k] = (px[k] * 5 + px[4 + k] * 3) >> 3; px[12 + k] = (px[k] * 3 + px[4 + k] * 5) >> 3; }
          else px[8 + k] = px[12 + k] = (px[k] + px[4 + k]) >> 1;
        }
        px[11] = 255; px[15] = a > b ? 255 : 0;
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
          if (ox + x >= w || oy + y >= h) continue;
          const c = ((d[q + 4 + y] ?? 0) >> (6 - 2 * x) & 3) * 4, o = ((oy + y) * w + ox + x) * 4;
          out[o] = px[c]; out[o + 1] = px[c + 1]; out[o + 2] = px[c + 2]; out[o + 3] = px[c + 3];
        }
      }
      continue;
    }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      if (bx + x >= w || by + y >= h) continue;
      const i = y * bw + x, o = ((by + y) * w + bx + x) * 4; let v;
      switch (f) {
        case 0: v = X4((d[p + (i >> 1)] ?? 0) >> (i & 1 ? 0 : 4) & 15); out[o] = out[o + 1] = out[o + 2] = out[o + 3] = v; break;
        case 1: v = d[p + i]; out[o] = out[o + 1] = out[o + 2] = out[o + 3] = v; break;
        case 2: v = d[p + i]; out[o] = out[o + 1] = out[o + 2] = X4(v & 15); out[o + 3] = X4(v >> 4); break;
        case 3: cia8(v16(p + 2 * i), out, o); break;
        case 4: c565(v16(p + 2 * i), out, o); break;
        case 5: c5a3(v16(p + 2 * i), out, o); break;
        case 6: out[o + 3] = d[p + 2 * i]; out[o] = d[p + 2 * i + 1]; out[o + 1] = d[p + 32 + 2 * i]; out[o + 2] = d[p + 33 + 2 * i]; break;
        case 8: look((d[p + (i >> 1)] ?? 0) >> (i & 1 ? 0 : 4) & 15, out, o); break;
        case 9: look(d[p + i], out, o); break;
        case 10: look(v16(p + 2 * i) & 0x3fff, out, o); break;
      }
    }
  }
  return out;
};
W.tplInfo = b => {
  const r = new Reader(b); if (b.length < 32 || r.u32(0) !== 0x0020af30) throw new Error(W.t`Not a TPL texture`);
  if (!r.u32(4)) throw new Error(W.t`TPL without an image`);
  const t = r.u32(8), h = r.u32(t), p = r.u32(t + 4), i = { h: r.u16(h), w: r.u16(h + 2), fmt: r.u32(h + 4), off: r.u32(h + 8), minF: r.u32(h + 20), magF: r.u32(h + 24), count: r.u32(4) };
  i.size = W.texSize(i.fmt, i.w, i.h); i.complete = i.off + i.size <= b.length;
  if (p) { i.palFmt = r.u32(p + 4); i.pal = b.subarray(r.u32(p + 8), r.u32(p + 8) + 2 * r.u16(p)); }
  return i;
};
W.tpl = b => { const i = W.tplInfo(b); i.rgba = W.decodeTexture(b.subarray(i.off), i.fmt, i.w, i.h, i.pal, i.palFmt); return i; };

// ---------- layout ----------
function* sections(r, magic) {
  if (r.str(0, 4) !== magic) throw new Error(W.t`Not a ${magic} file`);
  let p = r.u16(12); const n = r.u16(14);
  for (let i = 0; i < n; i++) {
    if (p + 8 > r.length) throw new Error(W.t`${magic} is cut off`);
    const s = r.u32(p + 4); if (s < 8 || p + s > r.length) throw new Error(W.t`${magic}: section ${r.str(p, 4)} is broken`);
    yield [r.str(p, 4), r.sub(p, s)]; p += s;
  }
}
W.sections = sections;
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const rgba = (r, o) => [r.u8(o), r.u8(o + 1), r.u8(o + 2), r.u8(o + 3)];
const uvs = (r, o, n) => list(n, i => list(8, k => r.f32(o + 32 * i + 4 * k)));
function material(r, o) {
  const fl = r.u32(o + 60), m = { name: r.str(o, 20), flags: fl, colors: list(3, i => list(4, k => r.s16(o + 20 + 8 * i + 2 * k))), konst: list(4, i => rgba(r, o + 44 + 4 * i)) };
  let p = o + 64; const take = (n, s, f) => list(n, () => { const v = f(p); p += s; return v; });
  m.maps = take(fl & 15, 4, p => ({ tex: r.u16(p), wrapS: r.u8(p + 2) & 3, wrapT: r.u8(p + 3) & 3 }));
  const srt = p => list(5, k => r.f32(p + 4 * k));
  m.srt = take(fl >> 4 & 15, 20, srt);
  m.gen = take(fl >> 8 & 15, 4, p => ({ type: r.u8(p), src: r.u8(p + 1), mtx: r.u8(p + 2) }));
  m.chan = take(fl >> 25 & 1, 4, p => [r.u8(p), r.u8(p + 1)])[0] ?? [1, 1];
  m.matColor = take(fl >> 27 & 1, 4, p => rgba(r, p))[0] ?? [255, 255, 255, 255];
  m.swap = take(fl >> 12 & 1, 4, p => list(4, i => { const v = r.u8(p + i); return [v & 3, v >> 2 & 3, v >> 4 & 3, v >> 6]; }))[0] ?? [[0, 1, 2, 3], [0, 0, 0, 3], [1, 1, 1, 3], [2, 2, 2, 3]];
  m.indSrt = take(fl >> 13 & 3, 20, srt);
  m.indStages = take(fl >> 15 & 7, 4, p => ({ coord: r.u8(p), map: r.u8(p + 1), sS: r.u8(p + 2), sT: r.u8(p + 3) }));
  m.tev = take(fl >> 18 & 31, 16, p => {
    const b = k => r.u8(p + k), comb = k => ({ a: b(k) & 15, b: b(k) >> 4, c: b(k + 1) & 15, d: b(k + 1) >> 4, op: b(k + 2) & 15, bias: b(k + 2) >> 4 & 3, scale: b(k + 2) >> 6, clamp: b(k + 3) & 1, out: b(k + 3) >> 1 & 3, konst: b(k + 3) >> 3 });
    return { coord: b(0), chan: b(1), map: b(2) | (b(3) & 1) << 8, rasSwap: b(3) >> 1 & 3, texSwap: b(3) >> 3 & 3, col: comb(4), alp: comb(8),
      ind: { stage: b(12), bias: b(13) & 7, mtx: b(13) >> 3 & 15, wrapS: b(14) & 7, wrapT: b(14) >> 3 & 7, fmt: b(15) & 3, addPrev: b(15) >> 2 & 1, alpha: b(15) >> 4 & 3 } };
  });
  m.alphaTest = take(fl >> 23 & 1, 4, p => ({ c0: r.u8(p) & 15, c1: r.u8(p) >> 4, op: r.u8(p + 1), r0: r.u8(p + 2), r1: r.u8(p + 3) }))[0] ?? null;
  m.blend = take(fl >> 24 & 1, 4, p => rgba(r, p))[0] ?? [1, 4, 5, 0]; m.end = p;
  return m;
}
W.brlyt = bytes => {
  const r0 = new Reader(bytes), L = { textures: [], fonts: [], materials: [], groups: [], panes: [], root: null }; let parent = null, last = null;
  const names = r => list(r.u16(8), i => r.str(12 + r.u32(12 + 8 * i)));
  for (const [magic, r] of sections(r0, 'RLYT')) switch (magic) {
    case 'lyt1': L.centered = r.u8(8); L.w = r.f32(12); L.h = r.f32(16); break;
    case 'txl1': L.textures = names(r); break;
    case 'fnl1': L.fonts = names(r); break;
    case 'mat1': {
      // Some tools write materials that end too early; the console then reads into whatever follows
      const at = list(r.u16(8), i => r.u32(12 + 4 * i)), pad = new Uint8Array(r.length + 1024); pad.set(r.b); const q = new Reader(pad);
      L.materials = at.map(o => material(q, o)); L.materials.forEach((m, i) => { m.overrun = m.end > Math.min(r.length, ...at.filter(o => o > at[i])); }); break;
    }
    case 'pas1': parent = last; break;
    case 'pae1': last = parent; parent = parent?.parent ?? null; break;
    case 'grp1': L.groups.push({ name: r.str(8, 16), panes: list(r.u16(24), i => r.str(28 + 16 * i, 16)) }); break;
    case 'pan1': case 'bnd1': case 'pic1': case 'wnd1': case 'txt1': {
      const f = k => r.f32(k), P = { kind: magic, flag: r.u8(8), origin: r.u8(9), alpha: r.u8(10), name: r.str(12, 16), t: [f(36), f(40), f(44)], r: [f(48), f(52), f(56)], s: [f(60), f(64)], size: [f(68), f(72)], children: [], parent };
      if (magic === 'pic1') { P.vc = list(4, i => rgba(r, 0x4c + 4 * i)); P.mat = r.u16(0x5c); P.uv = uvs(r, 0x60, r.u8(0x5e)); }
      if (magic === 'txt1') Object.assign(P, { bufBytes: r.u16(0x4c), strBytes: r.u16(0x4e), mat: r.u16(0x50), font: r.u16(0x52), textPos: r.u8(0x54), align: r.u8(0x55), text: r.u16(0x4e) ? r.utf16(r.u32(0x58), r.u16(0x4e)) : '', vc: [rgba(r, 0x5c), rgba(r, 0x60)], fontSize: [f(0x64), f(0x68)], charSpace: f(0x6c), lineSpace: f(0x70) });
      if (magic === 'wnd1') {
        const c = r.u32(0x60), ft = r.u32(0x64); P.inflate = list(4, i => f(0x4c + 4 * i)); P.vc = list(4, i => rgba(r, c + 4 * i)); P.mat = r.u16(c + 16); P.uv = uvs(r, c + 20, r.u8(c + 18));
        P.frames = list(r.u8(0x5c), i => { const o = r.u32(ft + 4 * i); return { mat: r.u16(o), flip: r.u8(o + 2) }; });
      }
      (parent ? parent.children : (L.root ??= P, [])).push(P); L.panes.push(P); last = P; break;
    }
  }
  if (!L.root) throw new Error(W.t`Layout without elements`);
  return L;
};

// ---------- animation ----------
W.brlan = bytes => {
  const A = { frames: 0, loop: 0, textures: [], items: [] };
  for (const [magic, r] of sections(new Reader(bytes), 'RLAN')) {
    if (magic !== 'pai1') continue;
    A.frames = r.u16(8); A.loop = r.u8(10); const nt = r.u16(12), na = r.u16(14), at = r.u32(16);
    A.textures = list(nt, i => r.str(20 + r.u32(20 + 4 * i)));
    for (let i = 0; i < na; i++) {
      const o = r.u32(at + 4 * i), it = { name: r.str(o, 20), isMat: r.u8(o + 21) === 1, tracks: [] }; A.items.push(it);
      for (let j = 0; j < r.u8(o + 20); j++) {
        const t = o + r.u32(o + 24 + 4 * j), tag = r.str(t, 4);
        for (let k = 0; k < r.u8(t + 4); k++) {
          const e = t + r.u32(t + 8 + 4 * k), n = r.u16(e + 4), q = e + r.u32(e + 8), step = r.u8(e + 2) === 1;
          it.tracks.push({ tag, index: r.u8(e), target: r.u8(e + 1), step, keys: list(n, z => step ? [r.f32(q + 8 * z), r.u16(q + 8 * z + 4)] : [r.f32(q + 12 * z), r.f32(q + 12 * z + 4), r.f32(q + 12 * z + 8)]) });
        }
      }
    }
  }
  return A;
};
W.curve = (tr, f) => {
  const K = tr.keys, n = K.length; if (!n) return 0;
  if (n === 1 || f <= K[0][0]) return K[0][1]; if (f >= K[n - 1][0]) return K[n - 1][1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (K[m][0] <= f) lo = m; else hi = m; }
  if (tr.step) return K[lo][1];
  const [f0, v0, s0] = K[lo], [f1, v1, s1] = K[hi], d = f1 - f0; if (d <= 0) return v1;
  const t = (f - f0) / d, t2 = t * t, t3 = t2 * t;
  return v0 * (2 * t3 - 3 * t2 + 1) + v1 * (3 * t2 - 2 * t3) + s0 * d * (t3 - 2 * t2 + t) + s1 * d * (t3 - t2);
};

// ---------- fonts ----------
W.font = bytes => {
  const r = new Reader(bytes), magic = r.str(0, 4); if (magic !== 'RFNT' && magic !== 'RFNA') throw new Error(W.t`Not a Wii font`);
  let p = r.u16(12); const F = { cmap: new Map(), widths: new Map(), sheets: new Map(), archive: magic === 'RFNA' };
  let glgr = null;
  for (let i = 0, n = r.u16(14); i < n && p + 8 <= r.length; i++) {
    const k = r.str(p, 4), s = r.u32(p + 4);
    if (k === 'GLGR') glgr = p;
    if (k === 'FINF') Object.assign(F, { lineFeed: r.u8(p + 9), alt: r.u16(p + 10), defW: [(r.u8(p + 12) << 24) >> 24, r.u8(p + 13), r.u8(p + 14)], enc: r.u8(p + 15), height: r.u8(p + 28), width: r.u8(p + 29), ascent: r.u8(p + 30) });
    if (k === 'TGLP') Object.assign(F, { cellW: r.u8(p + 8), cellH: r.u8(p + 9), base: r.u8(p + 10), sheetSize: r.u32(p + 12), sheetCount: r.u16(p + 16), fmt: r.u16(p + 18), cols: r.u16(p + 20), rows: r.u16(p + 22), sheetW: r.u16(p + 24), sheetH: r.u16(p + 26), data: r.u32(p + 28) });
    if (k === 'CWDH') { const a = r.u16(p + 8), b = r.u16(p + 10); for (let c = a; c <= b && p + 18 + 3 * (c - a) < r.length; c++) F.widths.set(c, [(r.u8(p + 16 + 3 * (c - a)) << 24) >> 24, r.u8(p + 17 + 3 * (c - a)), r.u8(p + 18 + 3 * (c - a))]); }
    if (k === 'CMAP') {
      const a = r.u16(p + 8), b = r.u16(p + 10), m = r.u16(p + 12), d = p + 20;
      if (m === 0) { const o = r.u16(d); for (let c = a; c <= b; c++) F.cmap.set(c, o + c - a); }
      if (m === 1) for (let c = a; c <= b; c++) { const g = r.u16(d + 2 * (c - a)); if (g !== 0xffff) F.cmap.set(c, g); }
      if (m === 2) for (let j = 0, q = r.u16(d); j < q; j++) F.cmap.set(r.u16(d + 2 + 4 * j), r.u16(d + 4 + 4 * j));
    }
    p += s;
  }
  // Archived fonts keep every sheet Huffman compressed behind a 4 byte length
  const at = []; if (F.archive) { let q = F.data; for (let i = 0; i < F.sheetCount; i++) { const n = r.u32(q); at.push([q + 4, n]); q += 4 + n; } }
  F.sheet = i => {
    if (!F.sheets.has(i)) {
      let d; if (F.archive) d = W.lz77(bytes.subarray(at[i][0], at[i][0] + at[i][1])); else d = bytes.subarray(F.data + i * F.sheetSize, F.data + (i + 1) * F.sheetSize);
      F.sheets.set(i, { w: F.sheetW, h: F.sheetH, fmt: F.fmt & 0x7fff, rgba: W.decodeTexture(d, F.fmt & 0x7fff, F.sheetW, F.sheetH), minF: 1, magF: 1 });
    }
    return F.sheets.get(i);
  };
  F.glyph = ch => {
    const g = F.cmap.get(ch) ?? F.alt, per = F.cols * F.rows, c = g % per, x = c % F.cols, y = Math.floor(c / F.cols);
    return { sheet: Math.floor(g / per), x: x * (F.cellW + 1) + 1, y: y * (F.cellH + 1) + 1, w: F.widths.get(g) ?? F.defW };
  };
  return F;
};

// ---------- sound ----------
function dspDecode(d, start, samples, coef, h1, h2) {
  const out = new Float32Array(samples); let n = 0, p = start;
  while (n < samples) {
    const ps = d[p++] ?? 0, sc = 1 << (ps & 15), ix = (ps >> 4 & 7) * 2, a = coef[ix], b = coef[ix + 1];
    for (let i = 0; i < 14 && n < samples; i++) {
      let v = d[p + (i >> 1)] ?? 0; v = i & 1 ? v & 15 : v >> 4; if (v > 7) v -= 16;
      let s = (v * sc * 2048 + 1024 + a * h1 + b * h2) >> 11; s = s > 32767 ? 32767 : s < -32768 ? -32768 : s; h2 = h1; h1 = s; out[n++] = s / 32768;
    }
    p += 7;
  }
  return out;
}
W.dspDecode = dspDecode;
W.sound = b => {
  if (b[0] === 0x4c && b[1] === 0x5a) b = W.lz77(b);
  const r = new Reader(b), k = r.str(0, 4);
  if (k === 'BNS ') {
    const io = r.u32(16), da = r.u32(24), i = io + 8, ch = r.u8(i + 2), S = { kind: 'BNS', codec: r.u8(i), loop: r.u8(i + 1) === 1, rate: r.u16(i + 4), loopStart: r.u32(i + 8), samples: r.u32(i + 12), channels: [] };
    if (S.codec !== 0) throw new Error(W.t`BNS with an unknown codec`); if (!ch || ch > 2 || !S.rate) throw new Error(W.t`BNS header is broken`);
    if (S.samples > 48000 * 600) throw new Error(W.t`Implausible BNS length`);
    const tab = i + r.u32(i + 16);
    for (let c = 0; c < ch; c++) { const ci = i + r.u32(tab + 4 * c), o = da + 8 + r.u32(ci), q = i + r.u32(ci + 4); S.channels.push(dspDecode(b, o, S.samples, list(16, z => r.s16(q + 2 * z)), r.s16(q + 36), r.s16(q + 38))); }
    return S;
  }
  const pcm = (o, n, ch, bits, le) => { const v = dv(b), by = bits >> 3, m = Math.min(n, Math.floor((b.length - o) / (by * ch))); return list(ch, c => { const f = new Float32Array(m); for (let i = 0; i < m; i++) { const q = o + (i * ch + c) * by; f[i] = bits === 16 ? v.getInt16(q, le) / 32768 : le ? (b[q] - 128) / 128 : ((b[q] << 24) >> 24) / 128; } return f; }); };
  if (k === 'RIFF') {
    const v = dv(b), S = { kind: 'WAV', loop: false, loopStart: 0 }; let ch = 1, bits = 16;
    for (let p = 12; p + 8 <= b.length;) {
      const t = r.str(p, 4), n = v.getUint32(p + 4, true);
      if (t === 'fmt ') { const f = v.getUint16(p + 8, true); if (f !== 1 && f !== 0xfffe) throw new Error(W.t`WAV format ${f} is not PCM`); ch = v.getUint16(p + 10, true); S.rate = v.getUint32(p + 12, true); bits = v.getUint16(p + 22, true); }
      if (t === 'data') { if (bits !== 8 && bits !== 16) throw new Error(W.t`WAV with ${bits} bits`); S.channels = pcm(p + 8, Math.floor(n / (ch * bits / 8)), ch, bits, true); }
      if (t === 'smpl' && v.getUint32(p + 36, true)) { S.loop = true; S.loopStart = v.getUint32(p + 52, true); S.loopEnd = v.getUint32(p + 56, true) + 1; }
      p += 8 + n + (n & 1);
    }
    if (!S.channels) throw new Error(W.t`WAV without data`); S.samples = S.loopEnd ?? S.channels[0].length; return S;
  }
  if (k === 'FORM') {
    const S = { kind: 'AIFF', loop: false, loopStart: 0 }; let ch = 1, bits = 16, n = 0; const marks = {}; let lp = null;
    for (let p = 12; p + 8 <= b.length;) {
      const t = r.str(p, 4), z = r.u32(p + 4);
      if (t === 'COMM') { ch = r.u16(p + 8); n = r.u32(p + 10); bits = r.u16(p + 14); S.rate = Math.round(r.u32(p + 18) / 2 ** (31 - (r.u16(p + 16) - 16383))); }
      if (t === 'SSND') S.channels = pcm(p + 16 + r.u32(p + 8), n || 1e9, ch, bits, false);
      if (t === 'MARK') for (let i = 0, q = p + 10; i < r.u16(p + 8); i++) { marks[r.u16(q)] = r.u32(q + 2); const l = r.u8(q + 6); q += 7 + l + (l & 1 ? 0 : 1); }
      if (t === 'INST' && r.u16(p + 16)) lp = [r.u16(p + 18), r.u16(p + 20)];
      p += 8 + z + (z & 1);
    }
    if (!S.channels) throw new Error(W.t`AIFF without data`); S.samples = S.channels[0].length;
    if (lp && marks[lp[0]] !== undefined) { S.loop = true; S.loopStart = marks[lp[0]]; S.loopEnd = marks[lp[1]]; S.samples = S.loopEnd; } return S;
  }
  throw new Error(W.t`Unknown sound format "${k.replace(/[^ -~]/g, '?')}"`);
};
})();
