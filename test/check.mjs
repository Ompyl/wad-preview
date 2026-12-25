// node test/check.mjs <files or folders...>: prints every warning, plus size extremes
import { readFileSync, statSync, readdirSync } from 'node:fs'; import '../js/text.js'; import '../js/de.js'; import '../js/crypto.js'; import '../js/format.js'; import '../js/wad.js'; import '../js/check.js';
const W = globalThis.W, keys = W.keys, max = {};
const files = process.argv.slice(2).flatMap(f => statSync(f).isDirectory() ? readdirSync(f, { recursive: true }).filter(n => /\.(wad|bnr)$/i.test(n)).map(n => f + '/' + n) : [f]);
await Promise.all(files.map(async f => { const n = f.split(/[\\/]/).at(-1); try { const O = await W.openWad(new Uint8Array(readFileSync(f)), n, keys); W.check(O); for (const k of ['icon', 'banner', 'sound']) { const s = O.banner?.parts[k]?.data?.length ?? 0; if (s > (max[k]?.[0] ?? 0)) max[k] = [s, n]; }
  console.log(`${O.level.padEnd(5)} ${n} ${O.code ?? ''} heap ${O.banner?.iconHeap ?? '-'} ${O.blocks ?? ''}${O.paths?.length ? ' ' + O.paths.join(' ') : ''}` + O.checks.filter(c => c.title !== 'Selbst signiert (fakesigned)').map(c => `\n      ${c.level}: ${c.title} | ${c.text}`).join('')); } catch (e) { console.log(n, 'ERROR', e.stack); } })); console.log(max);
