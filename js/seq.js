// Plays the Wii Menu's own background music: a note sequence (RSEQ) with an instrument bank (RBNK) out of its sound archive (RSAR).
// Only used with the console's own files, see tools/setup.mjs.
(() => {
const W = globalThis.W ??= {}, view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

// Cuts one sequence sound with its bank and waves out of the archive
W.brsarSound = (bytes, name) => {
  const v = view(bytes), u = o => v.getUint32(o), names = u(16) + 8, info = u(24) + 8, table = i => info + u(info + 4 + 8 * i), entry = (t, i) => info + u(table(t) + 8 + 8 * i), str = o => { let s = ''; while (bytes[o]) s += String.fromCharCode(bytes[o++]); return s; }, list = names + u(names);
  let e = -1; for (let i = 0; i < u(table(0)); i++) { const q = entry(0, i); if (str(names + u(list + 4 + 4 * u(q))) === name) e = q; } if (e < 0) throw new Error(`${name} not found`);
  const seq = info + u(e + 28), file = {}; for (let g = 0; g < u(table(4)); g++) { const q = entry(4, g), l = info + u(q + 36); for (let k = 0; k < u(l); k++) { const f = info + u(l + 8 + 8 * k); file[u(f)] = [u(q + 16) + u(f + 4), u(f + 8), u(q + 24) + u(f + 12), u(f + 16)]; } }
  const cut = (o, n) => bytes.slice(o, o + n), S = file[u(e + 4)], B = file[u(entry(1, u(seq + 4)) + 4)];
  return { start: u(seq), volume: bytes[e + 20], seq: cut(S[0], S[1]), bank: cut(B[0], B[1]), waves: cut(B[2], B[3]) };
};

function bank(b, data) {
  const v = view(b), u = o => v.getUint32(o), D = u(16) + 8, Wv = u(24) + 8, waves = [];
  const wave = i => waves[i] ??= (() => {
    const q = Wv + u(Wv + 8 + 8 * i), fmt = b[q], loop = b[q + 1] === 1, rate = b[q + 3] << 16 | v.getUint16(q + 4), pos = a => fmt === 2 ? Math.floor(a / 16) * 14 + Math.max(0, a % 16 - 2) : a, end = pos(u(q + 12)), start = pos(u(q + 8)), c = q + u(q + u(q + 16)), o = u(q + 20) + u(c), a = q + u(c + 4); let pcm;
    if (fmt === 2) pcm = W.dspDecode(data, o, end, Array.from({ length: 16 }, (_, k) => v.getInt16(a + 2 * k)), v.getInt16(a + 36), v.getInt16(a + 38)); else { const d = view(data); pcm = Float32Array.from({ length: end }, (_, k) => fmt === 1 ? d.getInt16(o + 2 * k) / 32768 : d.getInt8(o + k) / 128); }
    return { pcm, loop, start, end, rate };
  })();
  const find = (ref, key, vel, depth = 0) => {
    const type = b[ref + 1], q = D + u(ref + 4); if (type === 1) return { wave: wave(u(q)), attack: b[q + 4], decay: b[q + 5], sustain: b[q + 6], release: b[q + 7], hold: b[q + 8], oneShot: b[q + 10] === 1, key: b[q + 12], volume: b[q + 13] / 127, pan: b[q + 14], pitch: v.getFloat32(q + 16) };
    const x = depth ? vel : key; if (type === 2) { const n = b[q]; for (let i = 0; i < n; i++) if (x <= b[q + 1 + i]) return find(q + (n + 4 & ~3) + 8 * i, key, vel, depth + 1); } if (type === 3 && x >= b[q] && x <= b[q + 1]) return find(q + 4 + 8 * (x - b[q]), key, vel, depth + 1); return null;
  };
  return (prg, key, vel) => prg < u(D) ? find(D + 4 + 8 * prg, key, vel) : null;
}

// Runs the sequence and returns every note with its time in seconds, plus the loop points
function notes(S) {
  const v = view(S.seq), b = S.seq, O = v.getUint32(16) + v.getUint32(v.getUint32(16) + 8), out = [], tempo = [[0, 120]]; let loop = null, len = 0;
  const T = [{ p: O + S.start }];
  for (let k = 0; k < T.length; k++) {
    const t = Object.assign(T[k], { tick: T[k].tick ?? 0, prg: 0, vol: 127, vol2: 127, pan: 64, bend: 0, range: 2, trans: 0, wait: true, env: {}, stack: [], loops: [], seen: new Map() }); let p = t.p, guard = 0, limit = 0;
    const u8 = () => b[p++], s8 = () => u8() << 24 >> 24, u16 = () => u8() << 8 | u8(), u24 = () => u8() << 16 | u16(), vl = () => { let n = 0, c; do { c = u8(); n = n << 7 | c & 127; } while (c & 128); return n; };
    while (guard++ < 200000) {
      const c = u8();
      if (c < 0x80) { const vel = u8(), d = vl(), n = { tick: t.tick, len: d, key: c + t.trans, vel, prg: t.prg, env: { ...t.env } }; n.vol = t.vol * t.vol2 / 16129; n.pan = t.pan; n.bend = t.bend * t.range / 128; out.push(n); if (t.wait) t.tick += d; }
      else if (c === 0x80) t.tick += vl(); else if (c === 0x81) t.prg = vl(); else if (c === 0x88) { p++; T.push({ p: O + u24(), tick: t.tick }); }
      else if (c === 0x89) { const a = O + u24(); if (t.seen.has(a) && a < p) { const from = t.seen.get(a); if (!loop || t.tick - from > loop[1] - loop[0]) loop = [from, t.tick]; break; } p = a; }
      else if (c === 0x8a) { const a = u24(); t.stack.push(p); p = O + a; } else if (c === 0xfd) { if (!t.stack.length) break; p = t.stack.pop(); } else if (c === 0xff) break; else if (c === 0xfe) u16();
      else if (c === 0xd4) { t.loops.push([p + 1, b[p]]); p++; } else if (c === 0xfc) { const l = t.loops.at(-1); if (l && --l[1] > 0) p = l[0]; else t.loops.pop(); }
      else if (c === 0xc0) t.pan = u8(); else if (c === 0xc1) t.vol = u8(); else if (c === 0xc2) S.main = u8(); else if (c === 0xc3) t.trans = s8(); else if (c === 0xc4) t.bend = s8(); else if (c === 0xc5) t.range = u8(); else if (c === 0xc7) t.wait = !!u8(); else if (c === 0xd5) t.vol2 = u8();
      else if (c >= 0xd0 && c <= 0xd3) t.env[['attack', 'decay', 'sustain', 'release'][c - 0xd0]] = u8(); else if (c === 0xe1) tempo.push([t.tick, u16()]);
      else { if (c >= 0xb0 && c < 0xe0) u8(); else if (c >= 0xe0 && c < 0xf0) u16(); else break; }
      if (!t.stack.length && !t.seen.has(p)) t.seen.set(p, t.tick);
    }
    len = Math.max(len, t.tick);
  }
  tempo.sort((a, b) => a[0] - b[0]); const sec = x => { let s = 0; for (let i = 0; i < tempo.length; i++) { const [a, bpm] = tempo[i], e = tempo[i + 1]?.[0] ?? Infinity; if (x > a) s += (Math.min(x, e) - a) * 60 / (bpm * 48); } return s; };
  for (const n of out) { n.at = sec(n.tick); n.dur = sec(n.tick + n.len) - n.at; } return { notes: out, loop: loop && loop.map(sec), length: sec(len) };
}

const FAST = [0, 1, 5, 14, 26, 38, 51, 63, 73, 84, 92, 100, 109, 120, 127, 137, 143, 153]; // attack values from 127 down
const fall = x => x === 127 ? 1e5 : x === 126 ? 24 : x < 50 ? (2 * x + 1) / 640 : 12 / (126 - x), db = s => s ? 400 * Math.log10(s / 127) : -904; // 0.1 dB per ms, 0.1 dB
// Mixes the whole piece into one stereo buffer. The first seconds of the loop are there twice, so that at the
// jump back the same notes are ringing on both sides.
const LAP = 3;
W.renderSeq = async (S, rate = 32000, pause) => {
  const find = bank(S.bank, S.waves), N = notes(S), [ls, le] = N.loop ?? [0, N.length], span = Math.round(le * rate) - Math.round(ls * rate), start = Math.round((ls + LAP) * rate), total = start + span, L = new Float32Array(total), R = new Float32Array(total); let k = 0;
  const list = N.notes.filter(n => n.at < le); for (const n of [...list, ...list.filter(n => n.at >= ls && n.at < ls + LAP).map(n => ({ ...n, at: n.at + span / rate }))]) {
    if (pause && !(++k % 60)) await pause(); const I = find(n.prg, n.key, n.vel); if (!I) continue; const w = I.wave, e = { ...I, ...n.env }, step = w.rate / rate * I.pitch * 2 ** ((n.key - I.key + n.bend) / 12), amp = (n.vel / 127) ** 2 * I.volume * n.vol ** 2 * ((S.main ?? 127) / 127) ** 2, pan = Math.max(0, Math.min(1, (n.pan + I.pan - 64) / 127)), gl = Math.cos(pan * Math.PI / 2) * amp, gr = Math.sin(pan * Math.PI / 2) * amp;
    const at = (e.attack >= 110 ? FAST[127 - e.attack] : 255 - e.attack) / 256, af = at ** (1 / 5), dec = fall(e.decay), rel = fall(e.release), sus = db(e.sustain), ms = rate / 1000; let env = -904, state = 0, off = I.oneShot ? Infinity : Math.round(n.dur * rate), x = 0, g = 0, o = Math.round(n.at * rate), next = 0;
    for (let i = 0; ; i++) {
      if (i >= next) { next += ms; if (i >= off) env -= rel; else if (!state) { env *= af; if (env > -.3) { env = 0; state = 1; } } else if (state === 1) { env -= dec; if (env <= sus) { env = sus; state = 2; } } if (env <= -904 && (i >= off || state)) break; }
      const goal = 10 ** (env / 200); g += (goal - g) * .08; if (x >= w.end) { if (!w.loop) break; x -= w.end - w.start; }
      const j = x | 0, f = x - j, a = w.pcm[j], b = w.pcm[j + 1 < w.end ? j + 1 : w.loop ? w.start : j], s = (a + (b - a) * f) * g; const q = o + i; if (q >= total) break; L[q] += s * gl; R[q] += s * gr; x += step;
    }
  }
  return { channels: [L, R], samples: total, rate, loop: true, loopStart: start };
};
})();
