// Opens a WAD or opening.bnr: decrypts, verifies hashes and signatures, reads the channel banner.
(() => {
const W = globalThis.W ??= {}, pad = n => n + 63 & ~63, eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const LANG = ['JPN', 'ENG', 'GER', 'FRA', 'SPA', 'ITA', 'NED', 'CHN', 'CHT', 'KOR']; W.LANG = LANG;
const isText = s => /^[\x20-\x7e]{4}$/.test(s);
W.idText = hex => { const s = hex.slice(8).match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join(''); return isText(s) ? s : hex.slice(8).toUpperCase(); };

W.parseBanner = (b, titles = {}) => {
  const r = new W.Reader(b), B = { size: b.length, names: {}, errors: [], parts: {} }; let at = -1;
  for (const o of [0x40, 0x80]) if (b.length > o + 4 && r.str(o, 4) === 'IMET') { at = o; break; }
  if (at < 0) return null;
  B.offset = at - 0x40; const h0 = B.offset, hs = r.u32(at + 4); B.headerSize = hs; B.sizes = [r.u32(at + 12), r.u32(at + 16), r.u32(at + 20)]; B.flags = r.u32(at + 24);
  // Two lines of 21 characters; some tools write one long name across both
  LANG.forEach((l, i) => { const o = at + 28 + 84 * i, s = r.utf16(o, 84), t = [s, s.length < 21 ? r.utf16(o + 42, 42) : ''].map(x => x.trim()).filter(Boolean); if (t.length) B.names[l] = t; });
  if (h0 + 0x600 > b.length) { B.errors.push(W.t`Banner is cut off`); return B; }
  const h = b.slice(h0, h0 + 0x600); const want = W.hex(h.subarray(0x5f0)); h.fill(0, 0x5f0); B.imetOk = W.md5(h) === want;
  let A; try { A = W.u8(b.subarray(h0 + 0x600)); } catch (e) { B.errors.push(W.t`Banner archive: ${e.message}`); return B; }
  B.order = A.names.map(n => n.toLowerCase());
  for (const k of ['icon', 'banner', 'sound']) {
    const raw = A.get(`/meta/${k}.bin`), P = B.parts[k] = { present: !!raw }; if (!raw) continue;
    try {
      const q = new W.Reader(raw); let body = raw; P.packed = raw.length;
      if (q.str(0, 4) === 'IMD5') { const n = q.u32(4); body = raw.subarray(32, 32 + n); P.md5 = body.length === n && W.md5(body) === W.hex(raw.subarray(16, 32)); } else P.md5 = null;
      P.lz = body[0] === 0x4c && body[1] === 0x5a && body[2] === 0x37 && body[3] === 0x37; P.data = P.lz ? W.lz77(body) : body; if (k !== 'sound') P.files = W.u8(P.data);
    } catch (e) { P.error = e.message; }
  }
  return B;
};

W.openWad = async (bytes, name = '', keys = {}) => {
  const r = new W.Reader(bytes), O = { file: name, size: bytes.length, contents: [], errors: [] };
  const direct = [0x40, 0x80].some(o => bytes.length > o + 4 && r.str(o, 4) === 'IMET'); if (direct) { O.kind = 'bnr'; O.banner = W.parseBanner(bytes); O.id = 'bnr:' + W.md5(bytes); return O; }
  O.kind = 'wad'; const type = bytes.length > 64 ? r.str(4, 2) : ''; if (r.length < 64 || r.u32(0) !== 32 || !['Is', 'ib', 'Bk'].includes(type)) throw new Error(W.t`This is not a WAD file`);
  if (type === 'Bk') throw new Error(W.t`This is a save game backup, not an installable WAD`); O.wadType = type;
  const [cs, , ts, ms, ds, fs] = [8, 12, 16, 20, 24, 28].map(o => r.u32(o)); let p = 64; const take = n => { const s = bytes.subarray(p, p + n); p += pad(n); return s; };
  const cert = take(cs); take(r.u32(12)); const tik = take(ts), tmd = take(ms); O.dataOffset = p; O.dataSize = ds; O.tik = tik; O.tmd = tmd;
  if (tmd.length < 0x1e4 || tik.length < 0x2a4) throw new Error(W.t`WAD is cut off: ticket or TMD is missing`);
  const t = new W.Reader(tik), m = new W.Reader(tmd); O.id = m.hex(0x18c, 8); O.tikId = t.hex(0x1dc, 8); O.code = W.idText(O.id); O.ios = m.u32(0x188); O.iosHigh = m.u32(0x184); O.titleType = m.u32(0x194); O.region = m.u16(0x19c); O.vwii = m.u8(0x183) === 1;
  O.access = m.u32(0x1d8); O.version = m.u16(0x1dc); O.bootIndex = m.u16(0x1e0); O.keyIndex = t.u8(0x1f1); O.consoleId = t.u32(0x1d8); const n = m.u16(0x1de); if (tmd.length < 0x1e4 + 36 * n) throw new Error(W.t`TMD is cut off`);
  // Signatures
  const certs = {}; for (let q = 0; q + 0x40 < cert.length;) { const C = new W.Reader(cert), st = C.u32(q), sl = st === 0x10000 ? 0x240 : st === 0x10001 ? 0x140 : 0x80, k = q + sl, kt = C.u32(k + 0x40); if (![0x10000, 0x10001, 0x10002].includes(st) || kt > 2) break; certs[C.str(k, 64) + '-' + C.str(k + 0x44, 64)] = kt === 0 ? cert.subarray(k + 0x88, k + 0x288) : cert.subarray(k + 0x88, k + 0x188); q = k + (kt === 0 ? 0x2c0 : kt === 1 ? 0x1c0 : 0x100); }
  const sig = async (b, R) => { const hash = await W.sha1(b.subarray(0x140)), z = b.subarray(4, 0x104).every(x => !x); if (z) return hash.startsWith('00') ? 'fake' : 'bad'; const key = certs[R.str(0x140, 64)]; if (!key) return 'unknown'; const h = W.rsaHash(b.subarray(4, 0x104), key); return h === hash ? 'ok' : h === null && hash.startsWith('00') ? 'fake' : 'bad'; };
  O.tikSig = await sig(tik, t); O.tmdSig = await sig(tmd, m);
  // Title key: try the key the ticket names first, then the others
  const order = [O.keyIndex, 0, 1, 2].filter((x, i, a) => keys[x] && a.indexOf(x) === i), idv = new Uint8Array(16); idv.set(tik.subarray(0x1dc, 0x1e4)); O.haveKey = order.length > 0; let titleKey = null;
  for (let i = 0; i < n; i++) { const e = 0x1e4 + 36 * i, c = { id: m.u32(e), index: m.u16(e + 4), type: m.u16(e + 6), size: m.u32(e + 8) * 2 ** 32 + m.u32(e + 12), sha: m.hex(e + 16, 20) }; c.shared = !!(c.type & 0x8000); c.offset = p; c.enc = bytes.subarray(p, p + (c.size + 15 & ~15)); c.complete = c.enc.length === (c.size + 15 & ~15); p += pad(c.size); O.contents.push(c); }
  O.end = p; const dec = (key, c) => { const iv = new Uint8Array(16); iv[0] = c.index >> 8; iv[1] = c.index; return W.aesCbcDecrypt(key, iv, c.enc).subarray(0, c.size); };
  const small = [...O.contents].filter(c => c.complete).sort((a, b) => a.size - b.size)[0];
  for (const k of order) { const tk = W.aesCbcDecrypt(keys[k], idv, tik.subarray(0x1bf, 0x1cf)); if (small && await W.sha1(dec(tk, small)) === small.sha) { titleKey = tk; O.usedKey = k; break; } if (!titleKey && k === O.keyIndex) titleKey = tk; }
  for (const c of O.contents) { if (!titleKey || !c.complete) { c.ok = c.complete ? null : false; continue; } c.data = dec(titleKey, c); delete c.enc; c.ok = await W.sha1(c.data) === c.sha; }
  const first = O.contents.find(c => c.index === 0); if (first?.data) try { O.banner = W.parseBanner(first.data); } catch (e) { O.errors.push(e.message); }
  return O;
};
W.title = (O, lang = 'GER') => { const n = O.banner?.names ?? {}; return (n[lang] ?? n.ENG ?? Object.values(n)[0] ?? [O.code ?? O.file]).join(' – ').trim(); };
})();
