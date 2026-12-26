# Makes the outline files the font compiler builds on (assets/*.bin) from the fonts the app
# ships (the @fontsource packages, all under the SIL Open Font License). Run it again only to
# change a face or its characters:
#
#   python packages/selfscribe-font/scripts/make-bases.py
#
# It needs fonttools and Node (for brotli). The output is a small table of plain quadratic
# outlines: a regular, a bold, an italic and a bold italic of every character, so the
# compiler can run in a browser with nothing but arrays. Layout, all big-endian:
#
#   u32 'SFB1', u16 unitsPerEm, i16 ascent, i16 descent, i16 underlineY, i16 underlineThickness,
#   i16 strikeY, i16 xHeight, i16 capHeight, u16 mono (1 or 0), u16 characters
#   characters x { u32 codepoint }
#   4 x characters x { u16 advance, u32 offset, u16 length }   regular, bold, italic, bold italic
#   the glyph records (TrueType glyf, no instructions), offsets from the start of this part

import glob
import os
import struct
import subprocess
import sys
import tempfile
import types

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, '..', 'assets')

NODE = (
    "const z=require('node:zlib'),f=require('node:fs');"
    "f.writeFileSync(process.argv[2],z.brotliDecompressSync(f.readFileSync(process.argv[1])))"
)


def brotli_decompress(data):
    """fontTools wants a `brotli` module to read WOFF2; Node has one built in."""
    with tempfile.TemporaryDirectory() as tmp:
        a, b = os.path.join(tmp, 'a'), os.path.join(tmp, 'b')
        with open(a, 'wb') as f:
            f.write(data)
        subprocess.check_call(['node', '-e', NODE, a, b])
        with open(b, 'rb') as f:
            return f.read()


shim = types.ModuleType('brotli')
shim.decompress = brotli_decompress
shim.error = Exception
sys.modules.setdefault('brotli', shim)

from fontTools.pens.recordingPen import DecomposingRecordingPen  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402
from fontTools.varLib.instancer import instantiateVariableFont  # noqa: E402

# Latin-1, the Latin Extended-A letters people's names use, and the marks prose needs.
WANTED = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + list(range(0x100, 0x180))
    + [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021]
    + [0x2022, 0x2026, 0x2030, 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x2116, 0x2122]
    + [0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2248, 0x2260, 0x2264, 0x2265, 0x221E]
    + [0x2500, 0x2502, 0x2588, 0x25A0, 0x25CF, 0x2713, 0x2717]
)


def source(package, name):
    pattern = f'node_modules/.pnpm/@fontsource-variable+{package}@*/node_modules/@fontsource-variable/{package}/files/{package}-{name}.woff2'
    found = sorted(glob.glob(os.path.join(ROOT, pattern)))
    if not found:
        raise SystemExit(f'not installed: {package} {name} (pnpm install)')
    return found[-1]


def outlines(package, subsets, style, weight):
    """{codepoint: (advance, glyf bytes)} of one static cut, the subsets merged."""
    out, metrics = {}, None
    for subset in subsets:
        try:
            font = TTFont(source(package, f'{subset}-wght-{style}'))
        except SystemExit:
            continue
        font.flavor = None
        font = instantiateVariableFont(font, {'wght': weight}, inplace=False)
        if metrics is None:
            metrics = font
        glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
        for cp in WANTED:
            if cp in out or cp not in cmap:
                continue
            name = cmap[cp]
            rec = DecomposingRecordingPen(glyphs)
            glyphs[name].draw(rec)
            pen = TTGlyphPen(None)
            rec.replay(pen)
            glyph = pen.glyph()
            glyph.recalcBounds(None)
            data = glyph.compile(None) if glyph.numberOfContours else b''
            out[cp] = (int(round(glyphs[name].width)), data)
    return out, metrics


def make(name, package, subsets, regular, bold, mono):
    cuts = []
    first = None
    for style, weight in (('normal', regular), ('normal', bold), ('italic', regular), ('italic', bold)):
        cut, font = outlines(package, subsets, style, weight)
        first = first or font
        cuts.append(cut)
    chars = [cp for cp in WANTED if all(cp in c for c in cuts)]
    os2, post, hhea = first['OS/2'], first['post'], first['hhea']
    head = struct.pack(
        '>4sHhhhhhhhHH', b'SFB1', first['head'].unitsPerEm, hhea.ascent, hhea.descent,
        int(post.underlinePosition), int(post.underlineThickness), int(os2.yStrikeoutPosition),
        int(getattr(os2, 'sxHeight', 500)), int(getattr(os2, 'sCapHeight', 700)), 1 if mono else 0, len(chars),
    )
    index, data = b'', b''
    for cut in cuts:
        for cp in chars:
            adv, glyph = cut[cp]
            index += struct.pack('>HIH', adv, len(data), len(glyph))
            data += glyph + b'\0' * (-len(glyph) % 4)
    blob = head + b''.join(struct.pack('>I', cp) for cp in chars) + index + data
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, f'{name}.bin'), 'wb') as f:
        f.write(blob)
    print(f'{name}: {len(chars)} characters, {len(blob) // 1024} KB; missing', ' '.join('%04x' % c for c in WANTED if c not in chars))


if __name__ == '__main__':
    make('mono', 'geist-mono', ['latin', 'latin-ext', 'symbols2'], 400, 700, True)
    make('sans', 'inter', ['latin', 'latin-ext'], 400, 700, False)
    make('serif', 'literata', ['latin', 'latin-ext'], 400, 700, False)
