// Looks for everything in a WAD that could go wrong on a real Wii.
// Levels: brick (menu may hang on every boot), bad (will not install or run properly), note (good to know)
(() => {
const W = globalThis.W ??= {}, t = W.t, REG = ['JP', 'US', 'EU', 'free', 'KR'], REGNAME = { JP: 'Japan', US: 'USA', get EU() { return t`Europe`; }, KR: 'Korea', get free() { return t`region free`; } };
W.REG = REG; W.REGNAME = REGNAME;
// What a 4.3 console ships with; the second list only exists as empty stubs
const IOS = [9, 12, 13, 14, 15, 17, 21, 22, 28, 31, 33, 34, 35, 36, 37, 38, 41, 43, 45, 46, 48, 53, 55, 56, 57, 58, 61, 62, 80], STUB = [3, 4, 10, 11, 16, 20, 30, 40, 50, 51, 52, 60, 70, 222, 223, 249, 250, 254];
const kb = n => (n / 1024).toLocaleString(W.locale(), { maximumFractionDigits: n < 10240 ? 1 : 0 }) + ' KB', num = n => n.toLocaleString(W.locale());

// ---------- icon heap ----------
// The Wii Menu builds each icon's layout in a heap of 0x8000 bytes and never checks for failed allocations.
// Object sizes were measured in the 4.3U menu (see the wii-banner-brick project).
W.ICON_HEAP = 32620;
W.iconHeap = files => {
  const H = n => n ? (n + 3 & ~3) + 16 : 0, matMem = f => 32 * (f & 15) + 20 * (f >> 4 & 15) + 4 * (f >> 8 & 15) + 4 * (f >> 12 & 1) + 20 * (f >> 13 & 3) + 4 * (f >> 15 & 7) + 16 * (f >> 18 & 31) + 4 * ((f >> 23 & 1) + (f >> 24 & 1) + (f >> 25 & 1) + (f >> 27 & 1));
  let layout = 0, anim = 0;
  for (const [name, data] of files) {
    if (name.endsWith('.brlyt')) {
      let n = H(1408) + H(12), mats = []; const mat = i => H(92) + H(mats[i] ?? 0);
      for (const [m, r] of W.sections(new W.Reader(data), 'RLYT')) {
        if (m === 'mat1') mats = Array.from({ length: r.u16(8) }, (_, i) => matMem(r.u32(r.u32(12 + 4 * i) + 60)));
        if (m === 'pan1' || m === 'bnd1') n += H(212);
        if (m === 'pic1') n += H(236) + H(r.length - 0x60) + mat(r.u16(0x5c));
        if (m === 'txt1') n += H(256) + H(r.u16(0x4c)) + H(24) + mat(r.u16(0x50));
        if (m === 'wnd1') { const c = r.u32(0x60), k = r.u8(0x5c); n += H(260) + H(32 * r.u8(c + 18)) + H(8 * k) + mat(r.u16(c + 16)); for (let i = 0; i < k; i++) n += mat(r.u16(r.u32(r.u32(0x64) + 4 * i))); }
        if (m === 'grp1' && r.str(8, 16) !== 'RootGroup') n += H(44) + H(12) * r.u16(24);
      }
      layout = n;
    } else if (name.endsWith('.brlan')) { let n = 0; for (const [m, r] of W.sections(new W.Reader(data), 'RLAN')) if (m === 'pai1') n += H(32) + H(52) + H(4 * r.u16(12)) + H(16 * r.u16(14)); anim = Math.max(anim, n); }
  }
  return layout + anim;
};

function checkPart(B, kind, add, lang) {
  const P = B.parts[kind], hard = kind === 'icon' ? 'brick' : 'bad', name = kind === 'icon' ? 'Icon' : 'Banner';
  const effect = kind === 'icon' ? t`The icon is loaded every time the Wii Menu starts. If the menu crashes on it, the console no longer boots (banner brick).` : t`The Wii Menu may crash when the channel is opened.`;
  if (!P?.present) return add(hard, t`${name} is missing`, effect); if (P.error) return add(hard, t`${name} is damaged`, `${P.error}. ${effect}`);
  if (P.md5 === false) add('bad', t`${name} checksum is wrong`, t`The file was changed or is damaged. The menu usually does not show such a channel correctly.`);
  const find = (d, n) => P.files.get(`/arc/${d}/${n}`.toLowerCase()), lyt = find('blyt', kind + '.brlyt'); if (!lyt) return add(hard, t`${name} layout is missing`, t`${kind}.brlyt is not in the archive. ${effect}`);
  let L; try { L = W.brlyt(lyt); } catch (e) { return add(hard, t`${name} layout is damaged`, `${e.message}. ${effect}`); }
  const tex = new Set(L.textures), anims = [...P.files].filter(([n]) => n.startsWith(`/arc/anim/${kind}`) && n.endsWith('.brlan'));
  for (const [n, d] of anims) try { W.brlan(d).textures.forEach(t => tex.add(t)); } catch (e) { add(hard, t`Animation ${n.split('/').at(-1)} is damaged`, `${e.message}. ${effect}`); }
  if (!anims.length) add('note', t`${name} has no animation`, t`It stays a still picture.`);
  const miss = [], broken = [], big = [];
  for (const t of tex) { const d = find('timg', t); if (!d) { miss.push(t); continue; } try { const i = W.tplInfo(d); if (!i.size || !i.complete) broken.push(t); else if (i.w > 1024 || i.h > 1024) big.push(`${t} (${i.w}×${i.h})`); } catch { broken.push(t); } }
  if (miss.length) add(hard, miss.length === 1 ? t`${name}: a texture is missing` : t`${name}: ${miss.length} textures are missing`, `${miss.join(', ')}. ${effect}`);
  if (broken.length) add(hard, t`${name}: broken textures`, `${broken.join(', ')}. ${effect}`);
  if (big.length) add(hard, t`${name}: texture too large`, t`${big.join(', ')}. The Wii supports 1024×1024 at most.`);
  const fonts = L.fonts.filter(f => !/^wbf[12]\.brfna$/i.test(f) && !find('font', f)); if (fonts.length) add(hard, t`${name}: font is missing`, t`${fonts.join(', ')} is neither in the channel nor in the system. ${effect}`);
  if (L.panes.some(p => p.mat !== undefined && !L.materials[p.mat])) add(hard, t`${name}: element without a material`, effect);
  if (L.materials.some(m => m.maps.some(t => t.tex >= L.textures.length))) add(hard, t`${name}: a material refers to a texture that does not exist`, effect);
  const over = L.materials.filter(m => m.overrun).length; if (over) add('note', t`${name}: badly made layout`, t`Materials written too short: ${over}. The Wii reads into unrelated data there, so it may look different.`);
  const langs = L.groups.map(g => g.name).filter(n => W.LANG.includes(n)); if (langs.length && !langs.includes(lang)) add('note', t`${name}: no part for the menu language`, t`Available: ${langs.join(', ')}. The menu hides parts that are meant for other languages only.`);
}

W.check = (O, set = { region: 'EU', lang: 'GER' }, all = []) => {
  const out = [], add = (level, title, text) => out.push({ level, title, text }), B = O.banner, high = O.id?.slice(0, 8), low = parseInt(O.id?.slice(8), 16), channel = high === '00010001', sys = high === '00000001';
  if (O.kind === 'wad') {
    if (sys && low === 2) {
      const reg = { 0: 'JP', 1: 'US', 2: 'EU', 6: 'KR' }[O.version & 31];
      add('brick', t`This is a complete Wii Menu`, (reg ? t`Version ${O.version}, region ${REGNAME[reg]}. ` : t`Version ${O.version}. `) + (reg && reg !== set.region ? t`Your console is set to ${REGNAME[set.region]}: a foreign region causes a brick. ` : '') + t`Only install it if this is exactly what you want, IOS${O.ios} is present and you have a BootMii backup.`);
    } else if (sys && low === 1) add('brick', t`This is boot2`, t`A mistake here makes the console unusable, and even BootMii cannot help then.`);
    else if (sys && (low === 0x100 || low === 0x101)) add('bad', low === 0x101 ? t`This is MIOS (GameCube mode)` : t`This is BC (GameCube mode)`, t`System file, not a channel. A wrong version stops GameCube games from working.`);
    else if (sys) add(low === 80 && O.tmdSig !== 'ok' ? 'brick' : 'bad', t`This is IOS${low}, not a channel`, t`System file, version ${O.version}. ` + (low === 80 ? t`Wii Menu 4.3 needs IOS80 to start. ` : '') + (O.tmdSig === 'ok' ? t`The signature is Nintendo's original. ` : t`The signature is not original. `) + t`Overwrites an existing IOS${low}.`);
    if (O.vwii || O.keyIndex === 2 && O.usedKey === undefined) add('bad', t`Made for the Wii mode of the Wii U`, t`It cannot be installed or started on a normal Wii.`);
    const cut = O.contents.filter(c => !c.complete), broken = O.contents.filter(c => c.complete && c.ok === false);
    if (cut.length) add('bad', t`File is incomplete`, t`${cut.length} of ${O.contents.length} contents are missing or cut off. Get the file again and do not install this one.`);
    if (broken.length) add('bad', t`Content is damaged`, t`Wrong checksum in ${broken.length} of ${O.contents.length} contents. The installation will stop or the channel will not start.`);
    if (O.contents.some(c => c.ok === null)) add('note', t`Content not checked`, t`The matching key is missing.`);
    if (O.tikId !== O.id) add('bad', t`Ticket belongs to another title`, t`Ticket ${O.tikId}, content ${O.id}.`);
    if (O.consoleId) add('bad', t`Ticket is tied to one console`, t`The title cannot be started on any other Wii.`);
    // Fakesigning tools use this byte as a counter; only the value 1 (Korean key) means something to a retail console
    if (O.usedKey !== undefined && (O.usedKey === 1) !== (O.keyIndex === 1)) add('bad', t`Ticket names the wrong key`, t`It names key ${O.keyIndex}, but key ${O.usedKey} was used.`);
    if (O.usedKey === 1 && set.region !== 'KR') add('bad', t`Encrypted with the Korean key`, t`Only Korean consoles and newer IOS versions know this key. System titles may cause Error 003.`);
    const S = [O.tikSig, O.tmdSig]; if (S.includes('bad') || S.includes('unknown')) add('bad', t`Signature is invalid`, t`Neither from Nintendo nor properly fakesigned. Many WAD managers stop with error -2011. Repacking it (fakesign) helps.`);
    else if (S.includes('fake')) add('note', t`Self-signed (fakesigned)`, t`Normal for homemade channels. The WAD manager needs a cIOS or a patched IOS to install it.`);
    if (!sys) {
      const r = REG[O.region]; if (r && r !== 'free' && r !== set.region) add('bad', t`Wrong region: ${REGNAME[r]}`, t`Your console is set to ${REGNAME[set.region]}. The menu will not show or start the channel unless Priiloader removes the region lock.`);
      if (O.iosHigh !== 1 || !O.ios) add('bad', t`No IOS given`, t`The channel cannot start like this.`);
      else if (!IOS.includes(O.ios)) add('bad', t`Needs IOS${O.ios}`, STUB.includes(O.ios) ? t`On a 4.3 console IOS${O.ios} is only an empty stub. Without a matching cIOS the channel stays black.` : t`IOS${O.ios} is not part of a normal 4.3 console and has to be installed first.`);
      if (high === '00010002') add('bad', t`Replaces a system channel`, t`${O.code} is the ID of a built-in channel. The original will be overwritten.`);
      if (['00010004', '00010005', '00010008'].includes(high)) add('note', { '00010004': t`Belongs to a disc game`, '00010005': t`Extra content (DLC)`, '00010008': t`Hidden title` }[high], t`Does not appear as its own channel in the Wii Menu.`);
      if (channel && !/^[A-Z0-9]{4}$/.test(O.code)) add('note', t`Unusual channel ID`, t`${O.code} is not made of four capital letters or digits.`);
      if (channel && /^[A-Z0-9]{3}A$/.test(O.code)) add('note', t`ID ends in A`, t`${O.code}: homemade channels with this ending did not show up in the menu in Dolphin tests.`);
      const twin = all.filter(x => x !== O && x.id === O.id); if (twin.length) add('bad', t`Same ID as another loaded WAD`, t`${O.code} is also used by ${twin.map(x => x.file).join(', ')}. The one installed last replaces the other.`);
      const boot = O.contents.find(c => c.index === O.bootIndex);
      if (channel) {
        if (!boot) add('bad', t`Start program is missing`, t`Content ${O.bootIndex} should start but is not in the WAD.`); else if (O.bootIndex) { if (boot.data) O.dolError = dolError(boot.data); if (O.dolError) add('bad', t`Start program looks broken`, O.dolError); }
        if (!B) add('bad', t`No channel banner`, t`The title has no valid banner and will not show up properly in the menu.`);
      }
    }
    O.blocks = Math.ceil((O.contents.reduce((s, c) => s + (c.shared ? 0 : (c.size + 0x3fff & ~0x3fff)), 0) + 0x4000) / 0x20000); if (!sys && O.blocks > 1000) add('note', t`Needs a lot of space`, t`About ${num(O.blocks)} blocks. An empty Wii has roughly 2,200.`);
    // The decrypted contents may be dropped after the first check, so keep what was found
    if (!O.paths) { const paths = new Set(); for (const c of O.contents) if (c.data && c.index && !sys && c.size < 8 << 20) { let s = ''; for (let i = 0; i < c.data.length; i += 32768) s += String.fromCharCode(...c.data.subarray(i, i + 32768)); for (const m of s.matchAll(/(?:sd|usb\d?|fat):\/[\w .\/\-]{3,90}\.(?:dol|elf)/gi)) paths.add(m[0]); } O.paths = [...paths].slice(0, 12); }
  }
  if (B) {
    for (const e of B.errors) add('brick', t`Banner is damaged`, t`${e}. The Wii Menu reads this data on every start.`);
    if (B.imetOk === false) add('bad', t`Banner header checksum is wrong`, t`The menu usually does not show such a channel.`);
    if (B.order && B.order.filter(n => /^\/meta\/(banner|icon|sound)\.bin$/.test(n)).join() !== '/meta/banner.bin,/meta/icon.bin,/meta/sound.bin') add('note', t`Unusual order in the banner archive`, t`The usual order is banner, icon, sound. This can cause problems in homemade banners.`);
    if (B.order) {
      const names = ['icon', 'banner', 'sound'], small = names.filter((k, i) => B.parts[k]?.data && B.sizes[i] < B.parts[k].data.length), large = names.filter((k, i) => B.parts[k]?.data && B.sizes[i] > B.parts[k].data.length + 32);
      // Seen in a self-made banner that still worked in Dolphin, so this is only a hint
      if (small.length) add('note', t`Size in the banner header is too small`, t`${small.join(', ')}: game banners give the unpacked size here, this one gives less. That still worked in Dolphin but was not tested on a real Wii.`);
      if (large.length) add('note', t`Size in the banner header is too large`, large.join(', ') + '.');
      checkPart(B, 'icon', add, set.lang); checkPart(B, 'banner', add, set.lang);
      if (B.parts.icon.files) try {
        const n = B.iconHeap = W.iconHeap(B.parts.icon.files);
        if (n > W.ICON_HEAP) add('brick', t`Icon is too complex for the Wii Menu`, t`It needs ${num(n)} bytes, but the menu only has ${num(W.ICON_HEAP)} for it. The menu will crash on every start (banner brick). Do not install.`);
        else if (n > W.ICON_HEAP - 512) add('bad', t`Icon is at the limit`, t`It needs ${num(n)} of ${num(W.ICON_HEAP)} bytes in the Wii Menu.`);
      } catch { /* a broken layout is reported above */ }
      const s = B.parts.sound; if (!s.present) add('bad', t`No sound in the banner`, t`sound.bin is missing.`); else if (s.error) add('bad', t`Sound is damaged`, s.error); else { if (s.md5 === false) add('bad', t`Sound checksum is wrong`, t`The file was changed or is damaged.`); try { O.sound ??= W.sound(s.data); } catch (e) { add('bad', t`Sound cannot be read`, e.message); } }
      if (!Object.keys(B.names).length) add('note', t`Channel has no name`, t`The menu shows no text when you point at it.`);
    }
  }
  const rank = { brick: 0, bad: 1, note: 2 }; out.sort((a, b) => rank[a.level] - rank[b.level]); O.checks = out; O.level = out[0]?.level === 'note' || !out.length ? 'ok' : out[0].level; return out;
};
function dolError(d) {
  const r = new W.Reader(d); if (d.length < 0x100) return t`The program is too short.`; if (r.str(1, 3) === 'ELF') return t`It is an ELF file, but the menu can only start DOL files.`; let any = false; const entry = r.u32(0xe0); let hit = false;
  for (let i = 0; i < 18; i++) { const o = r.u32(4 * i), a = r.u32(0x48 + 4 * i), n = r.u32(0x90 + 4 * i); if (!n) continue; any = true; const p = a & 0x3fffffff; if (o + n > d.length) return t`Section ${i} goes past the end of the file.`; if (!(p + n <= 0x01800000 || p >= 0x10000000 && p + n <= 0x14000000)) return t`Section ${i} lies outside the Wii's memory.`; if (entry >= a && entry < a + n) hit = true; }
  return !any ? t`It contains no program sections.` : hit ? null : t`The start address points nowhere.`;
}
W.kb = kb; W.num = num;
})();
