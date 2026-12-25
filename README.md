# wad-preview

**[Open browser](https://ompyl.github.io/wad-preview/)**

![A walk through the page: the Wii Menu with nine channels, the banners of Mario Kart Wii and Super Mario Galaxy 2, and Mario Party 9 with a brick warning](docs/demo.gif)

Shows Wii channel WADs before they are installed: the icon in the Wii Menu, the animated banner with its music after a
click, and warnings about anything that could go wrong on a real console. For forwarders it
also shows which game and which loader they start. The page is in English, or in German when the console language is set to German.

It is a plain web page: open it, drop WADs or folders into it. No upload, no server side, everything is read in the browser.
The menu is drawn from scratch (`js/drawn.js`); the repository contains no Nintendo files. Menu music
plays from the files in `sound/` once it is switched on.

## On your own computer
`pythonw wad_preview.pyw [file.wad | folder ...]` opens the same page in its own window and loads the given files at once.
The small server only listens on 127.0.0.1.

Optional: `node tools/setup.mjs [System Menu WAD]` takes the real menu layouts, system fonts and menu music out of your own System Menu
WAD and writes `local/wii.js`. The local version then shows and plays the original menu. **Never publish `local/`** (it is ignored by
Git). `?menu=drawn` shows the drawn menu anyway.

## Parts
| File | Purpose |
|---|---|
| `js/format.js` | U8, LZ77, ASH, Huffman, TPL, BRLYT, BRLAN, fonts, BNS/WAV/AIFF |
| `js/crypto.js` | AES, MD5, RSA signature check, common keys |
| `js/wad.js` | opens a WAD or opening.bnr |
| `js/check.js` | all warnings; `iconHeap` is the banner brick check from wii-banner-brick |
| `js/render.js` | WebGL2 renderer with TEV emulation |
| `js/menu.js` | the Wii Menu: behaviour, and drawing from its own layouts |
| `js/drawn.js` | the same menu without any original files |
| `js/seq.js` | plays the original menu music from the console's own sequence and instruments |
| `js/config.js` | names of the menu music files in `sound/` |
| `tools/stamp.mjs` | run before every commit, so that browsers do not keep old files |
| `js/app.js` | window, side panel, sound |
| `js/launch.js` | which loader and which game a forwarder channel starts |
| `js/text.js`, `js/de.js` | texts: English in the code, German in the table |
| `tools/icon.py` | draws `icon.ico` (needs Pillow) |

## Tests
- `node test/cases.mjs <good channel.wad> <samples folder>`: damages a WAD in many ways and expects the right warning
- `node test/text.mjs`: every English text has a German one
- `node test/check.mjs <files or folders>`: prints all warnings
- `test/lab.html` on the running server: contact sheets, `sheet('banner', [120])`

## Limits
- Without the system fonts, banners that use them show their text in a similar font.
- Only the file is checked, not the console: installed IOS, cIOS, free blocks and Priiloader settings are unknown.
- The start program is only checked for a sane header, it is never run.
- The disc channel and the sound effects of the menu are not shown or played.
- The rules for language groups and the 16:9 view follow the 4.3 menu.

## Credits
The hand pointer matches drmr's [Wii Homebrew Cursors](https://www.wiibrew.org/wiki/Wii_Homebrew_Cursors) (public domain).
Not affiliated with Nintendo. Wii is a trademark of Nintendo.
