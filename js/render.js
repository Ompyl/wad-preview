// WebGL2 renderer for nw4r layouts: pane tree, animations, windows, text and an integer TEV emulation.
(() => {
const W = globalThis.W ??= {};
const F = 'precision highp float; precision highp int;';
const VS = `#version 300 es
${F} layout(location=0) in vec2 p; layout(location=1) in vec4 c; layout(location=2) in vec2 t0; layout(location=3) in vec2 t1; layout(location=4) in vec2 t2; layout(location=5) in vec2 t3; layout(location=6) in vec2 t4; layout(location=7) in vec2 t5; layout(location=8) in vec2 t6; layout(location=9) in vec2 t7;
uniform vec4 proj; out vec4 ras; out vec2 uv[8];
void main(){ uv[0]=t0;uv[1]=t1;uv[2]=t2;uv[3]=t3;uv[4]=t4;uv[5]=t5;uv[6]=t6;uv[7]=t7; ras=c; gl_Position=vec4(p*proj.xy+proj.zw,0.,1.); }`;
const STRIDE = 22; // floats per vertex: position 2, colour 4, 8 texture coordinates

// ---------- TEV to GLSL ----------
const CIN = ['r0.rgb', 'r0.aaa', 'r1.rgb', 'r1.aaa', 'r2.rgb', 'r2.aaa', 'r3.rgb', 'r3.aaa', 'tx.rgb', 'tx.aaa', 'rs.rgb', 'rs.aaa', 'ivec3(255)', 'ivec3(128)', 'kc', 'ivec3(0)'];
const AIN = ['r0.a', 'r1.a', 'r2.a', 'r3.a', 'tx.a', 'rs.a', 'ka', '0'], FRAC = [255, 223, 191, 159, 128, 96, 64, 32];
const kc = s => s < 8 ? `ivec3(${FRAC[s]})` : s >= 12 && s < 16 ? `K[${s - 12}].rgb` : s >= 16 ? `ivec3(K[${s & 3}].${'rgba'[s - 16 >> 2]})` : 'ivec3(255)';
const ka = s => s < 8 ? `${FRAC[s]}` : s >= 16 ? `K[${s & 3}].${'rgba'[s - 16 >> 2]}` : '255';
const sw = s => s.map(i => 'rgba'[i]).join('');
function combine(m, T, abc, d) {
  if (m.op >= 8) {
    const eq = m.op & 1 ? '==' : '>', k = m.op - 8 >> 1, w = ['ca.r', 'ca.r+ca.g*256', 'ca.r+ca.g*256+ca.b*65536'][k];
    if (k < 3) return `((${w})${eq}(${w.replaceAll('ca', 'cb')})?${abc[2]}:${T}(0))+${d}`;
    return T === 'int' ? `((${abc[0]}${eq}${abc[1]})?${abc[2]}:0)+${d}` : `ivec3(ca.r${eq}cb.r?${abc[2]}.r:0,ca.g${eq}cb.g?${abc[2]}.g:0,ca.b${eq}cb.b?${abc[2]}.b:0)+${d}`;
  }
  const shl = m.scale === 1 ? 1 : m.scale === 2 ? 2 : 0, bias = [0, 128, -128, 0][m.bias], neg = m.op === 1;
  const l = `((((${abc[0]}<<8)+(${abc[1]}-${abc[0]})*(${abc[2]}+(${abc[2]}>>7)))<<${shl})+${neg ? 127 : 128})>>8`;
  return `((((${d}+${bias})<<${shl})${neg ? '-' : '+'}(${l}))${m.scale === 3 ? '>>1' : ''})`;
}
const st = (a, b, c, d) => ({ a, b, c, d, op: 0, bias: 0, scale: 0, clamp: 1, out: 0, konst: 0 });
const NOIND = { stage: 0, bias: 0, mtx: 0, wrapS: 0, wrapT: 0, fmt: 0, addPrev: 0, alpha: 0 };
// What nw4r sets up for a material without its own TEV stages
function defaultTev(n) {
  const S = (coord, map, chan, col, alp) => ({ coord, map, chan, rasSwap: 0, texSwap: 0, col, alp, ind: NOIND }), ras = S(255, 255, 4, st(15, 0, 10, 15), st(7, 0, 5, 7));
  if (!n) return [S(255, 255, 4, st(15, 4, 10, 15), st(7, 2, 5, 7))];
  if (n === 1) return [S(0, 0, 255, st(2, 4, 8, 15), st(1, 2, 4, 7)), ras];
  const out = [], sel = [31, 27, 23, 19, 30, 26, 22, 18];
  for (let i = 0; i < n; i++) out.push(S(i, i, 255, { ...st(15, 8, 14, i ? 0 : 15), konst: sel[i] }, { ...st(7, 4, 6, i ? 0 : 7), konst: sel[i] }));
  out.push(S(255, 255, 255, st(2, 4, 0, 15), st(1, 2, 0, 7)), ras); return out;
}
const CMP = ['false', 'A<R', 'A==R', 'A<=R', 'A>R', 'A!=R', 'A>=R', 'true'];
function fragment(stages, swap, at, ind, nTex) {
  let s = `#version 300 es\n${F}\nin vec4 ras; in vec2 uv[8]; out vec4 o; uniform ivec4 R[3]; uniform ivec4 K[4]; uniform sampler2D S[8]; uniform vec2 Z[8]; uniform vec3 M[6];\nvoid main(){ ivec4 r0=ivec4(0),r1=R[0],r2=R[1],r3=R[2],tx,rs,A4=ivec4(round(ras*255.)); ivec3 kc,ca,cb,cc; int ka,aa,ab,ac; vec2 tc=vec2(0.),of; vec3 iv;\n`;
  // GLSL ES 3.00 wants constant sampler indices; they are, because every stage is unrolled
  const sample = (i, c) => i < nTex ? `ivec4(round(texture(S[${i}],${c})*255.))` : 'ivec4(255)';
  for (const t of stages) {
    const map = t.map & 255, hasTex = t.map < 256 && map < 8 && t.coord < 8;
    if (hasTex) {
      let c = `uv[${t.coord}]`; const I = t.ind, g = ind[I.stage];
      if (I.mtx && I.mtx < 4 && g) {
        const bits = [8, 5, 4, 3][I.fmt], bias = I.fmt ? 1 : -128;
        s += `iv=vec3((${sample(g.map, `uv[${g.coord}]/vec2(${2 ** g.sS}.,${2 ** g.sT}.)`)}.abg)&${(1 << bits) - 1})+vec3(${[1, 2, 4].map(b => I.bias & b ? bias + '.' : '0.').join(',')}); of=vec2(dot(M[${2 * I.mtx - 2}],iv),dot(M[${2 * I.mtx - 1}],iv));\n`;
        const wr = (w, k) => w === 0 ? `(${c}*Z[${map}]).${k}` : w === 6 ? '0.' : `mod((${c}*Z[${map}]).${k},${512 >> w}.)`;
        s += `tc=vec2(${wr(I.wrapS, 'x')},${wr(I.wrapT, 'y')})+of${I.addPrev ? '+tc' : ''};\n`; c = `tc/Z[${map}]`;
      }
      s += `tx=${sample(map, c)}.${sw(swap[t.texSwap])};\n`;
    } else s += 'tx=ivec4(255);\n';
    s += `rs=${t.chan === 6 ? 'ivec4(0)' : t.chan === 255 ? 'ivec4(0)' : 'A4'}.${sw(swap[t.rasSwap])}; kc=${kc(t.col.konst)}; ka=${ka(t.alp.konst)};\n`;
    const c = t.col, a = t.alp;
    s += `ca=${CIN[c.a]}&255; cb=${CIN[c.b]}&255; cc=${CIN[c.c]}&255; aa=${AIN[a.a & 7]}&255; ab=${AIN[a.b & 7]}&255; ac=${AIN[a.c & 7]}&255;\n`;
    s += `{ ivec3 x=${combine(c, 'ivec3', ['ca', 'cb', 'cc'], CIN[c.d])}; int y=${combine(a, 'int', ['aa', 'ab', 'ac'], AIN[a.d & 7])}; r${c.out}.rgb=clamp(x,${c.clamp ? '0,255' : '-1024,1023'}); r${a.out}.a=clamp(y,${a.clamp ? '0,255' : '-1024,1023'}); }\n`;
  }
  const last = stages.at(-1); s += `ivec4 f=ivec4(r${last.col.out}.rgb,r${last.alp.out}.a)&255;\n`;
  if (at && !(at.c0 === 7 && at.c1 === 7)) { const q = (c, r) => CMP[c & 7].replace('A', 'f.a').replace('R', String(r)); s += `if(!((${q(at.c0, at.r0)})${['&&', '||', '!=', '=='][at.op & 3]}(${q(at.c1, at.r1)}))) discard;\n`; }
  return s + 'o=vec4(f)/255.; }';
}

// ---------- layout instance ----------
const clone = o => ({ ...o });
class Scene {
  // files: Map from W.u8; kind: 'icon' or 'banner' (or the exact layout name); fonts: name -> W.font
  constructor(files, kind, fonts = {}) {
    const find = (dir, name) => files.get(`/arc/${dir}/${name}`.toLowerCase()) ?? [...files].find(([k]) => k.endsWith('/' + name.toLowerCase()))?.[1];
    this.find = find; this.problems = []; this.name = kind;
    const lyt = find('blyt', kind + '.brlyt'); if (!lyt) throw new Error(W.t`${kind}.brlyt is missing`);
    this.layout = W.brlyt(lyt); this.tex = new Map(); this.w = this.layout.w; this.h = this.layout.h;
    const load = n => { if (this.tex.has(n)) return this.tex.get(n); let t = null; try { const d = find('timg', n); if (!d) throw new Error(W.t`missing`); t = W.tpl(d); } catch (e) { this.problems.push(`${n}: ${e.message}`); } this.tex.set(n, t); return t; };
    this.load = load; this.layout.textures.forEach(load);
    this.fonts = this.layout.fonts.map(n => { try { const d = find('font', n); return d ? W.font(d) : fonts[n.toLowerCase()] ?? W.fallbackFont?.() ?? null; } catch (e) { this.problems.push(`${n}: ${e.message}`); return null; } });
    this.panes = new Map(this.layout.panes.map(p => [p.name, p])); this.mats = new Map(this.layout.materials.map(m => [m.name, m])); this.hidden = new Set(); this.override = new Map(); this.texts = new Map(); this.active = null;
    const an = n => { const d = find('anim', n + '.brlan'); if (!d) return null; const a = W.brlan(d); a.textures.forEach(load); return a; };
    this.anim = an; this.start = an(kind + '_start'); this.loop = an(kind + '_loop') ?? (this.start ? null : an(kind));
    this.languages = this.layout.groups.map(g => g.name).filter(n => /^(JPN|ENG|GER|FRA|SPA|ITA|NED|CHN|KOR)$/.test(n)); this.state = new Map(); this.reset();
  }
  setLanguage(lang) {
    // The menu shows only the group named after the console language
    this.hidden.clear(); this.lang = lang; const groups = this.layout.groups.filter(g => this.languages.includes(g.name));
    for (const g of groups) if (g.name !== lang) g.panes.forEach(p => this.hidden.add(p));
    for (const g of groups) if (g.name === lang) g.panes.forEach(p => this.hidden.delete(p));
  }
  reset() {
    for (const p of this.layout.panes) p.cur = { t: [...p.t], r: [...p.r], s: [...p.s], size: [...p.size], alpha: p.alpha, vis: p.flag & 1, vc: p.vc?.map(c => [...c]) };
    for (const m of this.layout.materials) m.cur = { colors: m.colors.map(c => [...c]), konst: m.konst.map(c => [...c]), matColor: [...m.matColor], srt: m.srt.map(s => [...s]), indSrt: m.indSrt.map(s => [...s]), maps: m.maps.map(t => this.layout.textures[t.tex]) };
  }
  apply(A, f) {
    if (!A) return;
    for (const it of A.items) {
      const o = it.isMat ? this.mats.get(it.name) : this.panes.get(it.name); if (!o) continue; const c = o.cur;
      for (const tr of it.tracks) {
        const v = W.curve(tr, f), t = tr.target;
        if (!it.isMat) {
          if (tr.tag === 'RLPA') { if (t < 3) c.t[t] = v; else if (t < 6) c.r[t - 3] = v; else if (t < 8) c.s[t - 6] = v; else c.size[t - 8] = v; }
          else if (tr.tag === 'RLVI') c.vis = v; else if (tr.tag === 'RLVC') { if (t === 16) c.alpha = v; else if (c.vc) { if (c.vc.length === 2) { if (t < 4) c.vc[0][t] = v; else if (t >= 8 && t < 12) c.vc[1][t - 8] = v; } else c.vc[t >> 2][t & 3] = v; } }
        } else if (tr.tag === 'RLMC') { if (t < 4) c.matColor[t] = v; else if (t < 16) c.colors[t - 4 >> 2][t & 3] = v; else c.konst[t - 16 >> 2][t & 3] = v; }
        else if (tr.tag === 'RLTS') { if (c.srt[tr.index]) c.srt[tr.index][t] = v; }
        else if (tr.tag === 'RLIM') { if (c.indSrt[tr.index]) c.indSrt[tr.index][t] = v; }
        else if (tr.tag === 'RLTP' && c.maps[tr.index] !== undefined) c.maps[tr.index] = A.textures[v] ?? c.maps[tr.index];
      }
    }
  }
  // Time in frames since the banner was opened
  seek(f) {
    this.reset(); const s = this.start?.frames ?? 0;
    if (this.start) this.apply(this.start, Math.min(f, Math.max(0, s - 1)));
    if (this.loop && f >= s) this.apply(this.loop, (f - s) % Math.max(1, this.loop.frames));
  }
}
W.Scene = Scene;

// ---------- renderer ----------
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const srtMtx = ([tx, ty, rot, sx, sy]) => { const r = rot * Math.PI / 180, s = Math.sin(r), c = Math.cos(r), a = c * sx, b = -s * sy, d = s * sx, e = c * sy; return [a, b, tx + .5 - .5 * (a + b), d, e, ty + .5 - .5 * (d + e)]; };
class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: true, ...opts }); if (!gl) throw new Error(W.t`WebGL2 is not available`);
    this.programs = new Map(); this.textures = new WeakMap(); this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.bufferData(gl.ARRAY_BUFFER, 4096 * STRIDE * 4, gl.DYNAMIC_DRAW); this.data = new Float32Array(4096 * STRIDE);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE * 4, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 8);
    for (let i = 0; i < 8; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 2, gl.FLOAT, false, STRIDE * 4, 24 + 8 * i); }
    this.view = [608, 456]; this.extra = 0; /* more picture below the usual one */ this.wide = true;
  }
  begin(color = [0, 0, 0]) { const gl = this.gl; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.SCISSOR_TEST); gl.clearColor(...color.map(c => c / 255), 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  // Rectangle in layout units, centre origin, y up
  clip(x, y, w, h) { const gl = this.gl, sx = this.canvas.width / 608, sy = this.canvas.height / (456 + this.extra), low = 228 + this.extra; if (x === undefined) { gl.disable(gl.SCISSOR_TEST); return; } const l = Math.ceil((x + 304) * sx), b = Math.ceil((y + low) * sy); // rounded inwards, so nothing peeks out beside the mask
     gl.enable(gl.SCISSOR_TEST); gl.scissor(l, b, Math.max(0, Math.floor((x + w + 304) * sx) - l), Math.max(0, Math.floor((y + h + low) * sy) - b)); }
  // Any canvas as a flat rectangle: top left corner and size in layout units
  picture(cv, x, y, w, h, alpha = 1) {
    const gl = this.gl; let h2 = this.textures.get(cv); gl.activeTexture(gl.TEXTURE0);
    if (h2) gl.bindTexture(gl.TEXTURE_2D, h2); else {
      h2 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, h2); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); this.textures.set(cv, h2);
    }
    let P = this.flat; if (!P) { const prog = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, `#version 300 es\n${F} in vec2 uv[8]; uniform sampler2D T; uniform float a; out vec4 o; void main(){ o=texture(T,uv[0])*a; }`]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); } gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Shader: ' + gl.getProgramInfoLog(prog)); P = this.flat = { prog, proj: gl.getUniformLocation(prog, 'proj'), a: gl.getUniformLocation(prog, 'a') }; }
    gl.useProgram(P.prog); gl.uniform4f(P.proj, 2 / this.view[0], 2 / (this.view[1] + this.extra), 0, this.extra / (this.view[1] + this.extra)); gl.uniform1f(P.a, alpha); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const D = this.data; [0, 1, 2, 2, 1, 3].forEach((k, i) => { const o = i * STRIDE, u = k & 1, v = k >> 1; D[o] = x + u * w; D[o + 1] = y - v * h; D[o + 6] = u; D[o + 7] = v; }); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, 6 * STRIDE); gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  drop(cv) { const h = this.textures.get(cv); if (h) { this.gl.deleteTexture(h); this.textures.delete(cv); } }
  texture(t) {
    const gl = this.gl; let h = this.textures.get(t); if (h) return h;
    h = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, h); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.rgba);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, t.minF === 0 ? gl.NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, t.magF === 0 ? gl.NEAREST : gl.LINEAR); this.textures.set(t, h); return h;
  }
  free(scene) { for (const t of scene.tex.values()) { const h = t && this.textures.get(t); if (h) { this.gl.deleteTexture(h); this.textures.delete(t); } } }
  program(m, nTex) {
    const key = m.key?.[nTex] ?? ((m.key ??= {})[nTex] = JSON.stringify([m.tev, m.swap, m.alphaTest, m.indStages, nTex])); let P = this.programs.get(key); if (P) return P;
    const gl = this.gl, stages = m.tev.length ? m.tev : defaultTev(nTex), fs = fragment(stages, m.swap, m.alphaTest, m.indStages, nTex), prog = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s) + '\n' + src); gl.attachShader(prog, s); }
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Shader: ' + gl.getProgramInfoLog(prog));
    const u = n => gl.getUniformLocation(prog, n); P = { prog, proj: u('proj'), R: u('R'), K: u('K'), S: u('S'), Z: u('Z'), M: u('M') }; gl.useProgram(prog); gl.uniform1iv(P.S, [0, 1, 2, 3, 4, 5, 6, 7]); this.programs.set(key, P); return P;
  }
  // quads: [x0,y0,x1,y1, colours[4], uvsets[]] in pane space; corner order LT RT LB RB
  quads(scene, m, mtx, quads, alpha, extraTex) {
    const gl = this.gl, c = m.cur, texs = c.maps.map(n => scene.tex.get(n)); if (extraTex) texs.push(extraTex); const n = Math.min(8, texs.length), P = this.program(m, n);
    gl.useProgram(P.prog); gl.uniform4f(P.proj, 2 / this.view[0], 2 / (this.view[1] + this.extra), 0, this.extra / (this.view[1] + this.extra));
    gl.uniform4iv(P.R, c.colors.flat().map(Math.trunc)); gl.uniform4iv(P.K, c.konst.flat().map(v => Math.max(0, Math.min(255, Math.trunc(v)))));
    const Z = new Float32Array(16).fill(1);
    for (let i = 0; i < n; i++) {
      gl.activeTexture(gl.TEXTURE0 + i); const t = texs[i] ?? W.WHITE; gl.bindTexture(gl.TEXTURE_2D, this.texture(t)); Z[2 * i] = t.w; Z[2 * i + 1] = t.h; const q = m.maps[i], wr = v => [gl.CLAMP_TO_EDGE, gl.REPEAT, gl.MIRRORED_REPEAT][v] ?? gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr(q?.wrapS ?? 0)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr(q?.wrapT ?? 0));
    }
    gl.uniform2fv(P.Z, Z);
    if (m.indSrt.length) { const M = new Float32Array(18); c.indSrt.slice(0, 3).forEach(([tx, ty, rot, sx, sy], i) => { const r = rot * Math.PI / 180; M.set([Math.cos(r) * sx, -Math.sin(r) * sy, tx, Math.sin(r) * sx, Math.cos(r) * sy, ty], 6 * i); }); gl.uniform3fv(P.M, M); }
    const [bt, sf, df] = m.blend; if (bt === 0) gl.disable(gl.BLEND); else {
      gl.enable(gl.BLEND); if (bt === 3) { gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); } else {
        gl.blendEquation(gl.FUNC_ADD); const B = src => [gl.ZERO, gl.ONE, src ? gl.DST_COLOR : gl.SRC_COLOR, src ? gl.ONE_MINUS_DST_COLOR : gl.ONE_MINUS_SRC_COLOR, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA]; gl.blendFunc(B(1)[sf], B(0)[df]);
      }
    }
    const gens = extraTex && !m.gen.length ? [{ src: 4, mtx: 60 }] : m.gen, gm = gens.map(g => { const i = (g.mtx - 30) / 3; return g.mtx >= 30 && g.mtx < 60 && c.srt[i] ? srtMtx(c.srt[i]) : null; });
    const D = this.data, mc = c.matColor; let o = 0, count = 0;
    const flush = () => { if (!count) return; gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, o); gl.drawArrays(gl.TRIANGLES, 0, count); o = 0; count = 0; };
    for (const [x0, y0, x1, y1, col, uv] of quads) {
      if (count + 6 > 4096) flush();
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const x = k & 1 ? x1 : x0, y = k & 2 ? y1 : y0, v = col[k]; D[o] = mtx[0] * x + mtx[2] * y + mtx[4]; D[o + 1] = mtx[1] * x + mtx[3] * y + mtx[5];
        for (let j = 0; j < 3; j++) D[o + 2 + j] = Math.max(0, Math.min(255, m.chan[0] ? v[j] : mc[j])) / 255; D[o + 5] = Math.max(0, Math.min(255, m.chan[1] ? v[3] : mc[3])) / 255 * alpha;
        for (let j = 0; j < 8; j++) {
          const g = gens[j]; let s = 0, t = 0; if (g) { if (g.src >= 4 && g.src < 12) { const q = uv[g.src - 4]; if (q) { s = q[2 * k]; t = q[2 * k + 1]; } } else if (g.src === 0) { s = x; t = y; } const G = gm[j]; if (G) [s, t] = [G[0] * s + G[1] * t + G[2], G[3] * s + G[4] * t + G[5]]; }
          D[o + 6 + 2 * j] = s; D[o + 7 + 2 * j] = t;
        }
        o += STRIDE; count++;
      }
    }
    flush();
  }
  // opts: x, y, sx, sy (placement in layout units), alpha, only (pane name), skip(name)
  draw(scene, opts = {}) {
    const adj = this.wide ? 608 / 832 : 1, base = [opts.sx ?? 1, 0, 0, opts.sy ?? 1, opts.x ?? 0, opts.y ?? 0]; if (!scene.layout.centered) { base[4] -= 304; base[5] += 228; }
    const walk = (p, parent, inherited) => {
      const c = p.cur; if (!c.vis || scene.hidden.has(p.name) || opts.skip?.(p.name)) return; const rad = Math.PI / 180, [rx, ry, rz] = c.r.map(v => v * rad); let sx = c.s[0]; const sy = c.s[1]; if (p.flag & 4) sx *= adj;
      const cx = Math.cos(rx), snx = Math.sin(rx), cy = Math.cos(ry), sny = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
      // Rz * Ry * Rx * S, projected orthographically
      const m = mul(parent, [cz * cy * sx, sz * cy * sx, (cz * sny * snx - sz * cx) * sy, (sz * sny * snx + cz * cx) * sy, c.t[0], c.t[1]]), a = c.alpha / 255 * inherited;
      if (a > 0) this.pane(scene, p, m, a); scene.hook?.(p, m, a, this); for (const q of p.children) walk(q, m, p.flag & 2 ? a : inherited);
    };
    walk(opts.only ? scene.panes.get(opts.only) : scene.layout.root, base, opts.alpha ?? 1);
  }
  pane(scene, p, m, a) {
    const c = p.cur, [w, h] = c.size, x = -w * (p.origin % 3) / 2, y = h * Math.floor(p.origin / 3) / 2, L = scene.layout, mat = L.materials[p.mat]; if (!mat && p.kind !== 'pan1' && p.kind !== 'bnd1') return;
    if (p.kind === 'pic1') this.quads(scene, mat, m, [[x, y, x + w, y - h, c.vc, p.uv]], a);
    else if (p.kind === 'wnd1') this.window(scene, p, m, a, x, y, w, h);
    else if (p.kind === 'txt1') this.text(scene, p, m, a, x, y, w, h, mat);
  }
  window(scene, p, m, a, x, y, w, h) {
    const c = p.cur, mats = p.frames.map(f => scene.layout.materials[f.mat]), size = f => { const t = f && scene.tex.get(f.cur.maps[0]); return t ? [t.w, t.h] : [0, 0]; }, S = mats.map(size), n = S.length;
    let l = 0, r = 0, t = 0, b = 0; if (n === 1) { l = r = S[0][0]; t = b = S[0][1]; } else if (n >= 4) { l = S[0][0]; t = S[0][1]; r = S[3][0]; b = S[3][1]; }
    const [il, ir, it, ib] = p.inflate, mat = scene.layout.materials[p.mat]; if (mat) this.quads(scene, mat, m, [[x + l - il, y - t + it, x + w - r + ir, y - h + b - ib, c.vc, p.uv]], a);
    if (!n) return; const white = [255, 255, 255, 255], col = [white, white, white, white];
    const part = (i, qx, qy, qw, qh, ax, ay, flip) => {
      const M = mats[i], [tw, th] = S[i]; if (!M || !tw || qw <= 0 || qh <= 0) return; const u0 = ax ? 1 - qw / tw : 0, u1 = ax ? 1 : qw / tw, v0 = ay ? 1 - qh / th : 0, v1 = ay ? 1 : qh / th;
      const T = ([u, v]) => [[u, v], [1 - u, v], [u, 1 - v], [v, 1 - u], [1 - u, 1 - v], [1 - v, u]][flip] ?? [u, v]; const uv = [[u0, v0], [u1, v0], [u0, v1], [u1, v1]].flatMap(T);
      this.quads(scene, M, m, [[x + qx, y - qy, x + qx + qw, y - qy - qh, col, [uv, uv, uv, uv]]], a);
    };
    const F = i => n === 1 ? 0 : i, fl = i => n === 1 ? [0, 1, 2, 4][i] : p.frames[i].flip;
    if (n < 8) { part(F(0), 0, 0, w - r, t, 0, 0, fl(0)); part(F(1), w - r, 0, r, h - b, 1, 0, fl(1)); part(F(3), l, h - b, w - l, b, 1, 1, fl(3)); part(F(2), 0, t, l, h - t, 0, 1, fl(2)); }
    else { part(0, 0, 0, l, t, 0, 0, fl(0)); part(6, l, 0, w - l - r, t, 0, 0, fl(6)); part(1, w - r, 0, r, t, 1, 0, fl(1)); part(5, w - r, t, r, h - t - b, 1, 0, fl(5)); part(3, w - r, h - b, r, b, 1, 1, fl(3)); part(7, l, h - b, w - l - r, b, 0, 1, fl(7)); part(2, 0, h - b, l, b, 0, 1, fl(2)); part(4, 0, t, l, h - t - b, 0, 0, fl(4)); }
  }
  text(scene, p, m, a, x, y, w, h, mat) {
    const font = scene.fonts[p.font], str = scene.texts.get(p.name) ?? p.text; if (!font || !str) return; const c = p.cur;
    const sx = p.fontSize[0] / font.width, sy = p.fontSize[1] / font.height, lh = font.lineFeed * sy + p.lineSpace; const lines = str.split('\n').map(s => [...s].map(ch => font.glyph(ch.charCodeAt(0))));
    const width = L => L.reduce((s, g) => s + g.w[2] * sx + p.charSpace, 0) - (L.length ? p.charSpace : 0), hp = p.textPos % 3, vp = Math.floor(p.textPos / 3), total = (lines.length - 1) * lh + font.height * sy, max = Math.max(...lines.map(width)), al = p.align ? p.align - 1 : hp;
    let cy = y - (h - total) * vp / 2; const by = new Map(), top = c.vc[0], bot = c.vc[1];
    for (const L of lines) {
      let cx = x + (w - max) * hp / 2 + (max - width(L)) * al / 2; const ty = cy - (font.ascent - font.base) * sy;
      for (const g of L) {
        const sh = font.sheet(g.sheet), gx = cx + g.w[0] * sx, gw = g.w[1] * sx, u0 = g.x / sh.w, u1 = (g.x + g.w[1]) / sh.w, v0 = g.y / sh.h, v1 = (g.y + font.cellH) / sh.h;
        if (!by.has(g.sheet)) by.set(g.sheet, []); by.get(g.sheet).push([gx, ty, gx + gw, ty - font.cellH * sy, [top, top, bot, bot], [[u0, v0, u1, v0, u0, v1, u1, v1]]]); cx += g.w[2] * sx + p.charSpace;
      }
      cy -= lh;
    }
    for (const [i, q] of by) this.quads(scene, mat, m, q, a, font.sheet(i));
  }
}
W.WHITE = { w: 1, h: 1, rgba: new Uint8Array([255, 255, 255, 255]), minF: 1, magF: 1 };
W.Renderer = Renderer;
// Stand-in when the console's own fonts were not imported
W.fallbackFont = () => {
  if (W._fb || typeof document === 'undefined') return W._fb; const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), cache = [], idx = new Map(), Z = 48;
  cv.width = cv.height = Z; g.font = '600 32px "Segoe UI",sans-serif'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  return W._fb = { width: 32, height: 40, lineFeed: 40, ascent: 34, base: 34, cellW: Z, cellH: Z - 2, fallback: true, sheet: i => cache[i], glyph: ch => {
    if (!idx.has(ch)) { const s = String.fromCharCode(ch), w = Math.ceil(g.measureText(s).width); g.clearRect(0, 0, Z, Z); g.fillText(s, 1, 35); const d = g.getImageData(0, 0, Z, Z).data, o = new Uint8Array(d.length); for (let i = 0; i < d.length; i += 4) o[i] = o[i + 1] = o[i + 2] = o[i + 3] = d[i + 3]; idx.set(ch, [cache.length, w]); cache.push({ w: Z, h: Z, rgba: o, minF: 1, magF: 1 }); }
    const [i, w] = idx.get(ch); return { sheet: i, x: 0, y: 1, w: [0, Math.min(Z, w + 2), w] }; } };
};
})();
