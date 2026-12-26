// The Wii Menu itself: channel grid, zoom into a channel, banner screen. Uses the layouts of the console's own menu.
(() => {
const W = globalThis.W ??= {}, bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
W.fonts = {};
W.loadLocal = () => { // fonts and menu archives from local/wii.js
  W.menuFiles = {};
  for (const [k, v] of Object.entries(W.local.files)) if (k.endsWith('.brfna')) { let f; Object.defineProperty(W.fonts, k, { get: () => f ??= W.font(bytes(v)), enumerable: true }); } else W.menuFiles[k] = W.u8(bytes(v));
  const m = W.local.music; if (m) W.menuMusic = { start: m.start, seq: bytes(m.seq), bank: bytes(m.bank), waves: bytes(m.waves) };
  // The menu's layouts ask for this name but get the system font (same 32 x 38 cell)
  Object.defineProperty(W.fonts, 'revoipl_rodinntlgpro_db_32_i4.brfnt', { get: () => W.fonts['wbf1.brfna'] });
};
const TEXT = { GER: ['Wii-Menü', 'Starten', 'de-AT'], ENG: ['Wii Menu', 'Start', 'en-GB'], FRA: ['Menu Wii', 'Commencer', 'fr'], SPA: ['Menú de Wii', 'Comenzar', 'es'], ITA: ['Menu Wii', 'Inizia', 'it'], NED: ['Wii-menu', 'Start', 'nl'], JPN: ['Wiiメニュー', 'はじめる', 'ja'], KOR: ['Wii Menu', 'Start', 'ko'] };
W.menuText = l => TEXT[l] ?? TEXT.ENG;
const OPEN = 26, CLOSE = 20, ease = t => t * t * (3 - 2 * t);

class Menu {
  constructor(canvas, on = {}) {
    this.R = new W.Renderer(canvas, { preserveDrawingBuffer: true }); this.canvas = canvas; this.on = on; this.channels = []; this.page = 0; this.mode = 'grid'; this.hover = -1; this.btn = 0; this.lang = 'GER'; this.frame = 0; this.focus = new Map(); this.scroll = null; this.bf = { a: 0, b: 0 }; this.setup(); this.R.extra = this.extra;
  }
  setup() {
    const S = (arc, name) => new W.Scene(W.menuFiles[arc], name, W.fonts); this.S = S;
    this.top = S('chansel', 'my_IplTop_a'); this.empty = S('chansel', 'my_IplTop_b'); this.cur = S('chansel', 'my_IplTop_d'); this.clock = S('chansel', 'my_Clock_a'); this.bar = S('cmnbtn', 'my_IplTop_e'); this.title = S('chanttl', 'my_ChTop_a'); this.balloon = S('balloon', 'my_IplTopBalloon_a');
    this.A = { top: this.top.anim('my_IplTop_a'), empty: this.empty.anim('my_IplTop_b'), on: this.cur.anim('my_IplTop_d_FocusOn'), off: this.cur.anim('my_IplTop_d_FocusOff'), bar: this.bar.anim('my_IplTop_e'), balloon: this.balloon.anim('my_IplTopBalloon_a_BalloonInOut') };
    this.wide = true; this.top.hook = (p, m, a) => this.cell(p, m, a);
    const hide = ['N_Dust', 'N_ArwBtnR', 'N_ArwBtnL', 'TabaR', 'TabaL', 'T_BbsMark1', 'Picture_00', 'N_BtnL_a0_Add', 'N_BtnL_a0_Cal']; this.barHide = new Set(hide);
  }
  // 16:9 uses finer masks than 4:3, exactly like the console swaps them
  set wide(v) {
    this._w = v; this.R.wide = v; const swap = (s, from, to) => s.layout.materials.forEach(m => { m.maps.forEach(t => { const n = t.name0 ??= s.layout.textures[t.tex]; t.use = v && n === from ? to : t.use && n !== from ? t.use : n; s.load(t.use); }); });
    for (const [s, l] of [[this.top, [['IplTopMask4x3.tpl', 'IplTopMask16x9.tpl'], ['IplTopMaskEgde4x3.tpl', 'IplTopMaskEdge16x9.tpl']]], [this.title, [['BannerMask_a_4x3.tpl', 'BannerMask_a_16x9.tpl'], ['BannerMask_b_4x3.tpl', 'BannerMask_b_16x9.tpl'], ['BannerMask_c_4x3.tpl', 'BannerMask_c_16x9.tpl']]]]) for (const [a, b] of l) swap(s, a, b);
  }
  get wide() { return this._w; }
  prep(s) { s.reset(); for (const m of s.layout.materials) m.maps.forEach((t, i) => { if (t.use) m.cur.maps[i] = t.use; }); }
  get pages() { return Math.max(1, Math.ceil(this.channels.length / 12)); }
  setChannels(list) { this.channels = list; for (const c of list) this.prepare(c); if (this.page >= this.pages) this.page = this.pages - 1; }
  prepare(c) { if (c.prepared) return; c.prepared = true; c.t0 = this.frame; try { c.icon = new W.Scene(c.banner.parts.icon.files, 'icon', W.fonts); c.icon.setLanguage(this.lang); } catch (e) { c.iconError = e.message; } }
  setLang(l) { this.lang = l; for (const c of this.channels) c.icon?.setLanguage(l); this.cb?.setLanguage(l); }

  // ----- drawing -----
  scissor(m, w, h) { const x = m[4], y = m[5], sx = Math.abs(m[0]) * w / 2, sy = Math.abs(m[3]) * h / 2; this.R.clip(x - sx, y - sy, 2 * sx, 2 * sy); }
  cell(p, m, a) {
    const k = /^N_Ch_([b-d])(\d\d)$/.exec(p.name); if (!k) return; const i = (this.page + { b: -1, c: 0, d: 1 }[k[1]]) * 12 + +k[2] - 1; if (i < 0 || i >= this.pages * 12) return;
    if (m[4] + 80 * m[0] < -304 || m[4] - 80 * m[0] > 304) return; this.scissor(m, 128, 96); const c = this.channels[i], o = { x: m[4], y: m[5], sx: m[0], sy: m[3], alpha: a };
    const none = () => { this.empty.reset(); this.empty.apply(this.A.empty, (this.frame + i * 37) % 1999); this.R.draw(this.empty, o); };
    if (c?.icon) try { c.icon.seek(this.frame - c.t0); this.R.draw(c.icon, o); } catch (e) { c.icon = null; c.iconError = e.message; none(); } else none();
    this.R.clip(); if (k[1] === 'c') this.place ??= {}, this.place[i] = m;
  }
  drawGrid(cam) {
    const R = this.R, o = cam ?? { x: 0, y: 0, sx: 1, sy: 1 }; let f = 0; if (this.scroll) f = this.scroll.dir < 0 ? this.scroll.t : 40 + this.scroll.t;
    this.prep(this.top); this.top.apply(this.A.top, f); for (const p of ['ChMask', 'ChangeTex16x9', 'Picture_16']) this.top.panes.get(p).cur.vis = 0; this.place = {};
    // Nothing before the first and after the last page
    if (!this.page && this.scroll?.dir !== -1) for (const p of ['Picture_02', 'Edge1']) this.top.panes.get(p).cur.vis = 0; if (this.page >= this.pages - 1) for (const p of ['Picture_01', 'Edge3']) this.top.panes.get(p).cur.vis = 0;
    R.draw(this.top, o);
    // Clock and date
    const at = this.top.panes.get('N_Clock1').cur.t, now = new Date(), C = this.clock, d = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0'); C.reset();
    [['Clock3', d[0]], ['Clock2', d[1]], ['Clock1', d[2]], ['Clock0', d[3]]].forEach(([n, v]) => { C.layout.materials[C.panes.get(n).mat].cur.maps[0] = `my_Clock_a${v}.tpl`; });
    C.panes.get('AM_PM').cur.vis = C.panes.get('AM_PM_R').cur.vis = 0; C.panes.get('ClockTen').cur.vis = now.getSeconds() & 1; R.draw(C, { x: o.x + at[0] * o.sx, y: o.y + (at[1] - 30) * o.sy, sx: o.sx, sy: o.sy, only: 'N_WiiMenu', skip: n => /^(T_WiiMenu)$/.test(n) });
    C.panes.get('N_Clock').cur.alpha = 0; const dm = C.layout.materials[C.panes.get('T_WiiMenu').mat].cur; dm.colors[0] = [130, 130, 130, 0]; dm.colors[1] = [130, 130, 130, 255]; C.panes.get('T_WiiMenu').cur.alpha = 255; C.texts.set('T_WiiMenu', now.toLocaleDateString(TEXT[this.lang]?.[2] ?? 'de-AT', { weekday: 'short', day: 'numeric', month: 'numeric' })); R.draw(C, { x: o.x, y: o.y - 175 * o.sy, sx: o.sx, sy: o.sy, only: 'N_WiiMenu' });
    this.arrows(o, this.page > 0, this.page < this.pages - 1 || this.page < 3 && false, true);
    // Selection frame and name
    if (!cam) for (const [i, t] of this.focus) { const m = this.place[i]; if (!m) continue; const on = i === this.hover; this.cur.reset(); this.cur.apply(on ? this.A.on : this.A.off, on ? Math.min(4, t) : t); R.draw(this.cur, { x: m[4], y: m[5] }); }
    if (!cam && this.hover >= 0 && this.place[this.hover] && !this.scroll) this.drawBalloon(this.hover);
  }
  arrows(o, left, right, buttons) {
    const B = this.bar; B.reset(); B.apply(this.A.bar, 0); const sway = 1.5 - 1.5 * Math.cos(this.frame / 55 * 2 * Math.PI);
    B.panes.get('N_ArwR_Roop').cur.t[0] = -sway; B.panes.get('N_ArwL_Roop').cur.t[0] = sway; for (const n of ['ArwR', 'ArwL']) if (this.arw === n) B.panes.get(n).cur.s = [1.15, 1.15];
    this.R.draw(B, { ...o, skip: n => this.barHide.has(n) || n.endsWith('_Ac') || n === 'N_ArwL' && !left || n === 'N_ArwR' && !right || !buttons && /^N_Btn[LR]_a/.test(n) });
  }
  measure(font, s, px) { let w = 0; for (const ch of s) w += font.glyph(ch.charCodeAt(0)).w[2]; return w * px / font.width; }
  drawBalloon(i) {
    const c = this.channels[i], B = this.balloon; if (!c) return; const name = W.title(c, this.lang), P = B.panes.get('T_Balloon'), t = Math.min(6, Math.max(0, (this.focus.get(i) ?? 0) - 18)); if (t <= 0) return;
    const w = Math.min(480, this.measure(B.fonts[P.font], name, P.fontSize[0]) + 34), m = this.place[i], k = this.wide ? 608 / 832 : 1; B.reset(); B.apply(this.A.balloon, t); B.texts.set('T_Balloon', name); for (const n of ['W_Base', 'W_Shade']) B.panes.get(n).cur.size[0] = w;
    const lim = 290 - w * k / 2; this.R.draw(B, { x: Math.max(-lim, Math.min(lim, m[4])), y: m[5] - 62 });
  }
  drawBanner(alpha) {
    const R = this.R, T = this.title, c = this.current; if (this.cb) try { this.cb.seek(this.bt); R.draw(this.cb, { alpha }); } catch (e) { c.bannerError = e.message; this.cb = null; }
    this.prep(T); T.texts.set('T_BtnB', this.txt[1]); T.texts.set('T_BtnA', this.txt[0]); T.panes.get('Change').cur.vis = 0;
    for (const [n, k] of [['N_BtnA', 'a'], ['N_BtnB', 'b']]) { const s = 1 + .1 * ease(this.bf[k]); T.panes.get(n).cur.s = [s, s]; }
    // The start button appears a moment after the banner does
    R.draw(T, { alpha, skip: n => n.endsWith('_Ac') || !this.wide && n === 'Picture_00' || /^Picture_0[1-6]$/.test(n) || n === 'N_BtnA_Ac' });
    if (this.channels.length > 1) this.arrows({ x: 0, y: 0, sx: 1, sy: 1, alpha }, true, true, false);
  }
  get txt() { return W.menuText(this.lang); }
  get back() { return [206, 208, 216]; } // colour behind everything
  get extra() { return 0; } // more height below the 456 of a normal picture
  get cells() { return { x: -192, y: 145, dx: 128, dy: 96, k: 1, arrow: 53 }; } // centre of the first channel, distances, size
  get buttons() { return this.wide ? [100, 87] : [126, 119]; } // centre and half width
  draw() {
    const R = this.R, t = this.t ?? 0; if (this.mode === 'grid') { R.begin(this.back); this.drawGrid(); return; }
    if (this.mode === 'banner') { R.begin(); this.drawBanner(1); return; }
    const p = this.mode === 'open' ? t / OPEN : 1 - t / CLOSE, z = ease(Math.min(1, p * 1.25)), s = 1 + 3.7 * z, m = this.from ?? [1, 0, 0, 1, 0, 0]; R.begin(this.back);
    this.drawGrid({ x: -m[4] * z * s, y: -m[5] * z * s, sx: s, sy: s }); const b = Math.max(0, (p - .45) / .55); if (b > 0) this.drawBanner(b);
  }
  // One step per 1/60 s
  tick(n = 1) {
    for (; n > 0; n--) {
      this.frame++; for (const [i, t] of this.focus) if (i === this.hover) this.focus.set(i, t + 1); else if (t < 30) this.focus.set(i, t + 1); else this.focus.delete(i);
      if (this.scroll && ++this.scroll.t >= 20) { this.page += this.scroll.dir; this.scroll = null; this.on.page?.(); }
      if (this.mode === 'open' && ++this.t >= OPEN) { this.mode = 'banner'; this.bt = 0; this.on.banner?.(this.current); } else if (this.mode === 'close' && ++this.t >= CLOSE) { this.mode = 'grid'; this.R.free(this.cb ?? { tex: new Map() }); this.cb = null; this.current = null; }
      if (this.mode === 'banner') { this.bt++; for (const k of ['a', 'b']) this.bf[k] = Math.max(0, Math.min(1, this.bf[k] + (this.btn === k ? .2 : -.15))); }
    }
  }
  // ----- input -----
  hit(x, y) { // canvas fraction 0..1 to layout units
    const lx = x * 608 - 304, ly = 228 - y * (456 + this.extra), C = this.cells, k = this.wide ? 608 / 832 : 1;
    if (this.mode === 'banner') { for (const [n, s] of [['a', -1], ['b', 1]]) if (Math.abs(lx - s * this.buttons[0]) < this.buttons[1] && Math.abs(ly + 160) < 36) return { btn: n }; if (this.channels.length > 1 && Math.abs(ly - 53) < 40 && Math.abs(lx) > 304 - 60) return { arrow: Math.sign(lx) }; return {}; }
    if (this.mode !== 'grid') return {}; if (Math.abs(ly - C.arrow) < 36 && Math.abs(lx) > 304 - 42 * k - 14 && (lx < 0 ? this.page > 0 : this.page < this.pages - 1)) return { arrow: Math.sign(lx) };
    for (const [i, m] of Object.entries(this.place ?? {})) if (Math.abs(lx - m[4]) < 62 * C.k && Math.abs(ly - m[5]) < 46 * C.k && this.channels[i]) return { cell: +i }; return {};
  }
  move(x, y) { const h = x === null ? {} : this.hit(x, y), c = h.cell ?? -1; if (c !== this.hover) { this.hover = c; if (c >= 0) this.focus.set(c, 0); } this.btn = h.btn ?? 0; this.arw = h.arrow ? h.arrow > 0 ? 'ArwR' : 'ArwL' : null; return h; }
  click(x, y) { const h = this.move(x, y); if (h.cell !== undefined) this.open(h.cell); else if (h.arrow) this.mode === 'grid' ? this.turn(h.arrow) : this.next(h.arrow); else if (h.btn === 'a') this.close(); else if (h.btn === 'b') this.on.start?.(this.current); return h; }
  turn(dir) { if (this.mode === 'grid' && !this.scroll && this.page + dir >= 0 && this.page + dir < this.pages) { this.scroll = { dir, t: 0 }; this.hover = -1; } }
  load(c) { this.R.free(this.cb ?? { tex: new Map() }); this.current = c; this.cb = null; try { this.cb = new W.Scene(c.banner.parts.banner.files, 'banner', W.fonts); this.cb.setLanguage(this.lang); } catch (e) { c.bannerError = e.message; } this.bt = 0; this.btn = 0; this.bf = { a: 0, b: 0 }; }
  open(i) { const c = this.channels[i]; if (!c || this.mode !== 'grid' || this.scroll) return; if (Math.floor(i / 12) !== this.page) { this.page = Math.floor(i / 12); this.place = null; } if (!this.place?.[i]) this.draw(); this.from = this.place?.[i]; this.index = i; this.load(c); this.mode = 'open'; this.t = 0; this.focus.clear(); this.hover = -1; this.on.open?.(c); }
  next(dir) { const n = this.channels.length; this.index = (this.index + dir + n) % n; this.page = Math.floor(this.index / 12); this.load(this.channels[this.index]); this.mode = 'banner'; this.on.open?.(this.current); this.on.banner?.(this.current); this.from = null; }
  close() { if (this.mode !== 'banner') return; this.place = null; this.mode = 'close'; this.t = 0; if (!this.from) { const i = this.index % 12, C = this.cells; this.from = [1, 0, 0, 1, C.x + C.dx * (i % 4), C.y - C.dy * Math.floor(i / 4)]; } this.on.close?.(); }
}
W.Menu = Menu;
})();
