// node test/text.mjs: every English text in the code needs a German one with the same placeholders
import { readFileSync, readdirSync } from 'node:fs'; import '../js/text.js'; import '../js/de.js';
const root = new URL('..', import.meta.url), de = globalThis.W.de, used = new Set(); let bad = 0; const fail = s => { bad++; console.log('FAIL', s); };
for (const f of readdirSync(new URL('js/', root)).filter(f => !/^(text|de)\.js$/.test(f))) {
  const s = readFileSync(new URL('js/' + f, root), 'utf8');
  for (const m of s.matchAll(/(?<![\w$])t`/g)) { let i = m.index + 2, n = 0, k = ''; while (s[i] !== '`') if (s[i] === '$' && s[i + 1] === '{') { let d = 1; for (i += 2; d; i++) d += (s[i] === '{') - (s[i] === '}'); k += `{${n++}}`; } else k += s[i++]; used.add(k); if (!(k in de)) fail(`${f}: ${k}`); }
  for (const [i, l] of s.split('\n').entries()) if (/[äöüß]/i.test(l.replace(/Wii-Menü|Menú|“|”/g, ''))) fail(`${f}:${i + 1} German left in the code`);
}
for (const m of readFileSync(new URL('index.html', root), 'utf8').matchAll(/data-t>([^<]+)</g)) { used.add(m[1]); if (!(m[1] in de)) fail('index.html: ' + m[1]); }
for (const [k, v] of Object.entries(de)) { const p = x => (x.match(/\{\d\}/g) ?? []).sort().join(); if (p(k) !== p(v)) fail('placeholders: ' + k); if (!used.has(k)) fail('unused: ' + k); }
console.log(bad ? bad + ' problems' : used.size + ' texts, all translated'); process.exit(bad ? 1 : 0);
