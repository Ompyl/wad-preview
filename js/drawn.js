// The same menu, drawn from scratch. Used wherever the console's own menu files are not available, e.g. on the website.
(() => {
const W = globalThis.W, FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif', BLUE = '#3cbdec';
const NONE = { x: 0, y: 0, sx: 1, sy: 1 }, ease = t => t * t * (3 - 2 * t);
// Rounded box with bulging sides, like a tube television. bx, by: how far the sides and the top lean outwards
const tube = (g, x, y, w, h, r, bx, by) => {
  const X = x + w, Y = y + h; g.moveTo(x + r, y); g.quadraticCurveTo(x + w / 2, y - by, X - r, y); g.quadraticCurveTo(X, y, X, y + r); g.quadraticCurveTo(X + bx, y + h / 2, X, Y - r);
  g.quadraticCurveTo(X, Y, X - r, Y); g.quadraticCurveTo(x + w / 2, Y + by, x + r, Y); g.quadraticCurveTo(x, Y, x, Y - r); g.quadraticCurveTo(x - bx, y + h / 2, x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
};
const shape = (g, draw) => { g.beginPath(); draw(); g.closePath(); };
const fade = (g, x0, y0, x1, y1, ...stops) => { const f = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => Array.isArray(c) ? f.addColorStop(c[0], c[1]) : f.addColorStop(i / (stops.length - 1), c)); return f; };
const wall = (g, y, w, h) => { g.fillStyle = '#efefef'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4f4'; for (let q = y; q < h; q += 4) g.fillRect(0, q, w, 1.3); };
const text = (g, s, x, y, px, color, { bold = 400, gap = 0, max } = {}) => { g.font = `${bold} ${px}px ${FONT}`; g.letterSpacing = gap * g.getTransform().a + 'px'; g.textAlign = 'center'; g.fillStyle = color; g.fillText(s, x, y, max); };
// Seven segments, each a bar with pointed ends: x, y of the first tip, direction, length
const SEG = { 0: 'abcdef', 1: 'xy', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const BAR = { a: [2.6, 2.6, 1], g: [2.6, 17, 1], d: [2.6, 31.4, 1], f: [2.6, 2.6, 0], b: [20.2, 2.6, 0], e: [2.6, 17, 0], c: [20.2, 17, 0], x: [11.6, .4, 0], y: [11.6, 17.2, 0] };
const digit = (g, c, x0, y0) => { for (const s of SEG[c]) { const [x, y, flat] = BAR[s], n = flat ? 17.6 : 'xy'.includes(s) ? 16.6 : 14.4, e = .5, t = 2.3; g.save(); g.translate(x0 + x, y0 + y); if (flat) g.rotate(-Math.PI / 2), g.scale(-1, 1), g.rotate(0); shape(g, () => { for (const [px, py] of [[0, e], [t, e + t], [t, n - e - t], [0, n - e], [-t, n - e - t], [-t, e + t]]) g.lineTo(flat ? -px : px, py); }); g.fill(); g.restore(); } };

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

  drawGrid(cam) {
    const o = cam ?? NONE, cw = 128 * this.vw / 608, E = this.extra; this.put(this.pic('wall', this.vw, 456 + E, (g, w, h) => wall(g, 0, w, h)), 0, -E / 2, o);
    const G = this.cells, wide = 4 * G.dx, shift = this.scroll ? -wide * this.scroll.dir * ease(this.scroll.t / 20) : 0, hole = (g, w, h) => tube(g, 6.3, 5.4, w - 12.6, h - 11, 12.5, 3.6, 3); this.place = {};
    const cover = this.cellPic('cover', cw, 96, (g, w, h) => { g.save(); g.scale(1 / G.k, 1 / G.k); wall(g, 0, w * G.k, h * G.k); g.restore(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); hole(g, w, h); g.fill(); g.globalCompositeOperation = 'source-over'; g.beginPath(); hole(g, w, h); g.strokeStyle = '#b5b5b6'; g.lineWidth = 1.9; g.stroke(); });
    for (let d = -1; d < 2; d++) for (let n = 0; n < 12; n++) {
      const x = G.x + G.dx * (n % 4) + wide * d + shift, y = G.y - G.dy * Math.floor(n / 4), i = (this.page + d) * 12 + n, m = [o.sx, 0, 0, o.sy, o.x + x * o.sx, o.y + y * o.sy]; if (this.page + d < 0 || this.page + d >= this.pages || Math.abs(m[4]) - G.dx / 2 * o.sx > 304 || Math.abs(m[5]) - G.dy / 2 * o.sy > 228) continue;
      if (!d) this.place[i] = m; const c = this.channels[i];
      if (c?.icon) { this.scissor(m, 125 * G.k, 93 * G.k); try { c.icon.seek(this.frame - c.t0); this.R.draw(c.icon, { x: m[4], y: m[5], sx: m[0] * G.k, sy: m[3] * G.k }); } catch (e) { c.icon = null; c.iconError = e.message; } this.R.clip(); } if (!c?.icon) this.put(this.snow((this.frame >> 2) + i * 5, cw), x, y, o);
      this.put(cover, x, y, o);
    }
    this.put(this.pic('shade', this.vw, 456, (g, w, h) => { g.fillStyle = fade(g, 0, 0, w, 0, '#0000000d', '#0000', '#0000000d'); g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; g.fillStyle = fade(g, 0, 0, 0, h, '#000', [.35, '#000'], [.72, '#0000'], '#0000'); g.fillRect(0, 0, w, h); }), 0, 0, o);
    this.bottom(o, shift); this.arrows({ ...o, y: o.y + (G.arrow - 53) * o.sy }, this.page > 0, this.page < this.pages - 1); if (cam) return;
    for (const [i, t] of this.focus) {
      const m = this.place[i]; if (!m) continue; const a = i === this.hover ? Math.min(1, t / 5) : 1 - Math.min(1, t / 10);
      this.put(this.cellPic('focus', cw + 8, 104, (g, w, h) => { g.translate(4, 4); g.beginPath(); tube(g, 6.9, 6, w - 21.8, h - 20.2, 12.5, 3.6, 3); g.strokeStyle = '#4cc4ecb8'; this.shadow(g, '#4cc4ec90', 2); g.lineWidth = 5.6; g.stroke(); }), m[4], m[5], NONE, a);
    }
    if (this.hover >= 0 && this.place[this.hover] && !this.scroll) this.drawBalloon(this.hover);
  }
  // Television snow: fine noise in horizontal lines, lighter towards the bottom
  snow(step, cw) {
    const k = (step % 8 + 8) % 8; return this.cellPic('snow' + k, cw, 96, (g, w, h) => {
      const cols = Math.round(w), rows = 96, t = document.createElement('canvas'), q = t.getContext('2d'), I = q.createImageData(t.width = cols, t.height = rows); let band = 0;
      for (let y = 0; y < rows; y++) { band = band * .8 + (Math.random() - .5) * 5; const base = 202 + 19 * y / rows + (y < 9 ? 12 : 0) + band + (y & 1 ? 3 : -3); for (let x = 0; x < cols; x++) { const p = 4 * (y * cols + x), v = base + (Math.random() - .5) * 15; I.data[p] = I.data[p + 1] = I.data[p + 2] = v; I.data[p + 3] = 255; } }
      q.putImageData(I, 0, 0); g.drawImage(t, 0, 0, w, h); g.save(); g.translate(w / 2, h / 2 + 8.5); g.scale(1.22, 1); text(g, 'Wii', 0, 0, 23.5, '#0000000f', { bold: 700 }); g.restore();
    });
  }
  // The wave belongs to the page and moves along with it, the buttons stay
  bottom(o, shift) {
    const E = this.extra, tile = 4 * this.cells.dx, tw = tile * this.vw / 608, r = this.vw / 832, wave = this.pic('wave', tw + 2, 456 + E, (g, w, h) => {
      g.translate(0, 16 + E); const c = w / 2, edge = () => { g.moveTo(-90, 331); g.lineTo(c - 288 * r, 331); g.bezierCurveTo(c - 216 * r, 331, c - 211 * r, 380, c - 121 * r, 380); g.lineTo(c + 121 * r, 380); g.bezierCurveTo(c + 211 * r, 380, c + 216 * r, 331, c + 288 * r, 331); g.lineTo(w + 90, 331); };
      g.save(); g.beginPath(); edge(); g.lineTo(w + 90, h + 9); g.lineTo(-90, h + 9); g.closePath(); g.fillStyle = '#ced0d8'; g.fill(); g.clip();
      g.beginPath(); edge(); g.lineTo(w + 90, 200); g.lineTo(-90, 200); g.closePath(); this.shadow(g, '#74767f', 34); g.fillStyle = '#74767f'; g.fill(); g.restore(); g.beginPath(); edge(); g.strokeStyle = BLUE; g.lineWidth = 2.1; g.stroke();
    });
    for (const d of [-1, 0, 1]) this.put(wave, shift + tile * d, -E / 2, o);
    this.put(this.pic('buttons', this.vw, 456 + E, (g, w) => {
      g.translate(0, 14 + E);
      for (const s of [0, 1]) {
        const x = 76 * r, y = s ? 384.5 : 384, R = s ? 38.2 : 36.6, end = 53 + 76 * r; g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); }
        // Recess: a darker rim below, then the pill itself with a light edge
        g.beginPath(); g.roundRect(-90, 343, end + 90, 94, 47); g.fillStyle = '#bbbdc7'; g.fill(); g.beginPath(); g.roundRect(-90, 338, end + 84, 95, 47.5); g.fillStyle = fade(g, 0, 338, 0, 433, '#aeb0b7', '#c3c5cc', '#cdcfd7', '#cdcfd7'); g.fill();
        g.save(); g.clip(); g.strokeStyle = '#c3c4c890'; g.lineWidth = 12; g.stroke(); g.strokeStyle = '#d9dade'; g.lineWidth = 2; g.stroke(); g.restore();
        g.beginPath(); g.arc(x + 4.5, y + 5, R, 0, 7); g.fillStyle = '#b2b4bb'; g.fill(); g.restore();
        const X = s ? w - x : x; g.beginPath(); g.arc(X, y, R, 0, 7); const f = g.createRadialGradient(X - 5, y - 4, R * .35, X - 4, y - 5, R * 1.12); f.addColorStop(0, '#dadada'); f.addColorStop(.62, '#d5d5d5'); f.addColorStop(1, '#b4b4b5'); g.fillStyle = f; g.fill();
        g.save(); g.clip(); g.fillStyle = fade(g, X - R, y - R, X, y, '#ffffffc0', '#ffffff00'); g.fillRect(X - R, y - R, 2 * R, 2 * R); // gloss
        g.beginPath(); g.moveTo(X - 24, y + 14); g.bezierCurveTo(X - 40, y - 8, X - 26, y - 34, X + 3, y - 30); g.quadraticCurveTo(X + 15, y - 28, X + 15, y - 21); g.bezierCurveTo(X + 14, y - 4, X - 4, y + 15, X - 24, y + 14); g.closePath(); g.fillStyle = '#ffffff62'; g.fill(); g.restore();
        if (!s) text(g, 'Wii', X, y + 7.5, 22.5, '#a6a6a7', { bold: 700, gap: .6 }); else { g.fillStyle = '#a2a2a3'; g.beginPath(); g.roundRect(X - 21.5, y - 13.5, 43, 28, 2.5); g.fill(); g.beginPath(); g.moveTo(X - 21, y - 10.5); g.lineTo(X - 2, y + 2.5); g.quadraticCurveTo(X, y + 3.8, X + 2, y + 2.5); g.lineTo(X + 21, y - 10.5); g.strokeStyle = '#d6d6d7'; g.lineWidth = 2.4; g.stroke(); }
        g.beginPath(); g.arc(X, y, R, 0, 7); g.strokeStyle = BLUE; g.lineWidth = 2; g.stroke();
      }
    }), 0, -E / 2, o);
    const now = new Date(), T = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0'), dots = now.getSeconds() & 1;
    this.put(this.pic('clock' + T + dots, 124, 40, g => { g.fillStyle = '#9b9b9b'; [...T].forEach((c, i) => digit(g, c, [3.5, 29.5, 72, 98][i], 3)); if (dots) for (const y of [13.2, 27.2]) { g.beginPath(); g.arc(62, y, 2.8, 0, 7); g.fill(); } }), 0, -138 - E, o);
    const date = now.toLocaleDateString(W.menuText(this.lang)[2], { weekday: 'short', day: 'numeric', month: 'numeric' }).replace('.,', '').replace(',', '');
    this.put(this.pic('date' + date, 260, 40, g => text(g, date, 130, 29.5, 27.5, '#838383', { gap: 1.1 })), 0, -192 - E, o);
  }
  arrows(o, left, right) {
    const c = this.pic('arrow', 34, 52, g => { g.beginPath(); g.moveTo(6, 5.5); g.quadraticCurveTo(12.5, 26, 6, 46.5); g.lineTo(27.5, 26); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#2a6cb4'; g.lineWidth = 2.6; g.stroke(); g.fillStyle = fade(g, 0, 6, 0, 46, '#d6f7ff', '#8fe6ff', '#6fd4f7'); g.fill(); });
    const x = 304 - 42 * 608 / this.vw, sway = 1.5 - 1.5 * Math.cos(this.frame / 55 * 2 * Math.PI), a = o.alpha ?? 1;
    if (right) this.put(c, x - sway, 53, o, a, this.arw === 'ArwR' ? 1.15 : 1);
    if (left) this.put(this.pic('arrowL', 34, 52, g => { g.translate(34, 0); g.scale(-1, 1); g.drawImage(c, 0, 0, 34, 52); }), sway - x, 53, o, a, this.arw === 'ArwL' ? 1.15 : 1);
  }
  drawBalloon(i) {
    const c = this.channels[i], t = Math.min(1, ((this.focus.get(i) ?? 0) - 18) / 6); if (!c || t <= 0) return; const name = W.title(c, this.lang), m = this.place[i]; this.ruler ??= document.createElement('canvas').getContext('2d'); this.ruler.font = `400 25px ${FONT}`;
    const w = Math.min(560, this.ruler.measureText(name).width + .3 * name.length + 33), lim = 296 - w * 304 / this.vw;
    this.put(this.pic('name' + name, w + 16, 56, g => { g.beginPath(); g.roundRect(8, 8, w, 40, 20); g.save(); this.shadow(g, '#0008', 5, 1, 2); g.fillStyle = '#fff'; g.fill(); g.restore(); g.strokeStyle = '#c9cacc'; g.lineWidth = 1; g.stroke(); text(g, name, 8 + w / 2, 37, 25, '#5a5a5a', { gap: .3, max: w - 26 }); }), Math.max(-lim, Math.min(lim, m[4])), m[5] - 66, NONE, t);
  }
  drawBanner(alpha) {
    const c = this.current; if (this.cb) try { this.cb.seek(this.bt); this.R.draw(this.cb, { alpha }); } catch (e) { c.bannerError = e.message; this.cb = null; }
    this.put(this.pic('frame', this.vw, 456 + this.extra, (g, w, h) => {
      const box = () => tube(g, 17.5, 12.5, w - 35, 432, 50, 12, 8), split = y => { g.moveTo(0, y + 1.6); g.quadraticCurveTo(w / 2, y - 1.6, w, y + 1.6); }; g.fillStyle = '#000'; g.beginPath(); g.rect(0, 0, w, h); box(); g.fill('evenodd');
      g.save(); g.beginPath(); box(); g.clip(); g.beginPath(); split(340); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.save(); g.clip(); g.fillStyle = fade(g, 0, 0, w, 0, '#cdcdc3', [.12, '#d5d5cd'], [.5, '#e6e6e3'], [.88, '#d5d5cd'], '#cdcdc3'); g.fillRect(0, 338, w, h);
      g.fillStyle = '#ffffff8c'; for (let y = 342.6; y < h; y += 4) g.fillRect(0, y, w, 1.2); g.fillStyle = fade(g, 0, 345, 0, 448, '#3a382000', '#3a38201c'); g.fillRect(0, 338, w, h); g.restore(); g.beginPath(); split(340); g.strokeStyle = '#111'; g.lineWidth = 1; g.stroke(); g.restore();
    }), 0, -this.extra / 2, NONE, alpha);
    const [bx, bw] = this.buttons, k = 608 / this.vw;
    ['a', 'b'].forEach((n, i) => this.put(this.pic('btn' + n, 2 * bw / k + 8, 74, (g, w, h) => {
      const pill = d => { g.beginPath(); g.roundRect(5 + d, 5 + d, w - 10 - 2 * d, h - 10 - 2 * d, 32 - d); }; pill(0); g.fillStyle = '#e2e7ef'; g.fill(); g.save(); g.clip();
      g.beginPath(); g.rect(-40, -40, w + 80, h + 80); g.roundRect(5, 5, w - 10, h - 10, 32); this.shadow(g, '#8397b6', 11, -2, -2.5); g.fillStyle = '#8397b6'; g.fill('evenodd'); this.shadow(g, '#0000', 0); // darker towards the lower edge
      g.beginPath(); g.moveTo(14, 45); g.bezierCurveTo(5, 28, 15, 8.5, 38, 8.5); g.lineTo(w - 34, 8.5); g.bezierCurveTo(w - 15, 8.5, w - 14, 29, w - 32, 29); g.lineTo(40, 29); g.bezierCurveTo(24, 29, 20, 36, 14, 45); g.closePath(); g.fillStyle = fade(g, 0, 8, 0, 30, '#ffffff', '#ffffffd8'); g.fill(); g.restore();
      pill(0); g.strokeStyle = '#4fbce6'; g.lineWidth = 2; g.stroke(); text(g, W.menuText(this.lang)[i], w / 2, 46.5, 27, i ? '#333' : '#484848', { max: w - 40, gap: .3 });
    }), (i ? 1 : -1) * bx, -160, NONE, alpha, 1 + .1 * ease(this.bf[n]))); if (this.channels.length > 1) this.arrows({ ...NONE, alpha }, true, true);
  }
}
W.DrawnMenu = DrawnMenu;
})();
