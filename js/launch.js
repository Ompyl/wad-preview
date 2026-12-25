// What a forwarder channel starts: which loader, and which game it hands over
(() => {
const W = globalThis.W ??= {};
// WiiGSC and Crap write the game ID next to one of these marks in the loader's program
const MARKS = { CFGUGX: 'USB Loader GX', CFGCNF: 'Configurable USB Loader', CFGWFL: 'WiiFlow', CFGYAL: 'Yet Another Loader', CFGNND: 'TriiForce', CFGUSB: 'USB Loader' };
const FOLDERS = { usbloader_gx: 'USB Loader GX', usbloadergx: 'USB Loader GX', usbloader_cfg: 'Configurable USB Loader', cfgloader: 'Configurable USB Loader', wiiflow: 'WiiFlow', wiiflow_lite: 'WiiFlow Lite', uloader: 'uLoader', nintendont: 'Nintendont' };
const EMPTY = new Set(['CRAPPY', 'GAMEID', 'LOADER', 'BOOTME']); // what stands there before a game is chosen
const PATH = /(?:(?:sd|usb\d?|fat\d?|ntfs\d?|%s):)?\/?apps\/[\w .\/\-]{2,90}\.(?:dol|elf)|(?:sd|usb\d?|fat):\/[\w .\/\-]{3,90}\.(?:dol|elf)/gi;
// A small x as the fourth letter stands for any region
const gameId = s => [...s.matchAll(/(?<![A-Za-z0-9])([A-Z0-9]{3}[A-Zx][A-Z0-9]{2})(?=\0)/g)].map(m => m[1]).find(x => !EMPTY.has(x) && !MARKS[x]);

W.latin = d => { let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return s; };
W.programPaths = s => [...s.matchAll(PATH)].map(m => m[0].replace(/^%s:/, ''));

// s: the program as a string, code: the channel's own ID. Returns { loader, inside, game, title } or null.
// inside: the loader is part of the WAD; title: ID of an installed channel or WiiWare title instead of a disc game
W.launch = (s, code = '') => {
  const paths = W.programPaths(s), known = paths.map(p => FOLDERS[p.toLowerCase().match(/apps\/([^/]+)\//)?.[1]]).find(Boolean), m = s.match(/CFG(?:UGX|CNF|WFL|YAL|NND|USB)(?=[0-9])/);
  if (m) {
    const i = m.index, mark = m[0], after = s.slice(i + 6, i + 220), before = s.slice(Math.max(0, i - 32), i), own = /# CFG USB Loader/.test(s);
    let loader = MARKS[mark], inside = !paths.length || own; if (mark === 'CFGUSB') loader = own ? 'Configurable USB Loader' : known ?? loader;
    const title = (mark === 'CFGNND' ? before : after).match(/\0([A-Z0-9]{4})\0/)?.[1];
    return { loader, inside, game: gameId(after) ?? gameId(before) ?? null, title: title && title !== 'TCRP' ? title : null };
  }
  if (/# USB Loader GX R%s - Individual game settings file/.test(s)) return { loader: 'USB Loader GX', inside: true, game: null, title: null };
  if (!known) return null;
  // An unknown forwarder: a disc ID that fits the channel's own ID is most likely the game
  const near = /^\w{4}$/.test(code) ? s.match(new RegExp(`(?<![A-Za-z0-9])[A-Z0-9]${code.slice(1)}[A-Z0-9]{2}(?=\\0)`))?.[0] : null; return { loader: known, inside: false, game: near ?? null, title: null };
};
// Region of a game from the fourth letter of its ID
W.gameRegion = id => ({ E: 'US', N: 'US', J: 'JP', K: 'KR', Q: 'KR', T: 'KR' })[id[3]] ?? (/[PDFIHSUXYZ]/.test(id[3]) ? 'EU' : null);
})();
