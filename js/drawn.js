// The same menu, drawn from scratch. Used wherever the console's own menu files are not available, e.g. on the website.
(() => {
const W = globalThis.W, FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif', BLUE = '#3cbdec';
const NONE = { x: 0, y: 0, sx: 1, sy: 1 }, ease = t => t * t * (3 - 2 * t);
// Rounded box with bulging sides, like a tube television. bx, by: how far the sides and the top lean outwards
const tube = (g, x, y, w, h, r, bx, by) => {
  const X = x + w, Y = y + h; g.moveTo(x + r, y); g.quadraticCurveTo(x + w / 2, y - by, X - r, y); g.quadraticCurveTo(X, y, X, y + r); g.quadraticCurveTo(X + bx, y + h / 2, X, Y - r);
  g.quadraticCurveTo(X, Y, X - r, Y); g.quadraticCurveTo(x + w / 2, Y + by, x + r, Y); g.quadraticCurveTo(x, Y, x, Y - r); g.quadraticCurveTo(x - bx, y + h / 2, x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
};
// A channel's outline, centred: points along one quarter, measured on the console's menu, the rounding slightly emphasised
const QUARTER = [[83.3, 0], [83.3, 8], [83.2, 16], [82.7, 22], [82.1, 28], [81.3, 33], [80.2, 37], [78.2, 40.2], [75, 41.9], [70, 42.6], [62, 43.05], [50, 43.45], [34, 43.7], [16, 43.8], [0, 43.8]];
const cell = (g, x, y) => {
  const q = QUARTER, r = [...q].reverse(), P = [...q, ...r.slice(1).map(([a, b]) => [-a, b]), ...q.slice(1).map(([a, b]) => [-a, -b]), ...r.slice(1, -1).map(([a, b]) => [a, -b])], n = P.length, mid = i => [x + (P[i % n][0] + P[(i + 1) % n][0]) / 2, y + (P[i % n][1] + P[(i + 1) % n][1]) / 2];
  g.moveTo(...mid(0)); for (let i = 1; i <= n; i++) g.quadraticCurveTo(x + P[i % n][0], y + P[i % n][1], ...mid(i)); g.closePath();
};
const shape = (g, draw) => { g.beginPath(); draw(); g.closePath(); };
// Dark theme: greys become dark and bluish, white gloss becomes faint, colours stay
const dim = c => {
  if (!W.night) return c; const h = c.slice(1), s = h.length < 5 ? [...h].map(x => x + x).join('') : h, [r, g, b] = [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)), a = s.length > 6 ? parseInt(s.slice(6), 16) : 255; if (Math.max(r, g, b) - Math.min(r, g, b) > 24) return c;
  if (a < 255) return r > 200 ? `rgb(255 255 255 / ${a / 255 * .16})` : c; return `rgb(${r * .23 | 0} ${g * .24 | 0} ${b * .285 | 0})`;
}, ink = (day, night) => W.night ? night : day;
const fade = (g, x0, y0, x1, y1, ...stops) => { const f = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => Array.isArray(c) ? f.addColorStop(c[0], dim(c[1])) : f.addColorStop(i / (stops.length - 1), dim(c))); return f; };
const wall = (g, y, w, h) => { g.fillStyle = ink('#efefef', '#2b2d35'); g.fillRect(0, 0, w, h); g.fillStyle = ink('#f4f4f4', '#30323b'); for (let q = y; q < h; q += 4) g.fillRect(0, q, w, 1.3); };
const text = (g, s, x, y, px, color, { bold = 400, gap = 0, max, thick = 0 } = {}) => { g.font = `${bold} ${px}px ${FONT}`; g.letterSpacing = gap * g.getTransform().a + 'px'; g.textAlign = 'center'; g.fillStyle = color; g.fillText(s, x, y, max); if (thick) { g.strokeStyle = color; g.lineWidth = thick; g.lineJoin = 'round'; g.strokeText(s, x, y, max); } };
// Seven segments, each a bar with pointed ends: x, y of the first tip, direction, length
const SEG = { 0: 'abcdef', 1: 'xy', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const BAR = { a: [2.6, 2.6, 1], g: [2.6, 17, 1], d: [2.6, 31.4, 1], f: [2.6, 2.6, 0], b: [20.2, 2.6, 0], e: [2.6, 17, 0], c: [20.2, 17, 0], x: [11.6, .4, 0], y: [11.6, 17.2, 0] };
const digit = (g, c, x0, y0) => { for (const s of SEG[c]) { let [x, y, flat] = BAR[s], n = flat ? 17.6 : 'xy'.includes(s) ? 16.6 : 14.4; const e = .4, t = 2.5; if ('fb'.includes(s) && !SEG[c].includes('a')) y -= 2.4, n += 2.4; if ('ec'.includes(s) && !SEG[c].includes('d')) n += 2.4; // open ends are longer
  g.save(); g.translate(x0 + x, y0 + y); if (flat) g.rotate(-Math.PI / 2), g.scale(-1, 1), g.rotate(0); shape(g, () => { for (const [px, py] of [[0, e], [t, e + t], [t, n - e - t], [0, n - e], [-t, n - e - t], [-t, e + t]]) g.lineTo(flat ? -px : px, py); }); g.fill(); g.restore(); } };

const TONE = [222, 217, 211, 212, 217, 224, 227, 227]; // brightness of the snow from top to bottom
class DrawnMenu extends W.Menu {
  setup() { this.art = new Map(); this._w = true; }
  set wide(v) { this._w = v; this.R.wide = v; this.wipe(); }
  get wide() { return this._w; }
  setLang(l) { super.setLang(l); this.wipe(); }
  get vw() { return this._w ? 832 : 608; } // picture size in square units: vw x 456
  // Larger channels than on the console (13/12) and a lower wave, because the options continue the picture below
  get extra() { return 44; }
  get cells() { return { x: -208, y: 140, dx: 416 / 3, dy: 104, k: 13 / 12, arrow: 40 }; }
  cellPic(key, w, h, paint) { const k = this.cells.k; return this.pic(key, w * k, h * k, g => { g.scale(k, k); paint(g, w, h); }); }
  wipe() { for (const c of this.art.values()) this.R.drop(c); this.art.clear(); }
  // Paints a picture once per size and keeps it
  pic(key, w, h, paint) {
    const s = this.canvas.height / (456 + this.extra); if (this.scale !== s) { this.scale = s; this.wipe(); } let c = this.art.get(key); if (c) return c; if (this.art.size > 60) this.wipe();
    c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s)); c.unit = [w, h]; const g = c.getContext('2d'); g.scale(c.width / w, c.height / h); paint(g, w, h); this.art.set(key, c); return c;
  }
  // x, y: centre in layout units; the picture itself is in square units
  put(c, x, y, o = NONE, alpha = 1, zoom = 1) { const w = c.unit[0] * 608 / this.vw * o.sx * zoom, h = c.unit[1] * o.sy * zoom, X = o.x + x * o.sx, Y = o.y + y * o.sy; if (alpha > 0 && Math.abs(X) - w / 2 < 304 && Y - h / 2 < 228 && Y + h / 2 > -228 - this.extra) this.R.picture(c, X - w / 2, Y + h / 2, w, h, alpha); }
  shadow(g, color, blur, x = 0, y = 0) { g.shadowColor = color; g.shadowBlur = blur * this.scale; g.shadowOffsetX = x * this.scale; g.shadowOffsetY = y * this.scale; }

  get back() { return W.night ? [29, 31, 38] : super.back; }
  wallPic() { return this.art.get('wall'); }
  drawGrid(cam) {
    const o = cam ?? NONE, cw = 128 * this.vw / 608, E = this.extra; this.put(this.pic('wall', this.vw, 456 + E, (g, w, h) => wall(g, 0, w, h)), 0, -E / 2, o);
    const G = this.cells, wide = 4 * G.dx, shift = this.scroll ? -wide * this.scroll.dir * ease(this.scroll.t / 20) : 0, hole = (g, w, h) => { const k = w / (128 * 832 / 608); g.save(); g.translate(w / 2, h / 2); g.scale(k, 1); cell(g, 0, 0); g.restore(); }; this.place = {};
    const cover = this.cellPic('cover', cw, 96, (g, w, h) => { g.save(); g.scale(1 / G.k, 1 / G.k); wall(g, 0, w * G.k, h * G.k); g.restore(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); hole(g, w, h); g.fill(); g.globalCompositeOperation = 'source-over'; g.beginPath(); hole(g, w, h); g.strokeStyle = ink('#b3b3b4', '#646978'); this.shadow(g, ink('#b3b3b4', '#646978'), .7); g.lineWidth = 1.6; g.stroke(); });
    for (let d = -1; d < 2; d++) for (let n = 0; n < 12; n++) {
      const x = G.x + G.dx * (n % 4) + wide * d + shift, y = G.y - G.dy * Math.floor(n / 4), i = (this.page + d) * 12 + n, m = [o.sx, 0, 0, o.sy, o.x + x * o.sx, o.y + y * o.sy]; if (this.page + d < 0 || this.page + d >= this.pages || Math.abs(m[4]) - G.dx / 2 * o.sx > 304 || Math.abs(m[5]) - G.dy / 2 * o.sy > 228) continue;
      if (!d) this.place[i] = m; const c = this.channels[i];
      if (c?.icon) { this.scissor(m, 125 * G.k, 93 * G.k); try { c.icon.seek(this.frame - c.t0); this.R.draw(c.icon, { x: m[4], y: m[5], sx: m[0] * G.k, sy: m[3] * G.k }); } catch (e) { c.icon = null; c.iconError = e.message; } this.R.clip(); } if (!c?.icon) this.put(this.snow((this.frame >> 2) + i * 5, cw), x, y, o);
      this.put(cover, x, y, o);
    }
    this.put(this.pic('shade', this.vw, 456 + E, (g, w, h) => { g.fillStyle = fade(g, 0, 0, w, 0, '#0000000b', [.07, '#0000000c'], [.3, '#00000005'], [.5, '#0000'], [.7, '#00000005'], [.93, '#0000000c'], '#0000000b'); g.fillRect(0, 0, w, h); }), 0, -E / 2, o);
    this.bottom(o, shift); this.arrows({ ...o, y: o.y + (G.arrow - 53) * o.sy }, this.page > 0, this.page < this.pages - 1); if (cam) return;
    for (const [i, t] of this.focus) {
      const m = this.place[i]; if (!m) continue; const a = i === this.hover ? Math.min(1, t / 5) : 1 - Math.min(1, t / 10);
      this.put(this.cellPic('focus', cw + 8, 104, (g, w, h) => { g.beginPath(); g.translate(4, 4); hole(g, w - 8, h - 8); g.strokeStyle = '#46c3eea0'; this.shadow(g, '#46c3eea8', 2.6); g.lineWidth = 4.5; g.stroke(); }), m[4], m[5], NONE, a);
    }
    if (this.hover >= 0 && this.place[this.hover] && !this.scroll) this.drawBalloon(this.hover);
  }
  // Television snow: fine noise in horizontal lines, lighter towards the bottom
  snow(step, cw) {
    const k = (step % 8 + 8) % 8; return this.cellPic('snow' + k, cw, 96, (g, w, h) => {
      const cols = Math.round(w), rows = 96, t = document.createElement('canvas'), q = t.getContext('2d'), I = q.createImageData(t.width = cols, t.height = rows); let band = 0;
      for (let y = 0; y < rows; y++) { band = band * .8 + (Math.random() - .5) * 5; const f = y / rows * 7, j = Math.min(6, f | 0), base = TONE[j] + (TONE[j + 1] - TONE[j]) * (f - j) + band * .5 + 4.6 * Math.sin((y / 4.8 + step * .37) * 2 * Math.PI); for (let x = 0; x < cols; x++) { const p = 4 * (y * cols + x), v = base + (Math.random() - .5) * 18; const n = W.night ? v * .3 - 14 : v; I.data[p] = I.data[p + 1] = n; I.data[p + 2] = W.night ? n + 7 : n; I.data[p + 3] = 255; } }
      q.putImageData(I, 0, 0); g.drawImage(t, 0, 0, w, h); g.save(); g.translate(w / 2, h / 2 + 8.5); g.scale(1.22, 1); text(g, 'Wii', 0, 0, 23.5, ink('#0000000a', '#ffffff0a'), { bold: 700 }); g.restore();
    });
  }
  // The wave belongs to the page and moves along with it, the buttons stay
  bottom(o, shift) {
    const E = this.extra, tile = 4 * this.cells.dx, tw = tile * this.vw / 608, r = this.vw / 832, wave = this.pic('wave', tw + 2, 456 + E, (g, w, h) => {
      g.translate(0, 16 + E); const c = w / 2, edge = () => { g.moveTo(-90, 331); g.lineTo(c - 291 * r, 331); g.bezierCurveTo(c - 220.6 * r, 331, c - 194.7 * r, 379.7, c - 116 * r, 379.7); g.lineTo(c + 116 * r, 379.7); g.bezierCurveTo(c + 194.7 * r, 379.7, c + 220.6 * r, 331, c + 291 * r, 331); g.lineTo(w + 90, 331); };
      g.save(); g.beginPath(); edge(); g.lineTo(w + 90, h + 9); g.lineTo(-90, h + 9); g.closePath(); g.fillStyle = ink('#ced0d8', '#1d1f26'); g.fill(); g.clip();
      g.beginPath(); edge(); g.lineTo(w + 90, 200); g.lineTo(-90, 200); g.closePath(); this.shadow(g, ink('#70727b', '#050608'), 45); g.fillStyle = ink('#70727b', '#050608'); g.fill(); this.shadow(g, '#0000', 0);
      g.fillStyle = fade(g, 0, 331, 0, 456, '#ffffff2b', [.23, '#ffffff33'], [.49, '#ffffff3d'], [.68, '#ffffff21'], [.84, '#ffffff0d'], '#ffffff00'); g.fillRect(0, 331, w, 125); g.restore(); g.beginPath(); edge(); g.strokeStyle = BLUE; g.lineWidth = 2.1; g.stroke();
    });
    for (const d of [-1, 0, 1]) this.put(wave, shift + tile * d, -E / 2, o);
    this.put(this.pic('buttons', this.vw, 456 + E, (g, w) => {
      g.translate(0, 14 + E);
      for (const s of [0, 1]) {
        const x = 76 * r, y = s ? 384.5 : 384, R = s ? 38.2 : 36.6, end = 53 + 76 * r; g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); }
        // Recess: a darker rim below, then the pill itself with a light edge
        g.beginPath(); g.roundRect(-90, 343, end + 90, 94, 47); g.fillStyle = dim('#c2c3ca'); g.fill(); g.beginPath(); g.roundRect(-90, 338, end + 84, 95, 47.5); g.fillStyle = fade(g, 0, 338, 0, 433, '#bcbdc1', [.13, '#c3c5c9'], [.25, '#cccdd1'], [.4, '#d4d5d9'], [.5, '#d7d8dc'], [.75, '#d3d4da'], '#d0d1d7'); g.fill();
        g.save(); g.clip(); g.strokeStyle = fade(g, 0, 338, 0, 433, '#c0c1c6', [.2, '#d9dade'], [.75, '#dbdce0'], '#cfd0d5'); this.shadow(g, ink('#d4d6dbb0', '#0008'), 1.6); g.lineWidth = 7; g.stroke(); this.shadow(g, '#0000', 0);
        g.beginPath(); g.roundRect(-90, 346.5, end + 75, 78, 39); g.strokeStyle = fade(g, 0, 344, 0, 390, '#b1b2b7', '#b1b2b700'); g.lineWidth = 4; g.stroke(); g.restore();
        g.beginPath(); g.arc(x + 4.5, y + 5, R, 0, 7); g.fillStyle = ink('#b2b4bb', '#14161b'); g.fill(); g.restore();
        const X = s ? w - x : x; g.beginPath(); g.arc(X, y, R, 0, 7); const f = g.createRadialGradient(X, y - 1.5, 0, X, y - 1.5, R * 1.04); f.addColorStop(0, ink('#d5d5d5', '#4a4e5b')); f.addColorStop(.55, ink('#d4d4d4', '#484c59')); f.addColorStop(.74, ink('#cbcbcb', '#424652')); f.addColorStop(.87, ink('#c2c2c2', '#3b3f4a')); f.addColorStop(1, ink('#bababb', '#353842')); g.fillStyle = f; g.fill();
        g.save(); g.clip(); g.fillStyle = fade(g, X - R, y - R, X, y, '#ffffff50', '#ffffff00'); g.fillRect(X - R, y - R, 2 * R, 2 * R); // gloss
        g.beginPath(); g.moveTo(X - 24, y + 14); g.bezierCurveTo(X - 40, y - 8, X - 26, y - 34, X + 3, y - 30); g.quadraticCurveTo(X + 15, y - 28, X + 15, y - 21); g.bezierCurveTo(X + 14, y - 4, X - 4, y + 15, X - 24, y + 14); g.closePath(); g.fillStyle = fade(g, 0, y - 32, 0, y, '#ffffff18', '#ffffff68'); g.fill(); g.restore();
        if (!s) text(g, 'Wii', X, y + 7.5, 22.5, ink('#a6a6a7', '#9aa0b0'), { bold: 700, gap: .4 }); else { g.fillStyle = ink('#9f9f9f', '#9aa0b0'); g.beginPath(); g.roundRect(X - 21.5, y - 13, 43, 27.4, 1.6); g.fill(); g.save(); g.clip(); g.fillStyle = '#ffffff1c'; g.beginPath(); g.moveTo(X - 24, y + 14); g.bezierCurveTo(X - 40, y - 8, X - 26, y - 34, X + 3, y - 30); g.lineTo(X + 15, y - 21); g.bezierCurveTo(X + 14, y - 4, X - 4, y + 15, X - 24, y + 14); g.fill(); g.beginPath(); g.moveTo(X - 23, y - 7.2); g.lineTo(X, y + 3.6); g.lineTo(X + 23, y - 7.2); g.lineJoin = 'miter'; g.strokeStyle = ink('#d9d9d9', '#3b3f4a'); g.lineWidth = 1.9; g.stroke(); g.restore(); }
        g.beginPath(); g.arc(X, y, R, 0, 7); g.strokeStyle = BLUE; g.lineWidth = 2; g.stroke();
      }
    }), 0, -E / 2, o);
    this.put(this.pic('card', 44, 52, g => { // the SD card button
      const card = (d, y) => { g.beginPath(); g.moveTo(6 + d, 4 + d + y); g.lineTo(31 - d * .4, 4 + d + y); g.lineTo(37 - d, 10 + d * .4 + y); g.lineTo(37 - d, 44 - d + y); g.lineTo(6 + d, 44 - d + y); g.closePath(); g.lineJoin = 'round'; };
      g.translate(1.5, 1.5); card(0, 0); g.fillStyle = g.strokeStyle = ink('#b4b6bd', '#14161b'); g.lineWidth = 1.5; g.fill(); g.stroke(); g.translate(-1.5, -1.5); card(0, 0); g.fillStyle = fade(g, 0, 4, 0, 44, '#d6d6d7', '#c4c4c5'); g.fill(); g.strokeStyle = ink('#8f8f90', '#7d8393'); g.lineWidth = 1.8; g.stroke();
      g.fillStyle = ink('#fbfbfb', '#9aa0b0'); g.fillRect(9, 11, 25, 24.5); g.fillStyle = ink('#9d9d9e', '#5f6574'); g.fillRect(9, 36, 25, 5); g.save(); g.translate(21.5, 27); g.transform(1.25, 0, -.2, 1, 0, 0); text(g, 'SD', 0, 0, 11, ink('#a9a9aa', '#3b3f4a'), { bold: 700 }); g.restore();
    }), ((53 + 119 * this.vw / 832) / this.vw - .5) * 608, 228 - 416.5 - E, o);
    const now = new Date(), T = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0'), dots = now.getSeconds() & 1;
    this.put(this.pic('clock' + T + dots, 124, 40, g => { g.fillStyle = ink('#9b9b9b', '#a4aabb'); [...T].forEach((c, i) => digit(g, c, [3.5, 29.5, 72, 98][i], 3)); if (dots) for (const y of [13.2, 27.2]) { g.beginPath(); g.arc(62, y, 2.8, 0, 7); g.fill(); } }), 0, -138 - E, o);
    const date = now.toLocaleDateString(W.menuText(this.lang)[2], { weekday: 'short', day: 'numeric', month: 'numeric' }).replace('.,', '').replace(',', '');
    this.put(this.pic('date' + date, 260, 40, g => text(g, date, 130, 29.5, 27.5, ink('#838383', '#a4aabb'), { gap: 1, thick: .5 })), 0, -192 - E, o);
  }
  arrows(o, left, right) {
    const c = this.pic('arrow', 34, 52, g => { g.beginPath(); g.moveTo(6, 5.5); g.quadraticCurveTo(14, 26, 6, 46.5); g.lineTo(27.5, 26); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#1b4e9f'; g.lineWidth = 2.6; g.stroke(); g.fillStyle = fade(g, 0, 6, 0, 46, '#8fe0fb', [.45, '#b4f4ff'], [.55, '#8deaff'], '#3fc6fb'); g.fill(); });
    const x = 304 - 42 * 608 / this.vw, sway = 1.5 - 1.5 * Math.cos(this.frame / 55 * 2 * Math.PI), a = o.alpha ?? 1;
    if (right) this.put(c, x - sway, 53, o, a, this.arw === 'ArwR' ? 1.15 : 1);
    if (left) this.put(this.pic('arrowL', 34, 52, g => { g.translate(34, 0); g.scale(-1, 1); g.drawImage(c, 0, 0, 34, 52); }), sway - x, 53, o, a, this.arw === 'ArwL' ? 1.15 : 1);
  }
  drawBalloon(i) {
    const c = this.channels[i], t = Math.min(1, ((this.focus.get(i) ?? 0) - 18) / 6); if (!c || t <= 0) return; const name = W.title(c, this.lang), m = this.place[i]; this.ruler ??= document.createElement('canvas').getContext('2d'); this.ruler.font = `400 25px ${FONT}`;
    const w = Math.min(560, this.ruler.measureText(name).width + .3 * name.length + 33), lim = 296 - w * 304 / this.vw;
    this.put(this.pic('name' + name, w + 16, 56, g => { g.beginPath(); g.roundRect(8, 8, w, 40, 20); g.save(); this.shadow(g, '#0008', 5, 1, 2); g.fillStyle = ink('#fff', '#3a3e4a'); g.fill(); g.restore(); g.strokeStyle = ink('#c9cacc', '#646978'); g.lineWidth = 1; g.stroke(); text(g, name, 8 + w / 2, 37, 25, ink('#5a5a5a', '#e8eaf0'), { gap: .3, max: w - 26, thick: .5 }); }), Math.max(-lim, Math.min(lim, m[4])), m[5] - 66, NONE, t);
  }
  drawBanner(alpha) {
    const c = this.current; if (this.cb) try { this.cb.seek(this.bt); this.R.draw(this.cb, { alpha }); } catch (e) { c.bannerError = e.message; this.cb = null; }
    this.put(this.pic('frame', this.vw, 456 + this.extra, (g, w, h) => {
      const box = () => tube(g, 17.5, 12.5, w - 35, 432, 50, 12, 8), split = y => { g.moveTo(0, y + 1.6); g.quadraticCurveTo(w / 2, y - 1.6, w, y + 1.6); }; g.fillStyle = '#000'; g.beginPath(); g.rect(0, 0, w, h); box(); g.fill('evenodd');
      g.save(); g.beginPath(); box(); g.clip(); g.beginPath(); split(340); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.save(); g.clip(); g.fillStyle = fade(g, 0, 0, w, 0, '#cdcdc3', [.12, '#d5d5cd'], [.5, '#e6e6e3'], [.88, '#d5d5cd'], '#cdcdc3'); g.fillRect(0, 338, w, h);
      g.fillStyle = ink('#ffffff8c', '#ffffff0a'); for (let y = 342.6; y < h; y += 4) g.fillRect(0, y, w, 1.2); g.fillStyle = fade(g, 0, 345, 0, 448, '#3a382000', '#3a38201c'); g.fillRect(0, 338, w, h); g.restore(); g.beginPath(); split(340); g.strokeStyle = '#111'; g.lineWidth = 1; g.stroke(); g.restore();
    }), 0, -this.extra / 2, NONE, alpha);
    const [bx, bw] = this.buttons, k = 608 / this.vw;
    ['a', 'b'].forEach((n, i) => this.put(this.pic('btn' + n, 2 * bw / k + 8, 74, (g, w, h) => {
      const pill = d => { g.beginPath(); g.roundRect(5 + d, 5 + d, w - 10 - 2 * d, h - 10 - 2 * d, 32 - d); }; pill(0); g.fillStyle = ink('#e2e7ef', '#343946'); g.fill(); g.save(); g.clip();
      g.beginPath(); g.rect(-40, -40, w + 80, h + 80); g.roundRect(5, 5, w - 10, h - 10, 32); this.shadow(g, ink('#8fa2be', '#0d1017'), 19, -3, -4); g.fillStyle = ink('#8fa2be', '#0d1017'); g.fill('evenodd'); this.shadow(g, '#0000', 0); // darker towards the lower edge
      g.beginPath(); g.moveTo(14, 45); g.bezierCurveTo(5, 28, 15, 8.5, 38, 8.5); g.lineTo(w - 34, 8.5); g.bezierCurveTo(w - 15, 8.5, w - 14, 29, w - 32, 29); g.lineTo(40, 29); g.bezierCurveTo(24, 29, 20, 36, 14, 45); g.closePath(); g.fillStyle = ink('#fffffff8', '#ffffff1c'); g.fill(); g.restore();
      pill(0); g.strokeStyle = '#4fbce6'; g.lineWidth = 2; g.stroke(); text(g, W.menuText(this.lang)[i], w / 2, 45.8, 26.6, ink(i ? '#333' : '#484848', '#eef0f5'), { max: w - 40, gap: .25, thick: .5 });
    }), (i ? 1 : -1) * bx, -160, NONE, alpha, 1 + .1 * ease(this.bf[n]))); if (this.channels.length > 1) this.arrows({ ...NONE, alpha }, true, true);
  }
}
W.DrawnMenu = DrawnMenu;
})();
