// Window: loading files, side panel, sound, input
(async () => {
const W = globalThis.W, $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tv = $('tv'), side = $('side'), screen = $('screen'), marks = $('marks'), items = []; let menu = null, shown = null, busy = '', sayT = 0;
const home = ['127.0.0.1', 'localhost', ''].includes(location.hostname), t = W.t;
const store = { get: (k, d) => { try { return localStorage.getItem('wad.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('wad.' + k, v); } catch { /* private window */ } } };
for (const [k, d] of [['region', 'EU'], ['lang', 'ENG'], ['aspect', 'wide'], ['vol', '60']]) $(k).value = store.get(k, d); $('music').checked = store.get('music', '0') === '1';
// The page speaks German when the console does, otherwise English
const speak = () => { W.ui = $('lang').value === 'GER' ? 'de' : 'en'; document.documentElement.lang = W.ui; document.title = t`WAD Preview: check Wii channels before you install them`; for (const e of document.querySelectorAll('[data-t]')) { e.dataset.t ||= e.textContent.trim(); e.textContent = W.say(e.dataset.t); } }; speak();
const night = v => { document.documentElement.classList.toggle('night', W.night = v); $('night').setAttribute('aria-pressed', v); menu?.wipe?.(); document.querySelector('meta[name=theme-color]').content = v ? '#1d1f26' : '#e5e5e5'; };
const set = () => ({ region: $('region').value, lang: $('lang').value });
const say = (t, ms = 4000) => { $('say').textContent = t; clearTimeout(sayT); if (t && ms) sayT = setTimeout(() => $('say').textContent = '', ms); };

// On the own computer the menu can use the console's files if they were set up; ?menu=drawn skips them
if (home && new URLSearchParams(location.search).get('menu') !== 'drawn') await new Promise(r => { const s = document.createElement('script'); s.src = 'local/wii.js'; s.onload = s.onerror = r; document.head.append(s); });
const on = { banner: play, close: () => { stop(); show(null); }, open: c => { stop(); show(c); }, start: c => say(c.launch ? launchText(c) : c.paths?.length ? t`Preview only. On the Wii the channel starts here; its program points to: ${c.paths[0]}` : t`Preview only. On the Wii the channel starts here.`) };
try { if (W.local) W.loadLocal(); menu = new (W.local ? W.Menu : W.DrawnMenu)(tv, on); } catch (e) { side.innerHTML = `<h1>${t`Display does not start`}</h1><p>${esc(e.message)}</p>`; throw e; }
night(!W.local && store.get('night', '0') === '1'); $('night').parentElement.hidden = !!W.local; // the console's own pictures have no dark version
const shape = () => { menu.wide = $('aspect').value !== 'std'; $('aspect').textContent = menu.wide ? '16:9' : '4:3'; }; shape(); menu.setLang($('lang').value);

// ---------- sound ----------
let ctx = null, gain = null, src = null;
function play(c) {
  stop(); const s = c.sound; if (!s?.channels?.[0]?.length) return; audio();
  const n = Math.max(1, Math.min(s.samples, s.channels[0].length)), b = buffer(s, n), fade = ctx.createGain(), node = ctx.createBufferSource(); node.buffer = b; node.loop = s.loop; if (s.loop) { node.loopStart = s.loopStart / s.rate; node.loopEnd = n / s.rate; } node.connect(fade).connect(gain); node.start(); src = { node, fade };
}
function stop() { if (!src) return; const { node, fade } = src; src = null; fade.gain.setTargetAtTime(0, ctx.currentTime, .06); node.stop(ctx.currentTime + .4); }
function volume() { $('vol').style.setProperty('--v', $('vol').value / 100); if (gain) gain.gain.value = ($('vol').value / 100) ** 2; }

function audio() { ctx ??= new AudioContext(); ctx.resume(); if (!gain) { gain = ctx.createGain(); gain.connect(ctx.destination); } volume(); }
function buffer(s, n = s.samples) { const b = new AudioBuffer({ numberOfChannels: s.channels.length, length: n, sampleRate: Math.max(3000, Math.min(768000, s.rate)) }); s.channels.forEach((d, i) => b.copyToChannel(d.subarray(0, n), i)); return b; }

volume();

// ---------- menu music ----------
// Plays while the channels are shown, makes room for a banner and goes on afterwards. Everything is loaded in advance, because
// browsers often allow sound only after the first click. "start" plays once, "loop" follows without a gap.
let song = null, tune = null, spot = 0; const box = $('music').parentElement, DECODE = .3; // seconds per MB, a careful guess
const decode = data => new OfflineAudioContext(2, 1, 48000).decodeAudioData(data);
async function pull(r) { // reads the loop and keeps estimating when it will be ready
  const reader = r.body.getReader(), total = +r.headers.get('content-length'), t0 = performance.now(), parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; const s = (performance.now() - t0) / 1000; if (s > .15 && total >= got) song.eta = (total - got) * s / got + DECODE * total / 1e6; }
  song.eta = DECODE * got / 1e6; return new Blob(parts).arrayBuffer();
}
async function load() {
  song = { start: null, loop: null, from: 0, level: .4, eta: Infinity };
  if (W.menuMusic) { box.hidden = false; const s = await W.renderSeq(W.menuMusic, 32000, () => new Promise(r => setTimeout(r))); song.from = s.loopStart / s.rate; song.loop = buffer(s); return music(); }
  let [a, b] = await Promise.all([W.music.start, W.music.loop].map(u => u ? fetch(u).then(r => r.ok ? r : null, () => null) : null)); if (!b) [a, b] = [null, a]; if (!b) return;
  box.hidden = false; song.level = .12; await Promise.all([a && a.arrayBuffer().then(decode).then(x => { song.start = x; music(); }), pull(b).then(decode).then(x => { song.loop = x; music(); })]);
}
function music() {
  if (!song || ctx?.state !== 'running') return; const want = $('music').checked && !document.hidden && (menu.mode === 'grid' || menu.mode === 'close'), now = ctx.currentTime, S = song.start?.duration ?? 0;
  const play = (b, at, from) => { const n = ctx.createBufferSource(); n.buffer = b; if (b === song.loop) { n.loop = true; n.loopStart = song.from; n.loopEnd = b.duration; } n.connect(tune.fade).connect(gain); n.start(at, from); tune.nodes.push(n); };
  if (want && !tune && (song.loop || song.start && song.eta < S - spot)) { // do not begin if the loop would come too late
    const fade = ctx.createGain(), t = now + .02; fade.gain.value = spot ? 0 : song.level; if (spot) fade.gain.setTargetAtTime(song.level, now, .25);
    tune = { fade, nodes: [], at: t - spot, looping: false }; if (spot < S) play(song.start, t, spot);
  }
  if (tune && !tune.looping && song.loop) { const begin = Math.max(now + .02, tune.at + S), from = Math.max(0, spot - S); play(song.loop, begin, from); tune.at = begin - from - S; tune.looping = true; }
  if (!want && tune) {
    const L = song.loop?.duration ?? 0, end = S + L; spot = Math.max(0, now - tune.at); if (!tune.looping) spot = Math.min(spot, S); else if (spot >= end) spot = S + song.from + (spot - end) % (L - song.from);
    tune.fade.gain.cancelScheduledValues(now); tune.fade.gain.setTargetAtTime(0, now, .12); for (const n of tune.nodes) n.stop(now + .8); tune = null;
  }
}
const begin = () => { audio(); ctx.onstatechange = music; load().catch(e => console.error('menu music', e)); };
if ($('music').checked) begin(); else if (W.menuMusic) box.hidden = false; else for (const u of [W.music.start, W.music.loop]) if (u) fetch(u, { method: 'HEAD' }).then(r => { if (r.ok) box.hidden = false; }, () => {});
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => { if (ctx?.state !== 'running') audio(); });
document.addEventListener('visibilitychange', music); $('music').onchange = () => { store.set('music', $('music').checked ? '1' : '0'); if ($('music').checked && !song) begin(); music(); };

// ---------- loading ----------
const lower = n => n.toLowerCase();
async function add(files) {
  files = files.filter(f => /\.(wad|bnr|app)$/i.test(f.name)); if (!files.length) { say(t`No WAD file among them.`); return; }
  let i = 0; for (const f of files) {
    busy = t`Reading ${++i} of ${files.length}: ${f.name}`; if (menu.mode === 'grid' && !shown) panel(); await new Promise(r => setTimeout(r));
    let O; try { O = await W.openWad(new Uint8Array(await f.arrayBuffer()), f.name, W.keys); W.check(O, set()); } catch (e) { O = { file: f.name, kind: 'error', level: 'bad', checks: [{ level: 'bad', title: t`Cannot be read`, text: e.message }] }; }
    for (const c of O.contents ?? []) { delete c.data; delete c.enc; } O.tikId && (O.sigs = [O.tikSig, O.tmdSig]); delete O.tik; delete O.tmd;
    const old = items.findIndex(x => x.file === O.file && x.id === O.id); if (old >= 0) items[old] = O; else items.push(O);
  }
  busy = ''; refresh();
}
const isChannel = O => !!O.banner?.parts?.icon && (O.kind === 'bnr' || O.id.startsWith('0001000'));
function refresh() { for (const O of items) if (O.kind !== 'error') W.check(O, set(), items); menu.setChannels(items.filter(isChannel)); if (shown && !items.includes(shown)) shown = null; panel(); }
async function walk(e) { if (e.isFile) return [await new Promise((r, x) => e.file(r, x))]; const rd = e.createReader(), out = []; for (;;) { const l = await new Promise((r, x) => rd.readEntries(r, x)); if (!l.length) break; for (const c of l) out.push(...await walk(c)); } return out; }

// ---------- side panel ----------
const WORD = () => ({ brick: t`Brick risk: do not install`, bad: t`Problems found`, ok: t`No problems found` }), SIG = () => ({ ok: t`Nintendo original`, fake: t`self-signed`, bad: t`invalid`, unknown: t`cannot be checked` });
// The game's name is not stored next to its ID; the channel's own title fits if both IDs belong together
const gameName = O => { const L = O.launch, id = L?.game ?? L?.title; return id && O.banner && O.code?.slice(1) === id.slice(1, 4).toUpperCase() ? W.title(O, $('lang').value) : ''; };
const launchText = O => { const L = O.launch, id = L.game ?? L.title; return id ? t`Preview only. On the Wii, ${L.loader} would now start ${gameName(O) || id}.` : t`Preview only. On the Wii, ${L.loader} would now open.`; };
function starts(O) {
  const L = O.launch; if (!L) return ''; const id = L.game ?? L.title, name = gameName(O), region = L.game && W.REGNAME[W.gameRegion(id)], folder = O.paths.find(p => /apps\//i.test(p))?.replace(/^.*?(?=apps\/)/i, '');
  return `<div class="starts"><h2>${t`Start launches`}</h2><dl><dt>${L.title ? t`Channel` : t`Game`}</dt><dd>${id ? `<b>${esc(name || id)}</b>${name || region ? `<small>${esc([name && id, region].filter(Boolean).join(', '))}</small>` : ''}` : `<b>${t`none set`}</b><small>${t`The loader opens with its game list.`}</small>`}</dd><dt>${t`Loader`}</dt><dd><b>${esc(L.loader)}</b><small>${L.inside ? t`is included in the WAD` : folder ? t`must be on the SD card or USB drive: ${esc(folder)}` : t`must be on the SD card or USB drive`}</small></dd></dl></div>`;
}
const acts = h => { if (acts.h !== h) $('acts').innerHTML = acts.h = h; };
function show(O) { shown = O; panel(); side.scrollTop = 0; }
function panel() {
  if (shown) return detail(shown);
  if (!items.length) { acts(''); side.innerHTML = `<div class="empty"><h1>${busy ? t`One moment` : t`No WADs yet`}</h1><p>${busy ? esc(busy) : t`Drop WAD files or a whole folder into this window.`}</p>${busy ? '' : `<p class="soft">${t`Everything stays in your browser, nothing is uploaded.`}</p>`}</div>`; return; }
  const n = l => items.filter(O => O.level === l).length, parts = [n('brick') && t`${n('brick')} with brick risk`, n('bad') && t`${n('bad')} with problems`].filter(Boolean), rank = { brick: 0, bad: 1, ok: 2 };
  acts(`<button data-act="clear">${t`Clear list`}</button>`); side.innerHTML = `<h1>${items.length === 1 ? t`1 file` : t`${items.length} files`}</h1><p class="soft">${esc(busy || (parts.length ? parts.join(', ') : t`No problems found`))}</p><ul class="rows">${items.map((O, i) => [O, i]).sort((a, b) => rank[a[0].level] - rank[b[0].level]).map(([O, i]) => `<li><button data-i="${i}"><s class="${O.level}"></s><span>${esc(O.banner ? W.title(O, $('lang').value) : O.file)}</span>${O.banner ? `<small>${esc(O.file)}</small>` : ''}${O.launch?.game ?? O.launch?.title ? `<small>${esc(`${O.launch.game ?? O.launch.title} · ${O.launch.loader}`)}</small>` : ''}${O.level !== 'ok' ? `<small class="${O.level}">${esc(O.checks[0].title)}</small>` : ''}</button></li>`).join('')}</ul>`;
}
function detail(O) {
  const s = O.sound, b = O.banner, facts = O.kind !== 'wad' ? [[t`File`, O.file]] : [[t`File`, O.file], [t`ID`, O.code], [t`Region`, W.REGNAME[W.REG[O.region]] ?? O.region], ['IOS', O.ios || '–'], [t`Version`, O.version], [t`Space`, O.blocks === 1 ? t`1 block (${W.kb(O.size)})` : t`${W.num(O.blocks)} blocks (${W.kb(O.size)})`], [t`Signature`, SIG()[O.sigs.includes('bad') ? 'bad' : O.sigs.includes('unknown') ? 'unknown' : O.sigs.includes('fake') ? 'fake' : 'ok']]];
  if (b?.iconHeap) facts.push([t`Icon memory`, t`${W.num(b.iconHeap)} of ${W.num(W.ICON_HEAP)} bytes`]); if (s) facts.push([t`Sound`, `${(s.samples / s.rate).toLocaleString(W.locale(), { maximumFractionDigits: 1 })} s, ${s.channels.length > 1 ? 'Stereo' : 'Mono'}, ${s.loop ? t`loops` : t`plays once`}`]); const langs = b?.names ? Object.keys(b.names).length : 0; if (langs) facts.push([t`Names`, langs === 1 ? t`in 1 language` : t`in ${langs} languages`]);
  const view = [O.iconError && 'Icon: ' + O.iconError, O.bannerError && 'Banner: ' + O.bannerError].filter(Boolean);
  acts(`<button data-act="back">${t`All files`}</button>${isChannel(O) && menu.current !== O ? `<button data-act="view">${t`View`}</button>` : ''}<button data-act="remove">${t`Remove`}</button>`);
  side.innerHTML = `<h1>${esc(b ? W.title(O, $('lang').value) : O.file)}</h1><div class="two"><div><div class="verdict ${O.level}">${WORD()[O.level]}</div>${starts(O)}${O.checks.map(c => `<div class="check ${c.level}"><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div>`).join('')}${view.length ? `<div class="check"><b>${t`Preview incomplete`}</b><p>${esc(view.join(' · '))}</p></div>` : ''}</div><div class="more"><h2>${t`Details`}</h2><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${O.paths?.length && !O.launch ? `<h2>${t`Paths in the program`}</h2><p class="soft">${O.paths.map(esc).join('<br>')}</p>` : ''}<h2>${t`Good to know`}</h2><p class="soft">${t`Only the file is checked, not your console. Make a BootMii backup of the NAND before every installation.`}</p></div></div>`;
}
document.querySelector('aside').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.act;
  if (b.dataset.i !== undefined) { const O = items[b.dataset.i], k = menu.channels.indexOf(O); if (k >= 0 && menu.mode === 'grid') menu.open(k); if (menu.current !== O) show(O); }
  else if (a === 'back') { if (menu.mode === 'banner') menu.close(); else show(null); }
  else if (a === 'view') { const k = menu.channels.indexOf(shown); if (menu.mode === 'grid') menu.open(k); }
  else if (a === 'remove' || a === 'clear') { const O = shown; if (menu.mode === 'banner') menu.close(); stop(); if (a === 'clear') items.length = 0; else items.splice(items.indexOf(O), 1); shown = null; refresh(); }
});

// ---------- input ----------
const pos = e => { const r = tv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
let last = null; tv.addEventListener('pointermove', e => { last = pos(e); }); tv.addEventListener('pointerleave', () => { last = null; menu.move(null); });
tv.addEventListener('click', e => { last = pos(e); menu.click(...last); });
addEventListener('keydown', e => {
  if (e.target.matches('input,select')) return; const d = { ArrowRight: 1, ArrowLeft: -1, '+': 1, '-': -1 }[e.key];
  if (e.key === 'Escape') { if (menu.mode === 'banner') menu.close(); else if (menu.mode === 'grid') show(null); } else if (d) { if (menu.mode === 'banner') menu.channels.length > 1 && menu.next(d); else menu.turn(d); }
});
$('open').onclick = () => $('files').click(); $('folder').onclick = () => $('dir').click();
for (const id of ['files', 'dir']) $(id).onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) add(f); };
$('bar').onsubmit = e => e.preventDefault();
for (const id of ['region', 'lang']) $(id).onchange = () => { store.set(id, $(id).value); speak(); menu.setLang($('lang').value); size(); refresh(); };
$('aspect').onclick = () => { store.set('aspect', $('aspect').value = menu.wide ? 'std' : 'wide'); shape(); menu.setLang($('lang').value); size(); refresh(); };
$('night').onclick = () => { night(!W.night); store.set('night', W.night ? '1' : '0'); wall.old = true; };
$('vol').oninput = () => { store.set('vol', $('vol').value); volume(); };
addEventListener('dragover', e => { e.preventDefault(); screen.classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) screen.classList.remove('drop'); });
addEventListener('drop', async e => { e.preventDefault(); screen.classList.remove('drop'); const en = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean); try { add(en.length ? (await Promise.all(en.map(walk))).flat() : [...e.dataTransfer.files]); } catch (x) { say(t`Reading failed: ${x.message}`); } });

// ---------- main loop ----------
const page = document.querySelector('main'), narrow = matchMedia('(max-width: 900px)');
const LIST = 410; // the list needs at least this much room; what the picture leaves over goes to it as well
function size() { // the picture as large as the window allows, the list to its right, the options below
  const H = 456 + menu.extra, ar = (menu.wide ? 832 : 608) / H, d = Math.min(3, devicePixelRatio || 1); let w = narrow.matches ? page.clientWidth : page.clientWidth - LIST;
  for (let i = 0; i < 5; i++) { page.style.setProperty('--pic-w', w + 'px'); if (narrow.matches) break; const fit = Math.floor(Math.max(240, Math.min(w, (page.clientHeight - $('options').offsetHeight) * ar))); if (fit === w) break; w = fit; } // narrower options can need more lines
  const h = Math.round(w / ar);
  tv.style.width = marks.style.width = w + 'px'; tv.style.height = marks.style.height = h + 'px'; page.style.setProperty('--pic-h', h + 'px');
  const W2 = Math.round(w * d), H2 = Math.round(h * d); if (W2 && (tv.width !== W2 || tv.height !== H2)) { tv.width = W2; tv.height = H2; } wall.old = true;
}
// Carries the wall, the blue line and the recess on behind the list, by stretching the picture's last column
const back = $('wall');
function wall() {
  if (narrow.matches || menu.mode !== 'grid' || !menu.scroll && !wall.old) return; wall.old = !!menu.scroll;
  const g = back.getContext('2d'), h = tv.height, y = Math.floor((324 + (menu.extra && 16 + menu.extra)) / (456 + menu.extra) * h); if (back.height !== h) { back.width = 8; back.height = h; }
  const p = menu.wallPic?.(); if (p) g.drawImage(p, p.width - 1, 0, 1, p.height, 0, 0, 8, h); g.fillStyle = p ? '#0000000b' : '#e5e5e5'; g.fillRect(0, 0, 8, h); // channels may reach the edge up here
  g.drawImage(tv, tv.width - 1, y, 1, h - y, 0, y, 8, h - y);
}
{ const o = new ResizeObserver(size); o.observe(page); o.observe($('options')); } size();
function badges() {
  const on = menu.mode === 'grid' && !menu.scroll && menu.place; let h = '';
  if (on) for (const [i, m] of Object.entries(menu.place)) { const c = menu.channels[i]; if (c && c.level !== 'ok') h += `<i class="${c.level}" style="left:${((m[4] + 59 * menu.cells.k + 304) / 608 * 100).toFixed(2)}%;top:${((228 - m[5] - 41.5 * menu.cells.k) / (456 + menu.extra) * 100).toFixed(2)}%"></i>`; } if (badges.h !== h) marks.innerHTML = badges.h = h;
}
let t0 = 0, acc = 0;
function loop(t) {
  requestAnimationFrame(loop); acc = Math.min(6, acc + (t - t0) * .06); t0 = t; const n = Math.floor(acc + .02); if (!n) return; acc -= n; menu.tick(n);
  if (last) menu.move(...last); menu.draw(); wall(); badges(); music(); page.classList.toggle('dark', menu.mode === 'open' || menu.mode === 'banner');
}
requestAnimationFrame(loop);
if (!W.local) tv.style.cursor = 'url(pointer.png) 47 43, pointer'; else try { // the console's own pointer
  const t = W.tpl([...W.menuFiles.cursor].find(([k]) => k.endsWith('/defcursor_final64_a.tpl'))[1]), a = document.createElement('canvas'); a.width = t.w; a.height = t.h; a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.rgba), t.w, t.h), 0, 0);
  tv.style.cursor = `url(${a.toDataURL()}) 23 6, pointer`;
} catch { /* keep the normal pointer */ }
panel(); W.app = { menu, items, add, show };

// Files given on the command line, and a sign of life so that the little server knows when to stop
if (home && location.protocol === 'http:') {
  fetch('/api/files').then(r => r.json()).then(L => L.length && add(L.map((name, i) => ({ name, arrayBuffer: async () => { const r = await fetch('/api/file/' + i); if (!r.ok) throw new Error(t`The file is gone`); return r.arrayBuffer(); } })))).catch(() => {});
  setInterval(() => fetch('/api/ping').catch(() => {}), 20000); addEventListener('pagehide', () => navigator.sendBeacon('/api/bye'));
}
})();
