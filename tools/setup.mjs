// Reads the console's own files once and writes them to local/wii.js (never publish that file).
// node tools/setup.mjs [System Menu WAD]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import '../js/text.js'; import '../js/crypto.js'; import '../js/format.js'; import '../js/wad.js'; import '../js/seq.js';
const W = globalThis.W, root = new URL('..', import.meta.url), home = homedir();
const menuWad = process.argv[2] ?? home + '/Documents/Wii/SD/wad/Wii Menu (Europe) (v4.3).wad';
const O = await W.openWad(new Uint8Array(readFileSync(menuWad)), 'menu', W.keys);
if (!O.contents.every(c => c.ok)) throw new Error('This System Menu WAD is damaged or needs another key');
if (!O.id.startsWith('00000001')) throw new Error('That is not a System Menu WAD');
let music = null; const out = {}, b64 = b => Buffer.from(b).toString('base64');
for (const c of O.contents) {
  let a; try { a = W.u8(c.data); } catch { continue; }
  for (const [p, b] of a) {
    const n = p.split('/').at(-1);
    if (p.startsWith('/layout/common/') && ['chansel.ash', 'chanttl.ash', 'cmnbtn.ash', 'cursor.ash', 'balloon.ash'].includes(n)) out[n.slice(0, -4)] = b64(W.ash(b));
    if (n === 'iplsound.brsar') { const m = W.brsarSound(b, 'WIPL_BGM_MENU'); music = { start: m.start, seq: b64(m.seq), bank: b64(m.bank), waves: b64(m.waves) }; }
    if (/^wbf[12]\.brfna$/.test(n)) out[n] = b64(b);
  }
}
mkdirSync(new URL('local/', root), { recursive: true });
writeFileSync(new URL('local/wii.js', root), `globalThis.W ??= {}; W.local = ${JSON.stringify({ version: O.version, files: out, music })};\n`);
console.log('System Menu version', O.version, '-', Object.entries(out).map(([k, v]) => `${k} ${v.length * 3 >> 2}`).join(', ') + (music ? ', music' : ''));
