"""Print the whole map as a vector PDF, from the built data in public/data.

    npm run poster                         100 x 70 cm, landscape, 3 mm bleed,
                                           written to poster/commonplace.pdf
    npm run poster -- --size 50x70 --dial 0.6 --out rare.pdf

Points and lettering are vectors and the typeface is embedded, so the file can
be printed at any size. It is rich black on purpose; ask a printer for a proof.
"""
import argparse
import gzip
import math
import sys
import tempfile
from pathlib import Path

import numpy as np
import orjson
from fontTools.ttLib import TTFont as FT
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.lib.colors import Color
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from text import Quiet

ROOT = Path(__file__).parent.parent
DATA = ROOT / "public" / "data"
FONTS = ROOT / "node_modules" / "@fontsource-variable" / "source-serif-4" / "files"
CM = 72 / 2.54
PAPER = np.array([9, 11, 16]) / 255
INK = np.array([239, 230, 214]) / 255
NAME = np.array([234, 215, 171]) / 255
TINT = np.array([[1, .88, .70], [.36, .64, 1], [1, .50, .24], [.34, .92, .66], [.80, .56, 1]])

CREDITS = [
    "Words: Wiktionary contributors, en.wiktionary.org, CC BY-SA 4.0. "
    "Vectors: ConceptNet Numberbatch by Luminoso Technologies, Inc., github.com/commonsense/conceptnet-numberbatch, CC BY-SA 4.0.",
    "Frequency: wordfreq by Robyn Speer, github.com/rspeer/wordfreq, CC BY-SA 4.0, with OpenSubtitles and with SUBTLEX, freely available data by Marc Brysbaert and others; "
    "and Google Books Ngrams, books.google.com/ngrams, CC BY 3.0.",
    "This map is an adaptation of those works and is shared under CC BY-SA 4.0. "
    "Licences: https://creativecommons.org/licenses/by-sa/4.0/ and https://creativecommons.org/licenses/by/3.0/",
]


def mix(colour, a):
    return PAPER + (np.minimum(colour, 1) - PAPER) * a


def fonts(folder):
    chars = set()
    for name, file, opsz, wght in [("Word", "normal", 8, 420), ("Region", "italic", 40, 400), ("Title", "normal", 60, 380), ("Small", "italic", 9, 400)]:
        f = FT(FONTS / f"source-serif-4-latin-opsz-{file}.woff2")
        f.flavor = None
        f = instantiateVariableFont(f, {"opsz": opsz, "wght": wght})
        path = Path(folder) / f"{name}.ttf"
        f.save(path)
        pdfmetrics.registerFont(TTFont(name, str(path)))
        chars = set(f.getBestCmap()) if not chars else chars & set(f.getBestCmap())
    return chars


class Taken:
    """Boxes already used, in a coarse grid."""

    def __init__(self, cell=40):
        self.cell, self.grid = cell, {}

    def cells(self, b):
        c = self.cell
        return [(i, j) for i in range(int(b[0] // c), int(b[2] // c) + 1) for j in range(int(b[1] // c), int(b[3] // c) + 1)]

    def free(self, b):
        return not any(b[0] < o[2] and b[2] > o[0] and b[1] < o[3] and b[3] > o[1] for k in self.cells(b) for o in self.grid.get(k, ()))

    def add(self, b):
        for k in self.cells(b):
            self.grid.setdefault(k, []).append(b)

    def remove(self, b):
        for k in self.cells(b):
            self.grid[k].remove(b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", default="100x70", help="the two sides in cm; the poster is always landscape")
    ap.add_argument("--bleed", type=float, default=0.3, help="cm on every side")
    ap.add_argument("--dial", type=float, default=0.0, help="0 = common words lead, 1 = rare")
    ap.add_argument("--out", default=str(ROOT / "poster" / "commonplace.pdf"))
    ap.add_argument("--list", action="store_true", help="also write the lettered names and words, as text, beside the poster")
    a = ap.parse_args()
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    short, long = sorted(float(v) for v in a.size.lower().split("x"))
    W, H, bleed = long * CM, short * CM, a.bleed * CM
    unit = W / (100 * CM)  # everything is drawn in proportion to a 100 cm sheet

    meta = orjson.loads((DATA / "meta.json").read_bytes())
    n = meta["count"]
    raw = gzip.decompress((DATA / "map.bin").read_bytes())
    x = np.frombuffer(raw, "<u2", n, 0) / 65535
    y = np.frombuffer(raw, "<u2", n, 2 * n) / 65535
    r = np.frombuffer(raw, "u1", n, 4 * n) / 255
    flags = np.frombuffer(raw, "u1", n, 5 * n)
    pos = np.minimum(flags & 7, 4)
    off = (flags & 0x80) > 0
    words = gzip.decompress((DATA / "words.bin").read_bytes()).decode().split("\n")
    no_region = Quiet().regions

    with tempfile.TemporaryDirectory() as tmp:
        have = fonts(tmp)
        c = Canvas(str(a.out), pagesize=(W + 2 * bleed, H + 2 * bleed), pageCompression=1)
        c.setTitle("Commonplace")
        c.setTrimBox((bleed, bleed, bleed + W, bleed + H))
        c.setFillColorRGB(*PAPER)
        c.rect(0, 0, W + 2 * bleed, H + 2 * bleed, stroke=0, fill=1)
        c.translate(bleed, bleed)

        q = lambda v, p: float(np.quantile(v, p))
        x0, x1, y0, y1 = q(x, .002), q(x, .998), q(y, .002), q(y, .998)
        margin, foot = 2.6 * CM * unit, 4.6 * CM * unit
        k = min((W - 2 * margin) / (x1 - x0), (H - margin - foot) / (y1 - y0))
        px = W / 2 + (x - (x0 + x1) / 2) * k
        py = foot + (H - margin - foot) / 2 - (y - (y0 + y1) / 2) * k
        inside = (px > margin * .5) & (px < W - margin * .5) & (py > foot * .8) & (py < H - margin * .5)

        # Points, rarest first. Brightness is set in 14 steps so that colours repeat and the file stays small.
        lit = np.exp(-((r - a.dial) / .13) ** 2)
        mag = (1 - r) ** 2
        bright = np.clip(.34 + .45 * lit + .6 * mag, 0, 1)
        size = (0.36 + .38 * lit + 1.1 * mag) * unit
        step = np.round(bright * 13).astype(int)
        for s in range(14):
            for p in range(5):
                m = np.flatnonzero((step == s) & (pos == p) & inside)
                if not len(m):
                    continue
                c.setFillColorRGB(*mix(TINT[p], s / 13))
                path = c.beginPath()
                for i in m:
                    path.circle(px[i], py[i], size[i])
                c.drawPath(path, stroke=0, fill=1)

        taken = Taken()
        order = np.lexsort((r, np.abs(r - a.dial) + .12 * r))
        jobs = []

        def place(i, more=False):
            word = words[i]
            if not inside[i] or off[i] or not all(ord(ch) in have for ch in word):
                return None
            nearness = max(0.0, 1 - abs(r[i] - a.dial) * 1.9)
            fs = (4.1 + 6.2 * nearness ** 2.2) * unit
            w = pdfmetrics.stringWidth(word, "Word", fs)
            gap = size[i] + 1.3 * unit
            spots = [(px[i] + gap, py[i]), (px[i] - gap - w, py[i])]
            if more:  # a word of a set may also stand above, below or a little to the side
                for lift in (1, 1.6, 2.2, 3, 4):
                    for up in (lift, -lift):
                        spots += [(px[i] + to, py[i] + up * (fs * .5 + size[i])) for to in (-w / 2, gap, -gap - w)]
            for left, mid in spots:
                b = (left - .8 * unit, mid - fs * .5, left + w + .8 * unit, mid + fs * .5)
                if b[0] > margin * .5 and b[2] < W - margin * .5 and taken.free(b):
                    taken.add(b)
                    return b, (word, left, mid - fs * .27, fs, .5 + .45 * nearness)
            return None

        done, dropped = set(), []

        # The sets of sets.txt come before all names, and each is lettered whole or not at all.
        def place_sets():
            for group in meta["sets"]:
                got = [place(i, True) for i in group]
                done.update(group)
                if all(got):
                    jobs.extend([job for _, job in got])
                    continue
                dropped.append(" ".join(words[i] for i in group) + "; no room for " + " ".join(words[i] for i, g in zip(group, got) if not g))
                for g in got:
                    if g:
                        taken.remove(g[0])

        # Region names, widest regions first. A name in the way of another moves up or down a little.
        shown, lettered = 0, []
        for reg in meta["regions"]:
            level = reg["level"]
            if not done:
                place_sets()
            if reg["name"] in no_region or level == 2 and reg["n"] < 260 or not all(ord(ch) in have for ch in reg["name"]):
                continue
            fs = [46, 21, 12.5][level] * unit
            track = fs * [.16, .1, .06][level]
            widths = [pdfmetrics.stringWidth(ch, "Region", fs) for ch in reg["name"]]
            total = sum(widths) + track * (len(widths) - 1)
            cx, cy = W / 2 + (reg["x"] - (x0 + x1) / 2) * k, foot + (H - margin - foot) / 2 - (reg["y"] - (y0 + y1) / 2) * k
            cos, sin = math.cos(-reg["angle"]), math.sin(-reg["angle"])
            u, letters = -total / 2, []
            for ch, w in zip(reg["name"], widths):
                mid = u + w / 2
                u += w + track
                t = mid / (total / 2)
                v = -reg["bend"] * (t * t - .4) * total / 2
                letters.append((ch, w, cx + mid * cos - v * sin, cy + mid * sin + v * cos, -reg["angle"] - math.atan(2 * reg["bend"] * t)))
            for move in (0, .5, -.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5):
                boxes = [(X - w / 2 - fs * .1, Y + (move - .5) * fs, X + w / 2 + fs * .1, Y + (move + .5) * fs) for _, w, X, Y, _ in letters]
                if all(taken.free(b) for b in boxes) and not any(b[0] < margin * .4 or b[2] > W - margin * .4 or b[1] < foot * .8 or b[3] > H - margin * .3 for b in boxes):
                    break
            else:
                continue
            letters = [(ch, w, X, Y + move * fs, turn) for ch, w, X, Y, turn in letters]
            for b in boxes:
                taken.add(b)
            shown += 1
            lettered.append(reg["name"])
            for halo in (True, False):
                for ch, w, X, Y, turn in letters:
                    c.saveState()
                    c.translate(X, Y)
                    c.rotate(math.degrees(turn))
                    text = c.beginText(-w / 2, -fs * .28)
                    text.setFont("Region", fs)
                    if halo:
                        c.setLineJoin(1)
                        c.setLineWidth(fs * .16)
                        c.setStrokeColorRGB(*PAPER)
                        text.setTextRenderMode(1)
                    else:
                        text.setTextRenderMode(0)
                        c.setFillColorRGB(*mix(NAME, [1, .9, .74][level]))
                    text.textOut(ch)
                    c.drawText(text)
                    c.restoreState()

        # Words, best first, wherever there is room.
        for i in order:
            if i not in done and (got := place(i)):
                jobs.append(got[1])
        named = len(jobs)
        for halo in (True, False):
            c.saveState()  # the outline mode must not leak into later text
            text = c.beginText()
            text.setTextRenderMode(1 if halo else 0)
            if halo:
                c.setLineJoin(1)
                c.setLineWidth(1.0 * unit)
                c.setStrokeColorRGB(*PAPER)
            for word, X, Y, fs, alpha in jobs:
                text.setFont("Word", fs)
                if not halo:
                    text.setFillColor(Color(*mix(INK, round(alpha, 1))))
                text.setTextOrigin(X, Y)
                text.textOut(word)
            c.drawText(text)
            c.restoreState()

        c.setFillColorRGB(*INK)
        c.setFont("Title", 58 * unit)
        c.drawString(margin, margin * .85, "Commonplace")
        c.setFillColorRGB(*mix(INK, .7))
        c.setFont("Small", 15 * unit)
        c.drawRightString(W - margin, margin * .85 + 22 * unit, f"{n:,} English words. Bright ones are common and faint ones are rare.")
        c.setFont("Small", 9 * unit)
        # What the licences ask for: DATA-LICENSES.md.
        for k, line in enumerate(CREDITS):
            c.drawRightString(W - margin, margin * .85 + (6 - 12 * k) * unit, line)
        c.save()
    if a.list:
        Path(a.out).with_suffix(".txt").write_text("\n".join(lettered + [""] + [job[0] for job in jobs]) + "\n")
    for x in dropped:
        print("set without room, not lettered:", x)
    print(f"{a.out}: {long:g} x {short:g} cm, {int(inside.sum()):,} points, {named:,} words and {shown} regions named ({int(off.sum()):,} words kept off by poster_out.txt), {Path(a.out).stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    sys.exit(main())
