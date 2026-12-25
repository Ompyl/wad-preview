// AES-128-CBC decryption, MD5 and RSA signature check
(() => {
const W = globalThis.W ??= {};
const S = new Uint8Array(256), I = new Uint8Array(256), T = [0, 1, 2, 3].map(() => new Uint32Array(256));
const mul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = a << 1 ^ (a & 128 ? 0x11b : 0); b >>= 1; } return r; };
{ let p = 1, q = 1; do { p = p ^ (p << 1 & 255) ^ (p & 128 ? 0x1b : 0); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9; const x = q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4); S[p] = (x ^ 0x63) & 255; } while (p !== 1); S[0] = 0x63; }
for (let i = 0; i < 256; i++) I[S[i]] = i;
for (let i = 0; i < 256; i++) { const s = I[i], t = (mul(s, 14) << 24 | mul(s, 9) << 16 | mul(s, 13) << 8 | mul(s, 11)) >>> 0; for (let k = 0; k < 4; k++) T[k][i] = k ? (t >>> 8 * k | t << 32 - 8 * k) >>> 0 : t; }
W.aesCbcDecrypt = (key, iv, d) => {
  const w = new Uint32Array(44); for (let i = 0; i < 4; i++) w[i] = key[4 * i] << 24 | key[4 * i + 1] << 16 | key[4 * i + 2] << 8 | key[4 * i + 3];
  for (let i = 4, rc = 1; i < 44; i++) { let t = w[i - 1]; if (i % 4 === 0) { t = (S[t >>> 16 & 255] ^ rc) << 24 | S[t >>> 8 & 255] << 16 | S[t & 255] << 8 | S[t >>> 24]; rc = mul(rc, 2); } w[i] = w[i - 4] ^ t; }
  const k = new Uint32Array(44); for (let r = 0; r <= 10; r++) for (let c = 0; c < 4; c++) { const v = w[4 * (10 - r) + c]; k[4 * r + c] = r === 0 || r === 10 ? v : T[0][S[v >>> 24]] ^ T[1][S[v >>> 16 & 255]] ^ T[2][S[v >>> 8 & 255]] ^ T[3][S[v & 255]]; }
  const n = d.length & ~15, out = new Uint8Array(n), [A, B, C, D] = T, iw = o => iv[o] << 24 | iv[o + 1] << 16 | iv[o + 2] << 8 | iv[o + 3], g = o => d[o] << 24 | d[o + 1] << 16 | d[o + 2] << 8 | d[o + 3];
  let p0 = iw(0), p1 = iw(4), p2 = iw(8), p3 = iw(12);
  for (let o = 0; o < n; o += 16) {
    const c0 = g(o), c1 = g(o + 4), c2 = g(o + 8), c3 = g(o + 12); let a = c0 ^ k[0], b = c1 ^ k[1], c = c2 ^ k[2], e = c3 ^ k[3];
    for (let r = 4; r < 40; r += 4) {
      const x = A[a >>> 24] ^ B[e >>> 16 & 255] ^ C[c >>> 8 & 255] ^ D[b & 255] ^ k[r], y = A[b >>> 24] ^ B[a >>> 16 & 255] ^ C[e >>> 8 & 255] ^ D[c & 255] ^ k[r + 1];
      const z = A[c >>> 24] ^ B[b >>> 16 & 255] ^ C[a >>> 8 & 255] ^ D[e & 255] ^ k[r + 2]; e = A[e >>> 24] ^ B[c >>> 16 & 255] ^ C[b >>> 8 & 255] ^ D[a & 255] ^ k[r + 3]; a = x; b = y; c = z;
    }
    const f = (x, y, z, q, m) => I[x >>> 24] << 24 ^ I[y >>> 16 & 255] << 16 ^ I[z >>> 8 & 255] << 8 ^ I[q & 255] ^ m;
    const r0 = f(a, e, c, b, k[40]) ^ p0, r1 = f(b, a, e, c, k[41]) ^ p1, r2 = f(c, b, a, e, k[42]) ^ p2, r3 = f(e, c, b, a, k[43]) ^ p3; let q = o;
    for (const v of [r0, r1, r2, r3]) { out[q++] = v >>> 24; out[q++] = v >>> 16; out[q++] = v >>> 8; out[q++] = v; }
    p0 = c0; p1 = c1; p2 = c2; p3 = c3;
  }
  return out;
};
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(''); W.hex = hex;
W.sha1 = async b => hex(new Uint8Array(await crypto.subtle.digest('SHA-1', b)));
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0), R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
W.md5 = b => {
  const n = b.length, m = new Uint8Array((n + 72) & ~63); m.set(b); m[n] = 128; const v = new DataView(m.buffer); v.setUint32(m.length - 8, n * 8 >>> 0, true); v.setUint32(m.length - 4, Math.floor(n / 2 ** 29), true);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476; const w = new Int32Array(16);
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + 4 * i, true); let a = a0, x = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) { let f, g; if (i < 16) { f = x & c | ~x & d; g = i; } else if (i < 32) { f = d & x | ~d & c; g = 5 * i + 1 & 15; } else if (i < 48) { f = x ^ c ^ d; g = 3 * i + 5 & 15; } else { f = c ^ (x | ~d); g = 7 * i & 15; } f = f + a + K[i] + w[g] | 0; a = d; d = c; c = x; const s = R[(i >> 4) * 4 + (i & 3)]; x = x + (f << s | f >>> 32 - s) | 0; }
    a0 = a0 + a | 0; b0 = b0 + x | 0; c0 = c0 + c | 0; d0 = d0 + d | 0;
  }
  const r = new Uint8Array(16), q = new DataView(r.buffer); [a0, b0, c0, d0].forEach((x, i) => q.setInt32(4 * i, x, true)); return hex(r);
};
// PKCS#1 v1.5 with exponent 65537; returns the SHA-1 inside the signature, or null
W.rsaHash = (sig, mod) => {
  const N = BigInt('0x' + hex(mod)); if (!N) return null; const s = BigInt('0x' + hex(sig)); let r = s; for (let i = 0; i < 16; i++) r = r * r % N; r = r * s % N;
  const h = r.toString(16).padStart(sig.length * 2, '0'); return h.startsWith('0001ff') ? h.slice(-40) : null;
};
// Common keys every Wii shares: 0 for all regions, 1 for Korea
const raw = s => Uint8Array.from(s.match(/../g), x => parseInt(x, 16));
W.keys = { 0: raw('ebe42a225e8593e448d9c5457381aaf7'), 1: raw('63b82bb4f4614e2e13f2fefbba4c9b7e') };
})();
