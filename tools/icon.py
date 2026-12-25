"""Draws icon.ico: a channel tile under a magnifying glass. Needs Pillow."""
import os
from PIL import Image, ImageDraw

SIZES = [16, 24, 32, 48, 64, 128, 256]
BLUE, DARK, TILE, LINE = (53, 182, 224, 255), (58, 62, 68, 255), (246, 247, 248, 255), (214, 217, 221, 255)

def draw(size):
    k = 2048 // size; n = size * k; u = n / 64  # 64 units wide, reduced at the end
    small = size <= 24; im = Image.new("RGBA", (n, n)); d = ImageDraw.Draw(im); box = lambda *v: [x * u for x in v]
    edge = 6 if small else 4.5
    d.rounded_rectangle(box(1, 7, 63, 51), 11 * u, fill=BLUE); d.rounded_rectangle(box(1 + edge, 7 + edge, 63 - edge, 51 - edge), 7 * u, fill=TILE)
    if not small:
        for y in range(17, 45, 6): d.rectangle(box(10, y, 54, y + 2), fill=LINE)
    cx, cy, r, w = 39, 35, 14, 6 if small else 5
    # Light rim, so that the dark glass also shows on a dark taskbar
    d.line(box(cx + 10, cy + 10, 57, 57), fill=TILE, width=int(14 * u)); d.ellipse(box(50, 50, 64, 64), fill=TILE); d.ellipse(box(cx - r - 3, cy - r - 3, cx + r + 3, cy + r + 3), fill=TILE)
    d.line(box(cx + 10, cy + 10, 57, 57), fill=DARK, width=int((9 if small else 8) * u)); d.ellipse(box(53, 53, 61, 61), fill=DARK)
    d.ellipse(box(cx - r, cy - r, cx + r, cy + r), fill=DARK); d.ellipse(box(cx - r + w, cy - r + w, cx + r - w, cy + r - w), fill=(205, 238, 248, 255))
    return im.resize((size, size), Image.LANCZOS)

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); pics = [draw(s) for s in SIZES]
pics[-1].save(os.path.join(root, "icon.ico"), sizes=[(s, s) for s in SIZES], append_images=pics[:-1])
